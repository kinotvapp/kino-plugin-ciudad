import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { VEHICLES, LIGHTS, SHEET } from "../game/vehicles.mjs";

test("nine vehicles, unique ids, articulated bus not cut", () => {
  assert.equal(VEHICLES.length, 9);
  assert.equal(new Set(VEHICLES.map((v) => v.id)).size, 9);
  assert.ok(!VEHICLES.some((v) => v.id.includes("articulated")));
  assert.deepEqual(SHEET, { w: 1024, h: 512, cols: 16, rows: 8 });
});

test("uv rects stay in the vehicle area and never overlap", () => {
  for (const v of VEHICLES) {
    assert.ok(["car", "moto", "heavy"].includes(v.kind), v.id);
    assert.ok(v.u0 >= 320 / 1024 && v.u1 <= 1 && v.u0 < v.u1, v.id);
    assert.ok(v.v0 >= 0 && v.v1 <= 192 / 512 && v.v0 < v.v1, v.id);
    assert.ok(v.weight > 0, v.id);
  }
  for (const a of VEHICLES) for (const b of VEHICLES) {
    if (a === b) continue;
    assert.ok(a.u1 <= b.u0 || b.u1 <= a.u0 || a.v1 <= b.v0 || b.v1 <= a.v0, `${a.id} overlaps ${b.id}`);
  }
});

test("sizes in world units", () => {
  for (const v of VEHICLES) assert.ok(v.length > v.width && v.width <= 30, v.id);
  const taxi = VEHICLES.find((v) => v.id === "taxi");
  assert.ok(Math.abs(taxi.length - 48) <= 0.5);
});

test("sheet.png is 1024x512", () => {
  const b = readFileSync(new URL("../game/sprites/sheet.png", import.meta.url));
  assert.equal(b.readUInt32BE(16), 1024);
  assert.equal(b.readUInt32BE(20), 512);
});

test("light uv rects: three states each, inside the sheet, clear of vehicles and Kino", () => {
  const rects = [...LIGHTS.head, ...LIGHTS.bar, ...LIGHTS.pole, ...LIGHTS.arrowHead, ...LIGHTS.arrowBar];
  assert.equal(LIGHTS.arrowHead.length, 2);
  assert.equal(LIGHTS.arrowBar.length, 2);
  assert.equal(LIGHTS.pole.length, 1);
  assert.equal(LIGHTS.head.length, 3);
  assert.equal(LIGHTS.bar.length, 3);
  const kino = { u0: 0, v0: 0, u1: 320 / 1024, v1: 1 };
  for (const r of rects) assert.ok(r.u0 >= 0 && r.u1 <= 1 && r.v0 >= 0 && r.v1 <= 1 && r.u0 < r.u1 && r.v0 < r.v1);
  const apart = (a, b) => a.u1 <= b.u0 || b.u1 <= a.u0 || a.v1 <= b.v0 || b.v1 <= a.v0;
  for (const [i, a] of rects.entries()) {
    for (const b of [...VEHICLES, kino]) assert.ok(apart(a, b), "light overlaps a sprite");
    for (const b of rects.slice(i + 1)) assert.ok(apart(a, b), "lights overlap");
  }
});
