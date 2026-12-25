// Recording fake of the WebGL 1 calls game/kit/topdown-gl.mjs makes, plus a canvas that fires context loss/restore.
// Objects created before a loss (or deleted) are stale: using one is pushed to gl.errors.

const CONSTANTS = {
  TRIANGLES: 4, DEPTH_TEST: 2929, CULL_FACE: 2884, BACK: 1029, CW: 2304, CCW: 2305,
  ARRAY_BUFFER: 34962, ELEMENT_ARRAY_BUFFER: 34963, STATIC_DRAW: 35044, DYNAMIC_DRAW: 35048,
  FLOAT: 5126, UNSIGNED_SHORT: 5123, UNSIGNED_BYTE: 5121, RGBA: 6408,
  TEXTURE_2D: 3553, TEXTURE0: 33984, TEXTURE_MIN_FILTER: 10241, TEXTURE_MAG_FILTER: 10240,
  TEXTURE_WRAP_S: 10242, TEXTURE_WRAP_T: 10243, CLAMP_TO_EDGE: 33071, NEAREST: 9728, LINEAR: 9729,
  LINEAR_MIPMAP_LINEAR: 9987, COLOR_BUFFER_BIT: 16384, DEPTH_BUFFER_BIT: 256,
  BLEND: 3042, SRC_ALPHA: 770, ONE_MINUS_SRC_ALPHA: 771, CONSTANT_ALPHA: 32771, ONE_MINUS_CONSTANT_ALPHA: 32772,
  UNPACK_PREMULTIPLY_ALPHA_WEBGL: 37441,
  TEXTURE1: 33985, TEXTURE2: 33986, TEXTURE3: 33987, TEXTURE4: 33988, MAX_TEXTURE_IMAGE_UNITS: 34930, UNPACK_COLORSPACE_CONVERSION_WEBGL: 37443, BROWSER_DEFAULT_WEBGL: 37444, NONE: 0,
  ONE: 1, ZERO: 0, LESS: 513, EQUAL: 514, DST_COLOR: 774, FRAMEBUFFER: 36160, COLOR_ATTACHMENT0: 36064, FRAMEBUFFER_COMPLETE: 36053,
  FUNC_ADD: 32774, RENDERBUFFER: 36161, DEPTH_COMPONENT16: 33189, DEPTH_ATTACHMENT: 36096,
  VERTEX_SHADER: 35633, FRAGMENT_SHADER: 35632, COMPILE_STATUS: 35713, LINK_STATUS: 35714,
};

const PLAIN = ["shaderSource", "compileShader", "linkProgram", "bindAttribLocation", "uniform1i", "enable", "disable", "cullFace",
  "frontFace", "clearColor", "clear", "viewport", "enableVertexAttribArray", "vertexAttribPointer", "activeTexture",
  "texParameteri", "pixelStorei", "generateMipmap", "texSubImage2D", "depthMask", "depthFunc", "blendFunc", "blendColor", "blendEquation", "renderbufferStorage"];

