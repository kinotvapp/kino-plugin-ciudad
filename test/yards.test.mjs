// The patios of the houses that turn their back (game/yards.mjs), on the real city.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createCitizens, DOORWAY } from "../game/citizens.mjs";
import { entrancesOf } from "../game/entrances.mjs";
import { createPlaces } from "../game/places.mjs";
import { createPresence } from "../game/presence.mjs";
import { createRiders } from "../game/riders.mjs";
import { createRoutines } from "../game/routines.mjs";
import { realTransit, kerbOf } from "./kerb.mjs";
import { whoIs } from "../game/identity.mjs";
import { LOOKS } from "../game/looks.mjs";
import { hash, sectorOf } from "../game/citizens.mjs";
import { stopsOf, createWays, lawnOf, waitsOf } from "../game/ways.mjs";
import { createYards } from "../game/yards.mjs";
import { PROPS } from "../game/props.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";

const MIN = 1000, DAY = 1440 * MIN, HOUR = 60 * MIN, T = 32;
const settled = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url), "utf8"));
const map = await loadMap(), kinds = walkKindsOf(map), { cols, rows } = map;
const { objects, at } = entrancesOf(map, kinds), places = createPlaces({ ...map, objects }, { kinds, settled, entrances: at });
const ids = Object.keys(settled.people).map(Number);
const ways = createWays({ cols, rows, kinds, lawn: lawnOf(map), waits: waitsOf(map), stops: stopsOf(map, kinds, kerbOf(map)) });
const lookOf = (id) => hash(1, id, 10) % LOOKS.length, folk = new Map();
const person = (id) => {
  if (!folk.has(id)) {
    const house = places.homeOf(id), { sx, sy } = sectorOf(id), mate = house.residents.find((o) => o !== id);
    folk.set(id, whoIs({ id, look: lookOf(id), home: places.zoneAt(house.x, house.y), seen: places.zoneAt(sx * 256, sy * 256), house, mate: mate === undefined ? null : { id: mate, look: lookOf(mate) }, officer: places.officerOf(id)?.beat ?? false }));
  }
  return folk.get(id);
};
const riders = createRiders({ transit: realTransit(map) }), routines = createRoutines({ places, ways, stops: stopsOf(map, kinds, kerbOf(map)), riders, person });
const homeOf = (id) => places.homeOf(id), dwellers = ids.filter((id) => homeOf(id)?.exit?.yard);
const isOut = (s) => s.what === "near" && s.yard === true;

const patioOf = (id) => `${homeOf(id).exit.x},${homeOf(id).exit.r}`, patios = new Set(dwellers.map(patioOf));
const outAt = (ms) => new Set(dwellers.filter((id) => routines.inPatio(person(id), ms)).map(patioOf));

test("by day about one patio in four or five has somebody in it, none by night", (t) => {
  const rows = [];
  for (const [name, day] of [["weekday", 1], ["sunday", 6]]) for (const hour of [8, 12, 15, 17]) {
    const n = outAt(day * DAY + hour * HOUR).size;
    rows.push(`${name} ${hour}:00 ${n}`);
    assert.ok(n >= 20 && n <= 45, `${name} ${hour} ${n}`);
  }
  t.diagnostic(`patios with somebody, of ${patios.size}: ${rows.join(", ")}`);
  for (const hour of [0, 2, 5, 23]) assert.equal(outAt(DAY + hour * HOUR).size, 0, `${hour}`);
});

