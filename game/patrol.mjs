// The police's patrol cars (no DOM, no GL): police.mjs says whether he is chased and how badly; here they are called, follow where he was last seen
// (emergency.mjs drives them along the lanes), leave the lane for the last stretch to block or bump him (driving.mjs moves them, as his own), two
// officers get out, and they drive off. A police car of the ordinary traffic that sees him while they are after him is taken into the chase where
// it is, and goes back to its rounds when it is over: the same car, so that nothing appears, vanishes nor jumps. Whatever stops it, no car is left loose in view for ever. Times in ms, distances in units, speeds in u/s.
import { createDriving, PACE } from "./driving.mjs";
import { threat } from "./hit.mjs";

export const PATROLS = [0, 0, 1, 2, 2, 3]; // cars, by heat
export const SPEED = [0, 0, 165, 180, 180, 196].map((v) => v * PACE); // along the lanes, by heat (before PACE, his car's top is 204; emergency.mjs lets nobody past 196)
export const PUSH = [0, 0, 0.7, 0.85, 0.85, 0.95]; // of its top, off the lanes
export const WAIT = [0, 0, 4000, 3000, 2500, 1500]; // from the chase to the call
export const SIGHT = 9 * 32, LOOSE = 6 * 32, BOXED_MS = 2000; // they see him from so far; the last stretch; so long stopped beside one and they get out
const SHORT = 16 * 32, HELD_MS = 4000; // held up short of one who stands (a queue, no lane nearer) for so long: they get out and walk
const FAR = 10 * 32, ASK_MS = 500, STUCK_MS = 4000, BACK_MS = 6000, SLOW = 25, HIM = 60; // off the lane; he is slow enough to be blocked
const BLOCK = 54, FOOT = 58, DOOR = 9, BRAKE = 330; // at 2 stars they stop so far from him; on foot, so far
const EXPECTED_MS = 30000; // the longest the chase waits for the first of them
const HEARD = 28 * 32, WIDE = 6 * 32;
const SHOVE = 4; // u a frame, at most, that what it runs into moves it
const GLIDE = 40, SWING = 1.5; // u/s and rad/s: how a car that cannot steer onto a lane eases onto it
// With so many stars and more, a patrol car of the traffic that has seen him goes for so long after where he is, seen or not (it has his number).
const KEEN = { heat: 3, ms: 8000 };
const BESIDE_MS = 300, REST_MS = 10000; // stopped by one who stands, they get out; one that no unit is free for stands so long
const WARY = 18, REACTS = 0.35; // beside its path, a person is in the way; s of its speed it looks further
const OFFSET = 2 * 32; // off its own line: he is not in its lane

/** cars: traffic.cars, of which those of `vehicle` are the patrols; emergency, traffic, citizens: theirs; police: police.mjs; see(a, b): nothing built
 *  between; grids: solid for them, as for his car; others: the lists of vehicles they may run into; wet(x, y); siren: { set, stop }; bump(blow, x, y):
 *  one of them has hit his car. */