function fakeGL() {
  const gl = { ...CONSTANTS, calls: [], errors: [], gen: 0, lost: false, bound: {} };
  let next = 1;
  const live = new Set();
  const rec = (fn, args) => gl.calls.push({ fn, args });
  const check = (fn, o) => { if (o && (o.gen !== gl.gen || !live.has(o))) gl.errors.push(`${fn}: stale ${o.kind} #${o.id}`); };
  const copy = (d) => (ArrayBuffer.isView(d) ? Array.from(d) : d);
  for (const n of PLAIN) gl[n] = (...a) => { rec(n, a); if (n !== "uniform1i" && a[0] && typeof a[0] === "object") check(n, a[0]); };
  for (const kind of ["Shader", "Program", "Buffer", "Texture", "Framebuffer", "Renderbuffer"]) {
    gl["create" + kind] = (...a) => { rec("create" + kind, a); const o = { kind, id: next++, gen: gl.gen }; live.add(o); return o; };
    gl["delete" + kind] = (o) => { rec("delete" + kind, [o]); live.delete(o); };
  }
  Object.assign(gl, {
    attachShader(p, s) { rec("attachShader", [p, s]); check("attachShader", p); check("attachShader", s); },
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getShaderInfoLog: () => "",
    getProgramInfoLog: () => "",
    getUniformLocation(p, name) { check("getUniformLocation", p); return { name, gen: gl.gen }; },
    useProgram(p) { rec("useProgram", [p]); check("useProgram", p); },
    bindBuffer(t, b) { rec("bindBuffer", [t, b]); check("bindBuffer", b); gl.bound[t] = b; },
    bindTexture(t, x) { rec("bindTexture", [t, x]); check("bindTexture", x); gl.bound[t] = x; },
    bufferData(t, d, usage) { rec("bufferData", [t, copy(d), usage]); },
    bufferSubData(t, off, d) { rec("bufferSubData", [t, off, copy(d)]); },
    bindFramebuffer(t, f) { rec("bindFramebuffer", [t, f]); check("bindFramebuffer", f); gl.bound[t] = f; },
    framebufferTexture2D(...a) { rec("framebufferTexture2D", a); check("framebufferTexture2D", a[3]); },
    bindRenderbuffer(t, b) { rec("bindRenderbuffer", [t, b]); check("bindRenderbuffer", b); },
    framebufferRenderbuffer(...a) { rec("framebufferRenderbuffer", a); check("framebufferRenderbuffer", a[3]); },
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    texImage2D(...a) { rec("texImage2D", a); },
    uniformMatrix4fv(loc, tr, m) { rec("uniformMatrix4fv", [loc, tr, Array.from(m)]); if (loc.gen !== gl.gen) gl.errors.push("stale uniform"); },
    ...Object.fromEntries(["uniform1f", "uniform2f", "uniform3f", "uniform4f", "uniform3fv", "uniform4fv"].map((fn) => [fn, (loc, ...a) => { rec(fn, [loc, ...a.map(copy)]); if (loc.gen !== gl.gen) gl.errors.push("stale uniform"); }])),
    drawElements(mode, count, type, off) {
      rec("drawElements", [mode, count, type, off]);
      if (gl.lost) gl.errors.push("drawElements while lost");
      check("drawElements", gl.bound[gl.ARRAY_BUFFER]);
      check("drawElements", gl.bound[gl.ELEMENT_ARRAY_BUFFER]);
    },
    minmax: false, // EXT_blend_minmax, for the shadows' maps
    getExtension: (name) => (name === "WEBGL_lose_context" ? { loseContext: () => rec("loseContext", []) } : name === "EXT_blend_minmax" && gl.minmax ? { MAX_EXT: 32776 } : null),
    isContextLost: () => gl.lost,
    units: 8, // MAX_TEXTURE_IMAGE_UNITS
    getParameter: (name) => (name === CONSTANTS.MAX_TEXTURE_IMAGE_UNITS ? gl.units : 0),
    // Helpers for the tests.
    named: (fn) => gl.calls.filter((c) => c.fn === fn),
    last: (fn) => gl.calls.findLast((c) => c.fn === fn),
    mark: () => gl.calls.length,
    since: (mark, fn) => gl.calls.slice(mark).filter((c) => c.fn === fn),
  });
  return gl;
}

export function fakeCanvas({ noContext = false } = {}) {
  const listeners = {};
  const gl = fakeGL();
  const canvas = {
    width: 300, height: 150, style: {}, gl, listeners, contextOptions: null,
    getContext(type, opts) {
      if (noContext) return null;
      canvas.contextOptions = opts;
      return gl;
    },
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] ?? []).filter((f) => f !== fn); },
    fire(type) {
      if (type === "webglcontextlost") gl.lost = true;
      if (type === "webglcontextrestored") { gl.lost = false; gl.gen++; }
      const e = { type, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      for (const fn of listeners[type] ?? []) fn(e);
      return e;
    },
  };
  return canvas;
}
