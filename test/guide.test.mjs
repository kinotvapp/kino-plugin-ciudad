import test from "node:test";
import assert from "node:assert/strict";
import { KIND } from "../game/citizens.mjs";
import { createPaths } from "../game/guide.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { createWays, lawnOf, waitsOf } from "../game/ways.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";

const { SOLID, ROAD, WALK, CROSS, WATER } = KIND, T = 32;
const map = await loadMap(), kinds = walkKindsOf(map), { cols, rows } = map;
const lanes = buildLanes(cols, rows, laneRoad(map), busways(map));
// where Kino can step: not a building, not water
const open = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !map.tileAt("buildings", c, r) && kinds[r * cols + c] !== WATER;
const paths = createPaths({ cols, rows, kinds, ways: createWays({ cols, rows, kinds, lawn: lawnOf(map), waits: waitsOf(map) }), lanes, open });

const mid = (c, r) => ({ x: (c + 0.5) * T, y: (r + 0.5) * T });
const m = (route) => route.length * 3 / 32;
const cellOf = (p) => [Math.floor(p.x / T), Math.floor(p.y / T)];
const kindAt = (c, r) => kinds[r * cols + c];
const run = (question) => { assert.equal(question.run(Infinity), true); return question.route; };
// every cell gone over, in order
function over({ points }) {
  let [c, r] = cellOf(points[0]);
  const out = [[c, r]];
  for (const p of points.slice(1)) {
    const [tc, tr] = cellOf(p);
    assert.ok(c === tc || r === tr, "a slant");
    while (c !== tc || r !== tr) { c += Math.sign(tc - c); r += Math.sign(tr - r); out.push([c, r]); }
  }
  return out;
}
const sound = (route) => route.points.forEach((p, k, all) => assert.equal(p.s, k ? all[k - 1].s + Math.abs(p.x - all[k - 1].x) + Math.abs(p.y - all[k - 1].y) : 0));
// From one point of a route to the next there is a chain of links of the lanes that never leaves the stretch between them.
function lawful({ points }) {
  const key = (p) => cellOf(p).join();
  let here = lanes.nodes.map((n, i) => i).filter((i) => `${lanes.nodes[i].c},${lanes.nodes[i].r}` === key(points[0]));
  points.slice(1).forEach((q, k) => {
    const [c0, r0] = cellOf(points[k]), [c1, r1] = cellOf(q), seen = new Set(here);
    const far = (n) => Math.abs(n.c - c0) + Math.abs(n.r - r0), within = (n) => (n.c - c0) * (n.c - c1) <= 0 && (n.r - r0) * (n.r - r1) <= 0;
    for (const i of seen) for (const j of lanes.nodes[i].next) if (within(lanes.nodes[j]) && far(lanes.nodes[j]) >= far(lanes.nodes[i])) seen.add(j);
    here = [...seen].filter((i) => lanes.nodes[i].c === c1 && lanes.nodes[i].r === r1);
    assert.ok(here.length, `no lane from ${c0},${r0} to ${c1},${r1}`);
  });
}

test("on foot from don Carlos to doña Esperanza", () => {
  const route = run(paths.ask(mid(230, 66), mid(377, 129), false));
  sound(route);
  assert.ok(m(route) >= 690 && m(route) <= 760, `${m(route)} m`);
  for (const [c, r] of over(route)) assert.ok(kindAt(c, r) === WALK || kindAt(c, r) === CROSS, `${c},${r}`);
});

test("at the wheel from the plaza to San Cristóbal", () => {
  const route = run(paths.ask({ ...mid(267, 118), angle: Math.PI }, mid(377, 129), true));
  sound(route);
  assert.ok(m(route) >= 780 && m(route) <= 820, `${m(route)} m`); // 798 m, the shortest by the lanes from where the car stands
  lawful(route);
});

test("at the wheel it sets off the way the car points", () => {
  const { points } = run(paths.ask({ ...mid(267, 118), angle: Math.PI }, mid(377, 129), true));
  assert.ok(points[1].y > points[0].y);
});

