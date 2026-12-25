// Kino gets into a vehicle that stands with nobody at the wheel, and out of it again. Pure. He walks to the door by himself (dx, dy: where to), opens it, and
// driving.mjs has him; a parked one is locked, and its alarm goes off meanwhile. One with its driver in he has them out of first, a police car its officers.
import { gapTo } from "./hit.mjs";

const REACH = 40, SIDE = 7, AT = 3, WALK_MS = 1500, AFTER_MS = 500; // to its body; from its side to where he stands at the door; how near to that is there; the longest he runs for it; one that rolls on that long brakes where it is
const LOCK_MS = 300, IN_MS = 150, HAUL_MS = 2000; // short, or the button seems not to have worked (owner); HAUL: the longest he waits at the door for the driver to be out
const CRAWL = 60; // u/s: as fast as he walks: slower than that he can get out
const PUSH = 0.3; // so much of the stick and he thinks better of it
const WAY = 24, STRIDE = 8, SHUT_MS = 3000; // he can get away if he can walk so many strides; so long shut in by a wreck and it is gone
const POST = 16; // so far from the middle of its side there is room past a post
const NONE = 0, TO_DOOR = 1, LOCK = 2, IN = 3, HAUL = 4;

const NOBODYS = { empty: () => false, crewed: () => false, idle: () => true, taken() {}, raid: () => false }; // a city with no police
const isPolice = (t) => t.vehicle.id === "police" || t.vehicle.id === "patrol";

