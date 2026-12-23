import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeCity, platesOf, PROP_BOX } from "../tools/make_city.mjs";
import { paintAtlas, plateWidth } from "../game/city-art.mjs";
import { signArt, BARRIOS } from "../tools/street-names.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { headCorner } from "../game/light-cull.mjs";
import { solidGrid, isSolidCell } from "../game/collide.mjs";
import { houseScene } from "../game/houses.mjs";
import { pumpCells } from "../game/shops.mjs";
import { PROPS } from "../game/props.mjs";
import { CANVAS, CITY_AT } from "../tools/layout.mjs";

const { W, H } = CANVAS, [CX, CY] = CITY_AT;
const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url)));
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
const prop = (o, k) => o.properties.find((p) => p.name === k)?.value;
const ALONG = ["diagonal", "transversal", "callejon", "escalera"];

test("plates.json is the map's plates", () => {
  assert.deepEqual(read("../tools/plates.json"), platesOf(read("../game/assets/city.tmj")));
});

test("seed 7 has the plan's streets on the plan's cells, calles up and down the screen", () => {
  const streets = makeCity(7).tmj.layers.find((l) => l.name === "streets").objects;
  const rects = []; // [name, x0, y0, x1, y1] in cells, ends excluded
  const ring = "Avenida Circunvalar", chico = "Avenida Chicó", mayo = "Avenida Primera de Mayo"; // no side of the Circunvalar in the south and the east: those are Carrera 17 and Primera de Mayo
  rects.push([ring, 179, 59, 181, 165], [ring, 179, 59, 342, 61], [mayo, 340, 59, 342, 72], [mayo, 339, 72, 342, 228]);
  rects.push(["Avenida Carrera 30", 38, 223, 342, 228], ["Carrera 31", 38, 240, 128, 242], ["Carrera 31", 302, 240, 342, 242], ["Calle 9", 340, 228, 342, 242]);
  rects.push([chico, 3, 89, 5, 147], [chico, 163, 89, 165, 147], [chico, 3, 89, 165, 91], [chico, 3, 145, 165, 147]);
  for (const [c, name, w = 2, end = 165] of [[321, "Calle 10"], [302, "Calle 11", 2, 242], [283, "Calle 12"], [267, "Calle 13", 2, 228], [251, "Calle 14"], [232, "Avenida El Dorado", 3, 228], [214, "Calle 16", 2, 228], [196, "Calle 17"]]) rects.push([name, c, 59, c + w, end]);
  for (const [c, name] of [[126, "Calle 20"], [38, "Calle 21"]]) rects.push([name, c, 89, c + 2, 242]);
  for (const [r, name, x0 = 179, x1 = 342, h = 2] of [[72, "Carrera 10"], [86, "Carrera 11", 179, 364], [98, "Carrera 12", 163], [111, "Avenida Caracas", 163, 342, 3], [126, "Carrera 14", 163], [138, "Carrera 15", 179, 364], [150, "Carrera 16"], [163, "Carrera 17"]]) rects.push([name, x0, r, x1, r + h]);
  for (const [x, y, w, h] of [[3, 120, 61, 2], [62, 106, 2, 16], [62, 106, 45, 2], [105, 106, 2, 22], [105, 126, 60, 2]]) rects.push(["Diagonal del Lago", x, y, x + w, y + h]);
  // La Candelaria's one drive, out of the city and back
  rects.push(["Calle 16", 214, 20, 216, 61], ["Carrera 8", 214, 20, 285, 22], ["Calle 12", 283, 20, 285, 61]);
  const way = [[186, 30], [186, 10], [212, 10], [212, 44], [194, 44], [194, 62], [214, 62], [214, 104], [198, 104], [198, 124], [212, 124], [212, 152], [186, 152], [186, 82]].map(([c, r]) => [c + CX, r + CY]);
  for (let i = 1; i < way.length; i++) {
    const [[a, b], [c, d]] = [way[i - 1], way[i]];
    rects.push(["Transversal de la Loma", Math.min(a, c), Math.min(b, d), Math.max(a, c) + 2, Math.max(b, d) + 2]);
  }
  rects.push(["Carrera 23", 128, 191, 232, 193]); // Fontibón's
  const cellsOf = (list) => new Set(list.flatMap(([name, x0, y0, x1, y1]) => range(y0, y1).flatMap((r) => range(x0, x1).map((c) => `${name} ${c},${r}`))));
  const roads = streets.filter((o) => !["callejon", "escalera", "paseo"].includes(o.type));
  for (const o of roads) if (/^(Calle|Carrera) /.test(o.name)) assert.equal(o.type, o.width > o.height ? "carrera" : "calle", o.name);
  assert.deepEqual([...cellsOf(roads.map((o) => [o.name, o.x / 32, o.y / 32, (o.x + o.width) / 32, (o.y + o.height) / 32]))].sort(), [...cellsOf(rects)].sort());
});

