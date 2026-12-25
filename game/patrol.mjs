// The police's patrol cars (no DOM, no GL): police.mjs says whether he is chased and how badly; here they are called, follow where he was last seen
// (emergency.mjs drives them along the lanes), each making for its own point to cut him off (cutoff.mjs), leave the lane to block or ram him (driving.mjs moves them, as his own), two
// officers get out, and they drive off. A police car of the ordinary traffic that sees him while they are after him is taken into the chase where
// it is, and goes back to its rounds when it is over: the same car, so that nothing appears, vanishes nor jumps. Whatever stops it, no car is left loose in view for ever. Times in ms, distances in units, speeds in u/s.
import { ROLES } from "./cutoff.mjs";
import { createDriving, PACE } from "./driving.mjs";
import { threat } from "./hit.mjs";
import { impulse, ranInto } from "./impact.mjs";
import { carry, createLaneBack, soaked } from "./lane-back.mjs";
import { fades } from "./standing.mjs";

export const PATROLS = [0, 0, 1, 2, 3, 5]; // cars, by heat
export const SPEED = [0, 0, 165, 180, 180, 196].map((v) => v * PACE); // along the lanes, by heat (before PACE, his car's top is 204; emergency.mjs lets nobody past 196)
export const PUSH = [0, 0, 1.02, 1.06, 1.1, 1.15]; // of its top, off the lanes: more than his, or they never touch him
export const RAM = [0, 0, 70, 85, 100, 120]; // u/s: the least blow of a ram, by heat
export const WAIT = [0, 0, 4000, 3000, 2500, 1500]; // from the chase to the call
export const SIGHT = 9 * 32, LOOSE = 6 * 32, BOXED_MS = 2000; // they see him from so far; the last stretch; so long stopped beside one and they get out
const SHORT = 16 * 32, HELD_MS = 4000; // held up short of one who stands (a queue, no lane nearer) for so long: they get out and walk
const FAR = 10 * 32, ASK_MS = 500, STUCK_MS = 4000, BACK_MS = 6000, SLOW = 25, HIM = 60; // off the lane; he is slow enough to be blocked
const BLOCK = 54, FOOT = 58, DOOR = 9, BRAKE = 330; // stopped, they stop so far from him; on foot, so far
const RAM_FROM = 8 * 32, RAM_MS = 1500, HANG = 2 * 32; // from so near one goes for his car; after a ram, so long hanging back, so far
const NARROW = 15.5, QUICK = 0.3; // for WARY and REACTS while it rams: it looks less far for people (nearer than this somebody was run over)
// Got to where he is taken to be and nobody in sight: so much further along his heading, so long apart; back to the spot after so far.
const ON = 10 * 32, ON_MS = 1500, ON_MOST = 4 * ON;
const CUT_MS = 1000, CUT_MOVED = 3 * 32; // how often its point to cut him off is asked for; it is aimed at only if it moved so far
const EXPECTED_MS = 30000; // the longest the chase waits for the first of them
const HEARD = 28 * 32, WIDE = 6 * 32;
const SHOVE = 4, SLID = 400; // u a frame, at most, that what it runs into moves it; u/s, pushed
// From so many stars on they go by where he is taken to be (police.guess); below, by where he was last seen: with less he would hardly ever get away.
const GUESS_FROM = 3;
const BESIDE_MS = 300, REST_MS = 10000; // stopped by one who stands, they get out; one that no unit is free for stands so long
const WEDGED_MS = 1500; // on its way back, pressing against something for so long
const LOST_MS = 20000; // on its way back and on no lane so long after it set out, it is off the street
const HALT_MS = 1000, PAST = 8; // told to halt, so long to come to stand, and so much further from him than it has been
const WARY = 18, REACTS = 0.35; // beside its path, a person is in the way; s of its speed it looks further
const OFFSET = 2 * 32; // off its own line: he is not in its lane

