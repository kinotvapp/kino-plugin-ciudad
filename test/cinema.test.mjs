// Cine Kino in the city's own map: its two buildings, what hangs over the pavement and its lights.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cinemas, cinemaScene, MARQUEE_Z } from "../game/cinema.mjs";
import { paintAtlas } from "../game/city-art.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, laneRoad } from "../game/lanes.mjs";
import { createLights, MAX_LIGHTS } from "../game/lights.mjs";
import { PROPS } from "../game/props.mjs";
import { shopBoxes } from "../game/shops.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";

const T = 32, O = { tile: T, floorH: 32 };
const map = await loadTiled("city.tmj", { loadJson: async (u) => JSON.parse(readFileSync(new URL(`../game/assets/${u.split("/").pop()}`, import.meta.url))), loadImage: async () => null });
const { objects } = map, fills = [];
const atlas = paintAtlas({ canvas: {}, fillStyle: "", drawImage() {}, fillRect(...r) { fills.push([this.fillStyle, ...r]); } }, 1024, 2048, 2048);
const scene = cinemaScene(objects, atlas, O), both = cinemas(objects), [flagship, small] = both;
const within = (b, r, slack = 0) => b.x0 >= r.x0 - slack && b.x1 <= r.x1 + slack && b.y0 >= r.y0 - slack && b.y1 <= r.y1 + slack;
const body = (o) => ({ x0: o.x, y0: o.y, x1: o.x + o.w, y1: o.y + o.h });
const hits = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

test("both cinemas are found: the flagship in the Centro, the small one by its own door", () => {
  assert.deepEqual(both.map((o) => [o.id, o.flagship, o.face, o.x / T, o.y / T, o.top]), [[7, true, "n", 260, 153, 96], [8, false, "e", 190, 62, 96]]);
  assert.ok(flagship.marquee.x0 < 263.5 * T - 14 && flagship.marquee.x1 > 263.5 * T + 14 && small.marquee.y0 < 65.5 * T - 14 && small.marquee.y1 > 65.5 * T + 14, "over the door");
  assert.deepEqual([...scene.cells.keys()].length, 6 * 6 + 5 * 6);
  assert.deepEqual(cinemas(objects.filter((o) => o.type !== "door")), []);
});

test("they do not wear the plain shops' awning and sign", () => {
  assert.equal(shopBoxes(objects.filter((o) => o.type === "cine"), atlas, O).length, 0);
});

test("everything is on the building or over its pavement, and low there; nothing stands on the ground", () => {
  for (const b of scene.boxes) {
    const o = both.find((c) => within(b, body(c), 24));
    assert.ok(o, JSON.stringify(b));
    if (within(b, body(o))) assert.ok(b.z0 === o.top && b.z1 <= o.top + 16);
    else assert.ok(b.z0 >= 20 && b.z1 <= MARQUEE_Z && !hits(b, body(o)) && within(b, o.at(0, o.face === "n" ? o.w : o.h, 0, 24)));
  }
  for (const d of scene.decals) {
    const o = both.find((c) => within(d, body(c), T));
    assert.ok(o && (within(d, body(o)) ? d.z > o.top : d.z < MARQUEE_Z + 2), JSON.stringify(d));
    if (d.z < 20) assert.ok(within(d, o.at(o.door - 14, o.door + 14, 0, T)), "only the carpet lies on the ground");
  }
  assert.equal(scene.solids, undefined);
});

test("no street lamp, sign or cart comes through the marquees and cases", () => {
  const art = objects.filter((o) => Object.hasOwn(PROPS, o.type) || o.type === "sign").map(({ type, x, y }) => {
    const { w, h } = PROPS[type] ?? { w: 64, h: 24 };
    return { type, x0: x - w / 2, y0: y - h / 2, x1: x + w / 2, y1: y + h / 2 };
  });
  for (const b of scene.boxes.filter((b) => b.z0 < 90)) assert.deepEqual(art.filter((a) => hits(a, b)), []);
});

