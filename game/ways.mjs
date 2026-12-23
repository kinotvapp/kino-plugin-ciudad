// How people walk from one door to another: by sidewalks and paths, over the street only straight across a crosswalk. Pure.
//
// createWays({ cols, rows, kinds, lawn, waits, stops, tile = 32 }): kinds is cityKinds' grid; lawn(c, r) the open ground people would rather
// not cross (lawnOf); waits(c, r) where others wait for a bus, to be walked round (waitsOf); stops [{ x, y }] where people get on one (stopsOf). Points are { x, y } in units; `who`
// is a person's id: each has their own side and streets, always the same. Two who walk side by side ask with one `who`.
//   wayBetween(a, b, who)         (a, b on the ground as createWays found it: what stands there later does not count) { cells: [first, corners..., last], length } or null: cells as r * cols + c, length in units;
//                                 the last ways asked for are kept and given again: not to be changed
//   alongWay(way, distance, out)  out.x, out.y, out.dir (as citizens') after so many units; before the start and past the end, there
//   distanceAt(way, cell)         the units from the start to a cell of the way, -1 for any other
//   nextCell(way, cell)           where to step from a cell: on along the way, onto it from beside it, the same cell when they are
//                                 there, -1 when the way is not near (ask for a new one). On a crosswalk people go straight on: do
//                                 not ask where two of them cross each other
//   tripBetween(a, b, who)        { first, ride: 0, last: null } on foot, or { first, ride, last } by bus: a way to the stop, the units
//                                 the bus runs, a way from the stop; null
//   ask(a, b, who, onFoot, slow)  the same trip little by little (on foot however far; slow(cell): is this crosswalk to be avoided if it
//                                 can be?): { run(nodes), trip }. run looks at so many cells more at most and says
//                                 whether it is done; then `trip` is what tripBetween answers. Any other question may come in between.
//                                 200 cells take about 0.07 ms on a PC; the longest trip looks at some 13 000
// Keep each person's trip while they are on it: what is kept here does not help who asks for everybody in turn. And spread the asking
// over frames: most ways take well under 1 ms on a PC, the worst (round San Cristóbal's ring) about 10, a phone four times that.
import { KIND, hash } from "./citizens.mjs";
const { WALK, CROSS } = KIND;

export const BUS_FROM = 110; // cells: nearer they walk
export const BUS_SPEED = 2; // times as fast as people out of sight (160 units a second, 80): who saves no time by bus walks
const DX = [0, 1, 0, -1], DY = [1, 0, -1, 0]; // south, east, north, west: half of citizens' `dir`
// What a way costs, in half cells: each cell, more over a lawn, a street to cross (they wait), a corner. A line (a row or a column of
// cells) costs each person up to a fifth more: they keep to one side of the street, and choose among the streets that lead there.
const CELL = 2, LAWN = 1, WAITING = 12, CROSSING = 4, SLOW = 120, TURN = 2, TENTHS = 10, TASTES = 3;
const KEPT = 512; // ways remembered
const FAR = 0x7fffffff;

