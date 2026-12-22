// Two angry people who come near each other fight (no DOM, no GL): blows in turns, and always one winner, drawn before the first.
// People belong to citizens.mjs, as in fight.mjs. Here they are held under a name, so it is seen at once when somebody else has one
// of them (Kino's fight by hitting them, the water, the end of the area), and then it is over for both. Times in ms, distances in units.
import { POSE, hash, random } from "./citizens.mjs";
import { dirIndex } from "./walker.mjs";

const { NONE, PUNCH, HURT, DOWN, STANCE } = POSE, OURS = "brawl";
const NEAR = 40, FIND_MS = 250, REST_MS = 30000, AGAIN_MS = 120000; // again: the same two, after 2 hours of the game's clock
const READY_MS = 600, GAP = 700, GAP_SPREAD = 401, BLOWS = 8, BLOWS_SPREAD = 4; // 5.6 to 11.7 s until one of them falls
const PUNCH_MS = 180, LANDS = 120, HURT_MS = 200, MISSED = 20, GUARDED = 25; // the last two in % of the blows
const CLOSE = 26, STEP = 40; // how near they fight and how fast they get there, u/s
const STAND_MS = 1500, DOWN_MS = 6000, LEAVE_MS = 2500;
const WATCH = 80, WATCH_MS = 1000;

/** isAngry(id), nerveOf(id): "shy", "brave" or "stubborn". Events: { type, x, y, dx, dy, on, winner, loser }: "blow", "guard" (it was
 *  stopped) and "down" where `on`, an id, stands, (dx, dy) the way it goes; "end" with the ids of both, -1 when nobody won. */
