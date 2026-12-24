import test from "node:test";
import assert from "node:assert/strict";
import { ambientAt, lampsOn, createLights, MAX_LIGHTS } from "../game/lights.mjs";
import { leanZ } from "../game/houses.mjs";
import { LEAN_MOST, leanOf } from "../game/kit/td-math.mjs";
import { PROPS } from "../game/props.mjs";

const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const recorder = () => { const gl = { lights: [], sky: null, ambient: (...c) => (gl.sky = c), light: (x, y, z, w, h, r, g, b, angle = 0, cone = 0) => gl.lights.push({ x, y, z, w, h, r, g, b, angle, cone }) }; return gl; };
const signals = { stateOf: (n) => n % 3, leftStateOf: () => 2 };
// One frame at (0, 0) seeing 900 x 440, Kino far off unless given.
function frame(night, hour, { cars = [], junctions = [], x = 0, y = 0, kinoX = -9e5, clock = 0 } = {}) {
  const gl = recorder();
  night.draw(gl, hour, x, y, 900, 440, cars, kinoX, 0, 32, junctions, signals, clock);
  return gl;
}
const lampAt = (id, x, y) => ({ id, type: "lamp", x, y, w: 0, h: 0, properties: {} });
const carAt = (x, y, more = {}) => ({ x, y, hx: 1, hy: 0, angle: Math.PI / 2, placed: true, vehicle: { id: "taxi", kind: "car", length: 48, width: 26 }, ...more });

test("the hour's colour has no jumps over 24 h, midnight included, and never falls below the night", () => {
  let last = ambientAt(24 - 1 / 600);
  for (let h = 0; h < 24; h += 1 / 600) {
    const c = ambientAt(h);
    c.forEach((v, i) => { assert.ok(Math.abs(v - last[i]) < 0.01, `jump at ${h}`); assert.ok(v > 0 && v <= 1); });
    assert.ok(luma(c) >= 0.36 && c[2] >= 0.36, `too dark at ${h}`);
    last = c;
  }
});
test("white by day, bluish at 36-42 % by night, warm in the afternoon", () => {
  for (const h of [7, 9.5, 12, 16]) assert.deepEqual(ambientAt(h), [1, 1, 1]);
  for (const h of [19, 21, 0, 3, 5, 27]) { const c = ambientAt(h); assert.ok(luma(c) <= 0.42 && c[2] > c[0]); }
  const [r, g, b] = ambientAt(17.5);
  assert.ok(r > g && g > b);
  const out = [0, 0, 0];
  assert.equal(ambientAt(21, out), out);
});

test("lamps go on one by one from 17:45 to 18:30 and off from 5:45 to 6:15", () => {
  const lit = (h) => Array.from({ length: 200 }, (_, id) => lampsOn(h, id)).filter(Boolean).length;
  for (const h of [6.25, 7, 12, 17.74]) assert.equal(lit(h), 0, h);
  for (const h of [18.5, 21, 0, 5.74]) assert.equal(lit(h), 200, h);
  for (const h of [18.1, 6]) assert.ok(lit(h) > 50 && lit(h) < 150, h);
  for (let id = 0; id < 50; id++) {
    let flips = 0;
    for (let h = 1 / 60; h < 24; h += 1 / 60) flips += lampsOn(h, id) !== lampsOn(h - 1 / 60, id);
    assert.equal(flips, 2);
  }
});

test("by day nothing is queued", () => {
  const night = createLights([lampAt(1, 0, 0)], PROPS);
  const gl = frame(night, 12, { cars: [carAt(0, 0)], junctions: [{ bars: [{ x: 0, y: 0, angle: 0, node: 0 }] }], kinoX: 0 });
  assert.deepEqual([gl.sky, gl.lights], [[1, 1, 1], []]);
});

