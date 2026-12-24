// Citizens logic (no DOM, no GL): neighbours fixed per 8x8 sector, recycled around the camera, walking cell to cell
// on sidewalks and crosswalks and stepping off a running Kino's line. Whoever is held is somebody else's to move and pose
// (fight.mjs, brawls.mjs) until released or scared away; whoever is knocked out lies here until they get up. They keep apart: one
// to a cell. All objects are created once.
// Whoever is `real` has been sent by presence.mjs (`come`) and has something to do: a way to walk or a place to stay about. It only
// says which cell they would like next: how they get there, and what comes first, is the same for everybody.
import { BODY } from "./stance.mjs";
import { dirIndex } from "./walker.mjs";

export const KIND = { SOLID: 0, ROAD: 1, WALK: 2, CROSS: 3, WATER: 4 };
/** What whoever stays somewhere does there: habits.mjs. */
export const HABIT = { TOUR: 1, LAPS: 2, WALKIES: 3, WAIT: 4, POST: 5, BEAT: 6, PORCH: 7, DANCE: 8, GAME: 9 };
const { SOLID, ROAD, WALK, CROSS, WATER } = KIND;

// blocked(c, r): cells the map's tiles do not show as solid (pumps, walls, trunks, furniture). wet(c, r): the share of the
// cell the lake's round shore covers. Ground the lake reaches is water; ground people walk on stays open with a quarter or
// less covered (they stand near the centre, which is dry), and is closed with more.
export function cityKinds(map, blocked = () => false, wet = () => 0) {
  const { cols, rows } = map, out = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const g = map.tileAt("ground", c, r), id = g?.id, solid = g?.properties.solid;
    const walk = id === 1 || id === 2 || id === 5, share = wet(c, r);
    out[r * cols + c] = map.tileAt("buildings", c, r) ? SOLID : id === 4 ? WATER : blocked(c, r) ? SOLID : share > (walk ? 0.25 : 0) ? (walk ? SOLID : WATER)
      : solid === true || solid === "true" ? SOLID : walk ? WALK : id === 3 ? CROSS : ROAD;
  }
  closePockets(map, out);
  return out;
}

// Walkable cells joined by their sides with no sidewalk (ground id 1) among them are a closed yard: SOLID.
function closePockets(map, out) {
  const { cols } = map, seen = new Uint8Array(out.length), walkable = (i) => out[i] === WALK || out[i] === CROSS;
  for (let start = 0; start < out.length; start++) {
    if (seen[start] || !walkable(start)) continue;
    const group = [start];
    let open = false;
    seen[start] = 1;
    for (let k = 0; k < group.length; k++) {
      const i = group[k], c = i % cols;
      open ||= map.tileAt("ground", c, (i - c) / cols)?.id === 1;
      for (const j of [i - cols, i + cols, c > 0 ? i - 1 : -1, c < cols - 1 ? i + 1 : -1]) {
        if (j >= 0 && j < out.length && !seen[j] && walkable(j)) { seen[j] = 1; group.push(j); }
      }
    }
    if (!open) for (const i of group) out[i] = SOLID;
  }
}

export const POSE = { NONE: 0, GUARD: 1, PUNCH: 2, HURT: 3, DOWN: 4, KICK: 5 }; // theirs: every third blow of a fight (fight.mjs, brawls.mjs)
// Walking cells first; from 608 sixteen fight cells per look: guard, punch and hurt from five views (s, se, e, ne, n), then down.
export const cellOf = (p) => p.pose ? 608 + p.look * 16 + (p.pose === POSE.DOWN ? 15 : (p.dir > 4 ? 8 - p.dir : p.dir) * 3 + p.pose - 1)
  : p.look * 10 + (p.dir > 4 ? 8 - p.dir : p.dir) * 2 + (p.phase & 1);
export const mirrored = (p) => p.dir > 4 || (!p.pose && (p.dir === 0 || p.dir === 4) && p.phase === 3);
// Whoever walks goes through `phase`, the four of the two drawings, and `gait`, the eight steps of those in parts
// (parts.mjs), once each to a cycle of their clock, 4 of it: walked() moves it on by the ground they cover, stand() stops.
const CYCLE = 31 * BODY; // units of ground: two strides, as long as a body is large
export const STILL_MS = 150; // without moving that long, they stand: less would flicker
// The legs of a walk go no faster than this many times those of a walk at 40 u/s, and above that the feet slide. Who goes
// faster than RUN_ON runs (and goes on running down to RUN_OFF): a longer stride, and no cycle shorter than RUN_MS.
const RUN_CADENCE = 1.7, TOP_CLOCK = RUN_CADENCE * 40 * 4 / CYCLE; // a second
const RUN_ON = 75, RUN_OFF = 65, RUN_CYCLE = 50 * BODY, RUN_MS = 500 * BODY; // units a second, units a second, units of ground, ms
const SPEED_MS = 200; // their speed is smoothed over this long
const WARM_MS = 3000; // who goes for a run sets off walking, and is at full speed after so long without a stop
export function stand(p) { p.phase = 0; p.gait = -1; p.speed = 0; p.run = false; p.warm = 0; }
/** p has walked `ground` units on their own feet in dtMs: not for who is pushed or thrown, who do not step. Whoever does
 *  not call it for STILL_MS of citizens' updates stands. */
export function walked(p, ground, dtMs) {
  if (!(ground > 0)) return;
  p.still = 0; p.warm = Math.min(WARM_MS, (p.warm ?? 0) + dtMs);
  const speed = p.speed ?? 0;
  if (dtMs > 0) p.speed = speed + (ground * 1000 / dtMs - speed) * Math.min(1, dtMs / SPEED_MS);
  p.run = p.speed > (p.run ? RUN_OFF : RUN_ON);
  p.clock += p.run ? Math.min(ground * 4 / RUN_CYCLE, 4 * dtMs / RUN_MS) : Math.min(ground * 4 / CYCLE, TOP_CLOCK * dtMs / 1000);
  p.phase = Math.floor(p.clock) % 4; p.gait = Math.floor(p.clock * 2) % 8;
}
/** The step they are in, 0 to 7; -1 standing. */
export const walkStep = (p) => p.gait ?? -1;

const SECTOR = 8, DX = [0, 1, 1, 1, 0, -1, -1, -1], DY = [1, 1, 0, -1, -1, -1, 0, 1]; // by dirIndex
const ASK_MS = 300, GIVE_UP_MS = 4000; // at a crosswalk that is not safe
const STUCK_MS = 1200; // behind somebody before turning back: longer than the slowest take to come a cell nearer
const NEAR = 72; // no more than two others this close, seen from where they are going: 64 on their way there
const FLEE_SPEED = 130, SINK_MS = 900;
const SAD_PACE = 0.75, SCARED_AT = 90, NOTICE = 40, ANGRY_AT = 60, WARY_MS = 2500, LOOK_MS = 1200, MIND_MS = 5000;
const GREETED_AT = 60, STOP_MS = 3000, STOP_AGAIN_MS = 15000; // Kino walks up to somebody at ease: from how far they notice, and how long they stop for him; until they do it anew
const HOP_AGAIN_MS = 6000; // who has stepped off his line once stays where they are when he turns to them again
const AFTER_PACE = 55; // going after Kino: slower than he walks
// With no energy left, whatever did it: how long on the floor, then sitting up, then walking slowly. A car's throw is over in THROWN_MS.
export const OUT_MS = 30000;
const FIT = 30; // energy: what they get up with, and the least to go after Kino or to brawl
const AWAIT_MS = 5000; // the least left to whoever somebody is coming for
const SIT_MS = 800, DAZED_MS = 10000, DAZED_PACE = 0.6, THROWN_MS = 300, KERB_SPEED = 160;
const WATCH = 80, WATCH_EVERY = 250, WATCH_MS = 1500, GAPE_MS = 5000; // lookers: how near, how long after being asked, how long at whoever is out
// Kino's car coming at them: from how far they notice, how long they take to (it is luck), how fast they jump and how far clear of it; slower than CRAWL it
// only pushes. Those near are afraid for FRIGHT_MS, once every CALM_MS.
const SEES_CAR = 120, REACT_MIN = 200, REACT_MORE = 950, CLEAR_OF = 14, CRAWL = 60, FRIGHT = 80, FRIGHT_MS = 2200, CALM_MS = 5000;
const PATIENT_MS = 20000, BEHIND_MS = 6000, ROAM_MS = 4000; // on their way: at a curb, and behind somebody, before they walk about for a while and look for another way
const APART = 80, WAIT_MATE_MS = 15000; // two who go together: further from each other than this the first one waits, so long at most
const IDLE = 0, WALKING = 1, DODGING = 2, TUCKED = 3, HELD = 4, SINKING = 5; // tucked: standing at the edge of their cell while Kino passes
// Habits. MOST: cells a search for a way looks at, FAR_MOST that of a tour or a stroll: with those of the choice (habits.mjs) 400 and 700 at most; TRAIL: the
// longest way, in cells; HINDERED_MS: behind others on one way before they think of something else; ASIDE_MS: out of the way of who comes through a lane.
const MOST = 320, FAR_MOST = 600, TRAIL = 80, HINDERED_MS = 2000, ONE_IN_VISITS = 6, ASIDE_MS = 1500;
// Where people gather: no lane beside it and so many roomy cells within PROBE, looked for so many cells away; standing there, one to so many roomy cells;
// circles of so many, their middles so far apart and no further from the ground's than CIRCLES_IN.
const ROOM = 12, PROBE = 3, MOVE_ON = 14, EACH = 3, CIRCLE = 4, CIRCLES_APART = 5, CIRCLES_IN = 6;
const ROOMIER = 8; // how much further off, in cells squared, they stand at their door or post to be out of a lane
const STROLL_CELLS = 10; // of whoever finds no room to gather
const POSE_MS = 9000; // whoever stands turns their head at the latest after this
const GLANCE = 48, GLANCE_POST = 72, GLANCE_MS = 1000; // to who passes that near, for GLANCE_MS to twice that
const SWAY_MS = 2600, SWAY_MORE = 1900; // of one slow sway of whoever stands
const BEAT_MS = 500, MARCH = 15.5; // of those who dance, all to one clock; the ground of a stride in place
const GATHER = new Set([HABIT.TOUR, HABIT.DANCE, HABIT.GAME, HABIT.LAPS, HABIT.BEAT]), ROAMS = new Set([HABIT.TOUR, HABIT.LAPS, HABIT.WALKIES, HABIT.BEAT]), OWN = new Set([HABIT.POST, HABIT.PORCH, HABIT.WAIT]); // need room; go on where they cannot stand; may stand in a lane, at what is theirs
const SPACED = new Set([HABIT.TOUR, HABIT.WALKIES]), TOGETHER = new Set([HABIT.TOUR, HABIT.LAPS, HABIT.WALKIES, HABIT.BEAT, HABIT.PORCH]); // keep out of crowds; go with whom they are with
const SPARED = 3; // of active[]: beside 1, in the streets, and 2, drowned
export const DOORWAY = 6; // between the sidewalk and the inside of a house: nobody's to touch

export function hash(seed, id, salt) {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ id ^ (h >>> 13), 0xc2b2ae35);
  h = Math.imul(h ^ salt ^ (h >>> 16), 0x27d4eb2f);
  return (h ^ (h >>> 15)) >>> 0;
}
// xorshift32 on the person's own integer state.
export function random(p) {
  let s = p.rng;
  s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
  p.rng = s;
  return s >>> 0;
}
// Who is who: neighbour `slot` (up to 4) of sector (sx, sy). It does not depend on the size of the map, so people stay
// themselves when it grows. shortcut: maps up to 64 sectors (512 cells) wide; a wider one needs new numbers, and everybody
// changes: createCitizens refuses it.
export const PER_SECTOR = 2;
const ROW = 64, SLOTS = 4;
export const personId = (sx, sy, slot) => (sy * ROW + sx) * SLOTS + slot;
export const sectorOf = (id) => ({ sx: Math.floor(id / SLOTS) % ROW, sy: Math.floor(id / SLOTS / ROW), slot: id % SLOTS });
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const inside = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

