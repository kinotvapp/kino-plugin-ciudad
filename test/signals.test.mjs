import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";

// 2-wide lattice: streets at 4-5, 14-15, 24-25; crosswalks on the 2 cells before each crossing
const SIZE = 30;
const band = (x) => [0, 1, 2].some((k) => x >= 4 + k * 10 && x < 6 + k * 10);
const near = (x) => !band(x) && [0, 1, 2].some((k) => (x >= 2 + k * 10 && x < 4 + k * 10) || (x >= 6 + k * 10 && x < 8 + k * 10));
const road = (c, r) => c >= 0 && r >= 0 && c < SIZE && r < SIZE && (band(c) || band(r));
const cw = (c, r) => road(c, r) && ((band(c) && near(r)) || (band(r) && near(c)));
const L = buildLanes(SIZE, SIZE, road);
const S = buildSignals(L, SIZE, SIZE, cw);
const junctionAt = (c, r) => S.junctions.find((j) => j.cells.some((x) => x.c === c && x.r === r));

test("4-way junction: 4 approaches, stop nodes sit before the crosswalk", () => {
  const j = junctionAt(14, 14);
  assert.deepEqual(j.approaches.map((a) => a.dir), [0, 1, 2, 3]);
  const south = j.approaches.find((a) => a.dir === 2);
  assert.deepEqual(south.stopNodes, [L.at(14, 11, 2)]); // crosswalk rows 12-13
  assert.ok(S.stopOf[L.at(14, 11, 2)] >= 0);
  assert.equal(S.stopOf[L.at(14, 12, 2)], -1);
  assert.equal(S.stopOf[L.at(14, 13, 2)], -1);
});

// one char per second from the start of a junction's cycle: 0 green, 1 yellow, 2 red
const lampRun = (j, f, node) => { let out = ""; for (let t = 0; t < j.cycle; t += 1000) out += f(node, t - j.offset); return out; };
const lamp = (red, green, total) => "2".repeat(red) + "0".repeat(green) + "11" + "2".repeat(total - red - green - 2);
const stopAt = (j, d) => j.approaches.find((a) => a.dir === d).stopNodes[0];
// every movement not red at time t belongs to one phase of the junction's list
function onePhase(s, j, t) {
  const on = [];
  for (const a of j.approaches) {
    if (s.stateOf(a.stopNodes[0], t) !== 2) on.push(["go", a.dir]);
    if (s.leftStateOf(a.stopNodes[0], t) !== 2) on.push(["left", a.dir]);
  }
  return j.phases.some((p) => on.every(([k, d]) => p[k].includes(d)));
}

test("4-way: N-S go, then E-W go; green 8 s, yellow 2 s, all-red 1 s, then 4 s for those on foot; 26 s; no left arrow", () => {
  const j = junctionAt(14, 14);
  assert.equal(j.cycle, 26000);
  assert.deepEqual(j.phases.map((p) => [p.at, p.green, p.go, p.left]), [[0, 8000, [0, 2], []], [11000, 8000, [1, 3], []]]);
  for (const d of [0, 2]) assert.equal(lampRun(j, S.stateOf, stopAt(j, d)), lamp(0, 8, 26), `go ${d}`);
  for (const d of [1, 3]) assert.equal(lampRun(j, S.stateOf, stopAt(j, d)), lamp(11, 8, 26), `go ${d}`);
  for (const d of [0, 1, 2, 3]) assert.equal(lampRun(j, S.leftStateOf, stopAt(j, d)), "2".repeat(26), `no arrow ${d}`);
  for (const jn of S.junctions) for (let t = 0; t < 2 * jn.cycle; t += 250) assert.ok(onePhase(S, jn, t), `t=${t}: one phase at a time`);
});

