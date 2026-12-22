import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { avenuesOn, composed, makeCity, PROP_BOX, towersOn } from "../tools/make_city.mjs";
import { QUARTER, SITE } from "../tools/candelaria.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { CANVAS } from "../tools/layout.mjs";

const { W, H } = CANVAS, SEAM = 57; // the first of the two rows shared with the city's top street
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
const prop = (o, k) => o.properties.find((p) => p.name === k)?.value;
const within = (b, c, r) => c >= b.x && c < b.x + b.w && r >= b.y && r < b.y + b.h;
const cellsOf = (b) => range(Math.floor(b.y), Math.ceil(b.y + b.h)).flatMap((r) => range(Math.floor(b.x), Math.ceil(b.x + b.w)).map((c) => [c, r]));
const rect = (o) => ({ x: o.x / 32, y: o.y / 32, w: o.width / 32, h: o.height / 32 });
const patio = (o) => { const [x, y, w, h] = prop(o, "court").split(",").map(Number); return { x, y, w, h }; };
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const SIDES = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
const quarter = { x: QUARTER[0], y: QUARTER[1], w: QUARTER[2], h: QUARTER[3] };

function read(seed) {
  const city = makeCity(seed), layer = (name) => city.tmj.layers.find((l) => l.name === name);
  const ground = layer("ground").data, bld = layer("buildings").data;
  const id = (c, r) => (ground[r * W + c] & 0xffff) - 1, floors = (c, r) => (bld[r * W + c] ? (bld[r * W + c] - 9) % 8 + 1 : 0);
  const here = (list) => list.filter((o) => within(quarter, o.x / 32, o.y / 32) && o.y < SEAM * 32);
  return { city, id, floors, ground, bld, walk: (c, r) => id(c, r) === 1 && !floors(c, r), layer, props: here(layer("props").objects), houses: here(layer("houses").objects), shops: here(layer("shops").objects), doors: here(layer("doors").objects), civic: here(layer("civic").objects), streets: layer("streets").objects };
}

