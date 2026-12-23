import test from "node:test";
import assert from "node:assert/strict";
import { paintAtlas } from "../game/city-art.mjs";

function ctx() {
  const fills = [];
  const c = { canvas: {}, fillStyle: "", drawImage() {}, fillRect: (x, y, w, h) => fills.push([c.fillStyle, x, y, w, h]) };
  return { c, fills };
}
const barrio = (a) => [...a.houseWalls.slice(0, 8), ...a.houseRoofs, a.door, a.garage, a.fence, a.patios.grass, a.patios.tile, a.patios.earth, a.patios.soil, a.court, a.line];
const old = (a) => [...a.ground, ...a.roof, ...a.wall, ...a.trim, ...Object.values(a.props), a.crossV,
  ...Object.values(a.signs), ...Object.values(a.awnings), ...Object.values(a.awningsV), a.pump];

test("barrio cells: in the upper 1024 px of a 1024x2048 atlas, no overlap, and no old cell moves", () => {
  const a = paintAtlas(ctx().c, 1024, 2048), b = paintAtlas(ctx().c, 1024);
  assert.equal(a.houseWalls.length, 10);
  assert.equal(a.houseRoofs.length, 3);
  const px = (r) => [r.u0 * 1024, r.v0 * 2048, r.u1 * 1024, r.v1 * 2048];
  assert.deepEqual(old(a).map(px), old(b).map((r) => [r.u0 * 1024, r.v0 * 1024, r.u1 * 1024, r.v1 * 1024]));
  const all = [...new Set([...old(a), ...barrio(a)])]; // ground 4 and 6 are cell 2
  const full = [...a.houseWalls.slice(0, 8), ...a.houseRoofs, a.door];
  for (const r of barrio(a)) {
    const [x0, y0, x1, y1] = px(r), side = full.includes(r) ? 120 : 56;
    assert.deepEqual([x1 - x0, y1 - y0], [side, side]);
    assert.ok(x0 >= 4 && x1 <= 1020 && y1 <= 1020);
  }
  for (const [i, p] of all.entries()) for (const q of all.slice(i + 1))
    assert.ok(p.u1 < q.u0 || q.u1 < p.u0 || p.v1 < q.v0 || q.v1 < p.v0, "overlap");
});

test("the asphalt patio is the asphalt ground cell", () => {
  const a = paintAtlas(ctx().c, 1024, 2048);
  assert.equal(a.patios.asphalt, a.ground[0]);
});

test("house walls have a plain top band (gable ends sample it); house roofs are seamless", () => {
  const { c, fills } = ctx();
  const a = paintAtlas(c, 1024, 2048);
  const cell = (r) => {
    const x0 = r.u0 * 1024, y0 = r.v0 * 2048, px = new Array(120 * 120);
    for (const [col, x, y, w, h] of fills) for (let j = Math.max(y, y0); j < Math.min(y + h, y0 + 120); j++)
      for (let i = Math.max(x, x0); i < Math.min(x + w, x0 + 120); i++) px[(j - y0) * 120 + i - x0] = col;
    return px;
  };
  const walls = a.houseWalls.map(cell);
  for (const w of walls) assert.equal(new Set(w.slice(0, 24 * 120)).size, 1);
  assert.equal(new Set(walls.map((w) => w[0])).size, 10);
  for (const r of a.houseRoofs.map(cell))
    for (let y = 0; y < 120; y++) for (let x = 0; x < 120; x++) assert.equal(r[y * 120 + x], r[((y + 60) % 120) * 120 + ((x + 60) % 120)]);
});

