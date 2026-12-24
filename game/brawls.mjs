// Who is angry fights whoever they bump into, unless that one is shy and calm (no DOM, no GL): blows in turns, and always one winner,
// drawn before the first.
// People belong to citizens.mjs, as in fight.mjs. Here they are held under a name, so it is seen at once when somebody else has one
// of them (Kino's fight by hitting them, the water, the end of the area), and then it is over for both. Whoever loses is knocked out, and
// citizens.mjs has them. Times in ms, distances in units.
import { POSE, hash, random } from "./citizens.mjs";
import { BODY, DEPTH, GAP, recoil, sideOf, thrust } from "./stance.mjs";
import { dirIndex } from "./walker.mjs";
import { KICK_EVERY, theirKick, theirKickJab } from "./fight.mjs";

const { NONE, GUARD, PUNCH, HURT, DOWN, KICK } = POSE, OURS = "brawl";
// One to a cell, whoever passes somebody is 20 to 44 away: this near is face to face or shoulder to shoulder.
const NEAR = 40, BEAT_MS = 250, REST_MS = 30000, AGAIN_MS = 120000; // again: the same two, after 2 hours of the game's clock
const READY_MS = 600, BLOW_GAP = 700, GAP_SPREAD = 401, BLOWS = 8, BLOWS_SPREAD = 4; // 5.6 to 11.7 s until one of them falls
const PUNCH_MS = 180, LANDS = 120, HURT_MS = 200, MISSED = 20, GUARDED = 25; // the last two in % of the blows
const STEP = 60; // u/s: how fast they get side by side
const JAB = 2 * BODY, RECOIL = 3 * BODY; // as the foe's in fight.mjs
const STAND_MS = 1500; // the winner, before walking off

/** isAngry(id), nerveOf(id): "shy", "brave" or "stubborn"; kin(a, b): are they married? They never fight; untouchable(id): nor do officers; tell(what, person, by): as in fight.mjs, by: the other one's id. Events: { type, x, y, dx, dy, on, winner, loser }: "blow", "guard" (it was
 *  stopped) and "down" where `on`, an id, stands, (dx, dy) the way it goes; "end" with the ids of both, -1 when nobody won. */
