import test from "node:test";
import assert from "node:assert/strict";
import { createCanopy, veilOf } from "../game/canopy.mjs";
import { LEANING, houseScene, postBases } from "../game/houses.mjs";
import { PROPS } from "../game/props.mjs";
import { stationScene } from "../game/stations.mjs";

const SIZE = 32, FEET = SIZE * 0.44; // main.js: his picture, and his feet under its middle
const uv = { u0: 0, v0: 0, u1: 0.5, v1: 0.25 };
// A tree 64 wide and 72 tall whose foot is at (x, y).
const tree = (x, y) => ({ x0: x - 32, y0: y - 72, x1: x + 32, y1: y, uv, sheer: true, quad: [[x - 32, y - 72, 37.5], [x + 32, y - 72, 37.5], [x + 32, y, 1.5], [x - 32, y, 1.5]] });
const run = (canopy, x, y, phase) => { const out = []; canopy.draw({ ghost: (...a) => out.push(a) }, x, y, SIZE, phase); return out; };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);

test("a crown's veil: none in front of the foot, full well behind it, and no jumps on the way or from the side", () => {
  const q = tree(500, 500), at = (x, feet) => veilOf(q, x, feet - FEET, SIZE);
  for (const feet of [500, 503, 540]) assert.equal(at(500, feet), 0, `feet at ${feet}`);
  near(at(500, 470), 0.6);
  assert.ok(at(500, 497) > 0 && at(500, 497) < at(500, 492) && at(500, 492) < 0.6);
  for (const x of [400, 600]) assert.equal(at(x, 470), 0, "beside it");
  for (let k = 0; k < 800; k++) {
    assert.ok(Math.abs(at(500, 520 - k / 8) - at(500, 520 - (k + 1) / 8)) < 0.02, `north, ${k}`);
    assert.ok(Math.abs(at(420 + k / 8, 470) - at(420 + (k + 1) / 8, 470)) < 0.02, `sideways, ${k}`);
    assert.ok(Math.abs(at(500, 390 + k / 8) - at(500, 390 + (k + 1) / 8)) < 0.02, `from the top, ${k}`);
  }
});

// Every place his 8x8 box can stand around each kind that is not a trunk or a post.
test("he is never drawn on top of a stall, a bench or a bush he is behind, nor cut by one he stands in front of", () => {
  const atlas = { covers: {} };
  let kinds = 0;
  for (const type of Object.keys(PROPS)) {
    const [q] = houseScene([{ type, x: 500, y: 500, w: 0, h: 0, properties: {} }], atlas, PROPS, { tile: 32, floorH: 32 }).veils ?? [];
    if (type === "bridge" || !q || q.sheer) continue;
    kinds++;
    const base = type === "sign" && postBases([{ type, x: 500, y: 500 }])[0], s = PROPS[type].solid;
    const box = base ? { x0: base.x, y0: base.y, x1: base.x + base.w, y1: base.y + base.h } : s && { x0: 500 + s.dx, y0: 500 + s.dy, x1: 500 + s.dx + s.w, y1: 500 + s.dy + s.h };
    for (let x = Math.floor(q.x0) - 20; x <= q.x1 + 20; x++) for (let y = Math.floor(q.y0) - 40; y <= q.y1 + 40; y++) {
      const across = box && x + 4 > box.x0 && x - 4 < box.x1;
      if (across && y + 4 > box.y0 && y - 4 < box.y1) continue; // inside it: not a place
      const veil = veilOf(q, x, y, SIZE), feet = y + FEET, at = `${type} ${x - 500},${y - 500}`;
      const overlaps = x + 16 > q.x0 && x - 16 < q.x1 && y + 16 > q.y0 && y - 16 < q.y1;
      if (!overlaps) assert.equal(veil, 0, at);
      else if (across) assert.equal(veil, y + 4 <= box.y0 ? 1 : 0, at); // behind it, or before it
      else assert.equal(veil, feet < q.y1 ? 1 : 0, at);
    }
  }
  assert.ok(kinds >= 30, `${kinds}`);
  for (const type of ["stall", "cart", "parasol", "shelter", "statue", "bench", "bush"]) assert.ok(LEANING.has(type) || type === "bench" || type === "bush", type);
});

