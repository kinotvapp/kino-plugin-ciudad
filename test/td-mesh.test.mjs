import test from "node:test";
import assert from "node:assert/strict";
import { buildChunks, visibleChunks } from "../game/kit/td-mesh.mjs";
import { createInset } from "../game/kit/inset.mjs";
import { perspective, lookDown, mul } from "../game/kit/td-math.mjs";

const T = 32, F = 16, PH = 3, PW = 2;
// Atlas rects, all exact in float32 and disjoint, so a quad's first uv says what it is.
const GROUND = { u0: 0, v0: 0, u1: 0.1, v1: 0.1 }, ROOF = { u0: 0.2, v0: 0, u1: 0.3, v1: 0.1 }, WALL = { u0: 0.375, v0: 0.25, u1: 0.5, v1: 0.375 };
const TRIM = { u0: 0.5, v0: 0.5, u1: 0.625, v1: 0.625 };
const PROPS = {
  aircon: { u0: 0.75, v0: 0, u1: 0.8125, v1: 0.0625 }, tank: { u0: 0.75, v0: 0.125, u1: 0.8125, v1: 0.1875 },
  skylight: { u0: 0.75, v0: 0.25, u1: 0.8125, v1: 0.3125 }, yagi: { u0: 0.75, v0: 0.375, u1: 0.8125, v1: 0.4375 },
};
const PROP_RECTS = Object.values(PROPS);

function city(cols, rows, floors, chunk = 16, extra = {}) {
  return buildChunks({
    cols, rows, tile: T, floorH: F, chunk,
    groundAt: () => GROUND,
    buildingAt: (c, r) => { const n = floors(c, r); return n ? { floors: n, roof: ROOF, wall: WALL, trim: TRIM } : null; },
    ...extra,
  });
}
const inRect = (R, u, w) => u >= R.u0 && u <= R.u1 && w >= R.v0 && w <= R.v1;
// Every quad is 4 consecutive vertices of 6 floats; `pred` sees the quad's first vertex at offset i.
function quads(ch, pred = () => true) {
  let n = 0;
  for (let i = 0; i < ch.vertices.length; i += 24) if (pred(ch.vertices, i)) n++;
  return n;
}
const flatQuad = (v, i) => v[i + 2] === v[i + 8] && v[i + 2] === v[i + 14] && v[i + 2] === v[i + 20];
const isWall = (v, i) => inRect(WALL, v[i + 3], v[i + 4]);
const isRoof = (v, i) => inRect(ROOF, v[i + 3], v[i + 4]);
const isGround = (v, i) => inRect(GROUND, v[i + 3], v[i + 4]);
const isParapet = (v, i) => inRect(TRIM, v[i + 3], v[i + 4]);
const isProp = (v, i) => PROP_RECTS.some((R) => inRect(R, v[i + 3], v[i + 4]));
const isFlatCut = (v, i) => inRect(PROPS.yagi, v[i + 3], v[i + 4]);
const isCap = (v, i) => isParapet(v, i) && flatQuad(v, i);
const only = (c0, r0, n) => (c, r) => (c === c0 && r === r0 ? n : 0);
const checker = (c, r) => ((c * 7 + r * 3) % 5 === 0 ? 0 : 1 + ((c + r) % 8));
const f32 = Math.fround;
const [NORTH, EAST, SOUTH, WEST] = [5, 6, 7, 8].map((facing) => 1 + 8 * facing); // shade 1 and the way a wall faces

// Axis-aligned xy rect of a quad, plus its z range.
function box(v, i) {
  const xs = [v[i], v[i + 6], v[i + 12], v[i + 18]], ys = [v[i + 1], v[i + 7], v[i + 13], v[i + 19]], zs = [v[i + 2], v[i + 8], v[i + 14], v[i + 20]];
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), z0: Math.min(...zs), z1: Math.max(...zs) };
}
const overlapArea = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
function collect(ch, pred) { const out = []; for (let i = 0; i < ch.vertices.length; i += 24) if (pred(ch.vertices, i)) out.push(box(ch.vertices, i)); return out; }
// Details are emitted back to back as 5 props quads each (top + 4 sides): `start` is the offset of their first quad.
function details(ch) {
  const out = [], v = ch.vertices;
  for (let i = 0; i < v.length; i += 24) {
    if (!isProp(v, i) || isFlatCut(v, i)) continue;
    for (let k = 0; k < 5; k++) assert.ok(isProp(v, i + k * 24), "a detail is 5 consecutive props quads");
    const g = [0, 1, 2, 3, 4].map((k) => box(v, i + k * 24));
    out.push({ start: i, x0: Math.min(...g.map((b) => b.x0)), y0: Math.min(...g.map((b) => b.y0)), x1: Math.max(...g.map((b) => b.x1)), y1: Math.max(...g.map((b) => b.y1)),
      z0: Math.min(...g.map((b) => b.z0)), z1: Math.max(...g.map((b) => b.z1)), flats: [0, 1, 2, 3, 4].filter((k) => flatQuad(v, i + k * 24)).map((k) => v[i + k * 24 + 2]) });
    i += 4 * 24;
  }
  return out;
}
// Parapet face segments (bottom edges of vertical trim quads) as "x,y" endpoint pairs.
function segments(ch) {
  const out = [];
  for (let i = 0; i < ch.vertices.length; i += 24) {
    if (!isParapet(ch.vertices, i) || flatQuad(ch.vertices, i)) continue;
    const b = box(ch.vertices, i);
    out.push([`${b.x0},${b.y0}`, `${b.x1},${b.y1}`]);
  }
  return out;
}

test("one 2-floor building in a 3x3 map: 8 ground + 1 roof + 8 wall-floor + 4 sides x 3 parapet quads = 29 quads, 58 tris", () => {
  const chunks = city(3, 3, only(1, 1, 2));
  assert.equal(chunks.length, 1);
  const [ch] = chunks;
  assert.equal(ch.tris, 58);
  assert.equal(ch.indices.length, 174);
  assert.equal(quads(ch), 29);
  assert.equal(quads(ch, isWall), 8);
  assert.equal(quads(ch, (v, i) => isRoof(v, i) && v[i + 2] === 32), 1);
  assert.equal(quads(ch, (v, i) => isGround(v, i) && v[i + 2] === 0), 8);
  assert.equal(quads(ch, isParapet), 12);
  assert.equal(quads(ch, isCap), 4);
  assert.equal(ch.maxZ, 32 + PH);
  assert.deepEqual([ch.x0, ch.y0, ch.x1, ch.y1], [0, 0, 96, 96]);
});