for (const seed of [7, 8]) {
  const m = read(seed), { id, floors, walk, props, houses, civic } = m, of = (t) => props.filter((o) => o.type === t);
  const plaza = cellsOf(QUARTER_PLAZA()); // its cells
  function QUARTER_PLAZA() { const o = m.streets.find((s) => s.name === "Plaza de Bolívar"); return { x: o.x / 32, y: o.y / 32, w: o.width / 32, h: SEAM - o.y / 32 }; }

  test(`La Candelaria: houses wall to wall, patios, shops and public buildings (seed ${seed})`, () => {
    assert.ok(houses.length >= 110 && houses.length <= 140, `houses ${houses.length}`);
    const grand = houses.filter((o) => prop(o, "roof") === "court"), halls = civic.filter((o) => prop(o, "court"));
    assert.ok(grand.length >= 12 && halls.length === 2, `court houses ${grand.length}, ${halls.length}`);
    for (const o of [...grand, ...halls]) {
      const b = rect(o), p = patio(o), at = `court ${b.x},${b.y}`;
      assert.ok(p.w >= 2 && p.w <= 4 && p.h >= 2 && p.h <= 3, at);
      assert.ok(p.x - b.x >= 2 && p.y - b.y >= 2 && b.x + b.w - p.x - p.w >= 2 && b.y + b.h - p.y - p.h >= 2, `${at} rooms all round`);
      for (const [c, r] of cellsOf(p)) assert.ok(!floors(c, r) && id(c, r) === 7, `${at} patio ${c},${r}`);
    }
    // a building cell is exactly one house's or public building's, patios left out
    const owner = new Map();
    for (const o of [...houses, ...civic.filter((q) => prop(q, "floors"))]) for (const [c, r] of cellsOf(rect(o))) {
      if (prop(o, "court") && within(patio(o), c, r)) continue;
      assert.ok(!owner.has(`${c},${r}`), `two on ${c},${r}`);
      owner.set(`${c},${r}`, o);
      assert.equal(floors(c, r), prop(o, "floors"), `floors ${c},${r}`);
    }
    for (const [c, r] of cellsOf({ ...quarter, y: 1, h: SEAM - 1 })) assert.equal(!!floors(c, r), owner.has(`${c},${r}`), `building ${c},${r}`);
    let joined = 0;
    const tight = (c, r) => walk(c, r) && [[1, 0], [0, 1]].some(([dx, dy]) => [1, -1].every((k) => ![0, 1, 3, 5].includes(id(c + k * dx, r + k * dy)) || floors(c + k * dx, r + k * dy)));
    for (const o of houses) {
      const b = rect(o), at = `house ${b.x},${b.y}`, [dx, dy] = SIDES[prop(o, "front")];
      assert.equal(prop(o, "style"), "colonial");
      assert.ok(Math.min(b.w, b.h) >= 2 && prop(o, "color") >= 0 && prop(o, "color") <= 7 && ["gable", "court"].includes(prop(o, "roof")) && [1, 2].includes(prop(o, "floors")), at);
      assert.equal(typeof prop(o, "balcony"), "boolean");
      if (prop(o, "balcony")) assert.equal(prop(o, "floors"), 2, at);
      // the door is in the middle of the front, half a unit in from a cell's edge at most
      for (const e of [-0.1, 0.1]) {
        const c = Math.floor(dx ? (dx < 0 ? b.x - 1 : b.x + b.w) : b.x + b.w / 2 + e), r = Math.floor(dy ? (dy < 0 ? b.y - 1 : b.y + b.h) : b.y + b.h / 2 + e);
        assert.ok(walk(c, r), `${at} door at ${c},${r}`);
      }
      const round = Object.entries(SIDES).flatMap(([f, [x, y]]) => (x ? range(b.y, b.y + b.h).map((r) => [f === "w" ? b.x - 1 : b.x + b.w, r]) : range(b.x, b.x + b.w).map((c) => [c, f === "n" ? b.y - 1 : b.y + b.h])));
      if (round.some(([c, r]) => tight(c, r))) assert.equal(prop(o, "floors"), 1, `${at} is tall by a narrow lane`);
      if (round.some(([c, r]) => floors(c, r))) joined++;
    }
    assert.ok(joined > houses.length * 0.85, `only ${joined} houses touch a neighbour`);
    const tall = houses.filter((o) => prop(o, "floors") === 2);
    assert.ok(tall.length >= 35 && tall.filter((o) => prop(o, "balcony")).length > tall.length / 2, `two floors ${tall.length}`);

    assert.ok(m.shops.length >= 6 && m.shops.length <= 8);
    for (const s of m.shops) {
      assert.ok(houses.some((h) => ["x", "y", "width", "height"].every((k) => h[k] === s[k]) && prop(h, "floors") === prop(s, "floors")), `shop ${s.x / 32},${s.y / 32}`);
      const b = rect(s);
      for (const f of prop(s, "faces")) for (const [c, r] of cellsOf(b)) { const x = c + SIDES[f][0], y = r + SIDES[f][1]; assert.ok(within(b, x, y) || walk(x, y), `face ${f} of ${b.x},${b.y}`); }
    }

    const parts = (use) => civic.filter((o) => o.type === use).map((o) => prop(o, "part")).sort();
    assert.deepEqual([...new Set(civic.map((o) => o.type))].sort(), ["church", "city-hall", "congress", "library", "museum"]);
    assert.deepEqual([parts("church"), parts("congress"), parts("city-hall")], [["main", "tower", "tower"], ["columns", "main"], ["main"]]);
    assert.equal(prop(civic.find((o) => o.type === "city-hall"), "balcony"), true);
    assert.deepEqual(m.doors.map((o) => prop(o, "use")).sort(), ["church", "city-hall", "congress", "library", "museum"]);
    for (const d of m.doors) {
      const o = civic.find((q) => q.type === prop(d, "use") && prop(q, "part") === "main");
      assert.deepEqual([prop(d, "name"), prop(d, "face"), prop(d, "x0"), prop(d, "y0"), prop(d, "w"), prop(d, "h")], [o.name, prop(o, "front"), o.x, o.y, o.width, o.height]);
      assert.ok(prop(d, "plate") && walk(Math.floor(d.x / 32), Math.floor(d.y / 32)), o.name);
    }
    // cathedral above the plaza, congress on its right, city hall on its left, all on its edge
    const [x0, y0] = plaza[0], x1 = plaza.at(-1)[0] + 1, main = (use) => rect(civic.find((o) => o.type === use && ["main", "columns"].includes(prop(o, "part")) && (use !== "congress" || prop(o, "part") === "columns")));
    assert.equal(main("church").y + main("church").h, y0); assert.equal(main("congress").x, x1); assert.equal(main("city-hall").x + main("city-hall").w, x0);
  });

  test(`La Candelaria: cobbles and slabs exactly on its streets, lanes and squares (seed ${seed})`, () => {
    const covers = of("cover"), on = new Map();
    for (const o of covers) {
      assert.ok(["cobble", "slab"].includes(prop(o, "surface")) && [o.x, o.y, o.width, o.height].every((v) => v % 32 === 0));
      for (const k of cellsOf(rect(o)).map(String)) { assert.ok(!on.has(k), `two covers on ${k}`); on.set(k, prop(o, "surface")); }
    }
    let recess = 0;
    for (const [c, r] of cellsOf({ ...quarter, h: SEAM })) {
      const g = id(c, r), s = on.get(`${c},${r}`), at = `${c},${r} is ${g}, ${s}`;
      if (floors(c, r) || [2, 3, 4, 6].includes(g)) assert.equal(s, undefined, at); // a crosswalk's stripes stay in sight
      else if (g === 0) assert.equal(s, "cobble", at);
      else if (g === 7) { if (s) recess++; } else assert.ok(s, at);
    }
    // a recess: one cell off a lane for a lantern
    assert.ok(recess >= 15 && recess <= 40, `recesses ${recess}`);
    assert.equal([...on.keys()].filter((k) => !within({ ...quarter, h: SEAM }, ...k.split(",").map(Number))).length, 0);
  });

  test(`Plaza de Bolívar: the biggest open space, free in the middle but for the statue (seed ${seed})`, () => {
    const p = QUARTER_PLAZA();
    assert.ok(p.w >= 26 && p.h >= 20, `${p.w} x ${p.h}`);
    for (const [c, r] of plaza) assert.ok(!floors(c, r) && [1, 5].includes(id(c, r)), `${c},${r}`);
    for (let c = p.x; c < p.x + p.w; c++) assert.ok(walk(c, SEAM), `open to the street at ${c}`);
    const [base] = of("statue-base"), b = rect(base), statue = of("statue");
    assert.deepEqual([b.w, b.h, b.x + 1.5, b.y + 1.5], [3, 3, p.x + p.w / 2, p.y + p.h / 2]);
    assert.ok(statue.length === 1 && within(b, statue[0].x / 32, statue[0].y / 32));
    const middle = { x: p.x + 5, y: p.y + 4, w: p.w - 10, h: p.h - 8 }, inside = props.filter((o) => o.point && within(p, o.x / 32, o.y / 32));
    for (const o of inside) if (within(middle, o.x / 32, o.y / 32)) assert.ok(["statue", "pigeons"].includes(o.type), `${o.type} in the middle`);
    const n = (t) => inside.filter((o) => o.type === t).length;
    assert.ok(n("pigeons") >= 15 && n("lantern") >= 14 && n("crafts") >= 3 && n("cart") >= 2 && n("easel") >= 2, "its things");
    assert.ok(of("flag").length >= 3);
  });

  test(`La Candelaria: one drive with no junction inside, and every lane, square and gap open to people and to Kino (seed ${seed})`, async () => {
    const map = await loadTiled("city.tmj", { loadJson: async (u) => (u === "city.tmj" ? m.city.tmj : m.city.tsj), loadImage: async () => null });
    const lanes = buildLanes(W, H, laneRoad(map)), signals = buildSignals(lanes, W, H, (c, r) => id(c, r) === 3);
    assert.ok(lanes.nodes.filter((n) => n.r < SEAM).length > 200);
    assert.ok(signals.junctions.every((j) => j.cells.every((k) => k.r > SEAM)), "no lights in the quarter");
    for (const n of lanes.nodes) if (n.r < SEAM) assert.ok(within(quarter, n.c, n.r));

    const open = (c, r) => !floors(c, r) && [1, 2, 3, 5].includes(id(c, r)), seen = new Set(), go = (c, r) => { if (c >= 0 && r >= 0 && c < W && r < H && open(c, r)) seen.add(r * W + c); };
    go(...["spawnCol", "spawnRow"].map((k) => m.city.tmj.properties.find((p) => p.name === k).value));
    for (const i of seen) for (const [dx, dy] of Object.values(SIDES)) go(i % W + dx, Math.floor(i / W) + dy);
    for (const [c, r] of cellsOf(quarter)) if (open(c, r)) assert.ok(seen.has(r * W + c), `walkable pocket ${c},${r}`);
    // lanes are one or two cells wide
    const lane = m.streets.filter((o) => o.type === "callejon" && /^Calle /.test(o.name));
    assert.ok(new Set(lane.map((o) => o.name)).size >= 30);
    const cells = new Set(lane.flatMap((o) => cellsOf(rect(o)).map(String)));
    for (const k of cells) { const [c, r] = k.split(",").map(Number); assert.ok(walk(c, r) && !cellsOf({ x: c, y: r, w: 3, h: 3 }).every((q) => cells.has(String(q))), `lane ${k}`); }
    assert.ok([...cells].filter((k) => { const [c, r] = k.split(",").map(Number); return [[1, 0], [0, 1]].some(([dx, dy]) => [1, -1].every((s) => !cells.has(`${c + s * dx},${r + s * dy}`))); }).length > cells.size / 3, "narrow lanes");

    // Kino's 8 x 8 box in 2 u steps, against walls, buildings and solid parts
    const S = 2, x0 = quarter.x * 32, cw = quarter.w * 32 / S, ch = (SEAM + 1) * 32 / S, blocked = new Uint8Array(cw * ch), reached = new Uint8Array(cw * ch), todo = [];
    const block = (b) => { for (let y = Math.max(0, Math.floor((b.y - 4) / S) + 1); y * S < b.y + b.h + 4 && y < ch; y++) for (let x = Math.max(0, Math.floor((b.x - x0 - 4) / S) + 1); x * S < b.x - x0 + b.w + 4 && x < cw; x++) blocked[y * cw + x] = 1; };
    for (const [c, r] of cellsOf(quarter)) if (floors(c, r)) block({ x: c * 32, y: r * 32, w: 32, h: 32 });
    for (const o of props) {
      const s = o.point ? PROP_BOX[o.type]?.solid : ["wall", "statue-base"].includes(o.type) && [0, 0, o.width, o.height];
      if (s) block({ x: o.x + s[0], y: o.y + s[1], w: s[2], h: s[3] });
    }
    for (const o of civic.filter((q) => prop(q, "part") === "columns")) for (let at = 8; at <= o.height - 8; at += 24) block({ x: o.x + 13, y: o.y + at - 3, w: 6, h: 6 }); // as game/colonial.mjs draws them
    const enter = (i) => { if (!blocked[i] && !reached[i]) { reached[i] = 1; todo.push(i); } };
    for (let x = 0; x < cw; x++) enter((ch - 4) * cw + x);
    while (todo.length) { const i = todo.pop(), x = i % cw; if (x) enter(i - 1); if (x < cw - 1) enter(i + 1); if (i >= cw) enter(i - cw); if (i < cw * (ch - 1)) enter(i + cw); }
    for (const [c, r] of cellsOf({ ...quarter, h: SEAM })) {
      if (!open(c, r) && !(id(c, r) === 7 && of("cover").some((o) => within(rect(o), c, r)))) continue;
      let free = 0, got = 0;
      for (let y = r * 16; y < r * 16 + 16; y++) for (let x = (c - quarter.x) * 16; x < (c - quarter.x) * 16 + 16; x++) if (!blocked[y * cw + x]) { free++; got += reached[y * cw + x]; }
      if (within(rect(of("statue-base")[0]), c, r)) continue;
      assert.ok(free > 0 && got === free, `Kino reaches ${got} of ${free} at ${c},${r}`);
    }
  });

  test(`La Candelaria: props and walls keep their places (seed ${seed})`, () => {
    const points = props.filter((o) => o.point && PROP_BOX[o.type] && prop(o, "z") === undefined), walls = of("wall").map((o) => ({ x: o.x, y: o.y, w: o.width, h: o.height }));
    const box = (o) => { const p = PROP_BOX[o.type]; return { x: o.x - p.w / 2, y: o.y - p.h / 2, w: p.w, h: p.h }; };
    const cells = (b) => cellsOf({ x: b.x / 32, y: b.y / 32, w: b.w / 32, h: b.h / 32 });
    for (const [i, o] of points.entries()) {
      const b = box(o), s = PROP_BOX[o.type].solid, at = `${o.type} ${o.x},${o.y}`;
      for (const q of points.slice(i + 1)) assert.ok(!hit(b, box(q)), `${at} overlaps ${q.type}`);
      for (const w of walls) assert.ok(!hit(b, w), `${at} in a wall`);
      for (const [c, r] of cells(b)) assert.ok(!floors(c, r) && ![0, 3, 4].includes(id(c, r)), `${at} on ${c},${r}`);
      if (s) for (const [c, r] of cells({ x: o.x + s[0], y: o.y + s[1], w: s[2], h: s[3] })) assert.ok(floors(c, r) || ![1, 2].includes(id(c, r)), `${at} blocks ${c},${r}`);
    }
    for (const w of walls) for (const [c, r] of cells(w)) assert.ok(id(c, r) === 7 && !floors(c, r), `wall on ${c},${r}`);
    for (const [i, w] of walls.entries()) for (const q of walls.slice(i + 1)) assert.ok(!hit(w, q), `walls cross at ${w.x},${w.y}`);
    // nothing before a public door
    for (const d of m.doors) for (const o of points) assert.ok(!hit(box(o), { x: d.x - 10, y: d.y - 10, w: 20, h: 20 }), `${o.type} before ${prop(d, "name")}`);
    for (const [t, lo, hi] of [["fountain-stone", 1, 1], ["bell", 1, 1], ["well", 4, 14], ["cafe-table", 5, 8], ["crafts", 4, 8], ["easel", 3, 6], ["lantern", 40, 80], ["geraniums", 80, 220], ["tree-small", 30, 110]]) assert.ok(of(t).length >= lo && of(t).length <= hi, `${t} ${of(t).length}`);
    for (const t of ["shelter", "stop-sign", "taxi-sign", "shelter-wood", "route-map", "taxi-booth", "patrol", "patrol-moto", "airliner", "airliner-mid", "light-plane", "fire-engine", "luggage", "stairs"]) assert.equal(of(t).length, 0, t);
  });

  test(`La Candelaria changes nothing outside its site (seed ${seed})`, () => {
    const was = composed(seed), site = SITE, moved = [];
    const high = towersOn(seed, was.ground, was.bld, was.chico, was.props), avenues = avenuesOn(seed, was, high.props); // the other passes after the layout
    const mid = m.city.avenues.trunk.y + 2, station = (c, r) => r === mid && was.ground[r * W + c] === 0 && id(c, r) === 1; // tools/transit.mjs, last of all
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const i = r * W + c, same = (was.ground[i] === id(c, r) || station(c, r)) && was.bld[i] === m.bld[i] && was.flipped.has(i) === m.ground[i] > 0x7fffffff;
      if (within(site, c, r)) { if (!same && r >= SEAM) moved.push(c); } else assert.ok(same, `${c},${r}`);
    }
    assert.ok(moved.length && moved.every((c) => m.city.quarter.streets.some((s) => s.y + s.h > SEAM && c >= s.x - 1 && c <= s.x + 2)), `seam ${moved}`);
    const { city, zone, hill } = was.pieces, key = (o) => JSON.stringify([o.type, o.x, o.y, o.width, o.height, o.polyline, o.properties.filter((p) => p.name !== "plate")]);
    const have = new Set(m.city.tmj.layers.filter((l) => l.objects).flatMap((l) => l.objects.map(key)));
    const gone = [...city.shops, ...city.houses, ...city.props, ...zone.houses, ...zone.props, ...hill.shops, ...hill.houses, ...hill.props, ...was.props].filter((o) => !avenues.gone.has(o) && !have.has(key(o)));
    for (const o of gone) assert.ok(o.point && ["tree", "tree-small", "pine", "bush", "rock"].includes(o.type) && within({ x: site.x - 1, y: 0, w: site.w + 2, h: SEAM }, o.x / 32, o.y / 32), `${o.type} ${o.x / 32},${o.y / 32}`);
    assert.equal(gone.length, m.city.quarter.gone.size);
  });
}

test("the plates of before La Candelaria are the same", () => {
  const plates = JSON.parse(readFileSync(new URL("../tools/plates.json", import.meta.url)));
  // the towers came after that snapshot; their plates are pinned in city-map.test.mjs. So did the public buildings by the avenues
  const { layers } = makeCity(7).tmj, at = (name, test) => new Set(layers.find((l) => l.name === name).objects.filter(test).map((o) => `${o.x},${o.y}`));
  const towers = at("houses", (o) => prop(o, "style") === "tower"), publics = at("doors", (o) => prop(o, "use"));
  assert.equal(towers.size, 9);
  const old = Object.entries(plates).filter(([k]) => { const [x, y] = k.split(",").map(Number); return !within(quarter, x / 32, y / 32) && !towers.has(k) && !publics.has(k); }).sort();
  assert.equal(old.length, 775);
  assert.equal(createHash("sha256").update(JSON.stringify(old)).digest("hex"), "7d9771ded2277d430171836ccecde190aab4f2c49757a81ca7f3a0ce3270ffd6");
});