/** driving: driving.mjs; standing: standing.mjs; traffic, carhits, patrol: theirs; still(car): has a pushed one (shove.mjs) come to rest? me: Kino's box, moved when he gets out; free(x, y): can he stand there? */
export function createTaking({ driving, standing, traffic, carhits, me, free, patrol = NOBODYS, still = () => false }) {
  let phase = NONE, ms = 0, side = -1, along = 0, leaving = false, shut = 0, robbing = false, raiding = false, halted = false, armed = false; // armed: the stick has been let go of since the touch; robbing: its driver is still in it; raiding: its officers are; halted: this has told it to stand; side: of the vehicle, -1 left; along: how far ahead of its middle he gets in; shut: for how long he has been by a wreck
  const driven = new Set(); // the uids of those he has driven
  const mx = () => me.x + me.w / 2, my = () => me.y + me.h / 2, at = { x: 0, y: 0 };
  // The point a ahead of the middle of a vehicle and b to its right.
  const spot = (t, a, b) => { at.x = t.x + a * t.hx - b * t.hy; at.y = t.y + a * t.hy + b * t.hx; return at; };
  const ahead = (t) => (mx() - t.x) * t.hx + (my() - t.y) * t.hy;
  const across = (t) => (my() - t.y) * t.hx - (mx() - t.x) * t.hy;
  const open = (t) => t.placed && !t.fade && !t.lifted && (t.empty || patrol.empty(t) || ((t.halted || (t.loose && still(t))) && carhits.empty(t))) && !carhits.broken(t) && !carhits.wants(t);
  // A police car of the traffic with its officers in, nearly standing (or told to by this).
  const manned = (t) => patrol.crewed(t) && !t.fade && !t.lifted && !t.loose && (t.speed < 25 || (raiding && t === api.can)) && !carhits.broken(t);

  function nearest() {
    let best = null, gap = REACH;
    for (const list of [traffic.cars, standing.list]) for (let k = 0; k < list.length; k++) {
      const t = list[k];
      if (Math.abs(t.x - mx()) > 120 || Math.abs(t.y - my()) > 120 || !(open(t) || manned(t) || carhits.robbable(t))) continue;
      const d = gapTo(t, mx(), my());
      if (d <= gap && door(t)) { gap = d; best = t; }
    }
    return best;
  }
  // Can he walk away from there, or is it a dead end?
  function leads(x, y, own) {
    const seen = new Set([0]), todo = [[0, 0]];
    for (const [i, j] of todo) {
      if (Math.abs(i) + Math.abs(j) >= WAY) return true;
      for (const [u, v] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (!seen.has(u * 100 + v) && free(x + u * STRIDE, y + v * STRIDE, own)) { seen.add(u * 100 + v); todo.push([u, v]); }
    }
    return false;
  }
  const isWreck = (t) => !t.parked && Math.abs(t.x - mx()) < 120 && Math.abs(t.y - my()) < 120 && carhits.broken(t);
  function stop() {
    if (robbing) carhits.unrob(api.can);
    if (halted && patrol.idle(api.can)) traffic.resume(api.can);
    robbing = raiding = halted = false; phase = NONE; api.dx = api.dy = 0;
  }
  const room = (t, a, s) => { spot(t, a, s * (t.vehicle.width / 2 + SIDE)); return free(at.x, at.y, t); };
  // The side with room to stand at its door, that which he is on first; 0: neither. With a post at the door he gets in from beside it: the other side is
  // only for who stands before or behind the car, or he would walk into it.
  function door(t) {
    const a = ahead(t), own = across(t) > 0 ? 1 : -1;
    along = 0;
    if (room(t, 0, own)) return own;
    if (Math.abs(a) >= t.vehicle.length / 2) return room(t, 0, -own) ? -own : 0;
    for (let k = 0; k < 3; k++) { along = k === 0 ? a : k === 1 ? POST : -POST; if (room(t, along, own)) return own; }
    return 0;
  }
  function begin(t) {
    side = door(t);
    if (!side) return false;
    if (!open(t) && patrol.crewed(t)) {
      const told = !t.halted && !t.halting;
      if (!traffic.halt(t)) return false;
      raiding = true; halted = told;
    } else if (!open(t)) { if (!carhits.rob(t)) return false; robbing = true; }
    phase = TO_DOOR; ms = 0; api.can = t; armed = false;
    return true;
  }
  function toDoor(t) {
    const b = across(t) * side, out = t.vehicle.width / 2 + SIDE, a = ahead(t), off = Math.abs(a - along);
    spot(t, b < out - 2 && off > AT ? a : along, side * out); // first past its corner, then along it
    const dx = at.x - mx(), dy = at.y - my(), d = Math.hypot(dx, dy);
    if (d <= AT && off <= AT + 1) return true;
    api.dx = dx / (d || 1); api.dy = dy / (d || 1);
    return false;
  }
  function drive(t) {
    const { vehicle, x, y, angle, uid } = t;
    carhits.take(t);
    if (t.empty) standing.take(t); else traffic.take(t);
    api.patrolCar = isPolice(t) && !driven.has(uid);
    patrol.taken(t);
    driving.enter(vehicle, x, y, angle, uid);
    driven.add(uid);
    stop();
    api.can = null;
  }
  // Out where there is room and he can get away: by the doors, along the sides, before and behind; else where there is room. Without any, a wreck is gone.
  function getOut() {
    const { vehicle: v, x, y, angle, uid } = driving, w = v.width / 2 + SIDE + 1, l = v.length / 2;
    const spots = [[0, -w], [0, w], [-l * 0.7, -w], [l * 0.7, -w], [-l * 0.7, w], [l * 0.7, w], [l + 9, 0], [-l - 9, 0]].map(([a, b]) => ({ ...spot(driving, a, b) })).filter((p) => free(p.x, p.y, driving));
    const to = spots.find((p) => leads(p.x, p.y, driving)) ?? spots[0];
    if (!to && !carhits.broken(driving)) return false;
    me.x = (to ?? driving).x - me.w / 2; me.y = (to ?? driving).y - me.h / 2;
    driving.leave();
    if (to) standing.put(v, x, y, angle, uid);
    return true;
  }

  const api = {
    can: null, dx: 0, dy: 0,
    /** At "in": is it a police car that he had not driven before? */
    patrolCar: false,
    /** Of `can`: "rob", its driver is in it; "own", one he has driven before; else null. */
    get kind() { const t = api.can; return !t ? null : driven.has(t.uid) ? "own" : open(t) ? null : "rob"; },
    /** Whatever he was at by the door of a car is over (he was caught). */
    stop() { stop(); api.can = null; },
    /** He is on his way in: the stick does not walk him. */
    get busy() { return phase !== NONE; },
    /** The button: into what is there, or out. False when there is neither. */
    press() {
      if (driving.on) { leaving = driving.stopping = true; return true; }
      return phase !== NONE || (!!api.can && begin(api.can));
    },
    /** ready: he is on his feet and has his hands free; push: how far the stick is pushed. What has happened: "locked" (an alarm), "in", "out", "stays" (no
     *  room to get out), "fight" (the driver or the officers are out and want one), "honk" (no officer to get out) or null. */
    update(dt, ready, push) {
      if (driving.on) {
        if (carhits.broken(driving)) { driving.dead = true; leaving = true; }
        if (!leaving || Math.abs(driving.speed) > CRAWL) return null;
        const left = getOut();
        leaving = driving.stopping = false;
        return left ? "out" : "stays";
      }
      leaving = false; // or it is the lake that he got out into
      if (phase === NONE) {
        api.can = ready ? nearest() : null;
        const t = standing.list.find(isWreck);
        if (!t) shut = 0;
        else if ((shut += dt) > SHUT_MS) { shut = 0; if (!leads(mx(), my(), t)) standing.take(t); }
        return null;
      }
      const t = api.can;
      ms += dt;
      if (push <= PUSH) armed = true; // a thumb still running him there says nothing yet
      if (!ready || (armed && push > PUSH) || !(raiding ? manned(t) : robbing ? carhits.robbable(t) : open(t)) || (phase === TO_DOOR && ms > WALK_MS)) { stop(); return null; }
      if (phase === TO_DOOR) {
        if (!toDoor(t)) { if (ms > AFTER_MS && (robbing || raiding) && !t.halted) traffic.halt(t, true); return null; }
        api.dx = api.dy = ms = 0;
        phase = robbing || raiding ? HAUL : t.parked || t.locked ? LOCK : IN;
        if (phase === HAUL && !t.halted) traffic.halt(t, true); // no looking for a place out of the way with him at its door
        if (phase !== LOCK) return null;
        carhits.alarm(t);
        return "locked";
      }
      if (phase === HAUL && raiding) {
        if (!t.halted) { if (ms > HAUL_MS) stop(); return null; }
        const out = patrol.raid(t);
        stop(); // with them out it is the police's, and stays
        return out ? "fight" : "honk";
      }
      if (phase === HAUL) {
        const how = carhits.haul(t);
        if (!how) { if (ms > HAUL_MS) stop(); return null; }
        robbing = false; // the driver is out: there is nothing to take back
        if (how === "fled") { phase = IN; ms = 0; return null; }
        stop();
        return "fight";
      }
      if (ms < (phase === LOCK ? LOCK_MS : IN_MS)) return null;
      if (phase === LOCK) { phase = IN; ms = 0; return null; }
      drive(t);
      return "in";
    },
  };
  return api;
}
