// Fontibón (tools/fontibon.mjs): what is in it, its streets, doors and junctions, the traffic round them, and that nothing else changed.
// KINO_SIM_FULL=1 also prints the numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { loadTiled } from "../game/kit/tiled.mjs";
import { KIND } from "../game/citizens.mjs";
import { buildLanes, busways, DIR, laneRoad } from "../game/lanes.mjs";
import { createParked } from "../game/parked.mjs";
import { createPlaces } from "../game/places.mjs";
import { buildSignals } from "../game/signals.mjs";
import { stationScene } from "../game/stations.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { makeCity, PROP_BOX } from "../tools/make_city.mjs";
import { sectorsOf, standIn, walkKindsOf } from "../tools/settle_people.mjs";
import { cellsOf } from "../tools/stalls.mjs";
import { beforeFontibon } from "./pieces.mjs";

const T = 32, FULL = !!process.env.KINO_SIM_FULL, PLANTS = ["tree", "tree-small", "pine", "palm", "bush", "rock"], AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]];
// The lamps and parked cars the owner's side let go for the junctions.
const LET_GO = { 7: [8581, 8774, 9022, 9023, 9046], 8: [8485, 8682, 8921] };
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const art = (o) => { const { w, h } = PROP_BOX[o.type]; return { x: o.x - w / 2, y: o.y - h / 2, w, h }; };

// how deep two bodies are in each other (separating axes); 0 or less: apart
function depth(a, b) {
  let min = Infinity;
  for (const [nx, ny] of [[a.hx, a.hy], [-a.hy, a.hx], [b.hx, b.hy], [-b.hy, b.hx]]) {
    const reach = ({ hx, hy, vehicle: v }) => (v.length * Math.abs(hx * nx + hy * ny) + v.width * Math.abs(hx * ny - hy * nx)) / 2;
    min = Math.min(min, reach(a) + reach(b) - Math.abs((b.x - a.x) * nx + (b.y - a.y) * ny));
  }
  return min;
}

async function read(city) {
  const { tmj, tsj } = city, map = await loadTiled("city.tmj", { loadJson: async (u) => (u === "city.tmj" ? tmj : tsj), loadImage: async () => null });
  const { cols: W, rows: H, objects } = map, id = (c, r) => map.tileAt("ground", c, r)?.id, kinds = walkKindsOf(map), lanes = buildLanes(W, H, laneRoad(map), busways(map)), signals = buildSignals(lanes, W, H, (c, r) => id(c, r) === 3);
  return { map, W, H, objects, id, kinds, lanes, signals, places: createPlaces(map, { kinds }), of: (...types) => objects.filter((o) => types.includes(o.type)) };
}

