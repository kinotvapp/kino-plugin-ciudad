// What Kino does wrong at the wheel (no DOM, no GL): a red light, against the traffic, on the pavement, in the buses' red lane. It only says what
// it is at; who saw it is police.mjs's. Forgiving: a child with a touch stick drives it. Times in ms, distances in units, speeds in u/s.
// shortcut: no speeding: the city has no limits and no signs, and the traffic drives at 150 of the 204 a car of his can, both times PACE (driving.mjs).
import { DIR } from "./lanes.mjs";

export const LIMITS = {
  moving: 30, // slower than this nothing is an offence
  wrong: 1200, pavement: 800, bus: 2200, // for so long on end
  red: 500, // red for so long already when his nose goes past `over` units beyond the line
  over: 16, cooldown: 20000,
};
export const KINDS = ["red", "wrong_way", "pavement", "bus_lane"];

/** lanes, signals: theirs; pavement(x, y); busways: of lanes.mjs's busways(), in cells; blocked(x, y): does a vehicle stand there? Who goes round it
 *  by the other lane does no wrong. */
export function createOffences({ lanes, signals, pavement, busways = [], blocked = () => false, tile = 32 }) {
  const { nodes, cols, rows } = lanes, half = tile / 2, junction = new Uint8Array(cols * rows), bus = new Uint8Array(cols * rows);
  for (const J of signals.junctions) for (const { c, r } of J.cells) junction[r * cols + c] = 1;
  for (const b of busways) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) {
    const side = b.w > b.h ? y === b.y || y === b.y + b.h - 1 : x === b.x || x === b.x + b.w - 1;
    if (side && !junction[y * cols + x]) bus[y * cols + x] = 1;
  }
  const stops = new Int32Array(cols * rows * 4).fill(-1); // by cell and direction: the stop node there
  nodes.forEach((n, i) => { if (signals.stopOf[i] >= 0 && !n.turns) stops[(n.r * cols + n.c) * 4 + n.dir] = i; });
  const last = new Float64Array(KINDS.length).fill(-Infinity);
  let wrong = 0, walk = 0, red = 0, was = -1e9, wasNode = -1, now = 0;

  // Has his nose just gone past a stop line on red?
  function ran(car, vx, vy) {
    const d = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 1 : 3) : (vy > 0 ? 2 : 0), [hx, hy] = DIR[d];
    if (car.hx * car.speed * hx + car.hy * car.speed * hy < 0.75 * Math.abs(car.speed)) { wasNode = -1; return false; }
    const line = half - 2 + LIMITS.over; // from the middle of the stop node
    const x = car.x + car.hx * car.vehicle.length / 2, y = car.y + car.hy * car.vehicle.length / 2;
    const c = Math.floor((x - hx * line) / tile), r = Math.floor((y - hy * line) / tile);
    // the node whose line is within a cell of the nose, the one behind if it is already past
    let node = -1, past = 0;
    for (let k = 0; k <= 1 && node < 0; k++) {
      const cc = c + hx * k, rr = r + hy * k;
      if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
      const i = stops[(rr * cols + cc) * 4 + d];
      if (i >= 0) { node = i; past = (x - (cc + 0.5) * tile) * hx + (y - (rr + 0.5) * tile) * hy - line; }
    }
    // behind that cell again: the one he has just left
    if (node !== wasNode && wasNode >= 0) {
      const n = nodes[wasNode], p = (x - (n.c + 0.5) * tile) * hx + (y - (n.r + 0.5) * tile) * hy - line;
      if (n.dir === d && was < 0 && p >= 0 && p < tile) { node = wasNode; past = p; }
    }
    const crossed = node >= 0 && node === wasNode && was < 0 && past >= 0;
    wasNode = node; was = past;
    if (!crossed) return false;
    const n = nodes[node];
    if (Math.abs((x - (n.c + 0.5) * tile) * hy - (y - (n.r + 0.5) * tile) * hx) > half + 2) return false;
    // both lamps: he may be turning left on the arrow
    return signals.stateOf(node, now) === 2 && signals.leftStateOf(node, now) === 2 && signals.stateOf(node, now - LIMITS.red) === 2 && signals.leftStateOf(node, now - LIMITS.red) === 2;
  }

  function against(car, vx, vy) {
    const c = Math.floor(car.x / tile), r = Math.floor(car.y / tile);
    if (c < 0 || r < 0 || c >= cols || r >= rows || junction[r * cols + c]) return false;
    const v = Math.abs(car.speed);
    let opposite = false;
    for (let d = 0; d < 4; d++) {
      if (lanes.at(c, r, d) < 0) continue;
      const along = (vx * DIR[d][0] + vy * DIR[d][1]) / v;
      if (along > -0.3) return false; // his way, or a bend
      if (along < -0.7) opposite = true;
    }
    if (!opposite) return false;
    // well inside that lane, not straddling the two
    const across = Math.abs(vx) > Math.abs(vy) ? car.y - (r + 0.5) * tile : car.x - (c + 0.5) * tile;
    if (Math.abs(across) > tile * 0.35) return false;
    const rx = -vy / v, ry = vx / v; // to his right, where his own lane is
    for (let along = -tile; along <= 3 * tile; along += tile) if (blocked(car.x + rx * tile + vx / v * along, car.y + ry * tile + vy / v * along)) return false;
    return true;
  }

  return {
    /** car: what he drives ({ x, y, hx, hy, speed, vehicle }), or null. tMs: the clock of the lights. The kind of KINDS he is at, or null: it comes
     *  again and again for as long as he is, until done(kind). */
    update(dt, car, tMs) {
      now = tMs;
      if (!car || Math.abs(car.speed) < LIMITS.moving) { wrong = walk = red = 0; if (!car) wasNode = -1; return null; }
      const vx = car.hx * car.speed, vy = car.hy * car.speed, c = Math.floor(car.x / tile), r = Math.floor(car.y / tile);
      wrong = against(car, vx, vy) ? wrong + dt : 0;
      walk = pavement(car.x, car.y) ? walk + dt : 0;
      red = c >= 0 && r >= 0 && c < cols && r < rows && bus[r * cols + c] ? red + dt : 0;
      const free = (k) => now - last[k] >= LIMITS.cooldown;
      if (ran(car, vx, vy) && free(0)) return KINDS[0];
      if (wrong >= LIMITS.wrong && free(1)) return KINDS[1];
      if (walk >= LIMITS.pavement && free(2)) return KINDS[2];
      if (red >= LIMITS.bus && free(3)) return KINDS[3];
      return null;
    },
    /** That one has been seen: not again for a while. */
    done(kind) { last[KINDS.indexOf(kind)] = now; },
  };
}
