// Avenida Caracas: a bus lane at each kerb and one lane for cars, one way, between them. The lane graph, the lights, who crosses
// on foot, the paint and the traffic, on the map that ships (seed 7) and another. KINO_SIM_FULL=1 also prints the numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { loadTiled } from "../game/kit/tiled.mjs";
import { createCrossing } from "../game/crossing.mjs";
import { carOverlaps } from "../game/hit.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { createParked } from "../game/parked.mjs";
import { PROPS } from "../game/props.mjs";
import { buildSignals } from "../game/signals.mjs";
import { stationScene } from "../game/stations.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { makeCity } from "../tools/make_city.mjs";

const T = 32, STEP = 16, BUS = 205;
for (const seed of [7, 8]) {
  const { tmj, tsj } = makeCity(seed), map = await loadTiled("city.tmj", { loadJson: async (u) => (u === "city.tmj" ? tmj : tsj), loadImage: async () => null });
  const { cols, rows } = map, id = (c, r) => map.tileAt("ground", c, r)?.id, isCross = (c, r) => id(c, r) === 3, ways = busways(map), [way] = ways;
  const lanes = buildLanes(cols, rows, laneRoad(map), ways), signals = buildSignals(lanes, cols, rows, isCross), { nodes } = lanes, cell = (i) => nodes[i].r * cols + nodes[i].c;
  const jOf = new Int32Array(cols * rows).fill(-1);
  signals.junctions.forEach((J, j) => J.cells.forEach((k) => { jOf[k.r * cols + k.c] = j; }));
  const north = way.y, mid = north + 1, south = north + 2, on = signals.junctions.filter((J) => J.cells.some((k) => k.r === mid && k.c >= way.x && k.c < way.x + way.w)), inner = on.filter((J) => J.buses !== undefined);
  // all of a junction, with the middle of a 3-wide calle, where no lane runs
  for (const J of on) for (const { r } of J.cells) for (let c = Math.min(...J.cells.map((k) => k.c)); c <= Math.max(...J.cells.map((k) => k.c)); c++) jOf[r * cols + c] = signals.junctions.indexOf(J);
  const stops = (J, dir) => J.approaches.find((a) => a.dir === dir).stopNodes;
  const strands = (J) => { const s = stops(J, way.dir); return [s.find((i) => !nodes[i].turns), s.find((i) => nodes[i].turns)]; };

  test(`cars have the middle row, one way; nothing else changed (seed ${seed})`, () => {
    assert.deepEqual(ways.map(({ w, h, dir }) => [w, h, dir]), [[179, 3, 3]]);
    for (const n of nodes) if (n.c >= way.x && n.c < way.x + way.w && n.r >= north && n.r <= south) {
      if (n.r !== mid) assert.ok(n.dir % 2 === 0 && jOf[n.r * cols + n.c] >= 0, `a lane in a bus lane: ${n.c},${n.r},${n.dir}`);
      else assert.ok(n.dir === way.dir || jOf[n.r * cols + n.c] >= 0, `against the one way: ${n.c},${n.dir}`);
    }
    for (let c = way.x; c < way.x + way.w; c++) assert.ok(lanes.at(c, mid, way.dir) >= 0, `no lane at ${c}`);
    const rest = (L) => L.nodes.filter((n) => n.r < north || n.r > south || n.c < way.x || n.c >= way.x + way.w).map((n) => `${n.c},${n.r},${n.dir}`).sort();
    assert.deepEqual(rest(lanes), rest(buildLanes(cols, rows, laneRoad(map))));
  });

  // The lanes nobody gets to, or away from, by what may be driven, as in signals.test.mjs; heavy vehicles never turn left at a light,
  // nor right at a 5-wide avenue. The count is from a calle south of the avenue.
  function cutOff(lanes, signals, heavy) {
    const { nodes } = lanes, inJ = new Set(signals.junctions.flatMap((J) => J.cells.map((k) => k.r * cols + k.c))), cell = (i) => nodes[i].r * cols + nodes[i].c;
    const go = (m) => (heavy ? [0, 1] : [0, 1, 3]).filter((k) => { const x = signals.exitOf(m, k); return x >= 0 && !(heavy && k === 1 && (nodes[m].wide || nodes[x].wide)); }).map((k) => signals.exitOf(m, k));
    const out = nodes.map((n, i) => (inJ.has(cell(i)) ? [] : n.next.flatMap((m) => (inJ.has(cell(m)) ? go(m) : cell(m) === cell(i) ? nodes[m].next.filter((x) => nodes[x].dir === nodes[m].dir) : [m])))), inn = nodes.map(() => []);
    out.forEach((xs, i) => xs.forEach((x) => inn[x].push(i)));
    const start = nodes.findIndex((n) => n.r === south + 6 && n.dir === 2 && n.c > way.x + 12), cut = new Set();
    for (const links of [out, inn]) {
      const seen = new Set([start]);
      for (const i of seen) for (const j of links[i]) seen.add(j);
      nodes.forEach((n, i) => { if (!inJ.has(cell(i)) && inn[i].length && !seen.has(i)) cut.add(`${n.c},${n.r},${n.dir}`); });
    }
    return { cut: [...cut].sort(), stuck: nodes.filter((n, i) => !inJ.has(cell(i)) && inn[i].length && !out[i].length).length };
  }
  test(`cars get from every lane to every other, heavy vehicles from as many as before, with no dead end (seed ${seed})`, () => {
    const was = buildLanes(cols, rows, laneRoad(map)), old = cutOff(was, buildSignals(was, cols, rows, isCross), true);
    assert.deepEqual(cutOff(lanes, signals, false), { cut: [], stuck: 0 });
    assert.deepEqual(cutOff(lanes, signals, true), old);
  });

  test(`turns: off the avenue to both sides, into it only its way, never left across who comes the other way (seed ${seed})`, () => {
    assert.deepEqual([on.length, inner.length], [11, 9]);
    for (const J of inner) {
      const entry = (i) => { while (jOf[cell(i)] < 0) i = nodes[i].next.find((m) => nodes[m].dir === nodes[i].dir); return i; };
      const can = (i) => [0, 1, 3].filter((k) => signals.exitOf(entry(i), k) >= 0), [ahead, aside] = strands(J);
      assert.deepEqual([can(ahead), can(aside)], [[0], [1, 3]]);
      assert.equal(cell(ahead), cell(aside));
      for (const dir of [0, 2]) assert.deepEqual(can(stops(J, dir)[0]), (dir + 1) % 4 === way.dir ? [0, 1] : [0]);
      // the shortest way over the bus lane: from the lane into it and out of it in the junction, one cell long
      for (const k of [1, 3]) { const x = nodes[signals.exitOf(entry(aside), k)]; assert.equal(Math.abs(x.r - mid), 2); }
    }
  });

  test(`lights: buses and who turns off never together, nor the calle and the avenue; straight on is green in both (seed ${seed})`, () => {
    for (const J of inner) {
      const [ahead, aside] = strands(J), seen = new Set(), off = (way.dir + 2) % 4;
      assert.deepEqual([J.phases.map((p) => p.green), J.cycle], [[5000, 4000, 7000], 29000]);
      for (let t = 0; t < J.cycle; t += 100) {
        const bus = [way.dir, off].map((d) => signals.greenAt(J, d, t)), turn = signals.stateOf(aside, t), calle = [0, 2].map((d) => signals.stateOf(stops(J, d)[0], t));
        const go = signals.stateOf(ahead, t), at = (t + J.offset) % J.cycle;
        assert.equal(bus[0], bus[1]);
        assert.equal(bus[0], at < 5000 ? 0 : at < 7000 ? 1 : 2);
        assert.equal(go, at < 12000 ? 0 : at < 14000 ? 1 : 2); // from the buses' green to the end of the arrows'
        assert.ok(go === 2 || calle[0] === 2);
        assert.equal(turn, signals.leftStateOf(aside, t));
        assert.equal(turn, signals.leftStateOf(ahead, t)); // what the lamp and the people read
        assert.equal(calle[0], calle[1]);
        const lit = [bus[0], turn, calle[0]].map((g, i) => (g < 2 ? i : -1)).filter((i) => i >= 0);
        assert.ok(lit.length <= 1, `at ${t}: ${lit}`);
        lit.forEach((i) => seen.add(i));
        for (const d of [way.dir, off]) { const n = signals.nextGreen(J, d, t); assert.ok(n >= t && n - t < J.cycle && signals.greenAt(J, d, n) === 0 && (n === t || signals.greenAt(J, d, n - 1) === 2)); }
      }
      assert.equal(seen.size, 3);
      // A bus that waits for the green (1.5 s of it: LAG in transit.mjs), speeds up at 60 to 170 and is across before the red.
      const c = J.cells.map((k) => k.c), over = (Math.max(...c) - Math.min(...c) + 5) * T + 4 + BUS, top = 170 / 60;
      assert.ok(1.5 + top + (over - 170 * top / 2) / 170 < 7);
    }
    for (const J of on) if (!inner.includes(J)) assert.ok([1, 3].every((d) => d === way.dir || signals.greenAt(J, d, 0) === 2) && J.phases.length === 2);
  });

  test(`on foot: every crosswalk of the avenue has its time, and none while a bus may come (seed ${seed})`, () => {
    const crossing = createCrossing({ lanes, signals, cols, rows, isCross });
    for (const J of inner) for (const c of [Math.min(...J.cells.map((k) => k.c)) - 1, Math.max(...J.cells.map((k) => k.c)) + 1]) {
      let free = 0;
      for (let t = 0; t < J.cycle; t += 100) {
        const safe = [north, mid, south].map((r) => crossing.safe(c, r, [], t));
        assert.ok(safe[0] === safe[1] && safe[1] === safe[2], "one strip");
        if (!safe[0]) continue;
        free += 100;
        for (let k = 0; k <= 3500; k += 100) assert.equal(Math.min(signals.greenAt(J, way.dir, t + k), signals.stateOf(strands(J)[0], t + k)), 2, "three cells take the slowest 3.2 s");
      }
      assert.ok(free >= 5000, `${free} ms at ${c}`);
    }
  });

  test(`the paint: red with a dashed edge, not on crosswalks nor junctions; nothing stands on the avenue (seed ${seed})`, () => {
    const ink = new Proxy({}, { get: (_, k) => k }), { decals, boxes, solids } = stationScene(map.objects.filter((o) => o.type === "busway"), { colonial: { ink } }, { tile: T, ground: id });
    const red = decals.filter((d) => d.uv === "busway"), dashes = decals.filter((d) => d.uv === "yellow");
    assert.deepEqual([boxes.length, solids.length, red.length], [0, 0, dashes.length]);
    const want = [];
    for (const r of [north, south]) for (let c = way.x; c < way.x + way.w; c++) if (!isCross(c, r) && jOf[r * cols + c] < 0) want.push(`${c},${r}`);
    assert.deepEqual(red.map((d) => `${d.x0 / T},${d.y0 / T}`).sort(), want.sort());
    for (const d of dashes) assert.ok(d.y1 === mid * T || d.y0 === south * T, "on the inner edge");
    const parked = createParked(map.objects, VEHICLES).list, box = { x: way.x * T, y: north * T, w: way.w * T, h: 3 * T };
    assert.ok(parked.length && !parked.some((p) => carOverlaps({ ...p, hx: Math.sin(p.angle), hy: -Math.cos(p.angle) }, box)));
    // the lamps on the lower pavement lean over it, their feet do not stand on it
    const standing = map.objects.filter((o) => o.point && o.x > box.x && o.x < box.x + box.w && o.y > box.y && o.y < box.y + box.h);
    assert.ok(standing.every((o) => o.type === "streetlamp" && o.y + PROPS.streetlamp.h / 2 - 8 >= box.y + box.h), standing.map((o) => o.type).join());
  });

  // the bus lanes between the crosswalks, where the buses wait behind their line
  const free = [];
  for (const r of [north, south]) for (let c = way.x; c < way.x + way.w; c++) if (!isCross(c, r) && jOf[r * cols + c] < 0) { const q = free.at(-1); if (q && q.y === r * T && q.x + q.w === c * T) q.w += T; else free.push({ x: c * T, y: r * T, w: T, h: T }); }
  function drive({ lanes, signals }, count, kept) {
    const { nodes } = lanes, parked = createParked(map.objects, VEHICLES), tr = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count, seed, signals });
    tr.setParked(parked.list);
    const m = { frames: 0, moving: 0, all: 0, allMoving: 0, longest: 0, off: 0, into: 0 }, wait = new Float64Array(count), was = new Int8Array(count).fill(-1), ms = 10 * 60000;
    for (let t = 0; t < ms; t += STEP) {
      const x = (on[Math.floor(t / ms * on.length)].cells[0].c + 0.5) * T;
      tr.update(STEP, x, (mid + 0.5) * T, 1100, 700, t + STEP);
      for (let i = 0; i < count; i++) {
        const c = tr.cars[i], along = c.placed ? nodes[c.to].oneWay ? 1 : 0 : -1;
        if (was[i] === 1 && along === 0) m.off++; else if (was[i] === 0 && along === 1) m.into++;
        was[i] = along;
        if (!c.placed) { wait[i] = 0; continue; }
        const goes = c.speed > 20;
        m.all++; if (goes) { m.allMoving++; wait[i] = 0; } else wait[i] += STEP;
        if (c.x < way.x * T || c.x > (way.x + way.w) * T || c.y < (north - 2) * T || c.y > (south + 3) * T) continue;
        if (kept) for (const q of free) assert.ok(!carOverlaps(c, q), `${c.vehicle.id} in a bus lane at ${(c.x / T).toFixed(2)},${(c.y / T).toFixed(2)}`);
        if (c.y < north * T || c.y > (south + 1) * T) continue;
        m.frames++; if (goes) m.moving++; else m.longest = Math.max(m.longest, wait[i]);
      }
    }
    assert.deepEqual(tr.stats, { breakerFires: 0, redEntries: 0 });
    return { ...m, avenue: m.moving / m.frames, city: m.allMoving / m.all };
  }
  for (const count of [20, 40]) test(`${count} cars, 10 min along the avenue: none in a bus lane but to cross it at a junction; they get on (seed ${seed})`, () => {
    const two = buildLanes(cols, rows, laneRoad(map)), old = drive({ lanes: two, signals: buildSignals(two, cols, rows, isCross) }, count, false), m = drive({ lanes, signals }, count, true);
    if (process.env.KINO_SIM_FULL) console.log(`seed ${seed} cars ${count}`, JSON.stringify(old), JSON.stringify(m));
    assert.ok(m.off > 10 && m.into > 10, `turned off ${m.off}, into ${m.into}`);
    assert.ok(m.longest < 29000 + 10000, `longest stop on it ${m.longest}`);
    // One lane where there were two, so seeds differ a lot: over eight or twelve it is as it was with 20 cars, and up to 0.04 less with 40.
    assert.ok(m.avenue > old.avenue - 0.15 && m.city > old.city - 0.05, `moving ${m.avenue.toFixed(3)} on it, it was ${old.avenue.toFixed(3)}; all round ${m.city.toFixed(3)}, ${old.city.toFixed(3)}`);
  });
}