export function createPatrol({ cars, vehicle, emergency, traffic, police, citizens, see, grids, others = [], wet = () => false, siren, bump = () => {}, tile = 32 }) {
  const his = []; // what he drives, for them to run into
  const beside = { x: 0, y: 0, hx: 0, hy: 0 };
  const units = cars.filter((c) => c.vehicle === vehicle).map((car, k) => ({ car, own: car, id: `patrol${k}`, mode: "off", body: createDriving({ grids, cars: [cars, his, ...others] }), ms: 0, ask: 0, stuck: 0, still: 0, away: false, out: false, braked: false, cruise: 0, keen: 0 }));
  const isPolice = (c) => c.vehicle === vehicle || c.vehicle.id === "police";
  const rest = []; // police cars no unit is free for, standing while their officers get out: { car, ms, out }
  const unitOf = (car) => units.find((u) => u.car === car);
  const voice = { gain: 0, pan: 0, tone: "yelp" }, ahead = { x: 0, y: 0 }, doors = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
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
  function gone(u) { quiet(u); u.body.leave(); release(u); u.mode = "off"; u.out = u.braked = false; }
  // One this has stopped drives on.
  function unbrake(u) { if (u.braked && u.car.placed) traffic.resume(u.car, true); u.braked = false; }
  // It is over for this one: its own drives off, the traffic's goes back to its rounds.
  function dismiss(u) {
    quiet(u);
    unbrake(u);
    if (adopted(u)) { emergency.drop(u.car); gone(u); }
    else { emergency.leave(u.car); u.mode = "leaving"; }
  }
  function adopt(u, car, heat) {
    u.cruise = car.cruise; car.reserved = true; u.car = car;
    if (!emergency.attach(car, police.trail.x, police.trail.y, { speed: SPEED[heat] || SPEED[2] })) { car.reserved = false; u.car = u.own; return false; }
    u.mode = "coming"; u.still = 0; u.out = false; u.stuck = u.ms = 0; u.keen = KEEN.ms;
    return true;
  }
  function detach(u) {
    const { car } = u, speed = car.speed;
    if (!emergency.detach(car)) return false;
    u.braked = false;
    u.body.enter(car.vehicle, car.x, car.y, car.angle, car.uid);
    u.body.speed = speed;
    u.mode = "loose"; u.stuck = u.ms = 0;
    return true;
  }
  function sync(u) {
    const { car, body } = u;
    car.x = car.tx = body.x; car.y = car.ty = body.y; car.hx = body.hx; car.hy = body.hy; car.angle = body.angle < 0 ? body.angle + 2 * Math.PI : body.angle; car.speed = Math.abs(body.speed);
  }
  // Is somebody in the way, within what it takes to stop?
  function inPath(body, kino) {
    const way = body.speed < 0 ? -1 : 1, v = Math.abs(body.speed), half = body.vehicle.length / 2, wide = body.vehicle.width / 2 + WARY, reach = half + 16 + v * v / (2 * BRAKE) + v * REACTS;
    const on = (x, y) => {
      const rx = x - body.x, ry = y - body.y, a = (rx * body.hx + ry * body.hy) * way;
      return a > 0 && a < reach && Math.abs(ry * body.hx - rx * body.hy) < wide;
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
    body.stopping = d <= short + body.speed * body.speed / (2 * BRAKE) || inPath(body, kino.car ? null : kino);
    u.car.placed = false; // or it would run into itself
    const x0 = body.x, y0 = body.y, v0 = Math.abs(body.speed);
    body.update(dt, dx / d, dy / d, body.stopping && Math.abs(body.speed) < 5 ? 0 : push);
    u.car.placed = true;
    // out of what it is in little by little: a long body is pushed far at once, and would be seen to jump
    const moved = Math.hypot(body.x - x0, body.y - y0), most = Math.max(v0, Math.abs(body.speed)) * dt / 1000 + SHOVE;
    if (moved > most) { body.x = x0 + (body.x - x0) * most / moved; body.y = y0 + (body.y - y0) * most / moved; }
    citizens.beware(body, dt);
    sync(u);
    u.stuck = !body.stopping && Math.abs(body.speed) < 8 ? u.stuck + dt : 0;
    for (let i = 0; i < body.crashes.count; i++) {
      const c = body.crashes[i];
      if (c.car === kino.car && Math.abs(kino.car.speed) < HIM * 1.5) bump(c.blow, c.x, c.y); // faster than that it is his own blow (main.js)
    }
  }

  // Off the lane, on its way to him.
  function loose(u, dt, kino, view, heat) {
    const { body } = u, seen = spotted || police.state === "caught", at = seen ? kino : police.trail, d = dist(body, at);
    if (!inView(body, view, 64) && d > LOOSE) return remove(u);
    // (got to where he was last seen and he is not there: back to the streets to look)
    if (d > FAR || u.stuck > STUCK_MS || !see(body, at) || (!seen && d < 2 * tile) || dist(body, kino) > FAR) return back(u);
    const onFoot = !kino.car;
    // Two stars: it gets in his way and stops; more, and it goes for his car.
    const short = onFoot ? FOOT : heat < 3 || Math.abs(kino.car.speed) < SLOW ? BLOCK : 0;
    if (heat < 3 && !onFoot && Math.abs(kino.car.speed) > SLOW) { ahead.x = kino.x + kino.car.hx * kino.car.speed * 0.7; ahead.y = kino.y + kino.car.hy * kino.car.speed * 0.7; steer(u, dt, ahead.x, ahead.y, 24, PUSH[heat], kino); }
    else steer(u, dt, at.x, at.y, short, PUSH[heat], kino);
  }
  function back(u) { u.mode = "back"; u.ms = 0; }
  function remove(u) { traffic.remove(u.car); gone(u); }

  // Sideways and round onto the lane, little by little: never a jump.
  function glide(u, dt, kino) {
    const { body } = u, by = GLIDE * dt / 1000, most = SWING * dt / 1000;
    let turn = Math.atan2(beside.hx, -beside.hy) - body.angle;
    turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
    body.angle += Math.max(-most, Math.min(most, turn)); body.hx = Math.sin(body.angle); body.hy = -Math.cos(body.angle);
    body.x += Math.max(-by, Math.min(by, beside.x - body.x)); body.y += Math.max(-by, Math.min(by, beside.y - body.y));
    body.speed = 0;
    // and on along it, out of a crossing where nobody may join, if nothing is there
    if (!inPath(body, kino.car ? null : kino)) { body.x += beside.hx * by; body.y += beside.hy * by; }
    sync(u);
  }
  // To the lane again: the point three cells on along the lane beside it that goes most its way.
  function returning(u, dt, kino, view, heat) {
    const { car, body } = u;
    if (!inView(body, view, 64)) return remove(u);
    u.ms += dt;
    const after = heat > 1 && !u.away;
    if (emergency.attach(car, police.trail.x, police.trail.y, { speed: SPEED[heat] || SPEED[2] })) {
      body.leave(); u.mode = "coming";
      if (!after) dismiss(u);
      return;
    }
    if (u.ms > BACK_MS && traffic.lane(car, beside)) return glide(u, dt, kino);
    const hx = Math.abs(car.hx) > Math.abs(car.hy) ? Math.sign(car.hx) : 0, hy = hx ? 0 : Math.sign(car.hy) || 1;
    // the middle of the lane, on the grid: its own cell's, a few on
    const x = hx ? car.x + hx * 2 * tile : (Math.floor(car.x / tile) + 0.5) * tile, y = hy ? car.y + hy * 2 * tile : (Math.floor(car.y / tile) + 0.5) * tile;
    steer(u, dt, x, y, 0, u.ms > 2 * BACK_MS ? 0 : 0.35, kino);
  }

  function dismount(car) {
    const off = car.vehicle.width / 2 + DOOR;
    for (let s = 0; s < 2; s++) { doors[s].x = car.x + (s ? -1 : 1) * car.hy * off; doors[s].y = car.y - (s ? -1 : 1) * car.hx * off; }
    return police.dismount(doors);
  }
  const standing = (kino) => !kino.car || Math.abs(kino.car.speed) < SLOW;
  function getOut(u, dt, kino) {
    const { car } = u, stopped = standing(kino);
    const d = dist(car, kino), by = d < LOOSE && !kino.hidden && see(car, kino);
    // right by one who stands: it brakes where it is, and waits for them
    if (by && stopped && u.mode === "coming" && !u.out && !car.halted && !car.halting && police.state === "chase") u.braked = traffic.halt(car);
    else if (!stopped && u.braked) { unbrake(u); u.out = false; } // he drives off: after him
    u.still = stopped && car.speed < SLOW && d < SHORT ? u.still + dt : 0;
    if (kino.hidden) u.still = 0; // they do not know he is there
    if (u.out || u.still < (by ? BESIDE_MS : d < LOOSE ? BOXED_MS : HELD_MS) || police.state !== "chase") return;
    u.out = true;
    dismount(car);
  }

  // Those no unit is free for: they stop, their officers get out, and they go on.
  function resting(dt, kino, chase) {
    for (let i = rest.length - 1; i >= 0; i--) {
      const r = rest[i], { car } = r;
      r.ms += dt;
      car.siren = chase && car.placed;
      if (chase && car.placed && r.ms < REST_MS && standing(kino)) {
        if (!r.out && car.speed < SLOW) { r.out = true; dismount(car); }
        continue;
      }
      if (car.placed) traffic.resume(car, true);
      car.siren = false; rest.splice(i, 1);
    }
  }
  // Every police car of the traffic that sees him while they are after him joins in.
  function join(kino, heat) {
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (car.reserved || car.vehicle.id !== "police" || !car.placed || rest.some((r) => r.car === car) || !sees(car, kino)) continue;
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
    /** Every frame, after police.update. kino: { x, y, alive, hidden, car: what he drives or null }; view: what the camera shows, and a margin. */
    update(dt, { kino, view }) {
      const chase = police.state === "chase" && kino.alive, heat = police.heat, want = chase || (police.state === "caught" && kino.alive) ? PATROLS[heat] : 0;
      chaseMs = chase ? chaseMs + dt : 0;
      spotted = patrolled = expected = false;
      his.length = 0;
      if (kino.car) his.push(kino.car);
      if (!chase && police.state !== "caught") met = false;
      resting(dt, kino, chase);
      if (chase && heat > 1 && !kino.hidden) join(kino, heat);
      // those taken from the traffic count: fewer are called
      let called = want;
      for (let k = 0; k < units.length; k++) if (units[k].mode !== "off" && adopted(units[k])) called--;
      for (let k = 0; k < units.length; k++) {
        const u = units[k];
        if (u.mode !== "off" && !u.car.placed) gone(u); // taken off the street
        if (u.mode === "leaving" && emergency.state(u.car) === "off") gone(u);
        const need = adopted(u) ? want > 0 : called-- > 0, { car } = u;
        if (need && chase && !met && !kino.hidden && chaseMs < EXPECTED_MS) expected = true;
        if (need && chase && !kino.hidden && sees(car, kino)) spotted = met = true;
        u.away = !need;
        if (u.mode === "off" || u.mode === "leaving") {
          if (!need || !chase || chaseMs < WAIT[heat] * (k + 1) || (kino.car === null && police.crew.some((m) => dist(m.p, kino) < LOOSE))) { if (u.mode === "leaving") quiet(u); continue; }
          if (u.mode === "off") {
            if ((u.ask -= dt) > 0) continue;
            u.ask = ASK_MS;
            if (!emergency.call(car, police.trail.x, police.trail.y, view, { speed: SPEED[heat] })) continue;
          }
          u.mode = "coming"; u.still = 0; u.out = false;
        }
        if (need) patrolled = true;
        if (u.mode === "coming") {
          if (!need) { dismiss(u); continue; }
          if (emergency.state(car) === "off") { gone(u); continue; }
          if (u.braked) { getOut(u, dt, kino); hear(u, kino); continue; }
          if (/there|near/.test(emergency.state(car))) met = true;
          const to = heat >= KEEN.heat && (u.keen -= dt) > 0 && !kino.hidden ? kino : police.trail;
          emergency.aim(car, to.x, to.y);
          if (emergency.state(car) === "leaving") emergency.aim(car, police.trail.x + tile, police.trail.y); // lost its way: again
          const d = dist(car, kino), offLane = Math.abs((kino.y - car.y) * car.hx - (kino.x - car.x) * car.hy) > OFFSET || (kino.x - car.x) * car.hx + (kino.y - car.y) * car.hy < 0;
          const slow = !kino.car || Math.abs(kino.car.speed) < HIM, arrived = /there|near/.test(emergency.state(car));
          if (d < LOOSE && !kino.hidden && spotted && (slow || offLane || arrived) && (d > BLOCK || !slow) && see(car, kino)) detach(u);
        } else if (u.mode === "loose") {
          if (!need) back(u); else loose(u, dt, kino, view, heat);
        }
        if (u.mode === "back") returning(u, dt, kino, view, heat);
        if (u.mode === "off") continue;
        if (u.mode !== "leaving" && !u.away) { getOut(u, dt, kino); hear(u, kino); }
        else quiet(u);
      }
    },
  };
}
