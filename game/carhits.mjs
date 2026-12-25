// Kino's blows on cars, and the driver who gets out (no DOM, no GL). Cars belong to traffic.mjs (halt, resume, remove) and people to
// citizens.mjs: a driver is held here, under a name, only while they walk up to him, wait for their turn or walk back to the car; whoever
// else has them (fight.mjs, a brawl, the police, the floor) is waited for. Times in ms, distances in units.
import { KIND, stand, walked } from "./citizens.mjs";
import { limitOf } from "./fight.mjs";
import { threat } from "./hit.mjs";
import { fades, jam, tooLong } from "./standing.mjs";
import { dirIndex } from "./walker.mjs";

const OURS = "car", DAY = 1_440_000;
const DAMAGE = { punch: 8, kick: 14 }, DENTED = 70, SMOKING = 40; // of 100; under these it shows
const REACH = 24, FRONT = 0.38; // from his middle to the bodywork, and how much in front of him (a cosine)
const MOST = 4; // cars stopped at once: one more only takes dents
const SLOW = 5; // u/s: it stands
const SLOW_MOST = 25; // u/s: slower than that he can have its driver out
const CREWED = new Set(["police", "patrol", "ambulance", "buseta"]); // nobody is pulled out of these; drivers.mjs does give a buseta one
const SOFT = 40, WEAR = 0.3; // a crash: from so many u/s on, and what every one more takes of the health
const WEAR_CAB = 1 / 3; // of all that, for the taxi Kino drives: a working day has its knocks
const LOOK_MS = 2000, FAR = 12 * 32, OUT_MS = 40000; // before they open; Kino this far from the car, or this long out: back to it
const PACE = 70, DAZED = 0.6, FLEE_MS = 2500, SIGHT = 160, KEEN_MS = 8000, NEAR = 64, CLOSE = 24; // keen: the longest they come after him
const LONG_MS = 60000; // walking back; then they give it up
const DOOR = 9, AT_DOOR = 8, WIDE = 49, HALF = 24, NO_WAY = 65535; // the way back is looked for this many cells around the car
const MARGIN = 64, STAR_MS = 150, GLASS_MS = 700, ALARM_MS = 6000, BEEP_MS = 600, HONK_MS = 1500;
const DX = [0, 1, 1, 1, 0, -1, -1, -1], DY = [1, 1, 0, -1, -1, -1, 0, 1]; // by dirIndex
const IN = 0, CALLED = 1, LOOKING = 2, OUT = 3, BACK = 4, LEFT = 5; // where the driver is; left: nobody will come back for it

// Everything look() can say, made once: it is asked for every car in every frame.
const LOOKS = Array.from({ length: 24 }, (_, i) => Object.freeze({ dents: Math.floor(i / 12), smoke: Math.floor(i / 4) % 3, door: i % 4 > 1, fallen: i % 2 === 1 }));
/** Which drawing of a vehicle (vehicles.mjs) shows that look: the nearest there is, at worst the vehicle's own. empty: it stands with nobody in it. */
export function cellFor(v, { dents, door, fallen }, empty = false) {
  if ((door || empty) && v.empty) return fallen && v.fallen ? v.fallen : v.empty; // a motorbike: nobody on it
  return (door ? (dents && v.dentedOpen) || v.open || (dents && v.dented) : dents && v.dented) || v;
}

/** traffic: { cars, halt, resume, remove, passable }; driverOf(car): the id of who is in it, or -1: they stay in and honk; tell(what, person, by) as in
 *  fight.mjs: "car", he has dented it; bill(id): they have to pay for a repair; parked: { at(x, y) -> { id, x, y, ... } | null }, cars nobody
 *  is in; struck(car): he has punched or kicked it; still(car): has one that was pushed off its lane (shove.mjs) come to rest? vehicles: all there are in the street, the cars and the TransmiKino's buses; street: those and the one Kino drives; clock: { ms }, for those; fetched(id): are they in hospital? Then nobody comes back for their car. Events: { type, x, y, dx, dy }: "metal", "glass", "breakdown", "horn-car", "horn-bus", "door", "alarm". */