test("reference 3x3 block: a 2-floor building covering a 3x3 map is 9 roofs + 24 wall floors + 4 side runs x 3 parapet quads = 90 tris", () => {
  const [ch] = city(3, 3, () => 2);
  assert.equal(quads(ch, isRoof), 9);
  assert.equal(quads(ch, isWall), 24);
  assert.equal(quads(ch, isParapet), 12);
  assert.equal(quads(ch, isGround), 0);
  assert.equal(ch.tris, 90);
});

test("shades: ground 1.0, roof tinted, walls with the way they face, one wall cell per floor", () => {
  const [ch] = city(3, 3, only(1, 1, 2));
  const v = ch.vertices, seen = new Set();
  for (let i = 0; i < v.length; i += 6) {
    const [x, y, z, u, w, s] = v.slice(i, i + 6);
    const q = i - (i % 24);
    if (isGround(v, q)) assert.equal(s, 1);
    if (isRoof(v, q)) assert.ok(s >= f32(0.9) && s <= f32(1.06), `roof tint ${s}`);
    if (!isWall(v, q)) continue;
    seen.add(s);
    if (s === SOUTH) assert.equal(y, 64);
    if (s === NORTH) assert.equal(y, 32);
    if (s === EAST) assert.equal(x, 64);
    if (s === WEST) assert.equal(x, 32);
    // One floor per quad: its top samples the cell top (v0), its bottom v1, so the texture repeats once per floor.
    const top = Math.max(v[q + 2], v[q + 8], v[q + 14], v[q + 20]);
    assert.equal(top - Math.min(v[q + 2], v[q + 8], v[q + 14], v[q + 20]), F);
    assert.equal(w, z === top ? WALL.v0 : WALL.v1);
    assert.ok(u === WALL.u0 || u === WALL.u1);
  }
  assert.deepEqual([...seen].sort(), [NORTH, EAST, SOUTH, WEST]);
});

test("parapet faces: outer continues the wall plane with the wall shade, cap carries the roof tint, inner 0.6; 3 high, 2 thick", () => {
  const [ch] = city(3, 3, only(1, 1, 2));
  const v = ch.vertices;
  let roofShade = null;
  for (let i = 0; i < v.length; i += 24) if (isRoof(v, i)) roofShade = v[i + 5];
  let outer = 0, inner = 0;
  for (let i = 0; i < v.length; i += 24) {
    if (!isParapet(v, i)) continue;
    const b = box(v, i), s = v[i + 5];
    for (let k = 0; k < 4; k++) assert.equal(v[i + k * 6 + 5], s, "one shade per quad");
    if (flatQuad(v, i)) { assert.equal(b.z0, 32 + PH); assert.equal(s, roofShade); assert.ok(b.x1 - b.x0 === PW || b.y1 - b.y0 === PW); continue; }
    assert.deepEqual([b.z0, b.z1], [32, 32 + PH]);
    const onEdge = (b.x0 === b.x1 && (b.x0 === 32 || b.x0 === 64)) || (b.y0 === b.y1 && (b.y0 === 32 || b.y0 === 64));
    if (onEdge) outer++; else inner++;
    if (!onEdge) assert.equal(s, f32(0.6));
    else if (b.y0 === 64 && b.y1 === 64) assert.equal(s, SOUTH);
    else if (b.y0 === 32 && b.y1 === 32) assert.equal(s, NORTH);
    else assert.equal(s, b.x0 === 64 ? EAST : WEST);
  }
  assert.equal(outer, 4);
  assert.equal(inner, 4);
});

test("two adjacent equal-height buildings: 6 walls (12 wall-floor quads at 2 floors), parapet only on the exterior edges (6 edges, 4 runs)", () => {
  const [ch] = city(4, 3, (c, r) => (r === 1 && (c === 1 || c === 2) ? 2 : 0));
  assert.equal(quads(ch, isWall), 12);
  assert.equal(quads(ch, isParapet), 12);
  // Nothing vertical stands on or next to the shared edge x = 64.
  assert.equal(quads(ch, (v, i) => isParapet(v, i) && !flatQuad(v, i) && [62, 64, 66].some((x) => v[i] === x && v[i + 6] === x && v[i + 12] === x)), 0);
  assert.equal(ch.tris, (10 + 2 + 12 + 12) * 2);
});

test("parapet runs: one quad per face along a building side inside a chunk, split at chunk borders and trim changes", () => {
  // 4x2 building (cols 2..5, rows 1..2) over the chunk border at x = 128.
  const chunks = city(8, 4, (c, r) => (c >= 2 && c <= 5 && r >= 1 && r <= 2 ? 2 : 0), 4);
  const north = chunks.flatMap((ch) => collect(ch, (v, i) => isParapet(v, i) && [1, 7, 13, 19].every((k) => v[i + k] === 32)));
  assert.deepEqual(north.map((b) => [b.x0, b.x1]).sort((a, b) => a[0] - b[0]), [[64, 128], [128, 192]]);
  const east = collect(chunks[1], (v, i) => isParapet(v, i) && [0, 6, 12, 18].every((k) => v[i + k] === 192));
  assert.deepEqual(east.map((b) => [b.y0, b.y1]), [[32, 96]]);
  // Two trims along one side: the run breaks where the trim changes.
  const OTHER = { u0: 0.5, v0: 0.75, u1: 0.625, v1: 0.875 };
  const [ch] = buildChunks({ cols: 4, rows: 3, tile: T, floorH: F, chunk: 16, groundAt: () => GROUND,
    buildingAt: (c, r) => (r === 1 && c >= 1 && c <= 2 ? { floors: 2, roof: ROOF, wall: WALL, trim: c === 1 ? TRIM : OTHER } : null) });
  assert.equal(quads(ch, (v, i) => (isParapet(v, i) || inRect(OTHER, v[i + 3], v[i + 4])) && [1, 7, 13, 19].every((k) => v[i + k] === 32)), 2);
});