test("2048 wide canvas: old cells keep their pixels; discs and ripple sit at x >= 1024, y < 1024", () => {
  const { c, fills } = ctx();
  const a = paintAtlas(c, 1024, 2048, 2048), b = paintAtlas(ctx().c, 1024, 2048);
  const px = (r, w) => [r.u0 * w, r.v0 * 2048, r.u1 * w, r.v1 * 2048];
  const before = [...old(b), ...barrio(b)];
  assert.deepEqual([...old(a), ...barrio(a)].map((r) => px(r, 2048)), before.map((r) => px(r, 1024)));
  assert.deepEqual(Object.keys(a.disc), ["path", "sand", "water"]);
  const added = [...Object.values(a.disc), a.ripple, a.planks].map((r) => px(r, 2048));
  for (const [i, [x0, y0, x1, y1]] of added.entries()) {
    assert.deepEqual([x1 - x0, y1 - y0], [120, 120]);
    assert.ok(x0 >= 1028 && x1 <= 2044 && y0 >= 4 && y1 <= 1020);
    for (const q of added.slice(i + 1)) assert.ok(x1 < q[0] || q[2] < x0 || y1 < q[1] || q[3] < y0, "overlap");
  }
  // every fill of the whole 128 px cell, gutter included, in cell art coordinates
  const painted = ([x0, y0]) => {
    const px = new Map(), times = new Map();
    for (const [col, x, y, w, h] of fills) if (x >= x0 - 4 && y >= y0 - 4 && x + w <= x0 + 124 && y + h <= y0 + 124)
      for (let j = y - y0; j < y - y0 + h; j++) for (let i = x - x0; i < x - x0 + w; i++) { const k = `${i},${j}`; px.set(k, col); times.set(k, (times.get(k) ?? 0) + 1); }
    return { px, times };
  };
  const [path, sand, water, ripple] = added.slice(0, 4).map(painted);
  const parts = (col) => /^rgba\((\d+,\d+,\d+),([\d.]+)\)$/.exec(col);
  const tones = new Set();
  for (const [i, d] of [path, sand, water].entries()) {
    assert.equal(d.px.size, 128 * 128);
    assert.ok([...d.times.values()].every((n) => n === 1), "the edge replaces the faint fill, it does not add to it");
    const rgb = new Set();
    for (const [k, col] of d.px) {
      const [x, y] = k.split(",").map(Number), r = Math.hypot(x + 0.5 - 60, y + 0.5 - 60), [, tone, alpha] = parts(col);
      rgb.add(tone);
      const round = Math.max(0.1, Math.min(1, 60 - r + 0.5)); // the path's rim is a circle; the sand's and the water's wander inside it
      assert.ok(i ? alpha <= round + 0.01 && alpha >= 0.1 : Math.abs(alpha - round) < 0.006, `alpha ${alpha} at ${k}`);
    }
    assert.ok(rgb.size <= (i === 1 ? 3 : 1), "one colour, or the sand's speckles, also where faint: filtering has nothing darker to blend in");
    tones.add([...rgb][0]);
  }
  assert.equal(tones.size, 3); // each its own
  assert.equal(ripple.px.size, 128 * 128);
  const faint = [...ripple.px.values()].filter((c) => parts(c));
  assert.ok(faint.length > 128 * 128 * 3 / 4, "a few strokes, mostly faint");
  const [, tone, alpha] = parts(faint[0]), solid = new Set([...ripple.px.values()].filter((c) => !parts(c)));
  assert.equal(alpha, "0.1");
  assert.deepEqual([...solid], ["#" + tone.split(",").map((n) => (+n).toString(16).padStart(2, "0")).join("")]);
  assert.equal(a.patios.sidewalk, a.ground[1]);
});

test("planks: boards across with darker gaps, the same at both ends so 32 unit tiles join", () => {
  const { c, fills } = ctx();
  const a = paintAtlas(c, 1024, 2048, 2048), x0 = a.planks.u0 * 2048, y0 = a.planks.v0 * 2048, col = [];
  for (const [colour, x, y, w, h] of fills) if (x === x0 && w === 120 && y >= y0 && y + h <= y0 + 120)
    for (let j = y - y0; j < y - y0 + h; j++) col[j] = colour;
  assert.equal(col.filter(Boolean).length, 120, "every row runs the whole width");
  assert.equal(new Set(col).size, 3);
  const vx = a.planksV.u0 * 2048, down = [];
  for (const [colour, x, y, w, h] of fills) if (h === 120 && y === y0 && x >= vx && x + w <= vx + 120)
    for (let i = x - vx; i < x - vx + w; i++) down[i] = colour;
  assert.deepEqual(down, col, "the turned cell is the same boards, standing up");
  for (let y = 0; y < 100; y++) assert.equal(col[y], col[y + 20], `row ${y}`);
});

