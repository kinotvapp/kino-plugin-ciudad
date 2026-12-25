// Kino's fights (no DOM, no GL): walking into people, or running, who then fall, his punches and kicks, one opponent at a time who hits back, the angry who
// come for him, and people run over by the traffic or pushed into the water.
// People belong to citizens.mjs: here they are held, posed, pushed and let go. Times in ms, distances in units.
import { DOORWAY, POSE, hash, random, stand, walked } from "./citizens.mjs";
import { carOverlaps, hitDamage, knockback } from "./hit.mjs";
import { RUN_SPEED } from "./police.mjs";
import { BODY, DEPTH, GAP, placed, recoil, sideOf, spotBeside, thrust } from "./stance.mjs";
import { KNEE, dirIndex } from "./walker.mjs";

const { NONE, GUARD, PUNCH, HURT, DOWN, KICK } = POSE;
const STOMP = 6; // his alone, on who lies on the ground: no pose of theirs
const REACH = 34, REMEMBER_MS = 200, ROW_MS = 700; // his blows and theirs; the third of his in a row is a kick
const ACTS = { [PUNCH]: { type: "punch", ms: 220, lands: 80, damage: 11, back: 4, jab: 2 * BODY }, [KICK]: { type: "kick", ms: 320, lands: 140, damage: 20, back: 16, jab: 2 * BODY }, [HURT]: { ms: 250 },
  [STOMP]: { type: "stomp", ms: 320, lands: 140, damage: 11, jab: 7 * BODY } }; // jab: his foot over the middle of them
const BUMP = 14, STARE_MS = 2000, STARE_STREET_MS = 600, CALM_MS = 3000; // in the street cars come; calm: not bumped again
const FELL_MS = 900, SIT_MS = 500, UP_MS = 900, SHOVED = 90, SHOVED_BY = 11; // whom he runs into: on the ground, sitting up, looking at him; u/s at first, and how far that takes them
// Hurt and their own blow are over before his next one lands (220 ms after the last), so whoever mashes meets a guard.
const HURT_MS = 200, FLEE_MS = 4000, FLEE_DOWN_MS = 2500;
const CHASE = 70, CHASE_AWAY = 55; // on guard; away: slower than he walks
// Their guard is up with him within STRIKE (to LEAVE, once up) and not going away. Else they go after him: faster than he
// walks, slower than he runs, and no nearer than HEEL while he goes, from where they hit on the move.
const LEAVE = 42, PURSUE = 80, PURSUE_RUN = RUN_SPEED * 7 / 8, PACE_MS = 200; // PACE_MS: from one of those speeds to the other
const HEEL = 22;
// Going away: his way points this much (cos) or more from them, for LEAVING_MS: a tap of the stick drops nobody's guard.
const AWAY_COS = 0.3, LEAVING_MS = 150;
const REEL_MS = 300; // thrown back by a blow of theirs (main.js: 250), standing is not stopping
const CATCH_WAIT = 600; // farther than LEAVE and reached again: this long at least before they hit
// What ends it: this long after him without reaching him; this long in all the fight with him going away or ahead of them;
// held up this long in a row.
const PURSUIT_MS = 8000, PURSUITS_MS = 8000, STUCK_MS = 3000;
const ON_GUARD = 60; // standing, he has his guard up only with them this near
const STEP_SPEED = 240, STEP_MS = 150, CIRCLE_MS = 400; // his step to their side, at most; how long they try to get to his before hitting from where they are
const JAB = 2 * BODY, RECOIL = 3 * BODY; // units a drawing is thrown forward by a blow of theirs (as `jab` of ACTS, of his), and back by being hit
const SHOWN = 4, FLY_MS = 120; // of a push, the units they are drawn to move at once; the rest, a kick's, over this long: it would land on air
const STRIKE = 30, STRIKE_MS = 180, STRIKE_LANDS = 120, STRIKE_DAMAGE = 18, STRIKE_GAP = 2200, STRIKE_SPREAD = 601;
export const KICK_EVERY = 3; // their third blow is a kick, as his third in a row
const MERCY_MS = 800; // one blow of theirs at most hurts him in this long, counters included; cars are not theirs
// % of the blows on their guard they stop: when he takes EASY_MS from one to the next, and when he rushes them (RUSH_MS or less). Never
// more than BLOCKS_IN_ROW: he sees his blows land (owner).
const FIGHTER_BLOCKS = [25, 55], STUBBORN_BLOCKS = [35, 80], EASY_MS = 1000, RUSH_MS = 300, BLOCKS_IN_ROW = 2, BLOCK_DAMAGE = 1;
const AWAY = 64;
const CRAWL = 60; // u/s: slower than he walks, his car only pushes
const FALL = 10, RUN_OVER_MS = 2000, SLIDE_MS = 250, SAFE_MS = 2000; // safe: not run over again, once up
const BAR_MS = 2000, NO_CARS = [];
const BLOW_MS = 3000; // run over this soon after his blow: his doing
const SIGHT = 160, PARTED = 240, BACK = 70, CHASE_MS = 8000, FIRST_STRIKE = 600; // of who is angry with him; BACK: so near, whom he left in the middle of a fight has him again; the last: on guard before they hit

