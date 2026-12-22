// Parque San Cristóbal, on the free land by Avenida Primera de Mayo: along the creek, at the left of the barrio's lower part, and wider
// below it. Runs last, over the finished map (map layer `park`): changes only the lawn it stands on and takes away only what grew there
// (`gone`). Own random stream.
import { cellsOf, grow, indexed, loaded, obstacles } from "./stalls.mjs";

const NAME = "Parque San Cristóbal", SIDEWALK = 1, GRASS = 2, WATER = 4, PLAZA = 5, TREES = 6;
const LEFT = 351, TOP = 182, BODY = 221, LAMPS = 5; // cells: the walk by the creek, from the footpath over it down; the wide part's first row; from a street lamp
// The wide part, from LEFT, BODY: - pavement, p square, c court, g lawn to walk on, s playground, t planted
const PLAN = [
  "------------------------",
  "-tttttttttt--tttttttttt-",
  "-tsssssssst--gggttttggg-",
  "--sssssssst--ggttttttgg-",
  "-tsssssssst--gggttttggg-",
  "-tsssssssst--tggggggggt-",
  "-ttttttttpppppptttttttt-",
  "-ttttttttpppppptttttttt-",
  "---------pppppp---------",
  "---------pppppp---------",
  "-ttttttttppppppttcctttt-",
  "-tggggggtppppppcccccctt-",
  "-ggggggggtt--ttcccccctt-",
  "-tggggggggt--ttcccccctt-",
  "-tggggggggt--ttcccccctt-",
  "-tgggttgggt--ttcccccctt-",
  "-tgggttgggt--ttcccccctt-",
  "-tggggggggt--ttcccccctt-",
  "-tgggggggg---ttcccccctt-",
  "-tttttttttt--ttttcctttt-",
  "------------------------",
];
const IDS = { "-": SIDEWALK, p: PLAZA, c: PLAZA, g: GRASS, s: GRASS, t: TREES };
const COURT = [366, 232, 6, 8], PLAYGROUND = [353, 223, 8, 4], GYM = [353, 186, 2, 6], KIOSK = [362, 229, 2, 2];
const BOARD = [355.5, 227.9], GATES = [207, 229], LINKS = [195, 204], OUT = 6; // first rows of the ways in: over the creek from the avenue; from the barrio's alley, and how far that may be
// [type, column, row, variant]: each in the middle of its cell
const THINGS = [
  ...[[353, 184], [353, 193], [353, 201], [353, 210], [353, 217], [352, 222], [361, 222], [373, 222], [359, 228], [366, 228], [373, 228], [352, 231], [359, 231], [361, 237], [365, 233], [365, 240], [352, 240], [373, 240], [373, 235]].map((q) => ["lamp", ...q]),
  ...[[353, 199], [353, 203], [353, 212], [353, 215], [368, 228], [371, 228], [354, 231], [357, 231], [371, 231], [361, 224], [361, 235], [364, 236], [365, 235], [365, 238], [372, 234], [372, 237]].map((q) => ["bench", ...q]),
  ["gym", 355, 186, 0], ["gym", 355, 188, 1], ["gym", 355, 190, 0], ["gym", 355, 191, 1],
  ["bin", 353, 205], ["bin", 366, 231],
];
const FLOWERS = [[367, 223], [368, 223], [369, 223], [370, 223], [366, 224], [367, 224], [368, 224], [369, 224], [370, 224], [371, 224], [367, 225], [368, 225], [369, 225], [370, 225], [364, 226], [373, 226], [369, 228], [370, 228], [355, 231], [356, 231], [353, 188], [353, 189], [353, 197], [353, 213], [353, 214]];