test("ladera cells: full cells in the extension, none over another or over the discs and planks", () => {
  const a = paintAtlas(ctx().c, 1024, 2048, 2048);
  const mine = [a.houseWalls[8], a.houseWalls[9], a.zinc, a.slab, a.chalk, a.covers.earth, a.covers.stairs, a.covers.cement];
  const all = [...mine, ...Object.values(a.disc), a.shore.verge, a.shore.wet, ...a.shore.deep, a.ripple, a.planks, a.planksV].map((r) => [r.u0 * 2048, r.v0 * 2048, r.u1 * 2048, r.v1 * 2048]);
  for (const [i, [x0, y0, x1, y1]] of all.entries()) {
    assert.deepEqual([x1 - x0, y1 - y0], [120, 120]);
    assert.ok(x0 >= 1028 && x1 <= 2044 && y0 >= 4 && y1 <= 1020);
    for (const q of all.slice(i + 1)) assert.ok(x1 < q[0] || q[2] < x0 || y1 < q[1] || q[3] < y0, "overlap");
  }
  assert.deepEqual([a.covers.asphalt, a.covers.sidewalk], [a.ground[0], a.ground[1]]);
});

// Pixels of a sign line, gutter included: at(x, y) relative to the plate's top-left.
function plate(line) {
  const { c, fills } = ctx();
  const a = paintAtlas(c, 1024, 2048, 2048);
  fills.length = 0;
  const s = a.signLine(line), x0 = s.uv.u0 * 2048, y0 = s.uv.v0 * 2048, w = s.uv.u1 * 2048 - x0, h = s.uv.v1 * 2048 - y0, px = new Map();
  for (const [col, x, y, fw, fh] of fills) {
    assert.ok([x, y, fw, fh].every(Number.isInteger));
    for (let j = y; j < y + fh; j++) for (let i = x; i < x + fw; i++) px.set(`${i - x0},${j - y0}`, col);
  }
  return { a, s, w, h, at: (x, y) => px.get(`${x},${y}`), px };
}
const white = (p) => [...p.px].filter(([k, col]) => { const [x, y] = k.split(",").map(Number); return col === p.at(0, 0) && x >= 6 && y >= 6 && x < p.w - 6 && y < p.h - 6; }).map(([k]) => k).sort().join(";");

test("sign line: a green plate with a white border that runs on into the gutter, white letters inside", () => {
  const p = plate("CL 16");
  assert.deepEqual([p.s.w, p.w, p.h], [40, 160, 48]);
  assert.equal(p.px.size, 168 * 56);
  for (const [x, y] of [[-4, -4], [0, 0], [163, 51], [80, 2], [2, 24]]) assert.equal(p.at(x, y), p.at(0, 0));
  assert.notEqual(p.at(4, 4), p.at(0, 0));
  assert.ok(white(p).length > 0);
});

test("sign line: painted once; wider for long names, up to 64 units, inside the free part of the extension", () => {
  const { c, fills } = ctx();
  const a = paintAtlas(c, 1024, 2048, 2048), first = a.signLine("CL 16"), n = fills.length;
  assert.equal(a.signLine("cl 16"), first);
  assert.equal(fills.length, n);
  assert.equal(a.signLine("LA ESPERANZA").w, 64);
  const long = a.signLine("AV KINO").w;
  assert.ok(long > 40 && long < 64);
  const rects = [first, a.signLine("LA ESPERANZA")];
  for (let i = 10; i < 20; i++) rects.push(a.signLine(`KR ${i}`), a.signLine(`CALLEJON ${i}`));
  const px = rects.map((r) => [r.uv.u0, r.uv.v0, r.uv.u1, r.uv.v1].map((v) => v * 2048));
  for (const [i, [x0, y0, x1, y1]] of px.entries()) {
    assert.ok(x0 >= 1028 && x1 <= 2044 && y0 >= 260 && y1 <= 1020, `${[x0, y0, x1, y1]}`); // below the ladera cells
    for (const q of px.slice(i + 1)) assert.ok(x1 + 8 <= q[0] || q[2] + 8 <= x0 || y1 + 8 <= q[1] || q[3] + 8 <= y0, "gutters overlap");
  }
});

