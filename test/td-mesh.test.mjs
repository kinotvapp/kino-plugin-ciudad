import test from "node:test";
import assert from "node:assert/strict";
import { buildChunks, visibleChunks } from "../game/kit/td-mesh.mjs";
import { perspective, lookDown, mul } from "../game/kit/td-math.mjs";

const T = 32, F = 16;
const GROUND = { u0: 0, v0: 0, u1: 0.1, v1: 0.1 }, ROOF = { u0: 0.2, v0: 0, u1: 0.3, v1: 0.1 }, WALL = { u0: 0.375, v0: 0.25, u1: 0.5, v1: 0.375 }; // exact in float32

function city(cols, rows, floors, chunk = 16) {
  return buildChunks({
    cols, rows, tile: T, floorH: F, chunk,
    groundAt: () => GROUND,
    buildingAt: (c, r) => { const n = floors(c, r); return n ? { floors: n, roof: ROOF, wall: WALL } : null; },
  });
}
// Every quad is 4 consecutive vertices of 6 floats; `pred` sees the quad's first vertex at offset i.
function quads(ch, pred = () => true) {
  let n = 0;
  for (let i = 0; i < ch.vertices.length; i += 24) if (pred(ch.vertices, i)) n++;
  return n;
}
const isWall = (v, i) => v[i + 5] < 1;
const only = (c0, r0, n) => (c, r) => (c === c0 && r === r0 ? n : 0);
const checker = (c, r) => ((c * 7 + r * 3) % 5 === 0 ? 0 : 1 + ((c + r) % 8));

test("one 2-floor building in a 3x3 map: 8 ground + 1 roof + 8 wall-floor quads = 17 quads, 34 tris, roof at z 32", () => {
  const chunks = city(3, 3, only(1, 1, 2));
  assert.equal(chunks.length, 1);
  const [ch] = chunks;
  assert.equal(ch.tris, 34);
  assert.equal(ch.indices.length, 102);
  assert.equal(quads(ch), 17);
  assert.equal(quads(ch, isWall), 8);
  assert.equal(quads(ch, (v, i) => !isWall(v, i) && v[i + 2] === 32), 1);
  assert.equal(quads(ch, (v, i) => !isWall(v, i) && v[i + 2] === 0), 8);
  assert.equal(ch.maxZ, 32);
  assert.deepEqual([ch.x0, ch.y0, ch.x1, ch.y1], [0, 0, 96, 96]);
});

test("shades: roof and ground 1.0, south wall 0.85, east/west 0.7, north 0.55; each wall floor maps the whole wall cell", () => {
  const [ch] = city(3, 3, only(1, 1, 2));
  const v = ch.vertices, seen = new Set();
  for (let i = 0; i < v.length; i += 6) {
    const [x, y, z, u, w, s] = v.slice(i, i + 6);
    seen.add(Math.round(s * 100) / 100);
    if (s === 1) assert.ok(z === 0 || z === 32);
    if (Math.abs(s - 0.85) < 1e-6) assert.equal(y, 64);
    if (Math.abs(s - 0.55) < 1e-6) assert.equal(y, 32);
    if (Math.abs(s - 0.7) < 1e-6) assert.ok(x === 32 || x === 64);
    if (s < 1) {
      // One floor per quad: its top samples the cell top (v0), its bottom v1, so the texture repeats once per floor.
      const q = i - (i % 24), top = Math.max(v[q + 2], v[q + 8], v[q + 14], v[q + 20]);
      assert.equal(top - Math.min(v[q + 2], v[q + 8], v[q + 14], v[q + 20]), F);
      assert.equal(w, z === top ? WALL.v0 : WALL.v1);
      assert.ok(u === WALL.u0 || u === WALL.u1);
    }
  }
  assert.deepEqual([...seen].sort(), [0.55, 0.7, 0.85, 1]);
});