export function createBrawls({ citizens, isAngry, nerveOf, seed = 1, tile = 32 }) {
  const events = [], dice = { rng: hash(seed, 0, 16) || 1 };
  // Who will win and who will lose, null once let go, and where each was left: people are recycled.
  const win = { p: null, id: -1, x: 0, y: 0 }, lose = { p: null, id: -1, x: 0, y: 0 };
  const met = Array.from({ length: 8 }, () => ({ a: -1, b: -1, until: 0 })); // more than fit in AGAIN_MS
  let count = 0, now = 0, beat = 0, nextAt = 0, pair = 0;
  // Since they squared up; the blow being given: when it began, how long until the next one, how many are left with it (the last one is
  // the winner's), whether it has landed and hurt; and when the loser fell, -1 before.
  let t = 0, blowAt = 0, gap = 0, left = 0, landed = false, hurts = false, fellAt = -1;

  function emit(type, x, y, dx, dy, on, winner = -1, loser = -1) {
    const e = events[count++] ??= { type: "", x: 0, y: 0, dx: 0, dy: 0, on: -1, winner: -1, loser: -1 };
    e.type = type; e.x = x; e.y = y; e.dx = dx; e.dy = dy; e.on = on; e.winner = winner; e.loser = loser;
  }
  const roll = () => GAP + random(dice) % GAP_SPREAD;
  const other = (s) => (s === win ? lose : win);
  const inside = (r, p) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;

  // Is this one still ours? Whoever Kino only walks into is held by his fight, with no pose, and later let go: they are taken back.
  function keeps(s) {
    const { p } = s;
    if (!p || p.id !== s.id) return false;
    if (p.by !== OURS && p.pose === NONE && p.x === s.x && p.y === s.y) citizens.hold(p, OURS);
    return p.by === OURS && citizens.held(p);
  }

  function letGo(s, fleeMs = 0) {
    const { p } = s, { x, y } = other(s), ours = keeps(s);
    s.p = null;
    if (!ours) return;
    if (fleeMs) return citizens.flee(p, x, y, fleeMs);
    citizens.release(p);
    p.dir = dirIndex(p.x - x, p.y - y);
  }

  // Always the same one of the two.
  function winnerOf(a, b) {
    const lo = Math.min(a, b), hi = Math.max(a, b), bold = (id) => (nerveOf(id) === "shy" ? 0 : 1);
    return hash(hash(seed, lo, 17), hi, 18) % 100 < 50 + 15 * (bold(lo) - bold(hi)) ? lo : hi;
  }

  function take(s, p) {
    citizens.hold(p, OURS);
    s.p = p; s.id = p.id; s.x = p.x; s.y = p.y;
  }

  function start(p, q) {
    const first = winnerOf(p.id, q.id) === p.id;
    take(win, first ? p : q); take(lose, first ? q : p);
    t = 0; blowAt = READY_MS; gap = roll(); left = BLOWS + random(dice) % BLOWS_SPREAD; landed = hurts = false; fellAt = -1;
    nextAt = now + REST_MS;
    pair = (pair + 1) % met.length;
    met[pair].a = p.id; met[pair].b = q.id;
  }

  function metLately(a, b) {
    for (const m of met) if (m.until > now && ((m.a === a && m.b === b) || (m.a === b && m.b === a))) return true;
    return false;
  }

  // Few are ever this near each other, so who is angry is asked last.
  function find(seen) {
    const { count } = citizens;
    for (let i = 1; i < count; i++) {
      const p = citizens.at(i);
      if (!inside(seen, p)) continue;
      for (let j = 0; j < i; j++) {
        const q = citizens.at(j), dx = p.x - q.x, dy = p.y - q.y;
        if (dx * dx + dy * dy > NEAR * NEAR || !inside(seen, q) || !citizens.settled(p, q) || !citizens.settled(q, p)) continue;
        if (!metLately(p.id, q.id) && isAngry(p.id) && isAngry(q.id)) return start(p, q);
      }
    }
  }

  // As much of the step d from v as stays in the same cell.
  function within(v, d) {
    const from = Math.floor(v / tile) * tile;
    return Math.max(from + 1, Math.min(from + tile - 1, v + d)) - v;
  }

  // A step of theirs, never out of their own cell: it is sidewalk and nobody else's.
  function shift(s, dx, dy) {
    const { p } = s;
    citizens.move(p, within(p.x, dx), within(p.y, dy), true);
    s.x = p.x; s.y = p.y;
  }

  function close(dt) {
    const dx = lose.x - win.x, dy = lose.y - win.y, d = Math.sqrt(dx * dx + dy * dy) || 1, most = STEP * dt / 1000;
    const step = Math.max(-most, Math.min(most, (d - CLOSE) / 2)) / d;
    shift(win, dx * step, dy * step);
    shift(lose, -dx * step, -dy * step);
  }

  function land() {
    const on = left & 1 ? lose : win, from = other(on), luck = left === 1 ? 100 : random(dice) % 100;
    const dx = on.x - from.x, dy = on.y - from.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
    landed = true;
    if (luck < MISSED) return;
    hurts = luck >= MISSED + GUARDED;
    emit(hurts ? "blow" : "guard", on.x, on.y, dx / d, dy / d, on.id);
    if (left > 1) return;
    fellAt = blowAt + LANDS;
    emit("down", on.x, on.y, dx / d, dy / d, on.id);
    emit("end", on.x, on.y, 0, 0, -1, win.id, lose.id);
  }

  // Every blow there is time for in this step, in order.
  function trade() {
    while (fellAt < 0) {
      if (!landed && t >= blowAt + LANDS) land();
      if (fellAt >= 0 || t < blowAt + gap) return;
      blowAt += gap; gap = roll(); left--; landed = hurts = false;
    }
  }

  function show() {
    const since = t - blowAt, striker = left & 1 ? win : lose;
    for (let i = 0; i < 2; i++) {
      const s = i ? win : lose, { p } = s, o = other(s);
      if (!p) continue;
      p.pose = fellAt >= 0 && s === lose ? DOWN : s === striker && since >= 0 && since < PUNCH_MS ? PUNCH
        : s !== striker && hurts && since < LANDS + HURT_MS ? HURT : fellAt >= 0 ? NONE : STANCE;
      p.dir = dirIndex(o.x - s.x, o.y - s.y);
    }
  }

  // Before anybody fell. Whoever still stands has won if somebody else knocked the other one down.
  function cutShort(standsWin, standsLose) {
    const down = (s) => s.p.id === s.id && s.p.pose === DOWN;
    const up = standsWin && down(lose) ? win : standsLose && down(win) ? lose : null;
    emit("end", (win.x + lose.x) / 2, (win.y + lose.y) / 2, 0, 0, -1, up ? up.id : -1, up ? other(up).id : -1);
    letGo(win); letGo(lose);
  }

  // Half of those who are near stop to look; the others go round.
  function gather() {
    const x = (win.x + lose.x) / 2, y = (win.y + lose.y) / 2;
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i);
      if (hash(seed, p.id, 19) & 1 && (p.x - x) ** 2 + (p.y - y) ** 2 < WATCH * WATCH) citizens.look(p, x, y, WATCH_MS);
    }
  }

  const active = () => win.p !== null || lose.p !== null;

  return {
    events,
    get count() { return count; },
    /** From the moment they square up until the loser is up again. */
    get active() { return active(); },
    /** For whoever wants p for something else: p is free now, and so is the other one unless somebody has fallen. Tells no event. */
    stop(p) {
      const s = p && p === win.p ? win : p && p === lose.p ? lose : null;
      if (!s) return;
      letGo(s);
      if (fellAt < 0) letGo(other(s));
    },
    /** After citizens.update and fight.update. seen: the rect where one may start, { x, y, w, h }; kino is not needed: whom he hits or
     *  walks into is seen in the people themselves. */
    update(dt, kino, seen) {
      count = 0;
      now += dt; beat += dt;
      const due = beat >= FIND_MS;
      if (due) beat %= FIND_MS;
      if (!active()) {
        if (!due || now < nextAt) return;
        find(seen);
        if (active()) show();
        return;
      }
      met[pair].until = now + AGAIN_MS;
      t += dt;
      const a = keeps(win), b = keeps(lose);
      if (fellAt < 0) {
        if (!a || !b) return cutShort(a, b);
        close(dt);
        trade();
        if (due) gather();
      } else {
        if (!a || t >= fellAt + STAND_MS) letGo(win);
        if (!b || t >= fellAt + DOWN_MS) letGo(lose, LEAVE_MS);
      }
      show();
    },
  };
}
