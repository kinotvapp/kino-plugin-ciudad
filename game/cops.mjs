// The officers' side of a fight with Kino (no DOM, no GL): on guard about him, their blows, and what his do to them.
// police.mjs holds them and says who fights: here they are only posed and moved. Times in ms, distances in units.
import { POSE, hash, random, stand } from "./citizens.mjs";
import { RUN_SPEED } from "./police.mjs";
import { BODY, GAP, recoil, sideOf, spotBeside, thrust } from "./stance.mjs";
import { dirIndex } from "./walker.mjs";

const { NONE, GUARD, PUNCH, HURT } = POSE;
const SPEED = RUN_SPEED * 3 / 4; // u/s, to their place
const PUNCH_MS = 180, LANDS = 120, REACH = 34, STRIKE = 30, DAMAGE = 12, FIRST_MS = 500, GAP_MS = 2200, GAP_SPREAD = 501, APART_MS = 900;
const HURT_MS = 200, BLOCKS = [25, 60], BLOCKS_IN_ROW = 2, BLOCK_DAMAGE = 1;
const JAB = 2 * BODY, RECOIL = 3 * BODY; // as the foe's in fight.mjs

/** hitKino(damage, p): takes his health, false when he cannot be hurt now; flinch(dx, dy): he is thrown, the unit vector of the push. */
export function createCops({ citizens, hitKino, flinch, seed = 1 }) {
  // blow: ms into theirs, -1 when none; wait: until they may begin the next; posed: is their pose ours to take off?
  const events = [], mine = [], dice = { rng: hash(seed, 0, 21) || 1 }, spot = { x: 0, y: 0 };
  // When a blow of theirs last reached him, and whose.
  let count = 0, now = 0, hitAt = -Infinity, hitId = -1;

  function emit(x, y, dx, dy) {
    const e = events[count++] ??= { type: "hurt", x: 0, y: 0, dx: 0, dy: 0, who: null, says: "" };
    e.x = x; e.y = y; e.dx = dx; e.dy = dy;
  }

  const ours = (p) => citizens.held(p) && p.by === "police";
  const awake = (m) => m.p !== null && m.id === m.p.id && ours(m.p) && m.p.energy > 0;
  function find(p) {
    for (const m of mine) if (m.p === p && m.id === p.id) return m;
    return null;
  }

  function join(p) {
    let m = null;
    for (const free of mine) if (!free.p) { m = free; break; }
    if (!m) mine.push(m = {});
    m.p = p; m.id = p.id; m.seen = true; m.fights = m.posed = m.toLand = m.answers = false;
    m.blow = -1; m.wait = FIRST_MS; m.hurt = m.stopped = m.side = 0;
    p.energy = 100;
    return m;
  }

  function calm(m) {
    m.blow = -1; m.toLand = false;
    if (!m.posed) return;
    m.posed = false;
    const { p } = m;
    p.pose = NONE; p.jab = 0; p.blowMs = -1;
  }

  // Whoever somebody else has by now keeps the pose they were given.
  function forget(m) {
    if (ours(m.p)) calm(m);
    m.p = null;
  }

  // No two of them hit him within APART_MS: the later one waits to begin.
  function may(m) {
    if (m.id !== hitId && now + LANDS < hitAt + APART_MS) return false;
    for (const o of mine) if (o !== m && o.p && o.toLand) return false;
    return true;
  }

  function begin(m, answer) {
    m.blow = 0; m.toLand = true; m.answers = answer;
    m.wait = GAP_MS + random(dice) % GAP_SPREAD;
  }

  function show(m, kino) {
    const { p, blow } = m;
    m.posed = true;
    p.pose = m.hurt > 0 ? HURT : blow >= 0 ? PUNCH : GUARD;
    p.dir = dirIndex(kino.x - p.x, kino.y - p.y);
    p.blowMs = p.pose === PUNCH ? blow : -1;
    p.jab = p.pose === HURT ? 0 - RECOIL * recoil(HURT_MS - m.hurt, HURT_MS)
      : p.pose === PUNCH ? JAB * thrust(blow, LANDS, PUNCH_MS) - (m.answers ? RECOIL * recoil(blow, LANDS) : 0) : 0;
    stand(p);
  }

  // k: which of those fighting him; first: the side the first one took.
  function approach(m, k, first, kino, dt) {
    const { p } = m, street = citizens.inStreet(kino);
    if (k < 2) spotBeside(kino.x, kino.y, p.y - kino.y, k ? -first : first, spot);
    else { spot.x = kino.x; spot.y = kino.y + GAP; }
    if (!citizens.standable(spot.x, spot.y, street)) return;
    const dx = spot.x - p.x, dy = spot.y - p.y, d = Math.hypot(dx, dy);
    if (d === 0) return;
    // An axis at a time, as they slide along a kerb; whoever is in the street already may walk out of it.
    const go = Math.min(1, SPEED * dt / 1000 / d), road = street || citizens.inStreet(p);
    if (citizens.standable(p.x + dx * go, p.y, road)) citizens.move(p, dx * go, 0, true);
    if (citizens.standable(p.x, p.y + dy * go, road)) citizens.move(p, 0, dy * go, true);
  }

  function land(m, kino) {
    const dx = kino.x - m.p.x, dy = kino.y - m.p.y, d = Math.hypot(dx, dy);
    m.toLand = false;
    if (d > REACH) return;
    hitAt = now; hitId = m.id;
    if (!hitKino(DAMAGE, m.p)) return;
    emit(kino.x, kino.y, dx / (d || 1), dy / (d || 1));
    flinch(dx / (d || 1), dy / (d || 1));
  }

  function reset() {
    for (const m of mine) if (m.p) forget(m);
    count = 0; hitAt = -Infinity; hitId = -1;
  }

  return {
    events,
    get count() { return count; },
    /** Is p one of the crew given to the last update, awake? Then his blows hurt them. */
    takes(p) {
      const m = find(p);
      return m !== null && awake(m);
    },
    /** His blow has landed on p, whom takes() has; rush 0 to 1: how fast he strikes (fight.mjs). "block", "hurt" or "down". */
    blow(p, damage, rush) {
      const m = find(p), [easy, rushed] = BLOCKS;
      if (p.pose === GUARD && m.stopped < BLOCKS_IN_ROW && p.energy > damage && random(dice) % 100 < easy + rush * (rushed - easy)) {
        p.energy -= BLOCK_DAMAGE;
        m.stopped++;
        if (may(m)) { begin(m, true); p.pose = PUNCH; p.blowMs = 0; }
        return "block";
      }
      m.stopped = 0; m.blow = -1; m.toLand = false;
      p.jab = 0; p.blowMs = -1;
      if (p.energy <= damage) {
        p.energy = 0;
        citizens.knockOut(p);
        m.p = null;
        return "down";
      }
      p.energy -= damage;
      m.hurt = HURT_MS; m.posed = true; p.pose = HURT;
      return "hurt";
    },
    /** The nearest who is fighting him, for his guard, or null. */
    rival(x, y) {
      let best = null, bestD = Infinity;
      for (const m of mine) {
        if (!awake(m) || !m.fights) continue;
        const d = (m.p.x - x) ** 2 + (m.p.y - y) ** 2;
        if (d < bestD) { bestD = d; best = m.p; }
      }
      return best;
    },
    /** After police.update. kino: { x, y, vx, vy, alive }; crew: [{ id, p, fights }], fights: may this one hit him now. */
    update(dt, kino, crew) {
      count = 0;
      now += dt;
      if (!kino.alive) return reset();
      for (const m of mine) m.seen = false;
      let k = 0, first = 1;
      for (let i = 0; i < crew.length; i++) {
        const { id, p, fights } = crew[i];
        if (p.id !== id || !ours(p)) continue;
        const m = find(p) ?? join(p);
        m.seen = true; m.fights = fights;
        if (fights && k === 0) first = m.side = sideOf(p.x - kino.x, m.side);
        const place = fights ? k++ : -1;
        if (m.hurt > 0 && (m.hurt -= dt) > 0) { show(m, kino); continue; }
        if (!fights) { calm(m); continue; }
        m.wait -= dt;
        if (m.blow >= 0) {
          m.blow += dt;
          if (m.toLand && m.blow >= LANDS) land(m, kino);
          if (m.blow >= PUNCH_MS) m.blow = -1;
        } else {
          approach(m, place, first, kino, dt);
          if (m.wait <= 0 && (p.x - kino.x) ** 2 + (p.y - kino.y) ** 2 <= STRIKE * STRIKE && may(m)) begin(m, false);
        }
        show(m, kino);
      }
      for (const m of mine) if (m.p && !m.seen) forget(m);
    },
    /** Everybody out of their pose, now. */
    reset,
  };
}
