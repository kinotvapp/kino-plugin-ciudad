import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { loadTiled } from "../game/kit/tiled.mjs";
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
  const street = (c, r) => ground[r * N + c] === 1 || ground[r * N + c] === 4;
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

test("tall towers are a small share", () => {
  const b = bld.filter(Boolean);
  assert.ok(b.filter((g) => floorsOf(g) >= 6).length < b.length * 0.15);
});

test("ground tile ids through the real kit", async () => {
  const url = new URL("../game/assets/city.tmj", import.meta.url);
  const map = await loadTiled(url.href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
  const id = (c, r) => map.tileAt("ground", c, r)?.id;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) assert.ok(map.tileAt("ground", c, r), "no tile at " + c + "," + r);
  const p = Object.fromEntries(city.tmj.properties.map((x) => [x.name, x.value]));
  assert.equal(id(p.spawnCol, p.spawnRow), 0);
  const kinds = new Set(); for (let r = 1; r < N - 1; r++) for (let c = 1; c < N - 1; c++) kinds.add(id(c, r));
  for (const k of [0, 1, 3]) assert.ok(kinds.has(k), "missing id " + k);
});

test("sidewalks and crosswalks form one connected area", () => {
  const walk = (i) => (ground[i] === 2 || ground[i] === 4) && !bld[i]; // gid = tile id + 1
  const left = new Set([...ground.keys()].filter(walk));
  let parts = 0;
  for (const start of left) {
    parts++;
    left.delete(start);
    const todo = [start];
    while (todo.length) {
      const i = todo.pop();
      // the solid outer ring keeps the +-1 neighbours from wrapping across rows
      for (const j of [i - 1, i + 1, i - N, i + N]) if (left.delete(j)) todo.push(j);
    }
  }
  assert.equal(parts, 1);
});

test("streets and buildings did not move", () => {
  const sha = (x) => createHash("sha256").update(JSON.stringify(x)).digest("hex");
  const street = [...ground.keys()].filter((i) => ground[i] === 1 || ground[i] === 4);
  assert.equal(sha(street), "cf2439935c0af5a5348e403248a43ecc3b290f64a17b909fa3cc8df4ee155910");
  assert.equal(sha(bld), "ea98f3062691feaab07212d0c6755a524ab3d0f022e9ca6f8cd5b26f4b003929");
});
