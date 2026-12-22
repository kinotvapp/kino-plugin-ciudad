// Settles everybody once: who lives behind which door and who is married to whom -> game/assets/homes.json. The game only reads it.
// An entry never changes while its door exists; only new people, and those whose door is gone, are given a home from what is free.
// Run: node tools/settle_people.mjs (--check: fails if the file is not up to date; --fresh: forget everybody and settle again).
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
import { HOMES_VERSION, createPlaces, doorFinder, flatOf, pointOf, roomOf } from "../game/places.mjs";
import { assignPosts, chooseOfficers } from "./staff.mjs";

// The streets show two of each block (citizens.mjs); the city has three.
export const HOMES_PER_SECTOR = 3;
const SECTOR = 8, NEAR = 12, FAR = 20; // cells; homes are looked for near, then far
const WOOING = 3; // sectors: how far apart two who marry may be seen
const SAME_SEX = 0.06; // of the marriages
// Whoever finds no home within FAR cells lives in one of these, and is a visitor where seen.
const AWAY = ["restrepo", "chapinero", "centro", "sancristobal"];
const MAP = new URL("../game/assets/city.tmj", import.meta.url), HOMES = new URL("../game/assets/homes.json", import.meta.url);

export const loadMap = (url = MAP, text = () => readFileSync(url, "utf8")) => loadTiled(url.href, { loadJson: async (u) => JSON.parse(u.endsWith(".tmj") ? text() : readFileSync(new URL(u), "utf8")), loadImage: async () => null });

// The grid the people walk on, as main.js builds it.
export function walkKindsOf(map) {
  const scene = houseScene(map.objects, { houseWalls: [], houseRoofs: [], roof: [], patios: {}, disc: {}, covers: {}, signLine: () => ({ w: 0 }) }, PROPS, { tile: 32, floorH: 28 });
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

// homes.json: { version, people, posts, officers } and whatever other sections it grows, one line a person.
export const write = ({ version, ...sections }) => `{"version":${HOMES_VERSION},${Object.entries(sections).map(([name, entries]) =>
  `"${name}":{\n${Object.entries(entries).map(([id, e]) => `"${id}":${JSON.stringify(e)}`).join(",\n")}\n}`).join(",")}}\n`;

export function settleMap(map, options) {
  const kinds = walkKindsOf(map), places = createPlaces(map, { kinds });
  return settle(sectorsOf(map, kinds, places), places.homes, options);
}

const SHOP_WORK = ["delivery", "school-bus"]; // they are out on the road, but start from their place
const STUDIO = { hairdresser: "salon", florist: "flowers", bookseller: "bookshop", "old-books": "bookshop", vet: "vet" }; // on the ground floor

// The whole register of a map: everybody's home, then the police, then the posts. previous: a register, or nothing.
export function registerMap(map, { previous = {}, seed = 1, moved = [] } = {}) {
  const kinds = walkKindsOf(map), bare = createPlaces(map, { kinds });
  const people = settle(sectorsOf(map, kinds, bare), bare.homes, { previous: previous.people, seed, moved });
  const places = createPlaces(map, { kinds, settled: { version: HOMES_VERSION, people } }), lookOf = (id) => hash(seed, id, 10) % LOOKS.length;
  const asked = new Map(Object.keys(people).map(Number).map((id) => {
    const house = places.homeOf(id), { sx, sy } = sectorOf(id), mate = house.residents.find((o) => o !== id);
    return [id, { id, look: lookOf(id), home: places.zoneAt(house.x, house.y), seen: places.zoneAt(sx * SECTOR * 32, sy * SECTOR * 32), house, mate: mate === undefined ? null : { id: mate, look: lookOf(mate) }, seed }];
  }));
  const civil = new Map([...asked].map(([id, q]) => [id, whoIs(q)]));
  const officers = chooseOfficers(new Map([...civil].map(([id, w]) => [id, { spouse: w.spouse, age: w.age, working: w.job.kind === "work", shift: whoIs({ ...asked.get(id), officer: true }).job.hours }])), previous.officers, seed);
  const workers = [];
  for (const [id, w] of civil) {
    const { x, y } = asked.get(id).house, police = officers[id]?.[1], { key, at, place } = w.job;
    if (police) {
      const cai = police === "restrepo" || police === "sancristobal";
      workers.push({ id, x, y, kind: cai ? "police-post" : "police", ...(cai && { zones: [police] }) });
    } else if (at === "place" || SHOP_WORK.includes(key)) workers.push({ id, x, y, kind: place, job: key });
    else if (at === "out") workers.push({ id, x, y, kind: "building", what: w.job.kind === "study" ? "class" : STUDIO[key] ?? "office", ground: key in STUDIO });
  }
  return { ...previous, version: HOMES_VERSION, people, officers, posts: assignPosts(workers, places.workplaces(), previous.posts) };
}

// A homes.json. A file that is not one of ours is refused: settling over it would forget everybody.
export function previousOf(text) {
  const file = JSON.parse(text) ?? {};
  if (file.version !== HOMES_VERSION || !file.people || !Object.keys(file.people).length) throw new Error(`homes.json is not version ${HOMES_VERSION} with people in it (--fresh to settle from nothing)`);
  return file;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const previous = !process.argv.includes("--fresh") && existsSync(HOMES) ? previousOf(readFileSync(HOMES, "utf8")) : {};
  const moved = [], register = registerMap(await loadMap(), { previous, moved }), text = write(register), { people } = register;
  for (const [id, why] of moved) console.log(`moved ${id}: ${why}`);
  console.log(`${Object.keys(people).length} people, ${moved.length} moved, ${Object.keys(people).filter((id) => !(id in (previous.people ?? {}))).length} new, ${Object.keys(register.posts).length} posts, ${Object.keys(register.officers).length} officers`);
  if (!process.argv.includes("--check")) writeFileSync(HOMES, text);
  else if (!existsSync(HOMES) || readFileSync(HOMES, "utf8").replace(/\r/g, "") !== text) { console.error("homes.json is not up to date: node tools/settle_people.mjs"); process.exit(1); }
}