export function createCarhits({ traffic, citizens, still = () => false, driverOf = () => -1, tell = () => {}, bill = () => {}, struck = () => {}, vehicles = traffic.cars, street = vehicles, parked = null, clock = null, fetched = () => false, seed = 1, tile = 32 }) {
  // What a vehicle has taken, by its uid, whoever drives it; and who drives each car that has been hit.
  const events = [], bodies = new Map(), cars = new Map(), robbed = new Map(); // robbed: whose car Kino has taken -> the day he did
  const spot = { x: 0, y: 0 }, door = { x: 0, y: 0 }, aim = { x: 0, y: 0 }, star = { x: 0, y: 0 }, glass = { x: 0, y: 0 }, rest = [0, 0, 0, 0];
  let count = 0, found = null, slam = null, toot = null, starMs = 0, glassMs = 0, honkMs = 0, kx = 0, ky = 0;

  function emit(type, x, y, dx = 0, dy = 0) {
    const e = events[count++] ??= { type: "", x: 0, y: 0, dx: 0, dy: 0 };
    e.type = type; e.x = x; e.y = y; e.dx = dx; e.dy = dy;
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const shut = (x, y) => { const k = citizens.kindAt(x, y); return k === KIND.SOLID || k === KIND.WATER; };
  const onRoad = (x, y) => { const k = citizens.kindAt(x, y); return k === KIND.ROAD || k === KIND.CROSS; };
  const stage = (h) => h >= DENTED ? 0 : h >= SMOKING ? 1 : h > 1 ? 2 : 3; // 3: done for, or about to be
  // Is there room for one more to stop? Those about to drive on still count.
  const roomFor = (car) => { let n = 0; for (const c of traffic.cars) if (c !== car && (c.halted || c.halting) && c.vehicle.id !== "police" && c.vehicle.id !== "patrol") n++; return n < MOST; };
  const today = () => clock ? Math.floor(clock.ms / DAY) : 0;

  // ---- The blow
  // The nearest bodywork in front of him, into `spot`; `found`: whose it is.
  function near(x, y, dir) {
    found = null;
    if (!(dir >= 0)) return null;
    const n = dir & 1 ? Math.SQRT1_2 : 1, fx = DX[dir] * n, fy = DY[dir] * n;
    let best = REACH;
    for (const car of vehicles) {
      const l = car.vehicle.length / 2, w = car.vehicle.width / 2, far = l + w + REACH;
      if (!car.placed || Math.abs(car.x - x) > far || Math.abs(car.y - y) > far) continue;
      const { hx, hy } = car, rx = x - car.x, ry = y - car.y;
      const a = Math.max(-l, Math.min(l, rx * hx + ry * hy)), b = Math.max(-w, Math.min(w, ry * hx - rx * hy));
      const px = car.x + a * hx - b * hy, py = car.y + a * hy + b * hx, dx = px - x, dy = py - y, d = Math.hypot(dx, dy);
      if (d >= best || (d > 1 && dx * fx + dy * fy < FRONT * d)) continue;
      best = d; found = car; spot.x = px; spot.y = py;
    }
    for (let k = 8; parked && !found && k <= REACH; k += 8) {
      found = parked.at(x + fx * k, y + fy * k);
      if (found) { spot.x = x + fx * k; spot.y = y + fy * k; }
    }
    return found ? spot : null;
  }

  const nameOf = (thing) => thing.uid ?? thing.id, ours = (thing) => traffic.cars.includes(thing);
  // car: that of the traffic, for as long as it is; health: of 100; open: its door, or nobody on the bike; tipped: a kick has landed on it; fallen: a bike on its side. A parked one is whole again the next day.
  function bodyOf(thing) {
    const key = nameOf(thing), stands = thing.empty || thing.speed === undefined;
    let b = bodies.get(key);
    if (!b || (stands && b.day !== null && b.day !== today())) bodies.set(key, b = { car: ours(thing) ? thing : null, health: 100, down: false, open: false, tipped: false, fallen: false, day: stands ? today() : null, alarm: 0, x: thing.x, y: thing.y });
    b.x = thing.x; b.y = thing.y;
    return b;
  }
  function recordOf(car) {
    let r = cars.get(car);
    if (r) return r;
    cars.set(car, r = { car, uid: nameOf(car), body: bodyOf(car), id: driverOf(car), state: IN, told: false, inside: false, sought: false, stopped: false, keen: false, p: null, energy: 100, ms: 0, back: 0, fought: false, drowned: false, jam: 0, way: null, c0: 0, r0: 0 });
    keepIn(r);
    return r;
  }
  const keepIn = (r) => { if (r.id >= 0 && !fetched(r.id)) { citizens.absent(r.id, true); r.inside = true; } };
  const broken = (r) => r.body.health === 0;

  function honk(car) {
    if (honkMs > 0) return;
    honkMs = HONK_MS;
    emit(car.vehicle.kind === "heavy" ? "horn-bus" : "horn-car", car.x, car.y);
  }

  function hit(type, x, y, dir) {
    if (!near(x, y, dir)) return;
    const dx = spot.x - x, dy = spot.y - y, d = Math.hypot(dx, dy) || 1;
    star.x = spot.x; star.y = spot.y; starMs = STAR_MS;
    emit("metal", spot.x, spot.y, dx / d, dy / d);
    if (found.line) return honk(found); // a TransmiKino: its driver stays in, and it takes no harm
    struck(found);
    wear(found, DAMAGE[type], type === "kick");
  }
  /** A crash at (x, y): blow u/s between the two of them. Told for each. */
  function crash(thing, blow, x, y) {
    star.x = x; star.y = y; starMs = STAR_MS;
    const worn = Math.round((blow - SOFT) * WEAR);
    if (thing.line || worn <= 0) return honk(thing); // the TransmiKino, or a brush
    wear(thing, worn, true);
  }
  // It loses so much of its health; whoever is in it knows, and gets out if it stands.
  function wear(thing, amount, hard) {
    spot.x = star.x; spot.y = star.y;
    if (thing.on && thing.vehicle.id === "taxi") amount *= WEAR_CAB;
    const r = ours(thing) ? recordOf(thing) : null, body = r ? r.body : bodyOf(thing), before = stage(body.health);
    // It only breaks down where the others get past it: a wreck stays for as long as Kino looks.
    body.health = Math.max(r && !traffic.passable(thing) ? 1 : 0, Math.round((body.health - amount) * 3) / 3); // in thirds, exactly: what a cab takes
    const now = stage(body.health);
    if (!before && now) { emit("glass", spot.x, spot.y); glass.x = spot.x; glass.y = spot.y; glassMs = GLASS_MS; }
    body.tipped ||= hard;
    if (!body.health && !body.down) { body.down = true; emit("breakdown", thing.x, thing.y); }
    if (!r) { if (!thing.on) body.alarm = ALARM_MS; return; } // on: it is the one Kino drives
    if (r.id >= 0 && (!r.told || now > before)) { r.told = true; tell("car", { id: r.id, x: thing.x, y: thing.y }, "kino"); }
    if (r.id >= 0 && now > before) bill(r.id);
    if (r.state !== IN || thing.speed >= SLOW) return;
    if (r.id < 0) return honk(thing);
    if (!roomFor(thing) || !traffic.halt(thing)) return;
    r.state = CALLED; r.ms = 0;
  }

  // ---- The street around a car
  // Under a car that stands? One that moves is a threat, not a wall.
  const covered = (x, y, own) => !!parked?.at(x, y) || street.some((c) => c !== own && c.placed && c.speed <= SLOW && Math.abs((x - c.x) * c.hx + (y - c.y) * c.hy) < c.vehicle.length / 2 + 5 && Math.abs((y - c.y) * c.hx - (x - c.x) * c.hy) < c.vehicle.width / 2 + 5);

  // The free point by the left door, else by the right one, into `door`; null when both are blocked. Not where Kino stands, if it can be.
  function doorOf({ car }, any = false) {
    const { hx, hy } = car, off = car.vehicle.width / 2 + DOOR, on = car.vehicle.length * ({ heavy: 0.1, moto: 0 }[car.vehicle.kind] ?? -0.2); // behind the open door
    for (let side = 1; side >= -1; side -= 2) {
      door.x = car.x + side * hy * off + hx * on; door.y = car.y - side * hx * off + hy * on;
      if (!shut(door.x, door.y) && !covered(door.x, door.y, car) && (any || Math.hypot(door.x - kx, door.y - ky) > 12)) return door;
    }
    return any ? null : doorOf({ car }, true);
  }

  // Does the straight way from a to b, in the car's own axes, cross a body of 2l x 2w?
  function crosses(a0, b0, a1, b1, l, w) {
    let from = 0, to = 1;
    for (const [p, d, half] of [[a0, a1 - a0, l], [b0, b1 - b0, w]]) {
      if (Math.abs(d) < 1e-6) { if (Math.abs(p) >= half) return false; continue; }
      const t0 = (-half - p) / d, t1 = (half - p) / d;
      from = Math.max(from, Math.min(t0, t1)); to = Math.min(to, Math.max(t0, t1));
    }
    return from < to;
  }
  // Where to walk to get from p to the point t without going through the car: t itself, or the corner on the shortest way.
  function round(p, t, { hx, hy, x, y, vehicle }) {
    const l = vehicle.length / 2 + 5, w = vehicle.width / 2 + 5, a = (q) => (q.x - x) * hx + (q.y - y) * hy, b = (q) => (q.y - y) * hx - (q.x - x) * hy;
    const a0 = a(p), b0 = b(p), a1 = a(t), b1 = b(t);
    aim.x = t.x; aim.y = t.y;
    if (!crosses(a0, b0, a1, b1, l, w)) return aim;
    // From each corner on: straight to t, or along a side to the next one.
    const ca = (k) => (k & 1 ? 1 : -1) * (l + 4), cb = (k) => (k & 2 ? 1 : -1) * (w + 4);
    for (let k = 0; k < 4; k++) rest[k] = crosses(ca(k), cb(k), a1, b1, l, w) ? Infinity : Math.hypot(a1 - ca(k), b1 - cb(k));
    for (let k = 0; k < 8; k++) rest[k & 3] = Math.min(rest[k & 3], rest[k & 3 ^ 1] + 2 * (l + 4), rest[k & 3 ^ 2] + 2 * (w + 4));
    let best = Infinity;
    for (let k = 0; k < 4; k++) {
      const n = Math.hypot(ca(k) - a0, cb(k) - b0), m = n + rest[k];
      if (n < 1 || m >= best || crosses(a0, b0, ca(k), cb(k), l, w)) continue;
      best = m; aim.x = x + ca(k) * hx - cb(k) * hy; aim.y = y + ca(k) * hy + cb(k) * hx;
    }
    return aim;
  }

  // Up to `most` units towards the point q, no nearer than `stop`.
  function walk(p, q, dt, stop = 0) {
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy), step = Math.min(PACE * dt / 1000 * (p.dazed > 0 ? DAZED : 1), d - stop), { x, y } = p;
    if (step <= 0) return;
    citizens.move(p, dx / d * step, dy / d * step, true);
    p.dir = dirIndex(dx, dy);
    walked(p, Math.hypot(p.x - x, p.y - y), dt);
  }

  // How many steps from every cell around to the car's door, over sidewalk and street.
  function wayBack(r) {
    const at = doorOf(r, true) ?? r.car, way = r.way = new Uint16Array(WIDE * WIDE).fill(NO_WAY), queue = [HALF * WIDE + HALF];
    r.c0 = Math.floor(at.x / tile) - HALF; r.r0 = Math.floor(at.y / tile) - HALF;
    way[queue[0]] = 0;
    for (let k = 0; k < queue.length; k++) for (let d = 0; d < 8; d += 2) {
      const c = queue[k] % WIDE + DX[d], n = Math.floor(queue[k] / WIDE) + DY[d], i = n * WIDE + c;
      if (c < 0 || n < 0 || c >= WIDE || n >= WIDE || way[i] !== NO_WAY || shut((r.c0 + c + 0.5) * tile, (r.r0 + n + 0.5) * tile)) continue;
      way[i] = way[queue[k]] + 1; queue.push(i);
    }
  }
  const steps = (r, c, n) => { c -= r.c0; n -= r.r0; return c >= 0 && n >= 0 && c < WIDE && n < WIDE ? r.way[n * WIDE + c] : NO_WAY; };
  // The next cell on it, into `aim`; false where there is none.
  function onward(r, p) {
    const c = Math.floor(p.x / tile), n = Math.floor(p.y / tile);
    let best = steps(r, c, n), to = -1;
    for (let d = 0; d < 8; d++) {
      const v = steps(r, c + DX[d], n + DY[d]);
      if (v < best && (!(d & 1) || (steps(r, c + DX[d], n) < NO_WAY && steps(r, c, n + DY[d]) < NO_WAY))) { best = v; to = d; }
    }
    if (to < 0) return false;
    aim.x = (c + DX[to] + 0.5) * tile; aim.y = (n + DY[to] + 0.5) * tile;
    return true;
  }
  function clear(a, b) {
    const n = Math.ceil(dist(a, b) / (tile / 2));
    for (let i = 1; i < n; i++) if (shut(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n)) return false;
    return true;
  }

  // ---- The driver
  const inView = (q, v) => q.x > v.x - MARGIN && q.x < v.x + v.w + MARGIN && q.y > v.y - MARGIN && q.y < v.y + v.h + MARGIN;
  const spent = (p) => p.energy <= limitOf(p.id, seed);
  const mine = (p) => citizens.held(p) && p.by === OURS;

  function driveOn(r) { r.state = IN; r.sought = r.keen = false; r.ms = r.back = 0; r.body.open = r.body.fallen = r.body.tipped = r.fought = r.pushed = false; r.p = r.way = null; traffic.resume(r.car); }
  function giveUp(r) { if (r.p && mine(r.p)) citizens.release(r.p); r.state = LEFT; r.p = r.way = null; }
  // Out of what is known: whoever is still in it may be anywhere again.
  function forget(r) { cars.delete(r.car); if (r.inside && !fetched(r.id)) citizens.absent(r.id, false); }
  function takes(r) { citizens.hold(r.p, OURS); return mine(r.p); }

  function getOut(r) {
    const at = doorOf(r);
    if (at && r.ms < LOOK_MS && threat(street, at.x, at.y, r.car, tile)) return;
    if (letOut(r, at) || r.ms < 2 * LOOK_MS) return;
    return broken(r) ? giveUp(r) : driveOn(r);
  }
  // Out by that door, to run or to stand up to him; false: there is no room, and they stay in.
  function letOut(r, at) {
    citizens.absent(r.id, false);
    const p = at && citizens.arrive(r.id, at.x, at.y);
    if (!p) { // no room by the doors, or in the streets
      keepIn(r);
      return false;
    }
    r.inside = false; r.body.open = true; r.p = p; r.state = OUT; r.ms = 0; r.pushed = false;
    p.energy = r.energy; p.dir = dirIndex(kx - p.x, ky - p.y);
    r.body.fallen = r.car.vehicle.kind === "moto" && (r.body.tipped || spent(p)); // knocked off it, or in a hurry
    emit("door", p.x, p.y);
    if (spent(p)) {
      citizens.flee(p, kx, ky, FLEE_MS);
      tell("ran_away", p, "kino");
    }
    return true;
  }

  function getIn(r) {
    r.energy = r.p.energy;
    citizens.dismiss(r.p, Infinity);
    r.inside = true;
    emit("door", r.car.x, r.car.y);
    driveOn(r);
  }

  // Not in the streets any more. Drowned, or fetched by an ambulance: nobody comes for the car. Else they are back in it as soon as nobody sees it, or their time is over.
  function lost(r, view) {
    if (r.drowned || broken(r) || fetched(r.id)) return giveUp(r);
    if (r.p) { r.p = null; keepIn(r); }
    if (r.ms >= OUT_MS || !inView(r.car, view)) driveOn(r);
  }

  // Up to him, round the car, and then it is a fight; on guard by the car while he has another.
  function goAfter(r, dt, fight, keen) {
    const { p } = r;
    if (!mine(p) && !takes(r)) return;
    r.keen = keen;
    p.dir = dirIndex(kx - p.x, ky - p.y);
    if (fight.foe) return;
    if ((r.back += dt) > KEEN_MS) { r.fought = true; return; }
    aim.x = kx; aim.y = ky;
    const to = round(p, { x: kx, y: ky }, r.car);
    if (to.x === kx && to.y === ky && dist(p, to) <= NEAR && clear(p, to) && fight.provoke(p)) { r.fought = true; r.back = 0; return; }
    walk(p, to, dt, to.x === kx && to.y === ky ? CLOSE : 0);
  }

  function outside(r, dt, kino, view, fight) {
    const { p, car, keen } = r;
    r.keen = false; // only while they are still coming for him (goAfter)
    r.ms += dt;
    if (p?.id === r.id && p.sink > 0) r.drowned = true;
    if (p?.id !== r.id || r.drowned) return lost(r, view);
    const theirs = citizens.held(p) && p.by !== OURS;
    if (fight.foe === p) r.fought = true;
    if (theirs || p.scared > 0 || p.after > 0) { r.state = OUT; return; } // somebody has them, or fear
    const far = Math.hypot(car.x - kx, car.y - ky) > FAR;
    // Their car was pushed: nothing else matters to them than to get back into it, once they are fit to and it is at rest.
    if (r.state === OUT && r.pushed && !broken(r)) {
      if (p.dazed > 0 || fight.foe === p) return;
      if (!mine(p) && !takes(r)) return;
      if (!settled(car)) return stand(p);
      r.state = BACK; r.back = 0;
      wayBack(r);
    }
    if (r.state === OUT) {
      if (kino.alive && !far && !r.fought && !(p.dazed > 0) && !spent(p) && dist(p, kino) <= SIGHT && r.ms < OUT_MS) return goAfter(r, dt, fight, keen);
      if (broken(r)) return giveUp(r);
      const waits = (kino.alive || kino.wheel) && !far && r.ms < OUT_MS && !(p.dazed > 0);
      if (waits && onRoad(p.x, p.y)) { if (mine(p)) citizens.release(p); return; } // off the street first
      if (!mine(p) && !takes(r)) return;
      if (waits) { p.dir = dirIndex(kx - p.x, ky - p.y); stand(p); return; } // watching him from where they ran to
      r.state = BACK; r.back = 0;
      wayBack(r);
    }
    if (broken(r)) return giveUp(r);
    if (!mine(p) && !takes(r)) return;
    if (!settled(car)) { r.way = null; stand(p); return; } // they wait for it to be at rest
    if (!r.way) wayBack(r);
    r.back += dt;
    const at = doorOf(r, true), seen = inView(p, view) || inView(car, view);
    if (at && dist(p, at) <= AT_DOOR) return getIn(r);
    if (r.back > (seen ? LONG_MS : LONG_MS / 2)) return getIn(r); // better seen to vanish than to hold up the street
    if (at && dist(p, at) <= 3 * tile && clear(p, at)) round(p, at, car);
    else if (!onward(r, p)) return getIn(r);
    if (onRoad(aim.x, aim.y) && !onRoad(p.x, p.y) && threat(street, aim.x, aim.y, car, tile)) return; // they look before they step down
    walk(p, aim, dt);
  }

  // Loose (shove.mjs) or about to stand: is it at rest?
  const settled = (car) => (car.loose ? still(car) : !car.halting);

  function step(r, dt, kino, view, fight) {
    const { car } = r;
    const gone = bodies.get(r.uid) !== r.body;
    const pushed = car.loose || car.halting; // by a crash (shove.mjs): nobody gets out or in until it is at rest
    if (gone || (r.state >= OUT && !car.halted && !pushed)) { // or somebody else has taken it: whoever is out has no car to go back to
      if (r.p && mine(r.p)) citizens.release(r.p);
      r.body.open = r.body.fallen = false;
      return forget(r);
    }
    if (car.loose && (r.state === OUT || r.state === BACK)) r.pushed = true;
    if (r.state === LOOKING && !settled(car)) r.state = CALLED;
    if (r.state === OUT || r.state === BACK) return outside(r, dt, kino, view, fight);
    if (r.state === LEFT) {
      r.jam = jam(r.jam, car, traffic, dt);
      const seen = inView(car, view);
      if (!seen || ((car.fade || tooLong(r.jam, seen)) && fades(car, dt))) { car.fade = 0; traffic.remove(car); bodies.delete(r.uid); forget(r); }
      return;
    }
    if (r.state === IN) return;
    if (!broken(r) && (!(kino.alive || kino.wheel) || Math.hypot(car.x - kx, car.y - ky) > FAR)) return driveOn(r);
    r.ms += dt;
    // A wreck does not find its lane: they get out of it where it lies.
    if (r.state === CALLED) { if (car.halted || (car.loose && broken(r) && still(car))) { r.state = LOOKING; r.ms = 0; } return; }
    if (!r.sought) getOut(r); // else he opens that door himself (haul)
  }

  return {
    events, near, hit, crash,
    /** Can he have the driver of that car of the traffic out? Asked every frame: it makes no record of it. */
    robbable(car) {
      const r = cars.get(car);
      if (!car.placed || car.fade || car.lifted || car.loose || car.reserved || CREWED.has(car.vehicle.id) || (car.speed >= SLOW_MOST && !r?.sought) || !traffic.cars.includes(car) || bodies.get(nameOf(car))?.health === 0) return false;
      return !r || (r.state < OUT && r.inside); // who is in one not hit yet is asked at its door (rob)
    },
    /** He goes for its door: it is told to stop, and its driver waits for him in it. False when it cannot be stopped. */
    rob(car) {
      if (!this.robbable(car)) return false;
      const id = cars.get(car)?.id ?? driverOf(car);
      if (id < 0 || fetched(id)) { toot = car; return false; } // nobody who gets out: it honks, in update()
      if (!traffic.halt(car)) return false; // however many stand already
      const r = recordOf(car);
      r.stopped = r.state === IN;
      if (r.stopped) { r.state = CALLED; r.ms = 0; }
      r.sought = true;
      return true;
    },
    /** He is at the door: the driver is out, now. null: not at rest yet, or no room for them. */
    haul(car) {
      const r = cars.get(car);
      if (!r?.sought || !car.halted || !settled(car) || !letOut(r, doorOf(r))) return null;
      r.sought = false;
      slam = r.p; // update() empties the events first
      r.keen = !spent(r.p);
      return r.keen ? "fights" : "fled";
    },
    /** He has thought better of it: it drives on. */
    unrob(car) {
      const r = cars.get(car);
      if (!r?.sought) return;
      r.sought = false;
      r.ms = 0;
      if (r.stopped && !broken(r)) driveOn(r); // hit before, or a wreck: they get out by themselves
    },
    /** Is who he had out still coming to fight him for it? */
    wants(car) { const r = cars.get(car); return !!r && r.keen && !r.fought; },
    /** A bump at (x, y) that costs it no more than n of its health. */
    bump(thing, x, y, n) { star.x = x; star.y = y; starMs = STAR_MS; if (n) wear(thing, n, false); },
    /** Its alarm goes off: somebody is at its door. */
    alarm(thing) { bodyOf(thing).alarm = ALARM_MS; },
    /** Is there nobody at the wheel of that car of the traffic? */
    empty: (car) => !!cars.get(car)?.body.open,
    /** Has he stopped it, or is its driver out of it? Then nobody else tells it to drive on. */
    holds: (car) => (cars.get(car)?.state ?? IN) !== IN,
    /** Is nobody at the wheel to drive it off: its driver out or gone, or is it a wreck? */
    idle(car) { const r = cars.get(car); return !!r && (r.state >= OUT || broken(r)); },
    /** Is its driver out, and still to be waited for? */
    coming(car) { const r = cars.get(car); return !!r && (r.state === OUT || r.state === BACK) && r.ms < OUT_MS + LONG_MS && !broken(r); },
    broken: (thing) => bodies.get(nameOf(thing))?.health === 0,
    /** Kino drives it from now on: its driver, if it had one, is let go where they are; what it has taken stays on it. */
    take(thing) {
      const r = cars.get(thing), b = bodyOf(thing);
      if (r) {
        if (r.p && mine(r.p)) citizens.release(r.p);
        forget(r);
        if (r.id >= 0 && !r.drowned) { robbed.set(r.id, today()); tell("stole_car", { id: r.id, x: thing.x, y: thing.y }, "kino"); }
      }
      b.open = b.fallen = b.tipped = false; b.car = null; b.day = null; b.alarm = 0;
    },
    get count() { return count; },
    /** Where the last blow landed on metal, for a moment, else null. */
    get star() { return starMs > 0 ? star : null; },
    /** Where the last window cracked, for a moment, else null. */
    get glass() { return glassMs > 0 ? glass : null; },
    /** What a car, or a parked one, looks like: { dents: 0 or 1, smoke: 0 to 2, door: is it open (a bike: is nobody on it), fallen: is the
     *  bike on its side }. Not to be changed; cellFor finds its drawing. */
    look(car) {
      const b = bodies.get(nameOf(car));
      if (!b || (b.day !== null && b.day !== today())) return LOOKS[0];
      const s = stage(b.health);
      return LOOKS[(s ? 12 : 0) + Math.max(0, s - 1) * 4 + (b.open ? 2 : 0) + (b.fallen ? 1 : 0)];
    },
    /** The id of who drives a car that has been hit, or -1. */
    driver: (car) => cars.get(car)?.id ?? -1,
    /** Has Kino taken their car today? Tomorrow they have it back. */
    onFoot: (id) => robbed.get(id) === today(),
    /** Is that person the driver of one of these cars, in it (true) or out in the street (false)? undefined for anybody else. */
    inCar(id) { for (const r of cars.values()) if (r.id === id && (r.inside || r.state !== LEFT)) return r.inside; },
    /** After citizens.update and before fight.update, whose blows land here. kino: { x, y, alive, wheel (he sits in a car) }; view: what the camera shows, { x, y, w, h }. */
    update(dt, kino, view, fight) {
      count = 0; starMs -= dt; glassMs -= dt; honkMs -= dt; kx = kino.x; ky = kino.y;
      if (slam) { emit("door", slam.x, slam.y); slam = null; }
      if (toot) { honk(toot); toot = null; }
      for (const [uid, b] of bodies) if (b.car && (!b.car.placed || b.car.uid !== uid)) bodies.delete(uid); // off the street, or another one
      for (const r of cars.values()) step(r, dt, kino, view, fight);
      for (const b of bodies.values()) {
        if (b.alarm <= 0) continue;
        if (b.alarm === ALARM_MS || Math.floor(b.alarm / BEEP_MS) !== Math.floor((b.alarm - dt) / BEEP_MS)) emit("alarm", b.x, b.y);
        b.alarm -= dt;
      }
    },
  };
}
