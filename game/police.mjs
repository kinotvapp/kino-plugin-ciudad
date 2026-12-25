// The police (no DOM, no GL): what is an offence, who calls them, the chase on foot, who of them fights him (cops.mjs does the
// fighting), the catch once he is on the ground, the bribe or the night at the station, being told to pull over and fined for what he does at the wheel, and the angry one they take away. Officers are citizens: taken only when there is work, held under a name, moved here
// and given back, as fight.mjs and brawls.mjs do. Times in ms of play, distances in units.
import { KIND, POSE, hash, walked } from "./citizens.mjs";
import { threat } from "./hit.mjs";
import { dirIndex } from "./walker.mjs";

export const RUN_SPEED = 96; // Kino's, main.js gives it to walker.mjs
export const POLICE_PACE = 0.92, TIRED_PACE = 0.86, TIRE_MS = 13000; // of it: fresh, and after so long chasing
// far, wait: who cannot be got at is had from there once he has not moved (more than `still`) for so long.
export const CATCH = { near: 26, ms: 400, far: 60, wait: 10000, still: 16 };
const SIGHT_CELLS = 9, CALL_CELLS = 7, LOST_CELLS = 22, LOST_MS = 10000, LOOK_MS = 4000, CHASE_MOST = 90000;
const CROOKED = 75; // in %
// A fight with fists: an officer steps in when he has seen it go on for `seen`; it is another one after `over` with no blow; called in `call` % of the times,
// and they take `come` plus up to `spread`. What is graver is called in more and answered sooner. An officer on his beat hears of a call HEARD_MS after it.
export const FIGHT = { seen: 3000, over: 10000, call: 25, come: 30000, spread: 30001 };
export const GRAVE = { call: 50, come: 25000, spread: 20001 };
export const HEARD_MS = 10000;
const HOUR_MS = 60000, MINUTE_MS = 60000, SHOUT_MS = 5000, SHARE = [0.2, 0.2, 0.35, 0.5, 0.65, 0.8], LEAST = 5000; // SHARE by heat
const OFFICERS = [0, 2, 2, 4, 4, 4]; // by heat
const EVERY = [3000, 3000, 3000, 2000, 2000, 2000]; // by heat: of those gone from a chase, one is made up for once in so long
export const MOST_WANTED = 5; // the heat goes up to here, and then nobody takes money
const WORSE_MS = 4000; // what he does while they are after him makes it worse by one, once in so long
const DAY = 1_440_000, DAWN = 7 * 60000; // of the game's clock
const SIDE = 9, APART = 14, BEYOND = 128; // a pair side by side; the streets go this far past the view (main.js)
const STOP_AT = 20, AWAY_PACE = 45, REACH_MS = 20000, AWAY_MOST = 30000, MARGIN = 16;
const WIDE = 49, HALF = 24, ROAD_COST = 3, FAR = 65535; // the way is looked for this many cells around
// Cutting him off: while he flees faster than this (his moves smoothed over so long), half of them make for this many cells ahead of him, until this near.
// Unseen, he is taken to go on as he was last seen, for GUESS_MS at most on foot and DRIVE_MS at the wheel; slower than STOOD he was standing.
const FLEES = 60, SMOOTH_MS = 300, GUESS_MS = 3000, DRIVE_MS = 5000, STOOD = 10, AHEAD = 7, SLACK = 2, CLOSE = 4, JUMP = 1000; // the point is left while the new one is within SLACK of it; a move faster than JUMP is no running (a film, the station)
// A cutter left behind and out of the picture for so long is let go of. A side street: not behind him by more than SIDEWAYS of the distance.
const BEHIND_MS = 3000, SIDEWAYS = 0.3, RETRY_MS = 1000; // nobody could be brought: tried again this much later, not at every frame
// Told to pull over: so long to stand, so far from where he stood before it is running, so long for one of them to get there.
export const PULL = { ms: 6000, far: 3, most: 30000 };
// Reached on foot he is fought, not caught: so many at once by heat. For LULL_MS after each is knocked out, one fewer than
// there were before the first of them, whatever the stars go up to.
// On the ground, an officer within FELL_CELLS who sees it has him.
// Meanwhile they all go at LULL_PACE of their step and nobody cuts him off: his chance to get away.
export const FIGHTERS = [0, 2, 2, 2, 3, 3], LULL_MS = 25000, LULL_PACE = 0.75, FELL_CELLS = 6;
// One with a place among the fighters is at it from SWING units until SWING_OUT; the others stop BACK from him.
const SWING = 30, SWING_OUT = 42, BACK = 44, DRAG_MS = 2000; // held in his standing car, so long after they got to him
export const FINE = 15000; // he sets out with 20.000
// A wanted man is recognised: with these stars and more, seen for so long; not for so long after they lost him, nor before he has been out of sight.
export const KNOWN = { heat: 2, ms: 600, truce: 8000 };
const ARRIVE_MS = 1500; // that long after he is recognised the chase waits for whoever saw him to be after him
const GRACE_MS = 2000, RAN_MS = 5000, ASK_MS = 1000; // more wrongs not counted at first; not had while he drives off; between two askings for officers
const PULL_OVER = Object.freeze({ es: "¡Oríllese!", en: "Pull over!" });
const STEPS = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];
const ALTO = Object.freeze({ es: "¡Alto!", en: "Stop!" }), OURS = "police", NO_CARS = [];

/** Does this officer take money? For good, by who they are. */
export const crookedOf = (id, seed) => hash(seed, id, 60) % 100 < CROOKED;

/** officers() -> [{ id, x, y, partner }] on duty; summon(id, x, y, by): presence.mjs's; see(a, b): nothing built between two points; station: { x, y },
 *  the free cell before its door; money: people.money; stop(p): let go of somebody (fight.reset, brawls.stop) so that they can be taken;
 *  tell(what, person, by) as in fight.mjs. */