test("1-floor next to 3-floor: only the taller keeps that wall (above the shorter roof) and gets a parapet on that side", () => {
  const [ch] = city(4, 3, (c, r) => (r === 1 ? (c === 1 ? 1 : c === 2 ? 3 : 0) : 0));
  // short: 3 sides x 1 floor; tall: 3 sides x 3 floors + shared side x 2 floors.
  assert.equal(quads(ch, isWall), 3 + 9 + 2);
  const shared = [];
  for (let i = 0; i < ch.vertices.length; i += 24) if (isWall(ch.vertices, i) && [0, 6, 12, 18].every((k) => ch.vertices[i + k] === 64)) for (let k = 0; k < 4; k++) shared.push(ch.vertices[i + k * 6 + 2]);
  assert.equal(Math.min(...shared), 16);
  assert.equal(Math.max(...shared), 48);
  assert.equal(shared.length, 2 * 4);
  // Parapets: the short one has 3 exterior sides, the tall one 4.
  assert.equal(quads(ch, isParapet), (3 + 4) * 3);
  const atShared = collect(ch, (v, i) => isParapet(v, i) && [0, 6, 12, 18].every((k) => v[i + k] === 64));
  assert.equal(atShared.length, 1, "one outer face on x = 64");
  assert.deepEqual([atShared[0].z0, atShared[0].z1], [48, 48 + PH], "it belongs to the 3-floor");
  assert.equal(quads(ch, (v, i) => isParapet(v, i) && [0, 6, 12, 18].every((k) => v[i + k] === 62)), 0, "the 1-floor has no inner face there");
});

// Closed ring: every parapet face segment endpoint is shared by exactly two segments (outer and inner loops close),
// and no two caps overlap (no z-fighting).
function assertClosed(ch) {
  const deg = new Map();
  for (const [a, b] of segments(ch)) for (const p of [a, b]) deg.set(p, (deg.get(p) ?? 0) + 1);
  for (const [p, n] of deg) assert.equal(n, 2, `parapet endpoint ${p} is used ${n} times`);
  const caps = collect(ch, isCap);
  for (let i = 0; i < caps.length; i++) for (let j = i + 1; j < caps.length; j++) assert.equal(overlapArea(caps[i], caps[j]), 0, `caps ${i},${j} overlap`);
  return caps;
}

test("corners close: single cell, 2x2, L, plus and U shapes give closed parapet loops without overlapping caps", () => {
  assertClosed(city(3, 3, only(1, 1, 2))[0]);
  assertClosed(city(4, 4, (c, r) => (c >= 1 && c <= 2 && r >= 1 && r <= 2 ? 3 : 0))[0]);
  // L: a 3x3 block missing its north-west cell; the inner corner gets a 2x2 post at (32,32).
  const caps = assertClosed(city(3, 3, (c, r) => (c === 0 && r === 0 ? 0 : 1))[0]);
  assert.ok(caps.some((b) => b.x0 === 32 && b.y0 === 32 && b.x1 === 34 && b.y1 === 34), "concave corner post");
  assertClosed(city(5, 5, (c, r) => ((c === 2 && r >= 1 && r <= 3) || (r === 2 && c >= 1 && c <= 3) ? 2 : 0))[0]);
  assertClosed(city(5, 4, (c, r) => (r >= 1 && r <= 2 && c >= 1 && c <= 3 && !(c === 2 && r === 1) ? 4 : 0))[0]);
});

test("a parapet ending beside a taller neighbour is closed by a post at the concave corner", () => {
  // Cell (1,0) is 3 floors; (0,1) and (1,1) are 1 floor. The north parapet of (0,1) ends at x = 32 and the
  // 3-floor wall above (1,1) stands on y = 32: a post at (1,1)'s north-west corner closes the run.
  const [ch] = city(3, 3, (c, r) => (r === 0 && c === 1 ? 3 : r === 1 && c <= 1 ? 1 : 0));
  assert.ok(collect(ch, isCap).some((b) => b.x0 === 32 && b.y0 === 32 && b.x1 === 34 && b.y1 === 34));
});

test("roof details: deterministic, about one per 4 roof cells, inside their cell, clear of the parapet, known sizes, no bottoms", () => {
  const floors = (c, r) => (c >= 1 && c < 31 && r >= 1 && r < 31 ? 1 + (c >> 3) : 0);
  const a = city(32, 32, floors, 32, { props: PROPS }), b = city(32, 32, floors, 32, { props: PROPS });
  assert.deepEqual(Buffer.from(a[0].vertices.buffer), Buffer.from(b[0].vertices.buffer));
  assert.deepEqual(Buffer.from(a[0].indices.buffer), Buffer.from(b[0].indices.buffer));
  const ds = details(a[0]), caps = collect(a[0], isCap), roofs = 30 * 30;
  assert.ok(ds.length > roofs * 0.1 && ds.length < roofs * 0.3, `${ds.length} boxes on ${roofs} roofs`); // the antennas are flat
  const sizes = new Set();
  for (const d of ds) {
    const c = Math.floor(d.x0 / T), r = Math.floor(d.y0 / T), n = floors(c, r);
    assert.ok(n > 0, "on a roof");
    assert.ok(d.x0 > c * T && d.x1 < c * T + T && d.y0 > r * T && d.y1 < r * T + T, "inside its cell");
    assert.equal(d.z0, n * F, "stands on the roof");
    assert.deepEqual(d.flats, [d.z1], "a top and no bottom");
    for (const cap of caps) assert.equal(overlapArea(d, cap), 0, "clear of the parapet");
    if (floors(c, r - 1) < n) assert.ok(d.y0 - r * T >= 4);
    if (floors(c, r + 1) < n) assert.ok(r * T + T - d.y1 >= 4);
    if (floors(c - 1, r) < n) assert.ok(d.x0 - c * T >= 4);
    if (floors(c + 1, r) < n) assert.ok(c * T + T - d.x1 >= 4);
    assert.ok(d.z1 <= a[0].maxZ);
    sizes.add(`${Math.min(d.x1 - d.x0, d.y1 - d.y0)}x${Math.max(d.x1 - d.x0, d.y1 - d.y0)}x${d.z1 - d.z0}`);
  }
  for (const s of sizes) assert.ok(["9x9x4", "8x8x7", "8x12x1"].includes(s), s);
  assert.equal(sizes.size, 3, "all three kinds of box show up");
  assert.equal(details(city(32, 32, floors, 32)[0]).length, 0, "no props, no details");
  assert.notDeepEqual(Buffer.from(city(32, 32, floors, 32, { props: PROPS, seed: 8 })[0].vertices.buffer), Buffer.from(a[0].vertices.buffer), "the seed moves them");
});

