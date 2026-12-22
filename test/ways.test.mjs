import test from "node:test";
import assert from "node:assert/strict";
import { KIND, hash } from "../game/citizens.mjs";
import { BUS_FROM, avenueCorners, createWays, lawnOf, stopsOf, waitsOf } from "../game/ways.mjs";
import { createPlaces } from "../game/places.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";
import { kerbOf } from "./kerb.mjs";

const { SOLID, ROAD, WALK, CROSS, WATER } = KIND, T = 32;
// A map from rows of "#" solid, "." road, "w" walk, "," lawn, "X" crosswalk.
function town(rows, options) {
  const cols = rows[0].length, kinds = Uint8Array.from(rows.join(""), (ch) => ({ "#": SOLID, ".": ROAD, w: WALK, ",": WALK, X: CROSS, "~": WATER })[ch]);
  return { cols, rows: rows.length, kinds, ways: createWays({ cols, rows: rows.length, kinds, lawn: (c, r) => rows[r][c] === ",", ...options }) };
}
const at = (c, r) => ({ x: c * T + 9, y: r * T + 20 }); // anywhere in the cell
const points = (way, cols) => way.cells.map((i) => [i % cols, Math.floor(i / cols)]);
// Every cell of a way, one after another, as somebody walking it finds them; on a crosswalk they go straight on.
function walked({ ways, cols, rows, kinds }, way) {
  const cells = [way.cells[0]];
  for (;;) {
    const last = cells.at(-1), next = kinds[last] === CROSS && cells.length > 1 ? 2 * last - cells.at(-2) : ways.nextCell(way, last);
    if (next === cells.at(-1)) return cells;
    assert.ok(next >= 0 && cells.length <= cols * rows, "lost on their own way");
    cells.push(next);
  }
}
// People's rules: one cell at a time in the four directions, on people's ground, straight over crosswalks and never ending on one.
function fair(world, way) {
  const { cols, kinds } = world, cells = walked(world, way);
  assert.equal(cells.at(-1), way.cells.at(-1));
  assert.equal((cells.length - 1) * T, way.length);
  cells.forEach((i, k) => {
    assert.ok(kinds[i] === WALK || kinds[i] === CROSS, `cell ${i % cols},${Math.floor(i / cols)} is not people's ground`);
    if (!k) return;
    const step = i - cells[k - 1];
    assert.ok(step === cols || step === -cols || (Math.abs(step) === 1 && Math.floor(i / cols) === Math.floor(cells[k - 1] / cols)), "a jump");
  });
  assert.notEqual(kinds[cells.at(-1)], CROSS);
  return cells;
}
// Cells from `start` to every other by plain breadth-first search, turning anywhere; -1 where nobody gets.
function flood({ cols, kinds }, start) {
  const far = new Int32Array(kinds.length).fill(-1), queue = [start];
  far[start] = 0;
  for (const i of queue) for (const j of [i - cols, i + cols, i % cols ? i - 1 : -1, (i + 1) % cols ? i + 1 : -1]) {
    if (j >= 0 && j < far.length && far[j] < 0 && (kinds[j] === WALK || kinds[j] === CROSS)) { far[j] = far[i] + 1; queue.push(j); }
  }
  return far;
}

test("a way is its corners and its length", () => {
  const world = town(["wwwwww", "w####w", "w####w"]);
  const way = world.ways.wayBetween(at(0, 2), at(5, 2));
  assert.deepEqual(points(way, 6), [[0, 2], [0, 0], [5, 0], [5, 2]]);
  assert.equal(way.length, 9 * T);
  assert.deepEqual(points(world.ways.wayBetween(at(4, 0), at(1, 0)), 6), [[4, 0], [1, 0]], "between two doors of one front");
  assert.deepEqual(world.ways.wayBetween(at(3, 0), at(3, 0)), { cells: [3], length: 0 });
});

test("over the street only by the crosswalk, straight across, and never by one that leads nowhere", () => {
  const world = town(["wwwwwwwwww", "..X....XX.", "..X....XX.", "wwwww.wwww", "#########w", ".X.....XX.", "##########"]);
  assert.deepEqual(points(world.ways.wayBetween(at(0, 0), at(0, 3)), 10), [[0, 0], [2, 0], [2, 3], [0, 3]]);
  fair(world, world.ways.wayBetween(at(0, 3), at(9, 3)));
  assert.equal(world.ways.wayBetween(at(0, 3), at(9, 3)).length, 15 * T);
  assert.equal(world.ways.wayBetween(at(0, 0), at(2, 1)), null, "nobody ends on a crosswalk");
});