test("non-stop nodes report -1; a 10 s jump equals stepping", () => {
  assert.equal(S.stateOf(L.at(14, 13, 2), 0), -1);
  assert.equal(S.leftStateOf(L.at(14, 13, 2), 0), -1);
  const n = S.junctions[0].approaches[0].stopNodes[0];
  const j = S.junctions[0];
  for (let t0 = 0; t0 < 2 * j.cycle; t0 += 700) {
    let t = t0;
    for (let k = 0; k < 20; k++) t += 500;
    assert.equal(S.stateOf(n, t), S.stateOf(n, t0 + 10000));
    assert.equal(S.stateOf(n, t0), S.stateOf(n, t0 + 7 * j.cycle));
    assert.equal(S.leftStateOf(n, t), S.leftStateOf(n, t0 + 10000));
    assert.equal(S.leftStateOf(n, t0), S.leftStateOf(n, t0 + 7 * j.cycle));
  }
});

test("seeded: same seed same offsets, integer in [0, cycle)", () => {
  const a = buildSignals(L, SIZE, SIZE, cw, { seed: 5 }), b = buildSignals(L, SIZE, SIZE, cw, { seed: 5 });
  assert.deepEqual(a.junctions.map((j) => j.offset), b.junctions.map((j) => j.offset));
  for (const j of a.junctions) assert.ok(Number.isInteger(j.offset) && j.offset >= 0 && j.offset < j.cycle);
});

