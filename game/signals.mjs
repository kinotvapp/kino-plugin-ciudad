// Traffic signals derived from the lane graph. Pure: no DOM, stateOf allocates nothing.
// A junction is a cluster of lane cells holding nodes of two perpendicular dirs.
// Approaches are ordered by the lane's travel dir (0 north-bound, 1 east, 2 south, 3 west)
// among those present. Two phases: north-south approaches are green during [0, 8000), yellow 2000 more, then all-red
// 1000; east-west the same from 11000. Cars never turn left at a signal, so a phase's movements never cross.
const GREEN = 8000, YELLOW = 2000, PHASE = 11000, CYCLE = 2 * PHASE;

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSignals(lanes, cols, rows, isCrosswalk, { seed = 1 } = {}) {
  const { nodes } = lanes;
  const dirsAt = new Uint8Array(cols * rows);
  for (const n of nodes) dirsAt[n.r * cols + n.c] |= 1 << n.dir;
  const isJ = (m) => ((m & 5) && (m & 10)) ? 1 : 0; // a vertical and a horizontal dir on one cell

  // cluster junction cells; shortcut: Chebyshev distance <= 2 joins cells, because a 3-wide avenue
  // has lanes on columns 0 and 2 so one crossing is two non-adjacent cell pairs. Upgrade if blocks < 3 cells.
  const seedCells = [];
  for (let i = 0; i < dirsAt.length; i++) if (isJ(dirsAt[i])) seedCells.push(i);
  const comp = new Map();
  const clusters = [];
  for (const s of seedCells) {
    if (comp.has(s)) continue;
    const members = [s]; comp.set(s, clusters.length);
    for (let q = 0; q < members.length; q++) {
      const c0 = members[q] % cols, r0 = (members[q] / cols) | 0;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
        const c = c0 + dc, r = r0 + dr;
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        const k = r * cols + c;
        if (isJ(dirsAt[k]) && !comp.has(k)) { comp.set(k, clusters.length); members.push(k); }
      }
    }
    clusters.push(members);
  }

  // every lane cell inside a cluster's bounding box belongs to the junction (covers the avenue's middle cells)
  const jOf = new Int32Array(cols * rows).fill(-1);
  const cellsOf = clusters.map((members, j) => {
    let c0 = cols, c1 = -1, r0 = rows, r1 = -1;
    for (const k of members) { const c = k % cols, r = (k / cols) | 0; c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r); }
    const cells = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (dirsAt[r * cols + c]) { jOf[r * cols + c] = j; cells.push({ c, r }); }
    return cells;
  });

  const stopOf = new Int32Array(nodes.length).fill(-1);
  const rng = mulberry32(seed);
  const junctions = [];
  cellsOf.forEach((cells, cl) => {
    const byDir = [[], [], [], []];
    nodes.forEach((n, i) => {
      if (jOf[n.r * cols + n.c] === cl) return;
      for (const m of n.next) if (nodes[m].dir === n.dir && jOf[nodes[m].r * cols + nodes[m].c] === cl) { byDir[n.dir].push(i); return; }
    });
    const approaches = [];
    for (let d = 0; d < 4; d++) {
      if (!byDir[d].length) continue;
      const stopNodes = byDir[d].map((entry) => {
        // back up through the crosswalk run, stopping short of it
        let i = entry;
        for (let g = 0; g < 8 && isCrosswalk(nodes[i].c, nodes[i].r); g++) {
          const p = nodes[i].prev.find((x) => nodes[x].dir === d && jOf[nodes[x].r * cols + nodes[x].c] < 0);
          if (p === undefined) break;
          i = p;
        }
        return i;
      });
      approaches.push({ dir: d, stopNodes });
    }
    if (approaches.length < 3) return; // a road bend or a plain crossing of two lanes needs no signal
    const j = junctions.length;
    approaches.forEach((a, slot) => { for (const i of a.stopNodes) if (stopOf[i] < 0) stopOf[i] = j * 4 + slot; });
    junctions.push({ cells, approaches, cycle: CYCLE, offset: Math.floor(rng() * CYCLE) });
  });

  // i must be a valid node index (0 <= i < nodes.length)
  function stateOf(i, tMs) {
    const s = stopOf[i];
    if (s < 0) return -1;
    const J = junctions[s >> 2];
    const p = ((tMs + J.offset) % CYCLE + CYCLE) % CYCLE - (J.approaches[s & 3].dir & 1) * PHASE;
    return p < 0 || p >= GREEN + YELLOW ? 2 : p < GREEN ? 0 : 1;
  }
  return { junctions, stopOf, stateOf };
}
