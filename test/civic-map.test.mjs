// The public buildings by the avenues (La Candelaria's have candelaria.test.mjs, Fontibón's hotel and warehouses fontibon.test.mjs): layer `civic`, their doors and what stands before them (tools/civic.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeCity, PROP_BOX } from "../tools/make_city.mjs";
import { QUARTER } from "../tools/candelaria.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";

const T = 32, [QX, QY, QW, QH] = QUARTER, there = (o) => o.x < QX * 32 || o.y < QY * 32 || o.x >= (QX + QW) * 32 || o.y >= (QY + QH) * 32, prop = (o, k) => o.properties.find((p) => p.name === k)?.value;
const USES = ["police", "police-post", "hospital", "health-post", "school", "market"], PARTS = ["main", "wing", "tower", "helipad", "yard", "hall", "forecourt"];
const NAMES = { "Estación Central de Policía": "police", "Hospital Kino": "hospital", "Colegio del Centro": "school", "Plaza de Mercado": "market", "CAI Restrepo": "police-post",
  "Colegio San Cristóbal": "school", "Puesto de Salud San Cristóbal": "health-post", "CAI San Cristóbal": "police-post" };
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

for (const seed of [7, 8]) {
  const city = makeCity(seed), { tmj, avenues: { trunk, down } } = city;
  const map = await loadTiled("city.tmj", { loadJson: async (u) => (u === "city.tmj" ? tmj : city.tsj), loadImage: async () => null });
  const layer = (n) => tmj.layers.find((l) => l.name === n).objects, here = (o) => there(o) && !city.fontibon.fresh.has(o), civic = layer("civic").filter(here), doors = layer("doors").filter((o) => prop(o, "use") && here(o)), props = layer("props");
  const id = (c, r) => map.tileAt("ground", c, r)?.id, floors = (c, r) => map.tileAt("buildings", c, r)?.properties.floors;
  const cells = (o) => Array.from({ length: o.width / T * (o.height / T) }, (_, i) => [o.x / T + i % (o.width / T), o.y / T + Math.floor(i / (o.width / T))]);
  const groups = Map.groupBy(civic, (o) => o.name);
  const box = (o) => { const p = PROP_BOX[o.type]; return { x: o.x - p.w / 2, y: o.y - p.h / 2, w: p.w, h: p.h }; };

  test(`one object per part, by the contract with civic.mjs (seed ${seed})`, () => {
    // another seed may have no lot for the market or the school; the committed map has them all
    if (seed === 7) assert.deepEqual(Object.fromEntries([...groups].map(([n, l]) => [n, l[0].type]).sort()), Object.fromEntries(Object.entries(NAMES).sort()));
    else assert.ok(groups.size >= 6, [...groups.keys()].join());
    for (const o of civic) {
      const part = prop(o, "part"), n = prop(o, "floors"), open = ["yard", "hall", "forecourt"].includes(part);
      assert.ok(USES.includes(o.type) && NAMES[o.name] === o.type && PARTS.includes(part) && ["n", "s"].includes(prop(o, "front")), `${o.name} ${part}`); // civic.mjs paints doors on n and s only
      assert.ok([o.x, o.y, o.width, o.height].every((v) => v % T === 0) && o.width > 0 && o.height > 0);
      assert.equal(n === 0, open, `${o.name} ${part} ${n} floors`);
      const taller = groups.get(o.name).filter((q) => prop(q, "floors") > n);
      for (const [c, r] of cells(o)) {
        if (n && !taller.some((q) => c * T >= q.x && c * T < q.x + q.width && r * T >= q.y && r * T < q.y + q.height)) assert.equal(floors(c, r), n, `${o.name} ${c},${r}`);
        if (open) assert.equal(floors(c, r), undefined, `${o.name} ${part} ${c},${r}`);
        if (part === "hall") assert.equal(id(c, r), 5);
        if (part === "yard") assert.equal(id(c, r), 7);
      }
    }
    for (const [name, list] of groups) assert.equal(list.filter((o) => prop(o, "part") === "main").length, 1, name);
  });

  test(`one door each, with a plate, on a walkable cell before the painted one (seed ${seed})`, () => {
    assert.deepEqual(doors.map((o) => prop(o, "name")).sort(), [...groups.keys()].sort());
    for (const d of doors) {
      const m = groups.get(prop(d, "name")).find((o) => prop(o, "part") === "main"), front = prop(m, "front"), c = Math.floor(d.x / T), r = Math.floor(d.y / T);
      assert.deepEqual([prop(d, "use"), prop(d, "face"), prop(d, "x0"), prop(d, "y0"), prop(d, "w"), prop(d, "h")], [m.type, front, m.x, m.y, m.width, m.height]);
      assert.equal(r, front === "n" ? m.y / T - 1 : (m.y + m.height) / T);
      assert.ok(Math.abs(d.x - m.x - m.width / 2) <= T / 2 && id(c, r) === 1 && !floors(c, r), `door ${prop(d, "name")} ${c},${r}`);
      assert.match(prop(d, "plate"), / # /);
      for (const o of props) if (o.point && PROP_BOX[o.type]?.solid) assert.ok(!hit(box(o), { x: c * T, y: r * T, w: T, h: T }), `${o.type} before the door of ${prop(d, "name")}`);
    }
  });

  test(`the police station on the corner of El Dorado and Carrera 30 (seed ${seed})`, () => {
    const part = Object.fromEntries(groups.get("Estación Central de Policía").map((o) => [prop(o, "part"), { x: o.x / T, y: o.y / T, w: o.width / T, h: o.height / T }])), { main, tower, forecourt: yard } = part;
    const dorado = down.find((s) => s.w === 3);
    assert.deepEqual([main.w, main.h, yard.w, yard.h, tower.w, tower.h], [12, 5, 12, 3, 2, 2]);
    assert.ok(main.x - dorado.x - dorado.w <= 4 && trunk.y - yard.y - yard.h === 3, "beside the sidewalks of both");
    assert.deepEqual([tower.x, tower.y + 2], [main.x, main.y + main.h], "the tower at the corner");
    assert.equal(yard.y, main.y + main.h);
    const area = { x: yard.x * T, y: yard.y * T, w: yard.w * T, h: yard.h * T }, mine = props.filter((o) => o.point && o.x > area.x && o.x < area.x + area.w && o.y > area.y && o.y < area.y + area.h);
    const count = (t) => mine.filter((o) => o.type === t).length;
    assert.ok(count("patrol") >= 4 && count("patrol") <= 5 && count("patrol-moto") === 2 && count("lamp") >= 2);
    // the way in, two cells wide, and the corner with the flag pole are free
    const way = { x: area.x + 5 * T, y: area.y, w: 2 * T, h: area.h };
    for (const q of [way, { x: area.x, y: area.y, w: 38, h: 22 }]) assert.ok(!mine.some((o) => hit(box(o), q)));
    for (let r = yard.y; r < yard.y + yard.h; r++) for (let c = yard.x; c < yard.x + yard.w; c++) assert.equal(id(c, r), c === yard.x + 5 || c === yard.x + 6 ? 1 : 7, `forecourt ${c},${r}`);
    for (const [i, o] of mine.entries()) for (const q of mine.slice(i + 1)) assert.ok(!hit(box(o), box(q)), `${o.type} on ${q.type}`);
    assert.ok(props.some((o) => o.type === "cover" && prop(o, "surface") === "asphalt" && o.y === area.y) && props.filter((o) => o.type === "stripe" && hit({ x: o.x, y: o.y, w: o.width, h: o.height }, area)).length >= 6);
  });

  test(`the hospital: 12 cells of building and a helipad on Carrera 17, under Chapinero (seed ${seed})`, () => {
    const list = groups.get("Hospital Kino"), of = (p) => list.find((o) => prop(o, "part") === p), street = layer("streets").find((o) => o.name === "Carrera 17");
    assert.equal(of("main").width + of("wing").width, 12 * T);
    assert.deepEqual([of("main").height, of("helipad").width, of("helipad").height, prop(of("main"), "floors"), prop(of("helipad"), "floors")], [4 * T, 4 * T, 4 * T, 4, 2]);
    assert.ok(of("main").y - street.y - street.height === 2 * T && prop(of("main"), "front") === "n");
    assert.match(prop(doors.find((d) => prop(d, "use") === "hospital"), "plate"), /^Carrera 17 # /);
  });

  test(`nothing stands inside a public building or half in it (seed ${seed})`, () => {
    for (const o of props) if (o.point && PROP_BOX[o.type] && prop(o, "z") === undefined) for (const q of civic) {
      if (["yard", "hall", "forecourt"].includes(prop(q, "part"))) continue;
      assert.ok(!hit(box(o), { x: q.x, y: q.y, w: q.width, h: q.height }), `${o.type} ${o.x},${o.y} in ${q.name}`);
    }
    // the market hall and the yards can be entered
    for (const q of civic.filter((o) => ["yard", "hall"].includes(prop(o, "part")))) {
      const near = cells(q).flatMap(([c, r]) => [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]]);
      assert.ok(near.some(([c, r]) => [1, 6].includes(id(c, r)) && !floors(c, r)), `${q.name} ${prop(q, "part")} is shut in`);
    }
  });
}

test("the committed map has the layer, before the neighbourhoods", () => {
  const { layers } = JSON.parse(readFileSync(new URL("../game/assets/city.tmj", import.meta.url)));
  assert.deepEqual(layers.slice(-7).map((l) => l.name), ["doors", "civic", "barrios", "park", "transit", "fontibon", "lamps"]);
});
