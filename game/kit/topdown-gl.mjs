// Top-down WebGL 1 city renderer for Kino canvas games (MIT, no dependencies beyond the kit). Shaders: td-glsl.mjs.
// Two programs draw the picture: the city's, over static chunk VBOs (td-mesh.mjs) that touch the camera's ground rect, and the
// sprites', over one dynamic buffer: the ground marks queued by the batch, the soft ellipses, the people, the rest of the
// sprites, the hero, the people and sprites queued after him and the see-through pieces of the atlas.
// The marks of the city's ground (td-mesh.mjs's soft chunks) are blended over it before anything else.
// Light is per pixel: the hour's sun and sky (sun()), shadows from a map of the heights the sun's ray passes at (td-shadow.mjs's
// geometry and whoever moves, blurred by how high; the people only with castFolk on), and the lamps (light()) in a map of their
// own, a third of the canvas. see() opens a window through the fronts that stand between the eye and the street.
// What a device lacks (the MAX blend, a framebuffer) is reported once and left out: the city is drawn all the same.
// The vehicles shine as paint does: a second picture of the sheet's layout (tools/car_shine.py: normals and gloss) is lit by the sun
// of the hour, turned with each. A vehicle's quad says so in its shade, under -999, with how it is turned.
// Nothing called per frame allocates.
import { perspective, lookDown, mul, groundRect, boxRound } from "./td-math.mjs";
import { FACING, UP, visibleChunks } from "./td-mesh.mjs";
import { visibleShadows } from "./td-shadow.mjs";
import * as GLSL from "./td-glsl.mjs";
import { ripples } from "./td-water.mjs";

// A tight depth range keeps 16-bit phone depth buffers precise, so the planes go with the camera: from TALLEST over the ground to
// UNDER below it, the near one never closer than NEAR.
const NEAR = 300, TALLEST = 376, UNDER = 64;
export const CLIP = { NEAR, TALLEST, UNDER };
// A person in parts is three quads of the people's batch, and three of the casts'.
const MAX_SPRITES = 192, MAX_PEOPLE = 192, MAX_SHADOWS = 192, MAX_GHOSTS = 10, MAX_PAGES = 24, PAGE_STRIPS = 6, MAX_LIGHTS = 128, MAX_CASTS = 256, FLOATS = 6, STRIDE = FLOATS * 4, SPRITE_FLOATS = 4 * FLOATS;
// The batches are drawn with one list of indices, long enough for the longest.
const MAX_QUADS = Math.max(MAX_SPRITES, MAX_PEOPLE, MAX_SHADOWS, MAX_LIGHTS, MAX_CASTS);
// How much nearer the eye each layer of a person in parts is than the one under it: they are on one plane, and where the
// people write depth (with ghosts) an equal depth would not pass. Some three steps of a 16-bit buffer at the far end.
const LAYER_LIFT = 0.15;
const LIGHT_FLOATS = 9, LIGHT_STRIDE = LIGHT_FLOATS * 4, MAP_SCALE = 3; // the light map is 1/MAP_SCALE of the canvas each way
const { DYE_ROWS, TURNS, PAINT_SLOTS } = GLSL;
const MAX_CARS = 96; // boxes that cast, a frame
const UNDER_CAR = 0.32; // how dark it is under one
const HEIGHTS = 1024, SOFT = 768; // the shadow maps' texels a side
const NORMAL_BAND = 256; // rows of a normal sheet uploaded in a frame
const REACH = 160; // the height up to which what stands in view can be shaded
// A plain day, for whatever sun() is not told.
const DAY = { sun: [0.66, 0.62, 0.54], sky: [0.4, 0.45, 0.54], zenith: [0.33, 0.54, 0.88], horizon: [0.8, 0.88, 0.95] };
// The units the textures of each program are on.
const CITY_UNITS = { uTex: 0, uNormals: 1, uGroundNormals: 2, uGroundTex: 3, uSoft: 5, uLamps: 6, uRipple: 7 };
const SPRITE_UNITS = { uTex: 0, uDye: 1, uColours: 2, uShine: 4, uSoft: 5, uLamps: 6, uNormals: 7 };
const COMMON = ["uVP", "uTo", "uSun", "uSky", "uMap", "uShift", "uCast", "uScreen"];

/** A picture that rises from under this height to over it in one piece stands up from the ground. */
export const STANDING_Z = 16;
/** Marks as standing (td-glsl.mjs's STANDS), in vertices of td-mesh.mjs's, four a picture, what rises across STANDING_Z and
 *  is no wall, which says where it faces; returns how many. */
export function markStanding(v) {
  let n = 0;
  for (let o = 0; o < v.length; o += SPRITE_FLOATS) {
    if (v[o + 5] >= FACING) continue;
    const a = v[o + 2], b = v[o + 14]; // two opposite corners
    if (Math.min(a, b) >= STANDING_Z || Math.max(a, b) <= STANDING_Z) continue;
    const foot = Math.max(v[o + 1], v[o + 7], v[o + 13], v[o + 19]); // and how high over it each corner is drawn (UP a quarter unit)
    for (let k = 5; k < SPRITE_FLOATS; k += FLOATS) v[o + k] += GLSL.STANDS * FACING + UP * Math.round(4 * (foot - v[o + k - 4]));
    n++;
  }
  return n;
}

/** Returns { available, setAtlas, setGround, setSprites, patchSprites, stamp, setShine, setPeople, setNormals, setHero, upload, phase, resize, setCamera, sprite, quad, person,
 *  part, panel, stand, hero, ghost, page, shadow, puff, mark, cast, sun, windows, wear, time, light, draw, stats, destroy, error? }.
 *  onError(err) is called when a lost context cannot be rebuilt on restore (the renderer then stays unavailable). */
