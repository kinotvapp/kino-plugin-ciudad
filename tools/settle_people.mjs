// Settles everybody once: who lives behind which door and who is married to whom -> game/assets/homes.json. The game only reads it.
// An entry never changes while its door exists; only new people, and those whose door is gone, are given a home from what is free.
// Then, once too, how each home is held, in `tenure`: { id: "o" (their own), "f" (the family's) or the id of their landlord }.
// Run: node tools/settle_people.mjs (--check: fails if the file is not up to date; --fresh: forget everybody and settle again).
// Once, after La Candelaria was rebuilt: --only=candelaria --from=<the city.tmj before it> (resettle(), below).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { loadTiled } from "../game/kit/tiled.mjs";
import { KIND, cityKinds, hash, personId, sectorOf } from "../game/citizens.mjs";
import { solidGrid, touchesSolid, coverOf } from "../game/collide.mjs";
import { houseScene } from "../game/houses.mjs";
import { pumpCells } from "../game/shops.mjs";
import { PROPS } from "../game/props.mjs";
import { LOOKS } from "../game/looks.mjs";
import { couple as married, whoIs } from "../game/identity.mjs";
import { HAS } from "../game/identity-data.mjs";
import { HOMES_VERSION, createPlaces, doorFinder, flatOf, pointOf, roomOf } from "../game/places.mjs";
import { assignPosts, chooseOfficers } from "./staff.mjs";

// The streets show two of each block (citizens.mjs); the city has three.
export const HOMES_PER_SECTOR = 3;
const SECTOR = 8, NEAR = 12, FAR = 20; // cells; homes are looked for near, then far
const WOOING = 3; // sectors: how far apart two who marry may be seen
const SAME_SEX = 0.06; // of the marriages
// Whoever finds no home within FAR cells lives in one of these, and is a visitor where seen.
const AWAY = ["restrepo", "chapinero", "centro", "sancristobal"];
// Rebuilt after the register was frozen: who lived there was given another house there (resettle()).
const REBUILT = { candelaria: { x: 200, y: 0, w: 101, h: 58 } }; // cells
const MAP = new URL("../game/assets/city.tmj", import.meta.url), HOMES = new URL("../game/assets/homes.json", import.meta.url);

export const loadMap = (url = MAP, text = () => readFileSync(url, "utf8")) => loadTiled(url.href, { loadJson: async (u) => JSON.parse(u.endsWith(".tmj") ? text() : readFileSync(new URL(u), "utf8")), loadImage: async () => null });

// An atlas that answers whatever a scene asks of it, any depth, call or number: only solids and water matter here, so a new
// building style needs nothing from the tool.
export const standIn = new Proxy(() => {}, {
  get: (_, key) => key === Symbol.toPrimitive ? () => 0 : key === Symbol.iterator ? function* () {} : standIn,
  apply: () => standIn,
});

// The grid the people walk on, as main.js builds it.
export function walkKindsOf(map) {
  const scene = houseScene(map.objects, standIn, PROPS, { tile: 32, floorH: 28 });
  const pumps = pumpCells(map.objects, 32), tiles = map.layers.filter((l) => l.type === "tilelayer");
  const solid = solidGrid(map.cols, map.rows, 32, (c, r) => pumps.has(`${c},${r}`) || tiles.some((l) => { const g = map.tileAt(l.name, c, r); return g?.properties.solid === true && g.id !== 4; }), scene.solids);
  const wet = solidGrid(map.cols, map.rows, 32, () => false, scene.water);
  return cityKinds(map, (c, r) => touchesSolid(solid, c, r), (c, r) => coverOf(wet, c, r));
}

// The sectors somebody can walk in, each with the neighbourhood of its corner.
export function sectorsOf(map, kinds, places) {
  const out = [];
  for (let sy = 0; sy * SECTOR < map.rows; sy++) for (let sx = 0; sx * SECTOR < map.cols; sx++) {
    const walkable = Array.from({ length: SECTOR * SECTOR }, (_, i) => [sx * SECTOR + i % SECTOR, sy * SECTOR + Math.floor(i / SECTOR)])
      .some(([c, r]) => c < map.cols && r < map.rows && kinds[r * map.cols + c] === KIND.WALK);
    if (walkable) out.push({ sx, sy, zone: places.zoneAt(sx * SECTOR * 32, sy * SECTOR * 32).key });
  }
  return out;
}