for (const seed of [7, 8]) test(`names, plates, doors and signs (seed ${seed})`, async () => {
  const city = makeCity(seed), { tmj } = city;
  const layer = (name) => tmj.layers.find((l) => l.name === name);
  const [ground, bld] = [layer("ground").data, layer("buildings").data];
  const gid = (c, r) => ground[r * W + c] - 1, built = (c, r) => !!bld[r * W + c], walk = (c, r) => gid(c, r) === 1 && !built(c, r);
  const road = (c, r) => (gid(c, r) === 0 || gid(c, r) === 3) && !built(c, r); // aprons carry the flip bit, so they are not
  const streets = layer("streets").objects, props = [...layer("props").objects, ...layer("fontibon").objects], houses = layer("houses").objects, doors = layer("doors").objects;
  const rect = (o) => ({ x: o.x / 32, y: o.y / 32, w: o.width / 32, h: o.height / 32 });
  const cells = (b) => range(Math.floor(b.y), Math.ceil(b.y + b.h)).flatMap((r) => range(Math.floor(b.x), Math.ceil(b.x + b.w)).map((c) => [c, r]));
  const roads = streets.filter((o) => !["callejon", "escalera", "paseo"].includes(o.type));
  const alleys = streets.filter((o) => ["callejon", "escalera"].includes(o.type));

  // every road cell has a name; a road stretch is all road, but for the crosswalks' middle: Carrera 30's refuges, the stations between them and the two that end a lane of Primera de Mayo; alleys lie on sidewalks
  const { trunk, mayo } = city.avenues, id = (c, r) => (ground[r * W + c] & 0xffff) - 1;
  const station = (c, r) => r === trunk.y + 2 && id(c, r) === 1 && layer("transit").objects.some((o) => prop(o, "gate") && c * 32 >= o.x - 32 && c * 32 <= o.x + o.width) && [-2, -1, 1, 2].every((k) => id(c, r + k) === 0);
  const middle_ = (c, r) => station(c, r) || (r === trunk.y + 2 && c >= trunk.x && c < trunk.x + trunk.w && id(c, r) === 1 && [-2, -1, 1, 2].every((k) => id(c, r + k) === 3)) || (c === mayo.x + 1 && id(c, r) === 3 && ground[r * W + c] > 0x7fffffff);
  const named = new Set(roads.flatMap((o) => cells(rect(o)).map(String)));
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) assert.equal(named.has(`${c},${r}`), road(c, r) || middle_(c, r), `road ${c},${r}`);
  for (const o of alleys) for (const [c, r] of cells(rect(o))) assert.ok(walk(c, r), `${o.name} ${c},${r}`);
  // one name, one alley: its pieces hang together, and no base name is used twice; La Candelaria's straight streets go on across the drive, and Fontibón's over Carrera 23, on the same line
  const byName = Map.groupBy(alleys, (o) => o.name);
  for (const [name, list] of byName) {
    if (list.length > 1 && [["x", "width"], ["y", "height"]].some((ks) => ks.every((k) => list.every((o) => o[k] === list[0][k]))) && list.every((o) => Math.min(o.width, o.height) === 96)) continue;
    const todo = new Set(list.flatMap((o) => cells(rect(o)).map(String))), seen = [[...todo][0]];
    todo.delete(seen[0]);
    for (const k of seen) {
      const [c, r] = k.split(",").map(Number);
      for (const n of [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]].map(String)) if (todo.delete(n)) seen.push(n);
    }
    assert.equal(todo.size, 0, `two alleys called ${name}`);
  }
  assert.equal(new Set([...byName.keys()].map((n) => n.replace(/^\S+ /, ""))).size, byName.size);
  const paths = props.filter((o) => o.type === "path"), paseos = streets.filter((o) => o.type === "paseo");
  assert.deepEqual(paseos.map((o) => o.polyline), paths.map((o) => o.polyline));
  assert.equal(new Set(paseos.map((o) => o.name)).size, paseos.length);

  // one door per old-city building with a sidewalk side, on a sidewalk cell next to it
  const key = (b) => `${b.x},${b.y},${b.w},${b.h}`, older = (o) => !city.fontibon.fresh.has(o); // Fontibón's: fontibon.test.mjs
  const beside = (b) => [...range(b.x, b.x + b.w).flatMap((c) => [[c, b.y - 1], [c, b.y + b.h]]), ...range(b.y, b.y + b.h).flatMap((r) => [[b.x - 1, r], [b.x + b.w, r]])];
  const buildings = new Map([...city.lots, ...layer("civic").objects.filter((o) => prop(o, "part") === "main" && older(o)).map(rect), ...layer("shops").objects.filter((o) => o.type !== "pump" && o.x < (CX + 165) * 32 && o.y > CY * 32 && older(o)).map(rect)].map((b) => [key(b), b]));
  const fronts = doors.map((o) => ({ o, x: prop(o, "x0") / 32, y: prop(o, "y0") / 32, w: prop(o, "w") / 32, h: prop(o, "h") / 32 }));
  assert.deepEqual(fronts.filter((d) => older(d.o)).map(key).sort(), [...buildings.values()].filter((b) => beside(b).some(([c, r]) => walk(c, r))).map(key).sort());
  for (const d of fronts) {
    const [c, r] = [Math.floor(d.o.x / 32), Math.floor(d.o.y / 32)], f = prop(d.o, "face");
    assert.ok(walk(c, r), `door ${c},${r}`);
    if (prop(d.o, "use") === "congress") { assert.equal(c, d.x - 2, "past its columns"); continue; }
    assert.ok(f === "n" ? r === d.y - 1 : f === "s" ? r === d.y + d.h : f === "w" ? c === d.x - 1 : c === d.x + d.w, `door side ${c},${r}`);
  }

  // plates
  const lots = [...houses.map((o) => ({ ...rect(o), plate: prop(o, "plate"), px: [o.x / 32, (o.x + o.width) / 32], py: [o.y / 32, (o.y + o.height) / 32] })),
    ...fronts.map((d) => ({ ...d, plate: prop(d.o, "plate"), px: [d.o.x / 32, d.o.x / 32], py: [d.o.y / 32, d.o.y / 32] }))];
  assert.ok(lots.every((l) => l.plate), "no plate");
  assert.equal(new Set(lots.map((l) => l.plate)).size, lots.length, "plates repeat");
  assert.equal(new Set(Object.keys(platesOf(tmj))).size, lots.length, "two plates at one point");
  const middle = streets.filter((o) => ["diagonal", "transversal"].includes(o.type)).map((o) => ({ name: o.name, ...rect(o) }));
  let gone = 0;
  for (const [i, p] of middle.entries()) { // distance from the street's start to each piece's, and which way it runs
    const prev = middle[i - 1]?.name === p.name ? middle[i - 1] : null;
    if (!prev) gone = 0;
    const flat = p.w >= p.h, next = middle[i + 1];
    // the start is the end shared with the piece before (for the first one, the end not shared with the next)
    Object.assign(p, { along: gone, back: prev ? (flat ? prev.x >= p.x + p.w - 2 : prev.y >= p.y + p.h - 2) : (flat ? next.x <= p.x : next.y <= p.y) });
    gone += Math.max(p.w, p.h) - 2;
  }
  // the avenues round the city and round Chicó count as the next number on their side; Chicó's top and bottom as the carreras outside the joining ones
  const ringCross = (name, b) => (name === "Avenida Primera de Mayo" ? 9 : name === "Avenida Chicó" ? (b.w > b.h ? (b.y < CY + 60 ? 11 : 15) : (b.x < 80 ? 22 : 19)) : b.w > b.h ? 9 : b.x < CX + 84 ? 18 : 9);
  const crossings = roads.filter((o) => prop(o, "number") || ["Avenida Circunvalar", "Avenida Chicó", "Avenida Primera de Mayo"].includes(o.name)).map((o) => ({ n: prop(o, "number") ?? ringCross(o.name, rect(o)), ...rect(o) }));
  for (const q of crossings.filter((o) => o.x >= mayo.x && o.y < trunk.y && o.h > o.w)) Object.assign(q, { x: mayo.x, w: 2 }); // metres count from the ring's side as it was before Primera de Mayo made it wider
  const off = (m, [a, b], from, sign) => { const [p, q] = [(a - from) * sign * 3, (b - from) * sign * 3].sort((x, y) => x - y); return Math.max(0, p - m, m - q); };
  let far = 0;
  for (const l of lots) {
    const m = /^(.+) # (?:([7-9]|1\d|2[0-2])-(\d\d+)|(\d+))$/.exec(l.plate);
    assert.ok(m, l.plate);
    const [, name, cross, metres, along] = m;
    const mine = streets.filter((o) => o.name === name).map(rect);
    assert.ok(mine.length, l.plate);
    const type = streets.find((o) => o.name === name).type;
    assert.equal(ALONG.includes(type), !!along, l.plate);
    const gap = (b) => Math.hypot(Math.max(b.x - l.x - l.w, l.x - b.x - b.w, 0), Math.max(b.y - l.y - l.h, l.y - b.y - b.h, 0));
    // parity: even on the lower side of a left-right stretch (the west) and left of an up-down one (the north)
    const by = mine.filter((b) => gap(b) <= Math.min(...mine.map(gap)) + 2); // the stretches it may be on
    const sides = by.map((b) => (b.w >= b.h && (b.w > 1 || b.h === 1) ? l.y + l.h / 2 > b.y + b.h / 2 : l.x + l.w / 2 < b.x + b.w / 2));
    assert.ok(sides.includes(Number(along ?? metres) % 2 === 0), `parity ${l.plate} at ${l.x},${l.y}`);
    let d;
    if (cross) d = Math.min(...by.flatMap((b) => crossings.filter((q) => q.n === Number(cross) && (q.w > q.h) !== (b.w > b.h)).map((q) => {
      const eastWest = b.w > b.h, span = eastWest ? l.px : l.py, lo = eastWest ? q.x : q.y, hi = lo + (eastWest ? q.w : q.h);
      return Math.min(off(Number(metres), span, hi, 1), off(Number(metres), span, lo, -1));
    })));
    else if (type === "diagonal" || type === "transversal") d = Math.min(...middle.filter((p) => p.name === name).map((p) => {
      const flat = p.w >= p.h, len = Math.max(p.w, p.h) - 2, start = (flat ? p.x : p.y) + (p.back ? len : 0) - p.along * (p.back ? -1 : 1) + 1; // +1: the corner is the middle of its 2x2
      return off(Number(along), flat ? l.px : l.py, start, p.back ? -1 : 1);
    }));
    else { const run = mine[0]; d = run.w >= run.h ? off(Number(along), l.px, run.x, 1) : off(Number(along), l.py, run.y, 1); if (Number(along) <= 1) d = 0; }
    if (d > 3) far++;
  }
  assert.ok(far <= city.moved, `${far} plates off their distance, ${city.moved} moved`);

  // the street a plate names is the one before the painted door: the alley or road nearest to the cell one steps out on
  const owners = new Map();
  for (const o of [...roads, ...alleys]) for (const [c, r] of cells(rect(o))) (owners.get(r * W + c) ?? owners.set(r * W + c, new Set()).get(r * W + c)).add(o.name);
  const nearest = (c, r) => { for (let d = 0; ; d++) { const s = new Set(); for (let y = r - d; y <= r + d; y++) for (let x = c - d; x <= c + d; x++) for (const n of owners.get(y * W + x) ?? []) s.add(n); if (s.size) return s; } };
  const open = (c, r) => !built(c, r) && id(c, r) !== 4, tread = (c, r) => open(c, r) && [1, 2, 5].includes(id(c, r));
  const step = (o) => { // straight ahead over the front garden, else by a short way round; null where a neighbour's wall shuts the door
    const b = rect(o), f = prop(o, "front"), dx = f === "e" ? 1 : f === "w" ? -1 : 0, dy = dx ? 0 : f === "n" ? -1 : 1;
    const c0 = dx ? (dx < 0 ? b.x - 1 : b.x + b.w) : Math.floor(b.x + b.w / (prop(o, "garage") ? 4 : 2)), r0 = dx ? Math.floor(b.y + b.h / 2) : dy < 0 ? b.y - 1 : b.y + b.h;
    for (let k = 0; k < 5 && open(c0 + k * dx, r0 + k * dy); k++) if (tread(c0 + k * dx, r0 + k * dy)) return [c0 + k * dx, r0 + k * dy];
    let ring = open(c0, r0) ? [[c0, r0]] : [];
    for (let k = 0, been = new Set(); k < 6 && ring.length; k++) {
      const hit = ring.find(([c, r]) => tread(c, r));
      if (hit) return hit;
      ring = ring.flatMap(([c, r]) => [[c + dx, r + dy], [c - 1, r], [c + 1, r], [c - dx, r - dy], ...(dx ? [[c, r - 1], [c, r + 1]] : [])]).filter(([c, r]) => open(c, r) && !been.has(`${c},${r}`) && been.add(`${c},${r}`));
    }
    return null;
  };
  const wrong = [...houses.map((o) => [prop(o, "plate"), step(o)]), ...doors.map((o) => [prop(o, "plate"), [Math.floor(o.x / 32), Math.floor(o.y / 32)]])]
    .filter(([plate, at]) => at && !nearest(...at).has(plate.split(" # ")[0])).map(([plate, at]) => `${plate} at ${at}`);
  assert.deepEqual(wrong, [], "plates of another street");

  // signs
  const signs = props.filter((o) => o.type === "sign");
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const grow = (b, m) => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });
  const others = [
    ...props.filter((o) => o.point && PROP_BOX[o.type] && prop(o, "z") === undefined).map((o) => ({ x: o.x - PROP_BOX[o.type].w / 2, y: o.y - PROP_BOX[o.type].h / 2, w: PROP_BOX[o.type].w, h: PROP_BOX[o.type].h })),
    ...[...props.filter((o) => o.type === "wall" || o.type === "booth"), ...layer("shops").objects.filter((o) => o.type === "pump")].map((o) => ({ x: o.x, y: o.y, w: o.width, h: o.height })),
  ];
  const art = (o) => signArt(o.x, o.y, prop(o, "lines").split("|"));
  // the traffic lights' heads, built as main.js does
  const map = await loadTiled("city.tmj", { loadJson: async (u) => u === "city.tmj" ? tmj : city.tsj, loadImage: async () => null });
  const atlas = { roof: [], houseWalls: [], houseRoofs: [], patios: { tile: {}, earth: {}, soil: {}, asphalt: {}, sidewalk: {}, grass: {} }, colonial: { ink: { base: [], wood: [] }, teja: {} }, civic: { signs: {} }, disc: {}, court: {}, signs: {}, wall: [], covers: { cobble: {}, slab: {} }, props: {}, awnings: {}, signLine: (line) => ({ w: plateWidth(line) }) };
  const scene = houseScene(map.objects, atlas, PROPS, { tile: 32, floorH: 32 });
  const pumps = pumpCells(map.objects, 32), tiles = map.layers.filter((L) => L.type === "tilelayer");
  const grid = solidGrid(W, H, 32, (c, r) => pumps.has(`${c},${r}`) || tiles.some((L) => { const g = map.tileAt(L.name, c, r); return g?.properties.solid === true && g.id !== 4; }), [...scene.solids, ...scene.water]);
  const heads = buildSignals(buildLanes(W, H, laneRoad(map), busways(map)), W, H, (c, r) => map.tileAt("ground", c, r)?.id === 3).junctions.flatMap((J) => {
    const cs = J.cells.map((k) => k.c), rs = J.cells.map((k) => k.r);
    return J.approaches.map((a) => {
      const h = headCorner(Math.min(...cs) * 32, Math.min(...rs) * 32, (Math.max(...cs) + 1) * 32, (Math.max(...rs) + 1) * 32, a.dir, 24, 32, (c, r) => gid(c, r) === 1 && !isSolidCell(grid, c, r));
      return { x: h.x - 10, y: h.y - 10, w: 24, h: 24 }; // the head and, south-east, its shadow
    });
  });
  assert.ok(heads.length > 100);
  // as drawn, lower than the room the map keeps: clear of the lights (their black boxes, 20 wide); two reach over the tip of a park lamp or tree
  const plates = scene.decals.filter((d) => d.z === 16.5).map((d) => ({ x: d.x0, y: d.y0, w: d.x1 - d.x0, h: d.y1 - d.y0 }));
  assert.equal(plates.length, signs.flatMap((o) => prop(o, "lines").split("|")).length);
  assert.deepEqual(plates.filter((b) => heads.some((h) => hit({ ...h, w: 20, h: 20 }, b))), []);
  assert.ok(plates.filter((b) => others.some((q) => hit(q, b))).length <= 2);
  const lines = new Set();
  for (const [i, o] of signs.entries()) {
    const at = `sign ${o.x},${o.y} ${prop(o, "lines")}`, text = prop(o, "lines").split("|"), { plate, post } = art(o);
    const alley = text.length === 1 && streets.some((s) => ["callejon", "escalera"].includes(s.type) && prop(s, "short") === text[0]);
    const [sc, sr] = [Math.floor(o.x / 32), Math.floor(o.y / 32)];
    assert.ok(walk(sc, sr) || (alley && !built(sc, sr) && (gid(sc, sr) === 6 || gid(sc, sr) === 7)), at);
    assert.ok(!others.some((b) => hit(b, plate) || hit(b, post)), `${at} covers a prop`);
    for (const [c, r] of cells({ x: post.x / 32, y: post.y / 32, w: post.w / 32, h: post.h / 32 })) assert.ok(!built(c, r), `${at} post in a wall`);
    assert.ok(!heads.some((h) => hit(grow(h, 4), plate)), `${at} under a traffic light`);
    for (const [c, r] of cells({ x: plate.x / 32, y: plate.y / 32, w: plate.w / 32, h: plate.h / 32 })) assert.ok(!road(c, r), `${at} over the road at ${c},${r}`);
    for (let r = sr - 3; r <= sr + 2; r++) for (let c = sc - 3; c <= sc + 3; c++) {
      if (built(c, r)) assert.ok(!hit(grow(plate, 6), { x: c * 32, y: r * 32, w: 32, h: 32 }), `${at} by the roof at ${c},${r}`);
    }
    assert.ok(!signs.slice(i + 1).some((q) => [art(q).plate, art(q).post].some((b) => hit(b, plate) || hit(b, post))), `${at} on another`);
    assert.ok(text.length <= 2 && text.every((t) => /^[A-Z0-9 ]{1,12}$/.test(t)), at);
    text.forEach((t) => lines.add(t));
    const near = (b) => Math.max(b.x * 32 - o.x, o.x - (b.x + b.w) * 32) < 256 && Math.max(b.y * 32 - o.y, o.y - (b.y + b.h) * 32) < 256;
    if (text.length === 2) {
      const [a, b] = text.map((t) => roads.filter((s) => prop(s, "short") === t).map(rect).filter(near));
      assert.ok(a.some((p) => b.some((q) => p.x <= q.x + q.w && q.x <= p.x + p.w && p.y <= q.y + q.h && q.y <= p.y + p.h)), `${at} streets do not meet there`);
    } else {
      const start = { "DEL LAGO": "DG LAGO", "DE LA LOMA": "TV LOMA" }[text[0]] ?? text[0];
      assert.ok(streets.some((s) => s.type !== "paseo" && prop(s, "short") === start && Math.hypot(Math.max(s.x - o.x, o.x - s.x - s.width, 0), Math.max(s.y - o.y, o.y - s.y - s.height, 0)) < 64), `${at} not by its street`);
    }
  }
  // the sign atlas has room for all of them, painted in the map's order as the game does; plates only as wide as their line, so more than the 36 the widest would allow
  const { signLine } = paintAtlas({ canvas: {}, drawImage() {}, fillRect() {} }, 1024, 2048, 2048);
  for (const o of signs) for (const line of prop(o, "lines").split("|")) assert.doesNotThrow(() => signLine(line), `${lines.size} distinct lines`);
});

