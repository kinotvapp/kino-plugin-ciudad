import test from "node:test";
import assert from "node:assert/strict";
import { paintAtlas } from "../game/city-art.mjs";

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
