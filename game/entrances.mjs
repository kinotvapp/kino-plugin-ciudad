// Where each shop is entered now: on the south front, the one the camera sees. Worked out when the game loads, because the map and
// the register are frozen: the `door` objects stay (they are the flats' doors and the jobs' keys), and a shop's way in is its own.
import { KIND } from "./citizens.mjs";
import { LEANING, postFoot } from "./houses.mjs";
import { spotOf } from "./places.mjs";
import { PROPS } from "./props.mjs";

const T = 32, SHOPS = new Set(["tienda", "panaderia", "drogueria", "corrientazo", "banco", "taller"]);
const PAVED = new Set([1, 5]), GRASS = 2, STREET = new Set([0, 3, 4]); // ground ids
const SIDE_MOST = 12, FAR_MOST = 14, WIDE_MOST = 4; // cells: to the side, in all, of a new front
const HOUSE_COST = 1000; // more than all the walking saved: a house takes a shop only when no stretch can
// What stands on a cell and would be in a doorway, besides what leans (houses.mjs).
const IN_WAY = new Set([...LEANING, "bench", "bush", "bin", "pot", "table", "cafe-table", "rock", "sofa", "basin", "recycler", "stew", "doghouse",
  "geraniums", "bike", "tyres", "fountain", "fountain-stone", "stop"]);
// The middle of the drawn door, of the cell's width: the brick front's and a house's shop have theirs to the left (a wall shows its picture mirrored).
const LEFT = 29 / 120, MIDDLE = 1 / 2, BRICK = 1;
// The houses that turn their back: closed ground a door may open on besides a patio, what a patio's is made of that asks for a step
// before the door, and where one stands in a cell of a yard, off its middle, the first that is clear.
const CLOSED = new Set([6, 7]), BARE = new Set(["grass", "earth", "soil"]), OUTWARD = { n: [0, -1], w: [-1, 0], e: [1, 0] };
const STANDS = [[0, 0], [0, -4], [-5, 0], [5, 0], [-5, -4], [5, -4], [0, -8], [0, -12], [-5, -12], [5, -12]];
const HALF = 5, TOE = 6, HEEL = 14; // the box of somebody's feet, from where they are: half as wide, and from how far to how far below
/** The supermarkets and the Pentecostal churches: [type, column, row, width], the cells of the wall that is their front, nobody's and with no
 *  portal (test/sites.test.mjs). Fixed: what people know must not move. On a house, the house's door moves to the end of it that
 *  the site leaves (movedDoors). */
export const SITES = [["super", 202, 70, 4], ["iglesia", 207, 70, 4], ["super", 261, 84, 4], ["super", 217, 177, 5], ["iglesia", 208, 177, 4],
  ["super", 305, 70, 3], ["iglesia", 329, 124, 3], ["super", 373, 150, 3]];

/** The objects, with a copy of each house whose front a site took: its door is in the end cell the site leaves, said as the `exit`
 *  of a house entered from the south (places.mjs matches the register by the old door first). */
export function movedDoors(objects) {
  return objects.map((o) => {
    const site = o.type === "house" && SITES.find(([, c, r]) => c * T >= o.x && c * T < o.x + o.w && r * T >= o.y && r * T < o.y + o.h);
    if (!site) return o;
    const [, c, r] = site, door = c * T > o.x ? o.x / T : (o.x + o.w) / T - 1;
    return { ...o, exit: { kind: "street", x: door * T + T / 2, c: door, r: r + 1, moved: true } };
  });
}

/** { objects, at }: the map's objects with one "entrance" (shaped like a `door`) per shop that gets one, and the relocated shops'
 *  rects moved to their new front; at: the workplace's key -> { x, y (the pavement before it), door (on the wall), moved }.
 *  kinds: the walk grid (citizens.mjs cityKinds). */
