// Which ground floor or window each cell of a wall shows (the atlas's `facade`, city-art.mjs). Pure.
import { drain } from "./loading.mjs";
const DIRS = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const PAVED = new Set([1, 5]); // the ground ids of the pavement and the plaza: only there does a wall have doors
const CITY = ["beige", "brick", "offices", "flats"]; // by the map's building style
// A city building's entrance, its closed shutter, and its upper floors' other windows.
const ENTRANCE = { beige: "portalBeige", brick: "shopBrick", offices: "office", flats: "portalCream" };
const SHUTTER = { beige: "shutterBeige", offices: "shutterGrey", flats: "shutterCream" };
const WINDOWS = { beige: ["windowBeige"], brick: ["windowBrick"], offices: [], flats: ["windowCream", "washingCream"], house: ["balcony", "washing"] };

const hash = (...ns) => {
  let h = 2166136261;
  for (const n of ns) h = Math.imul(h ^ n, 16777619) ^ (h >>> 13);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return (h ^ (h >>> 15)) >>> 0;
};

/** The names along one side of one building, on one floor: null where the wall stays plain. family: "beige", "brick", "offices",
 *  "flats" or "house"; cells, in order: { paved, door: the entrance people use, entrance: a shop's own, shop, front: of a house }; seed: whole numbers that
 *  tell this side apart. The same picture is never twice side by side. */
export function facadeRun(family, floor, cells, seed) {
  const out = cells.map(() => null);
  const roll = (...more) => hash(...seed, floor, ...more);
  if (floor > 0) {
    const list = WINDOWS[family];
    cells.forEach((_, i) => {
      const h = roll(i);
      if (!list.length || h % 3) return;
      const k = (h >>> 8) % list.length, name = list[k] !== out[i - 1] ? list[k] : list[(k + 1) % list.length];
      if (name !== out[i - 1]) out[i] = name;
    });
    return out;
  }
  if (family === "house") {
    cells.forEach((q, i) => { if (q.paved && q.door) out[i] = q.entrance ? "shop" : "wood"; });
    // Other doors only off the house's front, and never beside another: one door, one garage, a shop at an end.
    const free = (i) => cells[i]?.paved && !cells[i].front && !out[i - 1] && !out[i] && !out[i + 1];
    const put = (i, name) => { if (free(i)) out[i] = name; };
    const n = cells.length;
    if (roll(1) % 5 === 0) put(roll(2) % 2 ? n - 1 : 0, "shop");
    if (n > 1 && roll(3) % 2 === 0) put(roll(4) % n, "door");
    if (roll(5) % 4 === 0) put(roll(6) % n, "garage");
    return out;
  }
  cells.forEach((q, i) => {
    if (!q.paved) return;
    if (q.door) { out[i] = ENTRANCE[family]; return; }
    if (out[i - 1] || (cells[i + 1]?.door && family === "brick")) return;
    // brick's shop window has a door of its own: not beside the true one
    if (q.shop) out[i] = family === "brick" ? (!cells[i - 1]?.door && !cells[i + 1]?.door ? "shopBrick" : null) : SHUTTER[family];
    else if (SHUTTER[family] && family !== "offices" && roll(i) % 7 === 0) out[i] = SHUTTER[family];
  });
  return out;
}

// Where a house's front door stands: the cell, and whether the door is in its middle.
function frontDoor({ x, y, w, h, properties: p, exit }, tile) {
  const at = exit?.moved ? exit.x : x + (p.garage ? w / 4 : w / 2), n = p.front === "n";
  return { c: Math.floor(at / tile), r: n ? y / tile : (y + h) / tile - 1, side: n ? "n" : "s", centred: at % tile === tile / 2 };
}

/** Whether this house's front door is the wooden one of the facades, on its wall: it has a facade colour, the door falls in the
 *  middle of a cell and there is pavement before it. */
export function woodenDoor(o, { tile, groundId, floorsAt }) {
  if (o.type !== "house" || !o.w || !(o.properties.color < 8) || o.properties.style) return false;
  const { c, r, side, centred } = frontDoor(o, tile), [dx, dy] = DIRS[side];
  return centred && !floorsAt(c + dx, r + dy) && PAVED.has(groundId(c + dx, r + dy));
}

/** (c, r, side, floor) -> the uv of that floor of that side, or undefined where it is the building's plain wall. Its nameAt, of
 *  the same, -> { name, colour (of a house's) } of the picture there, or undefined. */