for (const seed of [7, 8]) test(`neighbourhoods tile the map and draw nothing (seed ${seed})`, async () => {
  const city = makeCity(seed), { tmj } = city;
  const at = tmj.layers.findIndex((l) => l.name === "barrios"), rects = tmj.layers[at].objects, west = rects.filter((o) => o.name === "Fontibón"), barrios = rects.slice(west.length); // after it only the later layers
  // Fontibón's lie over the others, first in the layer: every reader takes the first one with a cell
  assert.ok(west.length && barrios.every((o) => !west.includes(o)) && west.every((o) => prop(o, "estrato") === 3 && prop(o, "afueras") === true));
  assert.deepEqual(tmj.layers.slice(at + 1).map((l) => l.name), ["park", "transit", "fontibon"]);
  assert.deepEqual(barrios.map((o) => [o.type, o.name, o.x / 32, o.y / 32, o.width / 32, o.height / 32, prop(o, "estrato"), prop(o, "afueras")]),
    BARRIOS.map((b) => ["barrio", b.name, ...b.rect, b.estrato, b.afueras]));
  // the owner's choice, one estrato and side of town per name
  assert.deepEqual(Object.fromEntries(BARRIOS.map((b) => [b.name, [b.estrato, b.afueras]])), { "Chicó": [6, true], "Chapinero": [4, false], Centro: [3, false], Restrepo: [2, false], "San Cristóbal": [1, true], "La Candelaria": [3, false] });
  assert.ok(barrios[0].id > Math.max(...tmj.layers.slice(2, at).flatMap((l) => l.objects.filter((o) => !city.fontibon.fresh.has(o) && !["stall", "streetlamp", "streetlantern", "parked"].includes(o.type)).map((o) => o.id))));
  const inside = (b, x, y) => x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height;
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) assert.equal(barrios.filter((b) => inside(b, c * 32, r * 32)).length, 1, `${c},${r}`);
  for (const [i, a] of west.entries()) for (const b of west.slice(i + 1)) assert.ok(!inside(a, b.x, b.y) && !inside(b, a.x, a.y));
  const of = (x, y) => barrios.filter((b) => inside(b, x, y)).map((b) => b.name).join();
  const border = tmj.layers.find((l) => l.name === "streets").objects.find((o) => o.name === "Calle 16").x / 32; // doors stand beside it, never on it
  const count = {};
  for (const o of tmj.layers.filter((l) => l.name === "houses" || l.name === "doors").flatMap((l) => l.objects).filter((o) => !city.fontibon.fresh.has(o))) {
    assert.ok(!west.some((b) => inside(b, o.x, o.y)));
    const hits = barrios.filter((b) => inside(b, o.x + (o.width ?? 0) / 2, o.y + (o.height ?? 0) / 2)), col = o.x / 32, row = o.y / 32;
    assert.equal(hits.length, 1, `${col},${row}`);
    const n = of(o.x + (o.width ?? 0) / 2, o.y + (o.height ?? 0) / 2);
    assert.equal(n, row < 58 && col >= 200 && col < 301 ? "La Candelaria" : col >= CX + 165 ? "San Cristóbal" : col < 166 ? "Chicó" : col >= CX + 107 ? "Restrepo" : col > border ? "Centro" : "Chapinero", `${col},${row}`);
    count[n] = (count[n] ?? 0) + 1;
  }
  // the three house zones by their own shapes: the hillside's small ones, the suburb's detached ones, the barrio's rows
  assert.ok(count["San Cristóbal"] >= 230 && count["Chicó"] >= 50 && count.Restrepo > 100 && count["Chapinero"] > 30 && count.Centro > 60 && count["La Candelaria"] >= 110, JSON.stringify(count));
  const map = await loadTiled("city.tmj", { loadJson: async (u) => u === "city.tmj" ? tmj : city.tsj, loadImage: async () => null });
  const scene = houseScene(map.objects.filter((o) => o.layer === "barrios"), {}, PROPS, { tile: 32, floorH: 32 });
  assert.deepEqual([scene.boxes, scene.decals, scene.gables, scene.solids, scene.water], [[], [], [], [], []]);
});