for (const seed of [7, 8]) {
  const city = makeCity(seed), { fontibon: site } = city, is = await read(city), was = await read(beforeFontibon(city));
  const { W, map, objects, id, kinds, lanes, signals, places } = is, { calle20, calle16, dorado, row } = site.junction, { area } = site;
  const walk = (c, r) => kinds[r * W + c] === KIND.WALK, open = (i) => kinds[i] === KIND.WALK || kinds[i] === KIND.CROSS, built = (c, r) => !!map.tileAt("buildings", c, r);
  const far = (from) => { const d = new Map([[from, 0]]); for (const [i, n] of d) for (const j of [i - 1, i + 1, i - W, i + W]) if (open(j) && !d.has(j)) d.set(j, n + 1); return d; };
  const mine = objects.filter((o) => [...site.fresh].some((q) => q.id === o.id)), homes = places.homes.filter((h) => h.zone === "fontibon"), lane = mine.filter((o) => o.type === "callejon" && !/^Plaza/.test(o.name));
  const spawn = map.properties.spawnRow * W + map.properties.spawnCol, reached = far(spawn);

  test(`homes: rows of houses of 1 to 3 floors and small blocks, all their doors reached (seed ${seed})`, () => {
    assert.ok(homes.length >= 60 && homes.length <= 75, `${homes.length}`);
    const n = (kind, floors) => homes.filter((h) => h.kind === kind && h.floors === floors).length;
    if (FULL) console.log(`seed ${seed}: ${homes.length} homes`, [1, 2, 3, 4, 5].map((f) => `${f} floors: ${n("house", f)} houses, ${n("flat", f)} blocks`).join("; "));
    assert.ok(n("house", 1) && n("house", 2) && n("house", 3) && n("flat", 4) >= 5 && homes.every((h) => h.floors <= 5));
    for (const h of homes) assert.ok(reached.has(h.r * W + h.c), `${h.plate} is cut off`);
    for (const o of mine.filter((q) => q.type === "door")) assert.ok(reached.has(Math.floor(o.y / T) * W + Math.floor(o.x / T)) && walk(Math.floor(o.x / T), Math.floor(o.y / T)), o.properties.plate);
    // no home of 3 floors or more on the south side of a street, over which it would lean
    for (const o of mine.filter((q) => q.type === "house" && q.properties.front === "n")) assert.ok(o.properties.floors <= 2, `${o.properties.plate}`);
    const plates = objects.flatMap((o) => (o.properties.plate ? [o.properties.plate] : []));
    assert.equal(new Set(plates).size, plates.length, "plates repeat");
    assert.equal(mine.filter((o) => ["house", "door"].includes(o.type) && !/ # /.test(o.properties.plate)).length, 0);
  });

  test(`those below Carrera 23 walk to line K (seed ${seed})`, () => {
    const stations = objects.filter((o) => o.type === "stop" && ["Calle 20", "Calle 16"].includes(o.name)), ways = stations.map((o) => far(Math.floor(o.y / T) * W + Math.floor(o.x / T)));
    assert.equal(ways.length, 2);
    const cells = homes.filter((h) => h.r >= row).map((h) => Math.min(...ways.map((d) => d.get(h.r * W + h.c)))).sort((a, b) => a - b);
    if (FULL) console.log(`seed ${seed}: ${cells.length} homes, ${cells[cells.length >> 1]} cells on foot in the middle, ${cells.at(-1)} at most, ${cells.filter((n) => n <= 40).length} within 40`);
    assert.ok(cells.length >= 50 && cells[cells.length >> 1] <= 50 && cells.at(-1) <= 75, `${cells[cells.length >> 1]}, ${cells.at(-1)}`);
  });

  test(`the streets for people: straight, three wide, clear, open at both ends (seed ${seed})`, () => {
    assert.ok(lane.length === 13);
    for (const o of lane) {
      const [x, y, w, h] = [o.x, o.y, o.w, o.h].map((v) => v / T), flat = w > h;
      assert.ok(Math.min(w, h) === 3 || h === 1, o.name);
      for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) assert.ok(id(c, r) === 1 && walk(c, r) && reached.has(r * W + c), `${o.name} ${c},${r}`);
      for (const end of [0, 1]) {
        const last = flat ? Array.from({ length: h }, (_, k) => [end ? x + w - 1 : x, y + k]) : Array.from({ length: w }, (_, k) => [x + k, end ? y + h - 1 : y]);
        assert.ok(last.some(([c, r]) => AROUND.some(([dx, dy]) => (c + dx < x || c + dx >= x + w || r + dy < y || r + dy >= y + h) && open((r + dy) * W + c + dx))), `${o.name} is a dead end`);
      }
    }
    // the three that go down go on over Carrera 23
    for (const o of lane.filter((q) => q.h > q.w && q.y / T < row)) for (const r of [row, row + 1]) for (const k of [1, 2]) assert.equal(id(o.x / T + k, r), 3, `${o.name}: no crosswalk`);
  });

  test(`plaza, warehouses, hotel, shops, stalls, and where all of it stands (seed ${seed})`, () => {
    const count = (type) => mine.filter((o) => o.type === type).length;
    for (const [type, n] of [["warehouse", 4], ["hotel", 1], ["fountain", 1], ["kiosk", 1], ["bench", 8], ["lamp", 8], ["stall", 3], ["tree", 12], ["clothesline", 15], ["tank", 8], ["dish", 6], ["bike", 6], ["pot", 12], ["corrientazo", 3], ["panaderia", 2], ["tienda", 3], ["drogueria", 1], ["sign", 3]]) assert.ok(count(type) >= n, `${type} ${count(type)}`);
    for (const o of mine.filter((q) => q.type === "warehouse" || q.type === "hotel")) {
      const door = mine.find((d) => d.type === "door" && d.properties.name === o.name);
      assert.deepEqual([door.properties.use, door.properties.x0, door.properties.y0, o.properties.part], [o.type, o.x, o.y, "main"]);
    }
    const [hotel] = mine.filter((o) => o.type === "hotel");
    assert.deepEqual([hotel.properties.floors, places.find("hotel", hotel.x, hotel.y)?.name.es], [4, "el Hotel Fontibón"]);
    const [plaza] = objects.filter((o) => o.name === "Plaza de Fontibón");
    assert.equal(places.near(plaza.x + 9 * T, plaza.y + 8 * T)[0].name.es, "la Plaza de Fontibón");
    for (const s of mine.filter((o) => o.type === "stall")) assert.ok(places.workplaces().some((p) => p.key === `stall ${s.x},${s.y}` && p.sells === s.properties.sells && p.buyers.length === 3 && p.zone === "fontibon"));
    // art clear of each other, of buildings and of the asphalt; what is solid on no pavement
    const points = objects.filter((o) => o.point && PROP_BOX[o.type] && o.properties.z === undefined && o.x > (calle20 - 6) * T && o.x < (dorado + 8) * T && o.y > (area.y - 3) * T && o.y < (area.y + area.h + 3) * T), own = new Set(mine);
    for (const o of points.filter((q) => own.has(q))) {
      const b = art(o), s = PROP_BOX[o.type].solid;
      for (const q of points) if (q !== o && !(["bike", "pot"].includes(o.type) && o.type === q.type)) assert.ok(!hit(b, art(q)), `${o.type} ${o.x / T},${o.y / T} on a ${q.type}`);
      if (o.type !== "parked") for (const [c, r] of cellsOf(b)) assert.ok(!built(c, r) && (o.type === "streetlamp" || ![0, 3].includes(id(c, r))), `${o.type} over ${c},${r}`);
      if (s && o.type !== "parked") for (const [c, r] of cellsOf({ x: o.x + s[0], y: o.y + s[1], w: s[2], h: s[3] })) assert.notEqual(id(c, r), 1, `${o.type} blocks ${c},${r}`);
    }
    const { decals, solids } = stationScene(mine, standIn, { tile: T });
    assert.ok(decals.length > 100 && !solids.length, "the names in letters");
  });

  test(`Carrera 23: a T, a crossing and a T, each arm with its crosswalk, no left turn over Calle 16, every lane joined to the rest (seed ${seed})`, () => {
    const { nodes } = lanes, at = (c) => signals.junctions.find((j) => j.cells.some((k) => k.c === c && k.r === row));
    for (const [c, arms] of [[calle20, 3], [calle16, 4], [dorado, 3]]) {
      const j = at(c);
      assert.equal(j?.approaches.length, arms, `${c}`);
      for (const a of j.approaches) {
        const n = nodes[a.stopNodes[0]], [dx, dy] = DIR[n.dir];
        for (const k of [1, 2]) assert.equal(id(n.c + dx * k, n.r + dy * k), 3, `arm ${n.dir} of ${c}`);
        if (arms === 4) for (const s of a.stopNodes) assert.ok(!(signals.exitOf(nodes[s].next[0], 3) >= 0), "a left turn at a crossing");
      }
    }
    assert.equal(signals.junctions.length, was.signals.junctions.length + 3);
    // El Dorado's median opens there, green on both sides of it with room to pass a stopped car
    const grass = objects.filter((o) => o.type === "cover" && o.properties.surface === "grass" && o.x === (dorado + 1) * T && o.y >= (area.y - 2) * T && o.y < 220 * T), stand = objects.filter((o) => o.point && PROP_BOX[o.type]?.solid && Math.floor(o.x / T) === dorado + 1).map(art);
    assert.equal(grass.length, 2);
    for (const o of grass) {
      assert.ok(o.y >= (row + 4) * T || o.y + o.h <= (row - 2) * T);
      let run = 0, most = 0; for (let y = o.y; y < o.y + o.h; y += T) { run = stand.some((b) => hit(b, { x: o.x, y, w: T, h: T })) ? 0 : run + 1; most = Math.max(most, run); }
      assert.ok(most >= 5, `${most} cells free`); // and the junction beyond
    }
    const inside = new Set(signals.junctions.flatMap((j) => j.cells.map((k) => k.r * W + k.c))), cell = (i) => nodes[i].r * W + nodes[i].c;
    const links = nodes.map((n, i) => (inside.has(cell(i)) ? [] : n.next.flatMap((m) => (inside.has(cell(m)) ? [0, 1, 3].map((k) => signals.exitOf(m, k)).filter((x) => x >= 0) : [m])))), back = nodes.map(() => []);
    links.forEach((l, i) => l.forEach((m) => back[m].push(i)));
    const flood = (l) => { const got = new Set([nodes.findIndex((n, i) => n.r === row && !inside.has(cell(i)) && n.c > calle16 + 4 && n.c < dorado - 4)]); for (const i of got) for (const m of l[i]) got.add(m); return got; }, [on, from] = [flood(links), flood(back)];
    for (const [i, n] of nodes.entries()) if (!inside.has(cell(i)) && n.c >= calle20 && n.c < dorado + 3 && n.r > area.y - 6 && n.r < area.y + area.h) assert.ok(on.has(i) && from.has(i), `${n.c},${n.r}`);
  });

  test(`the traffic round it flows as before (seed ${seed})`, () => {
    const drive = ({ objects: list, lanes: l, signals: s }, n) => {
      const m = { moving: 0, frames: 0, longest: 0, overlaps: 0, red: 0, breaker: 0, on23: 0, shutIn: 0 }, STEP = 1000 / 60, count = 34;
      const spots = [[calle16, row], [170, row], [calle20, row], [dorado, row]].map(([c, r]) => [(c + 1) * T, (r + 1) * T]);
      for (const [k, [x, y]] of spots.entries()) {
        const tr = createTraffic({ lanes: l, tile: T, vehicles: VEHICLES, count, seed: n * 10 + k, signals: s }), wait = new Float64Array(count);
        tr.setParked(createParked(list, VEHICLES).list);
        for (let t = STEP; t < 100000; t += STEP) {
          tr.update(STEP, x, y, 1500, 1100, t);
          for (const [i, c] of tr.cars.entries()) {
            if (!c.placed) { wait[i] = 0; continue; }
            m.frames++; if (c.speed > 20) { m.moving++; wait[i] = 0; } else m.longest = Math.max(m.longest, wait[i] += STEP);
            if (Math.floor(c.y / T) - row >>> 0 < 2 && c.x > (calle20 + 3) * T && c.x < dorado * T) { m.on23++; if (c.vehicle.kind === "heavy" && c.hx < 0 && c.x < calle16 * T) m.shutIn++; } // that way it only leads to Calle 20's parked cars, which no truck gets past
          }
          if (Math.round(t / STEP) % 6 === 0) for (const [i, a] of tr.cars.entries()) for (const b of tr.cars.slice(i + 1)) if (a.placed && b.placed && Math.abs(a.x - b.x) < 90 && Math.abs(a.y - b.y) < 90 && depth(a, b) > 2) m.overlaps++;
        }
        m.red += tr.stats.redEntries; m.breaker += tr.stats.breakerFires;
      }
      return { ...m, share: m.moving / m.frames };
    };
    const runs = [1, 2, 3].map((n) => [drive(was, n), drive(is, n)]), mean = (k) => runs.reduce((n, r) => n + r[k].share, 0) / runs.length;
    if (FULL) console.log(`seed ${seed}: moving ${mean(0).toFixed(3)} -> ${mean(1).toFixed(3)}, longest wait ${runs.map((r) => r.map((m) => Math.round(m.longest / 1000)).join(" -> ")).join(", ")} s, car-frames on Carrera 23 ${runs.map((r) => r[1].on23)}`);
    for (const [, m] of runs) assert.deepEqual([m.red, m.breaker, m.overlaps, m.shutIn], [0, 0, 0, 0]);
    assert.ok(runs.every(([, m]) => m.on23 > 1000), "nobody drives on it");
    assert.ok(mean(1) > mean(0) - 0.06 && runs.every(([, m]) => m.longest < 75000), `${mean(0)} -> ${mean(1)}, ${runs.map(([, m]) => m.longest)}`);
  });

  test(`a neighbourhood of its own, and nobody else's changed (seed ${seed})`, () => {
    const rects = objects.filter((o) => o.type === "barrio"), zone = places.zoneAt((area.x + 20) * T, (area.y + 5) * T);
    assert.deepEqual([rects[0].name, zone.key, zone.stratum, zone.outskirts], ["Fontibón", "fontibon", 3, true]);
    for (const h of was.places.homes) assert.equal(places.zoneAt(h.x, h.y).key, was.places.zoneAt(h.x, h.y).key, h.plate);
    // where people are seen is told by their sector's corner
    const now = new Map(sectorsOf(map, kinds, places).map((s) => [`${s.sx},${s.sy}`, s.zone]));
    for (const s of sectorsOf(was.map, was.kinds, was.places)) assert.equal(now.get(`${s.sx},${s.sy}`), s.zone, `sector ${s.sx},${s.sy}`);
    for (const s of was.of("stall")) assert.equal(places.zoneAt(s.x, s.y).key, was.places.zoneAt(s.x, s.y).key);
    for (const o of mine.filter((q) => ["house", "door"].includes(q.type))) assert.equal(places.zoneAt(o.x, o.y).key, "fontibon", o.properties.plate);
  });

  test(`only its site changed, and its numbers come after all others (seed ${seed})`, () => {
    const ids = objects.map((o) => o.id), old = was.objects.map((o) => o.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(Math.min(...mine.map((o) => o.id)) > Math.max(...old) && city.tmj.nextobjectid > Math.max(...ids));
    const gone = was.objects.filter((o) => !ids.includes(o.id));
    assert.deepEqual(gone.filter((o) => !PLANTS.includes(o.type)).map((o) => o.id).sort(), LET_GO[seed]);
    for (const o of gone) assert.ok(o.x > (calle20 - 3) * T && o.x < (dorado + 6) * T && o.y > (area.y - 2) * T && o.y < 221 * T, `${o.type} ${o.x / T},${o.y / T}`);
    // the cells: its land, and by the three streets only round the junctions
    for (const i of [...site.cells.keys(), ...site.built.keys()]) {
      const c = i % W, r = Math.floor(i / W), land = c > calle20 + 2 && c < dorado - 2 && c !== calle16 - 1 && c !== calle16 && c !== calle16 + 1 && c !== calle16 + 2;
      assert.ok(land ? r >= area.y && r < area.y + area.h : c >= calle20 - 2 && c <= dorado + 4 && r >= row - 2 && r <= row + 3, `${c},${r}`);
    }
    if (seed === 7) assert.equal(createHash("sha256").update(JSON.stringify(beforeFontibon(city).tmj)).digest("hex"), "b63947ba107f3bebec7f9d6e3d80d2035b60a856fffbed1c490b622ec29e10ac");
  });
}
