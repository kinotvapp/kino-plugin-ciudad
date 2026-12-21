import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { VEHICLES, SHEET } from "../game/vehicles.mjs";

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