test("sign font: every letter and digit has its own shape, accents and the tilde too", () => {
  const chars = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ÁÉÍÓÚÑ"];
  const shapes = chars.map((ch) => white(plate(ch)));
  assert.ok(shapes.every(Boolean));
  assert.equal(new Set(shapes).size, chars.length);
});

test("civic cells: the extension's last row, no old cell moves, signs full size, the rest quarters; plates stop above them", () => {
  const { c, fills } = ctx();
  const a = paintAtlas(c, 1024, 2048, 2048), px = (r) => [r.u0 * 2048, r.v0 * 2048, r.u1 * 2048, r.v1 * 2048];
  const signs = Object.values(a.civic.signs).map(px), flats = Object.entries(a.civic).filter(([k]) => k !== "signs").map(([, r]) => px(r));
  assert.deepEqual(Object.keys(a.civic.signs), ["police", "hospital", "health", "school", "market"]);
  assert.equal(flats.length, 10);
  for (const [list, side] of [[signs, 120], [flats, 56]]) for (const [x0, y0, x1, y1] of list) {
    assert.deepEqual([x1 - x0, y1 - y0], [side, side]);
    assert.ok(x0 >= 1028 && x1 <= 2044 && y0 >= 900 && y1 <= 1020);
  }
  const all = [...signs, ...flats];
  for (const [i, p] of all.entries()) for (const q of all.slice(i + 1)) assert.ok(p[2] < q[0] || q[2] < p[0] || p[3] < q[1] || q[3] < p[1], "overlap");
  fills.length = 0;
  let n = 0;
  assert.throws(() => { for (; n < 200; n++) assert.ok(a.signLine(`LA ESPERANZA ${n}`).uv.v1 * 2048 <= 892); }, /no room/);
  assert.ok(n >= 24, `${n} of the longest plates`); // the stations' and the cinemas' are far fewer
});

test("La Candelaria: cells in the extension over no other; the cobble border is one profile, the same both ways", () => {
  const { c, fills } = ctx();
  const a = paintAtlas(c, 1024, 2048, 2048), px = (r) => [r.u0 * 2048, r.v0 * 2048, r.u1 * 2048, r.v1 * 2048].map(Math.round);
  const mine = [a.covers.cobble, a.covers.slab, a.colonial.teja, a.colonial.wall, a.colonial.bloom].map(px);
  const others = [...Object.values(a.disc), a.ripple, a.planks, a.planksV, a.zinc, a.slab, a.chalk, a.covers.earth, a.covers.stairs, a.covers.cement,
    ...Object.values(a.civic.signs), ...Object.entries(a.civic).filter(([k]) => k !== "signs").map(([, r]) => r)].map(px);
  for (const [i, p] of mine.entries()) {
    assert.ok(p[0] >= 1028 && p[2] <= 2044 && p[1] >= 4 && p[3] <= 1020, `${p}`);
    for (const q of [...others, ...mine.slice(i + 1)]) assert.ok(p[2] < q[0] || q[2] < p[0] || p[3] < q[1] || q[3] < p[1], `overlap ${p} ${q}`);
  }
  const [x0, y0] = mine[0], at = new Map();
  for (const [col, x, y, w, h] of fills) if (x >= x0 && y >= y0 && x + w <= x0 + 120 && y + h <= y0 + 120)
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) at.set(`${i - x0},${j - y0}`, col);
  assert.equal(at.size, 120 * 120);
  const side = (f) => [...Array(120).keys()].map((t) => at.get(f(t)));
  const top = side((t) => `${t},0`);
  for (const other of [side((t) => `${t},119`), side((t) => `0,${t}`), side((t) => `119,${t}`), side((t) => `${119 - t},0`)]) assert.deepEqual(other, top);
  // whitewash keeps its top plain for the gable ends
  const [wx, wy] = mine[3];
  for (const [col, x, y] of fills) if (x >= wx && x < wx + 56 && y > wy && y < wy + 11) assert.equal(col, "#f1ede2");
  const { base, wood, plaster } = a.colonial.ink;
  assert.equal(new Set([...base, ...wood, plaster].map((p) => `${p.u0},${p.v0}`)).size, 17);
  for (const p of [...base, ...wood]) assert.ok(p.u0 === p.u1 && p.v0 === p.v1);
});