export function createPolice({ officers, citizens, see, seed = 1, tell = () => {}, money, station, stop = () => {}, tile = 32,
  summon = null, patrolSees = () => false }) {
  let state = "calm", heat = 0, heatMs = 0, now = 0, clockMs = 0, offer = null, say = null, calls = 0;
  let area = null, comeMs = 0, unseen = 0, lookMs = 0, chaseMs = 0, shoutMs = 0, sent = 0, scene = { x: 0, y: 0 };
  let job = null; // the angry one being taken away
  let pullMs = 0, askMs = 0, graceMs = 0, owedMs = 0, wrong = "", stood = null; // told to pull over: for so long, for what, and where he stood
  let seenMs = 0, truceMs = 0, unmet = false, knownAt = -Infinity; // being recognised: seen for so long; unmet: not out of sight yet since they lost him
  const trail = { x: 0, y: 0 }; // where one of them last saw him: they do not know more than that
  const was = { x: NaN, y: NaN }, vel = { x: 0, y: 0 }, spot = { x: 0, y: 0 }; // how he moves, and where he is running to
  // What they tell each other by radio: him as he is while seen; unseen, where he would be had he gone on as they last saw him.
  const radio = { x: 0, y: 0, vx: 0, vy: 0, car: false };
  let gone = 0; // since he was last seen
  let called = false; // the chase began because somebody called them: until one of them sees him they have the scene, not him
  const crew = []; // those after Kino: { id, p, near, fights }
  const felled = []; // when each knocked out stops counting
  let cap = 0; // how many could be at him before the first of those
  let dragMs = -1, drags = false; // since they got to him in his standing car (-1: they have not); only in that update
  const met = new Map(); // id -> { first: "kino" | "them", until }: who started it, for a minute after the last of it
  const victims = new Map(); // id -> where, since he was last at the station
  const kept = new Map(); // id -> the clock at which the detained is home again. shortcut: not saved.
  const struck = new Map(); // id -> { at, counts }: who is no officer and when he last hit them; counts no more once paid for
  let worseAt = -Infinity; // when it last got worse
  let graveAt = -Infinity, graveLevel = 0, graveSeen = false; // the update in which something grave was last told, of how much, and whether an officer or a patrol saw it
  let fight = null, calledAt = -Infinity; // { last, seenFrom, asked }: the blows with no long break between them; when they were last called

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const inCells = (a, b, n) => dist(a, b) <= n * tile;
  const ours = (m) => m.p.id === m.id && m.p.by === OURS && citizens.held(m.p);
  const awake = (p) => !(p.out > 0) && p.pose !== POSE.DOWN && !(p.sink > 0);
  const morning = () => Math.floor((clockMs - DAWN) / DAY + 1) * DAY + DAWN; // the next 7:00
  const find = (id) => {
    for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) return citizens.at(i);
    return null;
  };
  summon ??= (id, x, y, by) => { const p = find(id) ?? citizens.arrive(id, x, y); if (p) citizens.hold(p, by); return !!p; }; // presence.mjs's in the game
  const isOfficer = (id) => crew.some((m) => m.id === id) || job?.cop?.id === id || officers().some((o) => o.id === id);

  const kindOf = (c, r) => citizens.kindAt((c + 0.5) * tile, (r + 0.5) * tile);
  const passable = (k) => k === KIND.WALK || k === KIND.CROSS || k === KIND.ROAD;
  // The way to a point: the cost of every cell around it, sidewalk and crosswalk 1, road 3 (they cross when it pays).
  function wayMap() {
    const cost = new Uint16Array(WIDE * WIDE), reached = [], buckets = [[], [], [], []];
    let c0 = 0, r0 = 0, mc = NaN, mr = NaN;
    return {
      reached, get c0() { return c0; }, get r0() { return r0; },
      to(x, y) {
        const tc = Math.floor(x / tile), tr = Math.floor(y / tile);
        if (tc === mc && tr === mr) return;
        mc = tc; mr = tr; c0 = tc - HALF; r0 = tr - HALF;
        cost.fill(FAR); reached.length = 0;
        for (const b of buckets) b.length = 0;
        let waiting = 0;
        // From the target; if nobody can stand there, from the nearest cells where somebody can.
        for (let ring = 0; ring < 4 && !waiting; ring++) for (let r = HALF - ring; r <= HALF + ring; r++) for (let c = HALF - ring; c <= HALF + ring; c++) {
          if (Math.max(Math.abs(r - HALF), Math.abs(c - HALF)) !== ring || !passable(kindOf(c0 + c, r0 + r))) continue;
          cost[r * WIDE + c] = 0; buckets[0].push(r * WIDE + c); waiting++;
        }
        for (let d = 0; waiting > 0; d++) {
          const bucket = buckets[d % 4];
          for (let k = 0; k < bucket.length; k++) {
            const i = bucket[k];
            waiting--;
            if (cost[i] !== d) continue;
            reached.push(i);
            const c = i % WIDE, r = (i - c) / WIDE;
            for (let n = 0; n < 8; n += 2) {
              const c2 = c + STEPS[n][0], r2 = r + STEPS[n][1], j = r2 * WIDE + c2;
              if (c2 < 0 || r2 < 0 || c2 >= WIDE || r2 >= WIDE || cost[j] <= d + 1) continue; // nothing to gain: not looked at
              const kind = kindOf(c0 + c2, r0 + r2), next = d + (kind === KIND.ROAD ? ROAD_COST : 1);
              if (!passable(kind) || next >= cost[j]) continue;
              cost[j] = next; buckets[next % 4].push(j); waiting++;
            }
          }
          bucket.length = 0;
        }
      },
      at: (c, r) => c >= c0 && r >= r0 && c < c0 + WIDE && r < r0 + WIDE ? cost[(r - r0) * WIDE + c - c0] : FAR,
    };
  }
  const toHim = wayMap(), toSpot = wayMap(); // to him (or the point asked for), and to where he is running

  // Moves them up to `len` towards (x, y); how far they came.
  function step(p, x, y, len) {
    const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy), by = Math.min(len, d), from = { x: p.x, y: p.y };
    if (by <= 0) return 0;
    citizens.move(p, dx / d * by, dy / d * by, true);
    p.dir = dirIndex(dx, dy);
    const came = dist(p, from);
    return came;
  }

  // A stretch of up to `budget` units towards the target, cell by cell, `side` units off the middle of the way, in dt ms.
  function walk(p, target, budget, cars, dt, side = 0, way = toHim) {
    let came = 0;
    way.to(target.x, target.y);
    for (let turn = 0; turn < 3 && budget > 0.01; turn++) {
      const c = Math.floor(p.x / tile), r = Math.floor(p.y / tile);
      let best = way.at(c, r), to = -1;
      for (let n = 0; n < 8 && best > 0 && best < FAR; n++) {
        const [dc, dr] = STEPS[n], v = way.at(c + dc, r + dr);
        if (v < best && (!(n & 1) || (kindOf(c + dc, r) === KIND.WALK && kindOf(c, r + dr) === KIND.WALK))) { best = v; to = n; } // no corner of the street cut
      }
      const c2 = to < 0 ? c : c + STEPS[to][0], r2 = to < 0 ? r : r + STEPS[to][1];
      if (to >= 0 && kindOf(c2, r2) !== KIND.WALK && threat(cars, (c2 + 0.5) * tile, (r2 + 0.5) * tile, null, tile)) break;
      let x = to < 0 ? target.x : (c2 + 0.5) * tile, y = to < 0 ? target.y : (r2 + 0.5) * tile;
      const hx = to < 0 ? x - p.x : STEPS[to][0], hy = to < 0 ? y - p.y : STEPS[to][1], h = Math.hypot(hx, hy) || 1;
      x -= hy / h * side; y += hx / h * side;
      const d = Math.hypot(x - p.x, y - p.y), len = Math.min(budget, to < 0 ? d - STOP_AT : d);
      budget -= len;
      const went = len > 0 ? step(p, x, y, len) : 0;
      came += went;
      if (went === 0 || to < 0) break;
    }
    walked(p, came, dt);
  }

  const inView = (p, view, more = MARGIN) => p.x >= view.x - more && p.x <= view.x + view.w + more && p.y >= view.y - more && p.y <= view.y + view.h + more;

  // The nearest cell of sidewalk, by walking from `from`, that the camera does not see (nor `more` beyond it) and where the
  // streets still are (`area`: whoever is out of it is dropped by citizens.mjs); null if there is none.
  function outOfView(from, view, more = 0, way = toHim, fits = null) {
    way.to(from.x, from.y);
    const { reached, c0, r0 } = way;
    for (let k = 0; k < reached.length; k++) {
      const c = c0 + reached[k] % WIDE, r = r0 + Math.floor(reached[k] / WIDE), spot = { x: (c + 0.5) * tile, y: (r + 0.5) * tile };
      if (kindOf(c, r) === KIND.WALK && !inView(spot, view, MARGIN + more) && inView(spot, view, BEYOND + more) && (!area || inView(spot, area, -MARGIN)) && (!fits || fits(spot))) return spot;
    }
    return null;
  }

  // Of `k`: what they know of him, { x, y, vx, vy, car }.
  const onward = (p, k) => (p.x - k.x) * k.vx + (p.y - k.y) * k.vy; // over 0: on the side he is heading for
  const running = (k) => !k.car && Math.hypot(k.vx, k.vy) > FLEES;
  const ahead = { x: 0, y: 0 };
  const pointAhead = (k) => {
    const far = AHEAD * tile / Math.hypot(k.vx, k.vy);
    ahead.x = k.x + k.vx * far; ahead.y = k.y + k.vy * far;
    return ahead;
  };
  // Not behind him by more than `least` of the distance.
  const aside = (p, k, least) => onward(p, k) > least * Math.hypot(k.vx, k.vy) * dist(p, k);
  // Where one comes in ahead of him while he runs: out of view, the nearest by walking to the point ahead, on the side he is heading for; else in a side street.
  const cutIn = (k, view) => {
    const point = pointAhead(k);
    const over = (least) => (p) => aside(p, k, least);
    return outOfView(point, view, 0, toSpot, over(0)) ?? outOfView(point, view, 0, toSpot, over(-SIDEWAYS));
  };
  // As many follow him as cut him off, one more follower if odd: the part of the next one.
  const nextCuts = () => crew.filter((m) => m.cuts).length < Math.floor((crew.length + 1) / 2);

  // An officer for work near `at`: one in the streets if nobody has them, else one brought in out of view (at `from`, if given).
  function take(o, at, view, from = null) {
    const seen = find(o.id);
    if (seen && (citizens.held(seen) || !awake(seen))) return null;
    const spot = seen ?? from ?? outOfView(at, view);
    if (!spot || !summon(o.id, spot.x, spot.y, OURS)) return null;
    const p = find(o.id);
    p.pose = POSE.NONE;
    return { id: o.id, p, near: 0, wait: 0, x: 0, y: 0, behind: 0, cuts: false, fights: false, place: false, rank: 0 };
  }

  // The nearest first, each with their partner behind.
  function onDuty(at) {
    const list = officers().slice().sort((a, b) => dist(find(a.id) ?? a, at) - dist(find(b.id) ?? b, at)), out = []; // in the streets, where they are
    for (const o of list) for (const q of [o, list.find((other) => other.id === o.partner)]) if (q && !out.includes(q)) out.push(q);
    return out;
  }

  // `at`: Kino, or where he was last seen. `lead`: what they know of how he runs; without it nobody comes in ahead of him.
  function send(want, kino, view, at = kino, lead = null) {
    const cutting = !!lead && running(lead);
    for (const o of onDuty(at)) {
      if (crew.length >= want) break;
      if (crew.some((m) => m.id === o.id)) continue;
      const cuts = nextCuts(), from = cuts && cutting ? cutIn(lead, view) : null;
      const m = take(o, at === kino ? crew[0]?.p ?? kino : at, view, from); // a partner comes up from behind the first
      if (m) { m.cuts = cuts; crew.push(m); }
    }
    sent = want;
  }

  function release(m) { if (m && ours(m)) citizens.release(m.p); }

  function dropJob() {
    if (!job) return;
    release(job.cop); release(job);
    job = null;
  }

  function end() {
    for (const m of crew) release(m);
    crew.length = 0; felled.length = 0;
    state = "calm"; offer = null; say = null; sent = 0; stood = null;
  }

  // They have lost him: the chase is over, and nobody knows him again on the spot.
  function lose() { end(); truceMs = KNOWN.truce; unmet = true; seenMs = 0; }

  // Calm, but wanted: an officer or a police car that sees him for a moment comes after him.
  function recognise(dt, kino) {
    if (truceMs > 0) truceMs -= dt;
    if (heat < KNOWN.heat) { seenMs = 0; return; }
    let seen = false;
    if (!kino.hidden) {
      const list = officers();
      for (let i = 0; i < list.length && !seen; i++) seen = watches(list[i], kino);
      seen ||= patrolSees(kino);
    }
    if (!seen) unmet = false;
    if (!seen || unmet || truceMs > 0) { seenMs = 0; return; }
    if ((seenMs += dt) >= KNOWN.ms) { seenMs = 0; knownAt = now; chase(); }
  }

  function chase() {
    state = "chase"; unseen = lookMs = chaseMs = shoutMs = graceMs = owedMs = 0; called = false; dragMs = -1;
  }

  const seesIt = (o, at) => !at.hidden && inCells(o, at, SIGHT_CELLS) && see(o, at);
  // An officer in the streets, awake and in nobody else's hands, who sees it.
  function watches(o, at) {
    const p = find(o.id);
    return !!p && awake(p) && (p.by === OURS || !citizens.held(p)) && seesIt(p, at);
  }

  // Is anybody there to call them: awake, near, seeing it, and no officer.
  function witnessed(at) {
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i);
      if (awake(p) && inCells(p, at, CALL_CELLS) && see(p, at) && !isOfficer(p.id)) return true;
    }
    return false;
  }
  const luck = (salt) => hash(seed ^ Math.floor(clockMs), ++calls, salt); // a new draw each time, and not the same after a reload

  const hitLately = (id) => now - (struck.get(id)?.at ?? -Infinity) < MINUTE_MS;
  // Paid for (a bribe, the station, a film): not forgotten, for their money is still part of that fight, which counts for nothing now.
  const forgive = () => { for (const hit of struck.values()) hit.counts = false; fight = null; };

  // brawl: a blow to somebody who is no officer. spoils: the money of one of those, part of that fight. Otherwise it is grave.
  function offence(level, p, brawl, spoils) {
    const at = { x: p.x, y: p.y }, sighted = officers().some((o) => watches(o, at)) || patrolSees(at), odds = brawl ? FIGHT : GRAVE;
    if (brawl) {
      if (!fight || now - fight.last > FIGHT.over) fight = { last: now, seenFrom: null, asked: false };
      fight.last = now;
      if (sighted) fight.seenFrom ??= now;
    }
    const after = state === "chase" || state === "coming" || state === "caught"; // already on him: whatever is seen counts
    const steps = !spoils && sighted && (!brawl || state === "chase" || state === "caught" || now - fight.seenFrom >= FIGHT.seen); // called or not, he waits
    const grave = !brawl && !spoils; // one crash is told twice: one draw for what is grave in one update (one they see still counts after one only witnessed)
    if (grave && graveAt === now && !(steps && (!graveSeen || level > graveLevel))) return;
    if (spoils) { // no draw of its own and no officer for it: it counts only if they are on him already
      if (state === "calm" || !(sighted || witnessed(at))) return;
    } else {
      if (!steps && !(after && sighted) && !witnessed(at)) return; // nobody saw it: nothing happens
      if (grave) { graveAt = now; graveLevel = level; graveSeen = sighted; }
      if (!steps && !after) { // one draw for the whole fight, however many see it
        if (brawl && fight.asked) return;
        if (brawl) fight.asked = true;
        if (luck(61) % 100 >= odds.call) return;
      }
    }
    const worse = !brawl && !spoils && level >= 2 && (state === "chase" || state === "coming") && now - worseAt >= WORSE_MS; // he goes on with it as he runs
    if (level > heat || worse) worseAt = now;
    heat = Math.min(MOST_WANTED, Math.max(level, worse && level <= heat ? heat + 1 : heat)); heatMs = 0;
    if (state === "caught" || state === "chase") { unseen = 0; return; }
    if (steps) { if (state === "pull") heat = Math.max(2, heat); return chase(); }
    if (state === "calm") {
      state = "coming"; scene = at; calledAt = now;
      comeMs = odds.come + luck(62) % odds.spread;
    }
  }

  // Those within earshot of the call: told once each.
  function witnesses(what, at, sight, taker = -1) {
    const told = new Set();
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i);
      if (!awake(p) || !inCells(p, at, CALL_CELLS) || (sight && p.by !== OURS && !see(p, at))) continue;
      tell(p.id === taker ? "took_bribe" : what, p, "kino");
      told.add(p.id);
    }
    return told;
  }

  // He did not stop.
  function ran() { heat = Math.max(2, heat); heatMs = 0; worseAt = now; chase(); }

  const stand = () => { for (const m of crew) m.fights = false; };

  // Who has a place among those who fight him: those already at it first, then the nearest.
  function places(kino, open) {
    const most = !open ? 0 : felled.length ? cap - felled.length : FIGHTERS[heat];
    for (const m of crew) m.rank = dist(m.p, kino) - (m.fights ? 1e9 : 0);
    for (let i = 0; i < crew.length; i++) {
      const m = crew[i];
      let before = 0;
      for (let j = 0; j < crew.length; j++) if (awake(crew[j].p) && (crew[j].rank < m.rank || (crew[j].rank === m.rank && j < i))) before++;
      m.place = awake(m.p) && before < most;
    }
    for (const m of crew) m.fights = m.place && dist(m.p, kino) <= (m.fights ? SWING_OUT : SWING);
  }

  function caught(m, fine = false) {
    stand();
    if (fine) {
      state = "caught"; say = null;
      offer = { officer: m.id, fine: true, kind: wrong, crooked: false, price: FINE, canPay: money.wallet.has(FINE) };
      return;
    }
    const share = SHARE[heat], price = Math.max(LEAST, Math.round(money.wallet.balance * share / 1000) * 1000);
    state = "caught"; say = null;
    offer = { officer: m.id, crooked: heat < MOST_WANTED && crookedOf(m.id, seed), price, canPay: money.wallet.has(price) };
  }

  function answer(choice) {
    if (state !== "caught") return null;
    const { officer, crooked, price, canPay, fine } = offer, at = crew.find((m) => m.id === officer).p;
    if (fine) { // a red light and the like: paid, let off with a warning if he has not got it, or he runs
      if (choice === "run") { offer = null; ran(); graceMs = RAN_MS; return { free: true, officer, paid: 0, ran: true }; }
      const paid = canPay && money.give(officer, price) ? price : 0;
      heat = 0; end();
      return { free: true, officer, paid };
    }
    if (crooked && choice !== "go" && canPay && money.give(officer, price)) {
      witnesses("bribed", at, false, officer);
      heat = 0; forgive(); end();
      return { free: true, officer, paid: price };
    }
    const returned = money.giveBack();
    const told = witnesses("arrested", at, true);
    for (const [id, where] of victims) if (!told.has(id)) tell("arrested", { id, x: where.x, y: where.y }, "kino");
    victims.clear(); met.clear(); forgive();
    heat = 0; end(); dropJob();
    const out = { station: { until: morning(), x: station.x, y: station.y, returned } };
    if (!crooked && choice === "offer") out.offended = true;
    return out;
  }

  function coming(dt, kino, view) {
    comeMs -= dt;
    if (now - calledAt >= HEARD_MS && officers().some((o) => watches(o, kino))) return chase(); // one on his beat has not heard of it at once
    if (comeMs > 0) return;
    if (!inCells(kino, scene, LOST_CELLS)) { state = "calm"; return; }
    send(OFFICERS[heat], kino, view, scene); // to where it happened, not to where he has got to
    if (crew.length || (kino.car && heat >= 2)) { chase(); called = true; } // in a car, a patrol is called for him
    else state = "calm";
  }

  function follow(kino, dt) {
    const x = (kino.x - was.x) * 1000 / dt, y = (kino.y - was.y) * 1000 / dt, part = 1 - Math.exp(-dt / SMOOTH_MS);
    if (Math.hypot(x, y) < JUMP) { vel.x += (x - vel.x) * part; vel.y += (y - vel.y) * part; } else vel.x = vel.y = 0;
    was.x = kino.x; was.y = kino.y;
  }

  // A cutter left behind, out of the picture, is let go of there.
  function letGo(dt, kino, view, seen) { // unseen, nobody can say who is behind him
    for (let i = crew.length - 1; i >= 0; i--) {
      const m = crew[i];
      m.behind = seen && m.cuts && !felled.length && running(radio) && !aside(m.p, radio, -SIDEWAYS) && !inView(m.p, view) ? m.behind + dt : 0;
      if (m.behind < BEHIND_MS) continue;
      release(m);
      citizens.dismiss(m.p, 0);
      crew.splice(i, 1);
    }
  }

  // Those gone from the chase (dropped by the streets, let go, taken by others) are made up for, one at a time, while he has not been lost from
  // sight: from ahead of him while he runs, else as ever.
  function makeUp(dt, kino, view, seen) {
    if (crew.length >= OFFICERS[heat] || unseen >= LOST_MS || felled.length) { owedMs = 0; return; }
    if ((owedMs += dt) < EVERY[heat]) return;
    const cuts = nextCuts(), from = running(radio) ? cutIn(radio, view) : null;
    for (const o of onDuty(from ?? (seen ? kino : trail))) {
      if (crew.some((m) => m.id === o.id)) continue;
      const m = take(o, seen ? crew[0]?.p ?? kino : trail, view, from);
      if (!m) continue;
      m.cuts = cuts; crew.push(m); owedMs = 0;
      return;
    }
    owedMs -= RETRY_MS;
  }

  function chasing(dt, kino, view, cars) {
    for (let i = crew.length - 1; i >= 0; i--) if (!ours(crew[i])) crew.splice(i, 1);
    // driven out of their streets, with a patrol car about, or gone into a building, he is still looked for
    const after = kino.car || kino.patrolled || kino.indoors || kino.spotted || now - knownAt < ARRIVE_MS;
    if (!crew.length && kino.car && unseen >= LOST_MS) return lose(); // at the wheel and nobody on foot: no looking round
    let inSight = !!kino.spotted, near = inSight || !crew.length; // none left: the last saw him run off, and the next is on his way
    for (const m of crew) {
      if (inCells(m.p, kino, LOST_CELLS)) near = true;
      if (!inSight && seesIt(m.p, kino)) inSight = true;
    }
    chaseMs += dt;
    unseen = inSight || kino.expected ? 0 : unseen + dt;
    const seen = inSight && !kino.hidden;
    const first = chaseMs <= dt, his = seen || (first && !called); // do they have him, or only where it was called in from
    if (seen || first) {
      const from = his ? kino : scene;
      trail.x = from.x; trail.y = from.y; radio.vx = his ? vel.x : 0; radio.vy = his ? vel.y : 0; radio.car = !!kino.car; gone = 0;
      if (Math.hypot(radio.vx, radio.vy) < STOOD) radio.vx = radio.vy = 0;
    } else gone += dt;
    const on = Math.min(gone, radio.car ? DRIVE_MS : GUESS_MS) / 1000;
    radio.x = trail.x + radio.vx * on; radio.y = trail.y + radio.vy * on;
    if (!kino.car || kino.rolling) dragMs = -1; else if (dragMs >= 0) dragMs += dt;
    if (OFFICERS[heat] > sent && !felled.length) send(OFFICERS[heat], kino, view, his ? kino : trail, unseen < LOST_MS ? radio : null);
    const over = (!near && !after) || (chaseMs >= CHASE_MOST && !crew.some((m) => m.fights)); // nobody gives up in the middle of it
    if (lookMs > 0) {
      if (inSight && !over) lookMs = 0;
      else if ((lookMs -= dt) <= 0) return lose();
    } else if (over || unseen >= LOST_MS) lookMs = LOOK_MS;
    if (lookMs > 0) return stand();
    if ((shoutMs -= dt) <= 0) { shoutMs = SHOUT_MS; say = ALTO; }
    const pace = Math.max(TIRED_PACE, POLICE_PACE - (POLICE_PACE - TIRED_PACE) * chaseMs / TIRE_MS) * (felled.length ? LULL_PACE : 1);
    letGo(dt, kino, view, seen);
    makeUp(dt, kino, view, seen);
    const fleeing = running(radio);
    if (fleeing) {
      const { x, y } = seen ? pointAhead(radio) : radio;
      if (Math.hypot(x - spot.x, y - spot.y) > SLACK * tile) { spot.x = x; spot.y = y; } // its way is not worked out at every turn of his
    }
    const onFoot = !kino.car && !kino.wet && seen;
    places(kino, onFoot);
    let busy = false;
    for (const m of crew) busy ||= m.fights;
    for (let i = 0; i < crew.length; i++) {
      const m = crew[i];
      // Too close behind a colleague he lets them go first, on the sidewalk only: never standing in the street.
      let wait = false;
      for (let j = 0; j < i && !wait; j++) wait = dist(crew[j].p, m.p) < APART && kindOf(Math.floor(m.p.x / tile), Math.floor(m.p.y / tile)) === KIND.WALK;
      if (!wait && !m.fights && m.p.pose === POSE.NONE) { // the rest are cops.mjs's to move
        let target = inSight ? kino : trail, way = toHim;
        // Every other one cuts him off, while there is a way there from where he is.
        // Seen and close, he goes for Kino himself; unseen, he goes where he was taken to be and stands there: not back.
        if (fleeing && m.cuts && !felled.length && !(seen && inCells(m.p, radio, CLOSE))) {
          toSpot.to(spot.x, spot.y);
          if (toSpot.at(Math.floor(m.p.x / tile), Math.floor(m.p.y / tile)) < FAR) { target = spot; way = toSpot; }
        }
        let len = pace * RUN_SPEED * dt / 1000;
        // who waits for a place stops short of him on the pavement only: in the street he goes on until he is off it
        if (onFoot && !m.place && kindOf(Math.floor(m.p.x / tile), Math.floor(m.p.y / tile)) === KIND.WALK) len = Math.min(len, Math.max(0, dist(m.p, kino) - BACK));
        walk(m.p, target, len, cars, dt, i % 2 ? SIDE : -SIDE, way);
      }
      const spared = chaseMs < graceMs;
      if (kino.car) { // he is got out of it first: there may be no room to
        if (dragMs >= DRAG_MS) {
          if (!kino.hurt && !kino.hidden && dist(m.p, kino) <= CATCH.far && state === "chase") caught(m);
        } else if (had(m, dt, kino, spared) && dragMs < 0 && state === "chase") {
          dragMs = 0; drags = true;
          for (const o of crew) o.near = o.wait = 0; // what they had waited for him in it counts no more
        }
      } else if (had(m, dt, kino, spared || busy || !m.place || dist(m.p, kino) <= SWING) && state === "chase") caught(m); // none can get to him
    }
  }

  // Has this one got him? At the wheel he is had only when he stands. On foot, `spared` also while anybody can get at him,
  // which leaves only the wait.
  function had(m, dt, kino, spared = false) {
    const d = dist(m.p, kino), free = spared || kino.hurt || kino.rolling || kino.hidden;
    m.near = !free && d <= CATCH.near ? m.near + dt : 0;
    if (free || d > CATCH.far || Math.hypot(kino.x - m.x, kino.y - m.y) > CATCH.still) { m.x = kino.x; m.y = kino.y; m.wait = 0; }
    else m.wait += dt;
    return m.near >= CATCH.ms || m.wait >= CATCH.wait;
  }

  // Told to pull over: they walk up to him once he stands. If he does not, or goes off, it is a chase.
  function pulling(dt, kino, view, cars) {
    for (let i = crew.length - 1; i >= 0; i--) if (!ours(crew[i])) crew.splice(i, 1);
    pullMs += dt;
    if (kino.hidden) return ran();
    if (!stood) {
      if (!kino.rolling) stood = { x: kino.x, y: kino.y };
      else if (pullMs >= PULL.ms) return ran();
    } else if (!inCells(kino, stood, PULL.far)) return ran();
    if (pullMs >= PULL.most) return end(); // nobody could get to him: forgotten, but for the star
    if (crew.length < 2 && (askMs -= dt) <= 0) { askMs = ASK_MS; send(2, kino, view); }
    if ((shoutMs -= dt) <= 0) { shoutMs = SHOUT_MS; say = PULL_OVER; }
    for (let i = 0; i < crew.length; i++) {
      const m = crew[i];
      walk(m.p, kino, POLICE_PACE * RUN_SPEED * dt / 1000, cars, dt, i % 2 ? SIDE : -SIDE);
      if (had(m, dt, kino) && state === "pull") caught(m, true);
    }
  }

  function holding() {
    for (let i = crew.length - 1; i >= 0; i--) {
      if (ours(crew[i])) continue;
      if (crew[i].id === offer?.officer) { offer = null; state = "chase"; }
      crew.splice(i, 1);
    }
    if (!crew.length) end();
  }

  // One officer walks up to the one who started it and both walk off.
  function taking(dt, view, cars) {
    const j = job;
    j.ms += dt;
    if (j.p.id !== j.id || j.ms > (j.away ? AWAY_MOST : REACH_MS) || (j.cop && !ours(j.cop)) || (j.away && !ours(j))) return dropJob();
    if (!j.cop) {
      for (const o of onDuty(j.p)) if ((j.cop = take(o, j.p, view))) break;
      return;
    }
    const cop = j.cop.p;
    if (!j.away) {
      walk(cop, j.p, POLICE_PACE * RUN_SPEED * dt / 1000, cars, dt);
      if (dist(cop, j.p) > CATCH.near) return;
      stop(j.p);
      if (citizens.held(j.p)) return; // on the floor, or still somebody else's
      citizens.hold(j.p, OURS);
      j.away = outOfView(cop, view, 64); // well past the edge: they stop a little short
      j.ms = 0;
      return;
    }
    walk(cop, j.away, AWAY_PACE * dt / 1000, cars, dt);
    // Beside the officer; around whatever is between them if he has fallen behind.
    const [dx, dy] = STEPS[cop.dir];
    if (dist(j.p, cop) < 48) walked(j.p, step(j.p, cop.x - dy * APART, cop.y + dx * APART, AWAY_PACE * 1.5 * dt / 1000), dt);
    else walk(j.p, cop, AWAY_PACE * dt / 1000, cars, dt);
    if (inView(cop, view) || inView(j.p, view)) return;
    kept.set(j.id, morning());
    citizens.dismiss(j.p, Infinity);
    release(j.cop);
    job = null;
  }

  // The one who takes him off the ground: the nearest of them near enough who sees him there.
  function taker(kino) {
    let best = null;
    for (const m of crew) if (ours(m) && awake(m.p) && inCells(m.p, kino, FELL_CELLS) && seesIt(m.p, kino) && !(best && dist(best.p, kino) <= dist(m.p, kino))) best = m;
    return best;
  }

  // Told to pull over for `kind`: one star, and officers walk up to him.
  function pullOver(kind) {
    heat = Math.max(1, heat); heatMs = 0; worseAt = now; wrong = kind;
    state = "pull"; pullMs = askMs = shoutMs = 0; stood = null;
  }

  return {
    pullOver,
    /** Is an officer on foot, awake, within `cells` of that point? */
    officerNear: (at, cells) => crew.some((m) => inCells(m.p, at, cells)) || officers().some((o) => { const p = find(o.id); return !!p && awake(p) && inCells(p, at, cells); }),
    /** He has been out of everybody's sight while the clock jumped by `ms` (a film; Infinity, out cold): nobody is after him any more, and the
     *  stars are those that so long leaves. */
    slip(ms) {
      lose(); dropJob(); forgive();
      for (heatMs += ms; heat > 0 && heatMs >= HOUR_MS; heatMs -= HOUR_MS) heat--;
    },
    /** "calm", "coming", "pull" (told to pull over), "chase" or "caught"; while caught the caller keeps Kino still. */
    get state() { return state; },
    /** 0 to MOST_WANTED: the stars. */
    get heat() { return heat; },
    /** { officer, crooked, price, canPay } while caught, else null; { fine, kind } too when it is for what he did at the wheel. */
    get offer() { return offer; },
    /** What is shouted this update, { es, en }, or null. */
    get say() { return say; },
    /** Those after him: [{ id, p, fights }]; whoever `fights` is not walked here. */
    get crew() { return crew; },
    /** True only in the update in which they get to him in his standing car: the caller puts him out of it. */
    get drags() { return drags; },
    /** How many were knocked out in the last LULL_MS. */
    get lull() { return felled.length; },
    /** Where one who chases him last saw him. */
    get trail() { return trail; },
    /** Where they take him to be, { x, y, vx, vy }, one object kept: him while he is seen, else on from there as he was going, for a while. Kept up only during a chase. */
    get guess() { return radio; },
    /** He did `kind` (offences.mjs) at `at` while driving: false if neither an officer nor a police car saw it, and nothing comes of it. */
    traffic(at, kind) {
      if (state === "caught" || !(officers().some((o) => watches(o, at)) || patrolSees(at))) return false;
      if (state === "pull") {
        if (pullMs < GRACE_MS) return false;
        ran();
      } else if (state === "calm" && heat < 2) pullOver(kind); // the first small one: pull over and be fined
      else {
        if (state === "calm") chase();
        else if (now - worseAt >= WORSE_MS) { worseAt = now; heat = Math.min(MOST_WANTED, Math.max(2, heat + 1)); heatMs = 0; }
        if (state === "coming") chase();
        unseen = 0;
      }
      return true;
    },
    /** Officers get out of a car at those doors, two at most; how many did. Only those who are not in the streets already. Only while they are
     *  after him, or `inIt`: he is at the door of one they sit in. */
    dismount(doors, inIt = false) {
      if (!inIt && state !== "chase" && state !== "pull") return 0;
      let n = 0;
      for (const door of doors) for (const o of onDuty(door)) {
        if (crew.some((m) => m.id === o.id) || find(o.id)) continue;
        const p = citizens.arrive(o.id, door.x, door.y); // presence.summon puts nobody on the street
        if (!p) continue;
        citizens.hold(p, OURS);
        p.pose = POSE.NONE;
        crew.push({ id: o.id, p, near: 0, wait: 0, x: 0, y: 0, behind: 0, cuts: nextCuts(), fights: false, place: false, rank: 0 });
        n++;
        break;
      }
      return n;
    },
    answer,
    /** How many draws there have been: for the tests. */
    get draws() { return calls; },
    /** An officer: a blow to them takes no energy in fight.mjs. */
    untouchable: (id) => isOfficer(id),
    /** Kept at the station until the next morning: not in the streets. */
    detained: (id) => (kept.get(id) ?? 0) > clockMs,
    /** The heat he left with when the page was closed: a catch costs the same. Anything but 1 to MOST_WANTED is nothing. */
    restore(kept) { if (Number.isInteger(kept) && kept > 0 && kept <= MOST_WANTED) { heat = kept; heatMs = 0; } },
    /** ?police=n: heat n, and officers come for him at once. */
    alarm(level, at) { heat = level; heatMs = 0; state = "coming"; scene = { x: at.x, y: at.y }; comeMs = 0; },
    /** { what: "blow" (Kino hit p) | "robbed" (he took p's money) | "attack" (p came for him or hit him) | "vehicle" (dented or taken) |
     *  "run_over" | "felled" (he knocked out the officer p) | "patrol_car" (he has driven off in one), p: { id, x, y, officer: one of them, whoever it is }, id -1 for nobody }. */
    report({ what, p }) {
      if (what === "felled") {
        if (!felled.length) cap = FIGHTERS[heat];
        heat = Math.min(MOST_WANTED, heat + 1); heatMs = 0;
        felled.push(now + LULL_MS);
        return;
      }
      if (what === "patrol_car") { // theirs: seen or not, they are after him at once
        heat = Math.max(4, heat); heatMs = 0; unseen = 0;
        if (state !== "chase" && state !== "caught") chase();
        return;
      }
      const known = met.get(p.id), first = known && known.until > now ? known.first : null;
      if (what === "attack") {
        met.set(p.id, { first: first ?? "them", until: now + MINUTE_MS });
        if (first !== "kino" && !job && state === "calm" && !isOfficer(p.id) && officers().some((o) => watches(o, p))) job = { id: p.id, p, cop: null, away: null, ms: 0 };
        return;
      }
      const officer = !!p.officer || isOfficer(p.id);
      if (what === "blow" && !officer && p.id >= 0) struck.set(p.id, { at: now, counts: true });
      // Whoever steps in between him and the one who started it, and that one: still defending himself.
      if (what === "blow" && job?.cop && (p.id === job.id || p.id === job.cop.id)) return;
      if (what === "blow" && !officer && first === "them") { met.set(p.id, { first, until: now + MINUTE_MS }); return; }
      if (p.id >= 0) {
        // Taking the money of one who had come for him does not make it his doing.
        met.set(p.id, { first: what === "robbed" && first === "them" ? "them" : "kino", until: now + MINUTE_MS });
        victims.set(p.id, { x: p.x, y: p.y });
      }
      // Fighting them as they take him is one offence, however many blows.
      if (what === "blow" && officer && state === "chase") { heat = Math.max(3, heat); heatMs = 0; unseen = 0; return; }
      let level = officer && what !== "robbed" ? 3 : 2;
      if (what === "blow" && !officer) {
        let beaten = 0; // whom he has hit and had not come for him
        for (const [id, hit] of struck) if (hit.counts && hitLately(id) && met.get(id)?.first !== "them") beaten++;
        level = beaten >= 2 ? 2 : 1;
      }
      const spoils = what === "robbed" && hitLately(p.id);
      if (spoils && !struck.get(p.id).counts) return;
      offence(level, p, what === "blow" && !officer, spoils);
    },
    /** After citizens.update and fight.update. kino: { x, y, alive, hurt, car, rolling, hidden }: hurt, in the water or run over; wet: in the water; car: at the
     *  wheel; rolling: and moving; hidden: nobody sees him (hiding.mjs); indoors: and it is in a building; spotted: a patrol car sees him; patrolled: one is after him; expected: the first is on its way, and he is not lost meanwhile; view: what the camera sees. */
    update(dt, { kino, clock, view, cars = NO_CARS, area: streets = null }) {
      area = streets; now += dt; clockMs = clock.ms; say = null; drags = false;
      while (felled.length && felled[0] <= now) felled.shift();
      if (kept.size) for (const [id, until] of kept) if (clockMs >= until) { kept.delete(id); citizens.absent(id, false); }
      if (state === "calm" && heat > 0 && (heatMs += dt) >= HOUR_MS) { heat--; heatMs = 0; }
      if (dt > 0) follow(kino, dt);
      if (!kino.alive && state !== "caught") { // on the ground: taken if one of them is there to see it
        const m = state === "chase" && !kino.car && !kino.wet ? taker(kino) : null;
        if (m) caught(m); else if (state !== "calm") lose();
        dropJob();
        return;
      }
      if (state === "coming") coming(dt, kino, view);
      if (state === "chase") { dropJob(); chasing(dt, kino, view, cars); }
      else if (state === "pull") { dropJob(); pulling(dt, kino, view, cars); }
      else if (state === "caught") holding();
      else {
        if (job) taking(dt, view, cars);
        if (state === "calm") recognise(dt, kino);
      }
    },
  };
}