// His drawing in a fight, ms into his blow: [until when, column of kino.png]; after the last one, on guard. The fist and the foot
// are out before the blow lands and stay so a while.
const [ON_GUARD_COL, PUNCH_COL, KICK_COL, HURT_COL, DOWN_COL, COCKED_COL, HALF_COL] = [9, 10, 11, 12, 13, 14, 15];
const KNEE_UP = 125, KNEE_BACK = 260, KNEE_DOWN = 305;
const DRAWN = {
  [PUNCH]: [[40, COCKED_COL], [70, HALF_COL], [150, PUNCH_COL], [195, HALF_COL]],
  [KICK]: [[KNEE_UP, KNEE], [KNEE_BACK, KICK_COL], [KNEE_DOWN, KNEE]],
  [STOMP]: [[KNEE_UP, KNEE]], // and the foot comes down
};
// Sideways his kick is drawn leaning back, his head 6 units behind where it is on guard: he goes there and comes back, not at once.
const LEANT = 6 * BODY;
const upright = (ms) => (ms < KNEE_UP ? 1 - ms / KNEE_UP : ms > KNEE_BACK && ms < KNEE_DOWN ? (ms - KNEE_BACK) / (KNEE_DOWN - KNEE_BACK) : 0);
/** How far forward a drawing is put, `ms` into a kick seen looking `dir` (0 to 7). */
export const leant = (ms, dir) => (dir % 4 === 2 ? LEANT * upright(ms) : 0);
// A neighbour's kick is given in the time of their punch, so that nothing of the fight changes: it lands at 120 ms as it, and
// is drawn as Kino's kick from this far in (his lands later), on past where a punch would be over.
export const KICK_LEAD = 20;
/** `ms` into a neighbour's kick: is it still drawn, and how far forward it is put. */
export const theirKick = (ms) => ({ drawn: ms + KICK_LEAD < ACTS[KICK].ms, at: ms + KICK_LEAD });
export const theirKickJab = (ms, dir) => ACTS[KICK].jab * thrust(ms + KICK_LEAD, ACTS[KICK].lands, ACTS[KICK].ms) + leant(ms + KICK_LEAD, dir);
export function blowColumn(pose, ms) {
  if (pose === HURT) return HURT_COL;
  if (pose === DOWN) return DOWN_COL;
  const moments = DRAWN[pose];
  if (moments) for (let i = 0; i < moments.length; i++) if (ms < moments[i][0]) return moments[i][1];
  return ON_GUARD_COL;
}

/** The energy at which somebody has had enough, always the same for them: 50 % run at the first blow, 35 % at 30, 15 % at 0. */
export const limitOf = (id, seed) => { const n = hash(seed, id, 14) % 100; return n < 50 ? 100 : n < 85 ? 30 : 0; };

/** hitKino(damage): takes his health; false when he cannot be hurt now. Events: { type, x, y, dx, dy, who, says }, x, y where it happens
 *  and dx, dy the unit vector of the push (0, 0 for a swing and a splash). Every punch and kick starts with a swing.
 *  who: the person his blow landed on, else null; says: what they shout then (fight-talk.mjs): "help", "give_up", "dare", "reply" or "".
 *  tell(what, person, by): what has just happened to somebody, for their memory (people.mjs); by null: nobody did it.
 *  angry(id): are they angry with him? metal: what his blows land on when nobody is within reach (carhits.mjs): near(x, y, dir) gives the
 *  point in front of him, or null, and hit(type, x, y, dir) is the blow.
 *  untouchable(id): an officer, who stops every blow on their feet and loses nothing, unless they are fighting him.
 *  officers (cops.mjs): takes(p), do his blows hurt them now? blow(p, damage, rush) does it: "block", "hurt" or "down";
 *  rival(x, y): the nearest one fighting him, or null. Theirs to hold: never held, hurt nor knocked out from here. */