test("only what he is behind, far to near, ten at most, and only the part over him, cut from its drawing", () => {
  assert.deepEqual(run(createCanopy([tree(500, 500), tree(2000, 2000)]), 500, 520), []);
  const [one, ...more] = run(createCanopy([tree(500, 500), tree(2000, 2000)]), 500, 460);
  assert.equal(more.length, 0);
  const [x0, y0, x1, y1, z0, z1, u0, v0, u1, v1, alpha] = one;
  assert.deepEqual([x0, y0, x1, y1], [480, 440, 520, 480]); // his 32 and 4 around
  near(u0, 0.5 * 12 / 64); near(u1, 0.5 * 52 / 64); near(v0, 0.25 * 12 / 72); near(v1, 0.25 * 52 / 72);
  near(z0, 37.5 - 36 * 12 / 72 + 0.25); near(z1, 37.5 - 36 * 52 / 72 + 0.25); // on the tree's own slope, a hair over it
  near(alpha, 0.6);
  const many = run(createCanopy(Array.from({ length: 14 }, (_, i) => tree(500, 513 - i))), 500, 460);
  assert.equal(many.length, 10);
  for (let i = 1; i < 10; i++) assert.ok(many[i][5] >= many[i - 1][5], "the nearer later: its foot reaches further, so it is higher here");
});

test("a flat one is drawn again at its height, whole; a fountain only in its drawing of the moment", () => {
  const flat = (phase) => ({ x0: 480, y0: 470, x1: 520, y1: 500, z: 16, uv, sheer: false, phase });
  const [one] = run(createCanopy([flat()]), 500, 470);
  assert.deepEqual([one[4], one[5], one[10]], [16.25, 16.25, 1]);
  const canopy = createCanopy([flat(0), flat(1), flat(2)]);
  for (const phase of [0, 1, 2]) assert.equal(run(canopy, 500, 470, phase).length, 1);
});

test("found across the cells of its index, whichever side of a border", () => {
  for (const [tx, ty] of [[127, 127], [129, 129], [256, 130], [383, 257]]) {
    const canopy = createCanopy([tree(tx, ty)]);
    for (const [dx, dy] of [[-40, -30], [40, -30], [0, -75], [0, -20]]) assert.equal(run(canopy, tx + dx, ty + dy).length, 1, `${tx},${ty} from ${dx},${dy}`);
  }
});

test("under: wherever a station's roof or wall, or a kiosk's roof, could reach his picture, and nowhere before", () => {
  const ink = new Proxy({}, { get: () => ({}) }), atlas = { colonial: { ink }, covers: {}, signLine: () => ({ w: 10, uv: {} }) };
  const of = (type, w, h, properties) => stationScene([{ type, name: "X", x: 320, y: 320, w, h, properties }], atlas, { tile: 32 });
  for (const s of [of("station", 192, 32, { sign: "CL 16", road: "s" }), of("station", 320, 32, { gate: "w" }), of("portal", 320, 96, {}), of("kiosk", 64, 64, {})]) {
    const x = s.boxes.map((b) => [b.x0, b.x1]).flat(), y = s.boxes.map((b) => [b.y0, b.y1]).flat(), [x0, x1, y0, y1] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
    for (const b of s.boxes) assert.ok(s.under((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, SIZE));
    for (const [px, py] of [[x0 - 21, y0], [x1 + 21, y0], [x0, y0 - 21], [x0, y1 + 21]]) assert.ok(!s.under(px, py, SIZE), `${px},${py}`);
  }
});

test("what stands tells the renderer where its foot is, so that it leans as the city's; what lies flat does not", () => {
  const [post] = run(createCanopy([{ x0: 480, y0: 440, x1: 520, y1: 500, sheer: true, uv: { u0: 0, v0: 0, u1: 1, v1: 1 }, quad: [[480, 440, 40], [520, 440, 40], [520, 500, 1.5], [480, 500, 1.5]] }]), 500, 460);
  assert.equal(post.at(-1), 500);
  const [low] = run(createCanopy([{ x0: 480, y0: 450, x1: 520, y1: 500, z: 16, uv: { u0: 0, v0: 0, u1: 1, v1: 1 } }]), 500, 470);
  assert.equal(low.at(-1), undefined);
});