test("roof antennas are flat cut-outs over the roof, and a photograph turns with its footprint", () => {
  const [ch] = city(16, 16, (c, r) => (c && r && c < 15 && r < 15 ? 1 : 0), 16, { props: PROPS }), v = ch.vertices, turns = new Set();
  for (let i = 0; i < v.length; i += 24) {
    const q = [0, 6, 12, 18].map((k) => v.subarray(i + k, i + k + 6)), uv = q[0][3];
    const of = Object.keys(PROPS).find((k) => PROPS[k].u0 <= uv && uv <= PROPS[k].u1 && PROPS[k].v0 <= q[0][4] && q[0][4] <= PROPS[k].v1);
    if (of !== "yagi" || q.some((p) => p[2] !== q[0][2])) continue;
    assert.equal(q[0][2], F + 3);
    const w = q[1][0] - q[0][0], d = q[3][1] - q[0][1], turned = d > w, along = turned ? [q[0], q[3]] : [q[0], q[1]];
    assert.deepEqual([Math.max(w, d), Math.min(w, d)], [17, 12]);
    assert.ok(along[0][3] !== along[1][3] && along[0][4] === along[1][4], "u runs along its long side");
    turns.add(turned);
  }
  assert.equal(turns.size, 2);
});

test("a standing picture with a phase is a chunk of its own, on its own corners", () => {
  const uv = { u0: 0.5, v0: 0.5, u1: 0.6, v1: 0.6 }, quad = [[0, 0, 30, 0.5, 0.5], [8, 0, 30, 0.6, 0.5], [8, 20, 2, 0.6, 0.6], [0, 20, 2, 0.5, 0.6]];
  const ch = city(4, 4, () => 0, 4, { decals: [{ x0: 0, y0: 0, x1: 8, y1: 20, quad, uv, phase: 1 }] }).at(-1);
  assert.deepEqual([ch.phase, ch.maxZ, ch.tris], [1, 30, 2]);
  assert.deepEqual([0, 6, 12, 18].map((i) => [...ch.vertices.slice(i, i + 3)]), [[0, 0, 30], [8, 0, 30], [8, 20, 2], [0, 20, 2]]);
});

test("per-building tint: uniform within a same-floors component, the same across a chunk border, within 0.9..1.06", () => {
  // Building A: cols 2..5 (crosses the chunk border at col 4), rows 1..2, 2 floors; building B: col 0, 3 floors.
  const floors = (c, r) => (c >= 2 && c <= 5 && r >= 1 && r <= 2 ? 2 : c === 0 ? 3 : 0);
  const chunks = city(8, 4, floors, 4);
  assert.equal(chunks.length, 2);
  const tints = new Map();
  for (const ch of chunks) {
    const v = ch.vertices;
    for (let i = 0; i < v.length; i += 24) {
      if (!isRoof(v, i) && !isCap(v, i)) continue;
      const key = isRoof(v, i) ? v[i + 2] : v[i + 2] - PH;
      if (!tints.has(key)) tints.set(key, new Set());
      for (let k = 0; k < 4; k++) {
        const s = v[i + k * 6 + 5];
        assert.ok(s >= f32(0.9) && s <= f32(1.06));
        tints.get(key).add(s);
      }
    }
  }
  assert.equal(tints.get(32).size, 1, "building A: one tint for roofs and caps in both chunks");
  assert.equal(tints.get(48).size, 1, "building B: one tint");
  // Many separate buildings do not all share one tint.
  const many = new Set();
  for (const ch of city(32, 32, (c, r) => (c % 3 && r % 3 ? 2 : 0), 32)) for (let i = 0; i < ch.vertices.length; i += 24) if (isRoof(ch.vertices, i)) many.add(ch.vertices[i + 5]);
  assert.ok(many.size > 20, `${many.size} tints`);
});

test("64x64 with chunk 16: 16 chunks tiling the map, every index inside its chunk and below 65536", () => {
  const chunks = city(64, 64, checker, 16, { props: PROPS });
  assert.equal(chunks.length, 16);
  const corners = new Set();
  for (const ch of chunks) {
    assert.equal(ch.x1 - ch.x0, 512);
    assert.equal(ch.y1 - ch.y0, 512);
    assert.equal(ch.x0 % 512, 0);
    assert.equal(ch.y0 % 512, 0);
    corners.add(`${ch.x0},${ch.y0}`);
    assert.ok(ch.vertices instanceof Float32Array && ch.indices instanceof Uint16Array);
    assert.equal(ch.tris * 3, ch.indices.length);
    const nv = ch.vertices.length / 6;
    assert.ok(nv <= 65536);
    for (const i of ch.indices) assert.ok(i < nv);
    assert.ok(ch.maxZ <= 8 * F + 14);
  }
  assert.equal(corners.size, 16);
});

test("worst case (8-floor checkerboard) still fits Uint16 indices", () => {
  const [ch] = city(16, 16, (c, r) => ((c + r) % 2 ? 8 : 0), 16, { props: PROPS });
  assert.equal(quads(ch, isWall), 128 * 4 * 8);
  assert.equal(quads(ch, isParapet), 128 * 4 * 3);
  for (const i of ch.indices) assert.ok(i < ch.vertices.length / 6);
});