export function barrioPark(seed, tmj, tiles, { heads, mayo }, { mulberry32, object, int, str, placer, artBox, hit, propBox }) {
  const map = loaded(tmj, tiles), { cols: W, objects } = map, rnd = mulberry32(seed + 15000), out = [], { rect, put } = placer(rnd, out);
  const now = new Map(), id = (c, r) => now.get(r * W + c) ?? map.tileAt("ground", c, r)?.id, built = (c, r) => !!map.tileAt("buildings", c, r), set = (c, r, v) => now.set(r * W + c, v);
  const px = ([x, y, w, h]) => ({ x: x * 32, y: y * 32, w: w * 32, h: h * 32 }), wide = PLAN[0].length, foot = BODY + PLAN.length, right = LEFT + wide, walk = (c, r) => [SIDEWALK, GRASS, PLAZA].includes(id(c, r)) && !built(c, r);
  const lay = (c, r, v) => { if (id(c, r) !== TREES || built(c, r)) throw new Error(`park: ${c},${r} is not free`); set(c, r, v); };

  // the wide part, and up from it to where the barrio's alleys end
  PLAN.forEach((row, j) => [...row].forEach((ch, i) => lay(LEFT + i, BODY + j, IDS[ch])));
  for (let c = LEFT + 2; c < right; c++) { let r = BODY - 1; while (r > BODY - OUT && id(c, r) === TREES && !built(c, r)) r--; if (r < BODY - 1 && r > BODY - OUT && id(c, r) === SIDEWALK) for (let y = r + 1; y < BODY; y++) lay(c, y, SIDEWALK); }
  // the walk by the creek, and from it to the alley beside
  for (let r = TOP; r < BODY; r++) for (const c of [LEFT, LEFT + 1]) lay(c, r, SIDEWALK);
  for (const r0 of LINKS) {
    const end = (r) => { let c = LEFT + 2; while (id(c, r) === TREES && !built(c, r)) c++; return id(c, r) === SIDEWALK && c < LEFT + 2 + OUT ? c : 0; };
    const r = [0, 1, -1, 2, -2, 3, -3].map((d) => r0 + d).find(end);
    for (let c = LEFT + 2; c < end(r); c++) lay(c, r, SIDEWALK);
  }
  for (let r = GYM[1]; r < GYM[1] + GYM[3]; r++) for (let c = GYM[0]; c < GYM[0] + GYM[2]; c++) lay(c, r, c > GYM[0] || r === GYM[1] ? PLAZA : TREES);
  // over the creek, two cells wide
  const stream = objects.find((o) => o.type === "stream" && o.x > mayo.x * 32), course = stream.polyline.map((q) => [stream.x + q.x, stream.y + q.y]);
  for (const r of GATES) {
    const [x] = course.reduce((a, b) => (Math.abs(b[1] - (r + 1) * 32) < Math.abs(a[1] - (r + 1) * 32) ? b : a)), c0 = Math.round(x / 32 - 1.5);
    for (const y of [r, r + 1]) for (let c = LEFT - 1; !walk(c, y); c--) set(c, y, c >= c0 && c < c0 + 3 ? GRASS : SIDEWALK);
    rect("bridge", px([c0, r, 3, 2]), []);
  }

  // What grew where it is something else now goes, and so does what is in the way of the new things.
  const mine = (o) => o.layer === "props" && ["tree", "tree-small", "pine", "bush", "rock"].includes(o.type) && o.x > (mayo.x + mayo.w + 2) * 32 && o.y > TOP * 32 && o.y < foot * 32 && (o.x < (LEFT + 5) * 32 || (o.y > (BODY - 4) * 32 && o.x < right * 32));
  const grew = objects.filter(mine), gone = new Set(), box = (o) => artBox(o.type, o.x, o.y);
  const { art, water } = obstacles(objects.filter((o) => !grew.includes(o)), heads, { artBox, propBox }), old = indexed([...art, ...water], hit), fresh = [];
  for (const o of grew) if (cellsOf(box(o)).some(([c, r]) => now.has(r * W + c) && id(c, r) !== TREES)) gone.add(o.id);
  const planted = (c, r) => id(c, r) === TREES && !built(c, r), lights = objects.filter((o) => ["streetlamp", "lamp", "pole"].includes(o.type));
  const free = (b, ok) => !old(b) && !fresh.some((q) => hit(q, b)) && cellsOf(b).every(([c, r]) => ok(c, r));
  const place = (type, x, y, ok, variant) => {
    const b = artBox(type, x, y);
    if (!free(b, ok)) return false;
    for (const o of grew) if (hit(box(o), b)) gone.add(o.id);
    fresh.push(b); put(type, x, y, [], variant); return true;
  };
  const must = (type, x, y, ok, variant) => { if (!place(type, x, y, ok, variant)) throw new Error(`park: no room for a ${type} at ${x / 32},${y / 32}`); };
  const any = () => true, dry = (c, r) => !built(c, r) && id(c, r) !== WATER;

  rect("park", px([LEFT, TOP, 5, BODY - TOP]), [str("name", NAME)]); rect("park", px([LEFT, BODY, wide, PLAN.length]), [str("name", NAME), str("board", BOARD.join())]);
  fresh.push({ x: BOARD[0] * 32 - 113, y: BOARD[1] * 32 - 15, w: 226, h: 30 });
  rect("cover", px(PLAYGROUND), [str("surface", "earth")]); rect("cover", px([GYM[0] + 1, GYM[1], 1, GYM[3]]), [str("surface", "cement")]);
  const [cx, cy, cw, ch] = COURT, middle = (cx + cw / 2) * 32;
  rect("court", px(COURT), []); for (const type of ["booth", "kiosk"]) rect(type, grow(px(KIOSK), -6), []); fresh.push(px(KIOSK));
  must("goal", middle, cy * 32 + 20, any); must("goal-back", middle, (cy + ch) * 32 - 20, any); must("ball", middle + 22, (cy + 3) * 32, any);
  const [sx, sy, sw] = PLAYGROUND;
  for (const [type, c, r] of [["slide", 1, 1.6], ["swing", 3.4, 1.4], ["swing", 5.4, 2.6], ["slide", sw - 0.9, 1.6]]) must(type, (sx + c) * 32, (sy + r) * 32, any);
  for (const [c, r] of [[360, 227], [365, 227], [360, 232], [365, 232]]) must("parasol", c * 32 + (c === 360 ? 20 : 12), r * 32 + 16, any);
  for (const [type, c, r, variant] of THINGS) if (type !== "lamp" || lights.every((o) => Math.hypot(o.x / 32 - c - 0.5, o.y / 32 - r - 0.5) > LAMPS)) place(type, c * 32 + 16, r * 32 + (type === "lamp" ? 8 : 16), dry, variant);
  must("tree", 357 * 32, 237 * 32, planted, 0); // the lawn's shade
  for (const [c, r] of FLOWERS) place("bush", c * 32 + 16, r * 32 + 16, planted);
  for (const [type, c, r] of [["dog", 355, 233], ["dog", 358, 238], ["dog", 371, 226], ["cat", 366, 225], ["pigeons", 363, 228]]) place(type, c * 32 + 16, r * 32 + 16, dry);
  // trees where there is room left, the big ones first, in and round it
  const lawn = [];
  for (let r = TOP; r < foot + 2; r++) for (let c = LEFT + 2; c < (r < BODY ? LEFT + 5 : right + 2); c++) if (planted(c, r)) lawn.push([c, r]);
  for (const o of grew) if (!gone.has(o.id)) fresh.push(box(o));
  for (const [types, share] of [[["tree", "tree", "pine"], 0.35], [["tree-small", "tree-small", "palm"], 0.5], [["bush"], 0.3]]) for (const [c, r] of lawn) if (rnd() < share) {
    const type = types[Math.floor(rnd() * types.length)];
    place(type, c * 32 + 16 + Math.floor(rnd() * 9) - 4, r * 32 + 16 + Math.floor(rnd() * 9) - 4, planted);
  }
  return { cells: now, objects: out, gone };
}