test("where there is no way the answer is null, at once", () => {
  const { ways } = town(["www#www", "www#www", ".......", "wwXXwww"]);
  assert.equal(ways.wayBetween(at(0, 0), at(5, 0)), null);
  assert.equal(ways.wayBetween(at(0, 3), at(5, 3)).length, 5 * T);
  for (const p of [at(3, 0), at(0, 2), at(-1, 0), at(0, 9), at(7, 0), { x: NaN, y: 5 }]) {
    assert.equal(ways.wayBetween(p, at(0, 0)), null);
    assert.equal(ways.wayBetween(at(0, 0), p), null);
  }
});

test("over a plaza with one corner, not zigzagging, whoever they are", () => {
  const world = town(Array.from({ length: 12 }, () => "w".repeat(14)));
  for (let who = 0; who < 40; who++) {
    const way = world.ways.wayBetween(at(1, 1), at(12, 9), who);
    assert.equal(way.length, 19 * T);
    assert.ok(way.cells.length <= 4, `${way.cells.length - 2} corners`);
  }
});

test("round the lawn or by the path across it", () => {
  const world = town(["wwwwwww", "w,,w,,w", "w,,w,,w", "w,,w,,w", "wwwwwww"]);
  for (let who = 0; who < 40; who++) {
    for (const i of fair(world, world.ways.wayBetween(at(0, 0), at(6, 4), who))) assert.ok(i % 7 % 3 === 0 || Math.floor(i / 7) % 4 === 0, "over the lawn");
  }
  assert.ok(world.ways.wayBetween(at(1, 2), at(5, 2)), "who is on it gets off");
});

test("of two ways as long, the one with no street to cross", () => {
  const world = town(["wwXww", "w#.#w", "wwwww"]);
  for (let who = 0; who < 40; who++) assert.deepEqual(points(world.ways.wayBetween(at(0, 1), at(4, 1), who), 5), [[0, 1], [0, 2], [4, 2], [4, 1]]);
});

test("people do not all walk on the same line, and each always on their own", () => {
  const world = town(["w".repeat(30), "w".repeat(30)]), again = town(["w".repeat(30), "w".repeat(30)]);
  const lines = [0, 0];
  for (let who = 0; who < 60; who++) {
    const way = world.ways.wayBetween(at(0, 0), at(29, 1), who), cells = fair(world, way);
    lines[Math.floor(cells[15] / 30)]++;
    assert.deepEqual(again.ways.wayBetween(at(0, 0), at(29, 1), who), way);
  }
  assert.ok(Math.min(...lines) > 12, `${lines}`);
});

test("on any map: a way exactly when there is one, and by the rules", () => {
  let s = 7;
  const random = (n) => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; return (s >>> 8) % n; };
  let found = 0, rides = 0;
  for (let k = 0; k < 400; k++) {
    const world = town(Array.from({ length: 9 }, () => Array.from({ length: 11 }, () => "wwwww,XX#.."[random(11)]).join("")), { stops: Array.from({ length: 8 }, () => at(random(11), random(9))) });
    const { cols, kinds, ways } = world, open = [...kinds.keys()].filter((i) => kinds[i] === WALK), b = open[random(open.length)];
    const on = [...kinds.keys()].filter((i) => kinds[i] === CROSS), a = k % 4 || !on.length ? open[random(open.length)] : on[random(on.length)]; // some start in mid-street
    // the cells one gets to, over crosswalks only straight and to the far side
    const reached = new Set([a]);
    for (const i of reached) for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let c = i % cols + dc, r = Math.floor(i / cols) + dr;
      const kind = () => c >= 0 && r >= 0 && c < cols && r < 9 ? kinds[r * cols + c] : SOLID;
      while (kind() === CROSS) { c += dc; r += dr; }
      if (kind() === WALK) reached.add(r * cols + c);
    }
    const way = ways.wayBetween(at(a % cols, Math.floor(a / cols)), at(b % cols, Math.floor(b / cols)), k);
    assert.equal(way !== null, reached.has(b), `map ${k}`);
    if (way) { found++; assert.equal(way.cells[0], a); assert.equal(way.cells.at(-1), b); fair(world, way); }
    const trip = ways.tripBetween(at(a % cols, Math.floor(a / cols)), at(b % cols, Math.floor(b / cols)), k);
    if (way) assert.deepEqual(trip, { first: way, ride: 0, last: null });
    else if (trip) { rides++; assert.ok(trip.ride > 0); fair(world, trip.first); fair(world, trip.last); }
  }
  assert.ok(found > 200 && rides > 20, `${found} ${rides}`);
});

