// The ambulance (no DOM, no GL): whoever is left without health is fetched, from the call to its doors closing. The driving is emergency.mjs's, the people
// are citizens.mjs's: its crew are citizens taken only while they work, held under a name, moved here and given back, as police.mjs does. One ambulance, one
// patient at a time; the rest are waited for on the ground. Whatever stops it, nobody is left held. With nobody to fetch it waits by the hospital. Times in ms of play, distances in units.
import { BODY } from "./stance.mjs";
import { KIND, walked } from "./citizens.mjs";
import { threat } from "./hit.mjs";
import { dirIndex } from "./walker.mjs";
import { PACE as DRIVE } from "./driving.mjs";

const OURS = "ambulance", ID = "ambulance"; // who holds them; its siren
const SEEN_MS = 1500, WAIT_MS = 90000, ASK_MS = 500; // before somebody calls; on the ground, from the fall on; between two questions to emergency.mjs
const TRIP_MS = 40000, TRIPS = 2, AWAY_MS = 40000; // to get there, and the longest they are on foot; so many times for one patient; to be gone, or it goes as soon as nobody looks
const REACH = 12 * 32, STUCK_MS = 10000, AGAIN_MS = 2000; // on foot from where it stands; without a step; held up, they look for another way
const PACE = 64, LOADED = 42, LIFT_MS = 1000, GAP = 15 * BODY; // u/s: briskly, no run; carrying; from the middle of who is carried to who carries
const LOW = 12, HIGH = LOW + 9 * BODY; // their z on the ground, and in the crew's arms
const DOOR = 9, BACK = 12, CAB = 0.28, ROOM = 44; // out from its side, from its tail; how far ahead of its middle, of its length; kept free behind it
const OUT_MS = 8000, UNSEEN_MS = 8000; // to find a door with room before it and nothing coming; what it takes where nobody sees it
const EDGE = 16, INNER = 48; // of where the streets are: over it they are gone, and so far in they come
const AHEAD = 96, CLEAR_MS = 8000; // one of its own before its nose is waited for
const FAR = 28 * 32, WIDE = 6 * 32; // its siren is heard so far, and quite to one side from there on
const DAY_FROM = 6, DAY_TO = 18, DAYS = [1, 2], NIGHTS = [3, 4];
const HOME_SPEED = 110 * DRIVE, NEAR_HOME = 30 * 32, FAR_HOME = 40 * 32, RETRY_MS = 5000, HOME_MS = 30000; // u/s; Kino from the hospital's door: it comes, it is put away; no room, no way
// It stands so far east of the door, where Carrera 17 lets the others round it; so long with one waiting behind it, and it moves on.
const ASIDE = 7 * 32, JAM_MS = 25000;
const N = 49, HALF = 24, STREET = 2; // the way is looked for in so many cells around; a cell of street costs as two
const NOTHING = [], STEPS = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];

/** citizens, emergency, traffic, people, places: theirs; car: the one of traffic.mjs kept for it; siren: { set, stop } of siren.mjs; hourOf(): of the city's clock; cast(id):
 *  does the mission need them where they are? */