const off = (s, h) => Math.hypot(Math.max(s.sx * SECTOR - h.c, h.c - (s.sx + 1) * SECTOR + 1, 0), Math.max(s.sy * SECTOR - h.r, h.r - (s.sy + 1) * SECTOR + 1, 0));
const apart = (a, b) => Math.max(Math.abs(a.sx - b.sx), Math.abs(a.sy - b.sy));

// Pure. sectors: [{ sx, sy, zone }]; doors: places.homes; previous: { id: [point, unit, spouse or null, plate?, flat?] }.
// -> the same shape, for everybody. Those of `previous` who had to move are pushed to `moved` as [id, why].
export function settle(sectors, doors, { previous = {}, couple = married, perSector = HOMES_PER_SECTOR, seed = 1, sameSex = SAME_SEX, moved = [] } = {}) {
  const find = doorFinder(doors, previous), used = new Map(), out = {}, lost = new Map();
  const numbers = new Map(); // tower -> flat number -> who has it
  const inside = (map, h) => map.get(h) ?? map.set(h, new Map()).get(h);
  const take = (h, unit, who, flat) => { inside(used, h).set(unit, who); if (flat) inside(numbers, h).set(flat, who); };
  const entryOf = (h, unit, spouse, flat) => [pointOf(h), unit, spouse, ...(flat ? [h.plate, flat] : h.plate ? [h.plate] : [])];
  for (const [key, entry] of Object.entries(previous)) {
    const id = Number(key), door = find(entry), unit = Number.isInteger(entry[1]) ? entry[1] : 0, spouse = entry[2] ?? null;
    const who = spouse === null ? id : Math.min(id, spouse), flat = door?.kind === "tower" ? entry[4] ?? flatOf(door, unit) : null;
    const free = (holder) => holder === undefined || holder === who;
    const why = !door ? "their door is gone" : unit >= roomOf(door) ? "their unit no longer exists"
      : !free(used.get(door)?.get(unit)) || !free(numbers.get(door)?.get(flat)) ? "another household has their unit" : null;
    if (why) { lost.set(id, spouse); moved.push([id, why]); }
    else { out[id] = entryOf(door, unit, spouse, flat); take(door, unit, who, flat); }
  }

  const zoneOf = new Map(sectors.map((s) => [`${s.sx},${s.sy}`, s.zone]));
  const person = (id) => {
    const { sx, sy } = sectorOf(id);
    return { id, sx, sy, zone: zoneOf.get(`${sx},${sy}`), look: hash(seed, id, 10) % LOOKS.length, draw: hash(seed, id, 30) };
  };
  const fresh = sectors.flatMap((s) => Array.from({ length: perSector }, (_, slot) => personId(s.sx, s.sy, slot))).filter((id) => !(id in previous)).map(person);
  // Matchmaking: in each neighbourhood, until half of its newcomers are married, each draws the nearest one they would marry.
  const households = [], wed = new Set();
  for (const zone of new Set(fresh.map((p) => p.zone))) {
    const here = fresh.filter((p) => p.zone === zone).sort((a, b) => a.draw - b.draw);
    let couples = Math.round(here.length / 4), alike = Math.round(couples * sameSex);
    const same = (a, b) => LOOKS[a.look].sex === LOOKS[b.look].sex;
    for (const a of here) {
      if (!couples) break;
      if (wed.has(a.id)) continue;
      const [b] = here.filter((q) => q !== a && !wed.has(q.id) && apart(a, q) <= WOOING && (alike > 0 || !same(a, q)) && couple(a, q))
        .sort((p, q) => apart(a, p) - apart(a, q) || p.draw - q.draw);
      if (!b) continue;
      wed.add(a.id).add(b.id);
      households.push([a, b].sort((p, q) => p.id - q.id));
      couples--;
      if (same(a, b)) alike--;
    }
  }
  households.push(...fresh.filter((p) => !wed.has(p.id)).map((p) => [p]));
  // Those whose door is gone move, still married to whom they were.
  for (const [id, spouse] of lost) if (spouse === null || id < spouse || !lost.has(spouse)) households.push([id, spouse].filter((n) => lost.has(n)).map(person));
  households.sort((a, b) => a[0].sx - b[0].sx || a[0].sy - b[0].sy || a[0].id - b[0].id);

  const free = (h) => (used.get(h)?.size ?? 0) < roomOf(h);
  const move = (household, door) => {
    let unit = 0;
    while (used.get(door)?.has(unit)) unit++;
    // in a tower, the unit's own number unless somebody kept it from before: then the first one nobody has (there are enough)
    let flat = door.kind === "tower" ? flatOf(door, unit) : null;
    for (let u = 0; numbers.get(door)?.has(flat); u++) flat = flatOf(door, u);
    take(door, unit, household[0].id, flat);
    household.forEach((p, i) => { out[p.id] = entryOf(door, unit, household[1 - i]?.id ?? null, flat); });
  };
  // Near before far, an empty house before a second home in one, then by the sector's middle: neighbours share a street.
  const pick = (household, ok) => {
    let best = null, score = Infinity;
    for (const h of doors) {
      if (!free(h) || !ok(h)) continue;
      const d = Math.max(...household.map((p) => off(p, h)));
      if (d > FAR) continue;
      const v = (d > NEAR ? 1e6 : 0) + (used.get(h)?.size ?? 0) * 1e4 + Math.hypot(h.c - (household[0].sx + 0.5) * SECTOR, h.r - (household[0].sy + 0.5) * SECTOR);
      if (v < score) { best = h; score = v; }
    }
    return best;
  };
  // Their own neighbourhood first, everybody (a tower of it at any distance); only then whoever found no room there goes to another.
  const drawn = (list, id) => {
    const draw = (h) => hash(seed, id, hash(seed, h.r, h.c));
    return list.length ? list.reduce((a, h) => draw(h) < draw(a) ? h : a) : null;
  };
  let waiting = households;
  const place = (choose) => {
    waiting = waiting.filter((household) => {
      const door = choose(household);
      if (door) move(household, door);
      return !door;
    });
  };
  place((household) => pick(household, (h) => h.zone === household[0].zone));
  place((household) => drawn(doors.filter((h) => h.kind === "tower" && h.zone === household[0].zone && free(h)), household[0].id));
  place((household) => pick(household, () => true));
  // Sent away: an even share to each of those neighbourhoods, the door by a draw of their own.
  for (const household of waiting) {
    const { id, zone } = household[0], zones = AWAY.filter((z) => z !== zone), first = hash(seed, id, 31) % zones.length;
    const left = doors.filter(free), of = (z) => left.filter((h) => h.zone === z);
    const door = drawn(zones.map((_, i) => of(zones[(first + i) % zones.length])).find((l) => l.length) ?? left, id);
    if (door) move(household, door);
  }
  return Object.fromEntries(Object.entries(out).sort((a, b) => a[0] - b[0]));
}

