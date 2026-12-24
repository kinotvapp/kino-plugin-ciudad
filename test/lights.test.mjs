import test from "node:test";
import assert from "node:assert/strict";
import { lampsOn, createLights, MAX_LIGHTS } from "../game/lights.mjs";
import { leanZ, reachOf } from "../game/houses.mjs";
import { PROPS } from "../game/props.mjs";
import { VEHICLES } from "../game/vehicles.mjs";

const recorder = () => { const gl = { lights: [], light: (x, y, z, w, h, r, g, b, angle = 0, cone = 0, high = 0, flat = 0) => gl.lights.push({ x, y, z, w, h, r, g, b, angle, cone, high, flat }) }; return gl; };
const signals = { stateOf: (n) => n % 3, leftStateOf: () => 2 };
// One frame at (0, 0) seeing 900 x 440.
function frame(night, hour, { cars = [], junctions = [], x = 0, y = 0, clock = 0 } = {}) {
  const gl = recorder();
  night.draw(gl, hour, x, y, 900, 440, cars, junctions, signals, clock);
  return gl;
}
const pools = (lights) => lights.filter((q) => q.w === 340);
const lampAt = (id, x, y) => ({ id, type: "lamp", x, y, w: 0, h: 0, properties: {} });
const carAt = (x, y, more = {}) => ({ x, y, hx: 1, hy: 0, angle: Math.PI / 2, placed: true, vehicle: { id: "taxi", kind: "car", length: 48, width: 26 }, ...more });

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
  const gl = frame(night, 12, { cars: [carAt(0, 0)], junctions: [{ bars: [{ x: 0, y: 0, angle: 0, node: 0 }] }] });
  assert.deepEqual(gl.lights, []);
});

test("only the lights that reach the screen are queued, all over the grid", () => {
  const night = createLights([lampAt(1, 0, 0), lampAt(2, -500, 0), lampAt(3, 700, 0), lampAt(4, 5000, 5000), lampAt(5, 511, 100)], PROPS);
  assert.equal(night.list.length, 10); // a pool and a bulb each
  assert.deepEqual(pools(frame(night, 21).lights).map((q) => Math.round(q.x / 100) + 0), [0, -5, 5]);
  assert.equal(frame(night, 21, { x: 5000, y: 5000 }).lights.length, 2);
});

test("at most MAX_LIGHTS, the nearest, and the last ones fade out instead of popping", () => {
  const many = Array.from({ length: 100 }, (_, i) => lampAt(i, (i % 20) * 40 - 380, Math.floor(i / 20) * 80 - 160));
  const night = createLights(many, PROPS), { lights } = frame(night, 21);
  assert.ok(lights.length <= MAX_LIGHTS && lights.length > 50);
  const d = pools(lights).map((q) => Math.hypot(q.x, q.y)), all = pools(night.list).map((q) => Math.hypot(q.x, q.y)).sort((a, b) => a - b);
  assert.deepEqual(d, all.slice(0, d.length));
  assert.ok(lights.at(-1).r < 0.25 * lights[0].r);
  // The far bulbs go first: no bulb is drawn farther than 300 short of the farthest pool.
  const far = (list) => Math.max(...list.map((q) => Math.hypot(q.x, q.y)));
  assert.ok(far(lights.filter((q) => q.w === 34)) <= far(pools(lights)) - 250);
  // Crossing the limit does not dim the others in one frame.
  const few = createLights(many.slice(0, MAX_LIGHTS), PROPS), before = frame(few, 21).lights, after = frame(few, 21, { cars: [carAt(0, 0)] }).lights;
  const lamp = (q, list) => list.find((p) => p.x === q.x && p.y === q.y && p.cone === 0);
  for (const q of before) { const p = lamp(q, after); if (p && p.w === q.w) assert.ok(Math.abs(p.r - q.r) < 0.15 * q.r + 0.15, `${p.r} ${q.r}`); }
});

test("cars: a cone ahead and red behind; the police blinks blue and red; parked in the pool, nothing", () => {
  const night = createLights([], PROPS);
  const [tail, head] = frame(night, 21, { cars: [carAt(0, 0)] }).lights;
  assert.ok(head.cone === 2 && head.x > 48 && head.y === 0 && head.angle === Math.PI / 2);
  assert.ok(head.x - head.h / 2 < 24, "starts on the bonnet");
  assert.ok(tail.x === -24 && tail.r > 5 * tail.g);
  assert.equal(frame(night, 21, { cars: [carAt(0, 0, { placed: false })] }).lights.length, 0);
  // one that only goes round does not flash: its roof does only while it is after somebody
  const police = [carAt(0, 0, { vehicle: VEHICLES.find((v) => v.id === "police"), siren: true })];
  const beacon = (clock) => frame(night, 21, { cars: police, clock }).lights[0];
  assert.ok(beacon(0).b > beacon(0).r && beacon(300).r > beacon(300).b);
});