export function createAmbulance({ citizens, emergency, traffic = null, car, places, people, siren, hourOf, cast = () => false, tile = 32 }) {
  const waiting = new Map(); // id -> { id, p, at (the fall), seen, trips, misses }: those without health
  const teams = [null, { id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }], dressed = new Set(), voice = { gain: 0, pan: 0, tone: "wail" }, spot = { x: 0, y: 0 };
  for (const id of places.crews()) { const [role, n] = places.crewOf(id); teams[n][role] = id; }
  // coming | out (to them on foot) | lift | carry | in (back to its doors) | leaving. run: { w, crew: [driver, medic], phase, ms, idle, loaded, stop, line, s, end, way }
  let run = null, now = 0, askMs = 0, able = false, cars = [], view = null, area = null, homeMs = 0, jamMs = 0, sent = false; // sent: it is for the hospital's door
  const door = places.workplaces?.().find((w) => w.kind === "hospital"), bay = door && { x: door.x + ASIDE, y: door.y };

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const inside = (r, q, by = 0) => q.x > r.x + by && q.x < r.x + r.w - by && q.y > r.y + by && q.y < r.y + r.h - by;
  const shut = (x, y) => { const k = citizens.kindAt(x, y); return k === KIND.SOLID || k === KIND.WATER; };
  const covered = (x, y, by = cars) => by.some((c) => c.placed && c.speed <= 5 && Math.abs((x - c.x) * c.hx + (y - c.y) * c.hy) < c.vehicle.length / 2 + 3 && Math.abs((y - c.y) * c.hx - (x - c.x) * c.hy) < c.vehicle.width / 2 + 3);
  const free = (q, by) => !shut(q.x, q.y) && !covered(q.x, q.y, by);
  const ours = (m) => m.p?.id === m.id && m.p.by === OURS && citizens.held(m.p);
  const lying = (w) => w.p.id === w.id && w.p.out > 0, carried = (w) => w.p.id === w.id && w.p.by === OURS && citizens.lifted(w.p);

  // ---- On foot
  // The way from a to b, as points, round those of `by` that stand in the street; null: none. far: how long it is.
  const cost = new Uint16Array(N * N);
  function route(a, b, by = cars) {
    const c0 = Math.floor(b.x / tile) - HALF, r0 = Math.floor(b.y / tile) - HALF, buckets = [[HALF * N + HALF]], from = (Math.floor(a.y / tile) - r0) * N + Math.floor(a.x / tile) - c0;
    if (Math.abs(a.x - b.x) > (HALF - 1) * tile || Math.abs(a.y - b.y) > (HALF - 1) * tile) return null;
    const stood = by.filter((c) => c.placed && c.speed <= 5 && Math.abs(c.x - b.x) < N * tile && Math.abs(c.y - b.y) < N * tile);
    cost.fill(65535); cost[buckets[0][0]] = 0;
    for (let d = 0; d < buckets.length && cost[from] > d; d++) for (const i of buckets[d] ?? []) if (cost[i] === d) for (let n = 0; n < 8; n += 2) {
      const c = i % N + STEPS[n][0], r = Math.floor(i / N) + STEPS[n][1], j = r * N + c, x = (c0 + c + 0.5) * tile, y = (r0 + r + 0.5) * tile;
      if (c < 0 || r < 0 || c >= N || r >= N) continue;
      const next = d + (citizens.kindAt(x, y) === KIND.ROAD ? STREET : 1);
      if (next >= cost[j] || (j !== from && !free({ x, y }, stood))) continue;
      cost[j] = next; (buckets[next] ??= []).push(j);
    }
    if (cost[from] === 65535) return null;
    const path = [];
    let far = 0, last = a;
    const go = (x, y) => { const q = { x, y }; far += dist(last, q); path.push(last = q); };
    for (let i = from; cost[i] > 0;) {
      const c = i % N, r = Math.floor(i / N);
      let best = i;
      for (let n = 0; n < 8; n++) {
        const [dc, dr] = STEPS[n], j = i + dr * N + dc;
        if (c + dc < 0 || r + dr < 0 || c + dc >= N || r + dr >= N || cost[j] >= cost[best]) continue;
        if (!(n & 1) || (cost[i + dc] < 65535 && cost[i + dr * N] < 65535)) best = j; // no corner cut
      }
      if (best === i) return null;
      i = best;
      if (cost[i] > 0) go((c0 + i % N + 0.5) * tile, (r0 + Math.floor(i / N) + 0.5) * tile);
    }
    go(b.x, b.y);
    path.far = far;
    return path;
  }
  // Would a step from p to q take them into the street before a car? Who is before one already does not stop there.
  const coming = (q, own = null) => citizens.kindAt(q.x, q.y) !== KIND.WALK && threat(cars, q.x, q.y, own, tile);
  const danger = (p, q) => {
    const c = Math.floor(q.x / tile), r = Math.floor(q.y / tile);
    return (c !== Math.floor(p.x / tile) || r !== Math.floor(p.y / tile)) && coming(q) && !coming(p);
  };
  function move(p, q, dt) { // to q, on their feet
    const { x, y } = p;
    citizens.move(p, q.x - x, q.y - y, true);
    walked(p, Math.hypot(p.x - x, p.y - y), dt);
  }
  // Along their way, looking before each step into the street. True at its end.
  function follow(m, dt) {
    const { p } = m, { x, y } = p;
    let left = PACE * dt / 1000;
    while (left > 0.01 && m.path?.length) {
      const q = m.path[0], d = dist(p, q);
      if (d < 0.5) { m.path.shift(); continue; }
      if (danger(p, q)) break;
      const by = Math.min(left, d), was = p.x + p.y * 4096;
      p.dir = dirIndex(q.x - p.x, q.y - p.y);
      citizens.move(p, (q.x - p.x) / d * by, (q.y - p.y) / d * by, true);
      if (p.x + p.y * 4096 === was) break;
      left -= by;
    }
    const came = Math.hypot(p.x - x, p.y - y);
    walked(p, came, dt);
    m.idle = came > 0 ? 0 : m.idle + dt;
    if (m.path && !m.path.length) { m.idle = 0; return true; }
    if (Math.floor(m.idle / AGAIN_MS) !== Math.floor((m.idle - dt) / AGAIN_MS)) m.path = route(p, m.to) ?? m.path; // something stands there now
    return false;
  }
  function send(m, to) { m.to = to; m.idle = 0; m.path = route(m.p, to); }

  // ---- Its doors
  const at = (a, b) => ({ x: car.x + a * car.hx - b * car.hy, y: car.y + a * car.hy + b * car.hx }); // a ahead of its middle, b to its right
  const out = () => car.vehicle.width / 2 + DOOR, tail = () => at(-car.vehicle.length / 2 - BACK, 0);
  // Where one of them gets out or in: by their own side, else by the other, else at the back; first where there is pavement. safe: nothing may be coming there.
  function doorOf(m, safe) {
    const own = m.role === "driver" ? -1 : 1, cab = car.vehicle.length * CAB;
    const all = [at(cab, own * out()), at(cab - 18, -own * out()), tail()].filter((q) => free(q) && !(safe && coming(q, car)));
    return all.find((q) => citizens.kindAt(q.x, q.y) === KIND.WALK) ?? all[0] ?? null;
  }

  // While they are out the lane right behind it is kept free, or whoever drives round it would swing over them: to the others something stands there.
  const guarded = { x: 0, y: 0, w: ROOM, h: car.vehicle.width, angle: 0 };
  let guards = false;
  function guard(yes) {
    if (guards === yes || !traffic) return;
    guards = yes;
    if (yes) traffic.giveBack(Object.assign(guarded, at(-car.vehicle.length / 2 - ROOM / 2 - 2, 0), { angle: car.angle })); else traffic.take(guarded);
  }

  // ---- The crew
  const keep = (yes) => { for (const m of run.crew) if (!m.p && !m.lost) citizens.absent(m.id, yes); }; // while they sit in it they are nowhere else
  const ready = (t) => t.driver !== undefined && t.medic !== undefined && citizens.ready(t.driver) && citizens.ready(t.medic);
  function teamNow() { const h = hourOf(); for (const n of h >= DAY_FROM && h < DAY_TO ? DAYS : NIGHTS) if (ready(teams[n])) return teams[n]; return null; }
  function getOut(m, from) {
    citizens.absent(m.id, false);
    const p = citizens.arrive(m.id, from.x, from.y);
    if (!p) return citizens.absent(m.id, true); // the streets are full
    citizens.hold(p, OURS);
    m.p = p; dressed.add(m.id); guard(true);
    p.dir = dirIndex(run.w.p.x - p.x, run.w.p.y - p.y);
  }
  function getIn(m) { citizens.dismiss(m.p, Infinity); m.p = null; m.path = null; }
  // Those who are no longer theirs are let be, where they are, with whoever has them.
  function lose() { let n = 0; for (const m of run.crew) if (m.p && !ours(m)) { m.lost = true; m.p = null; m.path = null; n++; } return n; }

  // ---- The patient
  function admit() { people.admit(run.w.p.id === run.w.id ? run.w.p : run.w); waiting.delete(run.w.id); run.loaded = true; }
  function putDown() { if (carried(run.w)) citizens.drop(run.w.p); }
  // Nearest to Kino first, but one of an ambulance before anybody; whoever it could not be sent to lets others try.
  function pick(kino) {
    let best = null, least = Infinity;
    for (const w of waiting.values()) {
      if (!hopes(w) || now - w.at < SEEN_MS) continue;
      const d = (places.crewOf(w.id) ? 0 : 1e6) + dist(w.p, kino) + w.misses * 400;
      if (d < least) { least = d; best = w; }
    }
    return best;
  }
  const hopes = (w) => w.seen === now && w.trips < TRIPS && now - w.at < WAIT_MS && !cast(w.id);

  function fallen() {
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i);
      if (!(p.out > 0)) { if (waiting.size && waiting.has(p.id) && !citizens.lifted(p)) waiting.delete(p.id); continue; }
      let w = waiting.get(p.id);
      if (!w) waiting.set(p.id, w = { id: p.id, p, at: now, seen: now, trips: 0, misses: 0 });
      w.p = p; w.seen = now;
      if (run?.w === w && run.phase !== "leaving" && run.phase !== "in" ? !run.loaded : able && hopes(w)) citizens.await(p);
    }
    for (const w of waiting.values()) if (now - w.seen > WAIT_MS && run?.w !== w) waiting.delete(w.id); // left behind, and up by now
  }

  // ---- A call
  // Somebody else can be fetched while it stands idle, or is on its way back with nobody in it and both at their seats.
  const idle = () => !run || (run.phase === "leaving" && !run.loaded && run.crew.every((m) => !m.p && !m.lost));
  function call(kino) {
    const w = pick(kino), team = w && (run ? run.team : teamNow());
    if (!team) return;
    // One that waits unseen and not close by is not driven all the way, which takes too long: it is put away first, and called afresh from round the corner.
    if (!run && car.placed && !inside(view, car) && dist(car, w.p) > REACH) { if (emergency.state(car) !== "leaving") emergency.cancel(car); return; }
    sent = false;
    if (!emergency.call(car, w.p.x, w.p.y, view)) { w.misses++; return; }
    if (!run) { run = { team, crew: ["driver", "medic"].map((role) => ({ role, id: team[role], p: null, path: null, to: null, idle: 0, lost: false })) }; keep(true); }
    Object.assign(run, { w, phase: "coming", ms: 0, loaded: false, stop: null, line: null, s: 0, end: 0, way: 1 });
    w.trips++;
  }
  // Nobody needs it: it waits by the hospital's door while Kino is about, as one car more, and is put away when he leaves.
  function home(kino) {
    const d = dist(door, kino), state = emergency.state(car);
    if (d > FAR_HOME) { sent = false; if (state !== "off" && state !== "leaving") emergency.cancel(car); return; }
    if (sent && state !== "coming" && state !== "there") { sent = false; homeMs = HOME_MS; if (state === "near") emergency.cancel(car); } // it cannot stand there, or does not get there
    // A bus or a truck cannot go round it, and now and then nor can a car: it does not stay in their way.
    jamMs = state === "there" && traffic?.waitsFor(car) ? jamMs + ASK_MS : 0;
    if (jamMs >= JAM_MS) { jamMs = 0; sent = false; homeMs = HOME_MS; return emergency.cancel(car); }
    if (state !== "off" || homeMs > 0 || d >= NEAR_HOME || (waiting.size && [...waiting.values()].some(hopes)) || !teamNow()) return;
    sent = emergency.call(car, bay.x, bay.y, view, { speed: HOME_SPEED, calm: true });
    if (!sent) homeMs = RETRY_MS;
  }
  function phase(name) { run.phase = name; run.ms = 0; }
  // Nobody in it needs help any more, or it cannot be given: away with it. quiet: as soon as nobody looks.
  function depart(quiet) {
    guard(false);
    if (quiet) emergency.cancel(car); else emergency.leave(car); phase("leaving");
  }
  // Whatever they were at is over: who lies there is as before, and those of the crew who can go back to its doors.
  function giveUp() { putDown(); back(); }
  function back() {
    phase("in");
    for (const m of run.crew) if (m.p) send(m, m.role === "medic" && run.loaded ? tail() : doorOf(m, false) ?? tail());
  }

  function onItsWay(dt) {
    const state = emergency.state(car), stop = emergency.stop(car);
    if (!lying(run.w) || state === "off" || (run.ms += dt) > TRIP_MS) return depart(true);
    if (stop && stop !== run.stop) { // another place to stand: from there on foot?
      run.stop = stop;
      if (!(route(stop, run.w.p, NOTHING)?.far <= REACH)) return depart(true);
    }
    if (state === "there" || state === "near") phase("out");
  }

  // Where the two of them stand to lift, and the line they carry along: from who walks behind, by the patient, to its tail; and on to one side of it, where who goes
  // before steps out of the way.
  function plan() {
    const { p } = run.w, open = (b) => { const q = at(-car.vehicle.length / 2 - BACK, b); return free(q) ? q : null; };
    const walk = (b) => { const q = at(-car.vehicle.length / 2 - BACK, b); return citizens.kindAt(q.x, q.y) === KIND.WALK; };
    let to = tail(), aside = open(-GAP - 4), other = open(GAP + 4);
    if (!aside || (other && walk(tile) && !walk(-tile))) aside = other;
    if (!free(to) || !aside) { // a car right behind it: by the side, at the back
      const a = -car.vehicle.length / 2 + 8, [q, b] = [1, -1].map((b) => [at(a, b * (out() + 2)), b]).find(([q]) => free(q)) ?? [];
      if (!q) return false;
      to = q; aside = at(a + GAP + 4, b * (out() + 2));
    }
    const path = route(p, to);
    if (!path) return false;
    const line = [{ x: p.x, y: p.y }, ...path].filter((q, i, l) => !i || dist(q, l[i - 1]) > 0.5), next = line[1] ?? aside, d = dist(next, p) || 1, ux = (next.x - p.x) / d, uy = (next.y - p.y) / d;
    let gap = GAP;
    while (gap > 0 && shut(p.x - ux * gap, p.y - uy * gap)) gap--;
    if (gap) line.unshift({ x: p.x - ux * gap, y: p.y - uy * gap });
    run.s = gap; run.end = 0;
    for (let k = 1; k < line.length; k++) run.end += dist(line[k], line[k - 1]);
    line.push(aside);
    run.line = line;
    const [fx, fy] = STEPS[p.dir];
    run.way = fx * ux + fy * uy >= 0 ? 1 : -1; // feet first or head first, whichever turns them less
    return true;
  }
  // The point so far along the line, into `spot`.
  function along(s) {
    const { line } = run;
    let k = 0, d = 0;
    for (; k < line.length - 2 && s > (d = dist(line[k], line[k + 1])); k++) s -= d;
    d = dist(line[k], line[k + 1]) || 1; s = Math.max(0, Math.min(1, s / d));
    spot.x = line[k].x + (line[k + 1].x - line[k].x) * s; spot.y = line[k].y + (line[k + 1].y - line[k].y) * s;
    return spot;
  }

  function onFoot(dt) {
    const { crew, w } = run;
    run.ms += dt;
    if (crew.every((m) => !m.p)) { // still in it
      let far = false;
      for (const m of crew) {
        let from = doorOf(m, true);
        if (!from) continue;
        if (!inside(area, from, INNER)) { // it stands beyond where the streets are: they come from their edge
          const way = route(from, w.p);
          while ((from = way?.shift()) && !inside(area, from, INNER));
          if (!from || inside(view, from)) { far = true; break; }
        }
        getOut(m, from);
      }
      if (far && run.ms > UNSEEN_MS && !inside(view, w.p)) { admit(); return depart(); } // nobody sees them do it
      if (crew.every((m) => !m.p)) { if (run.ms > (far ? 2 * UNSEEN_MS : OUT_MS)) depart(true); return; }
      if (!plan()) return giveUp();
    }
    const late = crew.find((m) => !m.p);
    if (late) { const from = doorOf(late, true); if (from && inside(area, from, INNER)) getOut(late, from); else if (run.ms > OUT_MS) return giveUp(); }
    let there = !late;
    for (const m of crew) {
      if (!m.p) continue;
      if (!m.to) { const { x, y } = along(m.role === "driver" ? run.s + GAP : 0); send(m, { x, y }); }
      if (!follow(m, dt)) there = false;
      else m.p.dir = dirIndex(w.p.x - m.p.x, w.p.y - m.p.y);
      if (m.idle > STUCK_MS) return giveUp();
    }
    if (run.ms > TRIP_MS) return giveUp(); // to and fro before the traffic
    if (there) phase("lift");
  }

  function lift(dt) {
    const { w } = run, was = run.ms;
    run.ms += dt;
    if (was < LIFT_MS / 2 && run.ms >= LIFT_MS / 2 && !citizens.lift(w.p, OURS)) return giveUp();
    if (run.ms < LIFT_MS / 2) return;
    w.p.z = LOW + (HIGH - LOW) * Math.min(1, run.ms / (LIFT_MS / 2) - 1);
    if (run.ms >= LIFT_MS) { phase("carry"); run.idle = 0; }
  }

  function carry(dt) {
    const { w, crew: [first, last] } = run, by = Math.min(LOADED * dt / 1000, run.end - run.s);
    along(run.s + by + GAP);
    // as far ahead as the next cell, so that they stop on the pavement
    const { x, y } = spot, clear = !danger(first.p, along(run.s + by + GAP + tile / 2)) && !shut(x, y);
    run.idle = clear ? 0 : run.idle + dt;
    if (run.idle > STUCK_MS) return dist(w.p, tail()) < 2 * tile ? (admit(), back()) : giveUp();
    if (!clear) return;
    run.s += by;
    move(first.p, along(run.s + GAP), dt); move(last.p, along(run.s - GAP), dt);
    along(run.s); citizens.move(w.p, spot.x - w.p.x, spot.y - w.p.y, true);
    const dx = first.p.x - last.p.x, dy = first.p.y - last.p.y;
    first.p.dir = last.p.dir = dirIndex(dx, dy); w.p.dir = dirIndex(dx * run.way, dy * run.way);
    if (run.s >= run.end - 0.01) { admit(); back(); }
  }

  function boarding(dt) {
    run.ms += dt;
    let busy = false;
    for (const m of run.crew) if (m.p) if (follow(m, dt) || m.idle > STUCK_MS || run.ms > TRIP_MS) getIn(m); else busy = true; // better seen to vanish than to hold up the street
    if (busy) { run.idle = 0; return; }
    // Not over one of its own who was left before it.
    if ((run.idle += dt) < CLEAR_MS) for (const m of run.crew) if (m.lost) { const p = people.find(m.id), a = p && (p.x - car.x) * car.hx + (p.y - car.y) * car.hy; if (p && a > 0 && a < car.vehicle.length / 2 + AHEAD && Math.abs((p.y - car.y) * car.hx - (p.x - car.x) * car.hy) < tile) return; }
    // shortcut: with both of them lost it drives off by itself; one for a driver to be sent for, if that is ever seen
    depart(false);
  }

  function end() {
    guard(false);
    for (const m of run.crew) if (m.p && ours(m)) citizens.release(m.p);
    keep(false);
    run = null;
  }

  // Somebody else has one of them, or they are out of the streets: no more of it.
  function upset() {
    const { w, crew } = run, had = carried(w), up = run.phase === "carry" || (run.phase === "lift" && run.ms >= LIFT_MS / 2), gone = up && w.p.id !== w.id;
    const left = crew.some((m) => m.p && m.p.id !== m.id), edge = crew.some((m) => m.p && ours(m) && !inside(area, m.p, EDGE)) || (had && !inside(area, w.p, EDGE));
    const n = lose();
    if (run.phase === "in") { if (edge) for (const m of crew) if (m.p && !inside(area, m.p, EDGE)) getIn(m); return false; }
    if (!n && !edge && !gone && (up ? had : lying(w))) return false;
    // Out of the streets, while carried or where nobody saw them: in hospital all the same. Near its doors too.
    if (gone || (had && (left || edge || dist(w.p, tail()) < 2 * tile)) || (edge && !inside(view, w.p) && w.p.id === w.id && lying(w))) admit(); else putDown();
    back();
    return true;
  }

  function hear(kino) {
    const wails = run && (run.phase === "coming" || (run.phase === "leaving" && run.loaded)) && car.placed;
    car.siren = !!run && car.placed && !(run.phase === "leaving" && !run.loaded);
    if (!wails) return siren.stop(ID);
    voice.gain = Math.max(0, 1 - dist(car, kino) / FAR); voice.pan = Math.max(-1, Math.min(1, (car.x - kino.x) / WIDE));
    siren.set(ID, voice);
  }

  return {
    /** "off", or what it is at: "coming", "out", "lift", "carry", "in", "leaving". */
    get state() { return run?.phase ?? "off"; },
    /** Do they wear its uniform? From when they get out until they are out of the streets, also if somebody has kept them there. */
    crewOnDuty: (id) => dressed.has(id),
    /** Are they of the crew that is out now, in it or on foot? */
    busy: (id) => !!run && run.crew.some((m) => m.id === id && !m.lost),
    /** After citizens.update and whatever moves people. kino: { x, y }; view: what the camera shows, and a margin; area: where the streets are; cars: all that drive. */
    update(dt, env) {
      now += dt; ({ cars, view, area } = env);
      fallen();
      if ((askMs += dt) >= ASK_MS) {
        askMs = 0;
        for (const id of dressed) if (!people.find(id)) dressed.delete(id);
        if (waiting.size) { able = !!run || !!teamNow(); if (idle()) call(env.kino); }
        homeMs -= ASK_MS;
        if (!run && door) home(env.kino);
      }
      if (run) {
        if (run.phase === "coming") onItsWay(dt);
        else if (emergency.state(car) === "off") { putDown(); end(); } // gone, or somebody has taken it from under them
        else if (run.phase === "leaving") {
          if ((run.ms += dt) > AWAY_MS && run.ms - dt <= AWAY_MS) emergency.cancel(car);
        } else if ((run.phase === "out" && run.crew.every((m) => !m.p)) || !upset()) {
          if (run.phase === "out") { if (lying(run.w)) onFoot(dt); else giveUp(); }
          else if (run.phase === "lift") lift(dt);
          else if (run.phase === "carry") carry(dt);
          else boarding(dt);
        }
      }
      hear(env.kino);
    },
  };
}
