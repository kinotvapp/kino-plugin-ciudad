// Top-down WebGL 1 city renderer for Kino canvas games (MIT, no dependencies beyond the kit).
// One program, static chunk VBOs (from td-mesh.mjs) drawn when they touch the camera's ground rect, then the sprite
// batch's ground marks, the ground shadows, the people, the rest of the sprites, the hero, the people and sprites queued
// after him and the see-through pieces of the atlas, all from one dynamic buffer.
// The marks of the city's ground (td-mesh.mjs's soft chunks) are blended over it before anything else, so that shadows fall on both.
// At night a small light map (the hour's colour plus the queued lights) is drawn first, so a tiled GPU does not have to
// leave the picture half way, and multiplied over the finished picture; then the lit windows are added. Its objects are made the first night.
// The vehicles shine as paint does: a second picture of the sheet's layout (tools/car_shine.py: normals and gloss) is lit by the sun
// of the hour, turned with each. A vehicle's quad says so in its shade, under -999, with how it is turned.
// While the sun is out, shadows are laid on the ground before the people. All of them are at one height, where they write depth
// and have to be nearer than what is there: where two overlap only the first is painted. (The camera looks straight down, so that
// height is one exact depth; a stencil would do the same and ask every phone for one more buffer.)
// Nothing called per frame allocates.
import { LEAN_FROM, LEAN_MOST, perspective, lookDown, mul, groundRect } from "./td-math.mjs";
import { FACING, visibleChunks } from "./td-mesh.mjs";
import { visibleShadows } from "./td-shadow.mjs";

// Camera z ~675..1066 and roofs up to 8 floors (256): a tight depth range keeps 16-bit phone depth buffers precise.
const NEAR = 300, FAR = 1400;
export const CLIP = { NEAR, FAR };
// A person in parts is three quads of the people's batch, and three of the casts'.
const MAX_SPRITES = 192, MAX_PEOPLE = 192, MAX_SHADOWS = 96, MAX_GHOSTS = 10, MAX_LIGHTS = 128, MAX_CASTS = 256, FLOATS = 6, STRIDE = FLOATS * 4, SPRITE_FLOATS = 4 * FLOATS;
// The batches are drawn with one list of indices, long enough for the longest.
const MAX_QUADS = Math.max(MAX_SPRITES, MAX_PEOPLE, MAX_SHADOWS, MAX_LIGHTS, MAX_CASTS);
// How much nearer the eye each layer of a person in parts is than the one under it: they are on one plane, and where the
// people write depth (with ghosts) an equal depth would not pass. Some three steps of a 16-bit buffer at the far end.
const LAYER_LIFT = 0.15;
const LIGHT_FLOATS = 9, LIGHT_STRIDE = LIGHT_FLOATS * 4, MAP_SCALE = 4; // the light map is 1/MAP_SCALE of the canvas each way
const DYE_ROWS = 256; // of the people's colour table, four colours a row
const TURNS = 256; // the steps of a turn that a vehicle's shade tells

// Where what is built is drawn: td-math.mjs's leanOf. Of the city only, not what moves about it, nor what stands on the ground (STANDS).
const LEAN = `vec3 lean(vec3 p) { return vec3(p.x, p.y - clamp(p.z - ${LEAN_FROM}.0, 0.0, ${LEAN_MOST}.0), p.z); }`;
// The facing given here to the trees, posts and other single pictures that stand up from the ground: lit as what is flat, never moved
// off their foot. Nothing else rises from under LEAN_FROM to over it in one piece but the walls, which say where they face.
const STANDS = 9;
/** Marks them in vertices of td-mesh.mjs's, four a picture; returns how many. */
export function markStanding(v) {
  let n = 0;
  for (let o = 0; o < v.length; o += SPRITE_FLOATS) {
    if (v[o + 5] >= FACING) continue;
    const a = v[o + 2], b = v[o + 14]; // two opposite corners
    if (Math.min(a, b) >= LEAN_FROM || Math.max(a, b) <= LEAN_FROM) continue;
    for (let k = 5; k < SPRITE_FLOATS; k += FLOATS) v[o + k] += STANDS * FACING;
    n++;
  }
  return n;
}

