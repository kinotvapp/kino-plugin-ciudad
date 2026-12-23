// What somebody who stays somewhere does next (no DOM, no GL): the cell to be in, for how long, and what to look at.
// citizens.mjs takes them there by a way inside their ground, one to a cell; presence.mjs says who has which habit.
// All dice are of the person and of how many choices they have made, so the length of a frame changes nothing.
import { HABIT, KIND, hash } from "./citizens.mjs";
export { HABIT };
const { SOLID, WALK, ROAD, CROSS, WATER } = KIND;

const { TOUR, LAPS, WALKIES, WAIT, POST, BEAT, PORCH, DANCE, GAME } = HABIT;

// range: how far they go at least, in cells; 0: as far as presence.mjs says. haste: times their walking pace, while they go.
const does = (habit, range = 0, haste = 1) => Object.freeze({ habit, range, haste });
const ABOUT = does(TOUR, 14), AT_WORK = does(BEAT), IN_THE_OPEN = does(BEAT, 7), WAITS = does(WAIT), SELLS = does(POST), DOOR = does(PORCH), PLAYS = does(GAME), PETS = does(WALKIES, 10);
const BY_KEY = new Map(Object.entries({ running: does(LAPS, 9, 2), cycling: does(LAPS, 9, 3), dog: PETS, stroll: PETS, dancing: does(DANCE), chess: PLAYS, parques: PLAYS, tejo: PLAYS, game: PLAYS, match: PLAYS,
  football: does(BEAT, 0, 2), sweep: AT_WORK, front: SELLS, kids: ABOUT })); // who plays football runs from one end of the court to the other
const OPEN = new Set(["park", "plaza", "court", "lake", "jetty", "gym", "playground"]);

/** The habit of a stage of routines.mjs spent in the street: { habit, range, haste }. */
export function habitOf(s) {
  if (s.what === "stop" || s.what === "bus" || s.what === "queue") return WAITS;
  const own = BY_KEY.get(s.key);
  if (own) return own;
  if (s.place.kind === "stall") return s.what === "work" ? SELLS : WAITS;
  const open = OPEN.has(s.place.kind);
  return s.what === "work" ? open ? IN_THE_OPEN : AT_WORK : open ? ABOUT : DOOR;
}

// Worth looking at, trees less than the rest; and what a dog stops at.
const SEE = 1, STOP = 2;
const SORTS = new Map([...["bench", "gym"].map((k) => [k, SEE | STOP]), ...["tree", "tree-small", "palm", "pine"].map((k) => [k, SEE | STOP]), ...["streetlamp", "streetlantern", "lamp", "mailbox", "bin"].map((k) => [k, STOP]),
  ...["statue", "statue-base", "fountain", "fountain-stone", "pigeons", "stall", "cart", "swing", "slide", "court", "goal", "easel", "crafts", "church", "museum", "library", "city-hall", "congress", "jetty", "duck", "board", "kiosk", "shore"].map((k) => [k, SEE])]);
const TREES = new Set(["tree", "tree-small", "palm", "pine"]), SELLING = new Set(["stall", "cart"]), TABLES = new Set(["court", "bench"]);
const FACADE = { n: [0.5, 0], s: [0.5, 1], w: [0, 0.5], e: [1, 0.5] };

/** The things of the map somebody can go and look at, { x, y, kind }: those with ground to stand on near them, and the shore. */
export function sightsOf(objects, kinds, cols, rows, tile = 32) {
  const out = [];
  const reached = (x, y) => {
    const c = Math.floor(x / tile), r = Math.floor(y / tile);
    for (let r2 = Math.max(0, r - 2); r2 <= Math.min(rows - 1, r + 2); r2++) for (let c2 = Math.max(0, c - 2); c2 <= Math.min(cols - 1, c + 2); c2++) if (kinds[r2 * cols + c2] === WALK) return true;
    return false;
  };
  for (const o of objects) {
    if (!SORTS.has(o.type)) continue;
    const [u, v] = FACADE[o.properties?.front] ?? [0.5, 0.5], x = o.x + (o.w ?? 0) * u, y = o.y + (o.h ?? 0) * v;
    if (reached(x, y)) out.push({ x, y, kind: o.type });
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (kinds[r * cols + c] !== WATER || (c * 7 + r * 3) % 4) continue; // one in four
    if ((c && kinds[r * cols + c - 1] === WALK) || (c < cols - 1 && kinds[r * cols + c + 1] === WALK) || (r && kinds[(r - 1) * cols + c] === WALK) || (r < rows - 1 && kinds[(r + 1) * cols + c] === WALK)) out.push({ x: (c + 0.5) * tile, y: (r + 0.5) * tile, kind: "shore" });
  }
  return out;
}

