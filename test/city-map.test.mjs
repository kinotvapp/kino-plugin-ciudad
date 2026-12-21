import test from "node:test";
import assert from "node:assert/strict";
import { makeCity } from "../tools/make_city.mjs";

const N = 64;
const city = makeCity(7);
const layer = (n) => city.tmj.layers.find((l) => l.name === n).data;
const ground = layer("ground"), bld = layer("buildings");
const tile = (id) => city.tsj.tiles.find((t) => t.id === id);
const prop = (id, name) => tile(id)?.properties.find((p) => p.name === name)?.value;
const floorsOf = (gid) => prop(gid - 1, "floors");

test("deterministic", () => assert.deepEqual(makeCity(7), makeCity(7)));

test("layers", () => {
  assert.deepEqual(city.tmj.layers.map((l) => l.name), ["ground", "buildings"]);
  assert.equal(ground.length, N * N);
  assert.equal(bld.length, N * N);
});

test("outer ring is buildings", () => {
  for (let i = 0; i < N; i++) for (const [c, r] of [[i, 0], [i, N - 1], [0, i], [N - 1, i]]) assert.ok(bld[r * N + c] > 0);
});

test("building gids map to floors 1-8, some tall", () => {
  let tall = 0;
  for (const g of bld) if (g) { const f = floorsOf(g); assert.ok(f >= 1 && f <= 8); if (f >= 6) tall++; }
  assert.ok(tall >= 3);
});

test("streets are at least 2 wide", () => {
  const street = (c, r) => ground[r * N + c] === 0 || ground[r * N + c] === 3;
  for (let a = 1; a < N - 1; a++) {
    for (const horiz of [true, false]) {
      let run = 0;
      for (let b = 1; b <= N - 1; b++) {
        const s = b < N - 1 && (horiz ? street(b, a) : street(a, b));
        if (s) run++; else { if (run) { /* a run along a line; width checked via the perpendicular neighbour */ } run = 0; }
      }
    }
  }
  // width: every street cell has a street neighbour on the same axis pair (2x2 minimum)
  for (let r = 1; r < N - 1; r++) for (let c = 1; c < N - 1; c++) if (street(c, r)) {
    const h = street(c - 1, r) || street(c + 1, r), v = street(c, r - 1) || street(c, r + 1);
    assert.ok(h && v, `thin street at ${c},${r}`);
  }
});

test("spawn is clear", () => {
  const p = Object.fromEntries(city.tmj.properties.map((x) => [x.name, x.value]));
  for (const [dc, dr] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) assert.equal(bld[(p.spawnRow + dr) * N + p.spawnCol + dc], 0);
});

test("building tiles are solid", () => {
  for (let id = 8; id <= 15; id++) assert.equal(prop(id, "solid"), true);
});
