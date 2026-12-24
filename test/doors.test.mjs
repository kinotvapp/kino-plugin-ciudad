// The doors that open (game/doors.mjs): when, what they queue, and how many there are on the real map.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DOORWAY } from "../game/citizens.mjs";
import { KINO_SIZE, MOST_FLOORS } from "../game/camera.mjs";
import { paintAtlas } from "../game/city-art.mjs";
import { facadeWalls, woodenDoor } from "../game/facades.mjs";
import { houseScene } from "../game/houses.mjs";
import { createDoors, listDoors } from "../game/doors.mjs";
import { capped } from "../game/kit/inset.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { PROPS } from "../game/props.mjs";

const FEET = KINO_SIZE * 0.44;
const door = (more = {}) => ({ kind: "portal", cx: 100, y: 200, x0: 92, x1: 108, z: 18, s: 29, hinged: false, always: false, walls: [{ x0: 83, x1: 92, u0: 0, v0: 0, u1: 1, v1: 1 }],
  leaves: [{ x0: 92, x1: 100, u0: 0, v0: 0, u1: 0.5, v1: 1, to: -1 }, { x0: 100, x1: 108, u0: 0.5, v0: 0, u1: 1, v1: 1, to: 1 }], t: 0, hold: 0, need: false, deep: -1, ...more });
const make = (d = door()) => createDoors([d], { inside: { u0: 0, v0: 0, u1: 0.5, v1: 0.5 } });
const crowd = (list) => ({ count: list.length, at: (i) => list[i] });
const VIEW = { x: 200, y: 200, w: 400, h: 400 };
const recorder = () => { const calls = []; return { calls, panel: (...a) => calls.push(["panel", a]), ghost: (...a) => calls.push(["ghost", a]) }; };
const queued = (doors, hour = 12) => { const gl = recorder(), n = doors.plan(VIEW, hour); doors.under(gl); doors.over(gl); assert.equal(gl.calls.filter((c) => c[0] === "panel").length, n, "plan() says how many"); return gl.calls; };
// Somebody going in from the pavement's middle (16 south of the wall), or coming out from 30 north of it, at 40 u/s.
const goer = (leaving, x = 100) => ({ move: DOORWAY, leaving, x, y: leaving ? 216 : 170, tx: x, ty: leaving ? 170 : 216 });
const step = (p, dt) => { const d = Math.sign(p.ty - p.y); p.y += d * Math.min(40 * dt / 1000, Math.abs(p.ty - p.y)); return p.y === p.ty; };
const run = (doors, d, people, ms, each = () => {}) => { // gone once at their target, those who go in
  for (let t = 0; t < ms; t += 10) {
    for (const p of [...people]) if (!(p.wait > t) && step(p, 10) && p.leaving) people.splice(people.indexOf(p), 1);
    doors.update(10, crowd(people.filter((p) => !(p.wait > t))));
    each(t);
  }
};

test("going in: open before their feet reach the wall, shut by when they are gone", () => {
  const d = door(), doors = make(d), p = goer(true), people = [p];
  let atLine = null, gone = null;
  run(doors, d, people, 2000, (t) => { if (atLine === null && p.y + FEET <= d.y) atLine = d.t; if (gone === null && !people.length) gone = d.t; });
  assert.equal(atLine, 1);
  assert.equal(gone, 0);
});

test("coming out: opens at once, they are held at the wall behind the leaves until it is open, then walk out", () => {
  const d = door(), doors = make(d), p = goer(false), people = [p];
  doors.update(10, crowd(people));
  assert.ok(d.t > 0);
  const to = doors.cross(p);
  assert.ok(to.behind && to.y + FEET * to.scale <= d.y + 1e-9 && to.scale < 1);
  assert.ok(queued(doors).filter((c) => c[0] === "panel").length >= 1 + 2 + 1, "room, leaves and the front at the side, over them");
  let out = null;
  run(doors, d, people, 3000, () => { if (out === null && !doors.cross(p)?.behind && p.move === DOORWAY) out = d.t; if (p.y === p.ty) p.move = 0; });
  assert.equal(out, 1);
  assert.equal(d.t, 0);
});

