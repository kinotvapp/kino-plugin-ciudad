// Generates the 64x64 city for Tiled: game/assets/city.tmj + city.tsj + tools/city-tiles.png (editor image only).
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { pathToFileURL, fileURLToPath } from "node:url";

const N = 64;
const ASPHALT = 0, SIDEWALK = 1, GRASS = 2, CROSSWALK = 3, B0 = 8; // building tile id = 7 + floors

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Street start offsets: 2 wide, period 10-12 tiles, inside the building ring (1..62).
function streets(rnd) {
  const out = [];
  let pos = 1;
  for (;;) {
    const s = pos + 8 + Math.floor(rnd() * 3);
    if (s + 2 > N - 1 - 5) return out;
    out.push(s);
    pos = s + 2;
  }
}

export function makeCity(seed) {
  const rnd = mulberry32(seed);
  const sx = streets(rnd), sy = streets(rnd);
  const inStreet = (list, v) => list.some((s) => v >= s && v < s + 2);
  const ground = new Array(N * N).fill(SIDEWALK), buildings = new Array(N * N).fill(0);

  for (let r = 1; r < N - 1; r++) for (let c = 1; c < N - 1; c++) {
    const vx = inStreet(sx, c), vy = inStreet(sy, r);
    const beside = (list, v) => list.some((s) => v === s - 1 || v === s + 2); // the sidewalk line of a cross street
    const cross = vx !== vy && (vx ? beside(sy, r) : beside(sx, c));
    ground[r * N + c] = cross ? CROSSWALK : vx || vy ? ASPHALT : SIDEWALK;
  }
  // Blocks: spans between streets; sidewalk ring on the rim, 2x2 lots inside.
  const spans = (list) => {
    const out = []; let a = 1;
    for (const s of [...list, N - 1]) { if (s > a) out.push([a, s]); a = s + 2; }
    return out;
  };
  const gid = (floors) => B0 + floors - 1 + 1; // tile id 7+floors, gid = id+1
  for (const [r0, r1] of spans(sy)) for (const [c0, c1] of spans(sx)) {
    for (let r = r0 + 1; r < r1 - 1; r += 2) for (let c = c0 + 1; c < c1 - 1; c += 2) {
      const grass = rnd() < 0.12, h = rnd(), floors = h < 0.82 ? 1 + Math.floor(rnd() * 4) : h < 0.93 ? 5 : 6 + Math.floor(rnd() * 3);
      for (let dr = 0; dr < 2 && r + dr < r1 - 1; dr++) for (let dc = 0; dc < 2 && c + dc < c1 - 1; dc++) {
        const i = (r + dr) * N + c + dc;
        if (grass) ground[i] = GRASS; else buildings[i] = gid(floors);
      }
    }
  }
  // Outer ring: solid buildings so Kino cannot leave the map.
  for (let i = 0; i < N; i++) for (const [c, r] of [[i, 0], [i, N - 1], [0, i], [N - 1, i]]) buildings[r * N + c] = gid(1 + ((c + r) % 3));
  // Guarantee tall towers regardless of seed.
  let tall = buildings.filter((g) => g >= gid(6)).length;
  for (let i = N + 1; i < N * N && tall < 3; i++) if (buildings[i] && buildings[i] < gid(6) && i % N > 0 && i % N < N - 1 && i >= N && i < N * (N - 1)) { buildings[i] = gid(7); tall++; }

  const spawnCol = sx[0], spawnRow = sy[0];
  const layer = (id, name, data) => ({ id, name, type: "tilelayer", x: 0, y: 0, width: N, height: N, opacity: 1, visible: true, data });
  const tmj = {
    type: "map", version: "1.10", tiledversion: "1.10.2", orientation: "orthogonal", renderorder: "right-down", infinite: false,
    width: N, height: N, tilewidth: 32, tileheight: 32, nextlayerid: 3, nextobjectid: 1,
    properties: [{ name: "spawnCol", type: "int", value: spawnCol }, { name: "spawnRow", type: "int", value: spawnRow }],
    tilesets: [{ firstgid: 1, source: "city.tsj" }],
    layers: [layer(1, "ground", ground.map((t) => t + 1)), layer(2, "buildings", buildings)],
  };
  const tiles = [];
  for (let f = 1; f <= 8; f++) tiles.push({ id: 7 + f, properties: [
    { name: "floors", type: "int", value: f }, { name: "solid", type: "bool", value: true }, { name: "style", type: "int", value: (f - 1) % 4 }] });
  const tsj = {
    type: "tileset", version: "1.10", tiledversion: "1.10.2", name: "city", image: "../../tools/city-tiles.png", imagewidth: 256, imageheight: 64,
    tilewidth: 32, tileheight: 32, columns: 8, tilecount: 16, margin: 0, spacing: 0, tiles,
  };
  return { tmj, tsj };
}

const COLORS = [[60, 60, 66], [170, 170, 160], [80, 150, 70], [230, 230, 230]];
function tileColor(id) {
  if (id < 4) return COLORS[id];
  if (id < 8) return [0, 0, 0];
  const f = id - 7; return [90 + f * 20, 100 + f * 12, 130 + f * 14];
}

function crc32(buf) {
  let c, crc = ~0;
  for (const b of buf) { c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return ~crc >>> 0;
}
function chunk(type, data) {
  const t = Buffer.from(type), len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { tmj, tsj } = makeCity(7);
  const root = fileURLToPath(new URL("../", import.meta.url));
  writeFileSync(root + "game/assets/city.tmj", JSON.stringify(tmj));
  writeFileSync(root + "game/assets/city.tsj", JSON.stringify(tsj));
  const px = Buffer.alloc(256 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 256; x++) {
    const id = (y >> 5) * 8 + (x >> 5), [r, g, b] = tileColor(id), o = (y * 256 + x) * 4;
    px.set([r, g, b, id >= 4 && id < 8 ? 0 : 255], o);
  }
  writeFileSync(root + "tools/city-tiles.png", png(256, 64, px));
}
