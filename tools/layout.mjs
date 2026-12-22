// Puts the pieces drawn by make_city.mjs in the order of the real Bogotá, north to the left: Chicó, the city, San Cristóbal.
// Moves cells and objects, patches the seams and fills the new land with woods. Plan: docs/superpowers/plans/2026-12-22-orden-de-barrios.md
const ASPHALT = 0, SIDEWALK = 1, GRASS = 2, CROSSWALK = 3, WATER = 4, TREES = 6;

export const CANVAS = { W: 400, H: 272 };
export const CITY_AT = [176, 56]; // where cell 0,0 of the old map goes, for the city and San Cristóbal; multiples of 8 keep the people's sectors
// Rows and columns, ends included, that avenues to come will take; Avenida El Dorado will go on down from the city, 3 cells free on each side.
export const CARRERA_30 = [222, 228], PRIMERA_DE_MAYO = [CITY_AT[0] + 161, CITY_AT[0] + 168];
export const elDorado = (cols) => { const c = CITY_AT[0] + cols.findIndex((a, i) => a === "A" && cols[i + 1] === "A" && cols[i + 2] === "A"); return [c - 3, c + 5]; };
// the first column of each street of the city that runs up and down, but for the ring's sides
export const callesOf = (cols) => cols.flatMap((a, i) => (a === "A" && cols[i - 1] !== "A" && i > 4 && i < OLD.CITY_W - 5 ? [CITY_AT[0] + i] : []));
export const CENTRO = CITY_AT[0] + 39; // its first column, in the middle of Calle 16
export const OLD = { W: 224, H: 168, CITY_W: 168, SOUTH: 107, CHICO_H: 58, HILL: 166 }; // SOUTH: the street the city and Chicó shared, now each has its own; CHICO_H: Chicó's rows from ring street to ring street
const LAGO = 144, LAGO_JOIN = 4; // the row where the winding street ends in the east; it lines up with this street of the city
// Chicó goes to the left edge, at the height where its winding street runs straight on into a street of the city.
export const chicoAt = (streets) => [0, CITY_AT[1] + streets[LAGO_JOIN].y - LAGO];
// The streets of the city (old rows) that run on into Chicó: the wide avenue and its neighbours; the last one is the winding street's.
export const joining = (streets) => streets.slice(LAGO_JOIN - 2, LAGO_JOIN + 1);
const LINK = [[163.5, 110.5], [163.8, 114], [162.4, 118.5], [163.3, 122.8], [165.9, 125]]; // old cells: from the city's corner to the footpath that used to start at Chicó's street