// Owners by the stratum of where they live (owner); about half of those of Chicó and one in eight of the centre own more.
const OWNERS = [0.4, 0.45, 0.45, 0.55, 0.7, 0.85];
const LANDLORDS = { chico: 1 / 2, chapinero: 1 / 8, centro: 1 / 8, candelaria: 1 / 8 };
const HOMES_EACH = 5; // the most one lets

// Pure. households: [{ ids, zone, stratum, age, student }]; previous: { id: tenure }, kept as it is. -> the tenure of everybody.
export function settleTenure(households, { previous = {}, seed = 1 } = {}) {
  const out = {}, give = (h, value) => h.ids.forEach((id) => { out[id] = value; });
  const luck = (h, salt) => hash(seed, h.ids[0], salt) / 2 ** 32;
  const fresh = [];
  for (const h of households) {
    const was = h.ids.map((id) => previous[id]).find((v) => v !== undefined);
    if (was === undefined) fresh.push(h); else give(h, was);
  }
  // Owners: the share of each stratum exactly; the older and the married come first.
  const score = (h) => luck(h, 71) + (h.age > 50 ? 0.25 : h.age < 35 ? -0.25 : 0) + (h.ids.length > 1 ? 0.1 : -0.1);
  for (let s = 1; s <= OWNERS.length; s++) {
    const here = households.filter((h) => h.stratum === s), already = here.filter((h) => out[h.ids[0]] === "o").length;
    const free = fresh.filter((h) => h.stratum === s && !h.student).sort((a, b) => score(b) - score(a));
    for (const h of free.slice(0, Math.max(0, Math.round(OWNERS[s - 1] * here.length) - already))) give(h, "o");
  }
  // Who is left lives on the family's (most students, some of the young) or pays rent.
  const waiting = [];
  for (const h of fresh.filter((h) => out[h.ids[0]] === undefined).sort((a, b) => luck(a, 73) - luck(b, 73))) {
    if (luck(h, 72) < (h.student ? 0.75 : h.age < 28 ? 0.5 : 0)) give(h, "f"); else waiting.push(h);
  }

  // Landlords: one of an owning home. Those settled before go on, then the share of each neighbourhood, then whoever is needed.
  const letting = new Map(); // landlord -> homes let
  for (const h of households) { const v = out[h.ids[0]]; if (typeof v === "number") letting.set(v, (letting.get(v) ?? 0) + 1); }
  const owning = households.filter((h) => out[h.ids[0]] === "o").sort((a, b) => luck(a, 74) - luck(b, 74));
  const isOne = (h) => h.ids.some((id) => letting.has(id)), enlist = (h) => letting.set(h.ids[hash(seed, h.ids[0], 75) % h.ids.length], 0);
  if (waiting.length) for (const [zone, share] of Object.entries(LANDLORDS)) {
    const here = owning.filter((h) => h.zone === zone);
    for (const h of here.filter((h) => !isOne(h)).slice(0, Math.max(0, Math.round(share * here.length) - here.filter(isOne).length))) enlist(h);
  }
  const spare = owning.filter((h) => !isOne(h)).sort((a, b) => (b.zone === "chico") - (a.zone === "chico"));
  // First one each, then as many as each cares to let (1 to 5), then up to 5, then more landlords.
  const cares = (id) => 1 + hash(seed, id, 76) % HOMES_EACH;
  let next = 0;
  const hand = (most) => {
    for (let gave = true; gave && next < waiting.length;) {
      gave = false;
      for (const [id, n] of letting) if (next < waiting.length && n < most(id)) { give(waiting[next++], id); letting.set(id, n + 1); gave = true; }
    }
  };
  hand(() => 1);
  for (const [id] of letting) while (next < waiting.length && letting.get(id) < cares(id)) { give(waiting[next++], id); letting.set(id, letting.get(id) + 1); }
  hand(() => HOMES_EACH);
  while (next < waiting.length && spare.length) { enlist(spare.shift()); hand(() => HOMES_EACH); }
  for (; next < waiting.length; next++) give(waiting[next], "f"); // nobody owns anything
  return Object.fromEntries(Object.entries(out).sort((a, b) => a[0] - b[0]));
}