test("CINE KINO is painted once, white on red, inside its slot, and read from the roofs and the flagship's marquee", () => {
  const { uv, w } = atlas.signLine("CINE KINO", undefined, "#c3201f"), slot = [uv.u0, uv.v0, uv.u1, uv.v1].map((v) => v * 2048);
  assert.deepEqual([w, slot[2] - slot[0], slot[3] - slot[1]], [64, 256, 48]);
  assert.ok(slot[0] >= 1028 && slot[2] <= 2044 && slot[1] >= 260 && slot[3] <= 892);
  const mine = fills.filter(([, x, y]) => x >= slot[0] && y >= slot[1] && x < slot[2] && y < slot[3]), letters = mine.filter(([c]) => c === "#f4f4ee");
  assert.ok(letters.length > 80 && letters.every(([, x, y, a, b]) => x + a <= slot[2] && y + b <= slot[3]));
  assert.equal(mine.filter(([c]) => c === "#c3201f").length, 1);
  const shown = scene.decals.filter((d) => d.uv === uv);
  assert.equal(shown.length, 3);
  for (const o of both) { const [d] = shown.filter((s) => within(s, o.plate)); assert.ok(d.x1 - d.x0 > 125 && Math.abs((d.x1 - d.x0) / (d.y1 - d.y0) - 64 / 12) < 1e-9); }
});

test("the atlas still has room for it after the map's own signs and stations", () => {
  const { signLine } = paintAtlas({ canvas: {}, drawImage() {}, fillRect() {} }, 1024, 2048, 2048);
  for (const o of objects) if (o.type === "sign") for (const line of o.properties.lines.split("|")) signLine(line);
  for (const o of objects) if (o.type === "station" || o.type === "portal") signLine(o.name, o.name.length > 9 ? undefined : 56, "#8e1717");
  assert.doesNotThrow(() => signLine("CINE KINO", undefined, "#c3201f"));
});

test("lit from dusk until the last showing ends; sparks run along the flagship's marquee only", () => {
  const night = createLights(objects.filter((o) => ["cine", "door", "barrio"].includes(o.type) && (o.type !== "door" || o.properties.shop === "cine")), PROPS);
  const shot = (o, hour, clock = 0) => { const out = []; night.draw({ ambient() {}, light: (x, y, z, w, h, r) => out.push({ x, y, z, w, r }) }, hour, o.x + o.w / 2, o.y + o.h / 2, 736, 336, [], -9e5, 0, 32, [], null, clock); return out; };
  assert.deepEqual([12, 21, 23.4, 23.6, 3].map((h) => [shot(flagship, h).length, shot(small, h).length]), [[0, 0], [6, 3], [6, 3], [0, 0], [0, 0]]);
  const sparks = (clock) => shot(flagship, 21, clock).filter((q) => q.w === 44).sort((a, b) => a.x - b.x), { x0, x1 } = flagship.marquee;
  assert.ok(sparks(300).some((q, i) => q.x !== sparks(0)[i].x));
  for (let ms = 0; ms < 2400; ms += 50) for (const q of sparks(ms)) assert.ok(q.x >= x0 && q.x <= x1 && q.r >= -1e-9);
  assert.deepEqual(shot(small, 21, 0), shot(small, 21, 700));
});

test("a busy night by the cinemas stays within MAX_LIGHTS", () => {
  const lanes = buildLanes(map.cols, map.rows, laneRoad(map)), signals = buildSignals(lanes, map.cols, map.rows, (c, r) => map.tileAt("ground", c, r)?.id === 3);
  const night = createLights(objects, PROPS), most = [];
  for (const o of both) {
    const cars = createTraffic({ lanes, tile: T, vehicles: VEHICLES, signals }), [x, y] = [o.x + o.w / 2, o.y + o.h / 2];
    const top = [0, 0];
    for (let t = 0; t < 60000; t += 1000 / 60) {
      cars.update(1000 / 60, x, y, 736, 336, t);
      if (Math.round(t * 60 / 1000) % 60) continue;
      // walking, and running with the camera at its highest
      for (const [i, [w, h]] of [[736, 336], [980, 448]].entries()) { let n = 0; night.draw({ ambient() {}, light() { n++; } }, 20, x, y, w, h, cars.cars, x, y, 32, [], signals, t); top[i] = Math.max(top[i], n); }
    }
    most.push(...top);
  }
  if (process.env.KINO_SIM_FULL) console.log(`lights by the cinemas, walking and running: ${most}`);
  assert.ok(Math.min(...most) > 10 && Math.max(...most) < MAX_LIGHTS, `${most}`);
});