export function createBrawls({ citizens, isAngry, nerveOf, kin = () => false, seed = 1, tile = 32, tell = () => {}, untouchable = () => false, kicks = () => true }) {
  const events = [], dice = { rng: hash(seed, 0, 16) || 1 };
  // Who will win and who will lose, null once let go, and where each was left.
  const win = { p: null, id: -1, x: 0, y: 0, blows: 0 }, lose = { p: null, id: -1, x: 0, y: 0, blows: 0 };
  const met = Array.from({ length: 8 }, () => ({ a: -1, b: -1, until: 0 })); // more than fit in AGAIN_MS
  let count = 0, now = 0, beat = 0, nextAt = 0, fought = 0;
  // Since they squared up; the blow being given: when it began, how long until the next one, how many are left with it (the last one is
  // the winner's), whether it has landed and hurt; and when the loser fell, -1 before.
  let t = 0, blowAt = 0, gap = 0, left = 0, landed = false, hurts = false, fellAt = -1, kick = false;
  let side = 1; // of the winner, on which the loser stands

  function emit(type, x, y, dx, dy, on, winner = -1, loser = -1) {
    const e = events[count++] ??= { type: "", x: 0, y: 0, dx: 0, dy: 0, on: -1, winner: -1, loser: -1 };
    e.type = type; e.x = x; e.y = y; e.dx = dx; e.dy = dy; e.on = on; e.winner = winner; e.loser = loser;
  }
  const roll = () => BLOW_GAP + random(dice) % GAP_SPREAD;
  const other = (s) => (s === win ? lose : win);
  const inside = (r, p) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;

  // Is this one still ours?
  // Each one's third blow is a kick: the same blow, drawn so.
  const striker = () => (left & 1 ? win : lose);
  function blow() { const s = striker(); kick = ++s.blows % KICK_EVERY === 0 && kicks(s.id); }

  const keeps = ({ p }) => p !== null && p.by === OURS && citizens.held(p);

  function letGo(s) {
    const { p } = s, { x, y } = other(s), ours = keeps(s);
    s.p = null;
    if (p) p.jab = 0;
    if (!ours) return;
    citizens.release(p);
    p.dir = dirIndex(p.x - x, p.y - y);
  }

  // By who they are and how many have fought before: the same two do not always end alike.
  function winnerOf(a, b) {
    const lo = Math.min(a, b), hi = Math.max(a, b), bold = (id) => (nerveOf(id) === "shy" ? 0 : 1);
    return hash(hash(hash(seed, lo, 17), hi, 18), fought, 20) % 100 < 50 + 15 * (bold(lo) - bold(hi)) ? lo : hi;
  }

  function take(s, p) {
    citizens.hold(p, OURS);
    s.p = p; s.id = p.id; s.x = p.x; s.y = p.y;
  }

  function start(p, q) {
    const first = winnerOf(p.id, q.id) === p.id;
    take(win, first ? p : q); take(lose, first ? q : p);
    // Their cells say so, else who is where.
    side = Math.sign(Math.floor(lose.x / tile) - Math.floor(win.x / tile)) || sideOf(lose.x - win.x, (p.id + q.id) & 1 ? -1 : 1);
    t = 0; blowAt = READY_MS; gap = roll(); left = BLOWS + random(dice) % BLOWS_SPREAD; landed = hurts = false; fellAt = -1;
    win.blows = lose.blows = 0;
    blow();
    nextAt = now + REST_MS;
    const m = met[++fought % met.length];
    m.a = p.id; m.b = q.id; m.until = now + AGAIN_MS;
  }

  function metLately(a, b) {
    for (const m of met) if (m.until > now && ((m.a === a && m.b === b) || (m.a === b && m.b === a))) return true;
    return false;
  }

  // Would a, if angry, take it out on b?
  const picksOn = (a, b) => isAngry(a.id) && nerveOf(b.id) !== "shy";

  // Few are ever this near each other, so who is angry is asked last.
  function find(seen) {
    const { count } = citizens;
    for (let i = 1; i < count; i++) {
      const p = citizens.at(i);
      if (!inside(seen, p)) continue;
      for (let j = 0; j < i; j++) {
        const q = citizens.at(j), dx = p.x - q.x, dy = p.y - q.y;
        if (dx * dx + dy * dy > NEAR * NEAR || !inside(seen, q) || !citizens.settled(p, q) || !citizens.settled(q, p)) continue;
        if (!metLately(p.id, q.id) && !kin(p.id, q.id) && ((isAngry(p.id) && isAngry(q.id)) || picksOn(p, q) || picksOn(q, p)) && !untouchable(p.id) && !untouchable(q.id)) return start(p, q);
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

  // Towards being side by side: half of what is missing each, and what the first one's cell does not let them do, the other.
  function close(dt) {
    const most = STEP * dt / 1000;
    for (let i = 0; i < 2; i++) {
      const dx = lose.x - win.x, dy = lose.y - win.y;
      const ex = side * GAP - dx, ey = Math.max(-DEPTH, Math.min(DEPTH, dy)) - dy, d = Math.sqrt(ex * ex + ey * ey);
      if (d === 0) return;
      const k = Math.min(i ? 1 : 0.5, most / d) * (i ? 1 : -1);
      shift(i ? lose : win, ex * k, ey * k);
    }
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
    on.p.jab = 0;
    citizens.knockOut(on.p);
    won(win);
    lose.p = null;
  }

  // up: who is still on their feet, null when nobody has won.
  function won(up) {
    const down = up && other(up), at = down ?? win;
    emit("end", at.x, at.y, 0, 0, -1, up ? up.id : -1, down ? down.id : -1);
    if (!up) return;
    tell("hit", down.p, up.id);
    tell("lost_to_kino", down.p, up.id); // the event's name; `by` says to whom
    tell("beat_kino", up.p, down.id);
  }

  // Every blow there is time for in this step, in order.
  function trade() {
    while (fellAt < 0) {
      if (!landed && t >= blowAt + LANDS) land();
      if (fellAt >= 0 || t < blowAt + gap) return;
      blowAt += gap; gap = roll(); left--; landed = hurts = false;
      blow();
    }
  }

  function show() {
    const since = t - blowAt, his = striker();
    for (let i = 0; i < 2; i++) {
      const s = i ? win : lose, { p } = s, o = other(s);
      if (!p) continue;
      const striking = s === his && since >= 0 && (kick ? theirKick(since).drawn : since < PUNCH_MS);
      p.pose = striking ? (kick ? KICK : PUNCH) : s !== his && hurts && since < LANDS + HURT_MS ? HURT : fellAt >= 0 ? NONE : GUARD;
      p.dir = dirIndex(o.x - s.x, o.y - s.y);
      p.blowMs = p.pose === PUNCH ? since : p.pose === KICK ? theirKick(since).at : -1;
      p.jab = p.pose === PUNCH ? JAB * thrust(since, LANDS, PUNCH_MS) : p.pose === KICK ? theirKickJab(since, p.dir)
        : p.pose === HURT ? 0 - RECOIL * recoil(since - LANDS, HURT_MS) : 0;
    }
  }

  // Before anybody fell. Whoever still stands has won if somebody else knocked the other one down.
  function cutShort(standsWin, standsLose) {
    won(standsWin && lose.p.pose === DOWN ? win : standsLose && win.p.pose === DOWN ? lose : null);
    letGo(win); letGo(lose);
  }

  const active = () => win.p !== null || lose.p !== null;

  return {
    events,
    get count() { return count; },
    /** From the moment they square up until the winner walks off. */
    get active() { return active(); },
    /** The id of whom this one is fighting now, or -1. */
    against: (id) => (!active() ? -1 : id === win.id ? lose.id : id === lose.id ? win.id : -1),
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
      const due = beat >= BEAT_MS;
      if (due) beat %= BEAT_MS;
      if (!active()) {
        if (!due || now < nextAt) return;
        find(seen);
        if (active()) show();
        return;
      }
      met[fought % met.length].until = now + AGAIN_MS;
      t += dt;
      const a = keeps(win), b = keeps(lose);
      if (fellAt < 0) {
        if (!a || !b) return cutShort(a, b);
        close(dt);
        trade();
        if (due) citizens.onlookers((win.x + lose.x) / 2, (win.y + lose.y) / 2);
      } else if (!a || t >= fellAt + STAND_MS) letGo(win);
      show();
    },
  };
}
