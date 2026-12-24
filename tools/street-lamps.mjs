// Lamps along the kerbs of every street, so that by night the next pool of light is always in sight: the last pass, over the
// finished map, and it only adds. They are walked past (no solid), so nobody's way changes. Own random stream.
import { KIND } from "../game/citizens.mjs";
import { createLights } from "../game/lights.mjs";
import { createPlaces } from "../game/places.mjs";
import { walkKindsOf } from "./settle_people.mjs";
import { cellsOf, grow, indexed, loaded, obstacles } from "./stalls.mjs";

const ASPHALT = 0, SIDEWALK = 1, CROSSWALK = 3, PLAZA = 5, APRON = 0x80000000;
export const LIT = 7; // cells: ground farther than this from every light is dark
const EVERY = 8.5, CHICO = 7, CLEAR = 6, APART = 5, REACH = 3; // cells: along a street, in Chicó, from the lights that were there, from each other, how far a lamp may shift to find room
const CROSSING = 6; // cells: what a junction, its crosswalks and corners take from the street between two of its stretches
const WORTH = { street: 1, alley: 6 }; // dark cells one more lamp must light: alleys get few
// px: the post's middle from the art's, half its foot, and how far down its cell the foot reaches, by the side the road is on
const ART = { streetlamp: { post: 7.9, half: 5.5, foot: { n: 16, other: 28 } }, streetlantern: { post: 0, half: 6.5, foot: { n: 24, other: 28 } } };
const SIDES = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const AWNING = 10;
const BULB = { lamp: [0.34, 0.34], streetlamp: [0.26, 0.13], lantern: [0.5, 0.33], streetlantern: [0.5, 0.33], pole: [0.88, -0.52] };
const STOOD = [[212, 54.9375], [288, 52.9375], [253, 55.9375], [272, 55.9375], [220, 54.9375]].map(([c, r]) => ({ c, r })); // La Candelaria's lanterns by the city's top street before it was redrawn: that street's lamps still keep their distance, so none moves

