// Kino's fights (no DOM, no GL): walking into people, his punches and kicks, and one opponent at a time who hits back.
// People belong to citizens.mjs: here they are held, posed, pushed and let go. Times in ms, distances in units.
import { POSE, hash, random } from "./citizens.mjs";
import { dirIndex } from "./walker.mjs";

const { NONE, GUARD, PUNCH, HURT, DOWN, KICK } = POSE;
const REACH = 34, REMEMBER_MS = 200, ROW_MS = 700; // his blows and theirs; the third of his in a row is a kick
const ACTS = { [PUNCH]: { type: "punch", ms: 220, lands: 80, damage: 14, push: 8 }, [KICK]: { type: "kick", ms: 320, lands: 140, damage: 26, push: 16 }, [HURT]: { ms: 250 } };
const BUMP = 14, STARE_MS = 2000, CALM_MS = 3000; // calm: not bumped again
const HURT_MS = 300, DOWN_MS = 3500, FLEE_MS = 4000, FLEE_DOWN_MS = 2500;
const CHASE = 70, CLOSE = 24, STRIKE = 30, STRIKE_MS = 260, STRIKE_LANDS = 120, STRIKE_DAMAGE = 8;
const AWAY = 64, FOLLOW_MS = 3000, FOLLOW = 160;

/** The energy at which somebody has had enough, always the same for them: 50 % run at the first blow, 35 % at 30, 15 % at 0. */
export const limitOf = (id, seed) => { const n = hash(seed, id, 14) % 100; return n < 50 ? 100 : n < 85 ? 30 : 0; };

/** hitKino(damage): takes his health; false when he cannot be hurt now. Events: { type, x, y, dx, dy }, x, y where it happens
 *  and dx, dy the unit vector of the push (0, 0 for a swing). Every punch and kick starts with a swing. */
