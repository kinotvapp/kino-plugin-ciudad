// Kino gets into a vehicle that stands with nobody at the wheel, and out of it again. Pure. He walks to the door by himself (dx, dy: where to), opens it, and
// driving.mjs has him; a parked one is locked, and its alarm goes off meanwhile.
import { gapTo } from "./hit.mjs";

const REACH = 40, SIDE = 7, AT = 3, WALK_MS = 3000; // to its body; from its side to where he stands at the door; how near to that is there; the longest he walks
const LOCK_MS = 1500, IN_MS = 400;
const CRAWL = 60; // u/s: as fast as he walks: slower than that he can get out
const PUSH = 0.3; // so much of the stick and he thinks better of it
const NONE = 0, TO_DOOR = 1, LOCK = 2, IN = 3;

/** driving: driving.mjs; standing: standing.mjs; traffic, carhits: theirs; me: Kino's box, moved when he gets out; free(x, y): can he stand there? */
export function createTaking({ driving, standing, traffic, carhits, me, free }) {
  let phase = NONE, ms = 0, side = -1, leaving = false; // side: of the vehicle, -1 left
  const mx = () => me.x + me.w / 2, my = () => me.y + me.h / 2, at = { x: 0, y: 0 };
  // The point a ahead of the middle of a vehicle and b to its right.
  const spot = (t, a, b) => { at.x = t.x + a * t.hx - b * t.hy; at.y = t.y + a * t.hy + b * t.hx; return at; };
  const across = (t) => (my() - t.y) * t.hx - (mx() - t.x) * t.hy;
  const open = (t) => t.placed && (t.empty || (t.halted && carhits.empty(t))) && !carhits.broken(t);

  function nearest() {
    let best = null, gap = REACH;
    for (const list of [traffic.cars, standing.list]) for (let k = 0; k < list.length; k++) {
      const t = list[k];
      if (Math.abs(t.x - mx()) > 120 || Math.abs(t.y - my()) > 120 || !open(t)) continue;
      const d = gapTo(t, mx(), my());
      if (d <= gap) { gap = d; best = t; }
    }
    return best;
  }
  function stop() { phase = NONE; api.dx = api.dy = 0; }
  // On the side he is on, or where there is room.
  function begin(t) {
    side = across(t) > 0 ? 1 : -1;
    for (let k = 0; k < 2; k++, side = -side) { spot(t, 0, side * (t.vehicle.width / 2 + SIDE)); if (free(at.x, at.y, t)) { phase = TO_DOOR; ms = 0; api.can = t; return true; } }
    return false;
  }
  function toDoor(t) {
    const b = across(t) * side, out = t.vehicle.width / 2 + SIDE, a = (mx() - t.x) * t.hx + (my() - t.y) * t.hy;
    spot(t, b < out - 2 && Math.abs(a) > AT ? a : 0, side * out); // first past its corner, then along it
    const dx = at.x - mx(), dy = at.y - my(), d = Math.hypot(dx, dy);
    if (d <= AT && Math.abs(a) <= AT + 1) return true;
    api.dx = dx / (d || 1); api.dy = dy / (d || 1);
    return false;
  }
  function drive(t) {
    const { vehicle, x, y, angle, uid } = t;
    carhits.take(t);
    if (t.empty) standing.take(t); else traffic.take(t);
    driving.enter(vehicle, x, y, angle, uid);
    stop();
    api.can = null;
  }
  // Out where there is room: by the doors, along the sides, before and behind.
  function getOut() {
    const { vehicle: v, x, y, angle, uid } = driving, w = v.width / 2 + SIDE + 1, l = v.length / 2;
    for (const [a, b] of [[0, -w], [0, w], [-l * 0.7, -w], [l * 0.7, -w], [-l * 0.7, w], [l * 0.7, w], [l + 9, 0], [-l - 9, 0]]) {
      spot(driving, a, b);
      if (!free(at.x, at.y, driving)) continue;
      me.x = at.x - me.w / 2; me.y = at.y - me.h / 2;
      driving.leave();
      return standing.put(v, x, y, angle, uid);
    }
    return null;
  }

  const api = {
    can: null, dx: 0, dy: 0,
    /** He is on his way in: the stick does not walk him. */
    get busy() { return phase !== NONE; },
    /** The button: into what is there, or out. False when there is neither. */
    press() {
      if (driving.on) { leaving = driving.stopping = true; return true; }
      return phase !== NONE || (!!api.can && begin(api.can));
    },
    /** ready: he is on his feet and has his hands free; push: how far the stick is pushed. What has happened: "locked" (an alarm), "in", "out", "stays" (no
     *  room to get out) or null. */
    update(dt, ready, push) {
      if (driving.on) {
        if (carhits.broken(driving)) { driving.dead = true; leaving = true; }
        if (!leaving || Math.abs(driving.speed) > CRAWL) return null;
        const left = getOut();
        leaving = driving.stopping = false;
        return left ? "out" : "stays";
      }
      if (phase === NONE) { api.can = ready ? nearest() : null; return null; }
      const t = api.can;
      ms += dt;
      if (!ready || push > PUSH || !open(t) || (phase === TO_DOOR && ms > WALK_MS)) { stop(); return null; }
      if (phase === TO_DOOR) {
        if (!toDoor(t)) return null;
        api.dx = api.dy = ms = 0;
        phase = t.parked ? LOCK : IN;
        if (phase === IN) return null;
        carhits.alarm(t);
        return "locked";
      }
      if (ms < (phase === LOCK ? LOCK_MS : IN_MS)) return null;
      if (phase === LOCK) { phase = IN; ms = 0; return null; }
      drive(t);
      return "in";
    },
  };
  return api;
}