// What whoIs is asked about each of `people`, as the game asks it. -> Map id -> the question.
function askedOf(places, people, seed) {
  const look = (id) => hash(seed, id, 10) % LOOKS.length;
  return new Map(Object.keys(people).map(Number).map((id) => {
    const house = places.homeOf(id), { sx, sy } = sectorOf(id), mate = house.residents.find((o) => o !== id);
    return [id, { id, look: look(id), home: places.zoneAt(house.x, house.y), seen: places.zoneAt(sx * SECTOR * 32, sy * SECTOR * 32), house, address: places.address(house),
      mate: mate === undefined ? null : { id: mate, look: look(mate) }, seed }];
  }));
}

// The households of `people` with what tenure goes by. told: id -> whoIs.
function households(people, told) {
  return Object.entries(people).map(([key, e]) => [Number(key), e[2] ?? null]).filter(([id, mate]) => mate === null || id < mate).map(([id, mate]) => {
    const both = (mate === null ? [id] : [id, mate]).map(told);
    return { ids: both.map((p) => p.id), zone: both[0].lives.key, stratum: both[0].lives.stratum, age: Math.max(...both.map((p) => p.age)), student: both.every((p) => p.job.kind === "study") };
  });
}

// The same of a map and its people; officers: the `officers` of homes.json, who are told as police.
export function householdsOf(map, people, { officers = {}, crews = {}, seed = 1 } = {}) {
  const asked = askedOf(createPlaces(map, { settled: { version: HOMES_VERSION, people } }), people, seed);
  return households(people, (id) => whoIs({ ...asked.get(id), officer: officers[id]?.[1] ?? false, crew: crews[id] }));
}

// homes.json: { version, people, officers, posts, tenure } and whatever other sections it grows, one line a person.
export const write = ({ version, ...sections }) => `{"version":${HOMES_VERSION},${Object.entries(sections).map(([name, entries]) =>
  `"${name}":{\n${Object.entries(entries).map(([id, e]) => `"${id}":${JSON.stringify(e)}`).join(",\n")}\n}`).join(",")}}\n`;

export function settleMap(map, options) {
  const kinds = walkKindsOf(map), places = createPlaces(map, { kinds });
  return settle(sectorsOf(map, kinds, places), places.homes, options);
}

