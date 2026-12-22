// Top-down WebGL 1 city renderer for Kino canvas games (MIT, no dependencies beyond the kit).
// One program, static chunk VBOs (from td-mesh.mjs) drawn when they touch the camera's ground rect, then the sprite
// batch's ground marks, the ground shadows, the people and the rest of the sprites, all from one dynamic buffer.
// Nothing called per frame allocates.
import { perspective, lookDown, mul, groundRect } from "./td-math.mjs";
import { visibleChunks } from "./td-mesh.mjs";

// Camera z ~675..1066 and roofs up to 8 floors (256): a tight depth range keeps 16-bit phone depth buffers precise.
const NEAR = 300, FAR = 1400;
export const CLIP = { NEAR, FAR };
const MAX_SPRITES = 128, MAX_PEOPLE = 64, MAX_SHADOWS = 96, FLOATS = 6, STRIDE = FLOATS * 4, SPRITE_FLOATS = 4 * FLOATS;

const VERT = `attribute vec3 aPos;
attribute vec2 aUv;
attribute float aShade;
uniform mat4 uVP;
varying vec2 vUv;
varying float vShade;
void main() { vUv = aUv; vShade = aShade; gl_Position = uVP * vec4(aPos, 1.0); }`;
const FRAG = `precision mediump float;
uniform sampler2D uTex;
varying vec2 vUv;
varying float vShade;
void main() {
  if (vShade < 0.0) { // ground shadow: uv runs 0..1 over the quad, only the inscribed ellipse is painted
    vec2 d = vUv - 0.5;
    if (dot(d, d) > 0.25) discard;
    gl_FragColor = vec4(0.0, 0.0, 0.0, 0.3);
    return;
  }
  vec4 c = texture2D(uTex, vUv);
  if (c.a < 0.5) discard;
  gl_FragColor = vec4(c.rgb * vShade, 1.0);
}`;

/** Returns { available, setAtlas, setSprites, setPeople, upload, resize, setCamera, sprite, quad, person, shadow, draw,
 *  stats, destroy, error? }.
 *  onError(err) is called when a lost context cannot be rebuilt on restore (the renderer then stays unavailable). */
