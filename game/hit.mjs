// Car hits on Kino: oriented-box overlap, damage, knockback, getting unpinned, and where to respawn. Pure.
import { boxSolid, moveBox, isSolidCell } from './collide.mjs';

export const HIT_MIN_SPEED = 20;
const KIND_FACTOR = { car: 1, moto: 0.6, heavy: 1.5 };

/** Separating-axis test (4 axes) of the car's oriented box against the axis-aligned box { x, y, w, h }. */
export function carOverlaps(car, box) {
  const { hx, hy } = car, hl = car.vehicle.length / 2, hw = car.vehicle.width / 2;
  const bx = box.x + box.w / 2, by = box.y + box.h / 2, dx = bx - car.x, dy = by - car.y;
  const ex = box.w / 2, ey = box.h / 2;
  // Axis = box x / y: the car's half-extent projected onto it.
  if (Math.abs(dx) > ex + Math.abs(hx) * hl + Math.abs(hy) * hw) return false;
  if (Math.abs(dy) > ey + Math.abs(hy) * hl + Math.abs(hx) * hw) return false;
  // Axis = car heading / its normal: the box's half-extent projected onto it.
  if (Math.abs(dx * hx + dy * hy) > hl + ex * Math.abs(hx) + ey * Math.abs(hy)) return false;
  if (Math.abs(-dx * hy + dy * hx) > hw + ex * Math.abs(hy) + ey * Math.abs(hx)) return false;
  return true;
}

export function hitDamage(speed, kind) {
  if (speed < HIT_MIN_SPEED) return 0;
  return Math.max(5, Math.round(Math.min(speed / 150, 1.3) * 30 * (KIND_FACTOR[kind] ?? 1)));
}

/** Velocity { vx, vy }: heading x speed x 0.8, plus 120 units/s sideways, away from the car's centre line. */
export function knockback(car, box) {
  const dx = box.x + box.w / 2 - car.x, dy = box.y + box.h / 2 - car.y;
  const side = -dx * car.hy + dy * car.hx >= 0 ? 1 : -1; // normal = (-hy, hx)
  return { vx: car.hx * car.speed * 0.8 - car.hy * side * 120, vy: car.hy * car.speed * 0.8 + car.hx * side * 120 };
}

/** Is a moving car of the list, but `own`, on the point (x, y), or about to be within a second? For who looks before they step into the street. */
export function threat(cars, x, y, own = null, tile = 32) {
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    if (car === own || !car.placed || car.speed <= 5) continue;
    const along = (x - car.x) * car.hx + (y - car.y) * car.hy, side = Math.abs((y - car.y) * car.hx - (x - car.x) * car.hy), half = car.vehicle.length / 2 + tile / 2;
    if (side < tile * 0.75 && along > -half && along < half + car.speed) return true;
  }
  return false;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Moves the box out of the car along the shortest free side (via moveBox). False when walls keep it overlapping. */
const probe = { x: 0, y: 0, w: 0, h: 0 }, dist = [0, 0, 0, 0]; // reused: this runs every frame Kino presses into a car
export function pushOut(car, box, grid) {
  if (!carOverlaps(car, box)) return true;
  probe.w = box.w; probe.h = box.h;
  for (let k = 0; k < 4; k++) {
    const ux = DIRS[k][0], uy = DIRS[k][1];
    probe.x = box.x; probe.y = box.y;
    let d = 0;
    while (d < 200 && carOverlaps(car, probe)) { d += 0.5; probe.x = box.x + ux * d; probe.y = box.y + uy * d; }
    dist[k] = d + 0.05;
  }
  const { x, y } = box;
  for (let n = 0; n < 4; n++) {
    let k = -1; // shortest remaining side (stable: first wins ties, like the old sort); Infinity marks it used
    for (let j = 0; j < 4; j++) if (k < 0 || dist[j] < dist[k]) k = j;
    const d = dist[k]; dist[k] = Infinity;
    moveBox(box, DIRS[k][0] * d, DIRS[k][1] * d, grid);
    if (!carOverlaps(car, box)) return true;
    box.x = x; box.y = y;
  }
  return false;
}

const feet = { x: 0, y: 0, w: 0, h: 0 };
/** How far north the box has to go for what hangs `by` under it, his feet, to be off the car he stands behind; 0 when they are,
 *  or when the box itself touches it (pushOut). */
