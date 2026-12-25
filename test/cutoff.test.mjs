// Where to cut off somebody who drives away (cutoff.mjs), on a small grid of streets and on the real map's.
import test from "node:test";
import assert from "node:assert/strict";
import { ROLES, createCutoff } from "../game/cutoff.mjs";
import { hash } from "../game/citizens.mjs";
import { DIR, buildLanes, busways, laneCells, laneRoad } from "../game/lanes.mjs";
import { loadMap } from "../tools/settle_people.mjs";

const N = 40, T = 32, wide = (x) => x === 4 || x === 5 || x === 34 || x === 35, road = (c, r) => c >= 0 && r >= 0 && c < N && r < N && (wide(c) || wide(r));
const lanes = buildLanes(N, N, road), cutoff = createCutoff({ lanes, tile: T });
const driving = (c, r, d, speed = 200) => ({ x: (c + 0.5) * T, y: (r + 0.5) * T, vx: DIR[d][0] * speed, vy: DIR[d][1] * speed });
// The point's cell, and how far on and to his right it is from him, in cells.
function ask(cut, role, kino) {
  const out = { x: -1, y: -1 };
  if (!cut.at(role, kino, out)) { assert.deepEqual(out, { x: -1, y: -1 }, "out untouched"); return null; }
  const v = Math.hypot(kino.vx, kino.vy), hx = kino.vx / v, hy = kino.vy / v, dx = (out.x - kino.x) / T, dy = (out.y - kino.y) / T;
  return { c: (out.x - T / 2) / T, r: (out.y - T / 2) / T, on: dx * hx + dy * hy, right: dx * -hy + dy * hx };
}
// Up, right, down, left: a cell of that lane, ten or so cells short of a junction.
const HEADINGS = [[5, 15, 0], [24, 5, 1], [4, 25, 2], [15, 4, 3]];

test("ahead and far are in front of him, on his street", () => {
  assert.deepEqual(ROLES, ["behind", "ahead", "left", "right", "far"]);
  for (const [c, r, d] of HEADINGS) {
    const kino = driving(c, r, d), ahead = ask(cutoff, "ahead", kino), far = ask(cutoff, "far", kino);
    for (const p of [ahead, far]) { assert.equal(p.right, 0); assert.notEqual(lanes.at(p.c, p.r, d), -1); }
    assert.ok(ahead.on >= 10 && ahead.on <= 12, `ahead ${ahead.on}`);
    assert.ok(far.on >= ahead.on, `far ${far.on}`);
    assert.equal(ask(cutoff, "behind", kino), null);
  }
  assert.equal(ask(cutoff, "ahead", driving(10, 5, 1)).on, 10);
  assert.equal(ask(cutoff, "far", driving(10, 5, 1)).on, 18);
  // against the traffic: the lane beside him
  const wrong = ask(cutoff, "ahead", driving(10, 4, 1));
  assert.deepEqual([wrong.c, wrong.r], [20, 5]);
});

test("left and right are off his street, each on its own side, for the four headings", () => {
  for (const [c, r, d] of HEADINGS) {
    const kino = driving(c, r, d), left = ask(cutoff, "left", kino), right = ask(cutoff, "right", kino);
    assert.ok(left.right <= -2 && left.on > 0, `left of ${d}: ${JSON.stringify(left)}`);
    assert.ok(right.right >= 2 && right.on > 0, `right of ${d}: ${JSON.stringify(right)}`);
    assert.notEqual(lanes.at(left.c, left.r, (d + 3) % 4), -1, "the lane that leaves to the left");
    assert.notEqual(lanes.at(right.c, right.r, (d + 1) % 4), -1, "the lane that leaves to the right");
  }
  // a side street that is one-way the other way: the lane there is
  const avenue = (c, r) => c >= 0 && r >= 0 && c < N && r < N && (wide(c) || (r >= 10 && r <= 12 && c >= 4 && c <= 35));
  const one = buildLanes(N, N, avenue, [{ x: 0, y: 10, w: N, h: 3, dir: 3 }]), p = ask(createCutoff({ lanes: one, tile: T }), "right", driving(5, 20, 0));
  assert.ok(p.right >= 2 && p.r === 11, JSON.stringify(p));
  assert.notEqual(one.at(p.c, p.r, 3), -1);
});

test("a dead end, no street, standing, on the grass: none", () => {
  const stub = buildLanes(N, N, (c, r) => road(c, r) || (c >= 6 && c < 20 && (r === 20 || r === 21))), cut = createCutoff({ lanes: stub, tile: T });
  for (const role of ["ahead", "far"]) assert.equal(ask(cut, role, driving(17, 21, 1)), null, `dead end ${role}`);
  assert.equal(ask(cut, "ahead", driving(12, 21, 1)).c, 19, "the last cell, four or more on");
  for (const role of ["left", "right"]) assert.equal(ask(cutoff, role, driving(12, 5, 1)), null, `no junction within 14: ${role}`);
  for (const role of ROLES) {
    assert.equal(ask(cutoff, role, driving(24, 5, 1, 39)), null, `standing ${role}`);
    assert.equal(ask(cutoff, role, driving(20, 20, 1)), null, `grass ${role}`);
  }
});

test("on the real map, from 200 lane cells: whatever it gives is a lane cell in front of him, 0.05 ms each on average", async () => {
  const map = await loadMap(), real = buildLanes(map.cols, map.rows, laneRoad(map), busways(map)), cells = laneCells(real), cut = createCutoff({ lanes: real, tile: T });
  const kinos = Array.from({ length: 200 }, (_, k) => { const n = real.nodes[hash(3, k, 7) % real.nodes.length]; return driving(n.c, n.r, n.dir); });
  const given = Object.fromEntries(ROLES.map((role) => [role, 0]));
  for (const kino of kinos) for (const role of ROLES) {
    const p = ask(cut, role, kino);
    if (!p) continue;
    given[role]++;
    assert.equal(cells[p.r * map.cols + p.c], 1, `${role} off the lanes at ${p.c},${p.r}`);
    assert.ok(p.on > 0, `${role} behind him at ${p.c},${p.r}`);
  }
  for (const role of ["ahead", "far", "left", "right"]) assert.ok(given[role] > 80, `${role}: ${given[role]} of 200`);
  const out = { x: 0, y: 0 }, t0 = performance.now();
  for (let i = 0; i < 10; i++) for (const kino of kinos) for (const role of ROLES) cut.at(role, kino, out);
  const each = (performance.now() - t0) / (10 * kinos.length * ROLES.length);
  assert.ok(each < 0.05, `${each} ms`);
});
