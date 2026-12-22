// Citizens logic (no DOM, no GL): neighbours fixed per 8x8 sector, recycled around the camera, walking cell to cell
// on sidewalks and crosswalks and stepping off Kino's line. All objects are created once.
import { dirIndex } from "./walker.mjs";

export const KIND = { SOLID: 0, ROAD: 1, WALK: 2, CROSS: 3 };
const { SOLID, ROAD, WALK, CROSS } = KIND;

// blocked(c, r): cells the map's tiles do not show as solid (pumps, walls, trunks, furniture).
export function cityKinds(map, blocked = () => false) {
  const { cols, rows } = map, out = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const g = map.tileAt("ground", c, r), id = g?.id, solid = g?.properties.solid;
    out[r * cols + c] = map.tileAt("buildings", c, r) || solid === true || solid === "true" || blocked(c, r) ? SOLID
      : id === 1 || id === 2 || id === 5 ? WALK : id === 3 ? CROSS : ROAD;
  }
  closePockets(map, out);
  return out;
}

// Walkable cells joined by their sides with no sidewalk (ground id 1) among them are a closed yard: SOLID.
function closePockets(map, out) {
  const { cols } = map, seen = new Uint8Array(out.length);
  for (let start = 0; start < out.length; start++) {
    if (seen[start] || out[start] < WALK) continue;
    const group = [start];
    let open = false;
    seen[start] = 1;
    for (let k = 0; k < group.length; k++) {
      const i = group[k], c = i % cols;
      open ||= map.tileAt("ground", c, (i - c) / cols)?.id === 1;
      for (const j of [i - cols, i + cols, c > 0 ? i - 1 : -1, c < cols - 1 ? i + 1 : -1]) {
        if (j >= 0 && j < out.length && !seen[j] && out[j] >= WALK) { seen[j] = 1; group.push(j); }
      }
    }
    if (!open) for (const i of group) out[i] = SOLID;
  }
}

export const cellOf = (p) => p.look * 10 + (p.dir > 4 ? 8 - p.dir : p.dir) * 2 + (p.phase & 1);
export const mirrored = (p) => p.dir > 4 || ((p.dir === 0 || p.dir === 4) && p.phase === 3);

const SECTOR = 8, DX = [0, 1, 1, 1, 0, -1, -1, -1], DY = [1, 1, 0, -1, -1, -1, 0, 1]; // by dirIndex
const ASK_MS = 300, GIVE_UP_MS = 4000; // at a crosswalk that is not safe
const IDLE = 0, WALKING = 1, DODGING = 2, TUCKED = 3; // tucked: standing at the edge of their cell while Kino passes

function hash(seed, id, salt) {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ id ^ (h >>> 13), 0xc2b2ae35);
  h = Math.imul(h ^ salt ^ (h >>> 16), 0x27d4eb2f);
  return (h ^ (h >>> 15)) >>> 0;
}
// xorshift32 on the person's own integer state.
function random(p) {
  let s = p.rng;
  s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
  p.rng = s;
  return s >>> 0;
}
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const inside = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

