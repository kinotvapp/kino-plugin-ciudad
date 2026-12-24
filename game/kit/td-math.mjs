// Top-down camera math for Kino canvas/WebGL games (MIT, no dependencies): column-major Float32Array(16), no allocations.

export function perspective(out, fovYRad, aspect, near, far) {
  const f = 1 / Math.tan(fovYRad / 2), nf = 1 / (near - far);
  out.fill(0);
  out[0] = f / aspect; out[5] = f;
  out[10] = (far + near) * nf; out[11] = -1; out[14] = 2 * far * near * nf;
  return out;
}

// World: x right, y down the screen, z up toward the camera. Eye (x,y,z) looks at (x,y,0).
export function lookDown(out, x, y, z) {
  out.fill(0);
  out[0] = 1; out[5] = -1; out[10] = 1; out[15] = 1;
  out[12] = -x; out[13] = y; out[14] = -z;
  return out;
}

// out = a * b (out must not alias a or b).
export function mul(out, a, b) {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

/** What is built is drawn in perspective as if no higher than this, one floor: the floors over it are squeezed on the front, and with their
 *  true height each would stick out aside of the one under it. Its light, its shadow and what it covers go by the true height. */
export const SEEN_HIGH = 32;

export function groundRect(out, camX, camY, camZ, fovYRad, aspect) {
  out.h = 2 * camZ * Math.tan(fovYRad / 2);
  out.w = out.h * aspect;
  out.x = camX - out.w / 2;
  out.y = camY - out.h / 2;
  return out;
}

/** The box along the axes round a rect turned `angle` about its middle, in place. */
export function boxRound(rect, angle) {
  const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle)), w = rect.w * c + rect.h * s, h = rect.h * c + rect.w * s;
  rect.x += (rect.w - w) / 2; rect.y += (rect.h - h) / 2; rect.w = w; rect.h = h;
  return rect;
}

// Camera centre (out.x, out.y) so the visible ground at height z stays inside a mapW x mapH map; an axis where the map
// is smaller than the view is centred. out.w/out.h get the visible ground size. With the picture turned `angle`, they are of the
// box round the screen, so that no corner shows past the map; the screen's own are out.vw/out.vh, and out.angle the turn.
export function clampCamera(out, x, y, z, fovYRad, aspect, mapW, mapH, angle = 0) {
  groundRect(out, x, y, z, fovYRad, aspect);
  if (angle) { out.vw = out.w; out.vh = out.h; out.angle = angle; boxRound(out, angle); }
  out.x = out.w >= mapW ? mapW / 2 : Math.min(Math.max(x, out.w / 2), mapW - out.w / 2);
  out.y = out.h >= mapH ? mapH / 2 : Math.min(Math.max(y, out.h / 2), mapH - out.h / 2);
  return out;
}

export function easeTo(current, target, dtMs, tauMs) {
  return current + (target - current) * (1 - Math.exp(-dtMs / tauMs));
}
