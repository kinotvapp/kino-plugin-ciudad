// The public buildings (map layer `civic`, typed by use, one object per part) turned into mesh input. Pure, all static.
// Their cells are meshed as walls only (`gable`): the roof is painted here, so no roof clutter covers a sign or helipad.
import { paintLine } from "./ground.mjs";
const SIGN_H = 16, BEACON = 10, BEACON_H = 8, ZINC_RISE = 5, GATE_W = 58, GATE_H = 34, CANOPY = 12, AERIAL_H = 56, AWN_Z0 = 26, AWN_Z1 = 29;
const CLOTHS = ["tienda", "corrientazo", "drogueria", "panaderia", "gasolinera"];
// sign: art key and largest side in units; band: width of the roof's rim; margin: of the sign inside the roof. The
// police sign may overhang a little: beside a central tower an 8 wide block leaves 96 units, and it has to reach 100.
const STYLES = {
  police: { sign: "police", cap: 112, band: 8, margin: -4 },
  "police-post": { sign: "police", cap: 36, band: 6 },
  hospital: { sign: "hospital", cap: 80, band: 4 },
  "health-post": { sign: "health", cap: 48, band: 4 },
  school: { sign: "school", cap: 64, band: 0 },
  market: { sign: "market", cap: 40, band: 0 },
  // their names are on the roof in letters: `board` in stations.mjs
  hotel: { cap: 0, band: 5 },
  warehouse: { cap: 0, band: 0 },
};

// The largest square up to `cap` on `o` that misses the `taken` rects, as near its middle as it gets.
function spot(o, taken, cap, m = 6) {
  for (let s = Math.min(cap, o.w - 2 * m, o.h - 2 * m); s >= 16; s -= 4) {
    let best = null;
    for (let y = o.y + m; y <= o.y + o.h - m - s; y += 2) for (let x = o.x + m; x <= o.x + o.w - m - s; x += 2) {
      if (taken.some((t) => x < t.x + t.w && t.x < x + s && y < t.y + t.h && t.y < y + s)) continue;
      const d = Math.hypot(x + s / 2 - o.x - o.w / 2, y + s / 2 - o.y - o.h / 2);
      if (!best || d < best.d) best = { x, y, s, d };
    }
    if (best) return best;
  }
  return null;
}