test("Kino has no light of his own", () => {
  assert.deepEqual(frame(createLights([], PROPS), 21).lights, []);
});

test("traffic lights shine their own colour at night, on top of MAX_LIGHTS", () => {
  const night = createLights(Array.from({ length: 100 }, (_, i) => lampAt(i, i, 0)), PROPS);
  const mark = (node) => ({ x: 0, y: 0, angle: 0, node }), junctions = [{ bars: [mark(0), mark(1), mark(2)] }];
  for (const hour of [18.3, 21]) {
    const bars = frame(night, hour, { junctions }).lights.filter((q) => q.w === 48);
    assert.equal(bars.length, 3);
    const [green, yellow, red] = bars;
    assert.ok(green.g > green.r && green.g > green.b && yellow.r > yellow.b && yellow.g > yellow.b && red.r > 2 * red.g);
  }
  assert.ok(frame(night, 21, { junctions }).lights.filter((q) => q.w === 48).every((q) => Math.max(q.r, q.g) >= 1.5));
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

// Where a lamp's drawing lies: its left edge, its width and its height over the foot.
const drawnAt = (type, x, variant = 0) => { const d = PROPS[type], [l, r] = reachOf(d, variant); return { left: x - d.w / 2 - l, wide: d.w + l + r, high: d.h + d.rise }; };

test("the small lights sit on the bulbs of the drawing, as high as they are; the pool lies on the ground under them", () => {
  for (const [type, variant, spots] of [["lamp", 0, [[0.225, 0.205]]], ["streetlamp", 0, [[0.114, 0.013]]], ["streetlamp", 1, [[0.886, 0.013]]], ["lantern", 0, [[0.125, 0.32], [0.875, 0.32]]], ["streetlantern", 0, [[0.125, 0.32], [0.875, 0.32]]]]) {
    const [pool, ...bulbs] = createLights([{ ...lampAt(1, 100, 100), type, properties: { variant } }], PROPS).list;
    const { left, wide, high } = drawnAt(type, 100, variant), foot = 100 + PROPS[type].h / 2, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${type} ${a} ${b}`);
    assert.equal(bulbs.length, spots.length, type);
    for (const [i, [u, v]] of spots.entries()) {
      near(bulbs[i].x, left + u * wide); near(bulbs[i].y, foot - (1 - v) * high); near(bulbs[i].z, leanZ((1 - v) * high));
      assert.equal(bulbs[i].w, spots.length > 1 ? 22 : 34, type);
    }
    near(pool.x, spots.length > 1 ? left + wide / 2 : bulbs[0].x); near(pool.y, foot - 0.3 * high); assert.equal(pool.z, 0);
  }
  const [hung, bulb] = createLights([{ ...lampAt(1, 100, 100), type: "pole" }], PROPS).list;
  assert.ok(Math.abs(bulb.z - leanZ(1.52 * PROPS.pole.h)) < 0.01 && hung.z === bulb.z, "a pole's stays as it was");
});

test("a lamp's light falls under its bulb, a lantern's is warmer, a wall's goes outwards", () => {
  const [a] = createLights([lampAt(1, 100, 100)], PROPS).list, [b, c] = createLights([{ ...lampAt(1, 100, 100), type: "lantern" }], PROPS).list;
  assert.ok(a.x < 100 && b.x > c.x - 20 && c.x < 100);
  assert.ok(b.g / b.r < a.g / a.r && b.b / b.r < a.b / a.r);
  const [left, right] = [0, 1].map((variant) => createLights([{ ...lampAt(1, 100, 100), type: "streetlamp", properties: { variant } }], PROPS).list[0]);
  assert.ok(left.x < 100 && left.x < a.x && left.y < a.y, "under its LED head, further out and higher up than the lamp's");
  assert.ok(Math.abs(right.x - 100 - (100 - left.x)) < 1e-9 && right.y === left.y, "mirrored with its art");
  const own = createLights([{ ...lampAt(1, 100, 100), type: "streetlantern" }], PROPS).list;
  assert.deepEqual(own, createLights([{ ...lampAt(1, 100, 100), type: "lantern" }], PROPS).list, "a lantern's light");
  assert.ok(own[1].z > 5 && own[1].z < leanZ(drawnAt("streetlamp", 100).high));
  assert.ok(left.w === right.w && left.w === a.w);
  for (const [f, dx, dy] of [["n", 0, -1], ["e", 1, 0], ["s", 0, 1], ["w", -1, 0]]) {
    const q = createLights([{ id: 1, type: "banco", x: 0, y: 0, w: 100, h: 100, properties: { faces: f } }], PROPS).list[1];
    assert.deepEqual([Math.sign(Math.round(q.x - 50)), Math.sign(Math.round(q.y - 50))], [dx, dy]);
    assert.ok(Math.abs(Math.sin(q.angle) - dx) < 1e-9 && Math.abs(-Math.cos(q.angle) - dy) < 1e-9);
  }
});

test("a lamp is a pool of 340 and a bright bulb of 34, warm sodium in the barrios and whiter in Chico, none quite like another", () => {
  const [pool, bulb] = createLights([lampAt(1, 100, 100)], PROPS).list;
  assert.deepEqual([pool.w, bulb.w, pool.z, bulb.high], [340, 34, 0, 0]);
  assert.ok(Math.abs(bulb.r / pool.r - 1.6 / 0.92) < 1e-9 && bulb.y < pool.y);
  const zoneAt = (x) => ({ key: x < 0 ? "restrepo" : "chico" });
  const [warm, , white] = createLights([lampAt(1, -500, 0), lampAt(1, 500, 0)], PROPS, zoneAt).list;
  assert.ok(warm.b / warm.r < 0.4 && white.b / white.r > 0.5);
  const many = pools(createLights(Array.from({ length: 400 }, (_, i) => lampAt(i, 0, 0)), PROPS).list), r = many.map((q) => q.r);
  assert.ok(Math.min(...r) >= 1.25 * 0.94 * 0.92 && Math.max(...r) <= 1.25 * 0.92 && new Set(r).size > 100);
  const flickering = many.filter((q) => q.flicker).length;
  assert.ok(flickering > 3 && flickering < 25, flickering);
  const night = createLights(many.map((q) => lampAt(q.id, q.id * 2000, 0)), PROPS), one = many.find((q) => q.flicker).id;
  const seen = new Set(Array.from({ length: 60 }, (_, i) => frame(night, 21, { x: one * 2000, clock: i * 110 }).lights[0].r));
  assert.equal(seen.size, 2);
});

test("headlights reach 300; a bus is lit inside; whatever has a beacon blinks", () => {
  const night = createLights([], PROPS);
  assert.equal(frame(night, 21, { cars: [carAt(0, 0)] }).lights.find((q) => q.cone === 2).h, 300);
  for (const vehicle of [{ id: "buseta", kind: "heavy", length: 85, width: 30 }, { kind: "heavy", length: 205, width: 28 }])
    assert.equal(frame(night, 21, { cars: [carAt(0, 0, { vehicle })] }).lights.length, 3);
  const ambulance = [carAt(0, 0, { vehicle: { id: "ambulance", kind: "car", length: 48, width: 26, beacon: true } })];
  const [blue, red] = [0, 260].map((clock) => frame(night, 21, { cars: ambulance, clock }).lights[0]);
  assert.ok(blue.b > blue.r && red.r > red.b);
  // the one with two pictures of its lamps: on a call, not while it waits by the hospital
  const lamps = (siren) => frame(night, 21, { cars: [carAt(0, 0, { siren, vehicle: { ...ambulance[0].vehicle, lit: {} } })], clock: 0 }).lights.length;
  assert.equal(lamps(true) - lamps(false), 1);
});

test("stalls, courts, paths, fronts, fountains, pools and bus stops have their own lights at night, none by day", () => {
  const o = (type, more = {}) => ({ id: 3, type, x: 0, y: 0, w: 0, h: 0, properties: {}, ...more });
  const main = (type, face) => o(type, { w: 256, h: 128, properties: { part: "main", front: face } });
  const cases = [
    [o("stall"), 1], [o("cart"), 1], [o("court", { w: 288, h: 192 }), 4], [o("path", { polyline: [{ x: 0, y: 0 }, { x: 500, y: 0 }, { x: 500, y: 400 }] }), 4],
    [main("church", "s"), 2], [main("congress", "w"), 1], [main("museum", "n"), 2], [main("city-hall", "e"), 1], [main("hospital", "n"), 2], [main("police", "s"), 2],
    [o("church", { w: 64, h: 64, properties: { part: "tower", front: "s" } }), 0], [o("fountain"), 1], [o("statue-base", { w: 96, h: 96 }), 1], [o("pool"), 1],
    [o("stop", { properties: { kind: "bus" } }), 1], [o("stop", { properties: { kind: "transmikino" } }), 0],
  ];
  for (const [object, n] of cases) {
    const night = createLights([object], PROPS);
    assert.equal(night.list.length, n, object.type);
    assert.equal(frame(night, 12).lights.length, 0, object.type);
  }
  const court = createLights([o("court", { w: 288, h: 192 })], PROPS);
  assert.equal(frame(court, 21).lights.length, 4);
  // an uplight is outside its wall and throws away from it
  const [up] = createLights([main("church", "s")], PROPS).list;
  assert.ok(up.y > 128 && up.cone === 1 && up.r > up.b);
});

test("what is on a roof is marked high", () => {
  const [sign, door] = createLights([{ id: 1, type: "banco", x: 0, y: 0, w: 100, h: 100, properties: { faces: "s", floors: 3 } }], PROPS).list;
  assert.deepEqual([sign.high, door.high], [1, 0]);
});

test("a sign on the south front has no light on the roof, and its front spills to the south", () => {
  const bank = (faces) => ({ id: 1, type: "banco", x: 0, y: 0, w: 100, h: 100, properties: { faces } });
  for (const faces of ["", "s", "w"]) {
    const o = bank(faces), lights = createLights([o], PROPS, undefined, new Set([o])).list;
    assert.equal(lights.filter((q) => q.high).length, 0, faces);
    assert.equal(lights.length, faces === "w" ? 2 : 1, faces);
    assert.ok(lights.some((q) => q.cone === 1 && q.y > 100), faces);
  }
  assert.equal(createLights([bank("w")], PROPS, undefined, new Set()).list.filter((q) => q.high).length, 1);
});

test("a traffic light glows on the asphalt around its bar, in its colour", () => {
  const junctions = [{ bars: [{ x: 0, y: 0, angle: 0, node: 0 }] }];
  const [bar, glow] = frame(createLights([], PROPS), 21, { junctions }).lights;
  assert.ok(glow.w === 110 && glow.h === 110 && glow.r < bar.r && Math.abs(glow.g / bar.g - 0.35) < 1e-9);
});

test("a junction has one light of its own at its centre, after dark, on top of MAX_LIGHTS, that throws no shadow", () => {
  const night = createLights(Array.from({ length: 100 }, (_, i) => lampAt(i, i, 0)), PROPS);
  const own = (junctions, hour) => frame(night, hour, { junctions }).lights.filter((q) => q.flat);
  const small = { x0: -50, y0: -40, x1: 50, y1: 40, bars: [] }, big = { x0: 0, y0: 0, x1: 256, y1: 192, bars: [] };
  const [a, b] = own([small, big], 21);
  assert.deepEqual([a.x, a.y, a.z, a.w, a.h, a.r, a.g, a.b], [0, 0, 0, 100, 80, 0.75, 0.7, 0.6]);
  assert.deepEqual([b.x, b.y, b.w, b.h], [128, 96, 256, 192]);
  const [out] = own([{ x0: 451, y0: -40, x1: 700, y1: 40, bars: [] }], 21); // just out of the view, which ends at x 450
  assert.ok(out.x - out.w / 2 > 450, "nor does its light reach it");
  assert.deepEqual([own([small, big], 12).length, own([small, big], 17.5).length], [0, 0]);
});


test("no light whose box touches the view is missed, wherever the camera is", () => {
  const night = createLights(Array.from({ length: 40 }, (_, i) => lampAt(i, (i * 977) % 6000, (i * 631) % 4000)), PROPS);
  let seen = 0;
  for (let i = 0; i < 400; i++) {
    const x = (i * 263) % 6000, y = (i * 419) % 4000;
    const due = night.list.filter((L) => { const h = Math.max(L.w, L.h) / 2; return L.x + h >= x - 450 && L.x - h <= x + 450 && L.y + h >= y - 220 && L.y - h <= y + 220; });
    assert.ok(due.length <= MAX_LIGHTS);
    assert.equal(frame(night, 21, { x, y }).lights.length, due.length, `${x},${y}`);
    seen += due.length;
  }
  assert.ok(seen > 400, `${seen}`);
});

test("turned, a lamp's lights go with its post, which rises straight up the screen from its foot", () => {
  const post = [{ ...lampAt(1, 100, 100), type: "streetlamp", properties: { variant: 0 } }], a = 0.12, foot = 100 + PROPS.streetlamp.h / 2;
  const still = createLights(post, PROPS).list, turned = createLights(post, PROPS, undefined, undefined, a).list;
  still.forEach((l, i) => {
    const up = foot - l.y; // how high over the foot it is, not turned
    assert.ok(Math.abs(turned[i].x - (l.x - up * Math.sin(a))) < 1e-9 && Math.abs(turned[i].y - (foot - up * Math.cos(a))) < 1e-9, `light ${i}`);
  });
});