test("only the lights that reach the screen are queued, all over the grid", () => {
  const night = createLights([lampAt(1, 0, 0), lampAt(2, -500, 0), lampAt(3, 700, 0), lampAt(4, 5000, 5000), lampAt(5, 511, 100)], PROPS);
  assert.equal(night.list.length, 5);
  assert.deepEqual(frame(night, 21).lights.map((q) => Math.round(q.x / 100) + 0), [0, -5, 5]);
  assert.equal(frame(night, 21, { x: 5000, y: 5000 }).lights.length, 1);
});

test("at most MAX_LIGHTS, the nearest, and the last ones fade out instead of popping", () => {
  const many = Array.from({ length: 100 }, (_, i) => lampAt(i, (i % 20) * 40 - 380, Math.floor(i / 20) * 80 - 160));
  const night = createLights(many, PROPS), { lights } = frame(night, 21);
  assert.ok(lights.length <= MAX_LIGHTS && lights.length > 50);
  const d = lights.map((q) => Math.hypot(q.x, q.y)), all = night.list.map((q) => Math.hypot(q.x, q.y)).sort((a, b) => a - b);
  assert.deepEqual(d, all.slice(0, d.length));
  assert.ok(lights.at(-1).r < 0.15 * lights[0].r);
  for (let i = 1; i < lights.length; i++) assert.ok(lights[i].r <= lights[i - 1].r + 1e-9);
  // Crossing the limit does not dim the others in one frame.
  const few = createLights(many.slice(0, MAX_LIGHTS), PROPS), before = frame(few, 21).lights, after = frame(few, 21, { cars: [carAt(0, 0)] }).lights;
  const lamp = (q, list) => list.find((p) => p.x === q.x && p.y === q.y && p.cone === 0);
  for (const q of before) { const p = lamp(q, after); if (p) assert.ok(Math.abs(p.r - q.r) < 0.15); }
});

test("cars: a cone ahead and red behind; the police blinks blue and red; parked in the pool, nothing", () => {
  const night = createLights([], PROPS);
  const [tail, head] = frame(night, 21, { cars: [carAt(0, 0)] }).lights;
  assert.ok(head.cone === 2 && head.x > 48 && head.y === 0 && head.angle === Math.PI / 2);
  assert.ok(head.x - head.h / 2 < 24, "starts on the bonnet");
  assert.ok(tail.x === -24 && tail.r > 5 * tail.g);
  assert.equal(frame(night, 21, { cars: [carAt(0, 0, { placed: false })] }).lights.length, 0);
  const police = [carAt(0, 0, { vehicle: { id: "police", beacon: true, kind: "car", length: 48, width: 26 } })];
  const beacon = (clock) => frame(night, 21, { cars: police, clock }).lights[0];
  assert.ok(beacon(0).b > beacon(0).r && beacon(300).r > beacon(300).b);
});

test("Kino's screen glows a little", () => {
  const [q, ...rest] = frame(createLights([], PROPS), 21, { kinoX: 0 }).lights;
  assert.equal(rest.length, 0);
  assert.ok(q.x === 0 && q.b > 0 && q.r + ambientAt(21)[0] < 1);
});

test("traffic lights are back to full daylight in every hour of the night, on top of MAX_LIGHTS", () => {
  const night = createLights(Array.from({ length: 100 }, (_, i) => lampAt(i, i, 0)), PROPS);
  const mark = (node) => ({ x: 0, y: 0, angle: 0, node }), junctions = [{ bars: [mark(0), mark(1), mark(2)] }];
  for (const hour of [17, 18.3, 21]) {
    const { lights, sky } = frame(night, hour, { junctions }), three = lights.slice(-3);
    three.forEach((q, i) => { const own = [["g"], ["r", "g"], ["r"]][i % 3]; for (const c of own) assert.ok(q[c] + sky["rgb".indexOf(c)] >= 1); });
  }
});