export function entrancesOf(map, kinds) {
  const { cols, rows, objects } = map, at_ = (c, r) => r * cols + c, inside = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows;
  const cellOf = (x, y) => at_(Math.floor(x / T), Math.floor(y / T));
  const tiles = new Array(cols * rows), grounds = new Array(cols * rows); // the map's own answer is slow: asked once a cell
  const tile = (c, r) => inside(c, r) ? tiles[at_(c, r)] ??= map.tileAt("buildings", c, r) ?? 0 : 0;
  const ground = (c, r) => inside(c, r) ? grounds[at_(c, r)] ??= map.tileAt("ground", c, r)?.id ?? -1 : -1;
  const walk = (c, r) => inside(c, r) && kinds[at_(c, r)] === KIND.WALK;

  const taken = new Set(), busy = new Set(), gate = new Set(); // cells of what is somebody's; with something standing; before a door
  for (const o of objects) {
    const { type, x, y, w, h, properties: p } = o;
    if (w > 0 && p.floors && type !== "barrio") for (let r = Math.floor(y / T); r * T < y + h; r++) for (let c = Math.floor(x / T); c * T < x + w; c++) taken.add(at_(c, r));
    if (type === "door") gate.add(cellOf(x, y));
    else if (type === "house") {
      const mid = x + (p.garage ? w / 4 : w / 2), row = p.front === "n" ? y - 1 : y + h;
      for (const [a, half] of p.garage ? [[mid, 6], [x + w * 0.68, 15]] : [[mid, 6]]) for (const px of [a - half, a + half - 1]) gate.add(cellOf(px, row));
    } else if (!w && IN_WAY.has(type) && p.z === undefined) {
      busy.add(cellOf(x, y));
      if (type === "sign") { const foot = postFoot(o); busy.add(cellOf(foot.x, foot.y - 1)); }
    }
  }
  // Where a door may open on: a cell of `ids` one may stand on, with nothing in it.
  const free = (c, r, ids) => walk(c, r) && ids(ground(c, r)) && !tile(c, r) && !busy.has(at_(c, r)) && !gate.has(at_(c, r));
  const paved = (g) => PAVED.has(g), grass = (g) => g === GRASS;

  const doors = objects.filter((o) => o.type === "door" && o.properties.shop);
  const added = [], copies = new Map(), at = new Map(), away = [];
  // The entrance on the wall over the pavement cell (c, r).
  const enter = (door, c, r, lot, moved) => {
    const p = door.properties, key = `${p.shop} ${door.x},${door.y}`, house = lot.house, left = house || tile(c, r - 1).properties.style === BRICK;
    const x = c * T + T / 2, y = r * T + T / 2;
    gate.add(at_(c, r));
    added.push({ ...door, type: "entrance", x, y, properties: { ...p, face: "s", key, x0: lot.x0, y0: lot.y0, w: lot.w, h: lot.h } });
    at.set(key, { x, y, door: { x: c * T + T * (left ? LEFT : MIDDLE), y: r * T }, ...(moved && { moved }) });
  };

  for (const s of objects) {
    if (!SHOPS.has(s.type)) continue;
    const door = doors.find(({ properties: p }) => p.shop === s.type && p.x0 <= s.x && p.x0 + p.w >= s.x + s.w && p.y0 <= s.y && p.y0 + p.h >= s.y + s.h);
    if (!door || door.properties.face === "s") continue; // a sign on a house, or it is entered from the south already
    const r = (s.y + s.h) / T, mid = (s.x + s.w / 2) / T - 0.5;
    const cells = Array.from({ length: s.w / T }, (_, i) => s.x / T + i).filter((c) => tile(c, r - 1)).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b);
    const near = cells.find((c) => free(c, r, paved)), lawn = near === undefined ? cells.find((c) => free(c, r, grass)) : undefined, c = near ?? lawn;
    if (c === undefined) { away.push({ s, door }); continue; }
    const p = door.properties;
    enter(door, c, r, { x0: p.x0, y0: p.y0, w: p.w, h: p.h }, false);
    if (lawn !== undefined) added.push({ id: s.id, name: "", type: "cover", x: c * T, y: r * T, w: T, h: T, properties: { surface: "slab" }, layer: s.layer });
  }

  // Everything joined to `i` by cells that `can`, marked n. The queue is shared: the loading city has no time to spare.
  const queue = new Int32Array(cols * rows);
  const flood = (mark, i, n, can) => {
    let end = 1;
    const put = (k) => { if (!mark[k] && can(k)) { mark[k] = n; queue[end++] = k; } };
    mark[i] = n;
    queue[0] = i;
    for (let head = 0; head < end; head++) {
      const j = queue[head], x = j % cols;
      if (j >= cols) put(j - cols);
      if (j + cols < mark.length) put(j + cols);
      if (x) put(j - 1);
      if (x < cols - 1) put(j + 1);
    }
  };
  // The block a cell is of: joined by what is built or yard, never across a street or a pavement.
  const block = new Int32Array(cols * rows);
  const inBlock = (i) => { const c = i % cols, r = (i - c) / cols; return tile(c, r) !== 0 || (kinds[i] !== KIND.WALK && !STREET.has(ground(c, r))); };
  let blocks = 0;
  const blockOf = (c, r) => {
    const i = at_(c, r);
    if (!block[i] && inBlock(i)) flood(block, i, ++blocks, inBlock);
    return block[i];
  };
  // What one can walk to from the old door, so that nobody is sent where they cannot go.
  const part = new Int32Array(cols * rows), open = (i) => kinds[i] === KIND.WALK || kinds[i] === KIND.CROSS;
  let parts = 0;
  const partOf = (i) => {
    if (!part[i] && open(i)) flood(part, i, ++parts, open);
    return part[i];
  };

  // Free front: a built cell of nobody's with a facade of the city's own walls, pavement before it that is no door's.
  const front = (c, r) => walk(c, r + 1) && !taken.has(at_(c, r)) && !gate.has(at_(c, r + 1)) && tile(c, r)?.properties?.style < 4 && !tile(c, r + 1) && PAVED.has(ground(c, r + 1)); // the cheapest first
  const same = (a, b, r) => tile(a, r).id === tile(b, r).id;
  const slots = [], used = new Set(); // { r, a, b (past the last), house? }
  // Only where one of those that have to move could go.
  const xs = away.map(({ s }) => (s.x + s.w / 2) / T), ys = away.map(({ s }) => (s.y + s.h) / T);
  const c0 = Math.max(0, Math.floor(Math.min(...xs)) - SIDE_MOST - 2), c1 = Math.min(cols - 1, Math.ceil(Math.max(...xs)) + SIDE_MOST + 2);
  const r0 = Math.max(0, Math.floor(Math.min(...ys)) - 1), r1 = Math.min(rows - 1, Math.ceil(Math.max(...ys)) + FAR_MOST);
  for (let r = r0; r < r1; r++) for (let c = c0; c < c1;) {
    if (front(c, r) && front(c + 1, r) && same(c, c + 1, r) && (free(c, r + 1, paved) || free(c + 1, r + 1, paved))) { slots.push({ r, a: c, b: c + 2 }); c += 2; }
    else c++;
  }
  for (const o of objects) {
    const { type, x, y, w, h, properties: p } = o;
    if (type !== "house" || !(p.color < 8) || p.style || p.front === "n") continue;
    const r = (y + h) / T - 1;
    for (let c = x / T; c < (x + w) / T; c++) if (tile(c, r) && !tile(c, r + 1) && free(c, r + 1, paved)) slots.push({ r, a: c, b: c + 1, house: o });
  }

  // All at once: as many shops as can have a front get one, walking the least in all (the cheapest augmenting path, one at a time).
  const edges = away.map(({ s, door }) => {
    const cx = (s.x + s.w / 2) / T, by = (s.y + s.h) / T, own = blockOf(Math.floor(cx), by - 1), from = partOf(cellOf(door.x, door.y)), out = [];
    for (const [k, q] of slots.entries()) {
      const side = (q.a + q.b) / 2 - cx, down = q.r + 1 - by, far = Math.hypot(side, down);
      if (down < 0 || Math.abs(side) > SIDE_MOST || far > FAR_MOST || blockOf(q.a, q.r) !== own || partOf(at_(q.a, q.r + 1)) !== from) continue;
      out.push([k, far + (q.house ? HOUSE_COST : 0)]);
    }
    return out;
  });
  const slotOf = new Array(away.length), shopOf = new Array(slots.length);
  const costOf = (i) => edges[i].find(([k]) => k === slotOf[i])[1];
  for (;;) {
    const dist = edges.map((_, i) => slotOf[i] === undefined ? 0 : Infinity), reach = new Array(slots.length).fill(Infinity), via = [];
    for (let changed = true; changed;) {
      changed = false;
      for (let i = 0; i < edges.length; i++) if (dist[i] < Infinity) for (const [k, cost] of edges[i]) {
        const d = dist[i] + cost;
        if (slotOf[i] === k || d >= reach[k] - 1e-9) continue;
        reach[k] = d; via[k] = i; changed = true;
        const j = shopOf[k];
        if (j !== undefined) dist[j] = d - costOf(j);
      }
    }
    let end = -1;
    for (let k = 0; k < slots.length; k++) if (shopOf[k] === undefined && reach[k] < (end < 0 ? Infinity : reach[end])) end = k;
    if (end < 0) break;
    for (let k = end; k !== undefined;) { const i = via[k], before = slotOf[i]; slotOf[i] = k; shopOf[k] = i; k = before; }
  }
  for (const k of slotOf) if (k !== undefined) for (let c = slots[k].a; c < slots[k].b; c++) used.add(at_(c, slots[k].r));

  for (const [i, { s, door }] of away.entries()) {
    const q = slots[slotOf[i]];
    if (!q) continue;
    let { r, a, b } = q;
    const cx = (s.x + s.w / 2) / T;
    // A stretch grows where cells are left, towards where the shop was, up to its old width.
    if (!q.house) for (const most = Math.min(WIDE_MOST, s.w / T); b - a < most;) {
      const can = (c) => front(c, r) && !used.has(at_(c, r)) && same(c, a, r), left = can(a - 1), right = can(b);
      if (!left && !right) break;
      const c = left && (!right || (a + b) / 2 > cx) ? --a : b++;
      used.add(at_(c, r));
    }
    const floors = q.house ? q.house.properties.floors : tile(a, r).properties.floors, mid = (a + b - 1) / 2;
    const c = q.house ? a : Array.from({ length: b - a }, (_, k) => a + k).filter((x) => free(x, r + 1, paved)).sort((x, y) => Math.abs(x - mid) - Math.abs(y - mid) || x - y)[0];
    const copy = { ...s, x: a * T, y: r * T, w: (b - a) * T, h: T, properties: { ...s.properties, faces: "s", floors }, moved: true };
    copies.set(s, copy);
    enter(door, c, r + 1, { x0: copy.x, y0: copy.y, w: copy.w, h: copy.h, house: !!q.house }, true);
  }
  exits();
  sites(); // last: they take no cell a shop or a house's door wanted
  return { objects: objects.map((o) => copies.get(o) ?? o).concat(added), at };

  // A site's door is in the second cell of four, the third of five; its sign hangs over it (`mid`).
  function sites() {
    for (const [i, o] of movedDoors(objects).entries()) if (o !== objects[i]) copies.set(objects[i], o);
    for (const [i, [type, c, r, w]] of SITES.entries()) {
      const d = c + ((w - 1) >> 1);
      if (!tile(d, r) || !walk(d, r + 1)) continue; // another map
      const x = d * T + T / 2, y = (r + 1) * T + T / 2, key = `${type} ${x},${y}`, floors = tile(d, r).properties.floors;
      added.push({ id: 900000 + i, name: "", type, x: c * T, y: r * T, w: w * T, h: T, properties: { faces: "s", floors, mid: x } },
        { id: 900100 + i, name: "", type: "entrance", x, y, properties: { shop: type, face: "s", key, x0: c * T, y0: r * T, w: w * T, h: T, site: true } });
      at.set(key, { x, y, door: { x, y: (r + 1) * T } });
    }
  }

  // A house that turns its back has another door on this side, `exit` on its copy: { kind, x (its middle), c, r (the cell before
  // it) }. "street": pavement or grass one can walk to from the old door, and the home is entered from there (places.mjs).
  // "yard": closed ground; a patio's has `yard`, the places where one stands in it (yards.mjs), the one before the door first.
  function exits() {
    const stand = new Map(), cover = new Map(), tall = new Map(); // cell -> the rects of what stands on it; its patio; what would hide a door
    const note = (map_, q) => {
      for (let r = Math.floor(q.y / T); r * T < q.y + q.h; r++) for (let c = Math.floor(q.x / T); c * T < q.x + q.w; c++) {
        const i = at_(c, r);
        (map_.get(i) ?? map_.set(i, []).get(i)).push(q);
      }
    };
    for (const o of objects) {
      const { type, x, y, w, h, properties: p } = o;
      if (type === "patio") { for (let r = y / T; r < (y + h) / T; r++) for (let c = x / T; c < (x + w) / T; c++) cover.set(at_(c, r), o); }
      else if (type === "wall" || type === "booth") note(stand, o);
      else if (!w && p.z === undefined && PROPS[type]) {
        const d = PROPS[type], s = d.solid;
        if (s) note(stand, { x: x + s.dx, y: y + s.dy, w: s.w, h: s.h });
        else if (type === "lettuce") note(stand, { x: x - d.w / 2, y: y - d.h / 2, w: d.w, h: d.h });
        else if (IN_WAY.has(type)) note(stand, { x: x - d.w / 2, y: y + d.h / 2 - 8, w: d.w, h: 8 });
        if (LEANING.has(type)) note(tall, { x: x - d.w / 2, y: y - d.h / 2, w: d.w, h: d.h });
      }
    }
    const hits = (map_, x0, y0, x1, y1) => {
      for (let r = Math.floor(y0 / T); r * T < y1; r++) for (let c = Math.floor(x0 / T); c * T < x1; c++) {
        for (const q of map_.get(at_(c, r)) ?? []) if (x0 < q.x + q.w && x1 > q.x && y0 < q.y + q.h && y1 > q.y) return true;
      }
      return false;
    };
    const clear = (yard, x, y) => x - HALF >= yard.x && x + HALF <= yard.x + yard.w && y + TOE >= yard.y && y + HEEL <= yard.y + yard.h && !hits(stand, x - HALF, y + TOE, x + HALF, y + HEEL);
    // The places of a yard that one walks to from the cell (c, r): one a cell, and `next`, those it is straight on to.
    const spots = (yard, c, r) => {
      const pick = (c, r) => {
        if (tile(c, r)) return null;
        for (const [dx, dy] of STANDS) { const x = c * T + T / 2 + dx, y = r * T + T / 2 + dy; if (clear(yard, x, y)) return { x, y, c, r, next: [] }; }
        return null;
      };
      const first = pick(c, r);
      if (!first) return null;
      const out = [first], seen = new Map([[at_(c, r), 0]]);
      for (let i = 0; i < out.length; i++) {
        const a = out[i];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const c2 = a.c + dx, r2 = a.r + dy, k = at_(c2, r2);
          if (c2 * T < yard.x || c2 * T >= yard.x + yard.w || r2 * T < yard.y || r2 * T >= yard.y + yard.h) continue;
          const j = seen.get(k), b = j === undefined ? pick(c2, r2) : out[j];
          if (!b) continue;
          const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2);
          let way = true;
          for (let s = 1; s < n && way; s++) way = clear(yard, a.x + (b.x - a.x) * s / n, a.y + (b.y - a.y) * s / n);
          if (!way) continue;
          if (j === undefined) { seen.set(k, out.length); a.next.push(out.length); out.push(b); } else a.next.push(j);
        }
      }
      return out;
    };
    for (const o of objects) {
      const { type, x, y, w, h, properties: p } = o;
      if (type !== "house" || !OUTWARD[p.front] || p.style === "tower") continue;
      const [dx, dy] = OUTWARD[p.front], along = p.garage ? 4 : 2, old = dx ? { x: dx < 0 ? x : x + w, y: y + h / along } : { x: x + w / along, y };
      const spot = spotOf(map, kinds, Math.floor(old.x / T) - (dx < 0 ? 1 : 0), Math.floor(old.y / T) - (dy < 0 ? 1 : 0), [dx, dy]);
      const r = (y + h) / T, mid = (x + w / 2) / T - 0.5, wall = r * T;
      // Nearest the middle, and one that nothing tall stands before, if there is one.
      const hidden = (c) => hits(tall, c * T + 10, wall - 20, c * T + 22, wall);
      const cells = Array.from({ length: w / T }, (_, i) => x / T + i).filter((c) => r < rows && !tile(c, r)).sort((a, b) => hidden(a) - hidden(b) || Math.abs(a - mid) - Math.abs(b - mid) || a - b);
      let exit = null, ground_ = -1;
      for (const c of cells) {
        if ((free(c, r, paved) || free(c, r, grass)) && (!spot || partOf(at_(c, r)) === partOf(at_(spot[0], spot[1])))) {
          exit = { kind: "street", x: c * T + T / 2, c, r };
          gate.add(at_(c, r));
          if (grass(ground(c, r))) ground_ = c;
          break;
        }
      }
      if (!exit) for (const c of cells) {
        const i = at_(c, r), g = ground(c, r), patio = cover.get(i), px = c * T + T / 2;
        if (walk(c, r) || STREET.has(g) || g === 4 || g < 0 || !(patio || CLOSED.has(g)) || busy.has(i) || hits(stand, px - 6, wall + 4, px + 6, wall + 14)) continue;
        const yard = patio && spots(patio, c, r);
        if (patio && !yard) continue;
        exit = { kind: "yard", x: px, c, r, ...(yard && { yard, ...(BARE.has(patio.properties.surface) && { step: true }) }) };
        if (!patio) ground_ = c;
        break;
      }
      if (!exit) continue;
      copies.set(o, { ...o, exit });
      if (ground_ >= 0) added.push({ id: o.id, name: "", type: "cover", x: ground_ * T, y: wall, w: T, h: T, properties: { surface: "slab" }, layer: o.layer });
    }
  }
}
