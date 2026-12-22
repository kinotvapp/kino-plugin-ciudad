// Lane graph for right-hand traffic, built once from the map's road cells.
export const DIR = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// The road predicate for buildLanes on a Tiled map: asphalt and crosswalk cells with no building, minus the corner aprons
// (asphalt tiles drawn flipped), which only give a body that overhangs a ring-road bend somewhere to be.
export const laneRoad = (map) => (c, r) => {
  const g = map.tileAt("ground", c, r);
  return !!g && (g.id === 0 || g.id === 3) && !g.flipH && !map.tileAt("buildings", c, r);
};

export function buildLanes(cols, rows, isRoad) {
  const road = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) road[r * cols + c] = isRoad(c, r) ? 1 : 0;
  const R = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && road[r * cols + c] === 1;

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
  const lanePair = (w) => (w <= 3 ? [0, w - 1] : [Math.floor(w / 2) - 1, Math.floor(w / 2)]);

  const nodes = [];
  const index = new Map(); // (r * cols + c) * 4 + dir -> node index
  const key = (c, r, d) => (r * cols + c) * 4 + d;
  const add = (c, r, d) => { index.set(key(c, r, d), nodes.length); nodes.push({ c, r, dir: d, next: [], prev: [] }); };

  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    if (!road[i]) continue;
    const h = wH[i], v = wV[i];
    if (h >= 2 && h <= 8 && v >= 2 * h + 2) {
      const [lo, hi] = lanePair(h);
      if (iH[i] === lo) add(c, r, 2); else if (iH[i] === hi) add(c, r, 0);
    } else if (v >= 2 && v <= 8 && h >= 2 * v + 2) {
      const [lo, hi] = lanePair(v);
      if (iV[i] === lo) add(c, r, 3); else if (iV[i] === hi) add(c, r, 1);
    }
  }

  // junction extension: carry each lane through the crossing road cells
  const seeds = nodes.slice(), fwd = [], back = [];
  for (const s of seeds) {
    const [dx, dy] = DIR[s.dir];
    let c = s.c + dx, r = s.r + dy;
    for (let n = 0; n < 8 && R(c, r) && !index.has(key(c, r, s.dir)); n++) { add(c, r, s.dir); fwd.push(nodes.at(-1)); c += dx; r += dy; }
  }
  // T junction: a stem lane that starts at the cross street gets its entry cells carried back through it
  for (const s of seeds) {
    const [dx, dy] = DIR[s.dir];
    let c = s.c - dx, r = s.r - dy;
    for (let n = 0; n < 8 && R(c, r) && !index.has(key(c, r, s.dir)); n++) { add(c, r, s.dir); back.push(nodes.at(-1)); c -= dx; r -= dy; }
  }
  // An overrun cell is kept only for a bend: a turn there must lead onto a lane that starts at that cell and runs on for
  // 2 more cells. At a T the stem's overrun cell would join the cross street's through lane (a left turn at a light).
  const runs = (c, r, d, sgn) => { const [dx, dy] = DIR[d]; return index.has(key(c + sgn * dx, r + sgn * dy, d)) && index.has(key(c + 2 * sgn * dx, r + 2 * sgn * dy, d)); };
  const sides = (d) => [(d + 1) % 4, (d + 3) % 4];
  const joins = (c, r, t) => { const [dx, dy] = DIR[t]; return index.has(key(c - dx, r - dy, t)); }; // t is a through lane here
  const bendTo = (n) => sides(n.dir).some((t) => index.has(key(n.c, n.r, t)) && runs(n.c, n.r, t, 1) && !joins(n.c, n.r, t));
  const drop = new Set([
    ...fwd.filter((n) => !index.has(key(n.c + DIR[n.dir][0], n.r + DIR[n.dir][1], n.dir)) && !bendTo(n)),
    ...back.filter((n) => !index.has(key(n.c - DIR[n.dir][0], n.r - DIR[n.dir][1], n.dir)) && !sides(n.dir).some((t) => index.has(key(n.c, n.r, t)) && runs(n.c, n.r, t, -1))),
  ]);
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
        if (t !== undefined) n.next.push(t);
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

  // prune nodes still lacking next or prev (link() already turned dead ends around)
  for (;;) {
    link();
    const kept = nodes.filter((n) => n.next.length && n.prev.length);
    if (kept.length === nodes.length) break;
    nodes.length = 0; nodes.push(...kept);
    index.clear();
    nodes.forEach((n, i) => index.set(key(n.c, n.r, n.dir), i));
  }

  const at = (c, r, d) => (c < 0 || r < 0 || c >= cols || r >= rows ? -1 : (index.get(key(c, r, d)) ?? -1));
  return { nodes, at, cols, rows };
}

export function laneCells(lanes) {
  const out = new Uint8Array(lanes.cols * lanes.rows);
  for (const n of lanes.nodes) out[n.r * lanes.cols + n.c] = 1;
  return out;
}