// tools: make_city.mjs' own helpers. p: what its drawPieces returned.
export function compose(p, seed, { mulberry32, object, int, str, placer, artBox, hit, smooth, nearRect, propBox, edge }) {
  const { W, H } = CANVAS, rnd = mulberry32(seed + 7000), int_ = (n) => Math.floor(rnd() * n), jit = (n) => (rnd() * 2 - 1) * n;
  const ground = new Array(W * H).fill(TREES), bld = new Array(W * H).fill(0), flipped = new Set(), placed = new Uint8Array(W * H);
  const at = (c, r) => r * W + c, chico = chicoAt(p.calles);
  const copy = (c0, r0, c1, r1, [dx, dy]) => {
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
      const i = r * OLD.W + c, j = at(c + dx, r + dy);
      ground[j] = p.ground[i]; bld[j] = p.bld[i]; placed[j] = 1;
      if (p.flipped.has(i)) flipped.add(j);
    }
  };
  copy(1, 1, OLD.HILL, OLD.SOUTH + 3, CITY_AT);
  copy(OLD.HILL, 1, OLD.W - 1, OLD.H - 1, CITY_AT);
  copy(1, OLD.SOUTH, OLD.HILL, OLD.H - 1, chico);
  const [cx, cy] = CITY_AT, [zx, zy] = chico, S = OLD.SOUTH;
  const set = (c, r, id) => { ground[at(c, r)] = id; flipped.delete(at(c, r)); };
  const apron = (c, r) => { ground[at(c, r)] = ASPHALT; flipped.add(at(c, r)); };

  // The shared street, once for each side: crosswalks and T aprons only where a street of its own side meets it, and bends at its ends.
  const ring = (c) => c === 3 || c === 4 || c === OLD.CITY_W - 5 || c === OLD.CITY_W - 4;
  const meets = (cls, c, reach) => Array.from({ length: 2 * reach + 1 }, (_, k) => c - reach + k).some((k) => cls[k] === "A" && !ring(k));
  // out: the row outside the street, `inward`: from it towards the neighbourhood
  const side = ([dx, dy], cls, out, inward) => {
    for (let c = 3; c < OLD.CITY_W - 3; c++) for (const r of [S, S + 1]) set(c + dx, r + dy, cls[c] !== "A" && meets(cls, c, 2) ? CROSSWALK : ASPHALT);
    for (const c of [3, 4, OLD.CITY_W - 5, OLD.CITY_W - 4]) for (const k of [3, 4]) set(c + dx, out + inward * k + dy, ASPHALT);
    for (let c = 1; c < OLD.HILL; c++) { set(c + dx, out + dy, SIDEWALK); if (meets(cls, c, 1) || (c >= 2 && c <= 5) || (c >= OLD.CITY_W - 6 && c <= OLD.CITY_W - 3)) apron(c + dx, out + dy); }
    for (const c of [2, OLD.CITY_W - 3]) for (let k = 0; k < 4; k++) apron(c + dx, out + inward * k + dy);
  };
  side(CITY_AT, p.cols, S + 2, -1);
  side(chico, p.zcols, S - 1, 1);
  // Chicó's own side of it has no Ts from the city any more
  for (let c = 5; c <= OLD.CITY_W - 6; c++) if (p.zcols[c] !== "A") set(c + zx, S + 2 + zy, SIDEWALK);

  const joins = joining(p.calles).map(({ y, h }) => ({ y: y + cy, h }));
  for (const { y, h } of joins) {
    const straight = y === LAGO + zy;
    for (let k = -1; k <= h; k++) {
      const street = k >= 0 && k < h;
      set(cx + 2, y + k, street ? CROSSWALK : SIDEWALK); // a 4-way has no left turns, so no apron opposite the new street
      if (street) for (let c = zx + OLD.CITY_W - 3; c < cx + 3; c++) set(c, y + k, c < zx + OLD.CITY_W - 1 || c > cx ? CROSSWALK : ASPHALT);
      else for (const c of [OLD.CITY_W - 5, OLD.CITY_W - 4]) for (const r of [y + k, y + k + Math.sign(k)]) set(c + zx, r, CROSSWALK);
      if (!straight) apron(zx + OLD.CITY_W - 6, y + k); else if (!street) set(zx + OLD.CITY_W - 3, y + k, SIDEWALK);
    }
  }

  // objects: each with its piece; the footpath's first cells were drawn for a sidewalk that is gone
  const shift = (list, [dx, dy]) => { for (const o of list) { o.x += dx * 32; o.y += dy * 32; } return list; };
  const gone = (o) => o.type === "patio" && o.properties[0].value === "sidewalk" && o.x < (OLD.HILL + 1) * 32 && o.y >= (S + 4) * 32;
  p.hill.props = p.hill.props.filter((o) => !gone(o));
  for (const l of [p.city.shops, p.city.houses, p.city.props, p.hill.shops, p.hill.houses, p.hill.props]) shift(l, CITY_AT);
  for (const l of [p.zone.houses, p.zone.props]) shift(l, chico);
  const moved = (b) => ({ ...b, x: b.x + cx, y: b.y + cy });
  const dense = (pts) => pts.slice(1).flatMap((q, i) => Array.from({ length: 16 }, (_, k) => [0, 1].map((j) => pts[i][j] + (q[j] - pts[i][j]) * (k + 1) / 16)));
  const cellsOf = (b) => {
    const out = [];
    for (let r = Math.floor(b.y / 32); r * 32 < b.y + b.h; r++) for (let c = Math.floor(b.x / 32); c * 32 < b.x + b.w; c++) out.push([c, r]);
    return out;
  };
  const brush = (pts, radius) => new Set(dense([pts[0], ...pts]).flatMap(([x, y]) => cellsOf({ x: x - radius, y: y - radius, w: radius * 2, h: radius * 2 })
    .filter(([c, r]) => nearRect(x, y, { x: c * 32, y: r * 32, w: 32, h: 32 }) < radius).map(([c, r]) => at(c, r))));
  const abs = (o) => o.polyline.map((q) => [o.x + q.x, o.y + q.y]);

  // sidewalks that no street needs any more go back to lawn, or to the path that crosses them
  const near = (c, r, test) => [-1, 0, 1].some((dr) => [-1, 0, 1].some((dc) => test(at(c + dc, r + dr))));
  const paved = (i) => ground[i] === ASPHALT || ground[i] === CROSSWALK;
  // a footpath that ended where an apron is now stops on the sidewalk behind it
  for (const o of p.zone.props.filter((q) => q.type === "path")) {
    const r = o.properties[0].value / 2, end = () => { const q = o.polyline.at(-1), x = o.x + q.x, y = o.y + q.y; return cellsOf({ x: x - r, y: y - r, w: 2 * r, h: 2 * r }).some(([c, k]) => paved(at(c, k)) && nearRect(x, y, { x: c * 32, y: k * 32, w: 32, h: 32 }) < r); };
    while (end()) o.polyline.pop();
  }
  const trodden = new Set([...p.zone.props, ...p.hill.props].filter((o) => o.type === "path").flatMap((o) => [...brush(abs(o), o.properties[0].value / 2)]));
  const lawn = new Set();
  const back = (c, r) => { const i = at(c, r); if (ground[i] === SIDEWALK && !near(c, r, paved)) { ground[i] = trodden.has(i) ? GRASS : TREES; lawn.add(i); } };
  for (let c = 6; c <= OLD.CITY_W - 7; c++) back(c + zx, S + 3 + zy);
  for (let r = S + 4; r < OLD.H - 1; r++) back(OLD.HILL + cx, r + cy);
  const walks = new Set(); // new sidewalk
  for (let r = 1; r < H - 1; r++) for (let c = 1; c < W - 1; c++) if ((ground[at(c, r)] === TREES || trodden.has(at(c, r))) && ground[at(c, r)] !== SIDEWALK && !bld[at(c, r)] && near(c, r, paved)) { ground[at(c, r)] = SIDEWALK; walks.add(at(c, r)); }
  // and what would stand on a new street or sidewalk goes; only a crown may hang over a sidewalk
  const over = (o) => o.point && cellsOf(artBox(o.type, o.x, o.y)).some(([c, r]) => paved(at(c, r)) || (walks.has(at(c, r)) && !o.type.startsWith("tree")));
  p.zone.props = p.zone.props.filter((o) => !(o.type === "patio" && o.properties[0].value === "sidewalk" && (lawn.has(at(o.x / 32, o.y / 32)) || paved(at(o.x / 32, o.y / 32)))) && !over(o));
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c += r === 0 || r === H - 1 ? 1 : W - 1) bld[at(c, r)] = edge;

  const props = []; // new ones, after every older object
  const { rect, put } = placer(rnd, props);
  const link = smooth(LINK.map(([c, r]) => [(c + cx) * 32, (r + cy) * 32]), false);
  object(props, "path", link[0][0], link[0][1], 0, 0, [int("width", 32)], { polyline: link.map(([x, y]) => ({ x: x - link[0][0], y: y - link[0][1] })) });
  const steps = brush(link, 16);
  for (const i of steps) if (ground[i] === TREES) ground[i] = GRASS;
  // path ends are round: the sidewalk is painted back over them
  for (const i of [...steps, ...[...walks].filter((j) => trodden.has(j))]) if (ground[i] === SIDEWALK) rect("patio", { x: (i % W) * 32, y: Math.floor(i / W) * 32, w: 32, h: 32 }, [str("surface", "sidewalk")]);
  for (const i of trodden) if (ground[i] === TREES) ground[i] = GRASS;

  // the creek runs on to both edges of the map
  const creek = p.hill.props.find((o) => o.type === "stream"), course = abs(creek);
  const onward = ([x, y], to) => {
    const step = Math.sign(to - y), out = [];
    for (let x0 = x, x1; y !== to; x0 = x1) {
      x1 = Math.max((OLD.HILL + 5 + cx) * 32, Math.min((OLD.HILL + 11 + cx) * 32, x0 + jit(96)));
      const len = 12 + int_(5);
      for (let k = 1; k <= len && y !== to; k++) { const t = k / len; y += step * 32; out.push([Math.round(x0 + (x1 - x0) * t * t * (3 - 2 * t)), y]); }
    }
    return out;
  };
  const all = [...onward(course[0], 32).reverse(), ...course, ...onward(course.at(-1), (H - 1) * 32)], flow = dense(all);
  Object.assign(creek, { x: all[0][0], y: all[0][1], polyline: all.map(([x, y]) => ({ x: x - all[0][0], y: y - all[0][1] })) });
  for (const [x, y] of flow) for (const [c, r] of cellsOf({ x: x - 20, y: y - 20, w: 40, h: 40 })) {
    if (ground[at(c, r)] === TREES && !bld[at(c, r)] && Math.hypot(c * 32 + 16 - x, r * 32 + 16 - y) < 20) ground[at(c, r)] = WATER;
  }

  woods();
  function woods() {
    // cells to the nearest street or path
    const far = new Int16Array(W * H).fill(-1), todo = [];
    ground.forEach((id, i) => { if (id <= CROSSWALK && !bld[i]) { far[i] = 0; todo.push(i); } });
    for (const i of todo) for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < W * H && far[j] < 0) { far[j] = far[i] + 1; todo.push(j); }
    // land kept for later plans: the avenues (bare), La Candelaria over the Centro, the Plaza and the public buildings under the
    // city, San Cristóbal's park
    const dorado = elDorado(p.cols), within = (v, [lo, hi]) => v >= lo && v <= hi;
    const kept = (c, r) => {
      if (within(c, PRIMERA_DE_MAYO) || (r > cy + S && within(c, dorado)) || (c < OLD.HILL + cx && within(r, CARRERA_30))) return "road";
      if (c >= OLD.HILL + cx && r >= OLD.H + cy) return "park";
      return (r < cy && c >= CENTRO && c < cx + 109) || (r > cy + S && c >= cx && c < cx + 109) ? "site" : "";
    };
    const boxes = new Map(), keys = (b) => cellsOf(b).map(([c, r]) => at(c, r)), wet = new Set(brush(all, 24));
    const add = (type, x, y) => {
      x = Math.round(x); y = Math.round(y);
      const b = artBox(type, x, y), k = keys(b);
      if (type === "tree-small") b.h += 1; // its trunk reaches half a unit past its art
      if (b.x < 32 || b.y < 32 || b.x + b.w > (W - 1) * 32 || b.y + b.h > (H - 1) * 32) return false; // cell numbers wrap round at the edges
      if (k.some((i) => ground[i] !== TREES || kept(i % W, Math.floor(i / W)) === "road" || bld[i] || placed[i] || far[i] < (kept(i % W, Math.floor(i / W)) ? 5 : 2) || wet.has(i))) return false;
      // Kino's box fits between any two of them
      const gap = propBox[type].solid ? 9 : 0, wide = { x: b.x - gap, y: b.y - gap, w: b.w + 2 * gap, h: b.h + 2 * gap };
      if (keys(wide).some((i) => boxes.get(i)?.some((q) => hit(q, wide)))) return false;
      for (const i of keys(b)) boxes.set(i, [...(boxes.get(i) ?? []), b]);
      put(type, x, y); return true;
    };
    const land = [];
    for (let i = 0; i < W * H; i++) if (ground[i] === TREES && !bld[i] && !placed[i]) land.push(i);
    // thick where somebody on a street or a path sees it, thin beyond; the phone draws it all
    const share = (i) => ({ road: 0, park: 0, site: 0.12 })[kept(i % W, Math.floor(i / W))] ?? (far[i] < 4 ? 0.3 : far[i] < 15 ? 1 : 0.14);
    for (let n = 0; n < land.length / 42; n++) {
      const i = land[int_(land.length)], leafy = rnd();
      if (rnd() >= share(i)) continue;
      const x = (i % W) * 32 + 16, y = Math.floor(i / W) * 32 + 16;
      for (let k = 0, want = 4 + int_(6); k < 26 && want; k++) {
        const roll = rnd(), type = roll < 0.06 ? "rock" : roll < 0.3 ? "bush" : rnd() < leafy * 0.7 ? "pine" : rnd() < 0.4 ? "tree" : "tree-small";
        const px = x + jit(125), py = y + jit(105);
        if (kept(Math.floor(px / 32), Math.floor(py / 32)) !== "park" && add(type, px, py)) want--;
      }
    }
    const open = land.filter((i) => kept(i % W, Math.floor(i / W)) === "park");
    for (let n = 0; n < 16; n++) { const i = open[int_(open.length)]; add(["tree", "tree-small", "pine"][int_(3)], (i % W) * 32 + 16, Math.floor(i / W) * 32 + 16); }
  }

  return { ground, bld, flipped, chico, joins, props, lots: p.lots.map(moved), uses: p.uses.map((u) => ({ ...u, lot: moved(u.lot) })), park: moved(p.park), plaza: moved(p.plaza),
    spawn: { c: p.spawn.c + cx, r: p.spawn.r + cy }, way: p.hill.way.map(([c, r]) => [c + cx, r + cy]), alleyCells: new Set([...p.hill.alleyCells].map((i) => at(i % OLD.W + cx, Math.floor(i / OLD.W) + cy))) };
}
