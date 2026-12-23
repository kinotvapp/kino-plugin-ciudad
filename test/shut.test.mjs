// Kino can leave a car on any walk cell: across a door, a crosswalk, a stop, a bridge, a station. The city goes on.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KIND, createCitizens, hash, sectorOf } from "../game/citizens.mjs";
import { whoIs } from "../game/identity.mjs";
import { LOOKS } from "../game/looks.mjs";
import { createPlaces } from "../game/places.mjs";
import { createPresence } from "../game/presence.mjs";
import { createRoutines } from "../game/routines.mjs";
import { createStanding } from "../game/standing.mjs";
import { createWays, lawnOf, stopsOf } from "../game/ways.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";

const T = 32, MIN = 1000, DAY = 1440 * MIN, { WALK, CROSS } = KIND;
const map = await loadMap(), { cols, rows } = map, kinds = walkKindsOf(map), stops = stopsOf(map, kinds);
const settled = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8"));
const places = createPlaces(map, { kinds, settled }), ways = createWays({ cols, rows, kinds, lawn: lawnOf(map), stops });
const lookOf = (id) => hash(1, id, 10) % LOOKS.length;
function ask(id) {
  const house = places.homeOf(id), { sx, sy } = sectorOf(id), mate = house.residents.find((o) => o !== id);
  return whoIs({ id, look: lookOf(id), home: places.zoneAt(house.x, house.y), seen: places.zoneAt(sx * 256, sy * 256), house, mate: mate === undefined ? null : { id: mate, look: lookOf(mate) }, officer: places.officerOf(id)?.beat ?? false });
}
const people = Object.keys(settled.people).map((id) => ask(+id)), byId = new Map(people.map((p) => [p.id, p])), person = (id) => byId.get(id) ?? null;

// The spots a car shuts: before doors, on crosswalks, at stops, on bridges, at the TransmiKino stations.
const walkAt = (x, y) => { const k = kinds[Math.floor(y / T) * cols + Math.floor(x / T)]; return k === WALK || k === CROSS; };
const inRect = (o) => { const out = []; for (let y = o.y + T / 2; y < o.y + (o.h || T); y += T) for (let x = o.x + T / 2; x < o.x + (o.w || T); x += T) if (walkAt(x, y)) out.push({ x, y }); return out; };
const crossings = []; for (let i = 0; i < cols * rows; i++) if (kinds[i] === CROSS) crossings.push({ x: (i % cols + 0.5) * T, y: (Math.floor(i / cols) + 0.5) * T });
const SPOTS = [
  places.homes.concat(places.workplaces()).filter((p) => walkAt(p.x, p.y)),
  crossings, stops.filter((s) => walkAt(s.x, s.y)),
  map.objects.filter((o) => o.type === "bridge").flatMap(inRect),
  map.objects.filter((o) => o.layer === "transit").flatMap(inRect),
];
const CAR = { length: 60, width: 30, kind: "car" };

function cars() {
  const traffic = { cars: [], take() {}, giveBack() {}, passable: () => true, waitsFor: () => false };
  const standing = createStanding({ parked: { list: [], solids: [] }, grid: { cols, rows, size: T, buckets: [] }, kinds, traffic });
  let n = 0;
  return {
    left: standing.list,
    leave(spot, angle = 0) { standing.put(CAR, spot.x, spot.y, angle, `k${n++}`); },
    clear(most = 0) { while (standing.list.length > most) standing.take(standing.list[0]); },
  };
}

test("every kind of spot was found", () => SPOTS.forEach((list, k) => assert.ok(list.length, `spots ${k}`)));

test("a car across every door changes nobody's day: the timetable is of the city, not of what stands in it today", () => {
  const some = people.filter((_, i) => i % 9 === 0), days = (r) => some.map((p) => r.dayOf(p, 3));
  const open = days(createRoutines({ places, ways, stops, person })), city = cars();
  for (const spot of SPOTS[0]) city.leave(spot, Math.PI / 2);
  const shut = days(createRoutines({ places, ways, stops, person })); // the same ways: the game makes them once, with the streets empty
  city.clear();
  for (let k = 0; k < some.length; k++) assert.deepEqual(shut[k], open[k], `${some[k].id}`);
});

test("a day with cars left about, seen: nothing throws, and every stage ends", { timeout: 600000 }, () => {
  const routines = createRoutines({ places, ways, stops, person }), city = cars();
  const citizens = createCitizens({ cols, rows, kinds, next: ways.nextCell, perSector: 3, fills: (id) => presence.fills(id) });
  citizens.limit = 48;
  const presence = createPresence({ routines, ways, citizens, places, stops, ids: people.map((p) => p.id), who: person, kinds, cols });
  const FAR = { x: -9000, y: -9000, vx: 0, vy: 0, running: false };
  let ms = 3 * DAY + 5 * 60 * MIN, view, area, seed = 0, stages = 0, seen = 0;
  const roll = (n) => hash(7, seed++, 250) % n;
  presence.warm(ms, 3000, 3000, 1e9);
  for (let frame = 0; ms < 4 * DAY + 5 * 60 * MIN; frame++, ms += 100) {
    if (frame % 150 === 0) { // Kino is elsewhere: cars all round, then some moved
      city.clear();
      const list = SPOTS[frame / 150 % SPOTS.length], mid = list[roll(list.length)];
      view = { x: mid.x - 480, y: mid.y - 220, w: 960, h: 440 }; area = { x: view.x - 200, y: view.y - 200, w: view.w + 400, h: view.h + 400 };
      presence.clear(ms, mid.x, mid.y);
      for (const spots of SPOTS) for (let k = 0, n = 0; k < spots.length && n < 12; k++) { const s = spots[k]; if (Math.abs(s.x - mid.x) < 700 && Math.abs(s.y - mid.y) < 500 && roll(3) === 0) { city.leave(s, roll(4) * Math.PI / 2); n++; } }
      city.leave(mid);
      citizens.update(20, FAR, area, view);
      presence.fill(area, view);
    } else if (frame % 25 === 0) { // one comes and one goes under their noses
      city.clear(Math.max(0, city.left.length - 3));
      for (let k = 0; k < 3; k++) { const spots = SPOTS[roll(SPOTS.length)], p = citizens.count && citizens.at(roll(citizens.count)); const near = spots.filter((s) => p && Math.abs(s.x - p.x) < 160 && Math.abs(s.y - p.y) < 160); if (near.length) city.leave(near[roll(near.length)], roll(4) * Math.PI / 2); else if (p) city.leave({ x: p.x + T * (roll(5) - 2), y: p.y + T * (roll(5) - 2) }); }
    }
    citizens.update(100, FAR, area, view);
    presence.update(100, ms, area, view);
    citizens.fill(area);
    seen += citizens.count;
    for (let i = 0; i < citizens.count; i++) {
      const id = citizens.at(i).id, r = presence.lives.get(id);
      if (r?.s && !r.s.simple) { stages++; assert.ok(Number.isFinite(r.s.to - r.s.from), `${id} ${r.s.what} ${r.s.from} ${r.s.to}`); }
      if (frame % 50 === 0 && r) { presence.where(id); presence.says(id); }
    }
  }
  city.clear();
  assert.ok(stages > 100000 && seen > 100000, `${stages} ${seen}`);
});