test("two adjacent equal-height buildings: 6 walls (12 wall-floor quads at 2 floors), not 8", () => {
  const [ch] = city(4, 3, (c, r) => (r === 1 && (c === 1 || c === 2) ? 2 : 0));
  assert.equal(quads(ch, isWall), 12);
  assert.equal(ch.tris, (10 + 2 + 12) * 2);
});

test("1-floor next to 3-floor: only the taller keeps that wall, and only above the shorter roof", () => {
  const [ch] = city(4, 3, (c, r) => (r === 1 ? (c === 1 ? 1 : c === 2 ? 3 : 0) : 0));
  // short: 3 sides x 1 floor; tall: 3 sides x 3 floors + shared side x 2 floors.
  assert.equal(quads(ch, isWall), 3 + 9 + 2);
  const shared = [];
  for (let i = 0; i < ch.vertices.length; i += 6) if (ch.vertices[i] === 64 && ch.vertices[i + 5] === Math.fround(0.7)) shared.push(ch.vertices[i + 2]);
  assert.equal(Math.min(...shared), 16);
  assert.equal(Math.max(...shared), 48);
  assert.equal(shared.length, 2 * 4);
});

test("64x64 with chunk 16: 16 chunks tiling the map, every index inside its chunk and below 65536", () => {
  const chunks = city(64, 64, checker);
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
    assert.ok(ch.maxZ <= 8 * F);
  }
  assert.equal(corners.size, 16);
});

test("worst case (8-floor checkerboard) still fits Uint16 indices", () => {
  const [ch] = city(16, 16, (c, r) => ((c + r) % 2 ? 8 : 0));
  assert.equal(quads(ch, isWall), 128 * 4 * 8);
  for (const i of ch.indices) assert.ok(i < ch.vertices.length / 6);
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
// is on its outer side.
test("winding: outward normals, clockwise on screen iff facing the camera", () => {
  const cols = 16, rows = 16, chunks = city(cols, rows, checker, 8);
  const solid = (x, y, z) => {
    if (z < 0) return true;
    const c = Math.floor(x / T), r = Math.floor(y / T);
    return c >= 0 && r >= 0 && c < cols && r < rows && z < checker(c, r) * F;
  };
  const p = new Float32Array(16), view = new Float32Array(16), m = new Float32Array(16);
  const ndc = (x, y, z) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w]; };
  let front = 0, back = 0;
  for (const [ex, ey, ez] of [[256, 256, 333], [40, 470, 533], [500, 20, 400]]) {
    mul(m, perspective(p, Math.PI / 3, 16 / 9, 100, 700), lookDown(view, ex, ey, ez));
    for (const ch of chunks) {
      const v = ch.vertices;
      for (let t = 0; t < ch.indices.length; t += 3) {
        const [a, b, c] = [ch.indices[t] * 6, ch.indices[t + 1] * 6, ch.indices[t + 2] * 6];
        const e1 = [v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]], e2 = [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]];
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const len = Math.hypot(...n);
        const g = [0, 1, 2].map((k) => (v[a + k] + v[b + k] + v[c + k]) / 3);
        const at = (s) => solid(g[0] + (s * n[0]) / len, g[1] + (s * n[1]) / len, g[2] + (s * n[2]) / len);
        assert.ok(!at(1) && at(-1), `triangle ${t / 3} of chunk ${ch.x0},${ch.y0} faces inward`);
        const facing = n[0] * (ex - v[a]) + n[1] * (ey - v[a + 1]) + n[2] * (ez - v[a + 2]);
        if (Math.abs(facing) < 1e-6) continue;
        const [p0, p1, p2] = [ndc(v[a], v[a + 1], v[a + 2]), ndc(v[b], v[b + 1], v[b + 2]), ndc(v[c], v[c + 1], v[c + 2])];
        const area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (p1[1] - p0[1]);
        assert.equal(area < 0, facing > 0);
        if (facing > 0) front++; else back++;
      }
    }
  }
  assert.ok(front > 0 && back > 0);
});
