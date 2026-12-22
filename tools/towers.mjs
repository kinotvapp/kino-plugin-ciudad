// Apartment towers on the lawn along the outer side of Chicó's ring, above and below it: inside the ring, houses and footpaths leave
// room for two at most. Own random stream, run after the layout, so nothing else moves.
// Plan: docs/superpowers/plans/2026-12-22-torres-de-chico.md
const SIDEWALK = 1, GRASS = 2, TREES = 6;
const BRICK = 1, WHITE = 2; // the old city's wall styles with much glass
const HOMES = 150;
const SIDE = 3; // cells of garden beside a tower
// The two sides: the sidewalk row a tower faces (from Chicó's top row), how many towers, and the garden cells in front. Below
// the ring the sidewalk is behind the tower on screen, where its walls lean over it: one cell more.
const ROWS = [{ front: "s", line: 106, count: 5, gap: 2 }, { front: "n", line: 166, count: 4, gap: 3 }];
const FIRST = 6, LAST = 160; // Chicó's columns along the ring

// In building order: people say "el apartamento 502 de la Torre Los Cerezos", so a name is as fixed as a plate.
const NAMES = ["Torre Los Cerezos", "Torre del Virrey", "Torre Los Urapanes", "Torre Santa Bárbara", "Torre del Parque", "Torre Los Nogales", "Torre del Lago", "Torre La Cabrera", "Torre Los Magnolios", "Torre El Retiro"];

export function towers(seed, { ground, bld, cols: W, chico: [zx, zy], woods }, { mulberry32, object, int, str, placer, artBox, hit, PROP_BOX }) {
  const rnd = mulberry32(seed + 8000), int_ = (n) => Math.floor(rnd() * n);
  const houses = [], props = [], sites = [];
  const { rect, put } = placer(rnd, props);
  const at = (c, r) => r * W + c;
  const every = (x0, y0, x1, y1, ok) => { for (let r = y0; r < y1; r++) for (let c = x0; c < x1; c++) if (!ok(c, r)) return false; return true; };
  const lawn = (c, r) => ground[at(c, r)] === TREES && !bld[at(c, r)];
  const px = (x0, y0, x1, y1) => ({ x: x0 * 32, y: y0 * 32, w: (x1 - x0) * 32, h: (y1 - y0) * 32 });
  const total = ROWS.reduce((n, s) => n + s.count, 0);

  let homes = 0, i = 0;
  let named = 0;
  for (const { front, line, count, gap } of ROWS) {
    const slot = Math.floor((LAST - FIRST) / count), down = front === "s";
    for (let k = 0; k < count; k++, i++) {
      const w = 5 + int_(3), h = 4 + int_(3), floors = 5 + int_(3), style = i % 2 ? WHITE : BRICK;
      // one per slot of the row, so no two can touch; off the bits of sidewalk that stick out where a Calle meets the ring
      const y = down ? zy + line - gap - h : zy + line + 1 + gap;
      const garden = (x) => px(x - SIDE, down ? y : y - gap, x + w + SIDE, down ? y + h + gap : y + h);
      const fits = Array.from({ length: slot - w - 2 * SIDE - 1 }, (_, n) => zx + FIRST + k * slot + SIDE + n).filter((x) => {
        const g = garden(x);
        return every(x - SIDE, g.y / 32, x + w + SIDE, (g.y + g.h) / 32, lawn) && every(x - SIDE, zy + line, x + w + SIDE, zy + line + 1, (c, r) => ground[at(c, r)] === SIDEWALK);
      });
      if (!fits.length) throw new Error(`towers(${seed}): no free lawn in slot ${k} facing ${front}`);
      const x = fits[int_(fits.length)], site = garden(x);
      sites.push(site);

      const up = floors - 1; // the ground floor is the lobby
      const flats = up * Math.max(2, Math.min(4, Math.round((HOMES - homes) / ((total - i) * up))));
      homes += flats;
      for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) bld[at(c, r)] = 8 + style * 8 + floors;
      object(houses, "house", x * 32, y * 32, w * 32, h * 32, [int("floors", floors), int("color", style), str("roof", "flat"), str("style", "tower"), str("front", front), int("homes", flats), { name: "lobby", type: "bool", value: true }], { name: NAMES[named++] });

      // the garden's own frame: u cells along the front, v cells from the sidewalk inwards
      const cell = (u, v) => [x + u, down ? y + h + gap - 1 - v : y - gap + v];
      const spot = (u, v) => cell(u, v).map((n) => n * 32 + 16);
      const span = (a, b) => px(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]) + 1, Math.max(a[1], b[1]) + 1);
      const mid = w >> 1, walkway = span(cell(mid, 0), cell(mid, gap - 1));
      for (let v = 0; v < gap; v++) { const [c, r] = cell(mid, v); ground[at(c, r)] = GRASS; }
      rect("cover", walkway, [str("surface", "sidewalk")]);
      const drive = span(cell(w + 1, 0), cell(w + 1, gap + 1));
      rect("patio", drive, [str("surface", "asphalt")]);
      const [lc, lr] = cell(mid - 1, 0), lodge = { x: lc * 32 + 5, y: lr * 32 + 5, w: 22, h: 22 };
      rect("booth", lodge);
      const taken = [lodge, walkway, drive];

      // solid feet leave room to walk round the tower
      const round = { x: x * 32 - 16, y: y * 32 - 16, w: w * 32 + 32, h: h * 32 + 32 };
      const add = (type, [cx, cy], on) => {
        const b = artBox(type, cx, cy), f = PROP_BOX[type].solid;
        if (taken.some((t) => t !== on && hit(t, b)) || (f && hit(round, { x: cx + f[0], y: cy + f[1], w: f[2], h: f[3] }))) return false;
        if (!every(Math.floor(b.x / 32), Math.floor(b.y / 32), Math.ceil((b.x + b.w) / 32), Math.ceil((b.y + b.h) / 32), lawn)) return false;
        taken.push(b); put(type, cx, cy); return true;
      };
      for (let n = 0, cars = 1 + int_(2); n < cars; n++) add("car", [drive.x + 16, drive.y + 26 + n * 50], drive);
      for (const side of [-1, 1]) [[2, 0], [2, 1], [3, 0], [3, 1], [4, 0], [4, 1]].some(([u, v]) => add("lamp", spot(mid + side * u, v)));
      [[-3, 0], [3, 0], [-2, 0], [-3, 1], [3, 1], [-4, 0], [4, 1]].some(([u, v]) => add("bench", spot(mid + u, v)));
      for (const u of [-1, 1]) add("bush", spot(mid + u, gap - 1)); // flowers by the door
      for (let u = -SIDE; u < w + SIDE; u++) add("bush", spot(u, 0)); // the hedge

      // behind some: a pool or a small court
      if (i % 3 !== 2) {
        const yard = span(cell(0, gap + h + 1), cell(3, gap + h + 2));
        if (i % 3 === 0) add("pool", [yard.x + yard.w / 2, yard.y + yard.h / 2]);
        else rect("court", yard);
        sites.push(yard);
      }
    }
  }
  // the woods give way to the gardens and a cell round them
  const wide = sites.map((s) => ({ x: s.x - 32, y: s.y - 32, w: s.w + 64, h: s.h + 64 }));
  for (let n = woods.length - 1; n >= 0; n--) {
    const o = woods[n];
    if (o.point && wide.some((s) => hit(s, artBox(o.type, o.x, o.y)))) woods.splice(n, 1);
  }
  return { houses, props, sites };
}