export function createCitizens({ cols, rows, kinds, tile = 32, looks = 60, max = 64, perSector = 3, seed = 1, mayCross = () => true }) {
  const sectorsX = Math.ceil(cols / SECTOR), sectorsY = Math.ceil(rows / SECTOR), span = SECTOR * tile;
  const active = new Uint8Array(sectorsX * sectorsY * perSector);
  // pool[0..count) are the active people.
  const pool = Array.from({ length: max }, () => ({ x: 0, y: 0, z: 12, dir: 0, phase: 0, look: 0, id: 0,
    pace: 0, ox: 0, oy: 0, rng: 1, move: IDLE, tx: 0, ty: 0, total: 0, jump: false, tuck: false, wait: 0, clock: 0, home: 0, curb: -1, held: 0 }));
  const sorted = [], weights = new Uint8Array(8);
  let count = 0, limit = max, since = 0, bounds = null; // bounds: the area of the last update

  const kind = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows ? kinds[r * cols + c] : SOLID;
  const walkable = (c, r) => { const k = kind(c, r); return k === WALK || k === CROSS; };

  // Is the spot this person would take in that cell inside the area? They turn round at its edge: who walks out while Kino
  // stands still cannot come back if their home is on screen, and the streets would slowly empty.
  const stays = (p, c, r) => inside(bounds, (c + 0.5) * tile + p.ox, (r + 0.5) * tile + p.oy);

  function activate(id, sx, sy, area, view) {
    for (let i = 0; i < 8; i++) {
      const h = hash(seed, id, i), c = sx * SECTOR + (h & 7), r = sy * SECTOR + ((h >>> 3) & 7);
      if (kind(c, r) !== WALK) continue;
      const ox = hash(seed, id, 8) % 13 - 6, oy = hash(seed, id, 9) % 10 - 3; // further north the wall behind hides the head
      const x = (c + 0.5) * tile + ox, y = (r + 0.5) * tile + oy;
      if (!inside(area, x, y) || (view && inside(view, x, y))) return;
      const p = pool[count++];
      active[id] = 1;
      p.id = id; p.x = x; p.y = y; p.ox = ox; p.oy = oy; p.z = 12; p.phase = 0; p.move = IDLE; p.wait = 0; p.clock = 0; p.curb = -1;
      p.home = r * cols + c; // last WALK or CROSS cell stood on
      p.look = hash(seed, id, 10) % looks;
      p.pace = 30 + hash(seed, id, 11) % 21;
      p.dir = hash(seed, id, 12) % 8;
      p.rng = hash(seed, id, 13) || 1;
      return;
    }
  }

  function spawn(area, view) {
    const x0 = Math.max(0, Math.floor(area.x / span)), x1 = Math.min(sectorsX - 1, Math.floor((area.x + area.w) / span));
    const y0 = Math.max(0, Math.floor(area.y / span)), y1 = Math.min(sectorsY - 1, Math.floor((area.y + area.h) / span));
    const w = x1 - x0 + 1, h = y1 - y0 + 1, n = w * h;
    // The first neighbour of every sector, then the second... in golden-ratio strides, so any limit spreads them evenly.
    let stride = Math.round(n * 0.618);
    while (gcd(stride, n) > 1) stride++;
    for (let slot = 0; slot < perSector; slot++) for (let i = 0, k = 0; i < n; i++, k = (k + stride) % n) {
      if (count >= limit) return;
      const sx = x0 + k % w, sy = y0 + Math.floor(k / w), id = (sy * sectorsX + sx) * perSector + slot;
      if (!active[id]) activate(id, sx, sy, area, view);
    }
  }

  // Heads for the centre (plus the person's offset) of a cell; callers only pass cells touching the one stood in.
  function goTo(p, c, r, move) {
    p.tx = (c + 0.5) * tile + p.ox; p.ty = (r + 0.5) * tile + p.oy;
    p.move = move;
    // Onto a crosswalk they face straight across, though a dodge may have left them off their usual line: they keep the heading.
    p.dir = kind(c, r) === CROSS ? dirIndex(c - Math.floor(p.x / tile), r - Math.floor(p.y / tile)) : dirIndex(p.tx - p.x, p.ty - p.y);
  }

  // From the sidewalk: a cell of sidewalk, or a crosswalk with sidewalk at its far end (some at the city's edge have none).
  function leads(p, c, r, d) {
    while (kind(c, r) === CROSS) { c += DX[d]; r += DY[d]; }
    return kind(c, r) === WALK && stays(p, c, r);
  }

  // Onto the crosswalk from the sidewalk only when it is safe; until then they stand facing it.
  function enter(p, c, r) {
    if (kind(c, r) !== CROSS || kind(Math.floor(p.x / tile), Math.floor(p.y / tile)) !== WALK || mayCross(c, r)) {
      p.curb = -1;
      return goTo(p, c, r, WALKING);
    }
    if (p.curb < 0) { p.curb = r * cols + c; p.held = 0; goTo(p, c, r, IDLE); }
    p.wait = ASK_MS;
  }

  // ban: a cell not to choose, -1 for none.
  function decide(p, ban = -1) {
    const c = Math.floor(p.x / tile), r = Math.floor(p.y / tile);
    p.move = IDLE;
    if (kind(c, r) === ROAD) {
      // shortcut: greedy step back, could circle behind a concave block; needs a path search if that shows up.
      const hc = p.home % cols, hr = Math.floor(p.home / cols);
      let best = -1, bestD = Infinity;
      for (let d = 0; d < 8; d += 2) {
        const nc = c + DX[d], nr = r + DY[d], dist = (nc - hc) ** 2 + (nr - hr) ** 2;
        if (kind(nc, nr) !== SOLID && dist < bestD) { bestD = dist; best = d; }
      }
      if (best >= 0) goTo(p, c + DX[best], r + DY[best], WALKING);
      return;
    }
    const c1 = c + DX[p.dir], r1 = r + DY[p.dir];
    if (kind(c, r) === CROSS && !(p.dir & 1) && walkable(c1, r1)) return goTo(p, c1, r1, WALKING);
    let total = 0, back = 0;
    for (let d = 0; d < 8; d++) {
      // A diagonal (odd d) also needs both cells beside it, all sidewalk: crosswalks are crossed straight.
      const c2 = c + DX[d], r2 = r + DY[d];
      const open = d & 1 ? kind(c2, r2) === WALK && kind(c2, r) === WALK && kind(c, r2) === WALK && stays(p, c2, r2) : kind(c, r) === WALK ? leads(p, c2, r2, d) : walkable(c2, r2);
      const turn = (d - p.dir + 8) % 8;
      weights[d] = !open || r2 * cols + c2 === ban ? 0 : turn === 0 ? 10 : turn <= 2 || turn >= 6 ? 2 : 1;
      if (turn >= 3 && turn <= 5) back += weights[d]; else total += weights[d];
    }
    // Backwards (135 and 180 degrees) only when nothing else is open.
    const onlyBack = total === 0;
    if (onlyBack) total = back;
    if (total === 0) return;
    let pick = random(p) % total;
    for (let d = 0; d < 8; d++) {
      const turn = (d - p.dir + 8) % 8;
      if ((turn >= 3 && turn <= 5) !== onlyBack) continue;
      if (pick < weights[d]) return enter(p, c + DX[d], r + DY[d]);
      pick -= weights[d];
    }
  }

  // Steps straight away from Kino's line into a cell beside the one stood in, or to the edge of their own cell if there is
  // none. Only someone 8 units or less from the line may step across it.
  function dodge(p, kino) {
    const speed = Math.hypot(kino.vx, kino.vy), reach = kino.running ? 72 : 40;
    const rx = p.x - kino.x, ry = p.y - kino.y;
    if (!speed || rx * kino.vx + ry * kino.vy <= 0 || rx * rx + ry * ry > reach * reach) {
      if (p.move === TUCKED) p.move = IDLE;
      return;
    }
    const perp = (kino.vx * ry - kino.vy * rx) / speed, off = Math.abs(perp);
    if (off > 20) return; // someone tucked stays so until he is past
    const vertical = Math.abs(kino.vx) >= Math.abs(kino.vy);
    const side = (perp >= 0 ? 1 : -1) * Math.sign(vertical ? kino.vx : -kino.vy);
    const c = Math.floor(p.x / tile), r = Math.floor(p.y / tile), dc = vertical ? 0 : side, dr = vertical ? side : 0;
    const own = kind(c + dc, r + dr);
    const s = own === WALK || own === CROSS ? 1 : off <= 8 && walkable(c - dc, r - dr) ? -1 : own === ROAD ? 1 : 0;
    p.tuck = s === 0;
    // The other axis stays put: drifting along it could cross a diagonal line.
    p.tx = p.x; p.ty = p.y;
    if (p.tuck) {
      // Already further out than 11: they stay there rather than step back toward him.
      if (vertical) p.ty = (r + 0.5) * tile + side * Math.max(11, side * (p.y - (r + 0.5) * tile));
      else p.tx = (c + 0.5) * tile + side * Math.max(11, side * (p.x - (c + 0.5) * tile));
    } else if (vertical) p.ty = (r + s * dr + 0.5) * tile + p.oy;
    else p.tx = (c + s * dc + 0.5) * tile + p.ox;
    p.total = Math.hypot(p.tx - p.x, p.ty - p.y);
    p.wait = 0; p.curb = -1;
    p.move = p.total > 0 ? DODGING : TUCKED;
    if (p.total > 0) p.dir = dirIndex(p.tx - p.x, p.ty - p.y);
    p.jump = !!kino.running && !p.tuck;
  }

  function step(p, dtMs, kino) {
    if (p.move !== DODGING) dodge(p, kino);
    if (p.move === TUCKED) { p.phase = 0; return; }
    if (p.curb >= 0 && (p.held += dtMs) >= GIVE_UP_MS) {
      const ban = p.curb;
      p.curb = -1; p.wait = 0;
      decide(p, ban);
    } else if (p.wait > 0) p.wait -= dtMs;
    else if (p.curb >= 0) enter(p, p.curb % cols, Math.floor(p.curb / cols));
    else if (p.move === IDLE) decide(p);
    if (p.move === IDLE) { p.phase = 0; return; }
    const dodging = p.move === DODGING;
    const reach = (dodging ? (p.jump ? 220 : 90) : p.pace) * dtMs / 1000;
    const dx = p.tx - p.x, dy = p.ty - p.y, left = Math.hypot(dx, dy);
    const arrived = reach >= left; // never past the target in one update
    if (arrived) { p.x = p.tx; p.y = p.ty; } else { p.x += dx / left * reach; p.y += dy / left * reach; }
    p.z = dodging && p.jump && !arrived ? 12 + 8 * Math.sin(Math.PI * (1 - (left - reach) / p.total)) : 12;
    p.clock += dtMs * 6 / 1000;
    p.phase = Math.floor(p.clock) % 4;
    const c = Math.floor(p.x / tile), r = Math.floor(p.y / tile);
    if (walkable(c, r)) p.home = r * cols + c;
    if (!arrived) return;
    if (dodging && p.tuck) { p.move = TUCKED; p.phase = 0; return; }
    p.move = IDLE;
    if (kind(c, r) === WALK && random(p) % 20 === 0) p.wait = 1000 + random(p) % 3001;
    else decide(p);
  }

  return {
    get count() { return count; },
    get limit() { return limit; },
    set limit(v) { limit = Math.min(max, Math.max(16, Math.floor(v))); },
    fill(area) { spawn(area, null); },
    update(dtMs, kino, area, view) {
      bounds = area;
      for (let i = count - 1; i >= 0; i--) {
        const p = pool[i];
        step(p, dtMs, kino);
        // Over the limit (a slow device lowered it) people leave at once, but only off screen.
        if (inside(area, p.x, p.y) && (count <= limit || inside(view, p.x, p.y))) continue;
        active[p.id] = 0;
        pool[i] = pool[--count];
        pool[count] = p;
      }
      since += dtMs;
      if (since >= 250) { since %= 250; spawn(area, view); }
    },
    order(kino) {
      sorted.length = count + 1;
      // Insertion sort, larger y first: Array.sort may allocate.
      for (let i = 0; i <= count; i++) {
        const p = i < count ? pool[i] : kino;
        let j = i;
        for (; j > 0 && sorted[j - 1].y < p.y; j--) sorted[j] = sorted[j - 1];
        sorted[j] = p;
      }
      return sorted;
    },
  };
}
