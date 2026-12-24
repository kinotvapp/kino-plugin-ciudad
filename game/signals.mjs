// Traffic signals derived from the lane graph. Pure: no DOM; stateOf, leftStateOf, greenAt, nextGreen, turnAt and exitOf
// allocate nothing.
// A junction is a cluster of lane cells holding nodes of two perpendicular dirs.
// Approaches are ordered by the lane's travel dir (0 north-bound, 1 east, 2 south, 3 west) among those present.
// Phases run in order, each a green, 2 s of yellow and 1 s of all-red; after the last, 4 s more of all-red for those on foot, or
// they would hardly ever find a crosswalk safe: cars turn over it in every other phase. A 4-way: north-south straight and right (8 s),
// east-west straight and right (8 s): 26 s, no left turns (on this grid two opposing lefts need each other's first cell,
// so shared arrows starve one of them). A T: the through road straight and right (8 s), the arrow of the through
// approach whose left leads into the stem (4 s), the stem left and right (8 s): 33 s. A left turn never shares a phase
// with oncoming traffic. U-turns have no phase. A phase that drives across a 5-wide avenue has 2 s of all-red: a bus at
// ~100 u/s needs up to 3.5 s for the crosswalk, the 5 cells and its own length.
// Where a one-way avenue with bus lanes (busways in lanes.mjs) meets a calle: the avenue straight on and its buses, both ways (5 s: one of
// 205 u that sets off LAG after the green is across after 5.5 s); then, the buses at red, whoever turns off it too, left and right over
// the bus lanes (4 s; straight on stays green all along, or in the one lane they would hold each other up); the calle straight and right
// (7 s): 29 s. Its ends are Ts without the phases of what cannot be driven there.
import { drain } from "./loading.mjs";