export function createTopdown(canvas, { kino, onError } = {}) {
  const ctxOpts = { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false, depth: true, stencil: false };
  const stats = { drawCalls: 0, tris: 0 };
  const proj = new Float32Array(16), view = new Float32Array(16), vp = new Float32Array(16);
  const rect = { x: 0, y: 0, w: 0, h: 0 };
  // A CPU-side batch of quads and its place (byte offset) in the dynamic buffer. filled[n] = view of the first n quads,
  // so bufferSubData uploads only those without allocating. n = quads queued this frame.
  const makeBatch = (max, offset) => {
    const data = new Float32Array(max * SPRITE_FLOATS), filled = [];
    for (let n = 0; n <= max; n++) filled.push(data.subarray(0, n * SPRITE_FLOATS));
    return { data, filled, offset, max, n: 0 };
  };
  const sprites = makeBatch(MAX_SPRITES, 0);
  const shadows = makeBatch(MAX_SHADOWS, sprites.data.byteLength);
  const people = makeBatch(MAX_PEOPLE, shadows.offset + shadows.data.byteLength);
  const spriteIdx = new Uint16Array(MAX_SPRITES * 6);
  for (let i = 0, q = 0; i < MAX_SPRITES; i++, q += 4) spriteIdx.set([q, q + 1, q + 2, q, q + 2, q + 3], i * 6);
  const vis = [];

  let gl = null, lost = false;
  let prog = null, vs = null, fs = null, uVP = null, atlasTex = null, sheetTex = null, peopleTex = null, spriteVB = null, spriteIB = null;
  const entries = new Map(); // chunk -> { vb, ib, count }
  let atlasImg = null, sheetImg = null, cols = 1, rows = 1, chunks = [];
  let peopleImg = null, peopleCols = 1, peopleRows = 1;
  let vw = canvas.width || 1, vh = canvas.height || 1, aspect = vw / vh;
  let camX = 0, camY = 0, camZ = 333, fov = Math.PI / 3, dirty = true;
  let split = -1; // sprites queued before the frame's first person() or shadow(): ground marks, drawn under them

  const out = { available: false, stats, setAtlas, setSprites, setPeople, upload, resize, setCamera, sprite, quad, person, shadow, draw, destroy };
  const ready = () => out.available && !lost;
  const report = (err) => { out.error = String(err?.message ?? err); kino?.log?.("topdown-gl: " + out.error); };

  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error("shader: " + log); }
    return s;
  };
  const texture = (img, nearest) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    // The atlas is power of two (mipmaps against shimmer when zoomed out); the Kino sheet is not: WebGL 1 then needs
    // CLAMP_TO_EDGE and no mipmaps.
    if (!nearest) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const buffer = (target, data, usage) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage);
    return b;
  };
  const makeChunks = () => {
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      entries.set(c, { vb: buffer(gl.ARRAY_BUFFER, c.vertices, gl.STATIC_DRAW), ib: buffer(gl.ELEMENT_ARRAY_BUFFER, c.indices, gl.STATIC_DRAW), count: c.indices.length });
    }
  };
  const dropChunks = () => { for (const e of entries.values()) { gl.deleteBuffer(e.vb); gl.deleteBuffer(e.ib); } entries.clear(); };

  // (Re)create everything from what was last passed in: at start and after a context restore.
  const build = () => {
    vs = compile(gl.VERTEX_SHADER, VERT);
    fs = compile(gl.FRAGMENT_SHADER, FRAG);
    prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, "aPos"); gl.bindAttribLocation(prog, 1, "aUv"); gl.bindAttribLocation(prog, 2, "aShade");
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("link: " + gl.getProgramInfoLog(prog));
    gl.useProgram(prog); // the only program: bound once
    uVP = gl.getUniformLocation(prog, "uVP");
    gl.uniform1i(gl.getUniformLocation(prog, "uTex"), 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
    // lookDown mirrors the axes: outward faces (CCW around their normal in world space) land clockwise on screen.
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CW);
    gl.clearColor(0.1, 0.1, 0.12, 1);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
    spriteVB = buffer(gl.ARRAY_BUFFER, people.offset + people.data.byteLength, gl.DYNAMIC_DRAW);
    spriteIB = buffer(gl.ELEMENT_ARRAY_BUFFER, spriteIdx, gl.STATIC_DRAW);
    if (atlasImg) atlasTex = texture(atlasImg, false);
    if (sheetImg) sheetTex = texture(sheetImg, true);
    if (peopleImg) peopleTex = texture(peopleImg, true);
    makeChunks();
    gl.viewport(0, 0, vw, vh);
    dirty = true;
  };
  const forget = () => { prog = vs = fs = uVP = atlasTex = sheetTex = peopleTex = spriteVB = spriteIB = null; entries.clear(); };
  const teardown = () => {
    dropChunks();
    gl.deleteBuffer(spriteVB); gl.deleteBuffer(spriteIB);
    gl.deleteTexture(atlasTex); gl.deleteTexture(sheetTex);
    if (peopleTex) gl.deleteTexture(peopleTex);
    gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteProgram(prog);
    forget();
  };
  // Free what exists and hand the context back: old WebViews cap the number of live contexts.
  const release = () => { try { teardown(); } catch { /* the context is already gone */ } gl.getExtension?.("WEBGL_lose_context")?.loseContext(); };

  function setAtlas(img) {
    atlasImg = img;
    if (!ready()) return;
    gl.deleteTexture(atlasTex);
    atlasTex = texture(img, false);
  }
  function setSprites(img, c, r) {
    sheetImg = img; cols = c; rows = r;
    if (!ready()) return;
    gl.deleteTexture(sheetTex);
    sheetTex = texture(img, true);
  }
  function setPeople(img, c, r) {
    peopleImg = img; peopleCols = c; peopleRows = r;
    if (!ready()) return;
    if (peopleTex) gl.deleteTexture(peopleTex);
    peopleTex = texture(img, true);
  }
  function upload(list) {
    if (ready()) dropChunks();
    chunks = list;
    if (ready()) makeChunks();
  }
  function resize(cssW, cssH, scale = 1) {
    vw = Math.max(1, Math.round(cssW * scale)); vh = Math.max(1, Math.round(cssH * scale));
    canvas.width = vw; canvas.height = vh;
    if (canvas.style) { canvas.style.width = cssW + "px"; canvas.style.height = cssH + "px"; }
    aspect = cssH > 0 ? cssW / cssH : 1;
    dirty = true;
    if (ready()) gl.viewport(0, 0, vw, vh);
  }
  function setCamera(x, y, z, fovYRad) {
    camX = x; camY = y; camZ = z; fov = fovYRad; dirty = true;
  }
  // Ground-parallel quad centred on (x, y) at height z. h runs along the sprite's up (the v0 edge is the front), w across.
  // angle (radians) turns it clockwise on screen from facing up (-y): east = PI/2, i.e. atan2(hx, -hy). shade > 1 brightens.
  // A rotation keeps the winding, so the culling is the same as the roofs at every angle.
  function quad(x, y, z, w, h, u0, v0, u1, v1, angle = 0, shade = 1) {
    if (sprites.n >= MAX_SPRITES) return;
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
  // Screen-aligned quad of sheet cell (col, row).
  function sprite(x, y, z, w, h, col, row, shade = 1) {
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
  // Square ground quad of people cell (col, row); lean raises the upper edge above z, like the buildings.
  function person(x, y, z, size, col, row, mirror = false, lean = 0) {
    if (split < 0) split = sprites.n;
    const h = size / 2, left = col / peopleCols, right = (col + 1) / peopleCols;
    face(people, x - h, x + h, y - h, y + h, z + lean, z,
      mirror ? right : left, row / peopleRows, mirror ? left : right, (row + 1) / peopleRows, 1);
  }
  // Ellipse of w x h on the ground; the negative shade is what tells the fragment shader.
  function shadow(x, y, w, h) {
    if (split < 0) split = sprites.n;
    face(shadows, x - w / 2, x + w / 2, y - h / 2, y + h / 2, 1, 1, 0, 0, 1, 1, -1);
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
  const drawSprites = (first, count) => {
    gl.bindTexture(gl.TEXTURE_2D, sheetTex);
    // Kino's quad reaches past his collider and the camera follows him, so nothing may cover him: no depth test.
    gl.disable(gl.DEPTH_TEST);
    elements(sprites, first, count);
    gl.enable(gl.DEPTH_TEST);
  };
  function draw() {
    const queued = sprites.n, nShadows = shadows.n, nPeople = people.n;
    const early = split < 0 ? 0 : split;
    sprites.n = shadows.n = people.n = 0;
    split = -1;
    stats.drawCalls = 0; stats.tris = 0;
    if (!ready()) return;
    if (dirty) {
      perspective(proj, fov, aspect, NEAR, FAR);
      lookDown(view, camX, camY, camZ);
      mul(vp, proj, view);
      groundRect(rect, camX, camY, camZ, fov, aspect);
      gl.uniformMatrix4fv(uVP, false, vp);
      dirty = false;
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    const n = visibleChunks(chunks, rect, vis);
    for (let i = 0; i < n; i++) {
      const e = entries.get(vis[i]);
      if (!e || !e.count) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, e.vb);
      pointers();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e.ib);
      gl.drawElements(gl.TRIANGLES, e.count, gl.UNSIGNED_SHORT, 0);
      stats.drawCalls++; stats.tris += e.count / 3;
    }
    if (queued) send(sprites, queued);
    if (early) drawSprites(0, early);
    if (nShadows) { // blended over the ground, hidden by buildings, leaving the depth buffer for the people
      gl.depthMask(false);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      send(shadows, nShadows);
      elements(shadows, 0, nShadows);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }
    if (nPeople && peopleTex) {
      gl.bindTexture(gl.TEXTURE_2D, peopleTex);
      send(people, nPeople);
      elements(people, 0, nPeople);
    }
    if (queued > early) drawSprites(early, queued - early);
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