export function createWays({ cols, rows, kinds, lawn = () => false, waits = () => false, stops = [], tile = 32 }) {
  const size = cols * rows, nodeAt = new Int32Array(size).fill(-1), open = [];
  for (let i = 0; i < size; i++) if (kinds[i] === WALK || kinds[i] === CROSS) { nodeAt[i] = open.length; open.push(i); }
  const cells = Int32Array.from(open), n = cells.length;
  // Where a way may end, by the ground as it was made: a car Kino leaves shuts its cells in `kinds` for a while, and whole days worked out
  // meanwhile are kept. They come to it and cannot go on: the same as for a car half way.
  const ends = Uint8Array.from(cells, (i) => kinds[i] === WALK);
  const apart = (i, j) => Math.abs(i % cols - j % cols) + Math.abs(Math.floor(i / cols) - Math.floor(j / cols));
  const beside = (i, d) => {
    const c = i % cols + DX[d], j = i + DX[d] + DY[d] * cols;
    return c >= 0 && c < cols && j >= 0 && j < size ? j : -1;
  };
  const nodeOf = ({ x, y }) => {
    const c = Math.floor(x / tile), r = Math.floor(y / tile);
    return c >= 0 && r >= 0 && c < cols && r < rows ? nodeAt[r * cols + c] : -1;
  };
  // The sidewalk one step on, or at the far side of the crosswalk that starts there; -1 for none.
  const step = (i, d) => {
    let j = beside(i, d);
    while (kinds[j] === CROSS) j = beside(j, d);
    return kinds[j] === WALK ? j : -1;
  };

  // The graph: from every cell in each direction straight on `to` the first cell where one can turn or must stop, and its `cost`.
  const to = new Int32Array(n * 4).fill(-1), cost = new Uint16Array(n * 4), over = cells.map((i) => { const c = i % cols, r = Math.floor(i / cols); return (lawn(c, r) ? LAWN : 0) + (waits(c, r) ? WAITING : 0); });
  for (let d = 0; d < 4; d++) for (let k = 0; k < n; k++) {
    const a = DX[d] + DY[d] > 0 ? n - 1 - k : k, i = cells[a], j = step(i, d); // the furthest first: the rest of the way is known
    if (j < 0) continue;
    const b = nodeAt[j], straight = to[b * 4 + d] >= 0 && step(j, (d + 1) % 4) < 0 && step(j, (d + 3) % 4) < 0, far = apart(i, j);
    to[a * 4 + d] = straight ? to[b * 4 + d] : b;
    cost[a * 4 + d] = far * CELL + (far > 1 ? CROSSING : 0) + over[b] + (straight ? cost[b * 4 + d] : 0);
  }

  // In a heap each number is how far, times the number of places, plus the place.
  function push(heap, v) {
    let i = heap.length;
    heap.push(v);
    for (let up; i > 0 && heap[up = (i - 1) >> 1] > v; i = up) heap[i] = heap[up];
    heap[i] = v;
  }
  function pop(heap) {
    const top = heap[0], v = heap.pop(), left = heap.length;
    let i = 0;
    for (let k = 1; k < left; k = 2 * i + 1) {
      if (k + 1 < left && heap[k + 1] < heap[k]) k++;
      if (heap[k] >= v) break;
      heap[i] = heap[k]; i = k;
    }
    if (left) heap[i] = v;
    return top;
  }

  // How many cells it is from everywhere to the nearest stop, and which one that is.
  const stopOf = new Int32Array(n).fill(-1), stopFar = new Int32Array(n).fill(FAR);
  const heap = [], reach = (node, stop, far) => { if (far < stopFar[node]) { stopFar[node] = far; stopOf[node] = stop; push(heap, far * n + node); } };
  for (const s of stops) {
    const a = nodeOf(s);
    if (a >= 0 && kinds[cells[a]] === WALK) reach(a, a, 0);
  }
  while (heap.length) {
    const v = pop(heap), a = v % n;
    if ((v - a) / n === stopFar[a]) for (let d = 0; d < 4; d++) {
      const j = step(cells[a], d);
      if (j >= 0) reach(nodeAt[j], stopOf[a], stopFar[a] + apart(cells[a], j));
    }
  }
  // Who is on a crosswalk goes by the nearer of its ends.
  for (let a = 0; a < n; a++) if (kinds[cells[a]] === CROSS) for (let d = 0; d < 4; d++) {
    const j = step(cells[a], d), b = nodeAt[j];
    if (j < 0 || stopOf[b] < 0 || stopFar[b] + apart(cells[a], j) >= stopFar[a]) continue;
    stopFar[a] = stopFar[b] + apart(cells[a], j); stopOf[a] = stopOf[b];
  }

  // Each question under way has its own desk: the arrays it works on and how many cells it may still look at before it pauses (`left`).
  // The desk of one that is done serves the next.
  const desks = [], takeDesk = () => desks.pop() ?? { best: new Int32Array(n * 4), from: new Int32Array(n * 4), heap: [], left: 0 };

  // A*. A state is a cell and the direction one came in: cell * 4 + direction.
  function* search(a, b, who, desk, slow) {
    const { best, from, heap } = desk;
    // The guess is what lines cost on average: at times a hair longer than the best way, in half the time.
    const goal = cells[b], guess = (node) => apart(cells[node], goal) * CELL * (TENTHS + 1);
    best.fill(FAR); heap.length = 0;
    for (let at = a, state = -1; ;) {
      while (desk.left <= 0) yield;
      desk.left--;
      const i = cells[at], g = state < 0 ? 0 : best[state];
      for (let d = 0; d < 4; d++) {
        let t = to[at * 4 + d], w = cost[at * 4 + d];
        if (t < 0 || (state >= 0 && d === (state + 2) % 4)) continue;
        if (t === to[b * 4 + d] && w > cost[b * 4 + d]) { t = b; w -= cost[b * 4 + d]; } // the end is on this stretch
        if (slow) { const j = beside(i, d); if (kinds[j] === CROSS && slow(j)) w += SLOW; }
        const line = d & 1 ? Math.floor(i / cols) : i % cols, next = t * 4 + d;
        const v = g + w * (TENTHS + hash(who, line, d & 1) % TASTES) + (state >= 0 && d !== state % 4 ? TURN * TENTHS : 0);
        if (v < best[next]) { best[next] = v; from[next] = state; push(heap, (v + guess(t)) * n * 4 + next); }
      }
      let top;
      do {
        if (!heap.length) return null;
        top = pop(heap); state = top % (n * 4); at = state >> 2;
      } while ((top - state) / (n * 4) !== best[state] + guess(at)); // a cheaper way there was found since
      if (at === b) return corners(cells[a], state, from);
    }
  }
  function corners(start, end, from) {
    const out = [];
    let length = 0;
    for (let s = end, before = -1; s >= 0; before = s, s = from[s]) if (before < 0 || (s - before) % 4) out.push(cells[s >> 2]);
    out.push(start);
    out.reverse();
    for (let k = 1; k < out.length; k++) length += apart(out[k - 1], out[k]) * tile;
    return { cells: out, length };
  }

  const kept = new Map();
  function* findWay(from, to, who, desk, slow = null) {
    const a = nodeOf(from), b = nodeOf(to);
    if (a < 0 || b < 0 || !ends[b]) return null;
    if (a === b) return { cells: [cells[a]], length: 0 };
    if (slow) return yield* search(a, b, who, desk, slow); // true today only: not kept
    const key = `${a},${b},${who}`;
    let way = kept.get(key);
    if (way === undefined) way = yield* search(a, b, who, desk); else kept.delete(key);
    kept.set(key, way); // the last asked are the last forgotten
    if (kept.size > KEPT) kept.delete(kept.keys().next().value);
    return way;
  }

  function alongWay(way, distance, out = { x: 0, y: 0, dir: 0 }) {
    let left = distance > 0 ? distance / tile : 0, c = way.cells[0] % cols, r = Math.floor(way.cells[0] / cols);
    out.dir = 0;
    for (let k = 1; k < way.cells.length; k++) {
      const dc = way.cells[k] % cols - c, dr = Math.floor(way.cells[k] / cols) - r, far = Math.abs(dc + dr), go = Math.min(left, far);
      out.dir = dr > 0 ? 0 : dc > 0 ? 2 : dr < 0 ? 4 : 6;
      c += dc / far * go; r += dr / far * go;
      left -= go;
      if (go < far) break;
    }
    out.x = (c + 0.5) * tile; out.y = (r + 0.5) * tile;
    return out;
  }

  function distanceAt(way, cell) {
    let before = 0;
    for (let k = 0; k < way.cells.length; k++) {
      const i = way.cells[k], j = way.cells[k + 1] ?? i, here = apart(i, cell), far = apart(i, j);
      // on this straight stretch: as far from both ends together as they are apart
      if (here + apart(cell, j) === far) return (before + here) * tile;
      before += far;
    }
    return -1;
  }

  const spot = { x: 0, y: 0, dir: 0 };
  function nextCell(way, cell) {
    const done = distanceAt(way, cell);
    if (done >= 0) {
      alongWay(way, done + tile, spot);
      return Math.floor(spot.y / tile) * cols + Math.floor(spot.x / tile);
    }
    let next = -1, most = -1;
    for (let d = 0; d < 4; d++) {
      const j = beside(cell, d), far = kinds[j] === WALK ? distanceAt(way, j) : -1;
      if (far > most) { most = far; next = j; }
    }
    return next;
  }

  const middle = (node) => ({ x: (cells[node] % cols + 0.5) * tile, y: (Math.floor(cells[node] / cols) + 0.5) * tile });
  // shortcut: from any stop a bus goes to any other; by `lines` when they run
  function* findTrip(from, to, who, desk, onFoot = false, slow = null) {
    if (onFoot) { const first = yield* findWay(from, to, who, desk, slow); return first && { first, ride: 0, last: null }; }
    const a = nodeOf(from), b = nodeOf(to);
    if (a < 0 || b < 0 || !ends[b]) return null;
    const s = stopOf[a], t = stopOf[b], stops = s >= 0 && t >= 0 && s !== t, ride = stops ? apart(cells[s], cells[t]) : 0;
    const byBus = stops ? stopFar[a] + stopFar[b] + ride / BUS_SPEED : Infinity, air = apart(cells[a], cells[b]);
    // When even as the crow flies it is too far there is no need to look for the way on foot.
    const way = air > BUS_FROM && byBus < air ? null : yield* findWay(from, to, who, desk);
    if (way && (way.length <= BUS_FROM * tile || way.length <= byBus * tile)) return { first: way, ride: 0, last: null };
    return stops ? { first: yield* findWay(from, middle(s), who, desk), ride: ride * tile, last: yield* findWay(middle(t), to, who, desk) } : null;
  }

  // The whole answer at once.
  const now = (find) => (from, to, who = 0) => {
    const desk = takeDesk();
    desk.left = Infinity;
    const { value } = find(from, to, who, desk).next();
    desks.push(desk);
    return value;
  };
  function ask(from, to, who = 0, onFoot = false, slow = null) {
    let desk = takeDesk();
    const steps = findTrip(from, to, who, desk, onFoot, slow), asked = {
      trip: null,
      run(nodes) {
        if (!desk) return true;
        desk.left = nodes;
        const { done, value } = steps.next();
        if (done) { asked.trip = value; desks.push(desk); desk = null; }
        return done;
      },
    };
    return asked;
  }

  return { wayBetween: now(findWay), alongWay, distanceAt, nextCell, tripBetween: now(findTrip), ask };
}