test("where somebody is after so much of their way, facing on", () => {
  const { ways } = town(["www", "w##", "w##"]), way = ways.wayBetween(at(0, 2), at(2, 0)), out = { x: 0, y: 0, dir: 0 };
  const spots = [[NaN, 16, 80, 4], [undefined, 16, 80, 4], [-5, 16, 80, 4], [0, 16, 80, 4], [40, 16, 40, 4], [64, 16, 16, 2], [80, 32, 16, 2], [128, 80, 16, 2], [9999, 80, 16, 2]];
  for (const [distance, x, y, dir] of spots) {
    assert.equal(ways.alongWay(way, distance, out), out);
    assert.deepEqual(out, { x, y, dir }, `${distance}`);
  }
  assert.deepEqual(ways.alongWay(ways.wayBetween(at(0, 2), at(0, 2)), 10), { x: 16, y: 80, dir: 0 });
});

test("how far along a cell is, and back onto the way from beside it", () => {
  const { ways } = town(["wwwww", "wwwww", "w###w", "w###w"]), way = { cells: [15, 0, 4, 19], length: 10 * T };
  assert.deepEqual([15, 10, 0, 2, 4, 9, 19].map((i) => ways.distanceAt(way, i) / T), [0, 1, 3, 5, 7, 8, 10]);
  assert.equal(ways.distanceAt(way, 7), -1);
  assert.equal(ways.nextCell(way, 0), 1);
  assert.equal(ways.nextCell(way, 19), 19, "there");
  assert.equal(ways.nextCell(way, 7), 2);
  assert.equal(ways.nextCell(way, 8), 9, "of two cells beside them the one further on");
  assert.equal(ways.nextCell({ cells: [0, 1], length: T }, 13), -1, "lost: they ask for a new way");
  assert.equal(town(["www", ".X.", ".X.", "www"]).ways.nextCell({ cells: [1, 10], length: 3 * T }, 3), -1, "nobody steps onto a crosswalk from its side");
});

test("who was left on a crosswalk goes on from there", () => {
  const { ways } = town(["www", ".X.", ".X.", "www"]);
  assert.deepEqual(ways.wayBetween(at(1, 1), at(0, 3)), { cells: [4, 10, 9], length: 3 * T });
});

test("far away by bus: on foot to the nearest stop, and from the one nearest to where they go", () => {
  const long = 200, { ways } = town(["w".repeat(long)], { stops: [at(10, 0), at(90, 0), at(180, 0), at(-3, 0)] });
  const near = ways.tripBetween(at(0, 0), at(BUS_FROM, 0));
  assert.deepEqual(near, { first: ways.wayBetween(at(0, 0), at(BUS_FROM, 0)), ride: 0, last: null });
  const far = ways.tripBetween(at(4, 0), at(199, 0));
  assert.deepEqual([far.first.cells, far.ride, far.last.cells], [[4, 10], 170 * T, [180, 199]]);
  assert.equal(ways.tripBetween(at(4, 0), at(4, 5)), null);
  // replanned in the middle of a street
  const across = "X" + "#".repeat(long - 1), street = town([across, across, "w".repeat(long)], { stops: [at(5, 2), at(190, 2)] });
  const left = street.ways.tripBetween(at(0, 0), at(199, 2));
  assert.deepEqual([points(left.first, long), left.ride, left.last.length], [[[0, 0], [0, 2], [5, 2]], 185 * T, 9 * T]);
  assert.equal(street.ways.tripBetween(at(199, 2), at(0, 0)), null, "nobody goes to a crosswalk");
  // the stops are no help: everybody walks
  assert.equal(town(["w".repeat(long)], { stops: [at(90, 0)] }).ways.tripBetween(at(0, 0), at(199, 0)).ride, 0);
  assert.equal(town(["w".repeat(long)]).ways.tripBetween(at(0, 0), at(199, 0)).first.length, 199 * T);
  // to where nobody can walk there may be a bus
  const banks = town(["www#www"], { stops: [at(2, 0), at(4, 0)] }).ways;
  assert.deepEqual([banks.tripBetween(at(0, 0), at(6, 0)).ride, banks.wayBetween(at(0, 0), at(6, 0))], [2 * T, null]);
});