const SHOP_WORK = ["delivery", "school-bus"]; // they are out on the road, but start from their place
const STUDIO = { hairdresser: "salon", florist: "flowers", bookseller: "bookshop", "old-books": "bookshop", vet: "vet" }; // on the ground floor

// The whole register of a map: everybody's home, then the police, the posts and how each home is held. previous: a register, or nothing.
export function registerMap(map, { previous = {}, seed = 1, moved = [] } = {}) {
  const kinds = walkKindsOf(map), bare = createPlaces(map, { kinds });
  const people = settle(sectorsOf(map, kinds, bare), bare.homes, { previous: previous.people, seed, moved });
  const places = createPlaces(map, { kinds, settled: { version: HOMES_VERSION, people } }), asked = askedOf(places, people, seed);
  const civil = new Map([...asked].map(([id, q]) => [id, whoIs({ ...q, crew: previous.crews?.[id] })]));
  const sectors = sectorsOf(map, kinds, bare);
  const officers = chooseOfficers(new Map([...civil].map(([id, w]) => [id, { spouse: w.spouse, age: w.age, working: w.job.kind === "work" && !previous.crews?.[id], shift: whoIs({ ...asked.get(id), officer: true }).job.hours }])), previous.officers, seed, sectors.map((s) => s.zone), new Set(Object.keys(previous.people ?? {}).map(Number)));
  const workers = [];
  for (const [id, w] of civil) {
    const { x, y } = asked.get(id).house, police = officers[id]?.[1], { key, at, place } = w.job;
    if (police) {
      const cai = HAS["police-post"].includes(police);
      workers.push({ id, x, y, kind: cai ? "police-post" : "police", ...(cai && { zones: [police] }) });
    } else if (at === "place" || SHOP_WORK.includes(key)) workers.push({ id, x, y, kind: place, job: key });
    else if (at === "out") workers.push({ id, x, y, kind: "building", what: w.job.kind === "study" ? "class" : STUDIO[key] ?? "office", ground: key in STUDIO });
  }
  const told = (id) => officers[id] ? whoIs({ ...asked.get(id), officer: officers[id][1] }) : civil.get(id);
  return { ...previous, version: HOMES_VERSION, people, officers, posts: assignPosts(workers, places.workplaces(), previous.posts), tenure: settleTenure(households(people, told), { previous: previous.tenure, seed }) };
}