const load = (rel) => loadTiled(new URL(rel, import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const map = await load("../game/assets/city.tmj");
const N = map.rows, W = map.cols;
const gid = (c, r) => map.tileAt("ground", c, r)?.id;
const cRoad = laneRoad(map);
const CL = buildLanes(W, N, cRoad, busways(map));
const CS = buildSignals(CL, W, N, (c, r) => gid(c, r) === 3);

test("real city: every junction has 3-4 approaches, distinct offsets", () => {
  assert.ok(CS.junctions.length > 10);
  // two only where the cars of a one-way avenue set out: none come from it
  assert.equal(CS.junctions.filter((j) => j.approaches.length === 2).length, busways(map).length);
  for (const j of CS.junctions) assert.ok(j.approaches.length <= 4 && (j.approaches.length >= 3 || j.phases.length === 2), `${j.cells[0].c},${j.cells[0].r}`);
  assert.ok(new Set(CS.junctions.map((j) => j.offset)).size >= CS.junctions.length / 2);
});

test("real city: every entry into a junction is a stop node or just past one", () => {
  const inJ = new Set(CS.junctions.flatMap((j) => j.cells.map((x) => x.r * W + x.c)));
  CL.nodes.forEach((n, i) => {
    if (inJ.has(n.r * W + n.c)) return;
    if (!n.next.some((m) => CL.nodes[m].dir === n.dir && inJ.has(CL.nodes[m].r * W + CL.nodes[m].c))) return;
    const want = CS.junctions.findIndex((jn) => n.next.some((m) => jn.cells.some((x) => x.c === CL.nodes[m].c && x.r === CL.nodes[m].r)));
    let k = i, ok = false;
    for (let g = 0; g < 6 && !ok; g++) {
      if (CS.stopOf[k] >= 0) ok = CS.stopOf[k] >> 2 === want;
      if (ok) break;
      if (CS.stopOf[k] >= 0) break;
      else k = CL.nodes[k].prev.find((p) => CL.nodes[p].dir === n.dir) ?? k;
    }
    assert.ok(ok, `${n.c},${n.r},${n.dir}`);
  });
});

test("real city: no stop node is claimed by two junctions", () => {
  const seen = new Set();
  for (const j of CS.junctions) for (const a of j.approaches) for (const i of a.stopNodes) { assert.ok(!seen.has(i), `node ${i}`); seen.add(i); }
});

test("dead-end U-turn cells are not junctions", () => {
  const rows = Array.from({ length: 14 }, (_, r) => (r < 12 ? "..##.." : "......"));
  const g = (c, r) => rows[r]?.[c] === "#";
  const l = buildLanes(6, 14, g);
  assert.ok(l.nodes.length > 0);
  assert.equal(buildSignals(l, 6, 14, () => false).junctions.length, 0);
});

test("a road bend gets no signal", () => {
  const f = (c, r) => c >= 0 && r >= 0 && c < 20 && r < 20 && ((c >= 4 && c < 6) || (r >= 4 && r < 6)) && c >= 4 && r >= 4;
  const l = buildLanes(20, 20, f);
  const s = buildSignals(l, 20, 20, () => false);
  assert.equal(s.junctions.length, 0);
  assert.ok(s.stopOf.every((x) => x === -1));
});

test("T-junction: through go, the arrow into the stem, then the stem left and right; 29 s", () => {
  // stem street at columns 4-5 comes from the north and ends at the cross street on rows 4-5
  const W = 12, H = 12;
  const rd = (c, r) => c >= 0 && r >= 0 && c < W && r < H && ((c >= 4 && c < 6 && r < 6) || (r >= 4 && r < 6));
  const cwT = (c, r) => rd(c, r) && ((c >= 4 && c < 6 && r >= 2 && r < 4));
  const l = buildLanes(W, H, rd);
  const s = buildSignals(l, W, H, cwT);
  const j = s.junctions.find((x) => x.cells.some((y) => y.c === 4 && y.r === 4));
  assert.ok(j, "T gets a signal");
  assert.equal(j.approaches.length, 3);
  assert.equal(j.cycle, 33000);
  // the stem drives south (2); eastbound (1) turns left into it (north)
  assert.deepEqual(j.phases.map((p) => [p.at, p.green, p.go, p.left]), [[0, 8000, [1, 3], []], [11000, 4000, [], [1]], [18000, 8000, [2], [2]]]);
  for (const d of [1, 3]) assert.equal(lampRun(j, s.stateOf, stopAt(j, d)), lamp(0, 8, 33), `go ${d}`);
  assert.equal(lampRun(j, s.leftStateOf, stopAt(j, 1)), lamp(11, 4, 33), "eastbound arrow");
  assert.equal(lampRun(j, s.leftStateOf, stopAt(j, 3)), "2".repeat(33), "westbound has no left");
  assert.equal(lampRun(j, s.stateOf, stopAt(j, 2)), lamp(18, 8, 33), "stem right");
  assert.equal(lampRun(j, s.leftStateOf, stopAt(j, 2)), lamp(18, 8, 33), "stem left");
  for (let t = 0; t < 2 * j.cycle; t += 250) assert.ok(onePhase(s, j, t), `t=${t}: one phase at a time`);
});

const cityJ = new Uint8Array(W * N);
for (const j of CS.junctions) for (const x of j.cells) cityJ[x.r * W + x.c] = 1;
const cityCell = (i) => CL.nodes[i].r * W + CL.nodes[i].c;
// the stop node a junction entry `e` (first node on a junction cell) is reached from
function stopFor(e) {
  const d = CL.nodes[e].dir;
  let k = CL.nodes[e].prev.find((p) => CL.nodes[p].dir === d && !cityJ[cityCell(p)]);
  for (let g = 0; g < 8 && k !== undefined && CS.stopOf[k] < 0; g++) k = CL.nodes[k].prev.find((p) => CL.nodes[p].dir === d);
  return k;
}
const greenSome = (f, s) => { for (let t = 0; t < 40000; t += 500) if (f(s, t) === 0) return true; return false; };

test("real city: every approach has a movement; each one leaves the junction on its side, with a phase that lets it go", () => {
  let moves = 0, lefts = 0;
  CL.nodes.forEach((n, e) => {
    if (!cityJ[cityCell(e)] || !n.prev.some((p) => !cityJ[cityCell(p)] && CL.nodes[p].dir === n.dir)) return; // junction entries only
    const s = stopFor(e);
    assert.ok(s !== undefined && CS.stopOf[s] >= 0, `entry ${n.c},${n.r},${n.dir} has a stop node`);
    let here = 0;
    for (const k of [0, 1, 3]) {
      const x = CS.exitOf(e, k);
      if (x < 0) continue;
      here++;
      assert.ok(!cityJ[cityCell(x)] && CL.nodes[x].dir === (n.dir + k) % 4, `entry ${n.c},${n.r},${n.dir} move ${k}`);
      assert.ok(greenSome(k === 3 ? CS.leftStateOf : CS.stateOf, s), `entry ${n.c},${n.r},${n.dir} move ${k} never green`);
      if (k === 3) { lefts++; assert.ok(CS.junctions.find((j) => j.cells.some((x) => x.c === n.c && x.r === n.r)).approaches.length < 4, "no left at a 4-way"); }
    }
    assert.ok(here > 0, `no way on from ${n.c},${n.r},${n.dir}`);
    moves += here;
  });
  assert.ok(moves > 300 && lefts >= 40, `moves ${moves}, lefts ${lefts}`); // a T has 2 lefts: the arrow and the stem
});

// Graph of what a car may do: off junctions follow the lane links (a bend's turn then goes straight on: one turn per
// cell); at a junction entry jump to the exit of each movement. Nodes only ever reached by a bend's turn fold into it.
test("real city: the graph of allowed movements is strongly connected", () => {
  const out = CL.nodes.map(() => []);
  CL.nodes.forEach((n, i) => {
    if (cityJ[cityCell(i)]) return;
    for (const m of n.next) {
      if (cityJ[cityCell(m)]) { for (const k of [0, 1, 3]) { const x = CS.exitOf(m, k); if (x >= 0) out[i].push(x); } }
      else if (cityCell(m) === cityCell(i)) { for (const x of CL.nodes[m].next) if (CL.nodes[x].dir === CL.nodes[m].dir) out[i].push(x); }
      else out[i].push(m);
    }
  });
  const inn = CL.nodes.map(() => []);
  out.forEach((xs, i) => xs.forEach((x) => inn[x].push(i)));
  const V = CL.nodes.map((_, i) => i).filter((i) => !cityJ[cityCell(i)] && inn[i].length);
  const free = CL.nodes.filter((_, i) => !cityJ[cityCell(i)]).length;
  // the 62 bend cells (the city's 3 corners, Chicó's 4, its street's 4 bends, the hillside's 14, the 4 below Carrera 30 and La Candelaria's 2, outer and inner lane) each fold the node their turn leads onto
  assert.equal(V.length, free - 62, `graph nodes ${V.length} of ${free} off junctions`);
  const reach = (adj) => { const seen = new Uint8Array(CL.nodes.length), todo = [V[0]]; seen[V[0]] = 1; while (todo.length) for (const x of adj[todo.pop()]) if (!seen[x]) { seen[x] = 1; todo.push(x); } return V.filter((i) => !seen[i]); };
  const fwd = reach(out), back = reach(inn);
  const at = (xs) => xs.slice(0, 4).map((i) => `${CL.nodes[i].c},${CL.nodes[i].r},${CL.nodes[i].dir}`).join(" ");
  assert.equal(fwd.length, 0, `${fwd.length} unreachable, e.g. ${at(fwd)}`);
  assert.equal(back.length, 0, `${back.length} cannot get back, e.g. ${at(back)}`);
});

test("T-junction: the stem turns right or left at the light, never straight or back", () => {
  const W = 12, H = 14;
  const rd = (c, r) => c >= 0 && r >= 0 && c < W && r < H && ((c >= 4 && c < 6 && r < 12) || r < 2 || (r >= 10 && r < 12));
  const l = buildLanes(W, H, rd), s = buildSignals(l, W, H, () => false);
  const j = s.junctions.find((x) => x.cells.some((y) => y.c === 4 && y.r === 10));
  assert.equal(j.approaches.length, 3);
  const e = l.at(4, 10, 2);
  assert.equal(s.exitOf(e, 0), -1);
  assert.equal(s.exitOf(e, 1), l.at(3, 10, 3), "right: west");
  assert.equal(s.exitOf(e, 3), l.at(6, 11, 1), "left: east");
  // westbound's left would run into the stem's incoming lane: no such movement
  assert.equal(s.exitOf(l.at(5, 10, 3), 3), -1);
});

test("once a cycle every lamp of a junction is red for 4 s and what was left of the last phase, for those on foot", () => {
  for (const j of S.junctions) {
    const red = (t) => j.approaches.every((a) => S.stateOf(a.stopNodes[0], t - j.offset) === 2 && S.leftStateOf(a.stopNodes[0], t - j.offset) === 2);
    let most = 0, n = 0;
    for (let t = 0; t < 2 * j.cycle; t += 100) { n = red(t) ? n + 100 : 0; most = Math.max(most, n); }
    assert.ok(most >= 5000 && most <= 6100, `${most} ms`);
  }
});