// A Tiled map of so many cells with these objects on grass, or on what `ground` says.
const drawn = (cols, rows, objects, ground = () => 2) => ({ cols, rows, objects, tileAt: (name, c, r) => ({ id: ground(c, r) }) });
const cellsOf = (list, cols) => list.map(({ x, y }) => Math.floor(y / T) * cols + Math.floor(x / T)).sort((a, b) => a - b);

test("lawn is the grass off the paths, however far apart their points, and the courts", () => {
  const path = { type: "path", x: 16, y: 16, polyline: [{ x: 0, y: 0 }, { x: 9 * T, y: 0 }], properties: { width: 28 } }, court = { type: "court", x: 2 * T, y: 3 * T, w: 3 * T, h: 2 * T };
  const lawn = lawnOf(drawn(10, 6, [path, court], (c, r) => r < 3 ? 2 : 1));
  const rows = Array.from({ length: 6 }, (_, r) => Array.from({ length: 10 }, (_, c) => lawn(c, r) ? "," : ".").join(""));
  assert.deepEqual(rows, ["..........", ",,,,,,,,,,", ",,,,,,,,,,", "..,,,.....", "..,,,.....", ".........."]);
});

test("the bus stops at the crosswalks of the avenues; at a stop of the map only once a bus runs there", () => {
  // two streets along column 2 (an avenue) and column 90 (another), each crossed at row 1; a street that is no avenue at column 50
  const row = (r) => Array.from({ length: 100 }, (_, c) => c === 2 || c === 50 || c === 90 ? (r === 1 ? "X" : ".") : "w").join("");
  const { kinds } = town([0, 1, 2, 3].map(row)), avenue = (c) => ({ type: "avenida", x: c * T, y: 0, w: T, h: 4 * T }), streets = [avenue(2), { ...avenue(50), type: "calle" }, avenue(90)];
  const corners = [101, 103, 189, 191];
  assert.deepEqual(cellsOf(avenueCorners(drawn(100, 4, streets), kinds), 100), corners);
  assert.deepEqual(cellsOf(stopsOf(drawn(100, 4, streets), kinds), 100), corners);
  // The feeder of San Cristóbal has its stops, and no bus yet: whoever waited there would wait for ever.
  const feeder = { type: "stop", layer: "transit", name: "Callejón El Balcón", ...at(10, 3), properties: { kind: "bus", lines: "Alimentador", wait: "9,3,2,1" } }, trunk = { ...feeder, name: "Calle 13", ...at(20, 3), properties: { kind: "transmikino", lines: "K", wait: "19,3,2,1" } };
  const both = drawn(100, 4, [...streets, feeder, trunk]);
  assert.deepEqual(cellsOf(stopsOf(both, kinds), 100), corners);
  assert.deepEqual([[9, 3], [10, 3], [19, 3], [20, 3], [21, 3]].map(([c, r]) => waitsOf(both)(c, r)), [false, false, true, true, false]);
});

const map = await loadMap(), kinds = walkKindsOf(map), places = createPlaces(map, { kinds });
const CITY = { cols: map.cols, rows: map.rows, kinds }, lawn = lawnOf(map), waits = waitsOf(map), corners = stopsOf(map, kinds, kerbOf(map));
const city = { ...CITY, ways: createWays({ ...CITY, lawn, waits, stops: corners }) };
// Every door: the homes' and those of the shops and the rest.
const doors = [...places.homes, ...map.objects.filter((o) => o.type === "door")], cellOf = ({ x, y }) => Math.floor(y / T) * map.cols + Math.floor(x / T);
const random = (k, salt) => hash(5, k, salt) >>> 3, pair = (k) => [doors[random(k, 1) % doors.length], doors[random(k, 2) % doors.length]];