export function createFight({ citizens, hitKino, seed = 1, tell = () => {}, angry = () => false, metal = null, untouchable = () => false, kicks = () => true, officers = null }) {
  const unsettled = new Set(); // ids of whom he left in the middle of a fight, neither beaten nor scared
  const events = [], states = new Map(), dice = { rng: hash(seed, 0, 15) || 1 };
  let count = 0, pose = NONE, dir = -1, kx = 0, ky = 0;
  // Kino: what he is doing, for how long, which way and to whom (null once it has landed).
  let act = NONE, actMs = 0, actDir = -1, target = null, targetId = -1, wanted = 0, sinceBlow = Infinity, inRow = 0, rush = 0;
  // The foe: how long their blow has lasted and whether it is still to land, the wait for the next one, how many they have thrown;
  // how many of his they have stopped in a row, and is their blow the answer to one of those?
  let foe = null, foeId = -1, stopped = 0, answers = false, strikes = 0, strikeMs = 0, toLand = false, nextStrike = 0, mercy = 0;
  // Are they going after him and how fast; has he got farther than LEAVE; for how long he has been going away, they after him
  // without reaching him, both in all the fight, and held up.
  let pursuing = false, pace = PURSUE, outrun = false, awayMs = 0, pursuedMs = 0, pursuitsMs = 0, stuckMs = 0;
  let last = null, lastId = -1, barMs = 0; // the last one hurt
  let chaser = null; // who is coming for him
  let aimed = false, alive = true; // his blow is for the metal; he can be fought
  // His step to their side before the blow: how long it has taken, -1 when he takes none, and how far he still was.
  let closing = -1, before = 0, kside = 0, fside = 0; // the side of the other one each last took
  const step = { vx: 0, vy: 0 }, spot = { x: 0, y: 0 };
  const box = { x: 0, y: 0, w: 8, h: 8 };

  function emit(type, x, y, dx, dy, who = null, says = "") {
    const e = events[count++] ??= { type: "", x: 0, y: 0, dx: 0, dy: 0, who: null, says: "" };
    e.type = type; e.x = x; e.y = y; e.dx = dx; e.dy = dy; e.who = who; e.says = says;
  }
  const roll = () => STRIKE_GAP + random(dice) % STRIKE_SPREAD;
  const spent = (p) => p.energy <= limitOf(p.id, seed);
  const facing = (p) => dirIndex(kx - p.x, ky - p.y);

  // ms left of: hold (staring, hurt or down), calm (cannot be bumped), safe (from cars), slide (at vx, vy); car: the one that
  // ran them over; keen: will they go after him this time? 0 not asked yet, 1 no (or no more), 2 yes. Blank for somebody new in the
  // same object: people are recycled.
  function stateOf(p) {
    let s = states.get(p);
    if (!s) states.set(p, s = { id: -1, keen: 0, struck: 0, hold: 0, calm: 0, safe: 0, slide: 0, flown: 0, vx: 0, vy: 0, car: null, fell: false });
    if (s.id !== p.id || (s.hold > 0 && !citizens.held(p))) { s.id = p.id; s.keen = s.struck = s.hold = s.calm = s.safe = s.slide = 0; s.car = null; s.fell = false; }
    return s;
  }

  function hold(p, as, ms) {
    citizens.hold(p);
    p.pose = as; p.dir = facing(p);
    const s = stateOf(p);
    s.hold = ms; s.flown = 0; s.fell = false;
  }

  function show(p) { last = p; lastId = p.id; barMs = BAR_MS; }

  function hurt(p, damage, as, ms) {
    hold(p, as, ms);
    p.energy = Math.max(0, p.energy - damage);
    show(p);
  }

  // Returns whether they are still there to be held: in the water they are out of it all.
  function push(p, dx, dy) {
    if (!citizens.held(p)) return false; // already in the water
    citizens.move(p, dx, dy);
    if (citizens.held(p)) return true;
    if (p === foe) foe = null;
    if (p === last) barMs = 0;
    emit("splash", p.x, p.y, 0, 0);
    tell("drowned", p);
    return false;
  }

  // With no energy left they are out, and nobody's foe.
  function knockOut(p) {
    stateOf(p).hold = 0;
    unsettled.delete(p.id);
    if (p === foe) foe = null;
    citizens.knockOut(p);
  }

  // They run for fleeMs, or just turn away from him and walk on; a foe he got away from does not forget it.
  function letGo(p, fleeMs = 0) {
    const s = stateOf(p);
    if (fleeMs) unsettled.delete(p.id); else if (p === foe && !spent(p)) unsettled.add(p.id);
    s.hold = 0; s.calm = fleeMs + CALM_MS; s.keen = 1;
    if (p === foe) foe = null;
    if (fleeMs) citizens.flee(p, kx, ky, fleeMs);
    else if (citizens.held(p)) { citizens.release(p); p.dir = dirIndex(p.x - kx, p.y - ky); }
  }

  // Whoever is staring, hurt or down, until their time is up.
  function wait(p, dt) {
    const s = stateOf(p);
    s.calm -= dt; s.safe -= dt; s.struck -= dt;
    if (s.slide > 0) {
      const left = Math.max(0, s.slide - dt), k = (s.slide + left) / 2 / SLIDE_MS * (s.slide - left) / 1000; // its mean over the step
      s.slide = left;
      push(p, s.vx * k, s.vy * k);
    }
    if (s.hold <= 0) return;
    if (p.pose === NONE) p.dir = facing(p);
    if ((s.hold -= dt) > 0) return;
    if (s.fell && p.pose !== NONE) { s.hold = p.pose === DOWN ? SIT_MS : UP_MS; p.pose = p.pose === DOWN ? HURT : NONE; return; } // they sit up, then stand
    if (p.pose === DOWN) s.safe = SAFE_MS;
    if (p.pose === NONE) letGo(p);
    else if (p === foe && !spent(p)) p.pose = GUARD;
    else {
      if (p.pose === HURT) tell("ran_away", p);
      letGo(p, p.pose === DOWN ? FLEE_DOWN_MS : FLEE_MS);
    }
  }

  // A moving car over somebody in the street, unless they are down, just up, or the last one is still passing over them.
  function runOver(p, cars) {
    const s = stateOf(p);
    if (p.pose === DOWN || s.safe > 0) return;
    box.x = p.x - box.w / 2; box.y = p.y - box.h / 2;
    if (s.car?.placed && carOverlaps(s.car, box)) return;
    s.car = null;
    if (!citizens.inStreet(p)) return;
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i], damage = car.placed && carOverlaps(car, box) ? hitDamage(car.speed, car.vehicle.kind) : 0;
      if (damage === 0) continue;
      const { vx, vy } = knockback(car, box), v = Math.hypot(vx, vy);
      const his = s.struck > 0 || p.scared > 0 || p.leapt; // leapt: out of the way of his car; asked before hurt(), which ends their running
      hurt(p, damage + FALL, DOWN, RUN_OVER_MS);
      if (p.energy === 0) knockOut(p);
      s.car = car; s.vx = vx; s.vy = vy; s.slide = SLIDE_MS;
      emit("down", p.x, p.y, vx / v, vy / v);
      tell("run_over", p, his ? "kino" : null);
      return;
    }
  }

  // Kino's own car over somebody, wherever they are. Slower than he walks it only pushes them aside.
  function runDown(p, car) {
    const s = stateOf(p), v = Math.abs(car.speed);
    if (p.pose === DOWN || p.sink > 0 || p.move === DOORWAY) return; // down: for longer than any takes to pass over them
    box.x = p.x - box.w / 2; box.y = p.y - box.h / 2;
    if (!carOverlaps(car, box)) return;
    if (v < CRAWL || s.safe > 0) { // or they have just got up
      const rx = p.x - car.x, ry = p.y - car.y, b = ry * car.hx - rx * car.hy, half = car.vehicle.width / 2 + box.w / 2 + 1, side = b < 0 ? -1 : 1;
      if (!citizens.shove(p, -car.hy * (side * half - b), car.hx * (side * half - b)) && !citizens.shove(p, -car.hy * (-side * half - b), car.hx * (-side * half - b))) {
        const on = car.vehicle.length / 2 + box.w / 2 + 1 - Math.abs(rx * car.hx + ry * car.hy), way = Math.sign(rx * car.hx + ry * car.hy) || 1;
        citizens.shove(p, car.hx * way * on, car.hy * way * on);
      }
      return;
    }
    const { vx, vy } = knockback(car, box), w = Math.hypot(vx, vy);
    hurt(p, hitDamage(v, car.vehicle.kind) + FALL, DOWN, RUN_OVER_MS);
    if (p.energy === 0) knockOut(p);
    s.vx = vx; s.vy = vy; s.slide = SLIDE_MS;
    emit("over", p.x, p.y, vx / w, vy / w);
    tell("run_over", p, "kino", true);
  }

  // Leaves in `spot` where whoever is at (ax, ay) goes to fight who is at (x, y): beside them, the side `last` when in doubt, or the other
  // one; with no room on either, GAP away on the straight line, or where they are if nearer, or if that spot cannot be stood on and they
  // are within `stay` already. Returns the side, 0 without one.
  function aim(x, y, ax, ay, last, street, stay) {
    let side = sideOf(ax - x, last);
    for (let i = 0; i < 2; i++, side = -side) {
      spotBeside(x, y, ay - y, side, spot);
      if (citizens.standable(spot.x, spot.y, street)) return side;
    }
    const d = Math.hypot(ax - x, ay - y), k = Math.min(1, GAP / (d || 1));
    spot.x = x + (ax - x) * k; spot.y = y + (ay - y) * k;
    if (d <= stay && !citizens.standable(spot.x, spot.y, street)) { spot.x = ax; spot.y = ay; }
    return 0;
  }

  // The step ends on arrival, when its time is up, against a wall or if he walks off; then the blow begins.
  function closeIn(dt, kino) {
    const p = target;
    if (p.id !== targetId || (p.pose === DOWN) !== (act === STOMP) || Math.hypot(p.x - kx, p.y - ky) > AWAY) { act = NONE; target = null; closing = -1; return; }
    actDir = dirIndex(p.x - kx, p.y - ky);
    kside = aim(p.x, p.y, kx, ky, kside, citizens.inStreet(kino), Infinity) || kside; // never into the street for it
    if (act === STOMP && kside) spot.y = p.y + DEPTH; // nearer the camera, or they would cover his foot
    const dx = spot.x - kx, dy = spot.y - ky, left = Math.hypot(dx, dy);
    if (left <= 1 || closing >= STEP_MS || left >= before || (closing > 0 && (kino.vx !== 0 || kino.vy !== 0))) { closing = -1; return; }
    const v = dt > 0 ? Math.min(left, STEP_SPEED * Math.min(dt, STEP_MS - closing) / 1000) / left * 1000 / dt : 0;
    step.vx = dx * v; step.vy = dy * v;
    closing += dt; before = left;
  }

  // His foe, else the officer he is at while in reach, or his blows are shared out and nobody falls; else the nearest one fighting him,
  // near enough to be on guard against.
  function opponent() {
    if (foe) return foe;
    if (last?.id === lastId && officers?.takes(last) && (last.x - kx) ** 2 + (last.y - ky) ** 2 <= REACH * REACH) return last;
    const p = officers?.rival(kx, ky);
    return p && (p.x - kx) ** 2 + (p.y - ky) ** 2 <= ON_GUARD * ON_GUARD ? p : null;
  }

  // Who is on their feet goes first, then who lies there. He faces whom he hits, else his foe, else the way he already faces since his last blow, else where he was going.
  function start(kino) {
    rush = Math.min(1, Math.max(0, (EASY_MS - sinceBlow) / (EASY_MS - RUSH_MS)));
    inRow = sinceBlow <= ROW_MS ? inRow + 1 : 1;
    wanted = actMs = sinceBlow = 0;
    const him = opponent();
    target = him && him.pose !== DOWN && Math.hypot(him.x - kx, him.y - ky) <= REACH ? him : citizens.nearest(kx, ky, REACH) ?? citizens.fallen(kx, ky, REACH);
    act = target?.pose === DOWN ? STOMP : inRow === 3 ? KICK : PUNCH;
    if (act !== PUNCH) inRow = 0;
    targetId = target ? target.id : -1;
    const at = target ?? (him?.pose === DOWN ? null : him);
    actDir = at ? dirIndex(at.x - kx, at.y - ky) : dir >= 0 ? dir : kino.dir ?? -1;
    const point = target ? null : metal?.near(kx, ky, actDir);
    aimed = !!point;
    if (point) actDir = dirIndex(point.x - kx, point.y - ky);
    closing = target && (!placed(target.x - kx, target.y - ky) || (act === STOMP && ky < target.y)) ? 0 : -1;
    before = Infinity;
    if (closing === 0 && target === foe) kside = -fside; // the one they leave him
    emit("swing", kx, ky, 0, 0);
  }

  // For the fight a punch and a kick are one: the same damage, wait and moment of landing. The kick is only drawn so, and
  // still drawn when a punch would be over. Officers and paramedics do not kick (kicks).
  function strike(answer = false) { answers = answer; foe.pose = ++strikes % KICK_EVERY === 0 && kicks(foe.id) ? KICK : PUNCH; strikeMs = 0; toLand = true; nextStrike = roll(); }

  // On guard they may stop a blow, unless it is the one that finishes them or they have just stopped BLOCKS_IN_ROW.
  function blocks(p, damage) {
    const limit = limitOf(p.id, seed), [easy, rushed] = limit ? FIGHTER_BLOCKS : STUBBORN_BLOCKS;
    return p === foe && stopped < BLOCKS_IN_ROW && (p.pose === GUARD || (p.pose === KICK && strikeMs >= STRIKE_MS)) && p.energy - damage > limit && random(dice) % 100 < easy + rush * (rushed - easy);
  }

  function takeOn(p, wait) {
    foe = p; foeId = p.id; strikes = stopped = 0; nextStrike = wait; fside = -(kside || 1);
    pursuing = outrun = false; awayMs = pursuedMs = pursuitsMs = stuckMs = 0;
  }

  function land({ type, damage, back }) {
    const p = target, dx = p.x - kx, dy = p.y - ky, d = Math.hypot(dx, dy) || 1;
    target = null;
    if (p.id !== targetId || (p.pose === DOWN) !== (act === STOMP) || d > AWAY) return; // not there any more
    if (officers?.takes(p)) return onOfficer(p, type, damage, back, dx / d, dy / d);
    if (act !== STOMP && untouchable(p.id)) {
      emit("block", p.x, p.y, dx / d, dy / d, p);
      return tell("hit", p);
    }
    if (act === STOMP) return stomp(p, damage, dx / d, dy / d);
    if (blocks(p, damage)) {
      p.energy -= BLOCK_DAMAGE;
      stopped++;
      emit("block", p.x, p.y, dx / d, dy / d, p, "reply");
      return strike(true);
    }
    if (p === foe) stopped = 0;
    hurt(p, damage, HURT, HURT_MS);
    stateOf(p).struck = BLOW_MS;
    // Who has somebody else in front of him runs too (wait()).
    const says = p.energy === 0 ? "" : p === foe ? (spent(p) ? "give_up" : "reply") : foe || spent(p) ? "help" : "dare";
    emit(type, p.x, p.y, dx / d, dy / d, p, says);
    tell("hit", p);
    const { x, y } = p;
    if (!push(p, dx / d * back, dy / d * back)) return;
    const flown = Math.hypot(p.x - x, p.y - y) - SHOWN; // less than all of it against a wall
    stateOf(p).flown = flown > 0.1 ? flown : 0;
    if (!foe && !spent(p)) takeOn(p, roll());
    if (p.energy === 0) { knockOut(p); emit("down", p.x, p.y, dx / d, dy / d, p); tell("lost_to_kino", p); }
  }

  // Their energy, pose and fall are cops.mjs's; a push only moves them.
  function onOfficer(p, type, damage, back, ux, uy) {
    const did = officers.blow(p, damage, rush);
    show(p);
    emit(did === "block" ? "block" : type, p.x, p.y, ux, uy, p);
    tell("hit", p);
    if (did === "hurt") push(p, ux * back, uy * back);
    else if (did === "down") { emit("down", p.x, p.y, ux, uy, p); tell("lost_to_kino", p); }
  }

  // On who lies there. Out cold, they stay so for longer; else they stay down, and get up to hit back or to run (wait()).
  function stomp(p, damage, ux, uy) {
    const { energy, dir } = p;
    emit("stomp", p.x, p.y, ux, uy, p);
    tell("hit", p);
    if (energy === 0) return knockOut(p);
    hurt(p, damage, DOWN, Math.max(stateOf(p).hold, FELL_MS));
    p.dir = dir; // as they fell
    stateOf(p).struck = BLOW_MS;
    if (p.energy === 0) { knockOut(p); emit("down", p.x, p.y, ux, uy, p); tell("lost_to_kino", p); } else if (!foe && !spent(p) && !untouchable(p.id)) takeOn(p, roll());
  }

  // A blow reaches him, (dx, dy) the way it throws him: hurt, and his own blow is off.
  function flinch(dx, dy) {
    act = pose = HURT; actMs = 0; actDir = dir = dirIndex(-dx, -dy); target = null; aimed = false; closing = -1;
  }

  // The foe on guard, hitting or going after him; hurt or down, wait() has them.
  function fightBack(dt, kino) {
    const dx = kx - foe.x, dy = ky - foe.y, d = Math.hypot(dx, dy) || 1;
    foe.dir = facing(foe);
    const v = Math.hypot(kino.vx, kino.vy), away = v > 0 && kino.vx * dx + kino.vy * dy > AWAY_COS * v * d;
    if (away) awayMs += dt; else if (mercy <= MERCY_MS - REEL_MS) awayMs = 0; // mercy: from their last blow that hurt
    if (d > LEAVE) outrun = true;
    else if (outrun && d <= STRIKE) { outrun = false; nextStrike = Math.max(nextStrike, CATCH_WAIT); }
    const was = pursuing;
    pursuing = outrun || awayMs >= LEAVING_MS;
    if (pursuing && !was) pace = PURSUE;
    if (d <= STRIKE) pursuedMs = 0; else if (pursuing) pursuedMs += dt;
    if (pursuing || away) pursuitsMs += dt;
    const kicking = foe.pose === KICK;
    if (foe.pose === PUNCH || (kicking && (toLand || strikeMs < STRIKE_MS))) {
      if (!kicking && strikeMs >= STRIKE_MS) foe.pose = pursuing ? NONE : GUARD;
      if (!toLand || strikeMs < STRIKE_LANDS) return;
      toLand = false;
      if (d > REACH || mercy > 0 || !hitKino(STRIKE_DAMAGE)) return;
      mercy = MERCY_MS;
      emit("hurt", kx, ky, dx / d, dy / d);
      flinch(dx, dy);
      return;
    }
    if (d >= PARTED || (pursuing && pursuedMs >= PURSUIT_MS) || ((pursuing || away) && pursuitsMs >= PURSUITS_MS)) return letGo(foe);
    foe.pose = pursuing ? NONE : foe.pose === KICK && theirKick(strikeMs).drawn ? KICK : GUARD; // hurt or down on the way, wait() leaves them on guard
    if (!pursuing) stand(foe);
    const heels = pursuing && awayMs > 0;
    let side = 0;
    if (heels) { spot.x = kx; spot.y = ky; }
    else side = aim(kx, ky, foe.x, foe.y, fside, citizens.inStreet(kino), STRIKE); // from farther they come, street or not
    if (nextStrike <= 0 && (pursuing ? d <= STRIKE : placed(dx, dy) || (d <= STRIKE && (!side || nextStrike <= -CIRCLE_MS)))) return strike();
    if (side) {
      fside = side;
      const off = (foe.x - kx) * side;
      // A little near is no reason to step back, nor is him walking at them: they would back off ahead of him and never let him past.
      if (off < GAP && (off >= 10 * BODY || kino.vx * side > 0)) spot.x = foe.x;
    }
    if (pursuing) {
      const most = (PURSUE_RUN - PURSUE) * dt / PACE_MS;
      pace += Math.max(-most, Math.min(most, (kino.running ? PURSUE_RUN : PURSUE) - pace));
    }
    const speed = pursuing ? pace : kino.vx * dx + kino.vy * dy > 0 ? CHASE_AWAY : CHASE;
    const { x, y } = foe, far = Math.hypot(spot.x - x, spot.y - y), go = Math.min(speed * dt / 1000, far, heels ? Math.max(0, d - HEEL) : Infinity);
    if (go > 0) citizens.move(foe, (spot.x - x) / far * go, (spot.y - y) / far * go, true);
    const came = Math.hypot(foe.x - x, foe.y - y);
    if (pursuing) {
      if (came > 0) foe.dir = dirIndex(foe.x - x, foe.y - y);
      walked(foe, came, dt);
    }
    // Something in between that they can only slide along.
    stuckMs = d <= STRIKE || came > go / 2 ? 0 : stuckMs + dt;
    if (stuckMs >= STUCK_MS) letGo(foe);
  }

  // Who is angry with him, has the energy and sees him goes after him, half of the times they meet; one at a time, while he fights nobody.
  // Whom he left in the middle of a fight does so every time (owner): once he has been out of their sight, or comes back to them.
  function seek(p) {
    const s = stateOf(p), d2 = (p.x - kx) ** 2 + (p.y - ky) ** 2;
    const again = unsettled.has(p.id);
    if (d2 > (again ? SIGHT * SIGHT : PARTED * PARTED) || (again && s.keen === 1 && s.calm <= 0 && d2 < BACK * BACK)) s.keen = 0;
    if (s.keen === 1 || chaser || foe || d2 > SIGHT * SIGHT || spent(p) || !angry(p.id) || untouchable(p.id) || !citizens.sees(p, kx, ky)) return;
    if (s.keen === 0) s.keen = again ? 2 : 1 + random(dice) % 2;
    if (s.keen !== 2 || !citizens.chase(p, CHASE_MS)) return;
    s.keen = 1; chaser = p;
    if (again) { const d = Math.sqrt(d2) || 1; emit("again", p.x, p.y, (kx - p.x) / d, (ky - p.y) / d, p, "dare"); }
  }

  function callOff() { if (chaser) chaser.after = 0; chaser = null; }

  // Until they reach him, give up, or somebody has them: a blow, recycling.
  function chase() {
    if (foe || !(chaser.after > 0)) callOff();
    else if ((chaser.x - kx) ** 2 + (chaser.y - ky) ** 2 <= STRIKE * STRIKE) {
      citizens.hold(chaser);
      chaser.pose = GUARD; chaser.dir = facing(chaser);
      takeOn(chaser, FIRST_STRIKE);
      chaser = null;
    }
  }

  // Ahead of him, not just bumped or hurt, and in nobody else's hands.
  function inHisWay(p, { vx, vy }) {
    const s = stateOf(p);
    return p !== foe && (p.x - kx) * vx + (p.y - ky) * vy > 0 && s.hold <= 0 && s.calm <= 0 && !p.by;
  }

  // shortcut: looks at the two nearest only; look at everybody if crowds ever get that tight.
  function bump(kino) {
    let p = citizens.nearest(kx, ky, BUMP);
    if (p && !inHisWay(p, kino)) p = citizens.nearest(kx, ky, BUMP, p);
    if (!p || !inHisWay(p, kino)) return;
    if (kino.running) return untouchable(p.id) ? undefined : knockOver(p, kino); // an officer keeps their feet: he would get rid of them so
    hold(p, NONE, citizens.inStreet(p) ? STARE_STREET_MS : STARE_MS);
    const d = Math.hypot(kx - p.x, ky - p.y) || 1;
    emit("bump", p.x, p.y, (kx - p.x) / d, (ky - p.y) / d);
    tell("bumped", p);
  }

  // He runs into them: they fall the way he goes, sit up, stand and look at him. It hurts nobody and is no blow.
  function knockOver(p, { vx, vy }) {
    const v = Math.hypot(vx, vy), ux = vx / v, uy = vy / v, s = stateOf(p);
    hold(p, DOWN, FELL_MS);
    s.fell = true; s.safe = FELL_MS + SIT_MS + SAFE_MS;
    if (citizens.standable(p.x + ux * SHOVED_BY, p.y + uy * SHOVED_BY, citizens.inStreet(p))) { s.vx = ux * SHOVED; s.vy = uy * SHOVED; s.slide = SLIDE_MS; } // never into the water, nor off the pavement
    emit("fell", p.x, p.y, ux, uy);
    tell("bumped", p);
  }

  function reset() {
    if (foe && foe.pose !== DOWN) letGo(foe); // who is down stays down their time
    foe = target = null; aimed = false; closing = -1;
    step.vx = step.vy = 0;
    callOff();
    act = pose = NONE; dir = -1;
    wanted = 0;
  }

  // How far a person's drawing is thrown, while they hit or are hit. A blow they stop rocks them back too, into the one they answer with.
  function jabOf(p) {
    if (p.pose === PUNCH || p.pose === KICK) {
      if (p !== foe) return 0;
      return (p.pose === KICK ? theirKickJab(strikeMs, p.dir) : JAB * thrust(strikeMs, STRIKE_LANDS, STRIKE_MS)) - (answers ? RECOIL * recoil(strikeMs, STRIKE_LANDS) : 0);
    }
    const s = p.pose === HURT && citizens.held(p) ? states.get(p) : null;
    if (!s || s.hold <= 0 || s.fell) return 0;
    const ms = HURT_MS - s.hold;
    return s.flown * Math.max(0, 1 - ms / FLY_MS) - RECOIL * recoil(ms, HURT_MS);
  }

  const bar = () => foe ?? (barMs > 0 && last.id === lastId ? last : null);

  return {
    events, reset,
    /** u/s: how he must be moved after this update, while he steps to their side. */
    step,
    /** Units his drawing is thrown towards `dir`; negative when hit. */
    get jab() {
      if (act === HURT) return 0 - RECOIL * recoil(actMs, ACTS[HURT].ms);
      if (act === NONE || closing >= 0) return 0;
      return ACTS[act].jab * thrust(actMs, ACTS[act].lands, ACTS[act].ms) + (act === KICK && actDir % 4 === 2 ? LEANT * upright(actMs) : 0);
    },
    /** ms since his punch, kick or stomp began; 0 while he steps in, and when he throws none. */
    get blowMs() { return (act === PUNCH || act === KICK || act === STOMP) && closing < 0 ? actMs : 0; },
    get count() { return count; },
    get pose() { return pose; },
    /** 0 to 7, or -1 for wherever he walks. */
    get dir() { return dir; },
    get busy() { return act !== NONE; },
    get foe() { return foe; },
    /** Is the foe going after him, their guard down? */
    get pursued() { return !!foe && pursuing; },
    /** Whose energy to show: the foe's, else for a while that of the last one hurt, or null; energy is theirs, 0 to 1. */
    get bar() { return bar(); },
    get energy() { return (bar()?.energy ?? 0) / 100; },
    punch() { wanted = REMEMBER_MS; },
    flinch,
    /** p, who has just got out of a car, takes him on. False when they cannot now: he has a foe, they have had enough, or are far. */
    provoke(p) {
      if (!alive || foe || spent(p) || (p.x - kx) ** 2 + (p.y - ky) ** 2 > AWAY * AWAY) return false;
      callOff();
      citizens.hold(p);
      if (!citizens.held(p)) return false;
      p.pose = GUARD; p.dir = facing(p);
      takeOn(p, FIRST_STRIKE);
      return true;
    },
    /** After citizens.update. kino: { x, y, vx, vy, running, alive, dir }; cars: those of traffic.mjs. */
    /** cars: all that can run somebody over; wheel: the one Kino drives, or null. Events of that: "over". */
    update(dt, kino, cars = NO_CARS, wheel = null) {
      count = 0;
      step.vx = step.vy = 0;
      kx = kino.x; ky = kino.y;
      const standing = kino.vx === 0 && kino.vy === 0;
      if (!standing) dir = -1;
      actMs = closing >= 0 ? 0 : actMs + dt; sinceBlow += dt; strikeMs += dt; nextStrike -= dt; barMs -= dt; mercy -= dt;
      if (foe && (foe.id !== foeId || !citizens.held(foe))) foe = null; // recycled
      alive = kino.alive;
      if (!alive) reset();
      for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); wait(p, dt); runOver(p, cars); if (wheel?.on) runDown(p, wheel); if (kino.alive) seek(p); }
      if (!kino.alive) return;
      if (target && actMs >= ACTS[act].lands) land(ACTS[act]);
      if (aimed && actMs >= ACTS[act].lands) { aimed = false; metal.hit(ACTS[act].type, kx, ky, actDir); }
      if (act !== NONE && actMs >= ACTS[act].ms) act = NONE;
      // Theirs before his next one starts: a blow that has just begun would be cancelled.
      if (foe && (foe.pose === GUARD || foe.pose === PUNCH || foe.pose === KICK || (pursuing && foe.pose === NONE))) fightBack(dt, kino);
      if (wanted > 0) { if (act === NONE) start(kino); else wanted -= dt; }
      if (closing >= 0) closeIn(dt, kino);
      if (chaser) chase();
      if (!standing && act === NONE && (kino.running ? !wheel?.on : !foe)) bump(kino);
      const him = opponent(), near = him !== null && (him.x - kx) ** 2 + (him.y - ky) ** 2 <= ON_GUARD * ON_GUARD;
      pose = closing >= 0 ? GUARD : act !== NONE ? act : near && standing ? GUARD : NONE;
      dir = act !== NONE ? actDir : pose === GUARD ? dirIndex(him.x - kx, him.y - ky) : dir;
      for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); p.jab = jabOf(p); p.blowMs = p !== foe ? -1 : p.pose === PUNCH ? strikeMs : p.pose === KICK ? theirKick(strikeMs).at : -1; }
    },
  };
}