export function createFight({ citizens, hitKino, seed = 1 }) {
  const events = [], states = new Map(), dice = { rng: hash(seed, 0, 15) || 1 };
  let count = 0, pose = NONE, dir = -1, kx = 0, ky = 0;
  // Kino: what he is doing, for how long, which way and to whom (null once it has landed).
  let act = NONE, actMs = 0, actDir = -1, target = null, targetId = -1, wanted = 0, sinceBlow = Infinity, inRow = 0;
  // The foe: how long their blow has lasted and whether it is still to land, the wait for the next one, how far they have followed.
  let foe = null, foeId = -1, strikeMs = 0, toLand = false, nextStrike = 0, followMs = 0, followed = 0;

  function emit(type, x, y, dx, dy) {
    const e = events[count++] ??= { type: "", x: 0, y: 0, dx: 0, dy: 0 };
    e.type = type; e.x = x; e.y = y; e.dx = dx; e.dy = dy;
  }
  const roll = () => 900 + random(dice) % 601;
  const spent = (p) => p.energy <= limitOf(p.id, seed);
  const facing = (p) => dirIndex(kx - p.x, ky - p.y);

  // hold: ms left held (staring, hurt or down); calm: ms left in which they cannot be bumped. Blank for somebody new in the
  // same object: people are recycled.
  function stateOf(p) {
    let s = states.get(p);
    if (!s) states.set(p, s = { id: -1, hold: 0, calm: 0 });
    if (s.id !== p.id || (s.hold > 0 && !citizens.held(p))) { s.id = p.id; s.hold = s.calm = 0; }
    return s;
  }

  function hold(p, as, ms) {
    citizens.hold(p);
    p.pose = as; p.dir = facing(p);
    stateOf(p).hold = ms;
  }

  // They run for fleeMs, or just walk on.
  function letGo(p, fleeMs = 0) {
    const s = stateOf(p);
    s.hold = 0; s.calm = fleeMs + CALM_MS;
    if (p === foe) foe = null;
    if (fleeMs) citizens.flee(p, kx, ky, fleeMs); else citizens.release(p);
  }

  // Whoever is staring, hurt or down, until their time is up.
  function wait(p, dt) {
    const s = stateOf(p);
    s.calm -= dt;
    if (s.hold <= 0) return;
    if (p.pose === NONE) p.dir = facing(p);
    if ((s.hold -= dt) > 0) return;
    if (p.pose === NONE) letGo(p);
    else if (p === foe && !spent(p)) p.pose = GUARD;
    else letGo(p, p.pose === DOWN ? FLEE_DOWN_MS : FLEE_MS);
  }

  function start() {
    inRow = sinceBlow <= ROW_MS ? inRow + 1 : 1;
    act = inRow === 3 ? KICK : PUNCH;
    if (act === KICK) inRow = 0;
    wanted = actMs = sinceBlow = 0;
    target = foe && foe.pose !== DOWN && Math.hypot(foe.x - kx, foe.y - ky) <= REACH ? foe : citizens.nearest(kx, ky, REACH);
    targetId = target ? target.id : -1;
    actDir = target ? dirIndex(target.x - kx, target.y - ky) : -1;
    emit("swing", kx, ky, 0, 0);
  }

  function land({ type, damage, push }) {
    const p = target, dx = p.x - kx, dy = p.y - ky, d = Math.hypot(dx, dy) || 1;
    target = null;
    if (p.id !== targetId || p.pose === DOWN || d > AWAY) return; // not there any more
    hold(p, HURT, HURT_MS);
    p.energy = Math.max(0, p.energy - damage);
    emit(type, p.x, p.y, dx / d, dy / d);
    citizens.move(p, dx / d * push, dy / d * push);
    if (!foe && !spent(p)) { foe = p; foeId = p.id; nextStrike = roll(); followMs = followed = 0; }
    if (p.energy === 0 && limitOf(p.id, seed) === 0) { hold(p, DOWN, DOWN_MS); emit("down", p.x, p.y, dx / d, dy / d); }
  }

  // The foe on guard or hitting; hurt or down, wait() has them.
  function fightBack(dt) {
    const dx = kx - foe.x, dy = ky - foe.y, d = Math.hypot(dx, dy) || 1;
    foe.dir = facing(foe);
    if (foe.pose === PUNCH) {
      strikeMs += dt;
      if (strikeMs >= STRIKE_MS) foe.pose = GUARD;
      if (!toLand || strikeMs < STRIKE_LANDS) return;
      toLand = false;
      if (d > REACH || !hitKino(STRIKE_DAMAGE)) return;
      emit("hurt", kx, ky, dx / d, dy / d);
      act = HURT; actMs = 0; actDir = dirIndex(-dx, -dy); target = null;
      return;
    }
    if (d <= STRIKE && nextStrike <= 0) { foe.pose = PUNCH; strikeMs = 0; toLand = true; nextStrike = roll(); return; }
    const step = Math.min(CHASE * dt / 1000, d - CLOSE), moved = step > 0 && citizens.move(foe, dx / d * step, dy / d * step);
    // Too far behind, or something in between: their patience is for the whole fight.
    if (d <= AWAY && (moved || d <= STRIKE)) return;
    followMs += dt;
    if (moved) followed += step;
    if (followMs >= FOLLOW_MS || followed >= FOLLOW) letGo(foe);
  }

  // Somebody ahead of him within BUMP, unless they have just been bumped.
  // shortcut: looks at the two nearest only; look at everybody if crowds ever get that tight.
  function bump(kino) {
    const ahead = (p) => p && (p.x - kx) * kino.vx + (p.y - ky) * kino.vy > 0 && stateOf(p).hold <= 0 && stateOf(p).calm <= 0;
    let p = citizens.nearest(kx, ky, BUMP);
    if (p && !ahead(p)) p = citizens.nearest(kx, ky, BUMP, p);
    if (!ahead(p)) return;
    hold(p, NONE, STARE_MS);
    const d = Math.hypot(kx - p.x, ky - p.y) || 1;
    emit("bump", p.x, p.y, (kx - p.x) / d, (ky - p.y) / d);
  }

  function reset() {
    if (foe && foe.pose !== DOWN) letGo(foe); // who is down stays down their time
    foe = target = null;
    act = pose = NONE; dir = -1;
    wanted = 0;
  }

  return {
    events, reset,
    get count() { return count; },
    get pose() { return pose; },
    get dir() { return dir; },
    get busy() { return act !== NONE; },
    get foe() { return foe; },
    get energy() { return foe ? foe.energy / 100 : 0; },
    punch() { wanted = REMEMBER_MS; },
    /** After citizens.update. kino: { x, y, vx, vy, running, alive }. */
    update(dt, kino) {
      count = 0;
      kx = kino.x; ky = kino.y;
      actMs += dt; sinceBlow += dt; nextStrike -= dt;
      if (foe && (foe.id !== foeId || !citizens.held(foe))) foe = null; // recycled
      if (!kino.alive) reset();
      for (let i = 0; i < citizens.count; i++) wait(citizens.at(i), dt);
      if (!kino.alive) return;
      if (target && actMs >= ACTS[act].lands) land(ACTS[act]);
      if (act !== NONE && actMs >= ACTS[act].ms) act = NONE;
      if (wanted > 0) { if (act === NONE) start(); else wanted -= dt; }
      if (foe && (foe.pose === GUARD || foe.pose === PUNCH)) fightBack(dt);
      const standing = kino.vx === 0 && kino.vy === 0;
      if (!standing && !kino.running && !foe && act === NONE) bump(kino);
      pose = act !== NONE ? act : foe && standing ? GUARD : NONE;
      dir = act !== NONE ? actDir : pose === GUARD ? dirIndex(foe.x - kx, foe.y - ky) : -1;
    },
  };
}