test("in the city there is a way from any door to any other, hardly longer than the shortest there is", () => {
  let sum = 0, worst = 0;
  for (let k = 0; k < 600; k++) {
    const [a, b] = pair(k), way = city.ways.wayBetween(a, b, k), least = flood(city, cellOf(a))[cellOf(b)];
    assert.ok(way, `from ${a.x},${a.y} to ${b.x},${b.y}`);
    assert.deepEqual([way.cells[0], way.cells.at(-1)], [cellOf(a), cellOf(b)]);
    fair(city, way);
    const ratio = least ? way.length / T / least : 1;
    sum += ratio; worst = Math.max(worst, ratio);
  }
  assert.ok(sum / 600 < 1.03 && worst < 1.3, `${sum / 600} ${worst}`);
});

test("in the city people keep off the lawn and the courts unless they live there", () => {
  let over = 0;
  for (let k = 0; k < 300; k++) {
    const [a, b] = pair(k), cells = walked(city, city.ways.wayBetween(a, b, k));
    for (const i of cells) over += lawn(i % map.cols, Math.floor(i / map.cols));
  }
  assert.ok(kinds.some((k, i) => k === WALK && lawn(i % map.cols, Math.floor(i / map.cols))));
  assert.ok(over / 300 < 1, `${over / 300} cells of lawn a way`);
});

test("where people wait for a bus nobody walks through who has no business there: by the walls, not by the kerb", () => {
  const rows = ["wwwwwwwwwwww", "wwwwwwwwwwww", "............"], waits = (c, r) => r === 1 && c >= 3 && c < 9, world = town(rows, { waits });
  const through = (a, b, who) => fair(world, world.ways.wayBetween(a, b, who)).filter((i) => waits(i % 12, Math.floor(i / 12))).length;
  for (let who = 0; who < 20; who++) {
    assert.equal(through(at(0, 1), at(11, 1), who), 0);
    assert.equal(through(at(11, 1), at(0, 0), who), 0);
    assert.equal(through(at(0, 0), at(6, 1), who), 1, "to their own place there straight from the walls");
    assert.equal(through(at(5, 1), at(6, 0), who), 1, "and out again");
  }
  // It is no wall: where there is no other way it leads through.
  const narrow = town(["wwwwwwwwwwww", "............"], { waits: (c) => c >= 3 && c < 9 });
  assert.equal(narrow.ways.wayBetween(at(0, 0), at(11, 0)).length, 11 * T);
});

test("in the city nobody walks through where people wait, but for those who live behind it", () => {
  const spots = kinds.map((k, i) => k === WALK && waits(i % map.cols, Math.floor(i / map.cols)) ? 1 : 0);
  assert.equal(spots.reduce((a, b) => a + b), 11 * 6 + 2 * 8, "people can stand at all of them, on the platforms too");
  const kerb = map.objects.filter((o) => o.type === "stop" && o.properties.lines === "B");
  let near = 0;
  for (let k = 0; k < 400; k++) {
    // along the avenue: from a door on one side of a stop to one on the other
    const stop = kerb[k % kerb.length], by = doors.filter((d) => Math.abs(d.y - stop.y) < 12 * T && Math.abs(d.x - stop.x) < 45 * T);
    const west = by.filter((d) => d.x < stop.x - 6 * T), east = by.filter((d) => d.x > stop.x + 6 * T);
    if (!west.length || !east.length) continue;
    const a = west[random(k, 3) % west.length], b = east[random(k, 4) % east.length], cells = walked(city, city.ways.wayBetween(a, b, k));
    if (cells.some((i) => Math.abs(Math.floor(i / map.cols) - Math.floor(stop.y / T)) < 2 && Math.abs(i % map.cols - Math.floor(stop.x / T)) < 3)) near++;
    assert.equal(cells.slice(1, -1).filter((i) => spots[i]).length, 0, `${cellOf(a)} to ${cellOf(b)}`);
  }
  assert.ok(near > 20, `only ${near} came by a stop`);
});

test("in the city the bus takes whoever goes far from corner to corner of the avenues", () => {
  const stops = new Set(corners.map(cellOf));
  let rides = 0;
  assert.ok(stops.size > 8);
  for (let k = 0; k < 600; k++) {
    const [a, b] = pair(k), { first, ride, last } = city.ways.tripBetween(a, b, k), air = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    assert.equal(first.cells[0], cellOf(a));
    if (!ride) { assert.equal(last, null); assert.equal(first.cells.at(-1), cellOf(b)); continue; }
    rides++;
    assert.ok(stops.has(first.cells.at(-1)) && stops.has(last.cells[0]) && last.cells.at(-1) === cellOf(b));
    assert.ok(city.ways.wayBetween(a, b, k).length > BUS_FROM * T, `${air / T} cells by bus`);
  }
  assert.ok(rides > 100, `${rides}`);
});

