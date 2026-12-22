import test from "node:test";
import assert from "node:assert/strict";
import { paintAtlas, isVerticalStreet } from "../game/city-art.mjs";
import { makeCity } from "../tools/make_city.mjs";

function fakeCtx() {
  const calls = [];
  const ctx = { calls, canvas: {}, fillStyle: "", strokeStyle: "", lineWidth: 1 };
  for (const n of ["fillRect", "strokeRect", "beginPath", "rect", "fill", "drawImage"]) ctx[n] = (...a) => calls.push([n, ...a]);
  return ctx;
}

test("paintAtlas returns 4 ground, 4 roof, 4 wall rects inside 0..1, non-overlapping, inner cell only", () => {
  const ctx = fakeCtx();
  const a = paintAtlas(ctx, 1024);
  const all = [...a.ground, ...a.roof, ...a.wall];
  assert.equal(a.ground.length, 4); assert.equal(a.roof.length, 4); assert.equal(a.wall.length, 4);
  for (const r of all) {
    assert.ok(r.u0 >= 0 && r.v0 >= 0 && r.u1 <= 1 && r.v1 <= 1);
    assert.ok(Math.abs((r.u1 - r.u0) - 120 / 1024) < 1e-9);
    assert.ok(Math.abs((r.v1 - r.v0) - 120 / 1024) < 1e-9);
  }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const p = all[i], q = all[j];
    assert.ok(p.u1 <= q.u0 || q.u1 <= p.u0 || p.v1 <= q.v0 || q.v1 <= p.v0, `rects ${i},${j} overlap`);
  }
  assert.ok(ctx.calls.some((c) => c[0] === "fillRect"));
  assert.ok(ctx.calls.some((c) => c[0] === "drawImage"), "gutter strips are drawn");
});

test("crossV is one extra inner cell that overlaps no other rect", () => {
  const a = paintAtlas(fakeCtx(), 1024), q = a.crossV;
  assert.ok(q.u0 >= 0 && q.v0 >= 0 && q.u1 <= 1 && q.v1 <= 1);
  assert.ok(Math.abs((q.u1 - q.u0) - 120 / 1024) < 1e-9);
  assert.ok(Math.abs((q.v1 - q.v0) - 120 / 1024) < 1e-9);
  for (const p of [...a.ground, ...a.roof, ...a.wall]) assert.ok(p.u1 <= q.u0 || q.u1 <= p.u0 || p.v1 <= q.v0 || q.v1 <= p.v0);
});

test("isVerticalStreet tells which way a crosswalk's street runs", () => {
  // 1 sidewalk, 3 crosswalk, 0 asphalt: a two-lane street between two sidewalks.
  const vertical = [[1, 3, 3, 1], [1, 0, 0, 1]];
  const horizontal = [[1, 1], [3, 0], [3, 0], [1, 1]];
  const at = (g) => (c, r) => g[r]?.[c];
  for (const c of [1, 2]) assert.equal(isVerticalStreet(at(vertical), c, 0), true);
  for (const r of [1, 2]) assert.equal(isVerticalStreet(at(horizontal), 0, r), false);
});

test("every generated crosswalk has a sidewalk on exactly one axis", () => {
  const { width: w, height: h, layers } = makeCity(7).tmj;
  const data = layers.find((l) => l.name === "ground").data; // gid = tile id + 1
  const id = (c, r) => (c >= 0 && r >= 0 && c < w && r < h ? data[r * w + c] - 1 : undefined);
  let seen = 0;
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (id(c, r) === 3) {
    seen++;
    const across = id(c - 1, r) === 1 || id(c + 1, r) === 1, along = id(c, r - 1) === 1 || id(c, r + 1) === 1;
    assert.notEqual(across, along, `crosswalk at ${c},${r}`);
    assert.equal(isVerticalStreet(id, c, r), across);
  }
  assert.ok(seen > 0);
});