test("from a yard", () => {
  const plan = ["#######", "#...###", "#...###", "##.####", "wwwwwww"], w = 7, h = 5;
  const ground = Uint8Array.from(plan.join(""), (ch) => ({ "#": SOLID, ".": ROAD, w: WALK })[ch]);
  const free = (c, r) => c >= 0 && r >= 0 && c < w && r < h && plan[r][c] !== "#";
  const yard = createPaths({ cols: w, rows: h, kinds: ground, ways: createWays({ cols: w, rows: h, kinds: ground }), lanes: { nodes: [] }, open: free });
  const route = run(yard.ask(mid(1, 1), mid(6, 4), false)), cells = over(route);
  const pavement = cells.findIndex(([c, r]) => ground[r * w + c] === WALK);
  for (const [c, r] of cells.slice(0, pavement)) assert.ok(free(c, r), `${c},${r}`);
  assert.ok(cells.some(([c, r]) => c === 2 && r === 3), "by the gap");
  assert.deepEqual(cells.at(-1), [6, 4]);
});

test("a car in a car park or against the traffic starts at the nearest lane", () => {
  let asked = 0;
  for (let i = 0; asked < 60; i += 1117) {
    const c = i % cols, r = Math.floor(i / cols) % rows;
    if (!open(c, r) || !lanes.nodes.some((n) => Math.abs(n.c - c) + Math.abs(n.r - r) <= 8)) continue;
    const route = run(paths.ask({ ...mid(c, r), angle: asked++ * Math.PI / 2 }, mid(377, 129), true));
    assert.ok(route, `from ${c},${r}`);
    const [pc, pr] = cellOf(route.points[0]);
    assert.ok(Math.abs(pc - c) + Math.abs(pr - r) <= 8, `from ${c},${r}: ${pc},${pr}`);
  }
});

test("to the middle of the lake and to a roof", () => {
  const all = [...kinds.keys()], lake = all.filter((i) => kinds[i] === WATER), roof = all.find((i) => map.tileAt("buildings", i % cols, Math.floor(i / cols)));
  for (const i of [lake[lake.length >> 1], roof]) {
    const route = run(paths.ask(mid(230, 66), mid(i % cols, Math.floor(i / cols)), false));
    assert.ok(route);
    assert.equal(kindAt(...cellOf(route.points.at(-1))), WALK);
  }
  const there = paths.snap(...Object.values(mid(roof % cols, Math.floor(roof / cols))));
  assert.equal(kindAt(...cellOf(there)), WALK);
});

test("it stops at the edge of a park", () => {
  const whole = over(run(paths.ask(mid(230, 66), mid(377, 129), false))), [c, r] = whole.at(-1);
  const box = { x0: (c - 6) * T, y0: (r - 6) * T, x1: (c + 7) * T, y1: (r + 7) * T };
  const cells = over(run(paths.ask(mid(230, 66), { ...mid(c, r), box }, false)));
  const inside = ([a, b]) => { const p = mid(a, b); return p.x >= box.x0 && p.x < box.x1 && p.y >= box.y0 && p.y < box.y1; };
  assert.ok(inside(cells.at(-1)) && !inside(cells.at(-2)));
});

test("little by little it is the same", () => {
  let runs = 0;
  for (const driving of [false, true]) {
    const from = { ...mid(267, 118), angle: Math.PI }, whole = run(paths.ask(from, mid(377, 129), driving)), slow = paths.ask(from, mid(377, 129), driving);
    while (!slow.run(200)) { assert.equal(slow.route, null); runs++; }
    assert.deepEqual(slow.route, whole);
    assert.equal(slow.run(1), true);
  }
  assert.ok(runs > 0, "it never paused");
});

test("nowhere to go from", () => {
  const shut = createPaths({ cols, rows, kinds, ways: createWays({ cols, rows, kinds }), lanes, open: () => false });
  const off = [...kinds.keys()].find((i) => kinds[i] === ROAD), question = shut.ask(mid(off % cols, Math.floor(off / cols)), mid(377, 129), false);
  assert.equal(question.run(Infinity), true);
  assert.equal(question.route, null);
});