export function civicScene(objects, atlas, { tile, floorH, facade = () => false }) {
  const cells = new Map(), floorsOf = new Map(), boxes = [], decals = [], gables = [], flags = [];
  const mine = objects.filter((o) => Object.hasOwn(STYLES, o.type));
  const box = (x0, y0, x1, y1, z0, z1, top, side = top) => boxes.push({ x0, y0, x1, y1, z0, z1, top, side });
  const flat = (x0, y0, x1, y1, z, uv) => decals.push({ x0, y0, x1, y1, z, uv });
  const each = (o, f) => { for (let y = o.y; y < o.y + o.h; y += tile) for (let x = o.x; x < o.x + o.w; x += tile) f(x, y); };
  const key = (x, y) => `${x / tile},${y / tile}`;
  // parts may overlap (a tower inside its block): a cell is as high as its highest one
  for (const o of mine) if (o.properties.floors) each(o, (x, y) => floorsOf.set(key(x, y), Math.max(o.properties.floors, floorsOf.get(key(x, y)) ?? 0)));

  for (const o of mine) {
    const { type, x, y, w, h, name, properties: { part, floors, front } } = o, style = STYLES[type], art = atlas.civic;
    if (part === "forecourt" && type === "police") {
      // The mast stands in the corner next to the building; houses.mjs draws it with the props. With the building to the north
      // it stands a flag's height out from it, or the roof would cut the cloth.
      flags.push({ type: "flag", x: x + 7.5, y: front === "n" ? y + h - 10.5 : y + Math.min(h - 8, 62), properties: {} });
    } else if (part === "yard" && type === "school") {
      each(o, (i, j) => flat(i, j, i + tile, j + tile, 0.3, atlas.surfaceAt?.("cement", i / tile, j / tile) ?? atlas.covers.cement));
      const cw = Math.min(w - 12, 128), ch = Math.min(h - 12, 80), x0 = x + (w - cw) / 2, y0 = y + (h - ch) / 2, x1 = x0 + cw, y1 = y0 + ch;
      // a cell's turf at a time, or it would be stretched
      for (let j = y0; j < y1; j += tile) for (let i = x0; i < x1; i += tile) {
        const p = Math.min(i + tile, x1), q = Math.min(j + tile, y1);
        const turf = atlas.surfaceAt?.("court", (i - x0) / tile, (j - y0) / tile) ?? atlas.court, { u0, v0, u1, v1 } = turf;
        flat(i, j, p, q, 0.6, p - i === tile && q - j === tile ? turf : { u0, v0, u1: u0 + (u1 - u0) * (p - i) / tile, v1: v0 + (v1 - v0) * (q - j) / tile });
      }
      const line = (a, b, c, d) => { if (atlas.surfaceAt) decals.push(...paintLine("line", a, b, c, d)); else flat(a, b, c, d, 0.9, atlas.line); };
      line(x0, y0, x1, y0 + 2); line(x0, y1 - 2, x1, y1); line(x0, y0 + 2, x0 + 2, y1 - 2); line(x1 - 2, y0 + 2, x1, y1 - 2);
      line(x0 + cw / 2 - 1, y0 + 2, x0 + cw / 2 + 1, y1 - 2);
    } else if (part === "hall") {
      each(o, (i, j) => {
        const c = (i - x) / tile, r = (j - y) / tile;
        // awning short of the cell's south edge, where the crates show
        for (const dx of [3, 27]) for (const dy of [3, 20]) box(i + dx, j + dy, i + dx + 2, j + dy + 2, 0, AWN_Z0, atlas.props.dark);
        box(i + 1, j + 1, i + 31, j + 23, AWN_Z0, AWN_Z1, (atlas.cloths ?? atlas.awnings)[CLOTHS[(c + 2 * r) % CLOTHS.length]]);
        for (const [n, dx] of [3, 17].entries()) box(i + dx, j + 21, i + dx + 12, j + 31, 0, 8, (c + r + n) % 2 ? art.veg : art.fruit);
      });
    }
    if (!floors) continue;

    if (type === "warehouse") { // a metal roof, and wide gates on both sides of the door
      const wall = atlas.houseWalls[x / tile % 2 ? 8 : 9], out = front === "s" ? y + h : y - 1;
      each(o, (i, j) => cells.set(key(i, j), { wall, trim: wall, roof: atlas.zinc, gable: true }));
      gables.push({ x0: x, y0: y, x1: x + w, y1: y + h, z: floors * floorH, h: ZINC_RISE, ridge: o.properties.ridge, roof: atlas.zinc, wall });
      for (const at of [x + w / 4 - 4, x + w * 3 / 4 + 4]) box(at - GATE_W / 2, out, at + GATE_W / 2, out + 1, 0, GATE_H, atlas.garageTop ?? atlas.garage, atlas.garage);
      box(x + w / 2 - 8, out, x + w / 2 + 8, out + 1, 0, 20, atlas.doorTop ?? atlas.door, atlas.door);
      continue;
    }
    const helipad = part === "helipad", top = floors * floorH;
    const wall = type === "school" ? atlas.school : type === "market" ? atlas.houseWalls[6] : style.sign === "police" ? art.wallPolice : art.wallWhite, hotel = type === "hotel";
    const roof = helipad ? atlas.covers.cement : type === "school" ? atlas.houseRoofs[0] : type === "market" ? atlas.houseRoofs[2] : art.roof;
    const rim = style.sign === "police" ? art.green : hotel ? atlas.colonial.ink.red : atlas.props.metal;
    each(o, (i, j) => {
      const k = key(i, j);
      if (floorsOf.get(k) !== floors) return; // a taller part owns this cell
      cells.set(k, { wall, trim: wall, roof, gable: true });
      flat(i, j, i + tile, j + tile, top + 0.3, roof);
      const b = helipad ? 0 : style.band, low = (dx, dy) => (floorsOf.get(key(i + dx, j + dy)) ?? 0) < floors;
      if (!b) return;
      if (low(0, -tile)) flat(i, j, i + tile, j + b, top + 0.8, rim);
      if (low(0, tile)) flat(i, j + tile - b, i + tile, j + tile, top + 0.8, rim);
      if (low(-tile, 0)) flat(i, j, i + b, j + tile, top + 0.8, rim);
      if (low(tile, 0)) flat(i + tile - b, j, i + tile, j + tile, top + 0.8, rim);
    });

    if (helipad) {
      const s = Math.min(w, h) - 8;
      flat(x + (w - s) / 2, y + (h - s) / 2, x + (w + s) / 2, y + (h + s) / 2, top + 0.8, art.helipad);
    } else if (part === "tower") {
      // beacon and aerial: blue and red side by side in the middle, the mast behind them
      const cx = x + w / 2, cy = y + h / 2;
      box(cx - BEACON - 2, cy - BEACON / 2, cx - 2, cy + BEACON / 2, top, top + BEACON_H, art.blue);
      box(cx + 2, cy - BEACON / 2, cx + BEACON + 2, cy + BEACON / 2, top, top + BEACON_H, art.red);
      box(cx - 1, cy - BEACON - 4, cx + 1, cy - BEACON - 2, top, top + AERIAL_H, atlas.props.dark);
    } else if ((part === "main" || (part === "wing" && type === "hospital")) && !(style.sign && facade(o, art.signs[style.sign]))) {
      const taller = mine.filter((t) => t.name === name && t.properties.floors > floors);
      const at = spot(o, taller, part === "wing" ? Math.min(48, style.cap) : style.cap, style.margin);
      if (at) box(at.x, at.y, at.x + at.s, at.y + at.s, top, top + SIGN_H, art.signs[style.sign], rim);
    }
    if (part === "main") {
      const dy = front === "s" ? y + h : y - 1;
      box(x + w / 2 - 8, dy, x + w / 2 + 8, dy + 1, 0, 20, atlas.doorTop ?? atlas.door, atlas.door);
      if (hotel) box(x + w / 2 - 40, front === "s" ? dy : dy - CANOPY, x + w / 2 + 40, front === "s" ? dy + CANOPY : dy, 8, 11, atlas.colonial.ink.red); // as low as a shop's awning
    }
  }
  return { cells, boxes, decals, gables, flags };
}