test("upper: the walls over the ground floor, apart, for the windows that light up", () => {
  const [ch] = city(3, 3, only(1, 1, 3)), v = ch.vertices;
  assert.equal(ch.upper.length, 4 * 2 * 6);
  for (const i of ch.upper) assert.ok(isWall(v, 6 * (i - (i % 4))) && v[6 * i + 2] >= F);
});

test("visibleChunks returns exactly the chunks a rect touches, into the caller's array", () => {
  const chunks = city(64, 64, checker), out = [];
  assert.equal(visibleChunks(chunks, { x: 500, y: 500, w: 40, h: 40 }, out), 4);
  assert.deepEqual(out.slice(0, 4).map((c) => `${c.x0},${c.y0}`).sort(), ["0,0", "0,512", "512,0", "512,512"]);
  assert.equal(visibleChunks(chunks, { x: 600, y: 1100, w: 100, h: 100 }, out), 1);
  assert.equal(out[0].x0, 512);
  assert.equal(out[0].y0, 1024);
  assert.equal(visibleChunks(chunks, { x: -900, y: 0, w: 100, h: 100 }, out), 0);
});

// lookDown mirrors the axes (det -1). Proof for frontFace(CW) + cullFace(BACK): every emitted triangle winds
// counter-clockwise around an outward normal in world space, and lands clockwise on screen exactly when the camera
// is on its outer side. A parapet is a solid prism under its cap; a detail's faces point away from its own centre.
test("winding: outward normals, clockwise on screen iff facing the camera", () => {
  const cols = 16, rows = 16, chunks = city(cols, rows, checker, 8, { props: PROPS });
  const prisms = chunks.flatMap((ch) => collect(ch, isCap));
  const solid = (x, y, z) => {
    if (z < 0) return true;
    const c = Math.floor(x / T), r = Math.floor(y / T);
    if (c >= 0 && r >= 0 && c < cols && r < rows && z < checker(c, r) * F) return true;
    return prisms.some((p) => x > p.x0 && x < p.x1 && y > p.y0 && y < p.y1 && z < p.z0 && z > p.z0 - PH);
  };
  const p = new Float32Array(16), view = new Float32Array(16), m = new Float32Array(16);
  const ndc = (x, y, z) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w]; };
  let front = 0, back = 0, props = 0;
  for (const [ex, ey, ez] of [[256, 256, 333], [40, 470, 533], [500, 20, 400]]) {
    mul(m, perspective(p, Math.PI / 3, 16 / 9, 100, 700), lookDown(view, ex, ey, ez));
    for (const ch of chunks) {
      const v = ch.vertices, centre = new Map();
      for (const d of details(ch)) {
        const cen = [0, 1, 2].map((k) => { let s = 0; for (let j = 0; j < 20; j++) s += v[d.start + j * 6 + k]; return s / 20; });
        for (let k = 0; k < 5; k++) centre.set(d.start + k * 24, cen);
      }
      for (let t = 0; t < ch.indices.length; t += 3) {
        const [a, b, c] = [ch.indices[t] * 6, ch.indices[t + 1] * 6, ch.indices[t + 2] * 6];
        const e1 = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]], e2 = [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]];
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const len = Math.hypot(...n);
        const g = [0, 1, 2].map((k) => (v[a + k] + v[b + k] + v[c + k]) / 3);
        const cen = centre.get(a - (a % 24));
        if (isFlatCut(v, a - (a % 24))) assert.ok(n[2] > 0, "an antenna faces up");
        else if (cen) {
          // The mean of a box's 20 vertices lies inside it.
          assert.ok(n[0] * (g[0] - cen[0]) + n[1] * (g[1] - cen[1]) + n[2] * (g[2] - cen[2]) > 0, `detail triangle ${t / 3} faces inward`);
          props++;
        } else {
          const at = (s) => solid(g[0] + (s * n[0]) / len, g[1] + (s * n[1]) / len, g[2] + (s * n[2]) / len);
          assert.ok(!at(1) && at(-1), `triangle ${t / 3} of chunk ${ch.x0},${ch.y0} faces inward`);
        }
        const facing = n[0] * (ex - v[a]) + n[1] * (ey - v[a + 1]) + n[2] * (ez - v[a + 2]);
        if (Math.abs(facing) < 1e-6) continue;
        const [p0, p1, p2] = [ndc(v[a], v[a + 1], v[a + 2]), ndc(v[b], v[b + 1], v[b + 2]), ndc(v[c], v[c + 1], v[c + 2])];
        const area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (p1[1] - p0[1]);
        assert.equal(area < 0, facing > 0);
        if (facing > 0) front++; else back++;
      }
    }
  }
  assert.ok(front > 0 && back > 0 && props > 0);
});

const BOX_TOP = { u0: 0.875, v0: 0, u1: 0.9375, v1: 0.0625 }, BOX_SIDE = { u0: 0.875, v0: 0.125, u1: 0.9375, v1: 0.1875 };
const aBox = (x0, y0, x1, y1, z0 = 20, z1 = 23) => ({ x0, y0, x1, y1, z0, z1, top: BOX_TOP, side: BOX_SIDE });
const isTop = (v, i) => inRect(BOX_TOP, v[i + 3], v[i + 4]), isSide = (v, i) => inRect(BOX_SIDE, v[i + 3], v[i + 4]);