test("a trip asked for little by little is the same, whatever is asked in between", () => {
  const whole = createWays({ ...CITY, lawn, waits, stops: corners }), sliced = createWays({ ...CITY, lawn, waits, stops: corners });
  let pauses = 0, most = 0;
  for (let k = 0; k < 300; k++) {
    const [a, b] = pair(k), asked = sliced.ask(a, b, k), other = sliced.ask(...pair(k + 1000), k);
    let runs = 0;
    while (!asked.run(1 + random(k, 10 + runs) % 400)) {
      assert.equal(asked.trip, null);
      const [c, d] = pair(k * 50 + runs++ + 2000);
      if (runs % 3 === 0) assert.deepEqual(sliced.wayBetween(c, d, runs), whole.wayBetween(c, d, runs));
      if (runs % 3 === 1) assert.deepEqual(sliced.tripBetween(c, d, runs), whole.tripBetween(c, d, runs));
      if (runs % 3 === 2) other.run(50);
    }
    pauses += runs; most = Math.max(most, runs);
    assert.deepEqual(asked.trip, whole.tripBetween(a, b, k));
    assert.equal(asked.run(1), true, "done stays done");
    assert.deepEqual(asked.trip, whole.tripBetween(a, b, k));
    other.run(Infinity);
    assert.deepEqual(other.trip, whole.tripBetween(...pair(k + 1000), k));
  }
  assert.ok(pauses > 300 && most > 5, `${pauses} ${most}`);
});

test("a run looks at no more cells than it is given", () => {
  const { ways } = town(Array.from({ length: 19 }, () => "w".repeat(20))), asked = ways.ask(at(0, 0), at(19, 18));
  let runs = 1;
  while (!asked.run(1)) runs++;
  assert.ok(runs >= asked.trip.first.cells.length && runs < 20 * 19 * 4, `${runs}`);
  const again = town(Array.from({ length: 19 }, () => "w".repeat(20))).ways.ask(at(0, 0), at(19, 18));
  assert.equal(again.run(0), false);
  assert.equal(again.run(runs - 2), false);
  assert.equal(again.run(2), true);
  assert.equal(ways.ask(at(0, 0), at(50, 0)).run(1), true, "no way at all is known at once");
});

test("on foot however far, and round a crosswalk that is to be avoided when another leads there", () => {
  const rows = ["wwwwwwwwwwww", "..XX....XX..", "..XX....XX..", "wwwwwwwwwwww"], cols = 12, kinds = Uint8Array.from(rows.join(""), (ch) => ({ w: KIND.WALK, ".": KIND.ROAD, X: KIND.CROSS })[ch]);
  const ways = createWays({ cols, rows: 4, kinds }), at = (c, r) => ({ x: c * 32 + 16, y: r * 32 + 16 }), over = (slow) => { const a = ways.ask(at(2, 0), at(2, 3), 1, true, slow); a.run(Infinity); return a.trip.first; };
  assert.equal(over(null).length, 96);
  assert.ok(over((i) => i % cols < 4).length > 96 + 2 * 5 * 32, "over the one to avoid");
  assert.equal(over(() => true).length, 96, "both are: the nearer");
  assert.equal(over(null).length, 96, "avoided for good");
  let k = 0;
  while (!city.ways.tripBetween(...pair(k), k).ride) k++;
  const far = city.ways.ask(...pair(k), k, true);
  far.run(Infinity);
  assert.deepEqual([far.trip.ride, far.trip.last, far.trip.first.cells.at(-1)], [0, null, cellOf(pair(k)[1])]);
});

test("nobody takes a TransmiKino station for the stop of their bus yet, and the corners by them stay", () => {
  const near = map.objects.filter((o) => o.type === "stop" && o.properties.kind === "transmikino"), all = stopsOf(map, kinds, kerbOf(map));
  assert.ok(near.length > 0);
  assert.ok(near.every((s) => all.every((q) => q.x !== s.x || q.y !== s.y)));
  assert.equal(all.length, stopsOf({ ...map, objects: map.objects.filter((o) => !near.includes(o)), tileAt: map.tileAt }, kinds, kerbOf(map)).length);
});