test("an outing at home: half an hour to an hour, the same each time asked, said as what one does in the patio", () => {
  let n = 0;
  for (const id of dwellers.slice(0, 120)) {
    const p = person(id);
    for (let ms = DAY + 7 * HOUR; ms < DAY + 18 * HOUR; ms += 10 * MIN) {
      const o = routines.inPatio(p, ms);
      if (!o || routines.stageAt(p, ms).what === "near") continue;
      n++;
      assert.ok(o.to - o.from >= 30 * MIN && o.to - o.from <= 60 * MIN && o.from <= ms && ms < o.to, `${o.from} ${o.to}`);
      assert.deepEqual(routines.inPatio(p, ms), o);
      for (const spoken of [false, true]) {
        const { es, en } = routines.sayStage(p, ms, { spoken });
        assert.ok(/patio/.test(es) && /patio/.test(en) && !/en la casa|At home|I'm at home/.test(es + en), `${es} | ${en}`);
        if (spoken) assert.ok(/^Estoy /.test(es) && /^I'm /.test(en), `${es} | ${en}`);
      }
    }
  }
  assert.ok(n > 50, `${n}`);
});

test("the streets have the same people with them and without", () => {
  const run = (hour, withYards) => {
    const routines = createRoutines({ places, ways, stops: stopsOf(map, kinds, kerbOf(map)), riders, person });
    const citizens = createCitizens({ cols, rows, kinds, next: ways.nextCell, fills: () => false });
    const presence = createPresence({ routines, ways, citizens, places, stops: [], ids, who: person, kinds, cols });
    const yards = withYards && createYards({ citizens, routines, places, who: person, ids });
    const x = 300 * T, y = 68 * T, view = { x: x - 430, y: y - 190, w: 860, h: 380 }, area = { x: view.x - 128, y: view.y - 128, w: view.w + 256, h: view.h + 256 }, far = { x: 0, y: 0, vx: 0, vy: 0 };
    let ms = DAY + hour * HOUR;
    presence.warm(ms, x, y, 1e6);
    citizens.update(0, far, area, view); presence.fill(area, view); yards && yards.fill(ms, area, view);
    for (let i = 0; i < 200; i++, ms += 50) { citizens.update(50, far, area, view); yards && yards.update(50, ms, area, view); presence.update(50, ms, area, view); }
    const all = Array.from({ length: citizens.count }, (_, i) => citizens.at(i));
    return { street: all.filter((p) => !p.yard).map((p) => `${p.id} ${p.x.toFixed(1)},${p.y.toFixed(1)}`).sort(), yard: all.filter((p) => p.yard).length };
  };
  for (const hour of [8, 12, 17]) {
    const a = run(hour, false), b = run(hour, true);
    assert.deepEqual(b.street, a.street, `${hour}`);
    assert.ok(a.street.length > 0 && b.yard > 0, `${hour}: ${a.street.length} ${b.yard}`);
  }
});

test("about half of the times by their door are in the patio, and said so", () => {
  let out = 0, street = 0, said = null;
  for (const id of dwellers) for (let day = 1; day < 3; day++) for (const s of routines.dayOf(person(id), day)) {
    if (s.what !== "near" || !["door", "sun", "plants", "read", "radio"].includes(s.key)) continue;
    if (isOut(s)) { out++; said ??= [person(id), s]; assert.ok(s.inside); } else street++;
  }
  assert.ok(out / (out + street) > 0.4 && out / (out + street) < 0.6, `${out} ${street}`);
  const { es, en } = routines.sayStage(said[0], said[1].from);
  assert.match(es, /patio/);
  assert.match(en, /patio/);
  for (const own of [true]) assert.match(routines.sayStage(said[0], said[1].from, { spoken: own }).es, /^Estoy .*patio/);
});

test("they come out by their door, walk the yard clear of all that stands in it, and go back in", () => {
  // What stands, told again from the map: walls, and what has a solid foot.
  const solid = objects.filter((o) => o.type === "wall" || o.type === "booth").map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h }))
    .concat(objects.filter((o) => !o.w && o.properties.z === undefined && PROPS[o.type]?.solid).map((o) => { const s = PROPS[o.type].solid; return { x: o.x + s.dx, y: o.y + s.dy, w: s.w, h: s.h }; }));
  const day = DAY + 12 * HOUR;
  const some = dwellers.find((id) => isOut(routines.stageAt(person(id), day)) && routines.stageAt(person(id), day).to - day > 30 * MIN) ?? dwellers.find((id) => isOut(routines.stageAt(person(id), day)));
  const s = routines.stageAt(person(some), day), home = homeOf(some), { exit } = home, patio = objects.find((o) => o.type === "patio" && exit.x >= o.x && exit.x < o.x + o.w && exit.r * T >= o.y && exit.r * T < o.y + o.h);
  const citizens = createCitizens({ cols, rows, kinds, fills: () => false }), yards = createYards({ citizens, routines, places, who: person, ids: [some] });
  const at = { x: exit.x - 400, y: exit.r * T - 300, w: 800, h: 600 }, find = () => { for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === some) return citizens.at(i); return null; };
  let ms = s.from + 100, p = null, walked = 0, firstSeen = null, wentIn = false, last = null;
  for (; ms < s.to + 20000; ms += 100) {
    citizens.update(100, { x: 0, y: 0, vx: 0, vy: 0 }, at, at);
    yards.update(100, ms, at, at); // in view
    p = find();
    if (!p) { if (firstSeen && ms < s.to - 30000) assert.fail(`gone early ${ms}`); if (firstSeen) { wentIn = true; break; } continue; }
    if (!firstSeen) { firstSeen = { y: p.y, move: p.move, leaving: p.leaving }; assert.equal(p.move, DOORWAY, "out of the door"); assert.ok(p.y < exit.r * T && Math.abs(p.x - exit.x) < 1); }
    if (p.move !== DOORWAY) {
      const box = { x0: p.x - 4, x1: p.x + 4, y0: p.y + 7, y1: p.y + 13 };
      assert.ok(box.x0 >= patio.x && box.x1 <= patio.x + patio.w && box.y0 >= patio.y && box.y1 <= patio.y + patio.h, `out of the yard at ${p.x},${p.y}`);
      for (const q of solid) assert.ok(!(box.x0 < q.x + q.w && box.x1 > q.x && box.y0 < q.y + q.h && box.y1 > q.y), `in something at ${p.x},${p.y}`);
      assert.equal(citizens.nearest(p.x, p.y, 40), null, "nobody hits them over the wall");
      if (last) walked += Math.hypot(p.x - last.x, p.y - last.y);
      last = { x: p.x, y: p.y };
    } else last = null;
  }
  assert.ok(firstSeen && wentIn, "came out and went in");
  assert.ok(walked > 20, `${walked}`);
});

test("found there at once when the streets are filled again", () => {
  const ms = DAY + 12 * HOUR, some = dwellers.filter((id) => isOut(routines.stageAt(person(id), ms)) && routines.stageAt(person(id), ms).to - ms > 10000).slice(0, 5);
  const citizens = createCitizens({ cols, rows, kinds, fills: () => false }), yards = createYards({ citizens, routines, places, who: person, ids: some });
  const all = { x: 0, y: 0, w: cols * T, h: rows * T };
  yards.fill(ms, all, all);
  assert.equal(citizens.count, some.length);
  for (let i = 0; i < citizens.count; i++) assert.ok(citizens.held(citizens.at(i)) && yards.says(citizens.at(i).id));
});