test("boxes: a top and four shaded sides, no bottom, outward normals, in the chunk holding the centre", () => {
  const chunks = city(8, 4, () => 0, 4, { boxes: [aBox(40, 40, 60, 50)] });
  const [ch, other] = chunks;
  assert.equal(quads(ch, isTop), 1);
  assert.equal(quads(ch, isSide), 4);
  assert.equal(quads(other, (v, i) => isTop(v, i) || isSide(v, i)), 0);
  assert.equal(ch.maxZ, 23);
  assert.deepEqual(collect(ch, isTop)[0], { x0: 40, y0: 40, x1: 60, y1: 50, z0: 23, z1: 23 });
  const v = ch.vertices, shades = [], cen = [50, 45, 21.5];
  for (let i = 0; i < v.length; i += 24) if (isSide(v, i)) shades.push(v[i + 5]);
  assert.deepEqual(shades, [SOUTH, NORTH, EAST, WEST]);
  let tris = 0;
  for (let t = 0; t < ch.indices.length; t += 3) {
    const [a, b, c] = [ch.indices[t] * 6, ch.indices[t + 1] * 6, ch.indices[t + 2] * 6];
    if (!isTop(v, a - (a % 24)) && !isSide(v, a - (a % 24))) continue;
    const e1 = [0, 1, 2].map((k) => v[b + k] - v[a + k]), e2 = [0, 1, 2].map((k) => v[c + k] - v[a + k]);
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    assert.ok([0, 1, 2].reduce((s, k) => s + n[k] * ((v[a + k] + v[b + k] + v[c + k]) / 3 - cen[k]), 0) > 0, `triangle ${t / 3} faces inward`);
    tris++;
  }
  assert.equal(tris, 10);
});

test("boxes grow the chunk bounds, so an overhang stays visible; without boxes the output is unchanged", () => {
  const [ch] = city(8, 4, () => 0, 4, { boxes: [aBox(-10, -4, 20, 8), aBox(100, 120, 140, 138)] });
  assert.deepEqual([ch.x0, ch.y0, ch.x1, ch.y1], [-10, -4, 140, 138]);
  const plain = city(16, 16, checker, 8, { props: PROPS }), empty = city(16, 16, checker, 8, { props: PROPS, boxes: [] });
  assert.deepEqual(empty, plain);
});

const SLOPE = { u0: 0.875, v0: 0.25, u1: 0.9375, v1: 0.3125 }, END = { u0: 0.875, v0: 0.375, u1: 0.9375, v1: 0.4375 };
const isSlope = (v, i) => inRect(SLOPE, v[i + 3], v[i + 4]), isEnd = (v, i) => inRect(END, v[i + 3], v[i + 4]);
const aGable = (x0, y0, x1, y1, ridge = "x", z = 16, h = 12) => ({ x0, y0, x1, y1, z, h, ridge, roof: SLOPE, wall: END });
// Non-degenerate triangles of the quads `pred` picks: unit normal and centroid.
function faces(ch, pred) {
  const v = ch.vertices, out = [];
  for (let t = 0; t < ch.indices.length; t += 3) {
    const [a, b, c] = [ch.indices[t] * 6, ch.indices[t + 1] * 6, ch.indices[t + 2] * 6];
    if (!pred(v, a - (a % 24))) continue;
    const e1 = [0, 1, 2].map((k) => v[b + k] - v[a + k]), e2 = [0, 1, 2].map((k) => v[c + k] - v[a + k]);
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], len = Math.hypot(...n);
    if (len) out.push({ n: n.map((k) => k / len), g: [0, 1, 2].map((k) => (v[a + k] + v[b + k] + v[c + k]) / 3), s: v[a + 5], area: len / 2 });
  }
  return out;
}
const gabled = (cells, floorsFlat = () => 0, extra = {}) => buildChunks({
  cols: 6, rows: 4, tile: T, floorH: F, chunk: 16, groundAt: () => GROUND,
  buildingAt: (c, r) => (cells(c, r) ? { floors: 1, roof: ROOF, wall: WALL, trim: TRIM, gable: true } : floorsFlat(c, r) ? { floors: floorsFlat(c, r), roof: ROOF, wall: WALL, trim: TRIM } : null),
  ...extra,
});

test("a gable cell has walls but no flat roof, parapet or detail", () => {
  const [ch] = gabled((c, r) => r === 1 && c >= 1 && c <= 3, () => 0, { props: PROPS });
  assert.equal(quads(ch, isWall), 8);
  assert.equal(quads(ch, (v, i) => isRoof(v, i) || isParapet(v, i) || isProp(v, i)), 0);
});

for (const ridge of ["x", "y"]) {
  test(`gable, ridge ${ridge}: two tiled slopes facing up and out with different shades, two closed triangular ends`, () => {
    const g = aGable(32, 32, 128, 112, ridge);
    const [ch] = city(8, 4, () => 0, 16, { gables: [g] });
    const along = ridge === "x" ? 0 : 1, across = 1 - along, mid = [80, 72][across];
    const slopes = faces(ch, isSlope), shades = new Map();
    for (const f of slopes) {
      const side = Math.sign(f.g[across] - mid);
      assert.ok(f.n[2] > 0 && f.n[across] * side > 0 && Math.abs(f.n[along]) < 1e-9, "outward and up");
      shades.set(side, (shades.get(side) ?? new Set()).add(f.s));
    }
    assert.equal(shades.size, 2);
    assert.equal(new Set([...shades.get(-1), ...shades.get(1)]).size, 2);
    // Plan coverage is exactly the rect; no quad spans more than a tile; heights run from the eave to the ridge.
    const quadsOf = collect(ch, isSlope);
    assert.equal(quadsOf.reduce((s, b) => s + (b.x1 - b.x0) * (b.y1 - b.y0), 0), 96 * 80);
    for (const b of quadsOf) assert.ok(b.x1 - b.x0 <= T && b.y1 - b.y0 <= T);
    assert.equal(Math.min(...quadsOf.map((b) => b.z0)), 16);
    assert.equal(Math.max(...quadsOf.map((b) => b.z1)), 28);
    const ends = faces(ch, isEnd), span = [96, 80], lo = [32, 32];
    assert.equal(ends.length, 2);
    for (const f of ends) {
      const side = Math.sign(f.g[along] - lo[along] - span[along] / 2);
      assert.ok(Math.abs(f.n[along] - side) < 1e-9, "outward");
      assert.equal(f.area, (span[across] * 12) / 2);
    }
    assert.equal(ch.maxZ, 28);
  });
}