export function createCitizens({ cols, rows, kinds, tile = 32, looks = 60, max = 64, perSector = PER_SECTOR, seed = 1, mayCross = () => true, manner = () => null, next = null, fills = () => true, habits = null, dress = null }) {
  // next(way, cell): nextCell of ways.mjs. fills(id): may this neighbour of a block be put in the streets as if they lived there for ever? habits: of habits.mjs.
  // dress(p, pool, n): which variant of their look's clothes (clothes.mjs) p puts on among the first n of the pool.
  const sectorsX = Math.ceil(cols / SECTOR), sectorsY = Math.ceil(rows / SECTOR), span = SECTOR * tile;
  if (sectorsX > ROW) throw new RangeError(`${cols} columns: ids run out at ${ROW * SECTOR}`);
  const active = new Uint8Array(personId(0, sectorsY, 0));
  // pool[0..count) are the active people.
  const pool = Array.from({ length: max }, () => ({ x: 0, y: 0, z: 12, dir: 0, phase: 0, gait: -1, look: 0, variant: 0, id: -1, pose: POSE.NONE, jab: 0, blowMs: -1, energy: 100, sink: 0,
    pace: 0, ox: 0, oy: 0, rng: 1, move: IDLE, tx: 0, ty: 0, total: 0, jump: false, tuck: false, wait: 0, clock: 0, curb: -1, curbMs: 0, stuck: 0, pass: false,
    alarm: 0, react: 0, calm: 0, leapt: false, // ms since they saw his car come at them, and until they jump; ms until they can take fright of it again
    scared: 0, fromX: 0, fromY: 0, wary: 0, cool: 0, glare: 0, by: null, out: 0, dazed: 0, after: 0,
    real: false, way: null, there: false, lost: false, roam: 0, along: 0, alongDir: 0, range: 0, hc: 0, hr: 0, rest: 0, mate: null, mateId: -1, leads: false, refused: -1, haste: 1, alone: 0, still: 0, leaving: false, gone: false,
    habit: 0, wish: 0, brisk: 1, span: 0, room: 0, mid: -1, same: 0, nth: 0, leg: -1, turn: 0, last: -1, last2: -1, aside: 0, due: -1, sway: 0, speed: 0, run: false, warm: 0, hopped: 0,
    goal: -1, trail: new Int32Array(TRAIL), k: 0, n: 0, until: -1, ms: 0, fx: 0, fy: 0, front: 0, late: 0, miss: 0, more: 0, heed: -1, steps: false, jig: false,
    chat: null, past: -1, nod: 0, nodAt: null, heading: 0 })); // scared: ms left of running away from (fromX, fromY); stuck: ms behind somebody; pass: stepping past them
  // By mood (manner(id)): ms left of walking away from (fromX, fromY), until they mind Kino again, and of looking at him. by: who holds them, if they said so.
  // ms left of being knocked out, of walking slowly after it, and of going after Kino, who is then at (fromX, fromY).
  // real: way, `there` at its end, `lost` when it cannot be followed from where they are; roam: ms left of walking about before they look for
  // another; along: cells to go in alongDir, past somebody. Or, staying: no more than `range` cells from (hc, hr), at rest after one step in
  // `rest`. refused: the first cell of the crosswalk that did not get safe, for presence.mjs. haste: how much faster than usual they walk on
  // their way. mate: whom they walk with, and who of the two leads. leaving: through a door; gone: from the streets, at the next update.
  // habit: what they do where they stay (0: a step and a rest); wish: what they came for, if there is no room for it. span: how far from the middle of their ground
  // they go this time; room: its roomy cells; mid: the middle of their circle, a cell; same: ms in one pose. Of habits.mjs: brisk, times their pace; nth, choices made; leg and turn, how far round; last, last2: the
  // cells of the sights they saw last; aside: when they may step aside; due: where the bus comes from, by dirIndex, if somebody says so. goal: the cell
  // they go to or stand in, by trail[k] to trail[n - 1]; until: when they have stood there enough, -1 before they are there, and ms, how long that
  // is; (fx, fy): what they look at there, in direction front; late: ms behind others on this way; miss: ways not found; more: cells beyond their range for it; heed: the goal of
  // whom they go with that theirs is beside; steps, jig: to dance there, and dancing. sway: 0 to 1 and round, of whoever stands.
  // Of company.mjs: chat, whom they stand talking with, facing them. nod: ms left of turning to nodAt without stopping; heading: where they really go.
  // past: the id of whoever is at their post in the cell p goes through beside them.
  const sorted = [], weights = new Uint8Array(8), left = new Map(); // left: whoever was out when the streets were left behind -> { until: when they would be up, x, y }
  const choice = { c: 0, r: 0, ms: 0, span: 0, fx: 0, fy: 0, haste: 1, steps: false, looked: 0 };
  let unasked = true, him = null, looked = 0; // unasked: nobody has looked for a way in this update; him: Kino, in it; looked: the most cells at which one choice has
  let count = 0, limit = max, since = 0, now = 0, bounds = null; // bounds: the area of the last update

  const kind = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows ? kinds[r * cols + c] : SOLID;
  const walkable = (c, r) => { const k = kind(c, r); return k === WALK || k === CROSS; };
  const kindAt = (x, y) => kind(Math.floor(x / tile), Math.floor(y / tile));
  // The way (by dirIndex) from every cell that is `over` to the nearest `end`; 8 at the ends and where there is none.
  function waysTo(end, over) {
    const way = new Uint8Array(cols * rows).fill(8), queue = [];
    for (let i = 0; i < way.length; i++) if (end(i)) queue.push(i);
    for (let k = 0; k < queue.length; k++) for (let d = 0; d < 8; d += 2) {
      const c = queue[k] % cols + DX[d], r = Math.floor(queue[k] / cols) + DY[d], i = r * cols + c;
      if (c >= 0 && r >= 0 && c < cols && r < rows && over(i) && way[i] === 8) { way[i] = (d + 4) % 8; queue.push(i); }
    }
    return way;
  }
  const street = (i) => kinds[i] === ROAD || kinds[i] === CROSS;
  // Where a crosswalk ends: whoever lay there would be in everybody's way.
  const mouth = (i) => kinds[i] === WALK && [0, 2, 4, 6].some((d) => kind(i % cols + DX[d], Math.floor(i / cols) + DY[d]) === CROSS);
  // For whoever ends up in the street: back to the sidewalk, on foot; and to the kerb, clear of the crosswalks, thrown.
  const wayBack = waysTo((i) => kinds[i] === WALK, street), kerbWay = waysTo((i) => kinds[i] === WALK && !mouth(i), (i) => street(i) || mouth(i));
  // Closed-in strips up to two cells wide (a jetty, a bridge), numbered from 1: water or a wall on both sides somewhere, and on
  // from there while nothing walkable opens beside them. narrow: is this cell of one, dc and dr across it; shut: with no street beside.
  const strip = new Uint16Array(cols * rows), steps = new Uint8Array(cols * rows); // steps: where whoever stays about does not stand: 1 before a door, 2 where somebody sells, which they do not even enter
  function narrow(c, r, dc, dr, shut) {
    let a = 1, b = 1;
    while (walkable(c - dc * a, r - dr * a)) a++;
    while (walkable(c + dc * b, r + dr * b)) b++;
    return walkable(c, r) && a + b <= 3 && !(shut && (kind(c - dc * a, r - dr * a) === ROAD || kind(c + dc * b, r + dr * b) === ROAD));
  }
  for (let i = 0, n = 0; i < strip.length; i++) for (let v = 0; v < 2; v++) {
    if (strip[i] || !narrow(i % cols, Math.floor(i / cols), v, 1 - v, true)) continue;
    const cells = [i];
    strip[i] = ++n;
    for (let k = 0; k < cells.length; k++) for (let d = 0; d < 8; d += 2) {
      const c = cells[k] % cols + DX[d], r = Math.floor(cells[k] / cols) + DY[d];
      if (narrow(c, r, v, 1 - v, false) && !strip[r * cols + c]) { strip[r * cols + c] = n; cells.push(r * cols + c); }
    }
  }
  // The cell each end opens onto is part of it: the last boards of a bridge may have open shore beside them.
  const ends = [];
  strip.forEach((n, i) => {
    if (n) for (let d = 0; d < 8; d += 2) if (walkable(i % cols + DX[d], Math.floor(i / cols) + DY[d])) ends.push([i + DY[d] * cols + DX[d], n]);
  });
  for (const [i, n] of ends) strip[i] ||= n;
  // For the ways of habits: marks by the number of the search, the direction each cell was come to by, and two queues, the second for cells to go through only if there
  // is no other way: before a door, where people cross, where somebody stands.
  const mouths = habits && Uint8Array.from(kinds, (_, i) => (mouth(i) ? 1 : 0)), marks = habits && new Int32Array(cols * rows), busy = habits && new Int32Array(cols * rows), via = habits && new Uint8Array(cols * rows);
  // A lane: a cell of no 2 x 2 block of sidewalk. Whoever stood in it would shut the way.
  const lane = habits && Uint8Array.from(kinds, (k, i) => {
    const c = i % cols, r = Math.floor(i / cols), at = (x, y) => kind(x, y) === WALK;
    return k === WALK && ![-1, 1].some((x) => at(c + x, r) && [-1, 1].some((y) => at(c, r + y) && at(c + x, r + y))) ? 1 : 0;
  });
  const roomy = (i) => kinds[i] === WALK && !lane[i] && !mouths[i] && !steps[i];
  const plain = new Int32Array(FAR_MOST), last = new Int32Array(FAR_MOST);
  let search = 0;
  // Forgets whatever they were up to: waiting at a curb, a jump, a pose, running away.
  // Lifted by lift(): lying with no energy, and no time running on them.
  const lifted = (p) => p.move === HELD && p.pose === POSE.DOWN && p.energy === 0 && !(p.out > 0);
  const stop = (p, move) => { p.move = move; p.pose = POSE.NONE; stand(p); p.z = 12; p.wait = 0; p.curb = -1; p.stuck = 0; p.pass = false; p.scared = 0; p.wary = 0; p.glare = 0; p.hopped = 0; p.by = null; p.out = 0; p.dazed = 0; p.after = 0; p.jig = false; p.sway = 0; p.chat = null; p.past = -1; p.nod = 0; };

  // Is the spot this person would take in that cell inside the area? They turn round at its edge: who walks out while Kino
  // stands still cannot come back if their home is on screen, and the streets would slowly empty. Not whoever is real: they go
  // where they go, or keep near the place they are at, unless something drives them off.
  const driven = (p) => p.scared > 0 || p.wary > 0 || p.after > 0 || p.roam > 0;
  const off2 = (p, c, r) => (c - p.hc) ** 2 + (r - p.hr) ** 2;
  const near = (p, c, r) => (off2(p, c, r) <= p.range * p.range || off2(p, c, r) < off2(p, Math.floor(p.x / tile), Math.floor(p.y / tile))) && (steps[r * cols + c] !== 2 || (p.range < 1 && !off2(p, c, r)));
  const stays = (p, c, r) => p.real ? !p.range || driven(p) || near(p, c, r)
    : inside(bounds, (c + 0.5) * tile + p.ox, (r + 0.5) * tile + p.oy);

  // Who has which cell is read off the people themselves each time, so nobody held, scared, gone or drowned leaves one taken.
  const cellAt = (x, y) => Math.floor(y / tile) * cols + Math.floor(x / tile);
  const going = (q) => q.move === WALKING || q.move === DODGING;

  // Does q stand in cell i or head for it? Over a crosswalk they head for the cell where it ends: nobody stops on it.
  function claims(q, i) {
    if (q.move === DOORWAY && !q.leaving) return cellAt(q.tx, q.ty) === i;
    if (!going(q)) return cellAt(q.x, q.y) === i;
    let t = cellAt(q.tx, q.ty);
    while (t !== i && kinds[t] === CROSS) t += DY[q.dir] * cols + DX[q.dir];
    return t === i;
  }

  // Is cell i nobody's? And in its strip, for whoever comes from outside to stroll, no more than one other; whoever is on their way goes through.
  function vacant(p, i, from, through = !!p?.way) {
    const s = strip[i] !== strip[from] && !through ? strip[i] : 0;
    let n = 0;
    for (let k = 0; k < count; k++) {
      const q = pool[k];
      if (q === p || (p && q.past === p.id)) continue; // who squeezes past them leaves their cell theirs
      if (claims(q, i)) return false;
      if (s && (strip[cellAt(q.x, q.y)] === s || (going(q) && strip[cellAt(q.tx, q.ty)] === s))) n++;
    }
    return n < 2;
  }

  // How many others are near (x, y), or will be?
  function company(p, x, y) {
    let n = 0;
    for (let k = 0; k < count; k++) {
      const q = pool[k];
      if (q !== p && q.move !== SINKING && ((q.x - x) ** 2 + (q.y - y) ** 2 < NEAR * NEAR || (going(q) && (q.tx - x) ** 2 + (q.ty - y) ** 2 < NEAR * NEAR))) n++;
    }
    return n;
  }

  // Would they make a crowd at (x, y): more than two others near them, unless they already have more here, or near one of those they join?
  function crowded(p, x, y) {
    if (company(p, x, y) > Math.max(2, company(p, p.x, p.y))) return true;
    for (let k = 0; k < count; k++) {
      const q = pool[k], qx = going(q) ? q.tx : q.x, qy = going(q) ? q.ty : q.y;
      if (q === p || q.move === SINKING || (qx - x) ** 2 + (qy - y) ** 2 >= NEAR * NEAR || (qx - p.x) ** 2 + (qy - p.y) ** 2 < NEAR * NEAR) continue;
      if (company(q, qx, qy) > 2) return true;
    }
    return false;
  }

  // Do two already wait, on either side of the street, at the crosswalk that starts in cell (c, r) in direction d?
  function queued(p, c, r, d, most = 1) {
    let n = 0;
    for (let k = 0; k < count; k++) {
      const q = pool[k];
      if (q !== p && q.curb >= 0 && (q.dir - d) % 4 === 0 && Math.abs(q.curb % cols - c) <= 2 && Math.abs(Math.floor(q.curb / cols) - r) <= 2) n++;
    }
    return n > most;
  }

  const lookOf = (id) => hash(seed, id, 10) % looks;
  // Where in a cell each one stands; further north the wall behind hides the head.
  const asideX = (id) => hash(seed, id, 8) % 13 - 6, asideY = (id) => hash(seed, id, 9) % 10 - 3;

  // Out of the pool: who was at i is nobody now.
  function leave(i) {
    const p = pool[i];
    if (active[p.id] === SPARED || (p.move !== SINKING && active[p.id] === 1)) active[p.id] = 0; // the drowned stay taken: they never come back
    p.id = -1; p.move = IDLE; p.after = 0; p.way = p.mate = p.chat = null; // nobody: neither held, nor after Kino, nor taken for who they were
    pool[i] = pool[--count];
    pool[count] = p;
  }

  function activate(id, sx, sy, area, view) {
    if (left.size && left.get(id)?.until > now) return;
    left.delete(id);
    for (let i = 0; i < 8; i++) {
      const h = hash(seed, id, i), c = sx * SECTOR + (h & 7), r = sy * SECTOR + ((h >>> 3) & 7);
      if (kind(c, r) !== WALK) continue;
      const ox = asideX(id), oy = asideY(id);
      const x = (c + 0.5) * tile + ox, y = (r + 0.5) * tile + oy;
      // Always the same spot for the same person: if there is no room now, they come later.
      if (!inside(area, x, y) || (view && inside(view, x, y)) || !vacant(null, r * cols + c, -1) || company(null, x, y) > 1) return;
      enlist(id, x, y, ox, oy);
      return;
    }
  }

  // Somebody comes into the streets at (x, y), off their cell's middle by (ox, oy).
  function enlist(id, x, y, ox, oy) {
    const p = pool[count++];
    active[id] = 1;
    stop(p, IDLE);
    p.id = id; p.x = x; p.y = y; p.ox = ox; p.oy = oy; p.clock = 0; p.energy = 100; p.sink = 0;
    p.look = lookOf(id);
    p.variant = 0; if (dress) p.variant = dress(p, pool, count);
    p.cool = p.alarm = p.calm = 0; p.leapt = false;
    p.pace = 30 + hash(seed, id, 11) % 21;
    p.dir = hash(seed, id, 12) % 8;
    p.rng = hash(seed, id, 13) || 1;
    p.real = p.there = p.lost = p.leads = p.leaving = p.gone = false; p.way = p.mate = null; p.mateId = p.refused = -1; p.haste = 1;
    p.roam = p.along = p.range = p.rest = p.still = p.alone = 0;
    quit(p); p.nth = p.miss = p.more = p.aside = 0; p.last = p.last2 = -1;
    return p;
  }

  function spawn(area, view) {
    const x0 = Math.max(0, Math.floor(area.x / span)), x1 = Math.min(sectorsX - 1, Math.floor((area.x + area.w) / span));
    const y0 = Math.max(0, Math.floor(area.y / span)), y1 = Math.min(sectorsY - 1, Math.floor((area.y + area.h) / span));
    const w = x1 - x0 + 1, h = y1 - y0 + 1, n = w * h;
    // The first neighbour of every sector, then the second... in golden-ratio strides, so any limit spreads them evenly.
    let stride = Math.round(n * 0.618);
    while (gcd(stride, n) > 1) stride++;
    for (let slot = 0; slot < perSector; slot++) for (let i = 0, k = 0; i < n; i++, k = (k + stride) % n) {
      if (count >= limit) return;
      const sx = x0 + k % w, sy = y0 + Math.floor(k / w), id = personId(sx, sy, slot);
      if (!active[id] && fills(id)) activate(id, sx, sy, area, view);
    }
  }

  // Heads for the centre (plus the person's offset) of a cell; callers only pass cells touching the one stood in.
  function goTo(p, c, r, move) {
    p.tx = (c + 0.5) * tile + p.ox; p.ty = (r + 0.5) * tile + p.oy;
    p.move = move; p.stuck = 0; p.jig = false; p.past = -1;
    // Onto a crosswalk they face straight across, though a dodge may have left them off their usual line: they keep the heading.
    p.dir = kind(c, r) === CROSS ? dirIndex(c - Math.floor(p.x / tile), r - Math.floor(p.y / tile)) : dirIndex(p.tx - p.x, p.ty - p.y);
  }

  // From the sidewalk: a cell of sidewalk, or a crosswalk with sidewalk at its far end (some at the city's edge have none).
  function leads(p, c, r, d) {
    while (kind(c, r) === CROSS) { c += DX[d]; r += DY[d]; }
    return kind(c, r) === WALK && stays(p, c, r);
  }

  // Onto the crosswalk from the sidewalk only when it is safe and there is room at the far end; until then they stand facing it.
  // Whoever waits there to come this way sets off at the same moment, and they pass each other.
  function enter(p, c, r) {
    const from = cellAt(p.x, p.y);
    if (kind(c, r) !== CROSS || kinds[from] !== WALK) { p.curb = -1; return goTo(p, c, r, WALKING); }
    const step = r * cols + c - from;
    let end = from, free = true, other = null;
    do {
      end += step;
      for (let k = 0; k < count; k++) {
        const q = pool[k];
        if (q === p || !claims(q, end)) continue;
        if (q.curb === end - step && !other) other = q; else free = false;
      }
    } while (kinds[end] === CROSS);
    if (free && mayCross(c, r)) {
      p.curb = -1;
      goTo(p, c, r, WALKING);
      if (other) { other.curb = -1; other.wait = 0; goTo(other, (end - step) % cols, Math.floor((end - step) / cols), WALKING); }
      return;
    }
    if (p.curb < 0) { p.curb = r * cols + c; p.curbMs = 0; goTo(p, c, r, IDLE); }
    p.wait = ASK_MS;
  }

  // Changes places with whoever stands in the next cell in direction d. Returns whether they do.
  function trade(p, c, r, d) {
    const c2 = c + DX[d], r2 = r + DY[d], i = r * cols + c, j = r2 * cols + c2;
    let q = null;
    if (d & 1 || (strip[i] !== strip[j] && !p.way && !p.habit)) return false;
    const onWay = p.way && !driven(p);
    for (let k = 0; k < count; k++) {
      const o = pool[k];
      if (o === p) continue;
      // A step aside from Kino may leave two in one cell: whoever is on their way gets past them all the same, else they would shut an alley.
      if (claims(o, i)) { if ((onWay && o.move === IDLE) || posted(o)) continue; return false; }
      if (!claims(o, j) || posted(o)) continue; // whoever is at their post stays: another one goes past them (slip)
      if (o.chat) return false;
      if (o.move !== IDLE || (o.curb >= 0 && !onWay) || (q && !onWay)) return false;
      if (p.habit && o.habit && o.k < o.n && o.trail[o.k] !== i) return false; // held up as well, on their way somewhere else: they would change to and fro
      // Whoever waits to go on where p would go too stays: changing places with them helps nobody.
      if (!onWay || !o.way || next(o.way, j) !== next(p.way, j)) q ??= o;
    }
    if (!q || (!(p.real && q.real) && (!inside(bounds, Math.min(c, c2) * tile, Math.min(r, r2) * tile) || !inside(bounds, Math.max(c, c2) * tile + tile - 1, Math.max(r, r2) * tile + tile - 1)))) return false;
    const by = (d % 4 === 0 ? p.x > q.x : p.y > q.y) ? 14 : -14;
    q.wait = 0; q.curb = -1;
    pass(p, c2, r2, d, by); pass(q, c, r, (d + 4) % 8, -by);
    p.past = hostIn(p, j)?.id ?? -1; q.past = hostIn(q, i)?.id ?? -1;
    return true;
  }

  // At their post, or where they wait: nobody makes them step out of the way.
  const posted = (o) => (o.habit === HABIT.POST || o.habit === HABIT.WAIT) && o.move === IDLE && !driven(o) && (o.goal === cellAt(o.x, o.y) || (o.range < 1 && o.hr * cols + o.hc === cellAt(o.x, o.y)));
  function hostIn(p, i) { for (let k = 0; k < count; k++) if (pool[k] !== p && pool[k].habit && posted(pool[k]) && cellAt(pool[k].x, pool[k].y) === i) return pool[k]; return null; }
  // On into the next cell in direction d beside whoever is at their post there, one at a time. Whether they do.
  function slip(p, c, r, d) {
    const c2 = c + DX[d], r2 = r + DY[d], j = r2 * cols + c2, o = d & 1 ? null : hostIn(p, j);
    if (!o) return false;
    for (let k = 0; k < count; k++) if (pool[k] !== p && pool[k] !== o && claims(pool[k], j)) return false;
    goTo(p, c2, r2, WALKING);
    squeeze(p, o, d);
    return true;
  }
  // p, on their way to the middle of o's cell in direction d, goes by one side of it: the one they are on, else the one further from o.
  function squeeze(p, o, d) {
    const x = (Math.floor(o.x / tile) + 0.5) * tile, y = (Math.floor(o.y / tile) + 0.5) * tile, side = (at, mid, other) => 14 * (Math.abs(at - mid) > 8 ? Math.sign(at - mid) : other > mid ? -1 : 1);
    p.tx = d % 4 ? x : x + side(p.x, x, o.x);
    p.ty = d % 4 ? y + (kindAt(x, y - tile) === SOLID ? 14 : side(p.y, y, o.y)) : y; // the wall behind would hide the head
    p.dir = d; p.past = o.id;
  }

  // Into the next cell in direction d, `by` to one side as they enter it: past somebody coming out.
  function pass(p, c, r, d, by) {
    goTo(p, c, r, WALKING);
    p.dir = d; p.pass = true;
    p.tx = (c + 0.5) * tile - DX[d] * 12; p.ty = (r + 0.5) * tile - DY[d] * 12;
    if (DY[d]) p.tx += by; else p.ty += kind(c, r - 1) === SOLID ? Math.max(by, -3) : by; // the wall behind would hide the head
  }

  // Can they go from the cell (c, r) they stand in one step in direction d?
  function open(p, c, r, d) {
    const c2 = c + DX[d], r2 = r + DY[d];
    // A diagonal (odd d) also needs both cells beside it, all sidewalk: crosswalks are crossed straight.
    if (d & 1) return kind(c2, r2) === WALK && kind(c2, r) === WALK && kind(c, r2) === WALK && stays(p, c2, r2);
    return kind(c, r) === WALK ? leads(p, c2, r2, d) : walkable(c2, r2);
  }

  // Is there room for them there? On a diagonal nobody may be crossing their way.
  function fits(p, c, r, d) {
    const c2 = c + DX[d], r2 = r + DY[d], i = r * cols + c;
    if (kind(c2, r2) === CROSS) return !queued(p, c2, r2, d);
    return vacant(p, r2 * cols + c2, i) && (!(d & 1) || (vacant(p, r * cols + c2, i) && vacant(p, r2 * cols + c, i)))
      && (steps[i] || !crowded(p, (c2 + 0.5) * tile + p.ox, (r2 + 0.5) * tile + p.oy)); // off a doorstep in any case
  }

  // One step further from what scared them. Where no way leads further they stand and look again.
  function runOff(p, c, r) {
    const far = (c2, r2) => ((c2 + 0.5) * tile - p.fromX) ** 2 + ((r2 + 0.5) * tile - p.fromY) ** 2;
    let best = -1, bestD = far(c, r);
    for (let d = 0; d < 8; d++) {
      const c2 = c + DX[d], r2 = r + DY[d], dist = far(c2, r2);
      if (dist > bestD && open(p, c, r, d) && (kind(c2, r2) === WALK || kind(c, r) === CROSS || mayCross(c2, r2))) { bestD = dist; best = d; }
    }
    if (best >= 0) goTo(p, c + DX[best], r + DY[best], WALKING);
    else p.wait = ASK_MS;
  }

  // The way straight over the street to the nearest sidewalk that is not towards what scared them; 8 if there is none.
  function wayOff(p, c, r) {
    let best = 8, bestN = Infinity;
    for (let d = 0; d < 8; d += 2) {
      if (DX[d] * (p.x - p.fromX) + DY[d] * (p.y - p.fromY) < 0) continue;
      let n = 1;
      while (kind(c + DX[d] * n, r + DY[d] * n) === ROAD || kind(c + DX[d] * n, r + DY[d] * n) === CROSS) n++;
      if (n < bestN && kind(c + DX[d] * n, r + DY[d] * n) === WALK) { bestN = n; best = d; }
    }
    return best;
  }

  const away = (p, c, r) => ((c + 0.5) * tile - p.fromX) ** 2 + ((r + 0.5) * tile - p.fromY) ** 2;

  // Seen: ahead of them or to a side, or too close to miss.
  const faces = (p, dx, dy, d) => d <= NOTICE || DX[p.dir] * dx + DY[p.dir] * dy >= 0;

  // On people's ground, on their own two feet and with nothing else in mind; not off to cross.
  const free = (p) => (p.move === IDLE || p.move === WALKING) && !(p.scared > 0) && !(p.wary > 0) && !(p.after > 0) && kindAt(p.x, p.y) === WALK;

  const fit = (p) => p.energy >= FIT && !(p.dazed > 0);

  // Does Kino walk straight up to them, who are not coming his way themselves?
  function approached(p, kino, dx, dy, d) {
    const v = Math.hypot(kino.vx, kino.vy);
    if (!(v > 0) || d > GREETED_AT || kino.vx * dx + kino.vy * dy > -0.9 * v * d) return false;
    return p.move === IDLE || (p.tx - p.x) * dx + (p.ty - p.y) * dy <= 0.5 * d * Math.hypot(p.tx - p.x, p.ty - p.y);
  }

  // Who is scared of Kino and sees him coming walks away from him; who is angry stops to look, and so does whoever he walks up to. True while they only look.
  function mind(p, feels, dtMs, kino) {
    if (p.wary > 0) p.wary -= dtMs;
    if (p.cool > 0) p.cool -= dtMs;
    if (p.glare > 0) {
      stand(p);
      if ((p.glare -= dtMs) > 0) return true;
      if (p.move === WALKING) p.dir = dirIndex(p.tx - p.x, p.ty - p.y);
    }
    const scared = feels?.endsWith("scared"), angry = feels?.endsWith("angry");
    // Never on the way onto a crosswalk or over it, nor while stepping past somebody.
    if (p.cool > 0 || p.curb >= 0 || p.scared > 0 || p.pass || kindAt(p.x, p.y) !== WALK || (p.move === WALKING && kindAt(p.tx, p.ty) !== WALK)) return false;
    const dx = kino.x - p.x, dy = kino.y - p.y, d = Math.hypot(dx, dy);
    if (angry) {
      if (d > ANGRY_AT) return false;
      p.dir = dirIndex(dx, dy); p.glare = LOOK_MS; p.cool = MIND_MS; stand(p);
      return true;
    }
    if (!scared) {
      if (!approached(p, kino, dx, dy, d)) return false;
      p.dir = dirIndex(dx, dy); p.glare = STOP_MS; p.cool = STOP_AGAIN_MS; stand(p);
      return true;
    }
    if (d > SCARED_AT || !faces(p, dx, dy, d)) return false;
    p.wary = WARY_MS; p.cool = MIND_MS; p.fromX = kino.x; p.fromY = kino.y; p.wait = 0;
    // Turns back if the cell they are in is still nobody's; else at the next one.
    const here = cellAt(p.x, p.y);
    if (p.move !== WALKING) p.dir = dirIndex(-dx, -dy);
    else if (vacant(p, here, here)) { p.move = IDLE; p.dir = dirIndex(-dx, -dy); }
    return false;
  }

  // The second of two keeps beside the first where there is pavement for it. The cell p steps to for that, their own to stay in it, -1 to
  // follow their way by themselves, which is the same: behind.
  function beside(p, i) {
    const q = p.mate;
    if (!q || p.leads || q.id !== p.mateId || !q.way || q.lost || driven(q) || !(going(q) || q.move === IDLE)) return -1;
    const j = q.move === IDLE ? cellAt(q.x, q.y) : cellAt(q.tx, q.ty), d = q.dir & 6, dx = DX[d], dy = DY[d], on = dy * cols + dx;
    // Over the street with them, by the lane beside theirs.
    if ((q.curb >= 0 || kinds[j] === CROSS) && kinds[i + on] === CROSS && kinds[i] === WALK && i !== cellAt(q.x, q.y)) return i + on;
    if (kinds[j] !== WALK) return -1;
    let best = -1, least = 6;
    for (let k = -1; k <= 1; k += 2) { // to their left and to their right
      const side = (dx * cols + dy) * k, there = j + side, c = there % cols - i % cols, r = Math.floor(there / cols) - Math.floor(i / cols);
      const along = c * dx + r * dy, across = c * dy + r * dx, far = Math.abs(along) + Math.abs(across);
      if (kinds[there] !== WALK || far >= least) continue;
      const to = across ? i + Math.sign(across) * (dx * cols + dy) : along > 0 ? i + on : i;
      if (to !== i && (kinds[to] !== WALK || !vacant(p, to, i))) continue;
      least = far; best = to;
    }
    return best;
  }

  // Whoever ran shares a cell with others at times: at a kerb they would wait in it for long. Out of it, to one beside it. Whether they do.
  function stepAside(p, i) {
    if (vacant(p, i, i)) return false;
    for (let d = 0; d < 8; d += 2) {
      const j = i + DY[d] * cols + DX[d];
      if (kinds[j] === WALK && vacant(p, j, i)) { p.curb = -1; goTo(p, j % cols, Math.floor(j / cols), WALKING); return true; }
    }
    return false;
  }

  // Round whoever is in the next cell in direction d: a cell to the side and two along. Whether there is room.
  function round(p, c, r, d, i) {
    for (let k = -2; k <= 2; k += 4) {
      const e = (d + k + 8) % 8, c3 = c + DX[e], r3 = r + DY[e];
      if (kind(c3, r3) !== WALK || kind(c3 + DX[d], r3 + DY[d]) !== WALK || !vacant(p, r3 * cols + c3, i) || !vacant(p, (r3 + DY[d]) * cols + c3 + DX[d], i)) continue;
      p.along = 2; p.alongDir = d; p.wait = 0;
      goTo(p, c3, r3, WALKING);
      return true;
    }
    return false;
  }
  // Who stands in cell i and has a habit or talks, or null.
  function inWay(p, i) {
    for (let k = 0; k < count; k++) if (pool[k] !== p && (pool[k].habit || pool[k].chat) && pool[k].move === IDLE && !driven(pool[k]) && cellAt(pool[k].x, pool[k].y) === i) return pool[k];
    return null;
  }
  // o, in p's way in a lane, steps out of it to where others get past, two cells off at most and not where p goes on: a roomy cell or a
  // doorstep, for a moment. from: p's cell. Whether they do.
  function aside(o, p, from) {
    const i = cellAt(o.x, o.y);
    if (!lane[i] || posted(o) || o.range < 1 || o.k < o.n && o.trail[o.k] !== from || o.id === p.mateId) return false;
    let on = -1, on2 = -1; // where p goes on
    if (p.way) { on = next(p.way, i); on2 = on >= 0 ? next(p.way, on) : -1; } else if (p.k + 1 < p.n) { on = p.trail[p.k + 1]; on2 = p.k + 2 < p.n ? p.trail[p.k + 2] : -1; } else if (p.goal === i) return false;
    const fine = (j) => (roomy(j) || steps[j] === 1) && j !== on && j !== on2;
    for (let far = 1; far <= 2; far++) for (let d = 0; d < 8; d += 2) {
      const a = i + DY[d] * cols + DX[d];
      if (kinds[a] !== WALK || steps[a] === 2 || a === from || !vacant(o, a, i, true)) continue;
      if (far === 1) { if (fine(a)) return leaveWay(o, p, a, -1); continue; }
      for (let e = 0; e < 8; e += 2) {
        const b = a + DY[e] * cols + DX[e];
        if (b !== i && b !== from && kinds[b] === WALK && fine(b) && vacant(o, b, a, true)) return leaveWay(o, p, a, b);
      }
    }
    return false;
  }
  function leaveWay(o, p, a, b) {
    o.trail[0] = a; o.trail[1] = b; o.k = 0; o.n = b < 0 ? 1 : 2; o.goal = b < 0 ? a : b;
    o.until = -1; o.ms = ASIDE_MS; o.fx = p.x; o.fy = p.y; o.late = 0; o.steps = o.jig = false; o.wait = 0; o.curb = -1;
    return true;
  }

  // One cell on along their way, by the rules of everybody. What is in the way is waited for, changed places with or gone round.
  function errand(p, c, r) {
    const i = r * cols + c;
    if (p.lost) { p.wait = ASK_MS; return; }
    // The first of two waits for the other, clear of the crosswalk.
    if (p.leads && p.mate?.id === p.mateId && p.mate.way) {
      if ((p.mate.x - p.x) ** 2 + (p.mate.y - p.y) ** 2 <= APART * APART) p.alone = 0;
      else if (p.alone < WAIT_MATE_MS && kinds[i] === WALK && !mouth(i)) { p.wait = ASK_MS; p.alone += ASK_MS; return; }
    }
    let to = beside(p, i);
    if (to === i) return;
    if (to < 0 && p.along > 0) {
      p.along--;
      to = i + DY[p.alongDir] * cols + DX[p.alongDir];
      if (kinds[to] !== WALK || !vacant(p, to, i)) { p.along = 0; to = -1; }
    }
    if (to < 0) to = next(p.way, i);
    if (to === i) { p.there = true; p.wait = ASK_MS; return; }
    if (to < 0) { p.lost = true; p.wait = kinds[i] === WALK ? ASK_MS : 0; return; }
    const c2 = to % cols, r2 = Math.floor(to / cols), d = dirIndex(c2 - c, r2 - r);
    if (kinds[to] === CROSS && kinds[i] === WALK) {
      if (!queued(p, c2, r2, d, 3)) return enter(p, c2, r2);
    } else if (vacant(p, to, i)) return goTo(p, c2, r2, WALKING);
    const o = habits && inWay(p, to);
    if (o && (o.goal === to || o.chat) && round(p, c, r, d, i)) return; // whoever stands there for a while is let be
    if (o?.chat && p.stuck > STUCK_MS) o.chat = null; // still no way round them: they have talked enough
    if (slip(p, c, r, d)) return;
    if (o && aside(o, p, i)) { p.dir = d; p.wait = ASK_MS; return; }
    if (trade(p, c, r, d)) return;
    // Somebody waits where the way crosses the street, and here is the other lane of that crosswalk.
    const over = kinds[to] === WALK ? next(p.way, to) - to : 0, lane = i + over;
    if (over && kinds[to + over] === CROSS && kinds[lane] === CROSS && !queued(p, lane % cols, Math.floor(lane / cols), Math.abs(over) === 1 ? 2 : 0, 3)) return enter(p, lane % cols, Math.floor(lane / cols));
    p.dir = d; p.wait = ASK_MS;
    if ((p.stuck += ASK_MS) > 2 * ASK_MS && round(p, c, r, d, i)) return;
    if (p.stuck > BEHIND_MS) giveUp(p);
  }

  // Walks about for a while as anybody does, and then needs another way.
  function giveUp(p) { p.lost = true; p.stuck = 0; p.wait = 0; p.along = 0; p.roam = ROAM_MS + random(p) % 3001; }

  // Through a door: straight to the point inside, or from there to the sidewalk.
  function throughDoor(p, dtMs) {
    const reach = 40 * dtMs / 1000, dx = p.tx - p.x, dy = p.ty - p.y, left = Math.sqrt(dx * dx + dy * dy);
    walked(p, Math.min(reach, left), dtMs);
    if (reach < left) { p.x += dx / left * reach; p.y += dy / left * reach; return; }
    p.x = p.tx; p.y = p.ty;
    if (p.leaving) p.gone = true; else p.move = IDLE;
  }

  // Kino talks with them, or with whom they walk with: neither gives up their place in the streets.
  const talks = (p) => p.by === "talk" || (p.mate?.id === p.mateId && p.mate.by === "talk");
  // Kino talks with whom they walk with: they wait there, looking at them, a step off where a crosswalk begins if there is room.
  const waits = (p) => p.mate?.id === p.mateId && p.mate.by === "talk" && !driven(p) && kindAt(p.x, p.y) === WALK;
  function waitForMate(p, i) {
    if (mouth(i)) for (let d = 0; d < 8; d += 2) {
      const j = i + DY[d] * cols + DX[d];
      if (kinds[j] === WALK && !mouth(j) && vacant(p, j, i)) return goTo(p, j % cols, Math.floor(j / cols), WALKING);
    }
    p.dir = dirIndex(p.mate.x - p.x, p.mate.y - p.y); p.wait = ASK_MS;
  }

  // ---- Habits: what whoever stays somewhere does there
  function quit(p) { p.chat = null; if (p.habit) p.haste = 1; if (!p.real) p.range = 0; p.habit = p.wish = p.k = p.n = p.same = 0; p.goal = p.until = p.leg = p.heed = p.due = p.mid = -1; p.brisk = 1; p.jig = false; }
  function take(p, habit, haste) { quit(p); p.habit = p.wish = habit; p.brisk = haste; p.haste = 1; }
  // Whom they keep beside, who decides for both; or null.
  function leader(p) {
    const q = p.mate;
    return p.range === 1 && q && q.id === p.mateId && !p.leads && q.wish === p.wish && q.goal >= 0 && TOGETHER.has(q.habit) ? q : null;
  }
  // How many roomy cells there are within `range` of cell i; those marked `of`.
  function roomAt(i, range, of) {
    const c = i % cols, r = Math.floor(i / cols), n = Math.floor(range);
    let room = 0;
    for (let y = Math.max(0, r - n); y <= Math.min(rows - 1, r + n); y++) for (let x = Math.max(0, c - n); x <= Math.min(cols - 1, c + n); x++) if ((x - c) ** 2 + (y - r) ** 2 <= range * range && marks[y * cols + x] === of && roomy(y * cols + x)) room++;
    return room;
  }
  // Where those meet who come for the place in a cell: there, if there is room, else in the nearest cell with it that they can walk to, no lane
  // beside it. Worked out once: { i: the cell, -1 for none, rooms: roomy cells by range, mids: of its circles }.
  const grounds = new Map();
  function groundOf(from) {
    let g = grounds.get(from);
    if (g) return g;
    grounds.set(from, g = { i: -1, rooms: new Map(), mids: [] });
    const list = spread(from, MOVE_ON + PROBE), of = search, c = from % cols, r = Math.floor(from / cols);
    const besideLane = (i) => { for (let d = 0; d < 8; d++) { const x = i % cols + DX[d], y = Math.floor(i / cols) + DY[d]; if (kind(x, y) === WALK && lane[y * cols + x]) return true; } return false; };
    g.i = list.find((i) => (i === from ? !lane[i] : roomy(i)) && Math.max(Math.abs(i % cols - c), Math.abs(Math.floor(i / cols) - r)) <= MOVE_ON && !besideLane(i) && roomAt(i, PROBE, of) >= ROOM) ?? -1;
    if (g.i < 0) return g;
    for (const i of spread(g.i, CIRCLES_IN)) if (g.mids.length < 5 && roomy(i) && seats(i) >= 2 * CIRCLE && g.mids.every((m) => apart(i, m) >= CIRCLES_APART)) g.mids.push(i);
    return g;
  }
  // The cells of sidewalk no more than n steps from one, the nearest first. Only for what is worked out once: it allocates.
  function spread(from, n) {
    const list = [from], far = [0];
    marks[from] = ++search;
    for (let k = 0; k < list.length && far[k] < n; k++) for (let d = 0; d < 8; d += 2) {
      const x = list[k] % cols + DX[d], y = Math.floor(list[k] / cols) + DY[d], j = y * cols + x;
      if (kind(x, y) === WALK && marks[j] !== search) { marks[j] = search; list.push(j); far.push(far[k] + 1); }
    }
    return list;
  }
  const apart = (i, j) => Math.max(Math.abs(i % cols - j % cols), Math.abs(Math.floor(i / cols) - Math.floor(j / cols)));
  function seats(mid) {
    let n = 0;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if ((x || y) && kind(mid % cols + x, Math.floor(mid / cols) + y) === WALK && roomy(mid + y * cols + x)) n++;
    return n;
  }
  function roomIn(g, range) {
    if (!g.rooms.has(range)) { spread(g.i, 2 * MOVE_ON); g.rooms.set(range, roomAt(g.i, range, search)); }
    return g.rooms.get(range);
  }
  // Into a circle that is not full, one begun already rather than another. Whether there is one.
  function join(p) {
    if (p.mid >= 0) return true;
    const g = groundOf(p.hr * cols + p.hc), table = p.habit === HABIT.GAME ? habits.tableOf(p) : -1;
    let empty = -1;
    for (let k = table >= 0 && seats(table) >= 2 * CIRCLE ? -1 : 0; k < g.mids.length; k++) {
      const mid = k < 0 ? table : g.mids[k];
      let n = 0;
      for (let j = 0; j < count; j++) { const q = pool[j]; if (q !== p && q.mid >= 0 && apart(q.mid, mid) < CIRCLES_APART) n += q.habit === p.habit && q.mid === mid ? 1 : CIRCLE; }
      if (n && n < CIRCLE) { p.mid = mid; return true; }
      if (!n && empty < 0) empty = mid;
    }
    p.mid = empty;
    return empty >= 0;
  }
  // Do as many stand on their ground as there is room for?
  function full(p) {
    if (!GATHER.has(p.habit) || !p.room || p.range === 1) return false;
    let n = 0;
    for (let k = 0; k < count; k++) { const q = pool[k]; if (q !== p && q.habit && q.goal >= 0 && (q.goal % cols - p.hc) ** 2 + (Math.floor(q.goal / cols) - p.hr) ** 2 <= p.range * p.range) n++; }
    return n >= Math.floor(p.room / EACH);
  }
  // In a lane only at what is theirs: beside their door, about their post or their stop.
  const mayBe = (p, i) => kinds[i] === WALK && !steps[i] && !mouths[i] && (!lane[i] || (OWN.has(p.habit) && apart(i, p.hr * cols + p.hc) <= (p.habit === HABIT.WAIT ? 3 : 1)));
  // May somebody stand in cell i for a while? Whoever has a cell of their own, only there.
  const lasting = (p, i) => (p.range < 1 ? i === p.hr * cols + p.hc : mayBe(p, i) && (p.mid < 0 || apart(i, p.mid) <= 2)) && vacant(p, i, i);
  const wanted = (p, i) => { for (let k = 0; k < count; k++) if (pool[k] !== p && pool[k].habit && pool[k].goal === i) return true; return false; }; // somebody is on their way to it
  function suits(p, i, from) {
    if (p.range < 1 ? i !== p.hr * cols + p.hc : !mayBe(p, i) || (p.mid >= 0 && (i === p.mid || apart(i, p.mid) > 2))) return false;
    const c = i % cols, r = Math.floor(i / cols), x = (c + 0.5) * tile, y = (r + 0.5) * tile;
    if ((x - p.fx) ** 2 + (y - p.fy) ** 2 < 24 * 24 || (!p.real && !stays(p, c, r)) || !vacant(p, i, from) || wanted(p, i)) return false;
    return !SPACED.has(p.habit) || company(p, x, y) <= 2;
  }
  // In a circle: is somebody of it in the next cell?
  function elbow(p, i) { for (let k = 0; k < count; k++) if (pool[k] !== p && pool[k].mid === p.mid && pool[k].goal >= 0 && apart(pool[k].goal, i) <= 1) return true; return false; }
  // The way inside their ground from cell `from` to `to`, or to the one nearest to it that suits them, over the street from it at times. Who roams and finds none
  // goes as near as they get, and on from there without a stop. Whether there is one. talk: to the nearest cell beside `to`, to talk with whoever is in it.
  function plan(p, to, from, talk = false) {
    const q = leader(p) ?? p, home = p.hr * cols + p.hc, tc = to % cols, tr = Math.floor(to / cols), strolls = p.span > p.range, most = p.habit === HABIT.TOUR || strolls ? FAR_MOST : MOST;
    const reach = Math.max((q === p ? Math.max(p.range, p.span) + p.more : q.range + 1 + p.more) ** 2, (from % cols - q.hc) ** 2 + (Math.floor(from / cols) - q.hr) ** 2);
    const crowd = full(p), roams = !talk && (ROAMS.has(p.habit) || strolls);
    let a = 0, a1 = 0, b = 0, b1 = 0, found = -1, least = Infinity, by = -1, byD = Infinity; // by: as near as they get
    search++;
    for (let k = 0; k < count; k++) if (pool[k] !== p && pool[k].move === IDLE) busy[cellAt(pool[k].x, pool[k].y)] = search;
    marks[from] = search; plain[a1++] = from;
    while (a < a1 || b < b1) {
      const i = a < a1 ? plain[a++] : last[b++], c = i % cols, r = Math.floor(i / cols);
      if (talk) { if (i !== from && apart(i, to) === 1 && roomy(i) && vacant(p, i, from) && !wanted(p, i)) { found = i; break; } }
      let d2 = (c - tc) ** 2 + (r - tr) ** 2 + (lane[i] && p.range >= 1 && OWN.has(p.habit) ? ROOMIER : 0);
      if (roams && d2 < byD && i !== from && steps[i] !== 2 && vacant(p, i, from, true)) { by = i; byD = d2; }
      if (!talk && d2 < least && !crowd && suits(p, i, from)) {
        if (p.mid >= 0 && elbow(p, i)) d2 += 30;
        if (d2 < least) { least = d2; found = i; }
        if (!d2 || p.range < 1) break;
      }
      for (let n = 0; n < 8 && a1 + b1 < most; n++) {
        const d = n < 4 ? 2 * n : 2 * n - 7, c2 = c + DX[d], r2 = r + DY[d], j = r2 * cols + c2; // straight ones first
        if (kind(c2, r2) !== WALK || marks[j] === search || (c2 - q.hc) ** 2 + (r2 - q.hr) ** 2 > reach || (steps[j] === 2 && !(p.range < 1 && j === home)) || (!p.real && !stays(p, c2, r2))) continue;
        if (d & 1) { const e = r * cols + c2, f = r2 * cols + c; if (kinds[e] !== WALK || kinds[f] !== WALK || steps[e] === 2 || steps[f] === 2 || busy[e] === search || busy[f] === search) continue; }
        marks[j] = search; via[j] = d;
        if (steps[j] || mouths[j] || busy[j] === search) last[b1++] = j; else plain[a1++] = j;
      }
    }
    looked = Math.max(looked, a1 + b1 + choice.looked);
    if (found < 0 && by >= 0) { found = by; p.ms = 0; }
    if (found < 0) return false;
    let n = 0;
    for (let i = found; i !== from; i -= DY[via[i]] * cols + DX[via[i]]) if (++n > TRAIL) return false;
    p.goal = found; p.n = n; p.k = 0; p.until = -1;
    for (let i = found; i !== from; i -= DY[via[i]] * cols + DX[via[i]]) p.trail[--n] = i;
    return true;
  }
  // Stays in cell i for ms, if one may; else thinks again.
  function here(p, i, ms) {
    p.k = p.n = 0; p.steps = false; p.miss = p.late = 0;
    if (lasting(p, i)) { p.goal = i; p.until = now + ms; p.front = p.dir; } else { p.goal = -1; p.wait = ASK_MS; }
  }
  // Off to cell `to`, or where they are if it is this one. Without a way they think again, and the third time they stay a while.
  function seek(p, to, i) {
    p.late = 0;
    p.more = p.range < 1 ? 0 : p.habit === HABIT.WAIT ? p.miss : 2 * p.miss; // where all is doorsteps and crossings, a bit further each time, though never far from a stop
    if (to === i && lasting(p, i) && !full(p)) { p.goal = i; p.k = p.n = 0; p.until = -1; p.miss = 0; } else if (plan(p, to, i)) p.miss = 0;
    else if (!p.real) quit(p); // who only passes by goes on
    else if (p.mid >= 0) { p.mid = -1; tours(p); p.wait = ASK_MS; } // the circle has no place left
    else if (++p.miss > 2) here(p, i, 3000 + random(p) % 3001);
    else { p.goal = -1; p.k = p.n = 0; p.wait = ASK_MS; }
  }
  // Whoever finds no circle looks about instead.
  function tours(p) { const { wish } = p; take(p, HABIT.TOUR, 1); p.wish = wish; p.range = MOVE_ON; p.room = roomIn(groundOf(p.hr * cols + p.hc), p.range); }
  // One cell on. Behind somebody they wait, change places, look for a way round, and then think of something else.
  function follow(p, c, r, i) {
    const j = p.trail[p.k], c2 = j % cols, r2 = Math.floor(j / cols);
    if (j === i) { p.k++; p.wait = 0; return habitual(p, c, r); }
    if (Math.abs(c2 - c) > 1 || Math.abs(r2 - r) > 1) return again(p, i); // driven or pushed off it
    const d = dirIndex(c2 - c, r2 - r), clear = kinds[j] === WALK && (!(d & 1) || (kind(c2, r) === WALK && kind(c, r2) === WALK));
    if (clear && vacant(p, j, i, true) && (!(d & 1) || (vacant(p, r * cols + c2, i, true) && vacant(p, r2 * cols + c, i, true)))) { p.k++; return goTo(p, c2, r2, WALKING); }
    p.dir = d; p.wait = ASK_MS;
    if (clear && !(d & 1) && p.goal !== j && hostIn(p, j)) { // round whoever is at their post if there is a way, else past them
      if (!p.late) { p.wait = 0; if (unasked) { p.late = ASK_MS; again(p, i); } return; }
      if (slip(p, c, r, d)) { p.k++; p.late = p.wait = 0; return; }
    }
    const o = lane[i] || lane[j] ? inWay(p, j) : null;
    if (clear && o && aside(o, p, i)) return;
    if (lane[i]) for (let k = 0; k < count; k++) { // they come through the lane, and p is the one to step back
      const q = pool[k];
      if (q !== p && q.move === IDLE && cellAt(q.x, q.y) === j && (q.way ? next(q.way, j) === i : q.habit && q.k < q.n && q.trail[q.k] === i) && aside(p, q, j)) return;
    }
    p.wait = 0;
    if (clear && trade(p, c, r, d)) { p.k++; return; }
    p.wait = ASK_MS;
    if ((p.late += ASK_MS) > HINDERED_MS) here(p, i, 2000 + random(p) % 2001);
    else if (p.late % (2 * ASK_MS) === 0) again(p, i);
  }
  function again(p, i) {
    if (!unasked) return;
    unasked = false; choice.looked = 0;
    if (p.until >= 0) p.ms = Math.max(1, p.until - now); // back to it for what is left of their stand
    if (!plan(p, p.goal, i)) here(p, i, 2000 + random(p) % 2001);
  }
  // Standing where they wanted to be.
  function idle(p) {
    p.wait = ASK_MS;
    if (p.steps) { p.jig = true; return; }
    p.same += ASK_MS;
    if (p.dir !== p.front) { p.dir = p.front; p.same = 0; return; }
    if (p.habit === HABIT.BEAT && random(p) % 5 === 0) { p.dir = p.front = (p.front + (random(p) & 1 ? 1 : 7)) % 8; p.wait = GLANCE_MS; return; }
    // To Kino more often than to others.
    const post = p.habit === HABIT.POST, near = post ? GLANCE_POST : GLANCE, luck = random(p), ms = GLANCE_MS + random(p) % (GLANCE_MS + 1);
    if (him && luck % (post ? 3 : 5) === 0 && (him.x - p.x) ** 2 + (him.y - p.y) ** 2 < near * near) return look(p, him.x, him.y, ms);
    if (luck % (post ? 5 : 10) === 1) for (let k = 0; k < count; k++) {
      const q = pool[k];
      if (q !== p && q !== p.mate && q.move === WALKING && (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < near * near) return look(p, q.x, q.y, ms);
    }
    if (luck % 20 === 2 || p.same >= POSE_MS) {
      p.same = 0;
       const d = (p.front + (random(p) & 1 ? 1 : 7)) % 8; look(p, p.x + DX[d] * tile, p.y + DY[d] * tile, ms);
    }
  }
  function habitual(p, c, r) {
    const i = r * cols + c, q = leader(p);
    if (q && q.goal !== p.heed) {
      if (!unasked) return;
      unasked = false; choice.looked = 0;
      p.heed = q.goal; p.fx = q.fx; p.fy = q.fy; p.span = 0; p.haste = q.haste; p.ms = q.ms; p.steps = false;
      seek(p, q.goal, i);
      return p.goal >= 0 ? habitual(p, c, r) : undefined;
    }
    if (p.k < p.n) return follow(p, c, r, i);
    if (p.goal >= 0 && i !== p.goal && !(p.until >= 0 && now >= p.until && p.range >= 1)) { // moved aside, or let go of somewhere else: from here on
      if (p.range < 1 || !lasting(p, i)) return again(p, i);
      p.goal = i;
      p.front = dirIndex(p.fx - p.x, p.fy - p.y);
    }
    if (p.goal >= 0 && p.until < 0) { p.until = now + p.ms; p.late = 0; p.front = p.dir = dirIndex(p.fx - p.x, p.fy - p.y); if (p.ms > 0) { p.wait = ASK_MS; p.jig = p.steps; return; } }
    if (p.goal >= 0 && (q || now < p.until)) return idle(p);
    if (!p.real && p.goal >= 0) { quit(p); return decide(p); }
    if (!unasked) return;
    unasked = false;
    if ((p.habit === HABIT.DANCE || p.habit === HABIT.GAME) && !join(p)) tours(p);
    const o = habits.next(p, now, choice);
    if (o.c < 0) { quit(p); return decide(p); }
    p.fx = o.fx; p.fy = o.fy; p.ms = o.ms; p.haste = o.haste; p.steps = o.steps; p.span = p.mid >= 0 ? apart(p.mid, p.hr * cols + p.hc) + 4 : o.span;
    seek(p, o.r * cols + o.c, i);
    if (p.goal >= 0) habitual(p, c, r);
  }
  // In place, all to one beat: steps, now and then from side to side, and a turn right round.
  function dance(p, dtMs) {
    const n = Math.floor(now / BEAT_MS) % 16;
    p.dir = n < 8 ? p.front : n < 12 ? (p.front + (n & 1 ? 1 : 7)) % 8 : (p.front + 2 * (n - 11)) % 8;
    p.clock = (now - dtMs) / BEAT_MS * 2;
    walked(p, MARCH * dtMs / BEAT_MS, dtMs);
  }

  // ban: a cell not to choose, -1 for none.
  function decide(p, ban = -1) {
    const c = Math.floor(p.x / tile), r = Math.floor(p.y / tile);
    p.move = IDLE;
    if (kind(c, r) === ROAD) {
      const away = p.scared > 0 ? wayOff(p, c, r) : 8, d = away < 8 ? away : wayBack[r * cols + c];
      if (d < 8) goTo(p, c + DX[d], r + DY[d], WALKING);
      return;
    }
    const c1 = c + DX[p.dir], r1 = r + DY[p.dir];
    if (kind(c, r) === CROSS && !(p.dir & 1) && walkable(c1, r1)) return goTo(p, c1, r1, WALKING);
    if (p.scared > 0) return runOff(p, c, r);
    if (waits(p)) return waitForMate(p, r * cols + c);
    if ((p.lost ? kind(c, r) === WALK : p.way) && !driven(p)) return errand(p, c, r);
    if (p.habit && !driven(p) && kind(c, r) === WALK) return habitual(p, c, r);
    let total = 0, back = 0, taken = -1, nearest = -1; // taken: the way on that somebody is in; nearest: to Kino, for who goes after him
    for (let d = 0; d < 8; d++) {
      const turn = (d - p.dir + 8) % 8;
      weights[d] = !open(p, c, r, d) || (r + DY[d]) * cols + c + DX[d] === ban ? 0 : turn === 0 ? 10 : turn <= 2 || turn >= 6 ? 2 : 1;
      if (p.wary > 0 && kind(c, r) === WALK && away(p, c + DX[d], r + DY[d]) <= away(p, c, r)) weights[d] = 0;
      if (p.roam > 0 && kind(c, r) === WALK && kind(c + DX[d], r + DY[d]) === CROSS) weights[d] = 0; // it was a street that held them up
      if (weights[d] && kind(c, r) === WALK && !fits(p, c, r, d)) {
        if (weights[d] > 1 && kind(c + DX[d], r + DY[d]) === WALK && (taken < 0 || turn === 0)) taken = d;
        weights[d] = 0;
      }
      if (p.after > 0 && weights[d] && away(p, c + DX[d], r + DY[d]) < away(p, c + (DX[nearest] ?? 0), r + (DY[nearest] ?? 0))) nearest = d;
      if (turn >= 3 && turn <= 5) back += weights[d]; else total += weights[d];
    }
    if (p.after > 0) {
      if (nearest >= 0) return enter(p, c + DX[nearest], r + DY[nearest]);
      p.dir = dirIndex(p.fromX - p.x, p.fromY - p.y); p.wait = ASK_MS;
      return;
    }
    // Somebody in the only way on: past them, or a little patience.
    if (total === 0 && taken >= 0 && p.stuck < STUCK_MS) {
      if (slip(p, c, r, taken) || trade(p, c, r, taken)) return;
      p.dir = taken; p.stuck += ASK_MS; p.wait = ASK_MS;
      return;
    }
    // Backwards (135 and 180 degrees) only when nothing else is open.
    const onlyBack = total === 0;
    if (onlyBack) total = back;
    if (total === 0) { p.wait = ASK_MS; return; }
    let pick = random(p) % total;
    for (let d = 0; d < 8; d++) {
      const turn = (d - p.dir + 8) % 8;
      if ((turn >= 3 && turn <= 5) !== onlyBack) continue;
      if (pick < weights[d]) return enter(p, c + DX[d], r + DY[d]);
      pick -= weights[d];
    }
  }

  // Steps straight away from Kino's line into a cell beside the one stood in, or to the edge of their own cell if there is
  // none. Only someone 8 units or less from the line may step across it.
  function dodge(p, kino) {
    const speed = Math.hypot(kino.vx, kino.vy);
    const rx = p.x - kino.x, ry = p.y - kino.y;
    if (!kino.running || !speed || (p.hopped > 0 && p.move !== TUCKED) || rx * kino.vx + ry * kino.vy <= 0 || rx * rx + ry * ry > 72 * 72) {
      if (p.move === TUCKED) p.move = IDLE;
      return;
    }
    const perp = (kino.vx * ry - kino.vy * rx) / speed, off = Math.abs(perp);
    if (off > (p.move === TUCKED ? 20 : 12)) return; // he passes beside them; someone tucked stays so until he is past
    const vertical = Math.abs(kino.vx) >= Math.abs(kino.vy);
    const side = (perp >= 0 ? 1 : -1) * Math.sign(vertical ? kino.vx : -kino.vy);
    const c = Math.floor(p.x / tile), r = Math.floor(p.y / tile), dc = vertical ? 0 : side, dr = vertical ? side : 0;
    const own = kind(c + dc, r + dr);
    const s = own === WALK || own === CROSS ? 1 : off <= 8 && walkable(c - dc, r - dr) ? -1 : own === ROAD ? 1 : 0;
    p.tuck = s === 0;
    // The other axis stays put: drifting along it could cross a diagonal line.
    p.tx = p.x; p.ty = p.y;
    if (p.tuck) {
      // Already further out than 11: they stay there rather than step back toward him.
      if (vertical) p.ty = (r + 0.5) * tile + side * Math.max(11, side * (p.y - (r + 0.5) * tile));
      else p.tx = (c + 0.5) * tile + side * Math.max(11, side * (p.x - (c + 0.5) * tile));
    } else if (vertical) p.ty = (r + s * dr + 0.5) * tile + p.oy;
    else p.tx = (c + s * dc + 0.5) * tile + p.ox;
    p.total = Math.hypot(p.tx - p.x, p.ty - p.y);
    p.wait = 0; p.curb = -1;
    p.move = p.total > 0 ? DODGING : TUCKED;
    if (p.total > 0) p.dir = dirIndex(p.tx - p.x, p.ty - p.y);
    p.jump = !p.tuck; p.hopped = HOP_AGAIN_MS;
  }

  // On the sidewalk, neither afraid nor after somebody nor at a curb: whoever stands turns to the point (x, y) and stays ms; whoever
  // walks stops for it at the next cell.
  function look(p, x, y, ms) {
    if (!free(p) || p.curb >= 0) return;
    p.wait = Math.max(p.wait, ms); p.jig = false;
    if (p.move === IDLE) p.dir = dirIndex(x - p.x, y - p.y);
  }

  // Half of those who are near stop to look, always the same ones; the others go round.
  function onlookers(x, y) {
    for (let k = 0; k < count; k++) {
      const p = pool[k];
      if (hash(seed, p.id, 19) & 1 && (p.x - x) ** 2 + (p.y - y) ** 2 < WATCH * WATCH) look(p, x, y, WATCH_MS);
    }
  }

  // Whoever is knocked out. In the street or where it is crossed they slide on to the kerb, never through a wall: from cell to cell.
  function lie(p, dtMs) {
    p.out -= dtMs;
    if (p.out <= 0) {
      stop(p, IDLE);
      p.dir = (p.dir + 4) % 8; p.dazed = DAZED_MS; p.energy = FIT;
      return;
    }
    if (p.out <= SIT_MS) { p.pose = POSE.HURT; return; }
    const lain = OUT_MS + SIT_MS - p.out;
    if (lain < GAPE_MS && Math.floor(lain / WATCH_EVERY) !== Math.floor((lain - dtMs) / WATCH_EVERY)) onlookers(p.x, p.y);
    if (lain < THROWN_MS) return;
    const i = cellAt(p.x, p.y), d = kerbWay[i], x = (i % cols + (DX[d] ?? 0)) * tile, y = (Math.floor(i / cols) + (DY[d] ?? 0)) * tile;
    const most = Math.min(tile / 2, KERB_SPEED * dtMs / 1000);
    p.x += clamp(clamp(p.x, x + 8, x + tile - 8) - p.x, -most, most);
    p.y += clamp(clamp(p.y, y + 8, y + tile - 8) - p.y, -most, most);
  }

  function step(p, dtMs, kino) {
    if (p.move === HELD) { if (p.out > 0) lie(p, dtMs); return; }
    if (p.move === SINKING) { p.sink += dtMs / SINK_MS; return; }
    if (p.move === DOORWAY) return throughDoor(p, dtMs);
    if (p.roam > 0) p.roam -= dtMs;
    if (p.hopped > 0) p.hopped -= dtMs;
    if (p.scared > 0) p.scared -= dtMs; // too scared to step aside
    else if (p.move !== DODGING && !(p.after > 0)) dodge(p, kino);
    if (p.move === TUCKED) { stand(p); return; }
    const feels = manner(p.id);
    if (p.dazed > 0) p.dazed -= dtMs;
    if (p.after > 0) { p.after -= dtMs; p.fromX = kino.x; p.fromY = kino.y; }
    else if (p.move !== DODGING && mind(p, feels, dtMs, kino)) return;
    if (p.chat && p.move === IDLE) { p.dir = dirIndex(p.chat.x - p.x, p.chat.y - p.y); p.jig = false; return; }
    if (p.curb >= 0 && waits(p)) p.curb = -1; // not over the street without them
    if (p.curb >= 0 && (p.curbMs += dtMs) >= (p.way && !driven(p) ? PATIENT_MS : GIVE_UP_MS)) {
      const ban = p.curb;
      p.curb = -1; p.wait = 0;
      if (p.way && !driven(p)) { giveUp(p); p.refused = ban; }
      decide(p, ban);
    } else if (p.wait > 0) p.wait -= dtMs;
    else if (p.curb >= 0) { if (!(p.way && stepAside(p, cellAt(p.x, p.y)))) enter(p, p.curb % cols, Math.floor(p.curb / cols)); }
    else if (p.move === IDLE) decide(p);
    if (p.move === IDLE) { if (p.jig) dance(p, dtMs); return; }
    const dodging = p.move === DODGING, sad = feels?.startsWith("sad");
    const slow = p.dazed > 0 ? DAZED_PACE : sad ? SAD_PACE : 1, crossing = slow < 1 && (kindAt(p.x, p.y) === CROSS || kindAt(p.tx, p.ty) === CROSS); // over the street nobody dawdles
    const own = p.way || (p.habit && !driven(p)) ? p.pace * (p.habit === HABIT.LAPS ? 1 + (p.haste - 1) * p.warm / WARM_MS : p.haste) : p.pace, { mate } = p;
    const pace = mate && mate.id === p.mateId ? Math.min(own, mate.pace * mate.haste) * (!p.leads && p.way && (mate.x - p.x) ** 2 + (mate.y - p.y) ** 2 > 48 * 48 ? 1.3 : 1) : own;
    const reach = (dodging ? (p.jump ? 220 : 90) : p.scared > 0 ? FLEE_SPEED : p.after > 0 ? AFTER_PACE : crossing ? pace : pace * slow) * dtMs / 1000;
    const dx = p.tx - p.x, dy = p.ty - p.y, left = Math.hypot(dx, dy);
    const arrived = reach >= left; // never past the target in one update
    if (arrived) { p.x = p.tx; p.y = p.ty; } else { p.x += dx / left * reach; p.y += dy / left * reach; }
    p.z = dodging && p.jump && !arrived ? 12 + 8 * Math.sin(Math.PI * (1 - (left - reach) / p.total)) : 12;
    walked(p, Math.min(reach, left), dtMs);
    if (!arrived) return;
    if (p.pass) { // by now in the cell they were going to: on to its middle, facing the same way
      const { dir } = p;
      p.pass = false;
      goTo(p, Math.floor(p.x / tile), Math.floor(p.y / tile), WALKING);
      p.dir = dir;
      const o = hostIn(p, cellAt(p.x, p.y));
      if (o) squeeze(p, o, dir);
      return;
    }
    if (dodging && p.tuck) { p.move = TUCKED; stand(p); return; }
    p.move = IDLE;
    const rests = free(p);
    if (rests && (p.wait > 0 || p.chat)) return; // something to look at, or somebody to talk with
    if (p.way && !driven(p)) return decide(p);
    if (p.habit && rests) return decide(p);
    if (habits && !p.real && rests && unasked && random(p) % ONE_IN_VISITS === 0) { // who only passes by: to something near, and on
      take(p, HABIT.TOUR, 1);
      p.hc = Math.floor(p.x / tile); p.hr = Math.floor(p.y / tile); p.range = 6;
      return decide(p);
    }
    if (p.rest && rests) { // at a place: more standing than walking, but not where others have to pass
      const i = cellAt(p.x, p.y);
      if (random(p) % p.rest === 0 && !mouth(i) && !steps[i]) p.wait = 3000 + random(p) % 6001; else decide(p);
      return;
    }
    if (rests && random(p) % (sad ? 10 : 20) === 0) p.wait = 1000 + random(p) % 2501 + (sad ? 1500 : 0);
    else decide(p);
  }

  // The cell they stand in or will stop at.
  const stopAt = (p) => (p.move === IDLE ? cellAt(p.x, p.y) : cellAt(p.tx, p.ty));
  const held = (p) => p.move === HELD;
  const dry = (x, y) => { const k = kindAt(x, y); return k !== SOLID && k !== WATER; };

  // Off its way: to the side they are on, else to the other. b: how far they are to the right of its line, half: how near to that it reaches.
  function leap(p, car, b, half) {
    for (const side of b < 0 ? [-1, 1] : [1, -1]) {
      const by = side * half - b, x = p.x - car.hy * by, y = p.y + car.hx * by;
      if (!dry(x, y) || !dry((x + p.x) / 2, (y + p.y) / 2)) continue;
      p.tx = x; p.ty = y; p.total = Math.abs(by);
      p.move = DODGING; p.jump = p.leapt = true; p.tuck = p.pass = false; p.wait = p.stuck = 0; p.curb = -1; p.glare = 0; p.z = 12;
      p.dir = dirIndex(x - p.x, y - p.y);
      return;
    }
  }
  const shut = (x, y, dry) => { const k = kindAt(x, y); return k === SOLID || (dry && k === WATER); };

  return {
    get count() { return count; },
    at: (i) => pool[i], // 0 to count - 1, in no order
    inStreet(p) { const k = kindAt(p.x, p.y); return k === ROAD || k === CROSS; },
    // May a fighter step to (x, y)? Into the street only when `street`.
    standable(x, y, street) { const k = kindAt(x, y); return k !== SOLID && k !== WATER && (street || (k !== ROAD && k !== CROSS)); },
    get looked() { return looked; },
    get limit() { return limit; },
    set limit(v) { limit = Math.min(max, Math.max(16, Math.floor(v))); },
    fill(area) { spawn(area, null); },
    update(dtMs, kino, area, view) {
      bounds = area; now += dtMs; unasked = true; him = kino;
      for (let i = 0; i < count; i++) if (pool[i].nod > 0) pool[i].dir = pool[i].heading;
      for (let i = count - 1; i >= 0; i--) {
        const p = pool[i];
        // Whoever is moved by others between updates says so afterwards (walked), and so starts again from 0.
        if ((p.still += dtMs) > STILL_MS) stand(p);
        step(p, dtMs, kino);
        p.sway = p.move === IDLE && !p.jig ? (p.sway + dtMs / (SWAY_MS + p.id * 37 % SWAY_MORE)) % 1 : 0;
        // Over the limit (a slow device lowered it) people leave at once, but only off screen.
        if (p.sink < 1 && !p.gone && inside(area, p.x, p.y) && (count <= limit || held(p) || inside(view, p.x, p.y) || talks(p))) continue;
        if ((p.out > 0 || lifted(p)) && p.move !== SINKING) left.set(p.id, { until: now + (p.out > 0 ? p.out : OUT_MS), x: p.x, y: p.y }); // left while carried: out, where they were
        leave(i);
      }
      for (let i = 0; i < count; i++) { // last: the ways of the others go by where they are heading
        const p = pool[i];
        if (!(p.nod > 0) || !((p.nod -= dtMs) > 0)) continue;
        if (p.move > WALKING) { p.nod = 0; continue; }
        p.heading = p.dir; p.dir = dirIndex(p.nodAt.x - p.x, p.nodAt.y - p.y);
      }
      since += dtMs;
      if (since >= 250) { since %= 250; spawn(area, view); }
    },
    // The nearest person on their feet (neither down, nor sitting up after it, nor in the water) within reach of a point, or null.
    nearest(x, y, reach, skip = null) {
      let best = null, bestD = reach * reach;
      for (let i = 0; i < count; i++) {
        const p = pool[i], d = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d <= bestD && p !== skip && p.pose !== POSE.DOWN && !(p.out > 0) && p.move !== SINKING && p.move !== DOORWAY) { bestD = d; best = p; }
      }
      return best;
    },
    held, talks,
    lookOf,
    kindAt,
    // Puts that person in the streets at (x, y), whoever is near; null if they are there already, gone, or there is no room.
    arrive(id, x, y) {
      if (count >= max || active[id] || left.get(id)?.until > now) return null;
      left.delete(id);
      return enlist(id, x, y, 0, 0);
    },
    /** Can they come into the streets: neither there, nor drowned, nor kept off them, nor lying where the streets were left behind? */
    ready: (id) => !active[id] && !(left.get(id)?.until > now),
    // Takes them off the streets for ms; also whoever was left behind with them, { id }.
    dismiss(p, ms) {
      const i = pool.indexOf(p);
      if (i < 0 || i >= count) { if (left.has(p.id)) left.set(p.id, { until: now + ms }); return; }
      left.set(p.id, { until: now + ms });
      leave(i);
    },
    // Somewhere else, a car, for as long as it says so: they do not turn up in the streets.
    absent(id, yes) { if (yes) left.set(id, { until: Infinity }); else left.delete(id); },
    drown(id) { if (id >= 0 && id < active.length) active[id] = 2; }, // never to be seen again
    /** Who is sinking but is not to drown: free again once out of the streets, not before, or there would be two of them. */
    spare(id) { if (active[id] === 1) active[id] = SPARED; },
    /** There is a door at the cell of (x, y): nobody stands about there. */
    doorstep(x, y) { steps[cellAt(x, y)] = 1; },
    /** The cell of (x, y) is of whoever sells there: only they stay in it. */
    post(x, y) { steps[cellAt(x, y)] = 2; },
    /** Is the cell of (x, y) free sidewalk? For p, who may be in it. */
    room: (x, y, p = null) => kindAt(x, y) === WALK && vacant(p, cellAt(x, y), cellAt(x, y)),
    /** Somebody who is really about, in the cell of (x, y), or on their way to it out of a door, from the point `from` inside. The person, or null: no room.
     *  over: how many more than the limit there may be for them. */
    come(id, x, y, from = null, over = 0) {
      if (count >= Math.min(max, limit + over) || active[id] || left.get(id)?.until > now || !this.room(x, y)) return null;
      left.delete(id);
      const ox = asideX(id), oy = asideY(id), tx = (Math.floor(x / tile) + 0.5) * tile + ox, ty = (Math.floor(y / tile) + 0.5) * tile + oy, p = enlist(id, from?.x ?? tx, from?.y ?? ty, ox, oy);
      p.real = true;
      if (from) { p.move = DOORWAY; p.tx = tx; p.ty = ty; p.dir = dirIndex(tx - p.x, ty - p.y); }
      return p;
    },
    /** To the end of a way of ways.mjs: `there` when they are, `lost` when it cannot be followed. */
    send(p, way) {
      quit(p); p.real = true; p.way = way; p.there = p.lost = false; p.range = p.rest = p.roam = p.along = p.alone = 0;
      if (p.move === IDLE) { p.wait = 0; p.curb = -1; }
    },
    /** Stays about the cell of (x, y), no further than `range` cells (under 1: in it); at rest after one step in `rest`; or with a habit (HABIT), going about it `haste` times as fast as they walk.
     *  Said again it changes only where. */
    keep(p, x, y, range, rest, habit = 0, haste = 1) {
      if (!habits) habit = 0;
      if (habit !== p.wish || !p.real) { quit(p); if (habit) take(p, habit, haste); }
      p.real = true; p.way = null; p.there = p.lost = false; p.roam = p.along = 0;
      if (p.move === IDLE) p.curb = -1;
      p.hc = Math.floor(x / tile); p.hr = Math.floor(y / tile); p.rest = rest;
      if (p.habit && habit === p.habit) p.range = range; else if (!p.habit) p.range = range; // else they do something else, for want of room
      if (!GATHER.has(habit) || range === 1) { p.room = 0; return; }
      const g = groundOf(p.hr * cols + p.hc);
      if (g.i < 0) { if (p.habit !== HABIT.WALKIES) { take(p, HABIT.WALKIES, 1); p.wish = habit; } p.range = STROLL_CELLS; p.room = 0; return; }
      p.hc = g.i % cols; p.hr = Math.floor(g.i / cols);
      p.room = roomIn(g, p.range);
    },
    /** Where whoever has that habit at (x, y) really is about, the middle of it, into `out`: elsewhere if there is no room (moved). */
    groundAt(x, y, habit, out) {
      const g = habits && GATHER.has(habit) ? groundOf(cellAt(x, y)) : null;
      if (g && g.i >= 0 && g.i !== cellAt(x, y)) { out.x = (g.i % cols + 0.5) * tile; out.y = (Math.floor(g.i / cols) + 0.5) * tile; out.moved = true; } else { out.x = x; out.y = y; out.moved = false; }
      return out;
    },
    /** May nobody but whoever has their door, their post or their stop there stand in the cell of (x, y)? */
    lane: (x, y) => !!lane?.[cellAt(x, y)],
    /** p goes with q, who leads; pair(p, null): each by themselves again. */
    pair(p, q) {
      for (const o of [p, q]) if (o) { if (o.mate?.mate === o) { o.mate.mate = null; o.mate.leads = false; } o.mate = null; o.leads = false; }
      if (q) { p.mate = q; p.mateId = q.id; q.mate = p; q.mateId = p.id; q.leads = true; q.alone = 0; }
    },
    /** In by a door, to the point (x, y) behind the wall, and gone. Returns whether they can now: standing on the sidewalk, with nothing else on. */
    goIn(p, x, y) {
      if (p.move !== IDLE || !free(p)) return false;
      stop(p, DOORWAY);
      p.tx = x; p.ty = y; p.leaving = true; p.dir = dirIndex(x - p.x, y - p.y);
      return true;
    },
    /** Stands where they are until they are told where to go. */
    halt(p) { quit(p); p.real = true; p.way = null; p.lost = true; p.there = false; p.range = p.rest = 0; },
    /** Out of the streets at the next update. */
    leave(p) { p.gone = true; },
    /** Whoever was out cold when the streets were left behind, lying where they were for what is left of it; or null. */
    back(id) {
      const l = left.get(id);
      if (!l || l.x === undefined || l.until <= now || count >= limit || active[id]) return null;
      const p = enlist(id, l.x, l.y, asideX(id), asideY(id));
      left.delete(id);
      p.real = true; p.move = HELD; p.by = "out"; p.pose = POSE.DOWN; p.energy = 0; p.out = l.until - now;
      return p;
    },
    // `by`: a name to know later whether they are still one's own: anybody else who holds, releases or scares them clears it.
    /** Whoever is on their way in through a door turns round, to the cell of (x, y). */
    turn(p, x, y) {
      if (p.move !== DOORWAY || !p.leaving) return;
      p.leaving = false; p.tx = (Math.floor(x / tile) + 0.5) * tile + asideX(p.id); p.ty = (Math.floor(y / tile) + 0.5) * tile + asideY(p.id); p.dir = dirIndex(p.tx - p.x, p.ty - p.y);
    },
    hold(p, by = null) { if (p.id >= 0 && p.move !== SINKING && p.move !== DOORWAY) { stop(p, HELD); p.by = by; } },
    release(p) { if (held(p)) stop(p, IDLE); },
    // Walking or standing, fit to brawl, where they may stay a while and others can go round: on sidewalk two cells wide or more, not on a jetty or a
    // bridge, no crosswalk beside their cell nor water within 40 of it, and nobody else in it or heading for it but maybe `other`, who
    // is in another one.
    settled(p, other) {
      const c = Math.floor(p.x / tile), r = Math.floor(p.y / tile), i = r * cols + c;
      if (!free(p) || !fit(p) || strip[i] || cellAt(other.x, other.y) === i) return false;
      if ((!walkable(c - 1, r) && !walkable(c + 1, r)) || (!walkable(c, r - 1) && !walkable(c, r + 1))) return false;
      for (let y = r - 2; y <= r + 2; y++) for (let x = c - 2; x <= c + 2; x++) {
        const k = kind(x, y);
        if (k === WATER || (k === CROSS && Math.abs(x - c) < 2 && Math.abs(y - r) < 2)) return false;
      }
      for (let k = 0; k < count; k++) if (pool[k] !== p && pool[k] !== other && claims(pool[k], i)) return false;
      return true;
    },
    look, onlookers,
    /** On the sidewalk on their own feet, neither afraid nor after somebody. */
    atEase: free,
    /** Do they stand, or will they after this step, in neighbouring cells where two may stop to talk: no lane, doorway, post or crosswalk's mouth? */
    abreast(p, q) {
      if (!habits || p.curb >= 0 || q.curb >= 0 || p.pass || q.pass || p.past >= 0 || q.past >= 0) return false;
      const i = stopAt(p), j = stopAt(q);
      return apart(i, j) === 1 && roomy(i) && roomy(j);
    },
    /** p, about a place, goes to stand beside q, by a way inside their ground, or `off` cells off it. The cell, or -1: there is none near. */
    approach(p, q, off = 2) {
      const to = cellAt(q.x, q.y);
      if (!p.habit || p.range < 1 || p.move !== IDLE || !roomy(to)) return -1;
      choice.looked = p.span = 0; p.more = off;
      if (!plan(p, to, cellAt(p.x, p.y), true)) return -1;
      p.fx = q.x; p.fy = q.y; p.ms = ASK_MS * 4; p.steps = p.jig = false; p.haste = 1; p.late = p.wait = p.more = 0;
      return p.goal;
    },
    /** They have talked. came: they had gone to the other one, and think of something else to do. */
    part(p, came) {
      p.chat = null; p.wait = 0;
      if (came && p.habit) { p.goal = p.heed = p.until = -1; p.k = p.n = 0; }
    },
    /** Turns to q for a moment without stopping. */
    nod(p, q, ms) { if (free(p) && !p.pass && !p.leads && kinds[stopAt(p)] === WALK) { if (!(p.nod > 0)) p.heading = p.dir; p.nod = ms; p.nodAt = q; p.dir = dirIndex(q.x - p.x, q.y - p.y); } },
    // No energy left. They are nobody's until they get up, unless somebody takes them.
    knockOut(p) {
      if (p.id < 0 || p.move === SINKING || p.move === DOORWAY) return;
      stop(p, HELD);
      p.by = "out"; p.pose = POSE.DOWN; p.energy = 0; p.out = OUT_MS + SIT_MS;
    },
    /** Whoever is out, waited for: they do not come to this update. */
    await(p) { if (p.out > 0 && p.out < AWAIT_MS) { p.out = AWAIT_MS; p.pose = POSE.DOWN; } },
    /** Picked up by `by`, lying: theirs to move(), and no longer getting up. False if they are not out. hold() would stand them up. */
    lift(p, by) {
      if (p.id < 0 || p.move !== HELD || !(p.out > 0)) return false;
      stop(p, HELD);
      p.by = by; p.pose = POSE.DOWN; p.energy = 0;
      return true;
    },
    lifted,
    /** Put down again where they are, out cold. */
    drop(p) { if (lifted(p)) this.knockOut(p); },
    // Do they see the point (x, y), with nothing solid between?
    sees(p, x, y) {
      const dx = x - p.x, dy = y - p.y, d = Math.sqrt(dx * dx + dy * dy), n = Math.ceil(d / (tile / 2));
      for (let i = 1; i < n; i++) if (kindAt(p.x + dx * i / n, p.y + dy * i / n) === SOLID) return false;
      return faces(p, dx, dy, d);
    },
    // Goes after Kino for ms by the rules of everybody. Returns false for who cannot now: held, afraid, worn out, or off to cross.
    chase(p, ms) {
      if (!free(p) || !fit(p) || p.pass || (p.move === WALKING && kindAt(p.tx, p.ty) !== WALK)) return false;
      p.after = ms; p.glare = 0; p.wait = 0; p.curb = -1;
      return true;
    },
    // Runs from the point (x, y) for ms, starting with their back to it.
    flee(p, x, y, ms) {
      if (p.move === SINKING || p.move === DOORWAY) return;
      stop(p, IDLE);
      p.scared = ms; p.fromX = x; p.fromY = y;
      p.dir = dirIndex(p.x - x, p.y - y);
    },
    // Once a frame while Kino drives, after update(): whoever is in the way of his car jumps aside if they notice in time; those near run from it.
    // Returns whether somebody has just come into its way.
    beware(car, dtMs) {
      let more = false;
      const way = Math.sign(car.speed), v = Math.abs(car.speed), half = car.vehicle.width / 2 + CLEAR_OF;
      for (let i = 0; i < count; i++) {
        const p = pool[i], rx = p.x - car.x, ry = p.y - car.y, gap = (rx * car.hx + ry * car.hy) * way - car.vehicle.length / 2, b = ry * car.hx - rx * car.hy;
        if (p.calm > 0) p.calm -= dtMs;
        if (v < CRAWL || p.move === HELD || p.move === SINKING || p.move === DOORWAY) { p.alarm = 0; continue; }
        if (gap > -car.vehicle.length && gap < SEES_CAR && Math.abs(b) < half) {
          if (!p.alarm) { p.react = REACT_MIN + random(p) % REACT_MORE; more = true; }
          p.alarm += dtMs;
          if (p.alarm >= p.react && p.move !== DODGING) leap(p, car, b, half);
          continue;
        }
        p.alarm = 0;
        if (p.move === DODGING || (!p.leapt && (p.calm > 0 || p.scared > 0 || rx * rx + ry * ry > FRIGHT * FRIGHT))) continue;
        p.calm = CALM_MS; p.leapt = false;
        this.flee(p, p.x + b * car.hy, p.y - b * car.hx, FRIGHT_MS); // away from its line, not along it
      }
      return more;
    },
    // Pushed out of the way by that much, on their feet, if there is room.
    shove(p, dx, dy) {
      if (p.move === SINKING || p.move === DOORWAY || !dry(p.x + dx, p.y + dy)) return false;
      p.x += dx; p.y += dy; p.chat = null;
      if (p.move !== HELD) { p.move = IDLE; p.wait = 500; p.curb = -1; p.pass = false; stand(p); p.z = 12; p.dir = dirIndex(-dx, -dy); }
      return true;
    },
    // Moves a held person, x and then y, in steps no longer than a cell. Returns whether they moved. In the water they sink and
    // nobody holds them any more; `dry` keeps them out of it: a step of their own, not a push.
    move(p, dx, dy, dry = false) {
      const { x, y } = p, n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / tile);
      for (let i = 0; i < n && held(p); i++) {
        if (!shut(p.x + dx / n, p.y, dry)) p.x += dx / n;
        if (!shut(p.x, p.y + dy / n, dry)) p.y += dy / n;
        if (kindAt(p.x, p.y) === WATER) { p.move = SINKING; p.by = null; }
      }
      return p.x !== x || p.y !== y;
    },
    order(kino) {
      sorted.length = count + 1;
      // Insertion sort, larger y first: Array.sort may allocate.
      for (let i = 0; i <= count; i++) {
        const p = i < count ? pool[i] : kino;
        let j = i;
        for (; j > 0 && sorted[j - 1].y < p.y; j--) sorted[j] = sorted[j - 1];
        sorted[j] = p;
      }
      return sorted;
    },
  };
}