test("shops shut around 22:00, gas stations never, most windows are dark after 22:30", () => {
  const box = (id, type, properties) => ({ id, type, x: -64, y: -64, w: 128, h: 128, properties });
  const at = (o, hour) => frame(createLights([o], PROPS), hour).lights.length;
  for (let id = 0; id < 20; id++) {
    const shop = box(id, "panaderia", { faces: "se", floors: 2 });
    assert.deepEqual([at(shop, 12), at(shop, 21.5), at(shop, 22.4), at(shop, 2)], [0, 3, 0, 0]);
  }
  const gas = box(1, "gasolinera", { faces: "s", floors: 2 });
  assert.deepEqual([at(gas, 21), at(gas, 3)], [2, 2]);
  let evening = 0, late = 0;
  for (let id = 0; id < 400; id++) { const h = box(id, "house", { front: "s" }); evening += at(h, 20); late += at(h, 23); }
  assert.ok(evening > 140 && evening < 220, evening);
  assert.ok(late > 5 && late < evening / 4, late);
});

test("a leaning lamp's or pole's light is as high as its bulb, which may be over its box", () => {
  for (const [type, v] of [["lamp", 0.34], ["pole", -0.52]]) {
    const [L] = createLights([{ ...lampAt(1, 100, 100), type }], PROPS).list;
    assert.equal(L.z, leanZ((1 - v) * PROPS[type].h), type);
  }
});

test("a lamp's light falls under its bulb, a lantern's is warmer, a wall's goes outwards", () => {
  const [a] = createLights([lampAt(1, 100, 100)], PROPS).list, [b] = createLights([{ ...lampAt(1, 100, 100), type: "lantern" }], PROPS).list;
  assert.ok(a.x < 100 && a.x > 100 - PROPS.lamp.w / 2);
  assert.ok(b.g / b.r < a.g / a.r && b.b / b.r < a.b / a.r);
  const [left, right] = [0, 1].map((variant) => createLights([{ ...lampAt(1, 100, 100), type: "streetlamp", properties: { variant } }], PROPS).list[0]);
  assert.ok(left.x < 100 && left.x < a.x && left.y < a.y, "under its LED head, further out and higher than the lamp's hood");
  assert.ok(Math.abs(right.x - 100 - (100 - left.x)) < 1e-9 && right.y === left.y, "mirrored with its art");
  assert.equal(left.z, leanZ((1 - 0.13) * PROPS.streetlamp.h), "as high as its bulb");
  const [own] = createLights([{ ...lampAt(1, 100, 100), type: "streetlantern" }], PROPS).list;
  assert.deepEqual(own, b, "a lantern's light");
  assert.ok(own.z > 5 && own.z < left.z);
  assert.ok(left.w === right.w && left.w < a.w);
  for (const [f, dx, dy] of [["n", 0, -1], ["e", 1, 0], ["s", 0, 1], ["w", -1, 0]]) {
    const q = createLights([{ id: 1, type: "banco", x: 0, y: 0, w: 100, h: 100, properties: { faces: f } }], PROPS).list[1];
    assert.deepEqual([Math.sign(Math.round(q.x - 50)), Math.sign(Math.round(q.y - 50))], [dx, dy]);
    assert.ok(Math.abs(Math.sin(q.angle) - dx) < 1e-9 && Math.abs(-Math.cos(q.angle) - dy) < 1e-9);
  }
});

test("the lights of what is built lean with it: a roof's sign, and to the north a door's; a lamp's stays", () => {
  const shop = { id: 1, type: "banco", x: 0, y: 0, w: 100, h: 100, properties: { faces: "ns", floors: 2 } };
  const [sign, north, south] = createLights([shop], PROPS).list, edge = (q) => Math.abs(q.y - 50) - q.h / 2;
  assert.deepEqual([sign.y, sign.z], [50 - leanOf(sign.z), 80]);
  assert.deepEqual([edge(north), edge(south)], [50 - 8 + LEAN_MOST, 50 - 8], "from just inside the roof's edge, and the wall's");
  const lamp = createLights([lampAt(1, 0, 0)], PROPS).list[0];
  assert.ok(lamp.z > 16 && lamp.y === (0.34 - 0.5) * PROPS.lamp.h + 8);
});