const AVENUE = 5000, CALLE = 7000, GO = 8000, ARROW = 4000, YELLOW = 2000, CLEAR = 1000, CLEAR_WIDE = 2000, ON_FOOT = 4000;
const SHOWN = 1000, LAST = 1000, HOLD = 12000; // favour(): the least another's green is seen; what is left of its own when it is held; for so long at most

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const buildSignals = (...args) => drain(signalSteps(...args));
// buildSignals in steps, for the loading (loading.mjs).
export function* signalSteps(lanes, cols, rows, isCrosswalk, { seed = 1 } = {}) {
  const { nodes } = lanes;
  const dirsAt = new Uint8Array(cols * rows);
  for (const n of nodes) dirsAt[n.r * cols + n.c] |= 1 << n.dir;
  // a vertical and a horizontal dir on one cell, unless that is a lane shifting over (lanes.jogs)
  const isJ = (k) => (dirsAt[k] & 5) && (dirsAt[k] & 10) && !lanes.jogs.has(k) ? 1 : 0;
  // cells of a 5-wide road's outer lanes: bit 1 an up-down road, bit 2 a left-right one
  const wideAt = new Uint8Array(cols * rows);
  for (const n of nodes) if (n.wide) wideAt[n.r * cols + n.c] |= 1 << (n.dir & 1);
  const oneWay = new Uint8Array(cols * rows); // cells of a one-way avenue's lane, which has a bus lane on each side: 1 up-down, 2 left-right
  for (const n of nodes) if (n.oneWay) oneWay[n.r * cols + n.c] = 1 + (n.dir & 1);

  // cluster junction cells; shortcut: Chebyshev distance <= 2 joins cells, because a 3-wide avenue
  // has lanes on columns 0 and 2 so one crossing is two non-adjacent cell pairs. Upgrade if blocks < 3 cells.
  const seedCells = [];
  for (let i = 0; i < dirsAt.length; i++) if (isJ(i)) seedCells.push(i);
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
        if (isJ(k) && !comp.has(k)) { comp.set(k, clusters.length); members.push(k); }
      }
      // the two outer lanes of a 5-wide road cross in one junction
      for (const [bit, dc, dr] of [[1, 4, 0], [1, -4, 0], [2, 0, 4], [2, 0, -4]]) {
        const c = c0 + dc, r = r0 + dr, k = r * cols + c;
        if (c >= 0 && r >= 0 && c < cols && r < rows && wideAt[members[q]] & wideAt[k] & bit && isJ(k) && !comp.has(k)) { comp.set(k, clusters.length); members.push(k); }
      }
    }
    clusters.push(members);
  }

  // every lane cell inside a cluster's bounding box belongs to the junction (covers the avenue's middle cells)
  const jOf = new Int32Array(cols * rows).fill(-1);
  const cellsOf = clusters.map((members, j) => {
    let c0 = cols, c1 = -1, r0 = rows, r1 = -1;
    for (const k of members) { const c = k % cols, r = (k / cols) | 0; c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r); }
    for (const k of members) if (oneWay[k]) { const c = k % cols, r = (k / cols) | 0, across = oneWay[k] === 1; c0 = Math.min(c0, c - across); c1 = Math.max(c1, c + across); r0 = Math.min(r0, r - !across); r1 = Math.max(r1, r + !across); }
    const cells = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (dirsAt[r * cols + c]) { jOf[r * cols + c] = j; cells.push({ c, r }); }
    return cells;
  });

  const stopOf = new Int32Array(nodes.length).fill(-1);
  const rng = mulberry32(seed);
  const junctions = [];
  const junction = (cells, cl) => { // (a plain function: V8 runs a generator's own loops several times slower)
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
    const one = nodes.filter((n) => n.oneWay && jOf[n.r * cols + n.c] === cl);
    if (approaches.length < 3 && !one.length) return; // a road bend or a plain crossing of two lanes needs no signal
    const j = junctions.length;
    approaches.forEach((a, slot) => { for (const i of a.stopNodes) if (stopOf[i] < 0) stopOf[i] = j * 4 + slot; });
    const dirs = approaches.map((a) => a.dir), stem = dirs.find((d) => !dirs.includes((d + 2) % 4));
    let phases = stem === undefined
      ? [[GO, [0, 2], []], [GO, [1, 3], []]]
      : [[GO, dirs.filter((d) => d !== stem), []], [ARROW, [], [(stem + 3) % 4]], [GO, [stem], [stem]]];
    let through = false;
    if (one.length) {
      const [{ dir }] = one, calle = dirs.filter((d) => d !== dir), goesOn = one.some((n) => n.next.some((m) => nodes[m].oneWay && jOf[nodes[m].r * cols + nodes[m].c] !== cl));
      through = goesOn && dirs.includes(dir);
      if (through) phases = [[AVENUE, [dir], []], [ARROW, [dir], [dir]], [CALLE, calle, []]];
      else phases = [[GO, calle, []], goesOn ? [ARROW, [], [(dir + 1) % 4]] : [GO, [dir], [dir]]];
    }
    let at = 0, wide = 0;
    for (const x of cells) wide |= wideAt[x.r * cols + x.c];
    for (const a of approaches) a.goAt = a.goMs = a.busMs = a.leftAt = a.leftMs = -1;
    const list = phases.map(([green, go, left]) => {
      for (const a of approaches) {
        if (go.includes(a.dir)) { if (a.goAt < 0) { a.goAt = at; a.busMs = green; } a.goMs = at + green - a.goAt; } // busMs: of the first phase alone
        if (left.includes(a.dir)) { a.leftAt = at; a.leftMs = green; }
      }
      const p = { at, green, go, left };
      // dir 0/2 (up-down) drives across a left-right road (bit 2), dir 1/3 across an up-down one; a left turn crosses either
      at += green + YELLOW + (go.some((d) => wide & (d & 1 ? 1 : 2)) || (left.length && wide) ? CLEAR_WIDE : CLEAR);
      return p;
    });
    at += ON_FOOT;
    junctions.push({ cells, approaches, phases: list, cycle: at, offset: Math.floor(rng() * at), ...(through && { buses: one[0].dir }) });
  };
  for (const [cl, cells] of cellsOf.entries()) {
    yield;
    junction(cells, cl);
  }

  // 0 green, 1 yellow, 2 red for a window of `green` ms starting `at` ms into the junction's cycle (at < 0: never)
  function lamp(J, at, green, tMs) {
    if (at < 0) return 2;
    const p = ((tMs + J.offset - at) % J.cycle + J.cycle) % J.cycle;
    return p < green ? 0 : p < green + YELLOW ? 1 : 2;
  }
  // straight on and right turns (both turns, at a stop node of the strand that turns off an avenue); i must be a valid node index (0 <= i < nodes.length), -1 if it is no stop node
  function stateOf(i, tMs) {
    const s = stopOf[i];
    if (s < 0) return -1;
    const J = junctions[s >> 2], a = J.approaches[s & 3];
    return nodes[i].turns ? lamp(J, a.leftAt, a.leftMs, tMs) : lamp(J, a.goAt, a.goMs, tMs);
  }
  // the left-turn arrow of the same stop node (on a T's stem it shows with the right turn; always red at a 4-way)
  function leftStateOf(i, tMs) {
    const s = stopOf[i];
    if (s < 0) return -1;
    const J = junctions[s >> 2], a = J.approaches[s & 3];
    return lamp(J, a.leftAt, a.leftMs, tMs);
  }

  // For what is not on the lane graph (the buses on an avenue's busway): junction J's straight-on lamp for travel dir, as
  // stateOf; no such approach is always red. On a one-way avenue (buses: the cars' direction) the buses' own lamp, one for both directions.
  const goOf = (J, dir) => { if (J.buses === (dir + 2) % 4) dir = J.buses; for (let q = 0; q < J.approaches.length; q++) if (J.approaches[q].dir === dir) return J.approaches[q]; return null; };
  function greenAt(J, dir, tMs) {
    const a = goOf(J, dir);
    return a ? lamp(J, a.goAt, a.busMs, tMs) : 2;
  }
  // the first time >= tMs that lamp turns green, Infinity if never
  function nextGreen(J, dir, tMs) {
    const a = goOf(J, dir);
    if (!a || a.goAt < 0) return Infinity;
    const p = ((tMs + J.offset - a.goAt) % J.cycle + J.cycle) % J.cycle;
    return p ? tMs + J.cycle - p : tMs;
  }

  // does phase q leave somebody straight on at green who has it in the next one too (an avenue with bus lanes)?
  function runsOn(phases, q) {
    if (q < 0 || q + 1 >= phases.length) return false;
    for (let k = 0; k < phases[q].go.length; k++) if (phases[q + 1].go.includes(phases[q].go[k])) return true;
    return false;
  }
  /** Every frame, after the cars have moved: junction J hurries to its green for travel dir (left: that of its left arrow, or of the lane that turns off an
   * avenue), and holds it. Its clock goes on past the rest of another's green, and from the end of a clearing straight to that green; every yellow that is
   * seen, and the clearing after it, last as ever. clear(): nobody on foot is on its crosswalks, and no bus in it or let into it; else it runs as always, and so it does once that green is over, until release(). */
  function favour(J, dir, tMs, dt, clear, left = false) {
    let a = null;
    for (let q = 0; q < J.approaches.length; q++) if (J.approaches[q].dir === dir) a = J.approaches[q];
    const at = a ? (left ? a.leftAt : a.goAt) : -1;
    if (at < 0) return;
    const { phases, cycle } = J, p = ((tMs + J.offset) % cycle + cycle) % cycle, own = (left ? a.leftMs : a.goMs) - (p - at);
    let by = 0;
    if (p >= at && own > 0) {
      J.had = at;
      if (own > LAST || (J.held ?? 0) + dt > HOLD || !clear()) return;
      J.held = (J.held ?? 0) + dt; by = -dt;
    } else {
      if (J.had === at) return; // once, or it would come back for ever
      let q = phases.length - 1, to = 0;
      while (phases[q].at > p) q--;
      while (phases[to].at !== at) to++;
      while (runsOn(phases, to - 1)) to--; // or that green would begin out of nothing
      const { at: from, green } = phases[q], end = q + 1 < phases.length ? phases[q + 1].at : cycle - ON_FOOT, rest = end - p;
      if (p < from + green) by = p - from < SHOWN ? 0 : from + green - p;
      else if (p < from + green + YELLOW || runsOn(phases, q) || rest > CLEAR || cycle - p <= CLEAR) return; // the round's last second: it may be a clearing that was moved there
      else by = (phases[to].at - Math.max(0, rest) - p + 2 * cycle) % cycle; // as much of the clearing before that green as was left of this one
      if (!by || !clear()) return;
    }
    J.offset = (J.offset + by + cycle) % cycle;
  }
  /** It is done there: the lights run on by themselves. */
  const release = (J) => { J.held = 0; J.had = -1; };

  // Movements: k = 0 straight on, 1 right, 3 left (a U-turn is never one). A turn happens at the first junction node
  // with a link that way whose lane runs straight out of the junction.
  const jAt = new Int32Array(cols * rows).fill(-1);
  junctions.forEach((J, j) => { for (const x of J.cells) jAt[x.r * cols + x.c] = j; });
  const inside = (n) => jAt[nodes[n].r * cols + nodes[n].c] >= 0;
  const straight = (n) => { const nx = nodes[n].next; for (let k = 0; k < nx.length; k++) if (nodes[nx[k]].dir === nodes[n].dir) return nx[k]; return -1; };
  const out = (n) => { for (let g = 0; g < 8 && n >= 0; g++) { if (!inside(n)) return n; n = straight(n); } return -1; };
  // the node a car making move k (1 or 3) turns onto at junction node n, -1 if it does not turn here
  function turnAt(n, k) {
    const nx = nodes[n].next, w = (nodes[n].dir + k) % 4;
    for (let q = 0; q < nx.length; q++) if (nodes[nx[q]].dir === w && out(nx[q]) >= 0) return nx[q];
    return -1;
  }
  // the first node past the junction for move k from entry node e (its first junction node); -1 if the move does not
  // exist or no phase lets that approach make it
  function exitOf(e, k) {
    const J = junctions[jAt[nodes[e].r * cols + nodes[e].c]];
    if (!J) return -1;
    let a = null;
    for (let q = 0; q < J.approaches.length; q++) if (J.approaches[q].dir === nodes[e].dir) a = J.approaches[q];
    if (!a || (k === 3 ? a.leftAt : a.goAt) < 0) return -1;
    for (let n = e, g = 0; n >= 0 && g < 8; g++) {
      if (!inside(n)) return k === 0 ? n : -1;
      if (k) { const t = turnAt(n, k); if (t >= 0) return out(t); }
      n = straight(n);
    }
    return -1;
  }
  return { junctions, stopOf, stateOf, leftStateOf, greenAt, nextGreen, turnAt, exitOf, favour, release };
}