test("several in a row keep it open", () => {
  const d = door(), doors = make(d), a = goer(true), b = { ...goer(true), wait: 900 };
  let low = 1;
  run(doors, d, [a, b], 1400, (t) => { if (t > 400) low = Math.min(low, d.t); });
  assert.ok(low > 0.5, `${low}`);
});

test("Kino inside keeps it open", () => {
  const d = door(), doors = make(d);
  for (let i = 0; i < 100; i++) doors.update(10, crowd([]), { x: 100, y: 200 });
  assert.equal(d.t, 1);
  for (let i = 0; i < 100; i++) doors.update(10, crowd([]), null);
  assert.equal(d.t, 0);
});

test("a bus's doorway is no door's, nor is one far from every door", () => {
  const d = door(), doors = make(d);
  const boarding = { move: DOORWAY, leaving: true, x: 100, y: 216, tx: 100, ty: 246 }; // south, into the bus
  const alighting = { move: DOORWAY, leaving: false, x: 100, y: 246, tx: 100, ty: 216 }; // north, out of it
  const away = goer(true, 400);
  for (const p of [boarding, alighting, away]) assert.equal(doors.cross(p), null);
  for (let i = 0; i < 50; i++) doors.update(10, crowd([boarding, alighting, away]));
  assert.equal(d.t, 0);
});

test("a shut door queues nothing, but an open doorway's leaf", () => {
  assert.deepEqual(queued(make()), []);
  const shop = make(door({ always: true, leaves: [{ x0: 92, x1: 108, u0: 0, v0: 0, u1: 1, v1: 1, to: -1 }] }));
  assert.equal(queued(shop).length, 1);
});

test("the pavement is lit only by night, from at most four doors", () => {
  const list = Array.from({ length: 12 }, (_, i) => door({ cx: 60 + 20 * i, x0: 52 + 20 * i, x1: 68 + 20 * i, t: 0 }));
  const doors = createDoors(list, { inside: { u0: 0, v0: 0, u1: 0.5, v1: 0.5 }, held: 1 });
  doors.plan(VIEW, 12);
  assert.equal(doors.spills.n, 0);
  const n = doors.plan(VIEW, 21);
  assert.equal(doors.spills.n, 4);
  assert.equal(n, 8 * 3, "at most eight open");
});

test("on the real map: the doors by kind", async () => {
  const map = await loadTiled(new URL("../game/assets/city.tmj", import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
  const ctx = new Proxy({ canvas: {} }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
  const atlas = paintAtlas(ctx, 1024, 2048, 2048), shown = capped(map.objects, MOST_FLOORS), tile = 32, floorH = 32;
  const groundId = (c, r) => map.tileAt("ground", c, r)?.id, floorsAt = (c, r) => Math.min(map.tileAt("buildings", c, r)?.properties.floors ?? 0, MOST_FLOORS);
  const barrio = houseScene(shown.filter((o) => o.type !== "sign"), atlas, PROPS, { tile, floorH, wooden: (o) => woodenDoor(o, { tile, groundId, floorsAt }) });
  const buildingAt = (c, r) => { const b = map.tileAt("buildings", c, r); if (!b) return null; const p = b.properties; return { floors: floorsAt(c, r), wall: atlas.wall[p.style], ...barrio.houseAt(c, r) }; };
  const wallAt = facadeWalls({ cols: map.cols, rows: map.rows, tile, groundId, floorsAt, buildingAt, objects: shown, atlas });
  const doors = listDoors({ objects: shown, atlas, tile, floorH, nameAt: wallAt.nameAt, wallAt, plain: (c, r) => buildingAt(c, r)?.wall, floorsAt, lift: (c, r, z) => z });
  const kinds = {};
  for (const d of doors) kinds[d.kind] = (kinds[d.kind] ?? 0) + 1;
  if (process.env.DOORS) console.log(kinds, doors.map((d) => `${d.kind} ${d.c},${d.r}`).join("\n"));
  assert.deepEqual(kinds, { box: 205, wood: 73, brick: 59, portal: 39, office: 18, shop: 2, colonial: 46 }); // the colonial ones open too
  assert.ok(doors.every((a) => doors.every((b) => a === b || a.y !== b.y && Math.abs(a.y - b.y) > 1 || a.x1 <= b.x0 || b.x1 <= a.x0)), "no two over each other");
});
