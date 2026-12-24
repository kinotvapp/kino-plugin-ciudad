// Lane graph for right-hand traffic, built once from the map's road cells.
import { drain } from "./loading.mjs";

export const DIR = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// The road predicate for buildLanes on a Tiled map: asphalt and crosswalk cells with no building, minus the corner aprons
// (asphalt tiles drawn flipped), which only give a body that overhangs a ring-road bend somewhere to be.
export const laneRoad = (map) => (c, r) => {
  const g = map.tileAt("ground", c, r);
  return !!g && (g.id === 0 || g.id === 3) && !g.flipH && !map.tileAt("buildings", c, r);
};

// The one-way avenues of a map with a bus lane at each kerb, for buildLanes: 3 cells across; dir: which way the cars go.
export const busways = (map) => map.objects.filter((o) => o.type === "busway").map((o) => ({ x: o.x / map.tileWidth, y: o.y / map.tileWidth, w: o.w / map.tileWidth, h: o.h / map.tileWidth, dir: o.properties.dir }));

const ISLAND = 11; // the most cells in a row without asphalt on a median: a portal's 9 and the refuge

const FILTER = 3; // cells before a junction from which cars that turn off a busway's avenue wait apart: the crosswalk's 2 and the one at the line

export const buildLanes = (...args) => drain(laneSteps(...args));
// buildLanes in steps, for the loading (loading.mjs).
export function* laneSteps(cols, rows, isRoad, oneWay = []) {
  const road = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) road[r * cols + c] = isRoad(c, r) ? 1 : 0;
  const R = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && road[r * cols + c] === 1;

  // A crosswalk's refuge and a station in the median of a 5-wide road (2 road cells each side, the median road again along
  // the road, within a portal and its refuge) count as road, or each half would pass for a 2-wide street.
  const real = road.slice(), Q = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && real[r * cols + c] === 1;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!Q(c, r)) for (const [dx, dy] of [DIR[1], DIR[2]]) {
    const across = (k) => Q(c + dy * k, r + dx * k), along = (s) => { for (let k = 1; k <= ISLAND; k++) if (Q(c + dx * k * s, r + dy * k * s)) return true; return false; };
    if ([1, 2, -1, -2].every(across) && !across(3) && !across(-3) && along(1) && along(-1)) road[r * cols + c] = 1;
  }

  yield;
  // run length and index inside the run, along one axis
  const wH = new Int16Array(cols * rows), iH = new Int16Array(cols * rows);
  const wV = new Int16Array(cols * rows), iV = new Int16Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols;) {
    if (!R(c, r)) { c++; continue; }
    let e = c; while (R(e, r)) e++;
    for (let k = c; k < e; k++) { wH[r * cols + k] = e - c; iH[r * cols + k] = k - c; }
    c = e;
  }
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows;) {
    if (!R(c, r)) { r++; continue; }
    let e = r; while (R(c, e)) e++;
    for (let k = r; k < e; k++) { wV[k * cols + c] = e - r; iV[k * cols + c] = k - r; }
    r = e;
  }
  const lanePair = (w) => (w <= 3 || w === 5 ? [0, w - 1] : [Math.floor(w / 2) - 1, Math.floor(w / 2)]);

  yield;
  const nodes = [];
  const index = new Map(); // (r * cols + c) * 4 + dir -> node index
  const key = (c, r, d) => (r * cols + c) * 4 + d;
  const add = (c, r, d, wide) => { index.set(key(c, r, d), nodes.length); nodes.push({ c, r, dir: d, next: [], prev: [], ...(wide && { wide }) }); };

  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    if (!road[i]) continue;
    const h = wH[i], v = wV[i];
    if (h >= 2 && h <= 8 && v >= 2 * h + 2) {
      const [lo, hi] = lanePair(h);
      if (iH[i] === lo) add(c, r, 2, h === 5); else if (iH[i] === hi) add(c, r, 0, h === 5);
    } else if (v >= 2 && v <= 8 && h >= 2 * v + 2) {
      const one = oneWay.find((b) => c >= b.x && c < b.x + b.w && r >= b.y && r < b.y + b.h);
      if (one) { if (iV[i] === 1) add(c, r, one.dir); continue; }
      const [lo, hi] = lanePair(v);
      if (iV[i] === lo) add(c, r, 3, v === 5); else if (iV[i] === hi) add(c, r, 1, v === 5);
    }
  }

  // Where a 5-wide road goes on 3 wide, centred, its lanes sit one cell further out: a 3-wide lane carried into the 5-wide
  // cells shifts over at the first full cross section, by a short leg with one turn allowed at each end.
  const seeds = nodes.slice(), fwd = [], back = [], jogs = new Set(), jogTurns = new Set();
  function jog(c, r, d, sgn) {
    for (const t of [(d + 1) % 4, (d + 3) % 4]) {
      const [px, py] = DIR[t], oc = c + px, or = r + py, o = index.get(key(oc, or, d));
      if (o === undefined || o >= seeds.length || !nodes[o].wide || ![0, 1, 2, 3, 4].every((k) => Q(oc - px * k, or - py * k))) continue;
      const [a, b] = sgn > 0 ? [[c, r], [oc, or]] : [[oc, or], [c, r]], v = sgn > 0 ? t : (t + 2) % 4;
      for (const [x, y] of [a, b]) { add(x, y, v); jogs.add(y * cols + x); }
      jogTurns.add(key(...a, d) * 4 + v).add(key(...b, v) * 4 + d);
      return true;
    }
    return false;
  }
  yield;
  // junction extension: carry each lane through the crossing road cells; then, at a T junction, a stem lane that starts at
  // the cross street gets its entry cells carried back through it
  for (const [list, sgn] of [[fwd, 1], [back, -1]]) for (const s of seeds) {
    const dx = DIR[s.dir][0] * sgn, dy = DIR[s.dir][1] * sgn;
    let c = s.c + dx, r = s.r + dy;
    for (let n = 0; n < 8 && R(c, r) && !index.has(key(c, r, s.dir)); n++) {
      add(c, r, s.dir, s.wide); list.push(nodes.at(-1));
      if (!s.wide && jog(c, r, s.dir, sgn)) break;
      c += dx; r += dy;
    }
  }
  // An overrun cell is kept only where a turn there leads onto a lane that runs on for 2 more cells: a bend, or a T's
  // stem turning left onto the cross street (on its own phase, signals.mjs).
  const runs = (c, r, d, sgn) => { const [dx, dy] = DIR[d]; return index.has(key(c + sgn * dx, r + sgn * dy, d)) && index.has(key(c + 2 * sgn * dx, r + 2 * sgn * dy, d)); };
  const sides = (d) => [(d + 1) % 4, (d + 3) % 4];
  const bendTo = (n) => sides(n.dir).some((t) => index.has(key(n.c, n.r, t)) && runs(n.c, n.r, t, 1));
  const drop = new Set([
    ...fwd.filter((n) => !index.has(key(n.c + DIR[n.dir][0], n.r + DIR[n.dir][1], n.dir)) && !bendTo(n)),
    ...back.filter((n) => !index.has(key(n.c - DIR[n.dir][0], n.r - DIR[n.dir][1], n.dir)) && !sides(n.dir).some((t) => index.has(key(n.c, n.r, t)) && runs(n.c, n.r, t, -1))),
  ]);
  for (const n of drop) if (jogs.has(n.r * cols + n.c)) drop.delete(n);
  if (drop.size) {
    const kept = nodes.filter((n) => !drop.has(n));
    nodes.length = 0; nodes.push(...kept);
    index.clear();
    nodes.forEach((n, i) => index.set(key(n.c, n.r, n.dir), i));
  }

  const link = () => {
    for (const n of nodes) { n.next = []; n.prev = []; }
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const [dx, dy] = DIR[n.dir];
      const s = index.get(key(n.c + dx, n.r + dy, n.dir));
      if (s !== undefined) n.next.push(s);
      for (const d of [(n.dir + 1) % 4, (n.dir + 3) % 4]) {
        const t = index.get(key(n.c, n.r, d));
        if (t !== undefined && (!jogs.has(n.r * cols + n.c) || jogTurns.has(key(n.c, n.r, n.dir) * 4 + d))) n.next.push(t);
      }
      if (n.next.length) continue;
      // dead end: turn around onto the nearest opposite-direction node to the driver's left
      const [lx, ly] = DIR[(n.dir + 3) % 4];
      for (let k = 1; k <= 8 && R(n.c + lx * k, n.r + ly * k); k++) {
        const t = index.get(key(n.c + lx * k, n.r + ly * k, (n.dir + 2) % 4));
        if (t !== undefined) { n.next.push(t); break; }
      }
    }
    for (let i = 0; i < nodes.length; i++) for (const j of nodes[i].next) nodes[j].prev.push(i);
  };

  yield;
  // prune nodes still lacking next or prev (link() already turned dead ends around)
  for (;;) {
    link();
    yield;
    const kept = nodes.filter((n) => n.next.length && n.prev.length);
    if (kept.length === nodes.length) break;
    nodes.length = 0; nodes.push(...kept);
    index.clear();
    nodes.forEach((n, i) => index.set(key(n.c, n.r, n.dir), i));
  }

  yield;
  // On a one-way avenue whoever turns off waits for another light than who drives on, and the lamps are told apart by the stop
  // node alone. So the lane has two strands from there on, on the same cells: `at` finds the one that goes on; `turns`: the other.
  for (const b of oneWay) {
    const [dx, dy] = DIR[b.dir], on = (n) => n.next.find((m) => nodes[m].dir === b.dir), crossed = (n) => R(n.c + 2 * dy, n.r + 2 * dx);
    const lane = nodes.filter((n) => n.dir === b.dir && n.c >= b.x && n.c < b.x + b.w && n.r >= b.y && n.r < b.y + b.h);
    for (const n of lane) n.oneWay = true;
    for (const n of lane) {
      if (crossed(n)) continue;
      const run = [];
      for (let m = on(n); m !== undefined && run.length < 12 && (run.length < FILTER || crossed(nodes[m])); m = on(nodes[m])) run.push(m);
      const last = nodes[run.at(-1)];
      if (run.length <= FILTER || run.slice(0, FILTER).some((m) => crossed(nodes[m])) || !crossed(nodes[run[FILTER]]) || on(last) === undefined) continue;
      let from = n;
      for (const m of run) {
        const k = nodes[m], aside = k.next.filter((t) => nodes[t].dir !== b.dir);
        from.next.push(nodes.length);
        nodes.push(from = { c: k.c, r: k.r, dir: b.dir, next: aside, prev: [], turns: true });
        k.next = k.next.filter((t) => !aside.includes(t));
      }
    }
  }
  if (oneWay.length) {
    for (const n of nodes) n.prev = [];
    nodes.forEach((n, i) => { for (const m of n.next) nodes[m].prev.push(i); });
  }

  const at = (c, r, d) => (c < 0 || r < 0 || c >= cols || r >= rows ? -1 : (index.get(key(c, r, d)) ?? -1));
  return { nodes, at, cols, rows, jogs };
}

export function laneCells(lanes) {
  const out = new Uint8Array(lanes.cols * lanes.rows);
  for (const n of lanes.nodes) out[n.r * lanes.cols + n.c] = 1;
  return out;
}