export function createTopdown(canvas, { kino, onError } = {}) {
  const ctxOpts = { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false, depth: true, stencil: false };
  const stats = { drawCalls: 0, tris: 0 };
  const proj = new Float32Array(16), view = new Float32Array(16), vp = new Float32Array(16);
  let folkCast = true; // whether people throw a shadow of their shape, by day and by the lamps
  let seeX = 0, seeY = 0, seeBottom = 0, seeWest = 0, seeEast = 0, seeScale = 0;
  const rect = { x: 0, y: 0, w: 0, h: 0 }; // what may show: the screen's ground, or the box round it when the picture is turned
  let angle = 0, sin = 0, cos = 1, screenH = 1;
  let footX, footY = 0; // while set, what is queued stands upright over this point, the picture turned or not
  // A CPU-side batch of quads and its place (byte offset) in the dynamic buffer. filled[n] = view of the first n quads,
  // so bufferSubData uploads only those without allocating. n = quads queued this frame.
  const makeBatch = (max, offset, floats = SPRITE_FLOATS) => {
    const data = new Float32Array(max * floats), filled = [];
    for (let n = 0; n <= max; n++) filled.push(data.subarray(0, n * floats));
    return { data, filled, offset, max, n: 0 };
  };
  const sprites = makeBatch(MAX_SPRITES, 0), onAtlas = new Uint8Array(MAX_SPRITES); // onAtlas: of the sprites, those drawn from the atlas (panel)
  const shadows = makeBatch(MAX_SHADOWS, sprites.data.byteLength);
  const people = makeBatch(MAX_PEOPLE, shadows.offset + shadows.data.byteLength);
  const screen = makeBatch(1, people.offset + people.data.byteLength); // the whole of a map, for the soft shadows
  screen.data.set([-1, -1, 0, 0, 0, 0, 1, -1, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, -1, 1, 0, 0, 1, 0]);
  const hero = makeBatch(3, screen.offset + screen.data.byteLength);
  const ghosts = makeBatch(MAX_GHOSTS, hero.offset + hero.data.byteLength);
  const casts = makeBatch(MAX_CASTS, ghosts.offset + ghosts.data.byteLength); // cars, then people, then the hero
  const pages = makeBatch(MAX_PAGES * PAGE_STRIPS, casts.offset + casts.data.byteLength); // pieces of the city that turn (page())
  const sheer = new Float32Array(MAX_PAGES); // how much of each shows
  const lights = makeBatch(MAX_LIGHTS, 0, 4 * LIGHT_FLOATS); // in a buffer of its own
  // Of each quad of the people's batch that is a part: the middle of its figure's square, the y of its feet and its size; size
  // 0: the quad is the whole square.
  const figures = new Float32Array(MAX_PEOPLE * 3);
  const shadedAt = new Float32Array(MAX_PEOPLE); // of each part, stand()'s
  const roomOn = new Float32Array(MAX_PEOPLE);
  let standing = 0, room = 0;
  const spriteIdx = new Uint16Array(MAX_QUADS * 6);
  for (let i = 0, q = 0; i < MAX_QUADS; i++, q += 4) spriteIdx.set([q, q + 1, q + 2, q, q + 2, q + 3], i * 6);
  const vis = [], dark = [];
  let shiftX = 0, shiftY = 1, strength = 0, still = true, moving = true, lit = 0, shades = [], clock = 0;
  const toSun = new Float32Array([0.29, -0.44, 0.85]), sunRgb = new Float32Array(DAY.sun), skyRgb = new Float32Array(DAY.sky), zenith = new Float32Array(DAY.zenith), horizon = new Float32Array(DAY.horizon);
  const halfway = new Float32Array([0, 0, 1]), glint = new Float32Array(3), sheen = new Float32Array([0.2, 0.24, 0.32]);
  const mapRect = { x: 0, y: 0, w: 1, h: 1 };
  const cars = new Float32Array(MAX_CARS * 6); // x, y, w, h, angle, height of each box queued by cast()
  let nCars = 0;
  const lamps = new Float32Array(MAX_LIGHTS * 5); // x, y, radius, brightness, 1 if it throws no shadow: of each light queued

  let gl = null, lost = false;
  let city = null, crowd = null, atlasTex = null, sheetTex = null, peopleTex = null, spriteVB = null, spriteIB = null; // city, crowd: the two programs
  let heroTex = null, heroImg = null, heroCols = 1, heroRows = 1, heroSoles = 0.93, heroLies = false, heroDeep = 0; // heroDeep: its last quad is depth tested
  let dyeTex = null, colourTex = null, dyeImg = null, colourData = null;
  let shineTex = null, shineImg = null; // the vehicles' shine; no texture: they are drawn without
  const paints = new Float32Array(4 * PAINT_SLOTS); // the vehicles' colours from the second slot on, a 1 (setPaints)
  let groundTex = null, groundImg = null, worn = true; // worn: the marks of wear are drawn too, not only the paint
  const normalImgs = { atlas: null, ground: null };
  let atlasNormals = null, groundNormals = null, flatTex = null, zeroTex = null, rippleTex = null; // flat, zero: stand-ins of 1 x 1
  // The shadow maps and the lamps' map, made when first needed; false: this device cannot.
  let shading = null, night = null;
  // With no sun the shadows' maps hold only the contact strips, which do not move: kept from frame to frame while this stands.
  let kept = false, keptStill = true;
  const keptRect = { x: 0, y: 0, w: 0, h: 0 };
  const entries = new Map(), packs = []; let lives = 0; // lives: how often the context's things were forgotten. entries: chunk -> { pack, base: its first vertex, start, count: its indices }; a pack: { vb, ib, chunks }
  let sheetPatch = null; // { img, x, y }: a piece of the sheet painted over
  let atlasImg = null, sheetImg = null, cols = 1, rows = 1, chunks = [], step = 0;
  let peopleImg = null, peopleCols = 1, peopleRows = 1;
  let vw = canvas.width || 1, vh = canvas.height || 1, aspect = vw / vh;
  let camX = 0, camY = 0, camZ = 333, fov = Math.PI / 3, eyeUp = 0, dirty = true;
  let marked = false; // a mark() is among the shadows: they are drawn with the sheet bound
  let split = -1; // sprites queued before the frame's first person() or shadow(): ground marks, drawn under them
  let top = -1; // sprites queued before the frame's first sprite() (Kino, last in the queue): roofs hide those, never him
  let late = -1, latePeople = 0; // sprites and people queued before hero(): those queued after it are drawn over him

  const out = { available: false, stats, castFolk, setAtlas, setGround, setSprites, patchSprites, stamp, setShine, setPaints, setPeople, setNormals, setHero, upload, uploadSteps, phase, resize, setCamera, sprite, quad, panel, stand, person, part, hero: putHero, ghost, page, shadow, puff, mark, cast, sun, windows, wear, time, see, light, foot: standOn, draw, destroy };
  const ready = () => out.available && !lost;
  const report = (err) => { out.error = String(err?.message ?? err); kino?.log?.("topdown-gl: " + out.error); };

  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error("shader: " + log); }
    return s;
  };
  const link = (v, f, names) => {
    const p = gl.createProgram();
    gl.attachShader(p, v); gl.attachShader(p, f);
    for (let i = 0; i < names.length; i++) gl.bindAttribLocation(p, i, names[i]);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("link: " + gl.getProgramInfoLog(p));
    return p;
  };
  const texture = (img, premultiply = false, mips = true) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (premultiply) gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    if (premultiply) gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    // The atlas, the sheet and the hero's are power of two (mipmaps against shimmer when zoomed out); the people's is
    // not: WebGL 1 then needs CLAMP_TO_EDGE and no mipmaps.
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  // The people's other two textures, each on a unit of its own for good: nothing else is bound there. The dye's four
  // channels are amounts, not a colour: neither premultiplied nor colour corrected.
  const dyeing = () => {
    gl.activeTexture(gl.TEXTURE1);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    dyeTex = texture(dyeImg, false, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    gl.activeTexture(gl.TEXTURE2);
    colourTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, colourTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4, DYE_ROWS, 0, gl.RGBA, gl.UNSIGNED_BYTE, colourData);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
  };
  // The shine's stays on unit 4: normals and amounts, not colours, and seen too small for its own mipmaps to matter. Too few
  // units, and there is none.
  const makeShine = () => {
    if (gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) < 5) return;
    gl.activeTexture(gl.TEXTURE4);
    shineTex = bytes(shineImg, false);
    gl.activeTexture(gl.TEXTURE0);
  };
  // Normals and amounts, not colours: as they are.
  const bytes = (img, mips) => {
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const t = texture(img, false, mips);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    return t;
  };
  // An empty texture of its own size, or a 1 x 1 one of these bytes; smooth, clamped, no mipmaps.
  const blank = (w, h, data = null) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  };
  // The water's ripples: repeated and mipmapped.
  const rippled = () => {
    const t = blank(128, 128, ripples(128));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.REPEAT);
    return t;
  };
  // The normal sheets are 2048 px: made a step a frame (draw()), each swapped in only when whole. A canvas is uploaded in
  // bands of NORMAL_BAND rows.
  let steps = [], half = null; // half: the texture being made
  const normalSteps = (img, swap) => {
    const ctx = img.getContext?.("2d"), upload = [() => {
      half = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, half);
      if (ctx) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, img.width, img.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    }];
    for (let y = 0; ctx && y < img.height; y += NORMAL_BAND) upload.push(() => {
      gl.bindTexture(gl.TEXTURE_2D, half);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, gl.RGBA, gl.UNSIGNED_BYTE, ctx.getImageData(0, y, img.width, Math.min(NORMAL_BAND, img.height - y)));
    });
    upload.push(() => {
      gl.bindTexture(gl.TEXTURE_2D, half);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      swap(half);
      half = null;
    });
    return upload;
  };
  const makeNormals = () => {
    if (half) gl.deleteTexture(half);
    half = null;
    steps = [];
    if (normalImgs.ground) steps.push(...normalSteps(normalImgs.ground, (t) => { gl.deleteTexture(groundNormals); groundNormals = t; }));
    if (normalImgs.atlas) steps.push(...normalSteps(normalImgs.atlas, (t) => { gl.deleteTexture(atlasNormals); atlasNormals = t; }));
  };
  // One step of them. Normals and amounts, not colours: as they are (an ImageBitmap was already told so).
  const stepNormals = () => {
    try {
      gl.activeTexture(gl.TEXTURE0);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      steps.shift()();
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    } catch (err) { report(err); steps = []; gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL); }
  };
  // The ground's stays on unit 3, which nothing else uses. Premultiplied, for the marks' soft edges; its cells are small on the
  // screen from the wheel, where sharper filtering across helps a little.
  // The walls are seen nearly edge on: without it their windows run together.
  const sharp = (most) => {
    const fine = gl.getExtension("EXT_texture_filter_anisotropic");
    if (fine) gl.texParameterf(gl.TEXTURE_2D, fine.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(most, gl.getParameter(fine.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1));
  };
  const makeGround = () => {
    gl.activeTexture(gl.TEXTURE3);
    groundTex = texture(groundImg, true);
    const fine = gl.getExtension("EXT_texture_filter_anisotropic");
    if (fine) gl.texParameterf(gl.TEXTURE_2D, fine.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(2, gl.getParameter(fine.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1));
    gl.activeTexture(gl.TEXTURE0);
  };
  const buffer = (target, data, usage) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage);
    return b;
  };
  // Chunks share buffers in the order they come, as many as 16 bit indices reach, so that those side by side in view are one draw.
  // A pack at a time, so that uploadSteps can let a frame through between them; given up if the context is lost meanwhile (a
  // restore makes them all).
  function* packing() {
    const mine = lives;
    for (const list of [chunks, shades]) for (let i = 0; i < list.length;) {
      i = packFrom(list, i);
      yield;
      if (lives !== mine) return;
    }
  }
  const makeChunks = () => { const s = packing(); while (!s.next().done); };
  const packFrom = (list, i) => {
      const pack = { vb: null, ib: null, chunks: [] };
      let verts = 0, count = 0;
      while (i < list.length && verts + list[i].vertices.length / FLOATS <= 65536) {
        const c = list[i++];
        entries.set(c, { pack, base: verts, start: count, count: c.indices.length });
        pack.chunks.push(c); verts += c.vertices.length / FLOATS; count += c.indices.length;
      }
      const v = new Float32Array(verts * FLOATS), all = new Uint16Array(count);
      let o = 0;
      for (const c of pack.chunks) {
        const e = entries.get(c);
        v.set(c.vertices, e.base * FLOATS);
        for (let k = 0; k < c.indices.length; k++) all[o++] = c.indices[k] + e.base; // moved to where their vertices are
      }
      if (list === chunks) markStanding(v);
      pack.vb = buffer(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
      pack.ib = buffer(gl.ELEMENT_ARRAY_BUFFER, all, gl.STATIC_DRAW);
      packs.push(pack);
      return i;
  };
  const dropChunks = () => { for (const p of packs) { gl.deleteBuffer(p.vb); gl.deleteBuffer(p.ib); } packs.length = 0; entries.clear(); };

  // A program and where its uniforms are; `units`: the texture unit of each of its samplers. Throws if it cannot be made.
  const program = (vert, frag, third, names, units = {}) => {
    const p = { vs: null, fs: null, prog: null, u: {} };
    try {
      p.vs = compile(gl.VERTEX_SHADER, vert); p.fs = compile(gl.FRAGMENT_SHADER, frag);
      p.prog = link(p.vs, p.fs, ["aPos", "aUv", third]);
    } catch (err) { dropProgram(p); throw err; }
    for (const n of names) p.u[n] = gl.getUniformLocation(p.prog, n);
    gl.useProgram(p.prog);
    for (const n in units) gl.uniform1i(gl.getUniformLocation(p.prog, n), units[n]);
    return p;
  };
  const dropProgram = (p) => { if (p) { gl.deleteShader(p.vs); gl.deleteShader(p.fs); gl.deleteProgram(p.prog); } };
  const dropShading = () => {
    if (!shading) return;
    for (const m of [shading.high, shading.soft]) if (m) { gl.deleteFramebuffer(m.fb); gl.deleteTexture(m.tex); }
    dropProgram(shading.heights); dropProgram(shading.blur);
    shading = null; kept = false;
  };
  const dropNight = () => {
    if (!night) return;
    gl.deleteFramebuffer(night.fb); gl.deleteTexture(night.tex); gl.deleteRenderbuffer(night.depth); gl.deleteBuffer(night.vb);
    dropProgram(night.pools); dropProgram(night.shade);
    night = null;
  };
  // A framebuffer that draws into `tex`, left bound.
  const target = (tex) => {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return fb;
  };
  const complete = () => {
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error("incomplete framebuffer");
  };

  // (Re)create everything from what was last passed in: at start and after a context restore.
  const build = () => {
    city = program(GLSL.CITY_VERT, GLSL.CITY_FRAG, "aShade", [...COMMON, "uGround", "uZenith", "uHorizon", "uEye", "uPx", "uDown", "uTime", "uLit", "uSee", "uSide", "uTurn"], CITY_UNITS);
    crowd = program(GLSL.SPRITE_VERT, GLSL.SPRITE_FRAG, "aShade", [...COMMON, "uHalf", "uGlint", "uSheen", "uZenith", "uHorizon", "uEye", "uPx", "uTurn", "uDown", "uStand", "uRoom", "uPaint"], SPRITE_UNITS);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
    // lookDown mirrors the axes: outward faces (CCW around their normal in world space) land clockwise on screen.
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CW);
    gl.clearColor(0.1, 0.1, 0.12, 1);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
    spriteVB = buffer(gl.ARRAY_BUFFER, pages.offset + pages.data.byteLength, gl.DYNAMIC_DRAW);
    spriteIB = buffer(gl.ELEMENT_ARRAY_BUFFER, spriteIdx, gl.STATIC_DRAW);
    flatTex = blank(1, 1, new Uint8Array([128, 128, 0, 255]));
    zeroTex = blank(1, 1, new Uint8Array(4));
    rippleTex = rippled();
    if (atlasImg) { atlasTex = texture(atlasImg); sharp(8); }
    if (groundImg) makeGround();
    makeNormals();
    if (sheetImg) { sheetTex = texture(sheetImg); paintStamps(); if (sheetPatch) paintPatch(); }
    if (heroImg) heroTex = texture(heroImg, true);
    if (shineImg) makeShine();
    if (peopleImg) { peopleTex = texture(peopleImg, true, false); dyeing(); }
    makeChunks();
    gl.viewport(0, 0, vw, vh);
    dirty = true;
  };
  const forget = () => { lives++; kept = false; steps = []; half = null; shading = night = city = crowd = shineTex = groundTex = atlasNormals = groundNormals = flatTex = zeroTex = rippleTex = atlasTex = sheetTex = peopleTex = dyeTex = colourTex = heroTex = spriteVB = spriteIB = null; packs.length = 0; entries.clear(); };
  const teardown = () => {
    dropChunks(); dropShading(); dropNight(); dropProgram(city); dropProgram(crowd);
    gl.deleteBuffer(spriteVB); gl.deleteBuffer(spriteIB);
    if (half) gl.deleteTexture(half);
    for (const t of [atlasTex, sheetTex, flatTex, zeroTex, rippleTex, atlasNormals, groundNormals, groundTex, peopleTex, dyeTex, colourTex, heroTex, shineTex]) if (t) gl.deleteTexture(t);
    forget();
  };
  // Free what exists and hand the context back: old WebViews cap the number of live contexts.
  const release = () => { try { teardown(); } catch { /* the context is already gone */ } gl.getExtension?.("WEBGL_lose_context")?.loseContext(); };

  function setAtlas(img, normals) {
    atlasImg = img;
    if (normals) setNormals({ atlas: normals });
    if (!ready()) return;
    gl.deleteTexture(atlasTex);
    atlasTex = texture(img); sharp(8);
  }
  /** The ground's own texture: the chunks take it where u is over 1. */
  function setGround(img, normals) {
    groundImg = img;
    if (normals) setNormals({ ground: normals });
    if (!ready()) return;
    if (groundTex) gl.deleteTexture(groundTex);
    makeGround();
  }
  /** The normal sheets of the ground and the atlas, each of its picture's layout: R, G the normal along the picture, B how it
   *  mirrors. Without one, its surfaces are flat and dull. */
  function setNormals({ ground, atlas } = {}) {
    if (ground) normalImgs.ground = ground;
    if (atlas) normalImgs.atlas = atlas;
    if (ready()) makeNormals();
  }
  function setSprites(img, c, r) {
    sheetImg = img; cols = c; rows = r;
    if (!ready()) return;
    gl.deleteTexture(sheetTex);
    sheetTex = texture(img);
    paintStamps();
    if (sheetPatch) paintPatch();
  }
  const stamps = [];
  /** Paints img (as patchSprites') over a free part of the sheet for good: after a new sheet and a lost context too. */
  function stamp(img, x, y) {
    stamps.push({ img, x, y });
    if (ready() && sheetImg) paintStamps();
  }
  const paintStamps = () => {
    if (!stamps.length) return;
    gl.bindTexture(gl.TEXTURE_2D, sheetTex);
    for (const s of stamps) gl.texSubImage2D(gl.TEXTURE_2D, 0, s.x, s.y, gl.RGBA, gl.UNSIGNED_BYTE, s.img);
    gl.generateMipmap(gl.TEXTURE_2D);
  };
  const paintPatch = () => {
    gl.bindTexture(gl.TEXTURE_2D, sheetTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, sheetPatch.x, sheetPatch.y, gl.RGBA, gl.UNSIGNED_BYTE, sheetPatch.img);
    gl.generateMipmap(gl.TEXTURE_2D);
  };
  /** Paints img (ImageData, straight alpha like the sheet) over the sheet at (x, y), and again after a lost context; null
   *  takes the last one off. */
  function patchSprites(img, x = 0, y = 0) {
    const had = sheetPatch;
    sheetPatch = img ? { img, x, y } : null;
    if (!ready() || !sheetImg) return;
    if (sheetPatch) paintPatch();
    else if (had) setSprites(sheetImg, cols, rows);
  }
  /** The vehicles' shine (tools/car_shine.py), of the sheet's layout at any size. */
  function setShine(img) {
    shineImg = img;
    if (!ready()) return;
    if (shineTex) { gl.deleteTexture(shineTex); shineTex = null; }
    makeShine();
  }
  /** The vehicles' colours, [r, g, b] each, 0 to 1: quad()'s paint counts them from 1. */
  function setPaints(colours) { colours.forEach((c, i) => paints.set([c[0], c[1], c[2], 1], 4 * (i + 1))); }
  // img and dye: two sheets of one layout, c x r cells (tools/make_citizens.py); colours: RGBA bytes, four colours a row (A: how
  // light the colour is, see lit()).
  function setPeople(img, dye, colours, c, r) {
    peopleImg = img; dyeImg = dye; peopleCols = c; peopleRows = r;
    colourData = new Uint8Array(4 * DYE_ROWS * 4);
    colourData.set(colours);
    if (!ready()) return;
    if (peopleTex) { gl.deleteTexture(peopleTex); gl.deleteTexture(dyeTex); gl.deleteTexture(colourTex); }
    peopleTex = texture(img, true, false);
    dyeing();
  }
  function setHero(img, c, r, soles = 0.93) {
    heroImg = img; heroCols = c; heroRows = r; heroSoles = soles;
    if (!ready()) return;
    if (heroTex) gl.deleteTexture(heroTex);
    heroTex = texture(img, true);
  }
  // list: td-mesh.mjs's chunks; cast: td-shadow.mjs's.
  function upload(list, cast = []) { const s = uploadSteps(list, cast); while (!s.next().done); }
  /** upload as a generator, which yields after each pack of buffers; draw() may not be called until it is done. */
  function* uploadSteps(list, cast = []) {
    if (ready()) dropChunks();
    chunks = list; shades = cast; kept = false;
    if (ready()) yield* packing();
  }
  // Which chunks with a `phase` are drawn; those without one always are.
  function phase(n) { step = n; }
  function resize(cssW, cssH, scale = 1) {
    vw = Math.max(1, Math.round(cssW * scale)); vh = Math.max(1, Math.round(cssH * scale));
    canvas.width = vw; canvas.height = vh;
    if (canvas.style) { canvas.style.width = cssW + "px"; canvas.style.height = cssH + "px"; }
    aspect = cssH > 0 ? cssW / cssH : 1;
    dirty = true; kept = false;
    if (ready()) gl.viewport(0, 0, vw, vh);
  }
  // up: how far up from (x, y) the eye stands, the picture staying where it is: the ground shows the same, and what has a height leans
  // away from there.
  // turned: the picture, clockwise about the middle of the screen (rad).
  function setCamera(x, y, z, fovYRad, up = 0, turned = 0) {
    camX = x; camY = y; camZ = z; fov = fovYRad; eyeUp = up; dirty = true;
    if (turned !== angle) { angle = turned; sin = Math.sin(angle); cos = Math.cos(angle); }
  }
  // Until foot() is called with nothing, the quads of sprites and people (and the hero) are turned back about (x, y), their foot
  // on the ground, so that on screen they stand upright.
  function standOn(x, y) { footX = x; footY = y; }
  function upright(data, from, to) {
    if (!angle || footX === undefined) return;
    for (let o = from * SPRITE_FLOATS; o < to * SPRITE_FLOATS; o += FLOATS) {
      const dx = data[o] - footX, dy = data[o + 1] - footY;
      data[o] = footX + cos * dx + sin * dy; data[o + 1] = footY - sin * dx + cos * dy;
    }
  }
  // The window through what is lifted from south of (x, y), Kino's feet, down to `bottom`; scale 0 shuts it (td-glsl.mjs).
  function castFolk(on) { folkCast = on; }
  function see(x, y, bottom, west, east, scale) { seeWest = west; seeEast = east; seeX = x; seeY = y; seeBottom = bottom; seeScale = scale; }
  // Ground-parallel quad centred on (x, y) at height z. h runs along the sprite's up (the v0 edge is the front), w across.
  // angle (radians) turns it clockwise on screen from facing up (-y): east = PI/2, i.e. atan2(hx, -hy). shade > 1 brightens; 4 to 5: it
  // dissolves, whole at 4 and gone at 5.
  // A rotation keeps the winding, so the culling is the same as the roofs at every angle. metal: it is a vehicle's drawing,
  // and shines.
  function quad(x, y, z, w, h, u0, v0, u1, v1, angle = 0, shade = 1, metal = false, paint = 0) {
    if (sprites.n >= MAX_SPRITES) return;
    if (metal && shineTex) shade = -1000 - 8 * (Math.round(angle * TURNS / (2 * Math.PI)) & (TURNS - 1)) - shade;
    shade -= 4096 * paint; // SPRITE_VERT takes it off again
    turned(sprites, x, y, z, w, h, u0, v0, u1, v1, angle, shade);
    upright(sprites.data, sprites.n - 1, sprites.n);
  }
  function turned(batch, x, y, z, w, h, u0, v0, u1, v1, angle, shade) {
    const c = Math.cos(angle), s = Math.sin(angle), hw = w / 2, hh = h / 2;
    // corner (dx, dy) in the unrotated frame -> (x + dx*c - dy*s, y + dx*s + dy*c)
    const b = batch.data;
    let o = batch.n++ * SPRITE_FLOATS;
    b[o++] = x - hw * c + hh * s; b[o++] = y - hw * s - hh * c; b[o++] = z; b[o++] = u0; b[o++] = v0; b[o++] = shade;
    b[o++] = x + hw * c + hh * s; b[o++] = y + hw * s - hh * c; b[o++] = z; b[o++] = u1; b[o++] = v0; b[o++] = shade;
    b[o++] = x + hw * c - hh * s; b[o++] = y + hw * s + hh * c; b[o++] = z; b[o++] = u1; b[o++] = v1; b[o++] = shade;
    b[o++] = x - hw * c - hh * s; b[o++] = y - hw * s + hh * c; b[o++] = z; b[o++] = u0; b[o++] = v1; b[o] = shade;
  }
  // Screen-aligned quad of sheet cell (col, row), never hidden: from the frame's first one on, nothing queued is.
  // A vertical piece of the atlas standing on the ground line a -> b (a left of b on screen), from s0 to s1 units up the screen (z0
  // and z1 there), moved exactly as the city moves what is lifted (CITY_VERT). shade over 8: lit as a south front, at shade - 10.
  function panel(xa, ya, xb, yb, s0, s1, z0, z1, u0, v0, u1, v1, shade = 1) {
    if (sprites.n >= MAX_SPRITES) return;
    onAtlas[sprites.n] = 1;
    const b = sprites.data;
    let o = sprites.n++ * SPRITE_FLOATS;
    b[o++] = xa - s1 * sin; b[o++] = ya - s1 * cos; b[o++] = z1; b[o++] = u0; b[o++] = v0; b[o++] = shade;
    b[o++] = xb - s1 * sin; b[o++] = yb - s1 * cos; b[o++] = z1; b[o++] = u1; b[o++] = v0; b[o++] = shade;
    b[o++] = xb - s0 * sin; b[o++] = yb - s0 * cos; b[o++] = z0; b[o++] = u1; b[o++] = v1; b[o++] = shade;
    b[o++] = xa - s0 * sin; b[o++] = ya - s0 * cos; b[o++] = z0; b[o++] = u0; b[o++] = v1; b[o] = shade;
  }
  // Until stand() is called with nothing, the parts queued take the sun's shade no further north than y: who is in a doorway keeps
  // the shade of the pavement before it, not the sunlit ground the building's footprint reads as. lit: 0 to 1, a room's light on them.
  function stand(y = 0, lit = 0) { standing = y; room = lit; }
  function sprite(x, y, z, w, h, col, row, shade = 1) {
    if (top < 0) top = sprites.n;
    quad(x, y, z, w, h, col / cols, row / rows, (col + 1) / cols, (row + 1) / rows, 0, shade);
  }
  // Axis-aligned quad, same vertex order as quad() at angle 0 (so the same winding); the y0 edge sits at z0, y1 at z1.
  function face(batch, x0, x1, y0, y1, z0, z1, u0, v0, u1, v1, shade) {
    if (batch.n >= batch.max) return;
    const b = batch.data;
    let o = batch.n++ * SPRITE_FLOATS;
    b[o++] = x0; b[o++] = y0; b[o++] = z0; b[o++] = u0; b[o++] = v0; b[o++] = shade;
    b[o++] = x1; b[o++] = y0; b[o++] = z0; b[o++] = u1; b[o++] = v0; b[o++] = shade;
    b[o++] = x1; b[o++] = y1; b[o++] = z1; b[o++] = u1; b[o++] = v1; b[o++] = shade;
    b[o++] = x0; b[o++] = y1; b[o++] = z1; b[o++] = u0; b[o++] = v1; b[o] = shade;
  }
  // Square ground quad of people cell (col, row); lean raises the upper edge above z: they stand on a slope. Every cell has a
  // clear border, so the soft filtering takes nothing from the next one. The cell is (col, row) in setPeople's img, whose
  // alpha is the figure's shape; dye: the row of its colours. With no lean they lie, or swim: no shadow of theirs.
  function person(x, y, z, size, col, row, mirror = false, lean = 0, dye = 0, sway = 0) {
    if (split < 0) split = sprites.n;
    const n = people.n, h = size / 2, left = col / peopleCols, right = (col + 1) / peopleCols;
    if (people.n < people.max) figures[people.n * 3 + 2] = 0;
    face(people, x - h, x + h, y - h, y + h, z + lean, z,
      mirror ? right : left, row / peopleRows, mirror ? left : right, (row + 1) / peopleRows, -16 - dye);
    if (sway && people.n > n) bend(y + h, size, sway);
    upright(people.data, n, people.n);
  }
  // sway: units a head goes to the side while the feet stay. The corners of the last queued quad go aside by their height over
  // those feet (the bottom of the square), so the layers of a person drawn in parts never come apart.
  function bend(foot, size, sway) {
    const b = people.data;
    for (let k = 0, o = (people.n - 1) * SPRITE_FLOATS; k < 4; k++, o += SPRITE_FLOATS / 4) b[o] += sway * (foot - b[o + 1]) / size;
  }
  // One layer of a person drawn in parts, in the same batch and on the same plane as person()'s square of that size and lean:
  // (sx, sy, sw, sh) is its rect in setPeople's img, (dx, dy) its top left in the cell the square is, all in the img's px.
  // mirror swaps u only (dx says where it lands); layer: 0 for the first of a person's, 1 for the next, up and on.
  function part(x, y, z, size, sx, sy, sw, sh, dx, dy, mirror = false, lean = 0, dye = 0, layer = 0, sway = 0) {
    if (split < 0) split = sprites.n;
    if (people.n >= people.max || !peopleImg) return;
    const cell = peopleImg.width / peopleCols, k = size / cell, left = x - size / 2 + dx * k, top = y - size / 2 + dy * k;
    const u0 = sx / peopleImg.width, u1 = (sx + sw) / peopleImg.width, v0 = sy / peopleImg.height, v1 = (sy + sh) / peopleImg.height;
    const o = people.n * 3, up = z + layer * LAYER_LIFT;
    figures[o] = x; figures[o + 1] = y + size / 2; figures[o + 2] = size;
    shadedAt[people.n] = standing; roomOn[people.n] = room;
    face(people, left, left + sw * k, top, top + sh * k, up + lean * (1 - dy / cell), up + lean * (1 - (dy + sh) / cell),
      mirror ? u1 : u0, v0, mirror ? u0 : u1, v1, -16 - dye);
    if (sway) bend(y + size / 2, size, sway);
    upright(people.data, people.n - 1, people.n);
  }
  // Screen-aligned quad of cell (col, row) of the hero's own sheet, one a frame: drawn after everything, so nothing covers him,
  // but for what is south of the ground line `cut`: that stands as the people do, behind what the depth buffer holds. With the
  // line over all of him, he is under a roof and shows faintly through it. lies: no shadow of his. sway: how far aside his head is, of h; his feet stay. mirror: the cell
  // the other way round, and so his shadow.
  function putHero(x, y, z, w, h, col, row, shade = 1, cut = Infinity, lies = false, sway = 0, mirror = false) {
    hero.n = 0; heroDeep = 0; heroLies = lies;
    late = sprites.n; latePeople = people.n;
    if (split < 0) split = 0; // no ground marks: what comes after him must not make any of what came before
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2, u0 = (mirror ? col + 1 : col) / heroCols, v0 = row / heroRows, u1 = (mirror ? col : col + 1) / heroCols, v1 = (row + 1) / heroRows;
    if (cut >= y1) { face(hero, x0, x1, y0, y1, z, z, u0, v0, u1, v1, -2 - shade); if (sway) lean(y1, h, sway); upright(hero.data, 0, hero.n); return; }
    // The heights of person() with main.js's lean. The part above the line stays at the line's: no gap between the two.
    const at = Math.max(cut, y0), t = (at - y0) / h, zc = 16 - 12 * t, vc = v0 + (v1 - v0) * t;
    if (at > y0) face(hero, x0, x1, y0, at, zc, zc, u0, v0, u1, vc, -2 - shade);
    if (at === y0) face(hero, x0, x1, at, y1, zc, 4, u0, vc, u1, v1, -6 - shade); // all of him under a roof: faint; behind a building it hides his legs
    face(hero, x0, x1, at, y1, zc, 4, u0, vc, u1, v1, -2 - shade);
    heroDeep = 1;
    if (sway) lean(y1, h, sway);
    upright(hero.data, 0, hero.n);
  }
  // The hero's corners go aside by their height over his feet, a twelfth of the picture above its foot.
  function lean(y1, h, sway) {
    const b = hero.data, foot = y1 - h / 12;
    for (let o = 0; o < hero.n * SPRITE_FLOATS; o += SPRITE_FLOATS / 4) b[o] += sway * (foot - b[o + 1]);
  }
  // A piece of the atlas drawn over everything queued, the hero too, alpha see-through: a leaning quad as the city's, z0 at
  // y0 and z1 at y1. Depth tested against the city, so what covers it there still does.
  // ground: the y of the foot of what stands, to lean exactly as the city draws it turned (CITY_VERT).
  function ghost(x0, y0, x1, y1, z0, z1, u0, v0, u1, v1, alpha, ground) {
    const from = ghosts.n * SPRITE_FLOATS;
    face(ghosts, x0, x1, y0, y1, z0, z1, u0, v0, u1, v1, -10 - alpha);
    if (angle && ground !== undefined) for (let o = from; o < ghosts.n * SPRITE_FLOATS; o += FLOATS) {
      const up = ground - ghosts.data[o + 1];
      ghosts.data[o] -= up * sin; ghosts.data[o + 1] += up * (1 - cos);
    }
  }
  // A picture of the atlas that stands on its foot line, rows[0], in strips up to its far edge (stalls.mjs), each row { y, z, x0, x1, v }.
  // It is drawn by the city's own program, as what stands in its mesh (markStanding), so that upright it is that to the pixel; shade: its
  // own, under 1 darker; alpha: how much of it shows.
  function page(rows, u0, u1, shade, alpha) {
    if (pages.n + PAGE_STRIPS > pages.max) return;
    sheer[pages.n / PAGE_STRIPS] = alpha;
    const b = pages.data, foot = rows[0].y;
    let o = pages.n * SPRITE_FLOATS;
    const vertex = (x, r, u) => { b[o++] = x; b[o++] = r.y; b[o++] = r.z; b[o++] = u; b[o++] = r.v; b[o++] = shade + GLSL.STANDS * FACING + UP * Math.round(4 * Math.max(0, foot - r.y)); };
    for (let i = 0; i < PAGE_STRIPS; i++) { const a = rows[i + 1], c = rows[i]; vertex(a.x0, a, u0); vertex(a.x1, a, u1); vertex(c.x1, c, u1); vertex(c.x0, c, u0); }
    pages.n += PAGE_STRIPS;
  }
  // Ellipse of w x h on the ground, k of its full darkness (over 0, up to 1.5); the negative shade is what tells the fragment shader.
  function shadow(x, y, w, h, k = 1) {
    if (split < 0) split = sprites.n;
    face(shadows, x - w / 2, x + w / 2, y - h / 2, y + h / 2, 1, 1, 0, 0, 1, 1, -k);
  }
  /** A puff of dust of w x h on the ground, under what is drawn after the shadows; alpha at its middle, up to 1. */
  function puff(x, y, w, h, alpha) {
    if (split < 0) split = sprites.n;
    face(shadows, x - w / 2, x + w / 2, y - h / 2, y + h / 2, 1.2, 1.2, 0, 0, 1, 1, -12 - alpha);
  }
  /** A piece of the sprite sheet flat on the ground, turned as in quad(), as see-through as alpha: blended among the shadows, lit
   *  as a lamp that is on. It does not set split: the ground marks queued around it stay under it. */
  function mark(x, y, w, h, u0, v0, u1, v1, angle, alpha) {
    if (shadows.n >= shadows.max) return;
    marked = true;
    turned(shadows, x, y, 1.25, w, h, u0, v0, u1, v1, angle, -14 - alpha);
  }
  /** The sun (sun.mjs), kept until the next call. still, moving: whether the city, and what moves about it, cast their shadows. */
  function sun(s, castStill = true, castMoving = true) {
    shiftX = s.dx; shiftY = s.dy; strength = s.strength; still = castStill; moving = castMoving;
    const far = Math.hypot(s.dx, s.dy, 1);
    toSun[0] = s.to ? s.to[0] : -s.dx / far; toSun[1] = s.to ? s.to[1] : -s.dy / far; toSun[2] = s.to ? s.to[2] : 1 / far;
    for (let i = 0; i < 3; i++) {
      sunRgb[i] = s.sun ? s.sun[i] : DAY.sun[i] * strength;
      skyRgb[i] = s.sky ? s.sky[i] : DAY.sky[i];
      zenith[i] = s.zenith ? s.zenith[i] : DAY.zenith[i];
      horizon[i] = s.horizon ? s.horizon[i] : DAY.horizon[i];
      glint[i] = 1.5 * sunRgb[i] * Math.min(1, 4 * strength);
    }
    // Half way from the sun to the eye, which is straight up.
    const size = Math.hypot(toSun[0], toSun[1], toSun[2] + 1);
    halfway[0] = toSun[0] / size; halfway[1] = toSun[1] / size; halfway[2] = (toSun[2] + 1) / size;
    sheen[0] = 0.07 + 0.13 * strength; sheen[1] = 0.085 + 0.155 * strength; sheen[2] = 0.11 + 0.21 * strength;
  }
  /** Whether the ground's marks of wear are drawn, or only its paint. */
  function wear(on) { worn = on; }
  /** The part of the windows that is lit at night. */
  function windows(part) { lit = part; }
  /** The water moves with this clock. */
  function time(ms) { clock = (ms % 1e6) / 1000; } // in 1000 s each of the ripples' scrolls (CITY_FRAG) goes whole pictures: no jump
  const corner = (o, x, y, h, u, v, side) => { const b = casts.data; b[o] = x; b[o + 1] = y; b[o + 2] = h; b[o + 3] = u; b[o + 4] = v; b[o + 5] = side; };
  const casters = () => casts.n < MAX_CASTS;
  // A box of w x h, turned as in quad(), that stands on the ground, is `high` and casts.
  function cast(x, y, w, h, angle, high) {
    if (split < 0) split = sprites.n;
    const reach = w + h + 3 * high;
    if (nCars >= MAX_CARS || x + reach < rect.x || x - reach > rect.x + rect.w || y + reach < rect.y || y - reach > rect.y + rect.h) return;
    const o = nCars++ * 6;
    cars[o] = x; cars[o + 1] = y; cars[o + 2] = w; cars[o + 3] = h; cars[o + 4] = angle; cars[o + 5] = high;
    under(x, y, w * GLSL.UNDER_W / 2, h * GLSL.UNDER_L / 2, Math.cos(angle), Math.sin(angle));
  }
  // The dark between it and the ground, all round it whatever the light: with only the sun's shadow it floats.
  function under(x, y, w, h, c, s) {
    if (shadows.n >= shadows.max) return;
    const b = shadows.data;
    let o = shadows.n++ * SPRITE_FLOATS;
    b[o++] = x - w * c + h * s; b[o++] = y - w * s - h * c; b[o++] = 1; b[o++] = -1; b[o++] = 0; b[o++] = -UNDER_CAR;
    b[o++] = x + w * c + h * s; b[o++] = y + w * s - h * c; b[o++] = 1; b[o++] = -2; b[o++] = 0; b[o++] = -UNDER_CAR;
    b[o++] = x + w * c - h * s; b[o++] = y + w * s + h * c; b[o++] = 1; b[o++] = -2; b[o++] = 1; b[o++] = -UNDER_CAR;
    b[o++] = x - w * c - h * s; b[o++] = y - w * s + h * c; b[o++] = 1; b[o++] = -1; b[o++] = 1; b[o] = -UNDER_CAR;
  }
  // The shadow of box j under a light that shifts it by (sx, sy) a unit of height: what it covers itself is left out, so the two
  // sides that look away from the light, swept.
  function sweep(j, sx, sy) {
    const x = cars[j * 6], y = cars[j * 6 + 1], w = cars[j * 6 + 2], h = cars[j * 6 + 3], c = Math.cos(cars[j * 6 + 4]), s = Math.sin(cars[j * 6 + 4]), high = cars[j * 6 + 5];
    for (let i = 0; i < 2 && casters(); i++) { // half its width and length along the ground
      const k = (i ? -s * sx + c * sy : c * sx + s * sy) < 0 ? -0.5 : 0.5;
      const nx = (i ? -s * h : c * w) * k, ny = (i ? c * h : s * w) * k, ax = (i ? c * w : -s * h) / 2, ay = (i ? s * w : c * h) / 2, o = casts.n++ * SPRITE_FLOATS;
      // From SOLE up, and as much nearer the light: from 0 the map reads no shadow along its foot, and a strip of sun parts it from the car.
      const fx = x + nx - GLSL.SOLE * sx, fy = y + ny - GLSL.SOLE * sy;
      corner(o, fx - ax, fy - ay, GLSL.SOLE, -1, 0, 0); corner(o + 6, fx + ax, fy + ay, GLSL.SOLE, -1, 0, 0);
      corner(o + 12, x + nx + ax, y + ny + ay, high, -1, 0, 0); corner(o + 18, x + nx - ax, y + ny - ay, high, -1, 0, 0);
    }
  }
  // Whether person quad i casts: not who lies, or swims.
  const stands = (i) => people.data[i * SPRITE_FLOATS + 2] !== people.data[i * SPRITE_FLOATS + 14];
  const layPerson = (i) => { if (figures[i * 3 + 2]) layPart(i); else lay(people, i); };
  // The figure of quads i to j of the people's batch or the hero's, laid down from its feet: they are a little over the picture's foot, and the shadow starts behind them, as turning lowers one of them.
  // How far down the picture the feet are is 0.93 of the people's, and of the hero's what setHero was told.
  function lay(batch, i, j = i) {
    if (!folkCast || !casters()) return;
    const d = batch.data, p = i * SPRITE_FLOATS, q = j * SPRITE_FLOATS, foot = d[q + 13], size = foot - d[p + 1], soles = batch === people ? 0.93 : heroSoles, x = (d[p] + d[p + 6]) / 2, y = foot - size * (1.04 - soles), u0 = d[p + 3], v0 = d[p + 4], u1 = d[p + 9], v1 = d[q + 16];
    const o = casts.n++ * SPRITE_FLOATS, high = size * soles, under = v0 + (v1 - v0) * soles;
    const s = batch === people ? x - (d[q + 12] + d[q + 18]) / 2 : 0; // a swaying person's shadow keeps its feet; the hero's as it was
    corner(o, x - s, y, high, u0, v0, s - size / 2); corner(o + 6, x - s, y, high, u1, v0, s + size / 2); corner(o + 12, x - s, y, 0, u1, under, size / 2); corner(o + 18, x - s, y, 0, u0, under, -size / 2);
  }
  // The shadow of quad i of the people's batch when it is a part: as lay(), but of its square's figure, each row of the part
  // at its height over the feet, and nothing below them. One on another, the layers cast one shape: the casts write depth.
  function layPart(i) {
    if (!folkCast || !casters()) return;
    const d = people.data, p = i * SPRITE_FLOATS, size = figures[i * 3 + 2], cx = figures[i * 3], foot = figures[i * 3 + 1], top = foot - size;
    const t0 = (d[p + 1] - top) / size, t1 = (d[p + 13] - top) / size;
    if (t0 >= 0.93) return;
    const end = Math.min(t1, 0.93), u0 = d[p + 3], v0 = d[p + 4], u1 = d[p + 9], cut = (end - t0) / (t1 - t0), v1 = v0 + (d[p + 16] - v0) * cut;
    const y = foot - size * 0.11, x0 = d[p] - cx, x1 = d[p + 6] - cx, high = size * (0.93 - t0), low = size * (0.93 - end);
    const o = casts.n++ * SPRITE_FLOATS;
    const lean = (d[p + 18] - d[p]) * cut; // how much less aside the lower row is, when they sway
    corner(o, cx, y, high, u0, v0, x0); corner(o + 6, cx, y, high, u1, v0, x1); corner(o + 12, cx, y, low, u1, v1, x1 + lean); corner(o + 18, cx, y, low, u0, v1, x0 + lean);
  }
  // Light of w x h around (x, y) at height z, added to the sun's and the sky's. angle as in quad(); cone 1: the light leaves
  // the back edge and widens to the front. high 1: it is on a roof and lights roofs too. flat 1: a round one that throws no shadow.
  function light(x, y, z, w, h, r, g, b, angle = 0, cone = 0, high = 0, flat = 0) {
    if (lights.n >= MAX_LIGHTS) return;
    const m = lights.n * 5;
    lamps[m] = x; lamps[m + 1] = y; lamps[m + 2] = w / 2; lamps[m + 3] = 0.3 * r + 0.6 * g + 0.1 * b; lamps[m + 4] = cone || high || flat ? 1 : 0;
    const c = Math.cos(angle), s = Math.sin(angle), d = lights.data;
    let o = lights.n++ * 4 * LIGHT_FLOATS;
    for (let k = 0; k < 4; k++) { // same corners as quad(): so the same winding
      const u = k === 1 || k === 2 ? 1 : 0, v = k < 2 ? 0 : 1, dx = (u - 0.5) * w, dy = (v - 0.5) * h;
      d[o++] = x + dx * c - dy * s; d[o++] = y + dx * s + dy * c; d[o++] = z;
      d[o++] = u; d[o++] = v; d[o++] = cone + 4 * high;
      d[o++] = r; d[o++] = g; d[o++] = b;
    }
  }
  const pointers = (base = 0) => {
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, base);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, STRIDE, base + 12);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, STRIDE, base + 20);
  };
  const send = (batch, count) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteVB);
    gl.bufferSubData(gl.ARRAY_BUFFER, batch.offset, batch.filled[count]);
  };
  // Draws quads [first, first + count) of a batch already sent to the buffer.
  const elements = (batch, first, count) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteVB);
    pointers(batch.offset);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, spriteIB);
    gl.drawElements(gl.TRIANGLES, count * 6, gl.UNSIGNED_SHORT, first * 12); // 6 uint16 indices per quad
    stats.drawCalls++; stats.tris += count * 2;
  };
  // The people: photographs with soft edges, premultiplied, blended over what is there. upload: the batch is not in the buffer yet.
  const blended = (tex, batch, first, count, upload) => {
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (upload) send(batch, upload);
    elements(batch, first, count);
    gl.disable(gl.BLEND);
  };
  // People [first, first + count). With ghosts they write depth, so that a ghost does not cover who stands before them.
  const drawPeople = (first, count, upload, haunted) => {
    if (haunted) gl.depthMask(true);
    for (let i = first, j; i < first + count; i = j) { // run by run of those shaded alike (stand)
      for (j = i + 1; j < first + count && shadedAt[j] === shadedAt[i] && roomOn[j] === roomOn[i]; j++);
      gl.uniform1f(crowd.u.uStand, shadedAt[i]); gl.uniform1f(crowd.u.uRoom, roomOn[i]);
      blended(peopleTex, people, i, j - i, i === first ? upload : 0);
    }
    gl.uniform1f(crowd.u.uStand, 0); gl.uniform1f(crowd.u.uRoom, 0);
    if (haunted) gl.depthMask(false);
  };
  const drawSprites = (first, count) => {
    for (let i = first, j; i < first + count; i = j) { // those of the atlas and those of the sheet, run by run, in the queue's order
      for (j = i + 1; j < first + count && onAtlas[j] === onAtlas[i]; j++);
      gl.bindTexture(gl.TEXTURE_2D, onAtlas[i] ? atlasTex : sheetTex);
      elements(sprites, i, j - i);
    }
  };
  const use = (p) => gl.useProgram(p.prog);
  const bindUnit = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };
  // Draws indices [from, from + count) of a pack, joined with those asked for just before when they follow on; flush() draws the last.
  const run = { pack: null, ib: null, from: 0, count: 0 };
  const flush = () => {
    if (run.count) {
      gl.bindBuffer(gl.ARRAY_BUFFER, run.pack.vb);
      pointers();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, run.ib);
      gl.drawElements(gl.TRIANGLES, run.count, gl.UNSIGNED_SHORT, 2 * run.from);
      stats.drawCalls++; stats.tris += run.count / 3;
    }
    run.count = 0;
  };
  const join = (pack, ib, from, count) => {
    if (!count) return;
    if (run.count && (run.ib !== ib || run.from + run.count !== from)) flush();
    if (!run.count) { run.pack = pack; run.ib = ib; run.from = from; }
    run.count += count;
  };
  const joinChunk = (c, skip = 0) => { const e = entries.get(c); if (e) join(e.pack, e.pack.ib, e.start + skip, e.count - skip); };
  const makeShading = () => {
    const minmax = gl.getExtension("EXT_blend_minmax");
    if (!minmax) throw new Error("no EXT_blend_minmax: no shadows");
    shading = { max: minmax.MAX_EXT, high: null, soft: null, heights: null, blur: null };
    for (const [name, size] of [["high", HEIGHTS], ["soft", SOFT]]) {
      const tex = blank(size, size);
      shading[name] = { tex, fb: target(tex) };
      complete();
    }
    shading.heights = program(GLSL.HEIGHT_VERT, GLSL.HEIGHT_FRAG, "aSide", ["uShift", "uMap", "uChannel"], { uTex: 0 });
    shading.blur = program(GLSL.SOFT_VERT, GLSL.SOFT_FRAG, "aSide", ["uStep", "uSunny"], { uTex: 0 });
  };
  // The heights' map covers the view, and on towards where the shadows of what stands in it are read. It moves in whole steps
  // that are whole texels of both maps, and its size in steps of 64, so that no shadow swims with the camera.
  const placeMap = () => {
    if (!(strength > 0)) { // no sun: the view and 48 units a side, in steps of 64, so that it is seldom redrawn
      mapRect.w = Math.ceil((rect.w + 160) / 64) * 64; mapRect.h = Math.ceil((rect.h + 160) / 64) * 64;
      mapRect.x = Math.floor((rect.x - 48) / 64) * 64; mapRect.y = Math.floor((rect.y - 48) / 64) * 64;
      return;
    }
    const x = REACH * shiftX, y = REACH * shiftY;
    mapRect.w = Math.ceil((rect.w + Math.abs(x) + 24) / 64) * 64;
    mapRect.h = Math.ceil((rect.h + Math.abs(y) + 24) / 64) * 64;
    const sx = mapRect.w / 256, sy = mapRect.h / 256;
    mapRect.x = Math.floor((rect.x + Math.min(0, x) - 8) / sx) * sx;
    mapRect.y = Math.floor((rect.y + Math.min(0, y) - 8) / sy) * sy;
  };
  // Passes 1 and 2. False when there is no soft map this frame.
  const drawShadows = (nPeople, nHero) => {
    if (shading === false) return false;
    try { if (!shading) makeShading(); } catch (err) { report(err); gl.bindFramebuffer(gl.FRAMEBUFFER, null); dropShading(); shading = false; return false; }
    const sunny = strength > 0;
    if (!sunny && kept && keptStill === still && mapRect.x === keptRect.x && mapRect.y === keptRect.y && mapRect.w === keptRect.w && mapRect.h === keptRect.h) return true;
    kept = !sunny; keptStill = still; Object.assign(keptRect, mapRect);
    const n = shades.length ? visibleShadows(shades, mapRect, shiftX, shiftY, dark) : 0;
    let folk = 0;
    casts.n = 0;
    if (sunny && moving) {
      for (let j = 0; j < nCars; j++) sweep(j, shiftX, shiftY);
      if (peopleTex) for (let i = 0; i < nPeople; i++) if (stands(i)) layPerson(i);
      folk = casts.n;
      if (nHero && heroTex && !heroLies) lay(hero, 0, nHero - 1);
    }
    const all = casts.n, p = shading.heights, long = Math.hypot(shiftX, shiftY) || 1;
    casts.n = 0;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shading.high.fb);
    gl.viewport(0, 0, HEIGHTS, HEIGHTS);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    use(p);
    gl.uniform4f(p.u.uShift, shiftX, shiftY, shiftY / long, -shiftX / long);
    gl.uniform4f(p.u.uMap, mapRect.x, mapRect.y, 1 / mapRect.w, 1 / mapRect.h);
    gl.uniform4f(p.u.uChannel, 1, 0, 0, 0);
    gl.enable(gl.BLEND); gl.blendEquation(shading.max); gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    // The contact strips come first in each chunk: they stay when the city casts nothing.
    for (let i = 0; i < n; i++) {
      const c = dark[i], e = entries.get(c);
      if (e && !(c.live && !c.live.whole)) join(e.pack, e.pack.ib, e.start, sunny && still ? e.count : c.contact ?? 0);
    }
    flush();
    for (let i = 0; sunny && still && i < n; i++) { // what turns on its foot line: its shadow as much shorter
      const c = dark[i], tall = c.live && !c.live.whole ? c.live.tall : 0;
      if (!tall) continue;
      gl.uniform4f(p.u.uShift, shiftX * tall, shiftY * tall, shiftY / long, -shiftX / long);
      joinChunk(c);
      flush();
      gl.uniform4f(p.u.uShift, shiftX, shiftY, shiftY / long, -shiftX / long);
    }
    if (all) {
      gl.uniform4f(p.u.uChannel, 0, 1, 0, 0);
      send(casts, all);
      if (folk) { if (peopleTex) gl.bindTexture(gl.TEXTURE_2D, peopleTex); elements(casts, 0, folk); }
      if (all > folk) { gl.bindTexture(gl.TEXTURE_2D, heroTex); elements(casts, folk, all - folk); }
    }
    gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shading.soft.fb);
    gl.viewport(0, 0, SOFT, SOFT);
    use(shading.blur);
    gl.uniform2f(shading.blur.u.uStep, 1 / mapRect.w, 1 / mapRect.h);
    gl.uniform1f(shading.blur.u.uSunny, sunny ? 1 : 0);
    gl.bindTexture(gl.TEXTURE_2D, shading.high.tex);
    send(screen, 1);
    elements(screen, 0, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    return true;
  };
  const makeNight = () => {
    night = { pools: null, shade: null, vb: null, tex: null, fb: null, depth: null, w: 0, h: 0 };
    night.pools = program(GLSL.LIGHT_VERT, GLSL.LIGHT_FRAG, "aColor", ["uVP"]);
    night.shade = program(GLSL.SHADE_VERT, GLSL.SHADE_FRAG, "aShade", ["uVP"], { uTex: 0 });
    night.vb = buffer(gl.ARRAY_BUFFER, lights.data.byteLength, gl.DYNAMIC_DRAW);
    night.tex = blank(1, 1);
    night.depth = gl.createRenderbuffer(); // so that where two shadows of a lamp overlap only one darkens
    sizeNight();
    night.fb = target(night.tex);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, night.depth);
    complete();
  };
  const sizeNight = () => {
    night.w = Math.ceil(vw / MAP_SCALE); night.h = Math.ceil(vh / MAP_SCALE);
    gl.bindTexture(gl.TEXTURE_2D, night.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, night.w, night.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, night.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, night.w, night.h);
  };
  // The lamp that throws the shadow of who stands at (x, y): the strongest there of the wide round ones. Leaves which way, how
  // long a unit of height and how dark; false: none.
  let thrownX = 0, thrownY = 0, thrownDark = 0;
  const lampAt = (x, y, count) => {
    let best = 0, total = 0, from = -1;
    for (let i = 0, o = 0; i < count; i++, o += 5) {
      if (lamps[o + 4]) continue;
      const dx = x - lamps[o], dy = y - lamps[o + 1], r = lamps[o + 2], d2 = (dx * dx + dy * dy) / (r * r);
      if (d2 >= 1) continue;
      const v = (lamps[o + 3] * (1 - d2) * (1 - d2)) / (1 + 7 * d2);
      total += v;
      if (r >= 75 && v > best && dx * dx + dy * dy >= 1) { best = v; from = o; } // not a beacon on its own roof
    }
    if (from < 0) return false;
    const dx = x - lamps[from], dy = y - lamps[from + 1], away = Math.hypot(dx, dy);
    const long = Math.min(1.6, away / 48) / away;
    thrownX = dx * long; thrownY = dy * long; thrownDark = (0.65 * best) / total;
    return true;
  };
  // The casts from quad `from` on, laid on the ground by the lamp of lampAt(); their sixth number is then how dark.
  const throwFrom = (from) => {
    const d = casts.data, long = Math.hypot(thrownX, thrownY);
    for (let o = from * SPRITE_FLOATS; o < casts.n * SPRITE_FLOATS; o += FLOATS) {
      const h = d[o + 2], side = d[o + 5] / long;
      d[o] += h * thrownX + side * thrownY; d[o + 1] += h * thrownY - side * thrownX; d[o + 2] = 0; d[o + 5] = thrownDark;
    }
  };
  // What a lamp throws from the box of car j: one soft rounded box (SHADE_FRAG: u -1 to -2 across it, v along) over where it
  // stands and where its top lands.
  const boxed = (j) => {
    if (!casters()) return;
    const x = cars[j * 6], y = cars[j * 6 + 1], w = cars[j * 6 + 2] / 2, h = cars[j * 6 + 3] / 2, c = Math.cos(cars[j * 6 + 4]), s = Math.sin(cars[j * 6 + 4]), high = cars[j * 6 + 5];
    const tx = high * (c * thrownX + s * thrownY), ty = high * (c * thrownY - s * thrownX); // the throw, in the box's own frame
    const x0 = Math.min(0, tx) - w, x1 = Math.max(0, tx) + w, y0 = Math.min(0, ty) - h, y1 = Math.max(0, ty) + h, dark = Math.min(0.45, thrownDark), o = casts.n++ * SPRITE_FLOATS;
    corner(o, x + c * x0 - s * y0, y + s * x0 + c * y0, 0, -1, 0, dark); corner(o + 6, x + c * x1 - s * y0, y + s * x1 + c * y0, 0, -2, 0, dark);
    corner(o + 12, x + c * x1 - s * y1, y + s * x1 + c * y1, 0, -2, 1, dark); corner(o + 18, x + c * x0 - s * y1, y + s * x0 + c * y1, 0, -1, 1, dark);
  };
  // Pass 3. False when there is no lamps' map this frame.
  const drawLamps = (count, nPeople, nHero) => {
    if (night === false || !count) return false;
    try {
      if (!night) makeNight();
      else if (night.w !== Math.ceil(vw / MAP_SCALE) || night.h !== Math.ceil(vh / MAP_SCALE)) sizeNight();
    } catch (err) { report(err); gl.bindFramebuffer(gl.FRAMEBUFFER, null); dropNight(); night = false; return false; }
    let folk = 0;
    casts.n = 0;
    if (moving) {
      for (let j = 0; j < nCars; j++) if (lampAt(cars[j * 6], cars[j * 6 + 1], count)) boxed(j);
      if (peopleTex) for (let i = 0; i < nPeople; i++) {
        if (!stands(i)) continue;
        const d = people.data, p = i * SPRITE_FLOATS, part = figures[i * 3 + 2];
        if (!lampAt(part ? figures[i * 3] : (d[p] + d[p + 6]) / 2, part ? figures[i * 3 + 1] : d[p + 13], count)) continue;
        const from = casts.n;
        layPerson(i); throwFrom(from);
      }
      folk = casts.n;
      if (nHero && heroTex && !heroLies) {
        const d = hero.data;
        if (lampAt((d[0] + d[6]) / 2, d[(nHero - 1) * SPRITE_FLOATS + 13], count)) { lay(hero, 0, nHero - 1); throwFrom(folk); }
      }
    }
    const all = casts.n;
    casts.n = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, night.fb);
    gl.viewport(0, 0, night.w, night.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    use(night.pools);
    gl.uniformMatrix4fv(night.pools.u.uVP, false, vp);
    gl.bindBuffer(gl.ARRAY_BUFFER, night.vb);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, lights.filled[count]);
    for (let i = 0; i < 3; i++) gl.vertexAttribPointer(i, 3, gl.FLOAT, false, LIGHT_STRIDE, i * 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, spriteIB);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawElements(gl.TRIANGLES, count * 6, gl.UNSIGNED_SHORT, 0);
    stats.drawCalls++; stats.tris += count * 2;
    if (all) {
      use(night.shade);
      gl.uniformMatrix4fv(night.shade.u.uVP, false, vp);
      gl.enable(gl.DEPTH_TEST);
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      send(casts, all);
      if (folk) { gl.bindTexture(gl.TEXTURE_2D, peopleTex ?? zeroTex); elements(casts, 0, folk); }
      if (all > folk) { gl.bindTexture(gl.TEXTURE_2D, heroTex); elements(casts, folk, all - folk); }
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  };
  // What both programs of the picture are told each frame.
  const lightUp = (p, shaded) => {
    use(p);
    gl.uniformMatrix4fv(p.u.uVP, false, vp);
    gl.uniform3fv(p.u.uTo, toSun); gl.uniform3fv(p.u.uSun, sunRgb); gl.uniform3fv(p.u.uSky, skyRgb);
    gl.uniform4f(p.u.uMap, mapRect.x, mapRect.y, 1 / mapRect.w, 1 / mapRect.h);
    gl.uniform2f(p.u.uShift, shiftX, shiftY);
    gl.uniform1f(p.u.uCast, shaded ? Math.min(1, 4 * strength) : 0);
    gl.uniform2f(p.u.uScreen, 1 / vw, 1 / vh);
  };
  function draw() {
    const queued = sprites.n, nShadows = shadows.n, nPeople = people.n, nLights = lights.n, nHero = hero.n, nGhosts = ghosts.n, nPages = pages.n;
    const written = queued || nShadows || nPeople || nHero || nGhosts;
    const early = split < 0 ? 0 : split;
    sprites.n = shadows.n = people.n = lights.n = hero.n = ghosts.n = pages.n = 0;
    const mid = late < 0 ? queued : late, folk = late < 0 ? nPeople : latePeople;
    const over = Math.min(mid, top < 0 ? queued : Math.max(early, top));
    const sheeted = marked;
    marked = false;
    split = top = late = -1;
    stats.drawCalls = 0; stats.tris = 0;
    if (!ready()) { nCars = 0; onAtlas.fill(0); return; }
    if (steps.length) stepNormals();
    if (dirty) {
      perspective(proj, fov, aspect, Math.max(NEAR, camZ - TALLEST), camZ + UNDER);
      proj[9] = -eyeUp / (camZ * Math.tan(fov / 2));
      lookDown(view, camX, camY - eyeUp, camZ);
      mul(vp, proj, view);
      groundRect(rect, camX, camY, camZ, fov, aspect);
      screenH = rect.h;
      if (angle) {
        for (let j = 0; j < 16; j += 4) { const x = vp[j], y = vp[j + 1]; vp[j] = cos * x + sin * y / aspect; vp[j + 1] = cos * y - sin * aspect * x; }
        boxRound(rect, angle);
      }
      dirty = false;
    }
    placeMap();
    const shaded = drawShadows(nPeople, nHero);
    const glowing = drawLamps(nLights, nPeople, nHero);
    nCars = 0;
    gl.viewport(0, 0, vw, vh);
    gl.clearColor(0.1, 0.1, 0.12, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    lightUp(city, shaded);
    gl.uniform3fv(city.u.uZenith, zenith); gl.uniform3fv(city.u.uHorizon, horizon);
    gl.uniform3f(city.u.uEye, camX, camY - eyeUp, camZ);
    gl.uniform2f(city.u.uPx, 6 / vw, 6 / vh);
    gl.uniform1f(city.u.uDown, 1 / screenH);
    gl.uniform2f(city.u.uTurn, sin, 1 - cos);
    gl.uniform1f(city.u.uTime, clock); gl.uniform1f(city.u.uLit, lit);
    gl.uniform4f(city.u.uSee, seeX, seeY, seeBottom, seeScale); gl.uniform2f(city.u.uSide, seeWest, seeEast);
    bindUnit(1, atlasNormals ?? flatTex); bindUnit(2, groundNormals ?? flatTex);
    bindUnit(5, shaded ? shading.soft.tex : zeroTex); bindUnit(6, glowing ? night.tex : zeroTex);
    bindUnit(7, rippleTex);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    const n = visibleChunks(chunks, rect, vis);
    gl.uniform1f(city.u.uGround, 1);
    gl.disable(gl.CULL_FACE); // fronts drawn lifted leave slits where a neighbour's wall is seen from behind
    for (let i = 0; i < n; i++) { const c = vis[i]; if (!c.soft && !(c.live && !c.live.whole) && (c.phase === undefined || c.phase === step)) joinChunk(c); }
    flush();
    let soft = false;
    for (let i = 0; i < n; i++) if (vis[i].soft && (worn || vis[i].wear < vis[i].indices.length)) {
      if (!soft) { // the marks on the ground: blended over it, under the shadows and behind whatever stands on it
        soft = true;
        gl.uniform1f(city.u.uGround, 2);
        gl.depthMask(false);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
      joinChunk(vis[i], worn ? 0 : vis[i].wear);
    }
    if (soft) {
      flush();
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }
    if (nPages) { // after the ground's marks, writing depth: it hides what is behind it
      gl.uniform1f(city.u.uGround, 1);
      send(pages, nPages);
      gl.enable(gl.BLEND); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
      for (let i = 0; i < nPages; i += PAGE_STRIPS) { gl.blendColor(0, 0, 0, sheer[i / PAGE_STRIPS]); elements(pages, i, PAGE_STRIPS); }
      gl.disable(gl.BLEND);
    }
    gl.enable(gl.CULL_FACE);
    if (written) { // the rest is the sprites' program's
      lightUp(crowd, shaded);
      gl.uniform4fv(crowd.u.uPaint, paints); gl.uniform3fv(crowd.u.uHalf, halfway); gl.uniform3fv(crowd.u.uZenith, zenith); gl.uniform3fv(crowd.u.uHorizon, horizon); gl.uniform1f(crowd.u.uDown, 1 / screenH);
      gl.uniform3f(crowd.u.uEye, camX, camY - eyeUp, camZ); gl.uniform2f(crowd.u.uPx, 6 / vw, 6 / vh); gl.uniform2f(crowd.u.uTurn, sin, 1 - cos); gl.uniform1f(crowd.u.uStand, 0); gl.uniform1f(crowd.u.uRoom, 0);
      bindUnit(7, atlasNormals ?? flatTex); gl.activeTexture(gl.TEXTURE0);
      gl.uniform3fv(crowd.u.uGlint, glint); gl.uniform3fv(crowd.u.uSheen, sheen);
      if (peopleTex) { bindUnit(1, dyeTex); bindUnit(2, colourTex); gl.activeTexture(gl.TEXTURE0); }
    }
    if (queued) send(sprites, queued);
    // From here on the city hides what is behind it, but nothing writes depth: among themselves the queue order rules (people: far ones first).
    if (written) gl.depthMask(false);
    if (early) drawSprites(0, early);
    if (nShadows) { // blended over the ground
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      if (sheeted) gl.bindTexture(gl.TEXTURE_2D, sheetTex);
      send(shadows, nShadows);
      elements(shadows, 0, nShadows);
      gl.disable(gl.BLEND);
    }
    if (folk && peopleTex) drawPeople(0, folk, nPeople, nGhosts);
    if (over > early) drawSprites(early, over - early);
    if (mid > over) { // Kino's quad reaches past his collider and the camera follows him, so nothing may cover him
      gl.disable(gl.DEPTH_TEST);
      drawSprites(over, mid - over);
      gl.enable(gl.DEPTH_TEST);
    }
    if (nHero && heroTex) {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindTexture(gl.TEXTURE_2D, heroTex);
      send(hero, nHero);
      elements(hero, 0, nHero - heroDeep);
      gl.enable(gl.DEPTH_TEST);
      if (heroDeep) elements(hero, nHero - 1, 1); // whole where nothing is in front of him
      gl.disable(gl.BLEND);
    }
    if (nPeople > folk && peopleTex) drawPeople(folk, nPeople - folk, folk ? 0 : nPeople, nGhosts);
    if (queued > mid) drawSprites(mid, queued - mid);
    if (nGhosts) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      send(ghosts, nGhosts);
      elements(ghosts, 0, nGhosts);
      gl.disable(gl.BLEND);
    }
    if (written) gl.depthMask(true); // clear() needs it
    onAtlas.fill(0);
  }

  const onLost = (e) => { e?.preventDefault?.(); lost = true; out.available = false; forget(); };
  const onRestored = () => {
    lost = false;
    try { build(); out.available = true; } catch (err) { report(err); release(); onError?.(err); }
  };
  function destroy() {
    canvas.removeEventListener?.("webglcontextlost", onLost);
    canvas.removeEventListener?.("webglcontextrestored", onRestored);
    if (gl && !lost) release();
    out.available = false;
    gl = null;
  }

  try {
    gl = canvas.getContext?.("webgl", ctxOpts) ?? canvas.getContext?.("experimental-webgl", ctxOpts) ?? null;
    if (!gl) return out;
    build();
  } catch (err) {
    report(err);
    if (gl) release();
    gl = null;
    return out;
  }
  canvas.addEventListener?.("webglcontextlost", onLost);
  canvas.addEventListener?.("webglcontextrestored", onRestored);
  out.available = true;
  return out;
}
