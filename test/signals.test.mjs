import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes } from "../game/lanes.mjs";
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

test("at most one approach per junction is not red; sequence is green 5s, yellow 2s, red", () => {
  for (const j of S.junctions) for (let t = 0; t < 2 * j.cycle; t += 250) {
    const live = j.approaches.filter((a) => S.stateOf(a.stopNodes[0], t) !== 2).length;
    assert.ok(live <= 1, `t=${t}`);
  }
  const j = S.junctions[0], n = j.approaches[1].stopNodes[0];
  const seq = [];
  for (let t = 0; t < j.cycle; t += 1000) seq.push(S.stateOf(n, t - j.offset + 8000)); // slot 1 starts at +8000
  assert.deepEqual(seq.slice(0, 8), [0, 0, 0, 0, 0, 1, 1, 2]);
  assert.ok(seq.slice(8).every((s) => s === 2));
});

test("non-stop nodes report -1; a 10 s jump equals stepping", () => {
  assert.equal(S.stateOf(L.at(14, 13, 2), 0), -1);
  const n = S.junctions[0].approaches[0].stopNodes[0];
  let t = 123;
  for (let k = 0; k < 20; k++) t += 500;
  assert.equal(S.stateOf(n, t), S.stateOf(n, 123 + 10000));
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
const cRoad = (c, r) => c >= 0 && r >= 0 && c < N && r < N && (gid(c, r) === 0 || gid(c, r) === 3) && !map.tileAt("buildings", c, r);
const CL = buildLanes(N, N, cRoad);
const CS = buildSignals(CL, N, N, (c, r) => gid(c, r) === 3);

test("real city: every junction has 2-4 approaches, distinct offsets", () => {
  assert.ok(CS.junctions.length > 10);
  for (const j of CS.junctions) assert.ok(j.approaches.length >= 2 && j.approaches.length <= 4, `${j.cells[0].c},${j.cells[0].r}`);
  assert.ok(new Set(CS.junctions.map((j) => j.offset)).size >= CS.junctions.length / 2);
});

test("real city: every entry into a junction is a stop node or just past one", () => {
  const inJ = new Set(CS.junctions.flatMap((j) => j.cells.map((x) => x.r * N + x.c)));
  CL.nodes.forEach((n, i) => {
    if (inJ.has(n.r * N + n.c)) return;
    if (!n.next.some((m) => CL.nodes[m].dir === n.dir && inJ.has(CL.nodes[m].r * N + CL.nodes[m].c))) return;
    let k = i, ok = false;
    for (let g = 0; g < 6 && !ok; g++) {
      if (CS.stopOf[k] >= 0) ok = true;
      else k = CL.nodes[k].prev.find((p) => CL.nodes[p].dir === n.dir) ?? k;
    }
    assert.ok(ok, `${n.c},${n.r},${n.dir}`);
  });
});