const SECTOR = 8, DX = [0, 1, 1, 1, 0, -1, -1, -1], DY = [1, 1, 0, -1, -1, -1, 0, 1]; // by dirIndex
const ACROSS = 5, FAR_CELLS = 4; // cells looked over for the street; a tour goes at least so far if it can

export function createHabits({ kinds, cols, rows, tile = 32, sights = [], seed = 1 }) {
  const wide = Math.ceil(cols / SECTOR), sectors = new Map();
  // The pavements, numbered: from one to another a street has to be crossed.
  const pave = new Int32Array(kinds.length), queue = [];
  let paves = 0;
  for (let i = 0; i < pave.length; i++) {
    if (pave[i] || kinds[i] !== WALK) continue;
    pave[i] = ++paves; queue.push(i);
    while (queue.length) {
      const j = queue.pop(), c = j % cols;
      for (const k of [j - cols, j + cols, c ? j - 1 : -1, c < cols - 1 ? j + 1 : -1]) if (k >= 0 && k < pave.length && !pave[k] && kinds[k] === WALK) { pave[k] = paves; queue.push(k); }
    }
  }
  const paveAt = (c, r) => (c >= 0 && r >= 0 && c < cols && r < rows ? pave[r * cols + c] : 0);
  const from = (c, r) => { const out = new Set(); for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (paveAt(c + x, r + y)) out.add(paveAt(c + x, r + y)); return out; };
  for (const s of sights) {
    const c = Math.floor(s.x / tile), r = Math.floor(s.y / tile), key = Math.floor(r / SECTOR) * wide + Math.floor(c / SECTOR);
    if (!sectors.has(key)) sectors.set(key, []);
    sectors.get(key).push({ x: s.x, y: s.y, c, r, from: from(c, r), cell: r * cols + c, sort: SORTS.get(s.kind) ?? SEE, tree: TREES.has(s.kind), selling: SELLING.has(s.kind), table: TABLES.has(s.kind) });
  }
  let looked = 0, best = null; // cells looked at for this choice; best: of the last search of sights
  const at = (c, r) => { looked++; return c >= 0 && r >= 0 && c < cols && r < rows ? kinds[r * cols + c] : SOLID; };
  const roll = (p, k) => hash(seed, p.id, 4096 + p.nth * 64 + k);
  const between = (p, k, from, to) => from + roll(p, k) % (to - from + 1);
  const off2 = (p, c, r) => (c - p.hc) ** 2 + (r - p.hr) ** 2;
  const face = (out, c, r) => { out.fx = (c + 0.5) * tile; out.fy = (r + 0.5) * tile; };

  // The sight that `score` likes best, the higher the better, over 0; within `reach` cells of (c, r).
  function search(p, c, r, reach, score) {
    let most = 0, n = 0;
    best = null;
    for (let sr = Math.max(0, Math.floor((r - reach) / SECTOR)); sr <= Math.floor((r + reach) / SECTOR); sr++) for (let sc = Math.max(0, Math.floor((c - reach) / SECTOR)); sc <= Math.min(wide - 1, Math.floor((c + reach) / SECTOR)); sc++) {
      const list = sectors.get(sr * wide + sc);
      if (list) for (let k = 0; k < list.length; k++) {
        const s = list[k], d2 = (s.c - c) ** 2 + (s.r - r) ** 2, v = d2 <= reach * reach ? score(p, s, d2, n++) : 0;
        if (v > most) { most = v; best = s; }
      }
    }
    return best;
  }
  // By luck, those that count for more more often: the highest of luck ^ (1 / weight).
  const lucky = (p, n, weight) => ((hash(roll(p, 1), n, 71) + 1) / 4294967297) ** (1 / weight);
  const seen = (p, s) => s.cell === p.last || s.cell === p.last2;
  const paveOf = (p) => paveAt(Math.floor(p.x / tile), Math.floor(p.y / tile));
  // What is some way off before what is beside them.
  const toSee = (p, s, d2, n) => (s.sort & SEE) && !seen(p, s) && s.from.has(paveOf(p)) ? lucky(p, n, s.tree ? 1 : 3) + ((s.x - p.x) ** 2 + (s.y - p.y) ** 2 >= (FAR_CELLS * tile) ** 2 ? 1 : 0) : 0;
  // On along the pavement, the way they are going already, rather than back.
  const toStop = (p, s, d2, n) => {
    const dx = s.x - p.x, dy = s.y - p.y;
    return (s.sort & STOP) && !seen(p, s) && s.from.has(paveOf(p)) && dx * dx + dy * dy >= (3 * tile) ** 2 ? lucky(p, n, dx * DX[p.dir] + dy * DY[p.dir] > 0 ? 4 : 1) : 0;
  };
  const seller = (p, s, d2) => (s.selling ? 9 - d2 : 0), table = (p, s, d2) => (s.table ? 999 - d2 : 0);

  // To one of the cells round a sight, those beside it first. False: there is none in their ground.
  function visit(p, s, out) {
    let least = Infinity;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
      const c = s.c + dc, r = s.r + dr;
      if ((!dc && !dr) || off2(p, c, r) > p.range * p.range || at(c, r) !== WALK || paveAt(c, r) !== paveOf(p)) continue;
      const v = Math.max(Math.abs(dc), Math.abs(dr)) * 100 + hash(roll(p, 2), dc, dr) % 100;
      if (v < least) { least = v; out.c = c; out.r = r; }
    }
    p.last2 = p.last; p.last = s.cell;
    out.fx = s.x; out.fy = s.y;
    return least < Infinity;
  }
  // As far as the ground goes from (c, r) that way, `most` cells at most, past a trunk or a bin but over no street. In cells; out: the last one.
  function along(p, c, r, dx, dy, most, out, range = p.range) {
    let gone = 0, shut = 0;
    for (let n = 1; n <= most; n++) {
      const c2 = Math.round(c + dx * n), r2 = Math.round(r + dy * n), k = at(c2, r2);
      if (off2(p, c2, r2) > range * range || (k !== WALK && (k !== SOLID || ++shut > 1))) break;
      if (k === WALK) { gone = n; shut = 0; out.c = c2; out.r = r2; }
    }
    return gone;
  }
  // Nothing to see: some cells some way, FAR_CELLS at least if the ground goes on, looking on that way.
  function wander(p, c, r, out) {
    let far = 0, best = 0;
    for (let k = 0, d = roll(p, 3) % 8; k < 8 && far < FAR_CELLS; k++, d = (d + 3) % 8) { const n = along(p, c, r, DX[d], DY[d], FAR_CELLS + roll(p, 4) % 5, out); if (n > far) { far = n; best = d; } }
    out.c = c + DX[best] * far; out.r = r + DY[best] * far;
    face(out, out.c + DX[best], out.r + DY[best]);
  }
  // Corner k of n round their ground: citizens.mjs takes them as near to it as the ground goes, to the ends of an alley too.
  function corner(p, k, n, out) {
    const a = 2 * Math.PI * (k + 0.5) / n, x = Math.cos(a), y = Math.sin(a);
    out.c = p.hc + Math.round(p.range * x); out.r = p.hr + Math.round(p.range * y);
    face(out, out.c + 2 * x, out.r + 2 * y);
  }
  // The way to the nearest street, straight: 0, 2, 4 or 6, or -1.
  function street(c, r) {
    for (let n = 1; n <= ACROSS; n++) for (let d = 0; d < 8; d += 2) { const k = at(c + DX[d] * n, r + DY[d] * n); if (k === ROAD || k === CROSS) return d; }
    return -1;
  }
  // By the wall beside their door, on the other side after each stroll.
  function byTheWall(p, f, out) { const side = (f + ((p.id + (p.leg >> 2)) & 1 ? 2 : 6)) % 8; out.c = p.hc + DX[side]; out.r = p.hr + DY[side]; face(out, out.c + 3 * DX[f], out.r + 3 * DY[f]); }

  return {
    /** The cell of the table (a bench, a court) nearest to the middle of p's ground, or -1. */
    tableOf: (p) => search(p, p.hc, p.hr, Math.max(4, p.range), table)?.cell ?? -1,
    /** p: of citizens.mjs, who has a habit. out: { c, r, ms, fx, fy, haste, steps, span, looked }; c -1: nothing here for who only passes by.
     *  haste: on the way there; span: cells from the middle of their ground they may go for it, if beyond their range; ms 0: on at once; looked: at so many cells. */
    next(p, now, out) {
      const c = Math.floor(p.x / tile), r = Math.floor(p.y / tile), { habit } = p;
      looked = 0; p.nth++; out.span = 0;
      out.c = c; out.r = r; out.ms = 0; out.haste = p.brisk; out.steps = false;
      face(out, c, r + 1);
      if (habit === TOUR || habit === WALKIES) {
        out.ms = habit === TOUR ? between(p, 0, 5000, 15000) : between(p, 0, 2000, 4000);
        if (!search(p, p.hc, p.hr, p.range + 1, habit === TOUR ? toSee : toStop) || !visit(p, best, out)) { if (p.real) wander(p, c, r, out); else out.c = -1; }
      } else if (habit === LAPS || habit === BEAT) {
        const n = habit === BEAT ? 4 : 6 + hash(seed, p.id, 72) % 5, back = hash(seed, p.id, 73) & 1;
        if (p.leg < 0) p.turn = Math.floor(((Math.atan2(r - p.hr, c - p.hc) / (2 * Math.PI) + 1) % 1) * n); // from where they are
        p.leg++;
        corner(p, (((p.turn + (back ? -p.leg : p.leg)) % n) + n) % n, n, out);
        if (habit === LAPS) out.ms = p.leg && p.leg % (2 * n) === 0 ? between(p, 0, 5000, 10000) : 0; // every second lap they get their breath
        else out.ms = p.brisk > 1 ? between(p, 0, 500, 1500) : between(p, 0, 3000, 6000);
      } else if (habit === DANCE || habit === GAME) {
        const mc = p.mid >= 0 ? p.mid % cols : p.hc, mr = p.mid >= 0 ? Math.floor(p.mid / cols) : p.hr;
        p.leg++;
        const d = (hash(seed, Math.min(p.id, p.mateId < 0 ? p.id : p.mateId), 74) + (habit === DANCE ? p.leg : 3 * Math.floor(p.leg / 3))) % 8, far = habit === GAME && p.leg % 3 === 2 ? 1 : 2;
        out.c = mc + DX[d] * far; out.r = mr + DY[d] * far;
        out.ms = habit === DANCE ? between(p, 0, 20000, 40000) : between(p, 0, 8000, 20000); out.steps = habit === DANCE;
        face(out, mc, mr);
      } else if (habit === PORCH) {
        const f = Math.max(0, street(p.hc, p.hr));
        p.leg++;
        byTheWall(p, f, out);
        if (!(p.leg & 1)) out.ms = between(p, 0, 20000, 25000); // off for a stroll every second time: every 40 to 90 s, the first soon, for many stay no longer than a minute
        else if (p.leg % 4 === 1) { // a stroll along their pavement, the way it goes on
          const most = between(p, 1, 6, 12), first = (f + (roll(p, 2) & 1 ? 2 : 6)) % 8;
          let far = 0, d = first;
          for (let k = 0; k < 2 && far < 6; k++) { const e = (first + 4 * k) % 8, n = along(p, p.hc, p.hr, DX[e], DY[e], most, out, 12); if (n > far) { far = n; d = e; } }
          out.span = 12; out.ms = between(p, 0, 1000, 3000);
          out.c = p.hc + DX[d] * most; out.r = p.hr + DY[d] * most; // round a corner, if that is as far as it goes
          face(out, out.c + 3 * DX[d], out.r + 3 * DY[d]);
        } else {
          out.ms = between(p, 0, 2000, 5000);
          if (roll(p, 1) & 1) { along(p, p.hc, p.hr, DX[f], DY[f], 2, out); face(out, out.c + 3 * DX[f], out.r + 3 * DY[f]); } // to the kerb
          else { out.c = 3 * p.hc - 2 * out.c; out.r = 3 * p.hr - 2 * out.r; face(out, out.c - DX[f], out.r - DY[f]); } // to the next door
        }
      } else if (habit === POST) {
        const s = search(p, c, r, 2, seller), f = Math.max(0, street(c, r));
        out.ms = between(p, 0, 10000, 20000);
        if (p.range < 1) { out.c = p.hc; out.r = p.hr; face(out, out.c + 3 * DX[f], out.r + 3 * DY[f]); } else byTheWall(p, f, out);
        if (s) { out.fx = s.x; out.fy = s.y; }
      } else { // WAIT
        const s = p.due < 0 ? search(p, c, r, 2, seller) : null, f = p.due < 0 && !s ? Math.max(0, street(c, r)) : 0, l = (f + 2) % 8; // they drive on the right: from the left of who faces the street
        out.ms = between(p, 0, 4000, 9000);
        if (s) { out.fx = s.x; out.fy = s.y; } else if (p.due >= 0) face(out, c + DX[p.due], r + DY[p.due]); else face(out, c + DX[f] + 3 * DX[l], r + DY[f] + 3 * DY[l]);
        if (roll(p, 1) % 3 === 0) { const d = roll(p, 2) % 8; face(out, c + DX[d], r + DY[d]); }
        if (p.range < 1) { out.c = p.hc; out.r = p.hr; }
        if (!p.aside) p.aside = now + between(p, 3, 30000, 60000);
        else if (p.range >= 1 && now >= p.aside) {
          p.aside = now + between(p, 3, 30000, 60000);
          for (let k = 0, d = roll(p, 4) % 8; k < 8; k++, d = (d + 1) % 8) if (off2(p, c + DX[d], r + DY[d]) <= p.range * p.range && at(c + DX[d], r + DY[d]) === WALK) { out.c = c + DX[d]; out.r = r + DY[d]; break; }
        }
      }
      if (out.c >= 0) { out.c = Math.min(cols - 1, out.c); out.r = Math.max(0, Math.min(rows - 1, out.r)); } else if (p.real) out.c = 0; // the edge of the map
      out.looked = looked;
      return out;
    },
  };
}