// invariant: the lit windows are drawn again exactly where the walls are.
const VERT = `invariant gl_Position;
attribute vec3 aPos;
attribute vec2 aUv;
attribute float aShade;
uniform mat4 uVP;
uniform vec3 uFaces[9];
uniform vec3 uHalf; // half way between the sun and the eye, which looks straight down
uniform float uGround; // while the city is drawn, not 0: a u over 1 is then the ground's texture, at u - 1. 1: its surfaces, 2: the marks on them
varying vec2 vUv;
varying float vShade;
varying float vGround;
varying vec3 vSun;
varying vec3 vShine; // of a vehicle, uHalf as its drawing sees it: x to its right, y to its rear. z 0: not one
${LEAN}
void main() {
  float shade = aShade;
  vShine = vec3(0.0);
  if (aShade < -999.0) { // a vehicle: -1000 - 8 * its turn - its shade
    float k = -aShade - 1000.0, turn = floor(k / 8.0), a = turn * ${(2 * Math.PI) / TURNS}, c = cos(a), s = sin(a);
    shade = k - 8.0 * turn;
    vShine = vec3(c * uHalf.x + s * uHalf.y, c * uHalf.y - s * uHalf.x, uHalf.z);
  }
  float facing = max(0.0, floor(shade / ${FACING}.0)), ground = uGround > 0.5 ? step(1.0, aUv.x) : 0.0;
  vGround = uGround * ground; vUv = vec2(aUv.x - ground, aUv.y);
  vShade = shade - ${FACING}.0 * facing;
  bool stands = facing > ${STANDS}.0 - 0.5;
  if (stands) facing = 0.0;
  vSun = uFaces[int(facing + 0.5)];
  gl_Position = uVP * vec4(uGround > 0.5 && !stands ? lean(aPos) : aPos, 1.0);
}`;
const FRAG = `precision mediump float;
#ifdef GL_FRAGMENT_PRECISION_HIGH
#define UV highp
#else
#define UV mediump
#endif
uniform sampler2D uTex;
uniform sampler2D uGroundTex;
uniform sampler2D uDye; // the people's: how much of each of its four colours a pixel shows
uniform sampler2D uColours; // and the colours, a row each look
uniform sampler2D uShine; // the vehicles': normal across, normal along, gloss
uniform vec3 uGlint; // the sun's light on their paint
uniform vec3 uSheen; // and the sky's
varying UV vec2 vUv; // 16 bits would tell only half of a 2048 px texture's columns apart
varying float vShade;
varying float vGround;
varying vec3 vSun;
varying vec3 vShine;
float bayer(vec2 p) { p = mod(floor(p), 2.0); return 2.0 * abs(p.x - p.y) + p.y; } // 0 to 3
vec4 colour(float k, float row) { return texture2D(uColours, vec2(0.125 + 0.25 * k, (row + 0.5) / ${DYE_ROWS}.0)); }
// w of a colour under the pixel's light: a very light one (its alpha) is shaded deeper, to keep its folds.
vec3 lit(float w, vec4 k, float light) { return w * pow(light, 0.8 * k.a) * k.rgb; }
// A vehicle's colour with what its paint and glass give back: the sun where the body turns it to the eye, wider and fainter the
// less it shines, a little of the paint's colour in it; and the sky where the body curves away.
vec3 shone(vec3 paint) {
  vec3 m = texture2D(uShine, vUv).rgb;
  vec2 xy = (m.rg * 255.0 - 128.0) / 127.0;
  vec3 n = vec3(xy, sqrt(max(0.0, 1.0 - dot(xy, xy))));
  float g = m.b, at = max(dot(n, vShine), 0.0), rim = 1.0 - n.z;
  float spark = pow(at, 8.0 + 130.0 * g * g * g) * g * g * 1.5, broad = pow(at, 12.0) * g * 0.6; // the sun itself, and its light spread by the paint, of its colour
  float deep = max(paint.r, max(paint.g, paint.b)); // a dark paint gives back less
  vec3 back = spark * (0.6 + 0.4 * deep) * mix(vec3(1.0), paint, 0.35) * uGlint + broad * paint * uGlint + min(1.0, 2.0 * rim) * g * (0.4 + 0.6 * deep) * uSheen;
  paint *= 1.0 - 0.38 * g * (1.0 - at * at * at) * uGlint.g; // metal: darker where it turns from the sun
  return paint + back * (1.0 - 0.6 * paint);
}
void main() {
  if (vGround > 1.5) { // a mark on the ground, premultiplied: its shade is how much of it shows
    gl_FragColor = texture2D(uGroundTex, vUv) * vShade;
    return;
  }
  if (vShade < -15.0) { // a neighbour: -16 - their row of colours. uTex holds what is not dyed, premultiplied; uDye the rest
    vec4 d = texture2D(uTex, vUv);
    if (d.a < 0.02) discard; // nothing there: it writes no depth
    vec4 w = texture2D(uDye, vUv); // the fourth amount is in the upper half of alpha (tools/make_citizens.py)
    float row = floor(-vShade - 15.5);
    float low = (1.0 - w.a) * 2.0, light = clamp((1.6 * (w.r + w.g + w.b + low) + min(d.r, min(d.g, d.b))) / d.a, 0.001, 1.0);
    vec3 c = d.rgb + 1.6 * (lit(w.r, colour(0.0, row), light) + lit(w.g, colour(1.0, row), light) + lit(w.b, colour(2.0, row), light) + lit(low, colour(3.0, row), light));
    gl_FragColor = vec4(min(c, vec3(d.a)), d.a);
    return;
  }
  if (vShade < -11.5) { // a puff of dust: soft to its rim, as see-through as -12 - shade
    vec2 d = vUv * 2.0 - 1.0;
    float in_ = max(0.0, 1.0 - dot(d, d));
    gl_FragColor = vec4(0.74, 0.68, 0.59, (-12.0 - vShade) * in_ * in_);
    return;
  }
  if (vShade < -9.0) { // a ghost: the atlas, cut as below, then as see-through as -10 - shade
    vec4 g = texture2D(uTex, vUv);
    if (g.a < 0.5) discard;
    gl_FragColor = vec4(g.rgb, -10.0 - vShade);
    return;
  }
  if (vShade < -1.5) { // the hero: premultiplied, soft edges blended; -2 - shade, and 4 less for what is faint of him behind something
    vec4 k = texture2D(uTex, vUv);
    if (k.a < 0.02) discard; // nothing there: it writes no depth
    float s = -2.0 - vShade, seen = 1.0;
    if (s > 3.5) { s -= 4.0; seen = 0.35; }
    gl_FragColor = vec4(min(k.rgb * s, vec3(k.a)), k.a) * seen;
    return;
  }
  if (vShade < 0.0) { // ground shadow: uv runs 0..1 over the quad; dark in the middle, gone at the rim of the inscribed ellipse
    vec2 d = vUv - 0.5;
    float in_ = max(0.0, 1.0 - 4.0 * dot(d, d));
    gl_FragColor = vec4(0.0, 0.0, 0.0, -0.45 * vShade * in_);
    return;
  }
  vec4 c;
  if (vGround > 0.5) c = texture2D(uGroundTex, vUv); else c = texture2D(uTex, vUv);
  if (c.a < 0.5) discard;
  if (vShade > 3.5) { // 4 to 5: dissolves, pixel by pixel in 16 steps
    vec2 p = gl_FragCoord.xy / 2.0;
    if ((4.0 * bayer(p) + bayer(p / 2.0) + 0.5) / 16.0 < vShade - 4.0) discard;
    gl_FragColor = vec4(vShine.z > 0.0 ? shone(c.rgb) : c.rgb, 1.0);
    return;
  }
  vec3 seen = c.rgb * vShade * vSun;
  gl_FragColor = vec4(vShine.z > 0.0 ? shone(seen) : seen, 1.0);
}`;
const FACES = new Float32Array([1, 0.75, 0.9, 1, 0.72, 0.55, 0.7, 0.85, 0.7].flatMap((v) => [v, v, v])); // until sun() says
// td-shadow.mjs's vertices: x, y, height, u, v, side; all of them end at the shadows' height.
const CAST_VERT = `attribute vec3 aPos;
attribute vec2 aUv;
attribute float aSide;
uniform mat4 uVP;
uniform vec4 uShift;
varying vec2 vUv;
void main() { vUv = aUv; gl_Position = uVP * vec4(aPos.xy + aPos.z * uShift.xy + aSide * uShift.zw, 1.0, 1.0); }`;
const CAST_FRAG = `precision mediump float;
uniform sampler2D uTex;
uniform float uDark;
varying vec2 vUv;
void main() {
  float a = texture2D(uTex, vUv, -1.0).a; // sharper: laid short at noon, a lamp's thin post would fade out
  if (vUv.x >= 0.0 && a < 0.4) discard;
  gl_FragColor = vec4(0.03, 0.05, 0.14, uDark);
}`;
// The glass of the atlas has alpha 0.8. A window's number comes from its cell and its floor, a little inside its wall.
const GLASS_VERT = `invariant gl_Position;
attribute vec3 aPos;
attribute vec2 aUv;
attribute float aShade;
uniform mat4 uVP;
varying vec2 vUv;
varying vec3 vAt;
${LEAN}
void main() {
  float to = floor(aShade / ${FACING}.0) - 5.0;
  vec2 out_ = to < 0.5 ? vec2(0.0, -1.0) : to < 1.5 ? vec2(1.0, 0.0) : to < 2.5 ? vec2(0.0, 1.0) : vec2(-1.0, 0.0);
  vUv = aUv; vAt = (aPos - vec3(out_ * 4.0, 0.0)) / 32.0;
  gl_Position = uVP * vec4(lean(aPos), 1.0);
}`;
const GLASS_FRAG = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uTex;
uniform float uLit;
varying vec2 vUv;
varying vec3 vAt;
void main() {
  vec4 c = texture2D(uTex, vUv);
  float a = c.a;
  vec3 p = fract(floor(vAt) * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  float n = fract((p.x + p.y) * p.z), warm = fract((p.y + p.z) * p.x);
  if (a < 0.7 || a > 0.9 || n >= uLit) discard;
  // A room, not a patch: some dimmer, the lamp by the ceiling, curtains in folds, and what the glass itself shows.
  float room = 0.55 + 0.5 * fract(37.0 * warm + n), lamp = mix(0.45, 1.05, smoothstep(0.15, 0.85, fract(vAt.z)));
  float folds = 0.84 + 0.16 * sin(6.2832 * (5.0 * (vAt.x + vAt.y) + warm)), seen = clamp(0.45 + 4.0 * dot(c.rgb, vec3(0.3, 0.6, 0.1)), 0.55, 1.2);
  gl_FragColor = vec4(mix(vec3(0.85, 0.52, 0.2), vec3(0.8, 0.68, 0.46), warm) * room * lamp * folds * seen * smoothstep(0.7, 0.75, a) * smoothstep(0.9, 0.85, a), 1.0);
}`;
const LIGHT_VERT = `attribute vec3 aPos;
attribute vec3 aUv;
attribute vec3 aColor;
uniform mat4 uVP;
varying vec3 vUv;
varying vec3 vColor;
void main() { vUv = aUv; vColor = aColor; gl_Position = uVP * vec4(aPos, 1.0); }`;
// uv.z: 0 a round pool, 1 a cone that leaves the v = 1 edge and widens towards v = 0, 2 a car's beam: such a cone without an edge.
const LIGHT_FRAG = `precision mediump float;
varying vec3 vUv;
varying vec3 vColor;
void main() {
  vec2 p = vUv.xy * 2.0 - 1.0;
  float pool = max(0.0, 1.0 - dot(p, p));
  float side = p.x / mix(1.0, 0.3, vUv.y);
  float cone = max(0.0, 1.0 - side * side) * vUv.y * smoothstep(0.0, 0.06, 1.0 - vUv.y);
  if (vUv.z > 1.5) {
    float far = 1.0 - vUv.y, wide = p.x / mix(0.42, 1.0, far);
    float soft = max(0.0, 1.0 - wide * wide);
    cone = soft * soft * vUv.y * vUv.y * smoothstep(0.0, 0.16, far);
  }
  gl_FragColor = vec4(vColor * mix(pool * pool, cone, min(vUv.z, 1.0)), 1.0);
}`;

/** Returns { available, setAtlas, setGround, setSprites, patchSprites, setShine, setPeople, setHero, upload, phase, resize, setCamera, sprite, quad, person, part, hero,
 *  ghost, shadow, puff, cast, sun, windows, wear, ambient, light, draw, stats, destroy, error? }.
 *  onError(err) is called when a lost context cannot be rebuilt on restore (the renderer then stays unavailable). */
export function createTopdown(canvas, { kino, onError } = {}) {
  const ctxOpts = { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false, depth: true, stencil: false };
  const stats = { drawCalls: 0, tris: 0 };
  const proj = new Float32Array(16), view = new Float32Array(16), vp = new Float32Array(16);
  const rect = { x: 0, y: 0, w: 0, h: 0 }, reach = { x: 0, y: 0, w: 0, h: 0 }; // reach: with what stands south of it and leans in
  // A CPU-side batch of quads and its place (byte offset) in the dynamic buffer. filled[n] = view of the first n quads,
  // so bufferSubData uploads only those without allocating. n = quads queued this frame.
  const makeBatch = (max, offset, floats = SPRITE_FLOATS) => {
    const data = new Float32Array(max * floats), filled = [];
    for (let n = 0; n <= max; n++) filled.push(data.subarray(0, n * floats));
    return { data, filled, offset, max, n: 0 };
  };
  const sprites = makeBatch(MAX_SPRITES, 0);
  const shadows = makeBatch(MAX_SHADOWS, sprites.data.byteLength);
  const people = makeBatch(MAX_PEOPLE, shadows.offset + shadows.data.byteLength);
  const screen = makeBatch(1, people.offset + people.data.byteLength); // the light map's quad
  const hero = makeBatch(3, screen.offset + screen.data.byteLength);
  const ghosts = makeBatch(MAX_GHOSTS, hero.offset + hero.data.byteLength);
  const casts = makeBatch(MAX_CASTS, ghosts.offset + ghosts.data.byteLength); // cars, then people, then the hero
  const lights = makeBatch(MAX_LIGHTS, 0, 4 * LIGHT_FLOATS); // in a buffer of its own
  // Of each quad of the people's batch that is a part: the middle of its figure's square, the y of its feet and its size; size
  // 0: the quad is the whole square.
  const figures = new Float32Array(MAX_PEOPLE * 3);
  const spriteIdx = new Uint16Array(MAX_QUADS * 6);
  for (let i = 0, q = 0; i < MAX_QUADS; i++, q += 4) spriteIdx.set([q, q + 1, q + 2, q, q + 2, q + 3], i * 6);
  const vis = [], dark = [], sky = [1, 1, 1], faces = new Float32Array(FACES);
  let shiftX = 0, shiftY = 1, strength = 0, still = true, moving = true, lit = 0, shades = [];
  const halfway = new Float32Array([0, 0, 1]), glint = new Float32Array(3), sheen = new Float32Array([0.2, 0.24, 0.32]);

  let gl = null, lost = false;
  let prog = null, vs = null, fs = null, uVP = null, uFaces = null, uGround = null, uHalf = null, uGlint = null, uSheen = null, atlasTex = null, sheetTex = null, peopleTex = null, spriteVB = null, spriteIB = null;
  let heroTex = null, heroImg = null, heroCols = 1, heroRows = 1, heroSoles = 0.93, heroLies = false, heroDeep = 0; // heroDeep: its last quad is depth tested
  let dyeTex = null, colourTex = null, dyeImg = null, colourData = null;
  let shineTex = null, shineImg = null; // the vehicles' shine; no texture: they are drawn without
  let groundTex = null, groundImg = null, worn = true; // worn: the marks of wear are drawn too, not only the paint
  let night = null, nightFailed = false; // night: { prog, vs, fs, uVP, vb, tex, fb, w, h }
  let casting = null, glass = null; // the programs of the shadows and of the windows, made when first needed; false: this device cannot
  const entries = new Map(), packs = []; // chunk -> { pack, base: its first vertex, start, count: its indices, upperStart }; a pack: { vb, ib, upper, chunks }
  let sheetPatch = null; // { img, x, y }: a piece of the sheet painted over
  let atlasImg = null, sheetImg = null, cols = 1, rows = 1, chunks = [], step = 0;
  let peopleImg = null, peopleCols = 1, peopleRows = 1;
  let vw = canvas.width || 1, vh = canvas.height || 1, aspect = vw / vh;
  let camX = 0, camY = 0, camZ = 333, fov = Math.PI / 3, eyeUp = 0, dirty = true;
  let split = -1; // sprites queued before the frame's first person() or shadow(): ground marks, drawn under them
  let top = -1; // sprites queued before the frame's first sprite() (Kino, last in the queue): roofs hide those, never him
  let late = -1, latePeople = 0; // sprites and people queued before hero(): those queued after it are drawn over him

  const out = { available: false, stats, setAtlas, setGround, setSprites, patchSprites, setShine, setPeople, setHero, upload, phase, resize, setCamera, sprite, quad, person, part, hero: putHero, ghost, shadow, puff, cast, sun, windows, wear, ambient, light, draw, destroy };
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
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    shineTex = texture(shineImg, false, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    gl.activeTexture(gl.TEXTURE0);
  };
  const lightPaint = () => { gl.uniform3fv(uHalf, halfway); gl.uniform3fv(uGlint, glint); gl.uniform3fv(uSheen, sheen); };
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
  const makeChunks = () => {
    for (const list of [chunks, shades]) for (let i = 0; i < list.length;) {
      const pack = { vb: null, ib: null, upper: null, chunks: [] };
      let verts = 0, count = 0;
      while (i < list.length && verts + list[i].vertices.length / FLOATS <= 65536) {
        const c = list[i++];
        entries.set(c, { pack, base: verts, start: count, count: c.indices.length, upperStart: 0 });
        pack.chunks.push(c); verts += c.vertices.length / FLOATS; count += c.indices.length;
      }
      const v = new Float32Array(verts * FLOATS);
      for (const c of pack.chunks) v.set(c.vertices, entries.get(c).base * FLOATS);
      if (list === chunks) markStanding(v);
      pack.vb = buffer(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
      pack.ib = indices(pack, "indices", count);
      packs.push(pack);
    }
  };
  // One list of the pack's chunks' own, moved to where their vertices are.
  const indices = (pack, name, count) => {
    const all = new Uint16Array(count);
    let o = 0;
    for (const c of pack.chunks) { const e = entries.get(c), list = c[name] ?? []; if (name === "upper") e.upperStart = o; for (let k = 0; k < list.length; k++) all[o++] = list[k] + e.base; }
    return buffer(gl.ELEMENT_ARRAY_BUFFER, all, gl.STATIC_DRAW);
  };
  const dropChunks = () => { for (const p of packs) { gl.deleteBuffer(p.vb); gl.deleteBuffer(p.ib); if (p.upper) gl.deleteBuffer(p.upper); } packs.length = 0; entries.clear(); };

  // (Re)create everything from what was last passed in: at start and after a context restore.
  const build = () => {
    vs = compile(gl.VERTEX_SHADER, VERT);
    fs = compile(gl.FRAGMENT_SHADER, FRAG);
    prog = link(vs, fs, ["aPos", "aUv", "aShade"]);
    gl.useProgram(prog); // stays bound: only the light map uses another
    uVP = gl.getUniformLocation(prog, "uVP");
    uFaces = gl.getUniformLocation(prog, "uFaces");
    gl.uniform1i(gl.getUniformLocation(prog, "uTex"), 0);
    gl.uniform1i(gl.getUniformLocation(prog, "uDye"), 1);
    gl.uniform1i(gl.getUniformLocation(prog, "uColours"), 2);
    gl.uniform1i(gl.getUniformLocation(prog, "uGroundTex"), 3);
    uGround = gl.getUniformLocation(prog, "uGround");
    gl.uniform1i(gl.getUniformLocation(prog, "uShine"), 4);
    uHalf = gl.getUniformLocation(prog, "uHalf"); uGlint = gl.getUniformLocation(prog, "uGlint"); uSheen = gl.getUniformLocation(prog, "uSheen");
    lightPaint();
    gl.uniform3fv(uFaces, faces);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
    // lookDown mirrors the axes: outward faces (CCW around their normal in world space) land clockwise on screen.
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CW);
    gl.clearColor(0.1, 0.1, 0.12, 1);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
    spriteVB = buffer(gl.ARRAY_BUFFER, casts.offset + casts.data.byteLength, gl.DYNAMIC_DRAW);
    spriteIB = buffer(gl.ELEMENT_ARRAY_BUFFER, spriteIdx, gl.STATIC_DRAW);
    if (atlasImg) { atlasTex = texture(atlasImg); sharp(8); }
    if (groundImg) makeGround();
    if (sheetImg) { sheetTex = texture(sheetImg); if (sheetPatch) paintPatch(); }
    if (heroImg) heroTex = texture(heroImg, true);
    if (shineImg) makeShine();
    if (peopleImg) { peopleTex = texture(peopleImg, true, false); dyeing(); }
    makeChunks();
    gl.viewport(0, 0, vw, vh);
    dirty = true;
  };
  const forget = () => { night = casting = glass = null; nightFailed = false; prog = vs = fs = uVP = uFaces = uGround = uHalf = uGlint = uSheen = shineTex = groundTex = atlasTex = sheetTex = peopleTex = dyeTex = colourTex = heroTex = spriteVB = spriteIB = null; packs.length = 0; entries.clear(); };
  const dropNight = () => {
    if (!night) return;
    gl.deleteFramebuffer(night.fb); gl.deleteTexture(night.tex); gl.deleteBuffer(night.vb);
    gl.deleteShader(night.vs); gl.deleteShader(night.fs); gl.deleteProgram(night.prog);
    night = null;
  };
  const extra = (vert, frag, names) => {
    const p = { vs: null, fs: null, prog: null };
    try {
      p.vs = compile(gl.VERTEX_SHADER, vert); p.fs = compile(gl.FRAGMENT_SHADER, frag);
      p.prog = link(p.vs, p.fs, ["aPos", "aUv", names[0]]);
      p.at = names.slice(1).map((n) => gl.getUniformLocation(p.prog, n));
      return p;
    } catch (err) { report(err); dropExtra(p); return false; }
  };
  const dropExtra = (p) => { if (p) { gl.deleteShader(p.vs); gl.deleteShader(p.fs); gl.deleteProgram(p.prog); } };
  const teardown = () => {
    dropChunks(); dropNight(); dropExtra(casting); dropExtra(glass);
    gl.deleteBuffer(spriteVB); gl.deleteBuffer(spriteIB);
    gl.deleteTexture(atlasTex); gl.deleteTexture(sheetTex);
    if (groundTex) gl.deleteTexture(groundTex);
    if (peopleTex) { gl.deleteTexture(peopleTex); gl.deleteTexture(dyeTex); gl.deleteTexture(colourTex); }
    if (heroTex) gl.deleteTexture(heroTex);
    if (shineTex) gl.deleteTexture(shineTex);
    gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteProgram(prog);
    forget();
  };
  // Free what exists and hand the context back: old WebViews cap the number of live contexts.
  const release = () => { try { teardown(); } catch { /* the context is already gone */ } gl.getExtension?.("WEBGL_lose_context")?.loseContext(); };

  function setAtlas(img) {
    atlasImg = img;
    if (!ready()) return;
    gl.deleteTexture(atlasTex);
    atlasTex = texture(img); sharp(8);
  }
  /** The ground's own texture: the chunks take it where u is over 1. */
  function setGround(img) {
    groundImg = img;
    if (!ready()) return;
    if (groundTex) gl.deleteTexture(groundTex);
    makeGround();
  }
  function setSprites(img, c, r) {
    sheetImg = img; cols = c; rows = r;
    if (!ready()) return;
    gl.deleteTexture(sheetTex);
    sheetTex = texture(img);
    if (sheetPatch) paintPatch();
  }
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
  function upload(list, cast = []) {
    if (ready()) dropChunks();
    chunks = list; shades = cast;
    if (ready()) makeChunks();
  }
  // Which chunks with a `phase` are drawn; those without one always are.
  function phase(n) { step = n; }
  function resize(cssW, cssH, scale = 1) {
    vw = Math.max(1, Math.round(cssW * scale)); vh = Math.max(1, Math.round(cssH * scale));
    canvas.width = vw; canvas.height = vh;
    if (canvas.style) { canvas.style.width = cssW + "px"; canvas.style.height = cssH + "px"; }
    aspect = cssH > 0 ? cssW / cssH : 1;
    dirty = true;
    if (ready()) gl.viewport(0, 0, vw, vh);
  }
  // up: how far up from (x, y) the eye stands, the picture staying where it is: the ground shows the same, and what has a height leans
  // away from there.
  function setCamera(x, y, z, fovYRad, up = 0) {
    camX = x; camY = y; camZ = z; fov = fovYRad; eyeUp = up; dirty = true;
  }
  // Ground-parallel quad centred on (x, y) at height z. h runs along the sprite's up (the v0 edge is the front), w across.
  // angle (radians) turns it clockwise on screen from facing up (-y): east = PI/2, i.e. atan2(hx, -hy). shade > 1 brightens; 4 to 5: it
  // dissolves, whole at 4 and gone at 5.
  // A rotation keeps the winding, so the culling is the same as the roofs at every angle. metal: it is a vehicle's drawing,
  // and shines.
  function quad(x, y, z, w, h, u0, v0, u1, v1, angle = 0, shade = 1, metal = false) {
    if (sprites.n >= MAX_SPRITES) return;
    if (metal && shineTex) shade = -1000 - 8 * (Math.round(angle * TURNS / (2 * Math.PI)) & (TURNS - 1)) - shade;
    const c = Math.cos(angle), s = Math.sin(angle), hw = w / 2, hh = h / 2;
    // corner (dx, dy) in the unrotated frame -> (x + dx*c - dy*s, y + dx*s + dy*c)
    const b = sprites.data;
    let o = sprites.n * SPRITE_FLOATS;
    b[o++] = x - hw * c + hh * s; b[o++] = y - hw * s - hh * c; b[o++] = z; b[o++] = u0; b[o++] = v0; b[o++] = shade;
    b[o++] = x + hw * c + hh * s; b[o++] = y + hw * s - hh * c; b[o++] = z; b[o++] = u1; b[o++] = v0; b[o++] = shade;
    b[o++] = x + hw * c - hh * s; b[o++] = y + hw * s + hh * c; b[o++] = z; b[o++] = u1; b[o++] = v1; b[o++] = shade;
    b[o++] = x - hw * c - hh * s; b[o++] = y - hw * s + hh * c; b[o++] = z; b[o++] = u0; b[o++] = v1; b[o] = shade;
    sprites.n++;
  }
  // Screen-aligned quad of sheet cell (col, row), never hidden: from the frame's first one on, nothing queued is.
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
  // Square ground quad of people cell (col, row); lean raises the upper edge above z, like the buildings. Every cell has a
  // clear border, so the soft filtering takes nothing from the next one. The cell is (col, row) in setPeople's img, whose
  // alpha is the figure's shape; dye: the row of its colours. With no lean they lie, or swim: no shadow of theirs.
  function person(x, y, z, size, col, row, mirror = false, lean = 0, dye = 0, sway = 0) {
    if (split < 0) split = sprites.n;
    const n = people.n, h = size / 2, left = col / peopleCols, right = (col + 1) / peopleCols;
    if (people.n < people.max) figures[people.n * 3 + 2] = 0;
    face(people, x - h, x + h, y - h, y + h, z + lean, z,
      mirror ? right : left, row / peopleRows, mirror ? left : right, (row + 1) / peopleRows, -16 - dye);
    if (sway && people.n > n) bend(y + h, size, sway);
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
    face(people, left, left + sw * k, top, top + sh * k, up + lean * (1 - dy / cell), up + lean * (1 - (dy + sh) / cell),
      mirror ? u1 : u0, v0, mirror ? u0 : u1, v1, -16 - dye);
    if (sway) bend(y + size / 2, size, sway);
  }
  // Screen-aligned quad of cell (col, row) of the hero's own sheet, one a frame: drawn after everything, so nothing covers him,
  // but for what is south of the ground line `cut`: that stands as the people do, behind what the depth buffer holds, and
  // shows faintly through it. lies: no shadow of his. sway: how far aside his head is, of h; his feet stay. mirror: the cell
  // the other way round, and so his shadow.
  function putHero(x, y, z, w, h, col, row, shade = 1, cut = Infinity, lies = false, sway = 0, mirror = false) {
    hero.n = 0; heroDeep = 0; heroLies = lies;
    late = sprites.n; latePeople = people.n;
    if (split < 0) split = 0; // no ground marks: what comes after him must not make any of what came before
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2, u0 = (mirror ? col + 1 : col) / heroCols, v0 = row / heroRows, u1 = (mirror ? col : col + 1) / heroCols, v1 = (row + 1) / heroRows;
    if (cut >= y1) { face(hero, x0, x1, y0, y1, z, z, u0, v0, u1, v1, -2 - shade); if (sway) lean(y1, h, sway); return; }
    // The heights of person() with main.js's lean. The part above the line stays at the line's: no gap between the two.
    const at = Math.max(cut, y0), t = (at - y0) / h, zc = 16 - 12 * t, vc = v0 + (v1 - v0) * t;
    if (at > y0) face(hero, x0, x1, y0, at, zc, zc, u0, v0, u1, vc, -2 - shade);
    face(hero, x0, x1, at, y1, zc, 4, u0, vc, u1, v1, -6 - shade);
    face(hero, x0, x1, at, y1, zc, 4, u0, vc, u1, v1, -2 - shade);
    heroDeep = 1;
    if (sway) lean(y1, h, sway);
  }
  // The hero's corners go aside by their height over his feet, a twelfth of the picture above its foot.
  function lean(y1, h, sway) {
    const b = hero.data, foot = y1 - h / 12;
    for (let o = 0; o < hero.n * SPRITE_FLOATS; o += SPRITE_FLOATS / 4) b[o] += sway * (foot - b[o + 1]);
  }
  // A piece of the atlas drawn over everything queued, the hero too, alpha see-through: a leaning quad as the city's, z0 at
  // y0 and z1 at y1. Depth tested against the city, so what covers it there still does.
  function ghost(x0, y0, x1, y1, z0, z1, u0, v0, u1, v1, alpha) {
    face(ghosts, x0, x1, y0, y1, z0, z1, u0, v0, u1, v1, -10 - alpha);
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
  /** The sun (sun.mjs), kept until the next call. still, moving: whether the city, and what moves about it, cast their shadows. */
  function sun(s, castStill = true, castMoving = true) {
    shiftX = s.dx; shiftY = s.dy; strength = s.strength; still = castStill; moving = castMoving;
    faces.set(s.faces);
    // Towards the sun is against its shadows, as high as they are short; half way from there to straight up.
    const long = Math.hypot(s.dx, s.dy), far = Math.hypot(long, 1), x = -s.dx / far, y = -s.dy / far, z = 1 / far + 1, size = Math.hypot(x, y, z);
    halfway[0] = x / size; halfway[1] = y / size; halfway[2] = z / size;
    for (let i = 0; i < 3; i++) glint[i] = s.color[i] * s.strength;
    sheen[0] = 0.07 + 0.13 * s.strength; sheen[1] = 0.085 + 0.155 * s.strength; sheen[2] = 0.11 + 0.21 * s.strength;
    if (ready()) { lightPaint(); gl.uniform3fv(uFaces, faces); }
  }
  /** Whether the ground's marks of wear are drawn, or only its paint. */
  function wear(on) { worn = on; }
  /** The part of the windows that is lit at night. */
  function windows(part) { lit = part; }
  const corner = (o, x, y, h, u, v, side) => { const b = casts.data; b[o] = x; b[o + 1] = y; b[o + 2] = h; b[o + 3] = u; b[o + 4] = v; b[o + 5] = side; };
  const casters = () => moving && strength > 0 && casts.n < MAX_CASTS;
  // The shadow of a box of w x h, turned as in quad(), that stands on the ground and is `high`: what it covers itself is left out, so
  // the two sides that look away from the sun, swept.
  function cast(x, y, w, h, angle, high) {
    if (split < 0) split = sprites.n;
    const reach = w + h + 3 * high;
    if (x + reach < rect.x || x - reach > rect.x + rect.w || y + reach < rect.y || y - reach > rect.y + rect.h) return;
    for (let i = 0; i < 2 && casters(); i++) { // half its width and length along the ground
      const c = Math.cos(angle), s = Math.sin(angle), k = (i ? -s * shiftX + c * shiftY : c * shiftX + s * shiftY) < 0 ? -0.5 : 0.5;
      const nx = (i ? -s * h : c * w) * k, ny = (i ? c * h : s * w) * k, ax = (i ? c * w : -s * h) / 2, ay = (i ? s * w : c * h) / 2, o = casts.n++ * SPRITE_FLOATS;
      corner(o, x + nx - ax, y + ny - ay, 0, -1, 0, 0); corner(o + 6, x + nx + ax, y + ny + ay, 0, -1, 0, 0);
      corner(o + 12, x + nx + ax, y + ny + ay, high, -1, 0, 0); corner(o + 18, x + nx - ax, y + ny - ay, high, -1, 0, 0);
    }
  }
  // The figure of quads i to j of the people's batch or the hero's, laid down from its feet: they are a little over the picture's foot, and the shadow starts behind them, as turning lowers one of them.
  // How far down the picture the feet are is 0.93 of the people's, and of the hero's what setHero was told.
  function lay(batch, i, j = i) {
    if (!casters()) return;
    const d = batch.data, p = i * SPRITE_FLOATS, q = j * SPRITE_FLOATS, foot = d[q + 13], size = foot - d[p + 1], soles = batch === people ? 0.93 : heroSoles, x = (d[p] + d[p + 6]) / 2, y = foot - size * (1.04 - soles), u0 = d[p + 3], v0 = d[p + 4], u1 = d[p + 9], v1 = d[q + 16];
    const o = casts.n++ * SPRITE_FLOATS, high = size * soles, under = v0 + (v1 - v0) * soles;
    const s = batch === people ? x - (d[q + 12] + d[q + 18]) / 2 : 0; // a swaying person's shadow keeps its feet; the hero's as it was
    corner(o, x - s, y, high, u0, v0, s - size / 2); corner(o + 6, x - s, y, high, u1, v0, s + size / 2); corner(o + 12, x - s, y, 0, u1, under, size / 2); corner(o + 18, x - s, y, 0, u0, under, -size / 2);
  }
  // The shadow of quad i of the people's batch when it is a part: as lay(), but of its square's figure, each row of the part
  // at its height over the feet, and nothing below them. One on another, the layers cast one shape: the casts write depth.
  function layPart(i) {
    if (!casters()) return;
    const d = people.data, p = i * SPRITE_FLOATS, size = figures[i * 3 + 2], cx = figures[i * 3], foot = figures[i * 3 + 1], top = foot - size;
    const t0 = (d[p + 1] - top) / size, t1 = (d[p + 13] - top) / size;
    if (t0 >= 0.93) return;
    const end = Math.min(t1, 0.93), u0 = d[p + 3], v0 = d[p + 4], u1 = d[p + 9], cut = (end - t0) / (t1 - t0), v1 = v0 + (d[p + 16] - v0) * cut;
    const y = foot - size * 0.11, x0 = d[p] - cx, x1 = d[p + 6] - cx, high = size * (0.93 - t0), low = size * (0.93 - end);
    const o = casts.n++ * SPRITE_FLOATS;
    const lean = (d[p + 18] - d[p]) * cut; // how much less aside the lower row is, when they sway
    corner(o, cx, y, high, u0, v0, x0); corner(o + 6, cx, y, high, u1, v0, x1); corner(o + 12, cx, y, low, u1, v1, x1 + lean); corner(o + 18, cx, y, low, u0, v1, x0 + lean);
  }
  /** The hour's colour, kept until the next call; white with no light queued is day. */
  function ambient(r, g, b) { sky[0] = r; sky[1] = g; sky[2] = b; }
  // Soft light of w x h around (x, y) at height z, added to the hour's colour. angle as in quad(); cone 1: the light leaves
  // the back edge and widens to the front.
  function light(x, y, z, w, h, r, g, b, angle = 0, cone = 0) {
    if (lights.n >= MAX_LIGHTS) return;
    const c = Math.cos(angle), s = Math.sin(angle), d = lights.data;
    let o = lights.n++ * 4 * LIGHT_FLOATS;
    for (let k = 0; k < 4; k++) { // same corners as quad(): so the same winding
      const u = k === 1 || k === 2 ? 1 : 0, v = k < 2 ? 0 : 1, dx = (u - 0.5) * w, dy = (v - 0.5) * h;
      d[o++] = x + dx * c - dy * s; d[o++] = y + dx * s + dy * c; d[o++] = z;
      d[o++] = u; d[o++] = v; d[o++] = cone;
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
    blended(peopleTex, people, first, count, upload);
    if (haunted) gl.depthMask(false);
  };
  const drawSprites = (first, count) => {
    gl.bindTexture(gl.TEXTURE_2D, sheetTex);
    elements(sprites, first, count);
  };
  const makeNight = () => {
    night = { prog: null, vs: null, fs: null, uVP: null, vb: null, tex: null, fb: null, w: 0, h: 0 };
    night.vs = compile(gl.VERTEX_SHADER, LIGHT_VERT);
    night.fs = compile(gl.FRAGMENT_SHADER, LIGHT_FRAG);
    night.prog = link(night.vs, night.fs, ["aPos", "aUv", "aColor"]);
    night.uVP = gl.getUniformLocation(night.prog, "uVP");
    night.vb = buffer(gl.ARRAY_BUFFER, lights.data.byteLength, gl.DYNAMIC_DRAW);
    night.tex = gl.createTexture(); night.fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, night.tex);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    sizeNight();
    gl.bindFramebuffer(gl.FRAMEBUFFER, night.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, night.tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok && !gl.isContextLost()) throw new Error("light map: incomplete framebuffer");
  };
  const sizeNight = () => {
    night.w = Math.ceil(vw / MAP_SCALE); night.h = Math.ceil(vh / MAP_SCALE);
    gl.bindTexture(gl.TEXTURE_2D, night.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, night.w, night.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  };
  // False when this device cannot: the city then stays as by day.
  const drawLights = (count) => {
    if (nightFailed) return false;
    try { if (!night) makeNight(); } catch (err) { report(err); dropNight(); nightFailed = true; return false; }
    if (night.w !== Math.ceil(vw / MAP_SCALE) || night.h !== Math.ceil(vh / MAP_SCALE)) sizeNight();
    gl.bindFramebuffer(gl.FRAMEBUFFER, night.fb);
    gl.viewport(0, 0, night.w, night.h);
    gl.clearColor(sky[0], sky[1], sky[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (count) {
      gl.useProgram(night.prog);
      gl.uniformMatrix4fv(night.uVP, false, vp);
      gl.bindBuffer(gl.ARRAY_BUFFER, night.vb);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, lights.filled[count]);
      for (let i = 0; i < 3; i++) gl.vertexAttribPointer(i, 3, gl.FLOAT, false, LIGHT_STRIDE, i * 12);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, spriteIB);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawElements(gl.TRIANGLES, count * 6, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.BLEND);
      gl.useProgram(prog);
      stats.drawCalls++; stats.tris += count * 2;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, vw, vh);
    gl.clearColor(0.1, 0.1, 0.12, 1);
    return true;
  };
  // The ground the camera sees is exactly the screen, so the main program can lay the map over it; 1 % more on each side
  // keeps rounding from leaving an edge bright. A texture drawn to has v = 1 at the top.
  const multiply = () => {
    const mx = rect.w * 0.01, my = rect.h * 0.01;
    screen.n = 0;
    face(screen, rect.x - mx, rect.x + rect.w + mx, rect.y - my, rect.y + rect.h + my, 0, 0, -0.01, 1.01, 1.01, -0.01, 1);
    gl.bindTexture(gl.TEXTURE_2D, night.tex);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    send(screen, 1);
    elements(screen, 0, 1);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
  };
  const useExtra = (p) => { gl.useProgram(p.prog); gl.uniformMatrix4fv(p.at[0], false, vp); };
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
  // Leaves the depth unwritten, as what comes next needs; true when it has drawn.
  const drawCasts = (nCars, nPeople, nHero) => {
    if (strength <= 0 || casting === false) return false;
    const n = still ? visibleShadows(shades, rect, shiftX, shiftY, dark) : 0;
    casts.n = moving ? nCars : 0;
    if (moving && peopleTex) for (let i = 0; i < nPeople; i++) {
      if (people.data[i * SPRITE_FLOATS + 2] === people.data[i * SPRITE_FLOATS + 14]) continue; // lies, or swims
      if (figures[i * 3 + 2]) layPart(i); else lay(people, i);
    }
    const folk = casts.n;
    if (moving && nHero && heroTex && !heroLies) lay(hero, 0, nHero - 1);
    const all = casts.n;
    casts.n = 0;
    if (!n && !all) return false;
    casting ??= extra(CAST_VERT, CAST_FRAG, ["aSide", "uVP", "uShift", "uDark"]);
    if (!casting) return false;
    const long = Math.hypot(shiftX, shiftY);
    useExtra(casting);
    gl.uniform4f(casting.at[1], shiftX, shiftY, shiftY / long, -shiftX / long);
    gl.uniform1f(casting.at[2], 0.32 * strength);
    gl.disable(gl.CULL_FACE); gl.depthMask(true);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    for (let i = 0; i < n; i++) joinChunk(dark[i]);
    flush();
    if (all) {
      send(casts, all);
      if (folk) { if (peopleTex) gl.bindTexture(gl.TEXTURE_2D, peopleTex); elements(casts, 0, folk); }
      if (all > folk) { gl.bindTexture(gl.TEXTURE_2D, heroTex); elements(casts, folk, all - folk); }
    }
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.depthMask(false);
    gl.useProgram(prog);
    return true;
  };
  // The upper walls once more over the finished night, only their lit glass, where they are what is seen.
  const drawWindows = (n) => {
    glass ??= extra(GLASS_VERT, GLASS_FRAG, ["aShade", "uVP", "uLit"]);
    if (!glass) return;
    useExtra(glass);
    gl.uniform1f(glass.at[1], lit);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.depthFunc(gl.EQUAL); gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = 0; i < n; i++) {
      const c = vis[i], e = entries.get(c);
      if (!e || !c.upper?.length) continue;
      e.pack.upper ??= indices(e.pack, "upper", e.pack.chunks.reduce((sum, q) => sum + (q.upper?.length ?? 0), 0));
      join(e.pack, e.pack.upper, e.upperStart, c.upper.length);
    }
    flush();
    gl.disable(gl.BLEND);
    gl.depthFunc(gl.LESS); gl.depthMask(true);
    gl.useProgram(prog);
  };
  function draw() {
    const queued = sprites.n, nShadows = shadows.n, nPeople = people.n, nLights = lights.n, nHero = hero.n, nGhosts = ghosts.n, nCars = casts.n;
    const written = queued || nShadows || nPeople || nHero || nGhosts;
    const early = split < 0 ? 0 : split;
    sprites.n = shadows.n = people.n = lights.n = hero.n = ghosts.n = casts.n = 0;
    const mid = late < 0 ? queued : late, folk = late < 0 ? nPeople : latePeople;
    const over = Math.min(mid, top < 0 ? queued : Math.max(early, top));
    split = top = late = -1;
    stats.drawCalls = 0; stats.tris = 0;
    if (!ready()) return;
    if (dirty) {
      perspective(proj, fov, aspect, NEAR, FAR);
      proj[9] = -eyeUp / (camZ * Math.tan(fov / 2));
      lookDown(view, camX, camY - eyeUp, camZ);
      mul(vp, proj, view);
      groundRect(rect, camX, camY, camZ, fov, aspect);
      Object.assign(reach, rect); reach.h += LEAN_MOST;
      gl.uniformMatrix4fv(uVP, false, vp);
      dirty = false;
    }
    const dim = (nLights > 0 || sky[0] < 1 || sky[1] < 1 || sky[2] < 1) && drawLights(nLights);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    const n = visibleChunks(chunks, reach, vis);
    gl.uniform1f(uGround, 1);
    for (let i = 0; i < n; i++) { const c = vis[i]; if (!c.soft && (c.phase === undefined || c.phase === step)) joinChunk(c); }
    flush();
    let soft = false;
    for (let i = 0; i < n; i++) if (vis[i].soft && (worn || vis[i].wear < vis[i].indices.length)) {
      if (!soft) { // the marks on the ground: blended over it, under the shadows and behind whatever stands on it
        soft = true;
        gl.uniform1f(uGround, 2);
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
    gl.uniform1f(uGround, 0);
    if (queued) send(sprites, queued);
    // From here on the city hides what is behind it, but nothing writes depth: among themselves the queue order rules (people: far ones first).
    if (written) gl.depthMask(false);
    if (early) drawSprites(0, early);
    if (nShadows) { // blended over the ground
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      send(shadows, nShadows);
      elements(shadows, 0, nShadows);
      gl.disable(gl.BLEND);
    }
    const laid = drawCasts(nCars, nPeople, nHero);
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
    if (written || laid) gl.depthMask(true); // clear() needs it
    if (dim) multiply();
    if (dim && lit > 0) drawWindows(n);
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
