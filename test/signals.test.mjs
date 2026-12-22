import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, laneRoad } from "../game/lanes.mjs";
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

test("two phases: one axis at a time is not red, both approaches of an axis share it; green 8s, yellow 2s, red", () => {
  for (const j of S.junctions) for (let t = 0; t < 2 * j.cycle; t += 250) {
    const st = (axis) => j.approaches.filter((a) => (a.dir & 1) === axis).map((a) => S.stateOf(a.stopNodes[0], t));
    const ns = st(0), ew = st(1);
    assert.ok(ns.every((x) => x === ns[0]) && ew.every((x) => x === ew[0]), `t=${t}: one state per axis`);
    assert.ok(ns[0] === 2 || ew[0] === 2, `t=${t}: at most one phase not red`);
  }
  const j = S.junctions[0];
  assert.equal(j.cycle, 22000);
  const east = j.approaches.find((a) => a.dir === 1).stopNodes[0], north = j.approaches.find((a) => a.dir === 0).stopNodes[0];
  const seq = (n, from) => { const out = []; for (let t = 0; t < j.cycle; t += 1000) out.push(S.stateOf(n, t - j.offset + from)); return out; };
  const green8 = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2];
  assert.deepEqual(seq(north, 0).slice(0, 11), green8); // north-south from 0
  assert.deepEqual(seq(east, 11000).slice(0, 11), green8); // east-west from 11000
  assert.ok(seq(north, 0).slice(10).every((s) => s === 2) && seq(east, 11000).slice(10).every((s) => s === 2));
});

test("non-stop nodes report -1; a 10 s jump equals stepping", () => {
  assert.equal(S.stateOf(L.at(14, 13, 2), 0), -1);
  const n = S.junctions[0].approaches[0].stopNodes[0];
  const j = S.junctions[0];
  for (let t0 = 0; t0 < 2 * j.cycle; t0 += 700) {
    let t = t0;
    for (let k = 0; k < 20; k++) t += 500;
    assert.equal(S.stateOf(n, t), S.stateOf(n, t0 + 10000));
    assert.equal(S.stateOf(n, t0), S.stateOf(n, t0 + 7 * j.cycle));
  }
});

test("seeded: same seed same offsets, integer in [0, cycle)", () => {
  const a = buildSignals(L, SIZE, SIZE, cw, { seed: 5 }), b = buildSignals(L, SIZE, SIZE, cw, { seed: 5 });
  assert.deepEqual(a.junctions.map((j) => j.offset), b.junctions.map((j) => j.offset));
  for (const j of a.junctions) assert.ok(Number.isInteger(j.offset) && j.offset >= 0 && j.offset < j.cycle);
});

const load = (rel) => loadTiled(new URL(rel, import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const map = await load("../game/assets/city.tmj");
const N = 112;
const gid = (c, r) => map.tileAt("ground", c, r)?.id;
const cRoad = laneRoad(map);
const CL = buildLanes(N, N, cRoad);
const CS = buildSignals(CL, N, N, (c, r) => gid(c, r) === 3);

test("real city: every junction has 3-4 approaches, distinct offsets", () => {
  assert.ok(CS.junctions.length > 10);
  for (const j of CS.junctions) assert.ok(j.approaches.length >= 3 && j.approaches.length <= 4, `${j.cells[0].c},${j.cells[0].r}`);
  assert.ok(new Set(CS.junctions.map((j) => j.offset)).size >= CS.junctions.length / 2);
});

test("real city: every entry into a junction is a stop node or just past one", () => {
  const inJ = new Set(CS.junctions.flatMap((j) => j.cells.map((x) => x.r * N + x.c)));
  CL.nodes.forEach((n, i) => {
    if (inJ.has(n.r * N + n.c)) return;
    if (!n.next.some((m) => CL.nodes[m].dir === n.dir && inJ.has(CL.nodes[m].r * N + CL.nodes[m].c))) return;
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

test("T-junction: 3 approaches, at most one phase not red", () => {
  // stem street at columns 4-5 comes from the north and ends at the cross street on rows 4-5
  const W = 12, H = 12;
  const rd = (c, r) => c >= 0 && r >= 0 && c < W && r < H && ((c >= 4 && c < 6 && r < 6) || (r >= 4 && r < 6));
  const cwT = (c, r) => rd(c, r) && ((c >= 4 && c < 6 && r >= 2 && r < 4));
  const l = buildLanes(W, H, rd);
  const s = buildSignals(l, W, H, cwT);
  const j = s.junctions.find((x) => x.cells.some((y) => y.c === 4 && y.r === 4));
  assert.ok(j, "T gets a signal");
  assert.equal(j.approaches.length, 3);
  for (let t = 0; t < 2 * j.cycle; t += 250) {
    const st = [0, 1].map((ax) => j.approaches.filter((a) => (a.dir & 1) === ax).map((a) => s.stateOf(a.stopNodes[0], t)));
    assert.ok(st.every((g) => g.every((x) => x === g[0])), `t=${t}`);
    assert.ok(st[0][0] === 2 || st[1][0] === 2, `t=${t}: at most one phase not red`);
  }
});

test("real city: at a light every route choice (straight or right) has a way on; none is forced into a left or U link", () => {
  const inJ = new Set(CS.junctions.flatMap((j) => j.cells.map((x) => x.r * N + x.c)));
  const cell = (i) => CL.nodes[i].r * N + CL.nodes[i].c;
  let walked = 0;
  for (const j of CS.junctions) for (const a of j.approaches) for (const start of a.stopNodes) {
    const seen = new Set(), todo = [[start, false]];
    while (todo.length) {
      const [i, inside] = todo.pop();
      if (seen.has(i)) continue;
      const n = CL.nodes[i], here = inJ.has(cell(i));
      if (inside && !here) continue; // left the junction
      seen.add(i); walked++;
      if (!here) { for (const m of n.next) if (CL.nodes[m].dir === n.dir) todo.push([m, false]); continue; }
      const ok = n.next.filter((m) => CL.nodes[m].dir === n.dir || CL.nodes[m].dir === (n.dir + 1) % 4);
      assert.ok(ok.length > 0, `forced left/U at ${n.c},${n.r},${n.dir}`);
      for (const m of ok) todo.push([m, true]);
    }
  }
  assert.ok(walked > 500, `walked ${walked}`);
});

test("T-junction: the stem has no left or U link at the light, only right", () => {
  const W = 12, H = 14;
  const rd = (c, r) => c >= 0 && r >= 0 && c < W && r < H && ((c >= 4 && c < 6 && r < 12) || r < 2 || (r >= 10 && r < 12));
  const l = buildLanes(W, H, rd), s = buildSignals(l, W, H, () => false);
  const j = s.junctions.find((x) => x.cells.some((y) => y.c === 4 && y.r === 10));
  assert.equal(j.approaches.length, 3);
  const inT = new Set(j.cells.map((x) => x.r * W + x.c));
  const stem = l.nodes.filter((n) => n.dir === 2 && inT.has(n.r * W + n.c));
  assert.ok(stem.length > 0);
  for (const n of stem) for (const m of n.next) assert.notEqual(l.nodes[m].dir, 1, `southbound stem node ${n.c},${n.r} turns left`);
});