test("a gable next to an equal or lower flat neighbour leaves no hole: parapet ends and posts are closed", () => {
  // Flat cells (1,1) and (2,1), gable at (3,1): the flat pair's north and south parapets stop at x = 96 with an end face.
  const flatPair = (c, r) => (r === 1 && c >= 1 && c <= 2 ? 1 : 0);
  const [ch] = gabled((c, r) => c === 3 && r === 1, flatPair);
  const caps = collect(ch, isCap);
  assert.ok(caps.every((b) => b.x1 <= 96), "no parapet on the gable or between them");
  const ends = faces(ch, isParapet).filter((f) => f.g[0] === 96 && f.n[0] === 1);
  assert.equal(ends.reduce((s, f) => s + f.area, 0), 2 * PW * PH);
  // Lower flat neighbour: the gable keeps its wall above it.
  const [low] = buildChunks({ cols: 4, rows: 3, tile: T, floorH: F, chunk: 16, groundAt: () => GROUND,
    buildingAt: (c, r) => (r !== 1 || c < 1 || c > 2 ? null : { floors: c === 1 ? 2 : 1, roof: ROOF, wall: WALL, trim: TRIM, gable: c === 1 }) });
  assert.equal(faces(low, isWall).filter((f) => f.n[0] === 1 && f.g[0] === 64).length, 2);
  // Concave corner post beside a gable: (1,1) flat, gable north of it, flat west of it, nothing north-west.
  const [post] = gabled((c, r) => c === 1 && r === 0, (c, r) => (r === 1 && c <= 1 ? 1 : 0));
  assert.ok(faces(post, isParapet).some((f) => f.n[1] === -1 && f.g[1] === 32 && f.g[0] > 32 && f.g[0] < 34), "post face toward the gable");
});

test("decals: one upward quad each, in the chunk holding the centre; gables and decals grow bounds and maxZ", () => {
  const chunks = city(8, 4, () => 0, 4, { decals: [{ x0: 100, y0: -6, x1: 140, y1: 20, z: 40, uv: BOX_TOP }], gables: [aGable(120, 100, 200, 140)] });
  const [ch, other] = chunks;
  assert.equal(quads(ch, isTop), 1);
  assert.equal(quads(other, isTop), 0);
  assert.ok(faces(ch, isTop).every((f) => f.n[2] === 1));
  assert.deepEqual([ch.x0, ch.y0, ch.x1, ch.y1, ch.maxZ], [0, -6, 140, 128, 40]);
  assert.deepEqual([other.x0, other.x1, other.y1, other.maxZ], [120, 256, 140, 28]);
  assert.deepEqual(city(16, 16, checker, 8, { props: PROPS, gables: [], decals: [] }), city(16, 16, checker, 8, { props: PROPS }));
});

test("a free quad, as a gable or a decal: its own corners, uvs and shade, and it grows maxZ", () => {
  const quad = [[0, 0, 5, 0.1, 0.2], [8, 0, 9, 0.3, 0.2], [8, 8, 9, 0.3, 0.4], [0, 8, 5, 0.1, 0.4]], item = { x0: 0, y0: 0, x1: 8, y1: 8, quad, shade: 0.5 };
  for (const list of ["gables", "decals"]) {
    const [c] = buildChunks({ cols: 1, rows: 1, tile: 32, floorH: 32, chunk: 16, groundAt: () => null, buildingAt: () => null, [list]: [item] });
    assert.deepEqual([c.tris, c.maxZ, c.vertices.length], [2, 9, 24]);
    assert.deepEqual([...c.vertices.slice(6, 12)].map((n) => +n.toFixed(3)), [8, 0, 9, 0.3, 0.2, 0.5]);
  }
});

test("a free quad, as a gable or a decal: its own corners, uvs and shade, and it grows maxZ", () => {
  const quad = [[0, 0, 5, 0.1, 0.2], [8, 0, 9, 0.3, 0.2], [8, 8, 9, 0.3, 0.4], [0, 8, 5, 0.1, 0.4]], item = { x0: 0, y0: 0, x1: 8, y1: 8, quad, shade: 0.5 };
  for (const list of ["gables", "decals"]) {
    const [c] = buildChunks({ cols: 1, rows: 1, tile: 32, floorH: 32, chunk: 16, groundAt: () => null, buildingAt: () => null, [list]: [item] });
    assert.deepEqual([c.tris, c.maxZ, c.vertices.length], [2, 9, 24]);
    assert.deepEqual([...c.vertices.slice(6, 12)].map((n) => +n.toFixed(3)), [8, 0, 9, 0.3, 0.2, 0.5]);
  }
});

test("the ground's brightness: by place at each corner, so cells and chunks agree on their borders; the ground's decals take it, others not", () => {
  const uv = { u0: 0, v0: 0, u1: 0.1, v1: 0.1 }, real = { u0: 1.1, v0: 0, u1: 1.2, v1: 0.1 }, bright = (x, y) => 1 + ((x * 7 + y * 13) % 50) / 1000;
  const chunks = buildChunks({ cols: 8, rows: 8, tile: 32, floorH: 32, chunk: 4, groundAt: () => real, buildingAt: () => null, groundShade: bright,
    decals: [{ x0: 40, y0: 40, x1: 60, y1: 60, z: 0.5, uv: real }, { x0: 64, y0: 64, x1: 96, y1: 96, z: 0.4, uv }, { x0: 64, y0: 64, x1: 96, y1: 96, z: 40, uv: real }] });
  const seen = new Map();
  let lit = 0, plain = 0;
  for (const { vertices: v } of chunks) for (let i = 0; i < v.length; i += 6) {
    const [x, y, z, , , shade] = v.subarray(i, i + 6), k = `${x},${y}`;
    if (z > 1 || Math.fround(0.4) === z) { assert.equal(shade, 1); plain++; continue; }
    assert.ok(Math.abs(shade - bright(x, y)) < 1e-6);
    if (seen.has(k)) assert.equal(shade, seen.get(k));
    seen.set(k, shade);
    lit += z > 0 ? 1 : 0;
  }
  assert.deepEqual([lit, plain], [4, 8]);
});