/** lawn for createWays on a Tiled map: grass off the footpaths, and the sports courts. */
export function lawnOf(map, tile = 32) {
  const { cols } = map, path = new Set(), courts = map.objects.filter((o) => o.type === "court");
  const cell = (v) => Math.floor(v / tile);
  for (const { type, x, y, polyline, properties } of map.objects) if (type === "path") polyline.forEach((p, k) => {
    const q = polyline[k - 1] ?? p, half = properties.width / 2, n = Math.ceil(Math.hypot(p.x - q.x, p.y - q.y) / (tile / 2)) || 1;
    for (let i = 1; i <= n; i++) {
      const px = x + q.x + (p.x - q.x) * i / n, py = y + q.y + (p.y - q.y) * i / n;
      for (let r = cell(py - half); r <= cell(py + half); r++) for (let c = cell(px - half); c <= cell(px + half); c++) path.add(r * cols + c);
    }
  });
  return (c, r) => {
    const x = (c + 0.5) * tile, y = (r + 0.5) * tile;
    return (map.tileAt("ground", c, r)?.id === 2 && !path.has(r * cols + c)) || courts.some((o) => x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h);
  };
}

/** waits for createWays: the cells by the stops of the TransmiKino. Those of other kinds have no bus yet (San Cristóbal's feeder). */
export function waitsOf(map) {
  const cells = new Set();
  for (const { type, properties: p } of map.objects) if (type === "stop" && p?.kind === "transmikino" && p.wait) {
    const [c0, r0, w, h] = p.wait.split(",").map(Number);
    for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) cells.add(r * map.cols + c);
  }
  return (c, r) => cells.has(r * map.cols + c);
}

/** stops for createWays, those of the busetas: corners of the avenues, and none of the map's own: the TransmiKino's are for who rides it
 *  (riders.mjs), at the others no bus comes yet. kerb(x, y): does a lane for cars pass there? Where only the big buses do no buseta comes (berths of buseta.mjs). */
export function stopsOf(map, kinds, kerb = () => true, tile = 32) {
  return avenueCorners(map, kinds, tile).filter((p) => kerb(p.x, p.y));
}

/** The corners at the crosswalks of the avenues. */
export function avenueCorners(map, kinds, tile = 32) {
  const { cols, rows } = map, out = [];
  for (const { type, x, y, w, h } of map.objects) if (type === "avenida") {
    const c0 = Math.max(0, Math.floor(x / tile) - 1), c1 = Math.min(cols - 1, Math.floor((x + w) / tile)), r1 = Math.min(rows - 1, Math.floor((y + h) / tile));
    for (let r = Math.max(0, Math.floor(y / tile) - 1); r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * cols + c;
      if (kinds[i] === WALK && [i - 1, i + 1, i - cols, i + cols].some((j) => kinds[j] === CROSS)) out.push({ x: (c + 0.5) * tile, y: (r + 0.5) * tile });
    }
  }
  return out;
}