const PACE_MS = 500, KEPT = 64; // over how long it is judged how far he gets; samples kept, a frame each
/** (x, y, dt) once a frame -> how fast he gets on: from where he was half a second ago. Held between two cars his speed goes up and down and he gets nowhere. */
export function createPace() {
  const was = new Float64Array(3 * KEPT);
  let n = 0, t = 0;
  return (x, y, dt) => {
    t += dt;
    const i = n++ % KEPT * 3;
    was[i] = t; was[i + 1] = x; was[i + 2] = y;
    let k = n - 1;
    while (k > 0 && k > n - KEPT && t - was[k % KEPT * 3] < PACE_MS) k--;
    const j = k % KEPT * 3;
    return t > was[j] ? Math.hypot(x - was[j + 1], y - was[j + 2]) * 1000 / (t - was[j]) : 0;
  };
}

/** cutoff: createCutoff's. cars: traffic.cars, of which those of `vehicle` are the patrols; emergency, traffic, citizens: theirs; police: police.mjs; see(a, b): nothing built
 *  between; grids: solid for them, as for his car; others: the lists of vehicles they may run into; wet(x, y); siren: { set, stop }; bump(blow, c):
 *  one of them has rammed his car, c: { x, y, nx, ny, blow } as driving.mjs tells it, (nx, ny) from his to it. */