test("soft decals: in chunks of their own after the others, row by row, the wear first, each corner with how much of it shows", () => {
  const at = (x, y, wear) => ({ x0: x, y0: y, x1: x + 10, y1: y + 10, z: 0.8, soft: true, wear, quad: [[x, y, 0.8, 1.5, 0.5, 0], [x + 10, y, 0.8, 1.6, 0.5, 1], [x + 10, y + 10, 0.8, 1.6, 0.6, 1], [x, y + 10, 0.8, 1.5, 0.6, 0]] });
  const plain = { cols: 8, rows: 8, tile: 32, floorH: 32, chunk: 4, groundAt: () => ({ u0: 0, v0: 0, u1: 1, v1: 1 }), buildingAt: () => null };
  const chunks = buildChunks({ ...plain, decals: [at(5, 200), at(200, 5), at(5, 5, false), at(20, 30, true)] }), soft = chunks.filter((c) => c.soft);
  assert.deepEqual(chunks.slice(0, 4), buildChunks(plain));
  assert.deepEqual(soft.map((c) => [c.x0, c.y0, c.x1, c.y1, c.tris, c.wear]), [[5, 5, 30, 40, 4, 6], [200, 5, 210, 15, 2, 0], [5, 200, 15, 210, 2, 0]]);
  assert.deepEqual([...soft[0].vertices], [at(20, 30), at(5, 5)].flatMap((d) => d.quad.flat()).map(Math.fround), "the worn one before the painted one");
  assert.deepEqual([...soft[0].indices], [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
});

test("the walls whose windows light up are of the atlas, whose glass is marked; the ground's texture has no part in them", () => {
  const uv = { u0: 0.2, v0: 0, u1: 0.3, v1: 0.1 }, real = { u0: 1.1, v0: 0, u1: 1.2, v1: 0.1 };
  const [c] = buildChunks({ cols: 4, rows: 4, tile: 32, floorH: 32, chunk: 4, groundAt: () => real, buildingAt: (x, y) => (x === 1 && y === 1 ? { floors: 3, roof: uv, wall: uv } : null), decals: [{ x0: 0, y0: 0, x1: 32, y1: 32, z: 0.5, uv: real }] });
  assert.equal(c.upper.length, 4 * 2 * 6);
  for (const k of c.upper) assert.ok(c.vertices[k * 6 + 3] < 1 && c.vertices[k * 6 + 5] >= 5 * 8);
});

test("wallAt: one floor of one side takes its own uv, with as many vertices", () => {
  const own = { u0: 0.5, v0: 0.5, u1: 0.6, v1: 0.6 };
  const map = { cols: 3, rows: 3, tile: 32, floorH: 32, chunk: 16, groundAt: () => null, parapetH: 0,
    buildingAt: (c, r) => (c === 1 && r === 1 ? { floors: 2, roof: { u0: 0, v0: 0, u1: 0.1, v1: 0.1 }, wall: { u0: 0, v0: 0, u1: 0.1, v1: 0.1 } } : null) };
  const [plain] = buildChunks(map), [mine] = buildChunks({ ...map, wallAt: (c, r, side, floor) => (side === "s" && floor === 1 ? own : undefined) });
  assert.equal(mine.vertices.length, plain.vertices.length);
  const changed = [];
  for (let i = 0; i < mine.vertices.length; i += 6) if (mine.vertices[i + 3] !== plain.vertices[i + 3]) changed.push([...mine.vertices.slice(i, i + 3)]);
  assert.equal(changed.length, 4);
  for (const [, y, z] of changed) assert.ok(y === 64 && z >= 32 && z <= 64);
});

test("each chunk draws what is on top first, and what is of one height in the order it came", () => {
  const uv = (u) => ({ u0: u, v0: 0, u1: u + 0.01, v1: 1 }), at = (z, u) => ({ x0: 0, y0: 0, x1: 32, y1: 32, z, uv: uv(u) });
  const [c] = buildChunks({ cols: 2, rows: 1, tile: 32, floorH: 32, chunk: 16, groundAt: () => uv(0.1), buildingAt: (x) => (x ? { floors: 1, roof: uv(0.2), wall: uv(0.3) } : null), decals: [at(0.3, 0.5), at(0.9, 0.6), at(0.3, 0.7)] });
  const quads = Array.from({ length: c.indices.length / 6 }, (_, q) => [0, 1, 2, 5].map((k) => c.vertices.subarray(c.indices[6 * q + k] * 6)));
  const low = quads.map((q) => Math.min(...q.map((p) => p[2])));
  assert.deepEqual(low, [...low].sort((a, b) => b - a));
  assert.deepEqual(quads.filter((q, i) => low[i] > 0 && low[i] < 0.5).map((q) => Math.round(10 * q[0][3])), [5, 7]);
  assert.equal(new Set(c.indices).size, c.vertices.length / 6, "none is lost");
});

test("narrow (the camera turned): an east or west side shows that much of its plain wall, and no window of wallAt; not narrow, as ever", () => {
  const mesh = { cols: 3, rows: 3, tile: T, floorH: T, chunk: 16, groundAt: () => null, buildingAt: (c, r) => (c === 1 && r === 1 ? { floors: 1, roof: ROOF, wall: WALL, gable: true } : null), wallAt: () => TRIM };
  const inset = createInset({ cols: 3, rows: 3, tile: T, floorH: T, floorsAt: (c, r) => (c === 1 && r === 1 ? 1 : 0), sameAt: () => 1 });
  const us = (narrow) => {
    const [{ vertices: v }] = buildChunks({ ...mesh, inset, narrow }), found = {};
    for (let o = 0; o < v.length; o += 24) {
      const xs = [0, 6, 12, 18].map((k) => v[o + k]), side = xs.every((x) => x === 2 * T) ? "e" : xs.every((x) => x === T) ? "w" : null;
      if (side) found[side] = [...new Set([0, 6, 12, 18].map((k) => v[o + k + 3]))].sort();
    }
    return found;
  };
  assert.deepEqual(us(1), { e: [TRIM.u0, TRIM.u1], w: [TRIM.u0, TRIM.u1] });
  const slice = [WALL.u0, Math.fround(WALL.u0 + (WALL.u1 - WALL.u0) * 0.05)];
  assert.deepEqual(us(0.05), { e: slice, w: slice });
});