// The one exception to "an entry never changes" (owner): a neighbourhood drawn again. Who lived in it takes another house of it, a whole
// house or a second home as before, with a courtyard if they had one (as far as there are), owners first, near where they were; a shop that
// moved takes its people along. Nothing else changes. Nothing to do when all of them already live behind a door of `map`.
export function resettle(map, register, oldMap, zone = "candelaria") {
  const { x, y, w, h } = REBUILT[zone], inside = (px, py) => px >= x * 32 && px < (x + w) * 32 && py >= y * 32 && py < (y + h) * 32;
  const places = createPlaces(map, { kinds: walkKindsOf(map) }), doors = places.homes.filter((d) => inside(d.door.x, d.door.y)), there = new Set(doors.map((d) => `${pointOf(d)} ${d.plate}`));
  const movers = Object.entries(register.people).filter(([, e]) => inside(...e[0].split(",").map(Number)));
  const people = { ...register.people };
  if (movers.some(([, [point, , , plate]]) => !there.has(`${point} ${plate}`))) {
    if (!oldMap) throw new Error(`--only=${zone} needs --from=<the city.tmj before the change>`);
    const find = doorFinder(createPlaces(oldMap, { kinds: walkKindsOf(oldMap) }).homes, register.people), households = new Map();
    for (const [key, entry] of movers) {
      const [point, unit, spouse] = entry, id = Number(key), home = households.get(Math.min(id, spouse ?? id));
      if (home) home.ids.push(id);
      else households.set(Math.min(id, spouse ?? id), { ids: [id], unit, was: find(entry), at: point.split(",").map(Number), owner: register.tenure[id] === "o" });
    }
    // By turns of rank (courtyard first, owners first): the best pairs of household and unit. Then two of a rank swap, or one takes a unit
    // left free, while that helps; distances count squared, so nobody is sent across the barrio to spare others a few steps.
    const all = [...households.values()], slots = doors.flatMap((d) => [{ d, unit: 0 }, { d, unit: 1 }]), rank = (m) => (m.was.court ? 0 : 2) + (m.owner ? 0 : 1);
    const cost = (m, { d, unit }) => (unit > 0) !== (m.unit > 0) ? Infinity : (!d.court === !m.was.court ? 0 : m.was.court ? 2e10 : 1e10) + ((d.floors > 1) === (m.was.floors > 1) ? 0 : 4e5) + (d.door.x - m.at[0]) ** 2 + (d.door.y - m.at[1]) ** 2;
    for (let k = 0; k < 4; k++) {
      const offers = all.filter((m) => rank(m) === k).flatMap((m) => slots.filter((q) => !q.by && cost(m, q) < Infinity).map((q) => ({ m, q, c: cost(m, q) })));
      for (const { m, q } of offers.sort((a, b) => a.c - b.c || a.m.ids[0] - b.m.ids[0] || a.q.d.index - b.q.d.index)) if (!m.home && !q.by) { q.by = m; m.home = q; }
    }
    for (let better = true; better;) {
      better = false;
      for (const m of all) for (const q of slots) {
        const other = q.by, mine = m.home;
        if (!mine || q === mine || (other && rank(other) !== rank(m))) continue;
        if (cost(m, q) + (other ? cost(other, mine) : 0) >= cost(m, mine) + (other ? cost(other, q) : 0)) continue;
        q.by = m; m.home = q; mine.by = other; if (other) other.home = mine;
        better = true;
      }
    }
    for (const { home, ids } of all) if (home) for (const id of ids) people[id] = [pointOf(home.d), home.unit, register.people[id][2], home.d.plate];
    const left = all.filter((m) => !m.home);
    if (left.length) throw new Error(`${left.length} households find no house in ${zone}`);
  }
  // Shops that stand elsewhere now: each to the nearest of its kind that nobody works at.
  const list = places.workplaces(), keys = new Set(list.map((p) => p.key)), used = new Set(Object.values(register.posts).map((e) => e[0]));
  const at = (key) => key.slice(key.indexOf(" ") + 1).split(",").map(Number), kindOf = (key) => key.slice(0, key.indexOf(" "));
  const offers = [...used].filter((key) => !keys.has(key) && inside(...at(key))).flatMap((key) => list.filter((p) => p.kind === kindOf(key) && inside(p.x, p.y) && !used.has(p.key))
    .map((p) => ({ key, to: p.key, d: Math.hypot(p.x - at(key)[0], p.y - at(key)[1]) }))).sort((a, b) => a.d - b.d || (a.key + a.to < b.key + b.to ? -1 : 1));
  const goes = new Map();
  for (const { key, to } of offers) if (!goes.has(key) && ![...goes.values()].includes(to)) goes.set(key, to);
  const posts = Object.fromEntries(Object.entries(register.posts).map(([id, e]) => [id, goes.has(e[0]) ? [goes.get(e[0]), ...e.slice(1)] : e]));
  return { ...register, people, posts };
}

// A homes.json. A file that is not one of ours is refused: settling over it would forget everybody.
export function previousOf(text) {
  const file = JSON.parse(text) ?? {};
  if (file.version !== HOMES_VERSION || !file.people || !Object.keys(file.people).length) throw new Error(`homes.json is not version ${HOMES_VERSION} with people in it (--fresh to settle from nothing)`);
  return file;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const previous = !process.argv.includes("--fresh") && existsSync(HOMES) ? previousOf(readFileSync(HOMES, "utf8")) : {};
  const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3), only = arg("only"), from = arg("from");
  const moved = [], map = await loadMap(), register = only ? resettle(map, previous, from && await loadMap(pathToFileURL(from)), only) : registerMap(map, { previous, moved }), text = write(register), { people } = register;
  for (const [id, why] of moved) console.log(`moved ${id}: ${why}`);
  console.log(`${Object.keys(people).length} people, ${moved.length} moved, ${Object.keys(people).filter((id) => !(id in (previous.people ?? {}))).length} new, ${Object.keys(register.posts).length} posts, ${Object.keys(register.officers).length} officers, ${Object.values(register.tenure).filter((v) => v === "o").length} owners`);
  if (!process.argv.includes("--check")) writeFileSync(HOMES, text);
  else if (!existsSync(HOMES) || readFileSync(HOMES, "utf8").replace(/\r/g, "") !== text) { console.error("homes.json is not up to date: node tools/settle_people.mjs"); process.exit(1); }
}