export function createPatrol({ cars, vehicle, emergency, traffic, police, citizens, see, cutoff, grids, others = [], wet = () => false, siren, bump = () => {}, tile = 32 }) {
  const his = []; // what he drives, for them to run into
  const units = cars.filter((c) => c.vehicle === vehicle).map((car, k) => ({ car, own: car, id: `patrol${k}`, mode: "off", body: createDriving({ grids, cars: [cars, his, ...others], least: 8 }), hang: 0, past: 0, pastMs: 0, halting: 0, nearest: Infinity, stop: false, astray: false, left: { x: 0, y: 0 }, cutMs: 0, cut: false, point: { x: 0, y: 0 }, ms: 0, ask: 0, stuck: 0, still: 0, away: false, taken: false, out: false, emptied: false, braked: false, cruise: 0 }));
  const isPolice = (c) => c.vehicle === vehicle || c.vehicle.id === "police";
  const rest = []; // police cars no unit is free for, standing while their officers get out: { car, ms, out }
  const unitOf = (car) => units.find((u) => u.car === car), restOf = (car) => rest.find((r) => r.car === car);
  const voice = { gain: 0, pan: 0, tone: "yelp" }, doors = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  const push = { vx: 0, vy: 0, spin: 0 }, mine = { hx: 0, hy: 0, speed: 0 }, fleeing = { x: 0, y: 0, vx: 0, vy: 0 }, tried = { x: 0, y: 0 }, beyond = { x: 0, y: 0 };
  let chaseMs = 0, spotted = false, patrolled = false, expected = false, met = false; // met: one of them has seen him, or got there, in this chase

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const inView = (q, v, more = 32) => q.x > v.x - more && q.x < v.x + v.w + more && q.y > v.y - more && q.y < v.y + v.h + more;
  const sees = (car, at) => car.placed && dist(car, at) <= SIGHT && see(car, at);

  function quiet(u) { u.car.siren = false; siren.stop(u.id); }
  const adopted = (u) => u.car !== u.own;
  // One taken from the traffic is one car more of it again, where it is.
  function release(u) {
    const { car } = u;
    if (!adopted(u)) return;
    car.reserved = false; car.cruise = u.cruise; car.steer = null; car.siren = false;
    u.car = u.own;
  }
  function gone(u) { quiet(u); u.body.leave(); emergency.drop(u.car); u.car.fade = 0; release(u); u.mode = "off"; u.out = u.braked = u.stop = u.cut = u.taken = false; u.hang = u.past = u.pastMs = u.cutMs = u.halting = 0; u.nearest = Infinity; }
  // One this has stopped drives on.
  function unbrake(u) { if (u.braked && u.car.placed) traffic.resume(u.car, true); u.braked = false; u.halting = 0; u.nearest = Infinity; }
  // It is over for this one: its own drives off, the traffic's goes back to its rounds.
  function dismiss(u) {
    quiet(u);
    u.taken = u.out = false; // they are back in it
    unbrake(u);
    if (adopted(u)) { emergency.drop(u.car); gone(u); }
    else { emergency.leave(u.car); u.mode = "leaving"; }
  }
  function adopt(u, car, heat) {
    u.cruise = car.cruise; car.reserved = true; u.car = car; u.braked = car.halted || car.halting; // one stopped as he ran into it: let off when he drives away
    if (!emergency.attach(car, guess().x, guess().y, { speed: SPEED[heat] || SPEED[2] })) { car.reserved = false; u.car = u.own; return false; }
    u.mode = "coming"; u.still = 0; u.out = false; u.stuck = u.ms = 0;
    return true;
  }
  function detach(u) {
    const { car } = u, speed = car.speed;
    if (!emergency.detach(car)) return false;
    u.braked = u.stop = false; u.halting = 0; u.nearest = Infinity;
    u.body.enter(car.vehicle, car.x, car.y, car.angle, car.uid);
    u.body.speed = speed;
    u.left.x = car.x; u.left.y = car.y; // on the street still: where to make for if it cannot get back
    u.mode = "loose"; u.stuck = u.ms = 0;
    return true;
  }
  // Is somebody in the way, within what it takes to stop? ramming: less is looked at for people.
  function inPath(body, kino, ramming = false) {
    const way = body.speed < 0 ? -1 : 1, v = Math.abs(body.speed), half = body.vehicle.length / 2, wide = body.vehicle.width / 2 + (ramming ? NARROW : WARY), stop = half + 16 + v * v / (2 * BRAKE), reach = stop + v * REACTS, near = stop + v * (ramming ? QUICK : REACTS);
    const on = (x, y) => {
      const rx = x - body.x, ry = y - body.y, a = (rx * body.hx + ry * body.hy) * way;
      return a > 0 && a < near && Math.abs(ry * body.hx - rx * body.hy) < wide;
    };
    if (kino && on(kino.x, kino.y)) return true;
    for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); if (on(p.x, p.y)) return true; }
    for (let s = half; s <= reach + 2 * tile; s += 16) {
      const x = body.x + body.hx * s * way, y = body.y + body.hy * s * way;
      if (s <= reach && wet(x, y)) return true;
      // nor into the way of a bus that comes, unless it is in it already
      for (let k = 0; k < others.length; k++) if (threat(others[k], x, y, null, tile) && !threat(others[k], body.x, body.y, null, tile)) return true;
    }
    return false;
  }
  // Moves a loose one towards (x, y), stopping `short` of it.
  function steer(u, dt, x, y, short, push, kino) {
    const { body } = u, dx = x - body.x, dy = y - body.y, d = Math.hypot(dx, dy) || 1;
    body.stopping = (short > 0 && d <= short + body.speed * body.speed / (2 * BRAKE)) || inPath(body, kino.car ? null : kino, short === 0); // short 0: it rams
    u.car.placed = false; // or it would run into itself
    const x0 = body.x, y0 = body.y, angle0 = body.angle, v0 = Math.abs(body.speed);
    mine.speed = body.speed;
    body.update(dt, dx / d, dy / d, body.stopping && Math.abs(body.speed) < 5 ? 0 : push);
    u.car.placed = true;
    // out of what it is in little by little: a long body is pushed far at once, and would be seen to jump
    const moved = Math.hypot(body.x - x0, body.y - y0), most = (body.sliding ? SLID : Math.max(v0, Math.abs(body.speed))) * dt / 1000 + SHOVE;
    if (moved > most) { body.x = x0 + (body.x - x0) * most / moved; body.y = y0 + (body.y - y0) * most / moved; }
    if (body.sliding && soaked(body, wet)) body.enter(u.car.vehicle, x0, y0, angle0, u.car.uid); // the water is a wall to it, as to those of shove.mjs
    citizens.beware(body, dt);
    carry(u.car, body);
    u.stuck = !body.stopping && Math.abs(body.speed) < 8 ? u.stuck + dt : 0;
    mine.hx = body.hx; mine.hy = body.hy;
    for (let i = 0; i < body.crashes.count; i++) {
      const c = body.crashes[i];
      if (c.car !== kino.car || !ranInto(mine, kino.car, c.nx, c.ny)) continue; // else it is his own blow (main.js)
      c.blow = Math.max(c.blow, RAM[police.heat]); u.hang = RAM_MS;
      bump(c.blow, c);
    }
  }

  // Where they take him to be (police.mjs), from GUESS_FROM on.
  const still = { x: 0, y: 0, vx: 0, vy: 0 };
  function guess() {
    if (police.heat >= GUESS_FROM) return police.guess;
    still.x = police.trail.x; still.y = police.trail.y;
    return still;
  }
  // Off the lane, on its way to him.
  function loose(u, dt, kino, view, heat) {
    const { body } = u, seen = spotted || police.state === "caught", at = seen ? kino : guess(), d = dist(body, at);
    if (!inView(body, view, 64) && d > LOOSE) return remove(u);
    // (got to where he was last seen and he is not there: back to the streets to look)
    if (d > FAR || u.stuck > STUCK_MS || !see(body, at) || (!seen && d < 2 * tile) || dist(body, kino) > FAR) return back(u);
    if (u.stop) { // stopping where it left its lane, for its officers to get out
      if (standing(kino)) return steer(u, dt, body.x, body.y, Infinity, 0, kino);
      u.stop = false;
    }
    const onFoot = !kino.car, slow = !onFoot && kino.pace < SLOW;
    // It goes for his car; just after a ram, it hangs back. For one who stops or walks, it gets in the way.
    steer(u, dt, at.x, at.y, onFoot ? FOOT : slow ? BLOCK : u.hang > 0 ? HANG : 0, PUSH[heat], kino);
  }
  function back(u) { u.mode = "back"; u.ms = 0; u.stop = u.astray = false; }
  function remove(u) { traffic.remove(u.car); gone(u); }

  // To the lane again (lane-back.mjs). What it asks is made once, for whichever unit is at it.
  let him = null;
  const laneBack = createLaneBack({ traffic, blocked: (body) => inPath(body, him), tile, cars: [cars, his, ...others], grids, wet });
  const way = {
    u: null, dt: 0, kino: null, heat: 0, wait: BACK_MS, strength: 0.35,
    attach: () => emergency.attach(way.u.car, guess().x, guess().y, { speed: SPEED[way.heat] || SPEED[2] }),
    // Up against something off the road, with no lane beside it: back the way it came off.
    steer(x, y, push) {
      const { u, dt, kino } = way;
      u.astray ||= u.stuck > WEDGED_MS;
      steer(u, dt, u.astray ? u.left.x : x, u.astray ? u.left.y : y, 0, u.astray ? way.strength : push, kino);
    },
  };
  function returning(u, dt, kino, view, heat) {
    const { car, body } = u;
    if (!inView(body, view, 64)) return remove(u);
    if ((u.ms += dt) >= LOST_MS || car.fade) { if (fades(car, dt)) remove(u); return; } // it gets to none: dissolving before his eyes
    if (body.sliding) return steer(u, dt, body.x, body.y, 0, 0, kino); // pushed: onto the lane once at rest
    const after = heat > 1 && !u.away;
    way.u = u; way.dt = dt; way.kino = kino; way.heat = heat; him = kino.car ? null : kino;
    if (!laneBack.step(car, body, dt, u.ms, way)) return;
    body.leave(); u.mode = "coming";
    if (!after) dismiss(u);
  }

  // inIt: Kino is at its door (raid). `out`: they were told to get out; `emptied`: somebody did.
  function dismount(car, inIt) {
    const off = car.vehicle.width / 2 + DOOR;
    for (let s = 0; s < 2; s++) { doors[s].x = car.x + (s ? -1 : 1) * car.hy * off; doors[s].y = car.y - (s ? -1 : 1) * car.hx * off; }
    return police.dismount(doors, inIt);
  }
  const standing = (kino) => !kino.car || kino.pace < SLOW;
  function getOut(u, dt, kino) {
    const { car } = u, stopped = standing(kino);
    const d = dist(car, kino), by = d < LOOSE && !kino.hidden && see(car, kino);
    if (u.body.sliding) { u.still = 0; return; } // pushed, and not at rest yet
    // he drives off: after him, and what it had counted starts over
    if (!stopped) { unbrake(u); u.out = false; }
    // right by one who stands: it brakes where it is, and waits for them
    else if (by && u.mode === "coming" && !u.out && !car.halted && !car.halting && police.state === "chase") u.braked = traffic.halt(car);
    u.still = stopped && car.speed < SLOW && d < SHORT ? u.still + dt : 0;
    if (kino.hidden) u.still = 0; // they do not know he is there
    // Where it may not stand (a crossing, a bend) a halting car rolls on (traffic.mjs), and a loose one may go round and round him: too long, or away
    // from him, and it stops where it is by its own body.
    const rolling = u.mode === "coming" ? u.braked && !car.halted : u.mode === "loose" && !u.stop && !u.out && by;
    if (rolling && stopped && police.state === "chase") {
      u.nearest = Math.min(u.nearest, d);
      if (((u.halting += dt) > HALT_MS || d > u.nearest + PAST) && (u.mode === "loose" || detach(u))) { u.stop = true; return; }
    }
    if (u.out || u.still < (by ? BESIDE_MS : d < LOOSE ? BOXED_MS : HELD_MS) || police.state !== "chase") return;
    u.out = true;
    u.emptied = dismount(car) > 0;
  }

  // Those no unit is free for: they stop, their officers get out, and they go on.
  function resting(dt, kino, chase) {
    for (let i = rest.length - 1; i >= 0; i--) {
      const r = rest[i], { car } = r;
      r.ms += dt;
      car.siren = chase && car.placed;
      if (chase && car.placed && r.ms < REST_MS && standing(kino)) {
        if (!r.out && !car.loose && car.speed < SLOW) { r.out = true; r.emptied = dismount(car) > 0; } // pushed, it reads 0 as it slides
        continue;
      }
      if (car.placed && !car.loose) traffic.resume(car, true);
      car.siren = false; rest.splice(i, 1);
    }
  }
  // Every police car of the traffic that sees him while they are after him joins in.
  function join(kino, heat) {
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (car.reserved || car.vehicle.id !== "police" || !car.placed || car.loose || rest.some((r) => r.car === car) || !sees(car, kino)) continue;
      const u = units.find((q) => q.mode === "off" && !q.car.placed);
      if (u && adopt(u, car, heat)) met = true;
      else if (dist(car, kino) < LOOSE && standing(kino)) { traffic.halt(car); rest.push({ car, ms: 0, out: false }); }
    }
  }

  function hear(u, kino) {
    voice.gain = Math.max(0, 1 - dist(u.car, kino) / HEARD); voice.pan = Math.max(-1, Math.min(1, (u.car.x - kino.x) / WIDE));
    u.car.siren = true;
    siren.set(u.id, voice);
  }

  return {
    units,
    /** Does one of them see him, and is one on the street after him? For police.mjs's next update. */
    get spotted() { return spotted; },
    get patrolled() { return patrolled; },
    /** Is the first one still on its way to him? */
    get expected() { return expected; },
    /** Does a patrol car, or one of the police in the traffic, see that? */
    sees(at) {
      for (let i = 0; i < cars.length; i++) if (isPolice(cars[i]) && sees(cars[i], at)) return true;
      return false;
    },
    /** Is a police car within `far` of that point, seeing it? */
    watching(at, far) {
      for (let i = 0; i < cars.length; i++) { const c = cars[i]; if (isPolice(c) && c.placed && dist(c, at) <= far && see(c, at)) return true; }
      return false;
    },
    /** All off the street at once, while the screen is black. */
    clear() {
      for (let k = 0; k < units.length; k++) {
        const u = units[k];
        emergency.detach(u.car);
        if (u.car.placed) traffic.remove(u.car);
        gone(u);
      }
      for (const r of rest) { traffic.resume(r.car, true); r.car.siren = false; }
      rest.length = 0;
      spotted = patrolled = expected = met = false; chaseMs = 0;
    },
    /** Is that car in a chase? */
    after: (car) => !!unitOf(car),
    /** A police car at rest whose officers have got out of it: nobody is in it. */
    empty(car) {
      const u = unitOf(car);
      if (!car.placed || car.fade || car.speed >= SLOW) return false;
      const r = u ?? restOf(car);
      return !!r?.out && r.emptied && !(car.loose && (u ? u.body.sliding : true)); // pushed, it reads 0 as it slides
    },
    /** One of the traffic with its officers in it, in no chase. */
    crewed: (car) => car.vehicle.id === "police" && car.placed && !unitOf(car) && !restOf(car)?.emptied,
    /** Have the police nothing to do with it just now? */
    idle: (car) => !unitOf(car) && !restOf(car),
    /** Kino is at the door of a crewed one: both get out, now. False when there is nobody to. */
    raid(car) {
      if (!this.crewed(car) || !dismount(car, true)) return false;
      police.report({ what: "blow", p: { id: -1, x: car.x, y: car.y, officer: true } }); // as one to an officer: three stars, and a chase
      traffic.halt(car);
      let r = restOf(car);
      if (!r) rest.push(r = { car });
      r.ms = -Infinity; r.out = r.emptied = true; // no end to its wait: it goes when the chase does, or when he drives off (resting)
      return true;
    },
    /** Kino drives it from now on: its unit, or its place among those resting, is given up. */
    taken(car) {
      const u = unitOf(car), i = rest.indexOf(restOf(car));
      if (u && u.mode !== "off") gone(u);
      if (i >= 0) { car.siren = false; rest.splice(i, 1); }
    },
    /** That one has rammed him, as main.js felt it first: it hangs back, as after one it felt itself. */
    rammed(car) { const u = unitOf(car); if (u) u.hang = RAM_MS; },
    /** car takes the blow of c (as driving.mjs tells it) from one of the mass `by`: off its lane if it is not, and pushed. Does it move? */
    hit(car, c, by) {
      const u = unitOf(car);
      if (!u || !car.placed || car.fade || (!car.loose && !detach(u))) return false;
      if (u.mode !== "back") u.mode = "loose";
      impulse(car, c, by, push);
      u.body.shove(push.vx, push.vy, push.spin);
      return true;
    },
    /** Every frame, after police.update. kino: { x, y, alive, hidden, car: what he drives or null, pace: createPace's }; view: what the camera shows, and a margin. */
    update(dt, { kino, view }) {
      const began = !chaseMs, chase = police.state === "chase" && kino.alive, heat = police.heat, want = chase || (police.state === "caught" && kino.alive) ? PATROLS[heat] : 0;
      chaseMs = chase ? chaseMs + dt : 0;
      const seen = spotted, driven = kino.car && kino.pace >= SLOW; // seen: as of the last frame
      // where he is heading: his own while he is seen, else as they take it (none while he stands, walks or nothing is known)
      if (seen && driven) { fleeing.x = kino.x; fleeing.y = kino.y; fleeing.vx = kino.car.hx * kino.car.speed; fleeing.vy = kino.car.hy * kino.car.speed; }
      else if (chase && !seen) Object.assign(fleeing, guess());
      let nth = 0; // of those out: its part (cutoff.mjs)
      spotted = patrolled = expected = false;
      his.length = 0;
      if (kino.car) his.push(kino.car);
      if (!chase && police.state !== "caught") met = false;
      resting(dt, kino, chase);
      if (chase && heat > 1 && !kino.hidden) join(kino, heat);
      // those taken from the traffic count: fewer are called
      let called = want;
      for (let k = 0; k < units.length; k++) {
        const u = units[k];
        // A new chase beside one that was driving off: it is taken back at once, and counts as those of the traffic do.
        if (began && chase && u.mode === "leaving" && u.car.placed && !kino.hidden && dist(u.car, kino) < LOOSE && sees(u.car, kino)) { u.mode = "coming"; u.taken = true; u.still = 0; u.out = false; emergency.aim(u.car, kino.x, kino.y); }
        if (u.mode !== "off" && (u.taken || adopted(u))) called--;
      }
      for (let k = 0; k < units.length; k++) {
        const u = units[k];
        if (u.mode !== "off" && !u.car.placed) gone(u); // taken off the street
        if (u.mode === "leaving" && emergency.state(u.car) === "off") gone(u);
        const need = u.taken || adopted(u) ? want > 0 : called-- > 0, { car } = u;
        if (need && chase && !met && !kino.hidden && chaseMs < EXPECTED_MS) expected = true;
        if (need && chase && !kino.hidden && sees(car, kino)) spotted = met = true;
        u.away = !need;
        if (u.mode === "off" || u.mode === "leaving") {
          if (!need || !chase || chaseMs < WAIT[heat] * (k + 1) || (kino.car === null && police.crew.some((m) => dist(m.p, kino) < LOOSE))) { if (u.mode === "leaving") quiet(u); continue; }
          if (u.mode === "off") {
            if ((u.ask -= dt) > 0) continue;
            u.ask = ASK_MS;
            if (!emergency.call(car, guess().x, guess().y, view, { speed: SPEED[heat] })) continue;
          }
          u.mode = "coming"; u.still = 0; u.out = false;
        }
        if (need) patrolled = true;
        u.hang -= dt;
        const role = ROLES[nth++];
        // Its own point to cut him off, asked for once a second.
        if (seen ? !driven : !chase) { u.cut = false; u.cutMs = 0; }
        else if ((u.cutMs -= dt) <= 0) {
          u.cutMs = CUT_MS;
          if (!cutoff.at(role, fleeing, tried)) u.cut = false;
          else if (!u.cut || dist(tried, u.point) >= CUT_MOVED) { u.cut = true; u.point.x = tried.x; u.point.y = tried.y; }
        }
        // From two stars, one that sees him near goes for his car, whatever lane it is in.
        const ram = heat > 1 && driven && u.hang <= 0 && !kino.hidden && u.mode !== "off" && dist(car, kino) < RAM_FROM && see(car, kino);
        if (u.mode === "coming") {
          if (!need) { dismiss(u); continue; }
          if (emergency.state(car) === "off") { gone(u); continue; }
          if (u.braked && !ram) { getOut(u, dt, kino); hear(u, kino); continue; }
          const there = /there|near/.test(emergency.state(car));
          if (there) met = true;
          let to = u.cut ? u.point : guess();
          u.pastMs -= dt;
          if (seen || heat < GUESS_FROM) u.past = 0;
          else if (there && u.pastMs <= 0) { u.past = (u.past + ON) % (ON_MOST + ON); u.pastMs = ON_MS; }
          if (u.past) { // on along his heading (its own, if he was standing)
            const g = guess(), v = Math.hypot(g.vx, g.vy);
            beyond.x = g.x + (v ? g.vx / v : car.hx) * u.past; beyond.y = g.y + (v ? g.vy / v : car.hy) * u.past;
            to = beyond;
          }
          emergency.aim(car, to.x, to.y);
          if (emergency.state(car) === "leaving") emergency.aim(car, guess().x + tile, guess().y); // lost its way: again
          const d = dist(car, kino), offLane = Math.abs((kino.y - car.y) * car.hx - (kino.x - car.x) * car.hy) > OFFSET || (kino.x - car.x) * car.hx + (kino.y - car.y) * car.hy < 0;
          const slow = !kino.car || kino.pace < HIM, arrived = /there|near/.test(emergency.state(car));
          if (ram || (d < LOOSE && !kino.hidden && spotted && (slow || offLane || arrived) && (d > BLOCK || !slow) && see(car, kino))) detach(u);
        } else if (u.mode === "back" && ram && !car.fade) u.mode = "loose";
        if (u.mode === "loose") {
          if (!need) back(u); else loose(u, dt, kino, view, heat);
        }
        if (u.mode === "back") returning(u, dt, kino, view, heat);
        if (u.mode === "off") continue;
        if (u.mode !== "leaving" && !u.away && !car.fade) { getOut(u, dt, kino); hear(u, kino); }
        else quiet(u);
      }
    },
  };
}