// late: a rect in cells: only there, among the lamps the map has already, and by the façades of its streets for people. On a stream of its own.
// late "dark", after all else: only where pavement or plaza is still farther than LIT from every light of the game (lights.mjs).
export function streetLamps(seed, tmj, tiles, heads, { mulberry32, placer, artBox, hit, propBox }, late = null) {
  const dark = late === "dark", map = loaded(tmj, tiles), kinds = walkKindsOf(map), places = createPlaces(map, { kinds }), { cols: W, rows: H, objects } = map, raw = tmj.layers.find((l) => l.name === "ground").data;
  const rnd = mulberry32(seed + (late ? 16000 : 12000)), out = [], { put } = placer(rnd, out);
  const inMap = (c, r) => c >= 0 && r >= 0 && c < W && r < H, built = (c, r) => !!map.tileAt("buildings", c, r), ground = (c, r) => (inMap(c, r) ? map.tileAt("ground", c, r)?.id : undefined);
  const road = (c, r, ...ids) => ids.includes(ground(c, r)) && !(raw[r * W + c] & APRON) && !built(c, r), walk = (c, r) => inMap(c, r) && kinds[r * W + c] === KIND.WALK, here = (c, r) => !late || (c >= late.x && c < late.x + late.w && r >= late.y && r < late.y + late.h);
  const zone = (c, r) => places.zoneAt(c * 32, r * 32).key, cell = (c, r) => ({ x: c * 32, y: r * 32, w: 32, h: 32 });

  const { art, water } = obstacles(objects, heads, { artBox, propBox }), { spawnCol, spawnRow } = map.properties;
  art.push(cell(spawnCol, spawnRow));
  if (dark) for (const o of objects) if (o.type === "parked") art.push({ x: o.x - 32, y: o.y - 32, w: 64, h: 64 });
  for (const { type, x, y, w, h, properties: p } of objects) {
    if (type === "door") art.push({ x: x - 16, y: y - 16, w: 32, h: 32 }); // the step
    else if (type === "house" && p.garage) art.push({ x: x + w * 0.68 - 16, y: p.front === "n" ? y - 32 : y + h, w: 32, h: 32 });
    else if (type === "stall") { // its seller and buyers
      const c = Math.floor(x / 32), r = Math.floor(y / 32), [dx, dy] = SIDES[p.seller];
      art.push(cell(c + dx, r + dy), cell(c - 1, r + 1), cell(c, r + 1), cell(c + 1, r + 1));
    } else if (p.faces) for (const f of p.faces) { const [dx, dy] = SIDES[f]; art.push({ x: x + dx * AWNING, y: y + dy * AWNING, w, h }); }
  }
  for (const h of places.homes) art.push(cell(h.c, h.r));
  const onArt = indexed([...art, ...water], hit);

  // Where a lamp can stand in a pavement cell for the road on that side of it, null if nowhere. Beside a vertical street the
  // arm leans over the road; below a horizontal one the post rises over it, above one it needs open ground behind.
  // La Candelaria has lanterns, straight ones that fit on the pavement.
  function spot(c, r, side) {
    const type = zone(c, r) === "candelaria" ? "streetlantern" : "streetlamp", { post, half, foot } = ART[type];
    if (ground(c, r) !== SIDEWALK && (side || ground(c, r) !== PLAZA)) return null;
    if (!walk(c, r)) return null;
    for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) if (road(c + x, r + y, CROSSWALK)) return null; // people wait there
    const roads = Object.values(SIDES).filter(([x, y]) => road(c + x, r + y, ASPHALT));
    if (roads.length > 1) return null; // a junction's corner
    const [dx, dy] = SIDES[side] ?? [0, 0], right = dx ? dx > 0 : (c + r) % 2 === 1;
    const x = dx ? c * 32 + 16 + dx * (16 - half - 1.5 + post) : c * 32 + 16;
    const y = r * 32 + (foot[side] ?? foot.other) - propBox[type].h / 2, box = artBox(type, x, y);
    if (onArt(box) || cellsOf(box).some(([i, j]) => !inMap(i, j) || built(i, j) || road(i, j, CROSSWALK) || (!side && road(i, j, ASPHALT)))) return null;
    return { type, c, r, x: Math.round(x * 10) / 10, y, variant: right ? 1 : 0 };
  }

  const lights = objects.filter((o) => ["lamp", "lantern", "pole"].includes(o.type)).map((o) => ({ c: o.x / 32 - 0.5, r: o.y / 32 - 0.5 }));
  const lit = (c, r, d) => lights.some((l) => Math.hypot(l.c - c, l.r - r) <= d);
  const clear = (s) => lights.every((l) => Math.hypot(l.c - s.c, l.r - s.r) >= (l.type === undefined ? CLEAR : APART));
  const place = (s) => { put(s.type, s.x, s.y, [], s.variant); lights.push(s); };

  // What is still dark, the best place first.
  const fill = (ground_, spots, worth) => {
    let dark = ground_.filter((q) => !lit(q.c, q.r, LIT));
    for (;;) {
      let best = null, most = worth - 1;
      for (const s of spots) {
        if (!clear(s)) continue;
        const n = dark.reduce((sum, q) => sum + (Math.hypot(q.c - s.c, q.r - s.r) <= LIT), 0);
        if (n > most) { most = n; best = s; }
      }
      if (!best) return;
      place(best);
      dark = dark.filter((q) => !lit(q.c, q.r, LIT));
    }
  };

  // The stretches of street: pavement cells beside plain asphalt, both sides together, by their place along it. old: in La Candelaria.
  const line = (old) => {
    const kerb = [], streets = new Map();
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      if (ground(c, r) !== SIDEWALK || built(c, r) || (zone(c, r) === "candelaria") !== old || !here(c, r)) continue;
      for (const [side, [dx, dy]] of Object.entries(SIDES)) {
        if (!road(c + dx, r + dy, ASPHALT, CROSSWALK)) continue;
        kerb.push({ c, r, side });
        if (!road(c + dx, r + dy, ASPHALT)) continue;
        let wide = 1;
        while (wide < 5 && road(c + dx * (wide + 1), r + dy * (wide + 1), ASPHALT)) wide++;
        const first = (dx ? c : r) + (dx + dy > 0 || wide > 4 ? dx + dy : -wide), key = `${dx ? "v" : "h"}${wide > 4 ? side : ""}${first}`;
        (streets.get(key) ?? streets.set(key, []).get(key)).push({ c, r, side, t: dx ? r : c });
      }
    }
    for (const cells of streets.values()) {
      cells.sort((a, b) => a.t - b.t);
      for (let i = 0, j; i < cells.length; i = j) {
        for (j = i + 1; j < cells.length && cells[j].t - cells[j - 1].t < 2; j++);
        const run = cells.slice(i, j), long = run.at(-1).t - run[0].t + 1, whole = long + CROSSING, start = run[0].t - CROSSING / 2;
        if (long < 4) continue;
        const n = Math.max(1, Math.round(whole / (zone(run[0].c, run[0].r) === "chico" ? CHICO : EVERY) - 0.2));
        let last = rnd() < 0.5 ? "" : run[0].side;
        for (let k = 0; k < n; k++) {
          const t = start + (k + 0.5) * whole / n - 0.5, off = (s) => Math.abs(s.t - t) + (s.side === last ? 1.5 : 0);
          for (const q of run.filter((s) => Math.abs(s.t - t) <= REACH).sort((a, b) => off(a) - off(b))) {
            const s = clear(q) && spot(q.c, q.r, q.side);
            if (s) { place(s); last = q.side; break; }
          }
        }
      }
    }

    fill(kerb, kerb.map((q) => spot(q.c, q.r, q.side)).filter(Boolean), WORTH.street);
  };
  const front = (c, r) => Object.values(SIDES).some(([x, y]) => built(c + x, r + y) && walk(c - x, r - y) && walk(c - 2 * x, r - 2 * y));
  if (dark) {
    for (const { type, x, y, properties: p } of objects) if (ART[type]) lights.push({ type, c: Math.floor((x + (p.variant ? -1 : 1) * (type === "streetlamp" ? propBox[type].w / 2 - ART[type].half : 0)) / 32), r: Math.floor((y + propBox[type].h / 2 - 1) / 32) });
    // The posts' own lights as they were when the map was laid out (BULB, in their box): the game's follow the drawings, the map does not.
    const was = objects.filter((o) => BULB[o.type]).flatMap(({ type, x, y, properties: p }) => {
      const [u, v] = BULB[type], { w, h } = propBox[type], bx = x + ((p.variant ? 1 - u : u) - 0.5) * w, by = y + (v - 0.5) * h;
      return [{ x: bx, y: by + 8 }, { x: bx, y: by }];
    });
    const shining = createLights(objects.filter((o) => !BULB[o.type]), propBox).list.concat(was).map((l) => ({ c: l.x / 32 - 0.5, r: l.y / 32 - 0.5 })), near = (a, b) => Math.hypot(a.c - b.c, a.r - b.r) <= LIT;
    let left = [];
    const spots = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      if (!walk(c, r) || built(c, r) || ![SIDEWALK, PLAZA].includes(ground(c, r))) continue;
      if (!shining.some((l) => near(l, { c, r }))) left.push({ c, r });
    }
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (left.some((q) => near(q, { c, r }))) for (const side of [undefined, ...Object.keys(SIDES)]) {
      const s = spot(c, r, side);
      if (s) spots.push(s);
    }
    for (;;) {
      let best = null, most = 0;
      for (const s of spots) {
        const n = clear(s) ? left.reduce((sum, q) => sum + near(q, s), 0) : 0;
        if (n > most) { most = n; best = s; }
      }
      if (!best) return out;
      place(best);
      left = left.filter((q) => !near(q, best));
    }
  }
  if (late) {
    for (const { type, x, y, properties: p } of objects) if (type === "streetlamp") lights.push({ type, c: Math.floor((x + (p.variant ? -1 : 1) * (propBox[type].w / 2 - ART[type].half)) / 32), r: Math.floor((y + propBox[type].h / 2 - 1) / 32) });
    line(false);
    const own = [];
    for (let r = late.y; r < late.y + late.h; r++) for (let c = late.x; c < late.x + late.w; c++) if (walk(c, r) && zone(c, r) === "fontibon" && ground(c, r) === SIDEWALK) own.push({ c, r });
    fill(own, own.filter((q) => front(q.c, q.r)).map((q) => spot(q.c, q.r)).filter(Boolean), WORTH.alley);
    return out;
  }
  lights.push(...STOOD);
  line(false);
  // San Cristóbal's stairs, alleys and little squares
  const alleys = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (walk(c, r) && [SIDEWALK, PLAZA].includes(ground(c, r)) && zone(c, r) === "sancristobal") alleys.push({ c, r });
  fill(alleys, alleys.map((q) => spot(q.c, q.r)).filter(Boolean), WORTH.alley);
  for (const s of STOOD) lights.splice(lights.indexOf(s), 1);
  line(true); // La Candelaria last, so that its lanterns move no lamp
  // its streets for people: by the façades, where two cells or more are left beside them
  const own = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (walk(c, r) && zone(c, r) === "candelaria" && ground(c, r) === SIDEWALK) own.push({ c, r });
  fill(own, own.filter((q) => front(q.c, q.r)).map((q) => spot(q.c, q.r)).filter(Boolean), WORTH.alley);
  return out;
}