export function offFeet(car, box, by) {
  feet.x = box.x; feet.y = box.y; feet.w = box.w; feet.h = box.h + by;
  if (!carOverlaps(car, feet) || carOverlaps(car, box)) return 0;
  let near = 0, far = by;
  for (let k = 0; k < 8; k++) { const d = (near + far) / 2; feet.y = box.y - d; if (carOverlaps(car, feet)) near = d; else far = d; }
  return far;
}

const LIE_W = 15, LIE_H = 8; // from the middle of who lies there to where he walks round them: beside, and before or behind
/** Moves the box, `most` at most, out of who lies on the ground, so that he goes round them. With no room on either side of them he steps over. */
export function offBody(p, box, grid, most) {
  const dx = box.x + box.w / 2 - p.x, dy = box.y + box.h / 2 - p.y, d = Math.hypot(dx / LIE_W, dy / LIE_H);
  if (d >= 1) return;
  probe.w = box.w; probe.h = box.h; probe.y = p.y - box.h / 2;
  probe.x = p.x - LIE_W - box.w / 2;
  const west = boxSolid(grid, probe);
  probe.x = p.x + LIE_W - box.w / 2;
  if (west && boxSolid(grid, probe)) return;
  const ux = d ? dx / d - dx : 0, uy = d ? dy / d - dy : LIE_H, k = Math.min(1, most / Math.hypot(ux, uy));
  moveBox(box, ux * k, uy * k, grid);
}

/** Puts the box at the centre of the nearest non-solid cell where isClear(c, r) holds, ring by ring. */
export function nearestFree(grid, box, isClear, maxR = 6) {
  const s = grid.size, c0 = Math.floor((box.x + box.w / 2) / s), r0 = Math.floor((box.y + box.h / 2) / s);
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  for (let R = 0; R <= maxR; R++) {
    let best = null, bd = Infinity;
    for (let r = r0 - R; r <= r0 + R; r++) for (let c = c0 - R; c <= c0 + R; c++) {
      if (Math.max(Math.abs(c - c0), Math.abs(r - r0)) !== R || isSolidCell(grid, c, r) || !isClear(c, r)) continue;
      const d = ((c + 0.5) * s - cx) ** 2 + ((r + 0.5) * s - cy) ** 2;
      if (d < bd) { bd = d; best = { c, r }; }
    }
    if (best) { box.x = (best.c + 0.5) * s - box.w / 2; box.y = (best.r + 0.5) * s - box.h / 2; return true; }
  }
  return false;
}

/** BFS from `from` within 40 cells: nearest sidewalk with no lane cell among its 4 neighbours, else nearest sidewalk, else spawn. */
export function respawnCell(cols, rows, from, isSidewalk, isLane, spawn) {
  const seen = new Set([from.r * cols + from.c]);
  let layer = [from], fallback = null;
  for (let depth = 0; depth <= 40 && layer.length; depth++) {
    const next = [];
    for (const { c, r } of layer) {
      if (isSidewalk(c, r)) {
        if (!DIRS.some(([dc, dr]) => isLane(c + dc, r + dr))) return { c, r };
        fallback ??= { c, r };
      }
      for (const [dc, dr] of DIRS) {
        const nc = c + dc, nr = r + dr, k = nr * cols + nc;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || seen.has(k)) continue;
        seen.add(k); next.push({ c: nc, r: nr });
      }
    }
    layer = next;
  }
  return fallback ?? spawn;
}

/** How far the point is from the car's body, 0 inside. */
export function gapTo({ x: cx, y: cy, hx, hy, vehicle: v }, x, y) {
  const rx = x - cx, ry = y - cy;
  return Math.hypot(Math.max(0, Math.abs(rx * hx + ry * hy) - v.length / 2), Math.max(0, Math.abs(ry * hx - rx * hy) - v.width / 2));
}

/** How deep one vehicle's box is in another's ({ x, y, hx, hy, vehicle }): the least that would part them; 0 or less: they are apart. */
export function carDeep(a, b) {
  const l = a.vehicle.length / 2, w = a.vehicle.width / 2, ol = b.vehicle.length / 2, ow = b.vehicle.width / 2, dx = b.x - a.x, dy = b.y - a.y;
  const c = Math.abs(a.hx * b.hx + a.hy * b.hy), s = Math.abs(a.hx * b.hy - a.hy * b.hx);
  return Math.min(l + ol * c + ow * s - Math.abs(dx * a.hx + dy * a.hy), w + ol * s + ow * c - Math.abs(dy * a.hx - dx * a.hy),
    ol + l * c + w * s - Math.abs(dx * b.hx + dy * b.hy), ow + l * s + w * c - Math.abs(dy * b.hx - dx * b.hy));
}