export const facadeWalls = (input) => drain(facadeSteps(input));
// facadeWalls in steps, for the loading (loading.mjs).
export function* facadeSteps({ cols, rows, tile, groundId, floorsAt, buildingAt, objects, atlas }) {
  const houses = new Map(), doors = new Set(), shops = new Set(), entries = new Set(), backs = new Set(); // entries: the shops' own doors; backs: the houses' doors on this side
  const sites = new Map(); // cell -> "super" or "iglesia": a front painted whole, whatever the building
  for (const o of objects) {
    const { type, x, y, w, h, properties: p = {} } = o;
    if (type === "house" && w > 0 && p.color < 8 && !p.style) {
      for (let r = y / tile; r < (y + h) / tile; r++) for (let c = x / tile; c < (x + w) / tile; c++) houses.set(r * cols + c, o);
      if (woodenDoor(o, { tile, groundId, floorsAt })) { const d = frontDoor(o, tile); doors.add(`${d.c},${d.r},${d.side}`); }
      if (o.exit) { const cell = `${o.exit.c},${o.exit.r - 1},s`; doors.add(cell); backs.add(cell); } // entrances.mjs
    } else if (type === "door" && p.w) {
      const flat = p.face === "n" || p.face === "s";
      const c = flat ? Math.floor(x / tile) : (p.face === "w" ? p.x0 : p.x0 + p.w - tile) / tile;
      const r = flat ? (p.face === "n" ? p.y0 : p.y0 + p.h - tile) / tile : Math.floor(y / tile);
      doors.add(`${c},${r},${p.face}`);
    } else if (type === "entrance") { // entrances.mjs: on the south, over the pavement cell of its point
      const cell = `${Math.floor(x / tile)},${Math.floor(y / tile) - 1},s`;
      doors.add(cell); entries.add(cell);
    } else if (p.faces && type !== "cine") {
      if (type === "super" || type === "iglesia") for (let c = x / tile; c < (x + w) / tile; c++) sites.set(`${c},${y / tile}`, type);
      for (let r = y / tile; r < (y + h) / tile; r++) for (let c = x / tile; c < (x + w) / tile; c++) for (const side of p.faces) shops.add(`${c},${r},${side}`);
    }
  }
  const familyAt = (c, r) => {
    const b = buildingAt(c, r);
    if (!b) return null;
    const house = houses.get(r * cols + c);
    if (house && b.wall === atlas.houseWalls[house.properties.color]) return { family: "house", house, b };
    const k = b.gable ? -1 : atlas.wall.indexOf(b.wall);
    return k < 0 ? null : { family: CITY[k], b };
  };
  const found = new Map(), names = new Map(); // side + floor * 4 + cell -> uv
  const key = (c, r, side, floor) => ((r * cols + c) * 4 + "nsew".indexOf(side)) * 64 + floor;
  for (const [s, side] of [..."nsew"].entries()) {
    const [dx, dy] = DIRS[side], along = dy !== 0; // a north or south side runs along the columns
    for (let line = 0; line < (along ? rows : cols); line++) {
      yield;
      (() => { // a plain function: V8 runs a generator's own loops several times slower
      let run = [], first = null;
      const close = () => {
        if (!run.length) return;
        const { family, house, b } = first, cells = run.map(({ c, r }) => ({
          paved: !floorsAt(c + dx, r + dy) && (PAVED.has(groundId(c + dx, r + dy)) || entries.has(`${c},${r},${side}`)) || backs.has(`${c},${r},${side}`), // grass has its slab there; a yard is closed ground
          entrance: entries.has(`${c},${r},${side}`),
          door: doors.has(`${c},${r},${side}`), shop: shops.has(`${c},${r},${side}`),
          front: family === "house" && (side === (house.properties.front === "n" ? "n" : "s") || side === "s" && !!house.exit),
        }));
        for (let floor = 0; floor < b.floors; floor++) facadeRun(family, floor, cells, [run[0].c, run[0].r, s]).forEach((own, i) => {
          // over the ground floor a house stays the house's, but for the wall the sign hangs on
          let site = side === "s" && sites.get(`${run[i].c},${run[i].r}`), name = own;
          if (site && floor && family === "house") { if (cells[i].entrance) name = null; site = false; }
          else if (site) name = site + (floor ? "Top" : cells[i].entrance ? "Door" : "Window");
          if (!name) return;
          const at = key(run[i].c, run[i].r, side, floor), colour = house?.properties.color;
          found.set(at, site ? atlas.facade.site[name] : family === "house" ? atlas.facade.house[name][colour] : atlas.facade.city[name]);
          names.set(at, { name, colour });
        });
        run = [];
      };
      for (let i = 0; i < (along ? cols : rows); i++) {
        const c = along ? i : line, r = along ? line : i, q = familyAt(c, r);
        if (!q || floorsAt(c + dx, r + dy) >= q.b.floors) { close(); continue; }
        if (run.length && (q.family !== first.family || q.house !== first.house || q.b.floors !== first.b.floors || q.b.wall !== first.b.wall)) close();
        if (!run.length) first = q;
        run.push({ c, r });
      }
      close();
      })();
    }
  }
  const wallAt = (c, r, side, floor) => found.get(key(c, r, side, floor));
  wallAt.nameAt = (c, r, side, floor) => names.get(key(c, r, side, floor));
  return wallAt;
}
