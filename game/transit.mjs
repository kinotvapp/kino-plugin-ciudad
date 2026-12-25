// The big buses on the avenues' busways, by the map's `transit` layer (tools/transit.mjs). Pure; only createTransit allocates.
//
// createTransit({ objects, signals, isCross, vehicle }): objects, the map's; signals, of signals.mjs; isCross(c, r), a crosswalk
// cell; vehicle { length, width, kind }, as long as front, bellows and rear together.
//   lines    [{ name, stops, roof, legs, least, mean }], stops from one portal to the other, one a place; roof: half a portal's length; least: minutes
//            between two buses at any hour; mean: u/s
//   stops    [{ name, x, y, lines, wait }], x, y by the turnstiles or at the kerb; at the kerb each direction has its own, of the same name; wait { x, y, w, h }, where people wait
//   buses    a fixed array: { x, y, angle, hx, hy, placed, speed, vehicle, line, next (the stop it is at or goes to), doors (open),
//            inside (some of it is under a portal's roof) }
//   For whoever rides (game/ride.mjs):
//   openAt(stop, side)  the bus with open doors there that goes on from it, or null; side of the platform: 0 the upper (or left), 1 the other
//   terminal(bus), following(bus)  the stop where its way ends, and the next one it drives to; arriving(bus): it is about to stop there
//   travelMs(from, to, hour)  how long it takes on average between two stops of a line, the wait included
//   hits(car)  is a bus there? No car may be put on the road on one: those that turn off leave a junction where the buses pass
//   starts   how many times it began anew
//   update(dt, clock, hour, things)  ms, the traffic lights' clock after dt, and the hour of the day (game/clock.mjs), which run alike;
//            things: what stands in a bus's way, { x, y, w (length), h (width), angle } each (game/busway.mjs): the buses stop before it
//
// Lights, stops and the bus ahead make a closed formula of the clock too tangled, so this is a small simulation in ticks of the
// lights' clock: how the frames fall changes nothing. A clock set to another time starts it again, WARM ms earlier on an empty road.
import { carOverlaps } from "./hit.mjs";
import { DIR } from "./lanes.mjs";
import { PACE } from "./driving.mjs";

const NOTHING = [], SPACE = 12, HARD = 400; // SPACE: what a bus leaves to a thing in its way; HARD: how it brakes, at most, when there is no room for BRAKE
const TICK = 50, WARM = 300000, H = TICK / 1000, FLEET = 20;
const CRUISE = 170 * PACE, ACCEL = 60, BRAKE = 90, LOOK = 260; // LOOK: from how far a light is judged, more than it takes to stop
const DOORS_MS = 7000, TURN_MS = 6000, BY = 64; // DOORS_MS: at least; BY: a light or a bus this close ahead is waited for at the stop
// LINE: from the nose to the crosswalk. LAG: the last to drive across on their green are gone by then.
const LINE = 4, LAG = 1500;
// MEAN: u/s from portal to portal, stops and lights included (test/transit.test.mjs with KINO_SIM_FULL=1), KERB_MEAN: with the stops at the kerb.
// KERB_LEAST: there a block holds one bus, and passes it on once in a round of its lights, 29 s: more buses than that only queue.
const MEAN = 35, KERB_MEAN = 33, KERB_LEAST = 30, NEAR = 200; // NEAR: it takes 160 to brake
// Minutes from one bus to the next each way, from that hour on. shortcut: the plan asks for 3 or 4 at rush hours, but a game minute is
// a second, and with stops of 7 s and lights of 31 s the avenue clogs at 15: more would need shorter stops, or two at a station.
const EVERY = [[23, 90], [19, 40], [16, 20], [9, 40], [6, 20], [4.5, 40], [0, 90]];
export const headway = (hour) => { for (let i = 0; i < EVERY.length; i++) if (hour >= EVERY[i][0]) return EVERY[i][1]; return EVERY[0][1]; };

// The speed a tick on for a bus at v with d ahead of it, so that it can still stop there.
const speedTo = (v, d) => Math.max(0, Math.min(CRUISE, v + ACCEL * H, BRAKE * (Math.sqrt(H * H / 4 + 2 * Math.max(0, d - v * H / 2) / BRAKE) - H / 2)));
// The same, harder when it is too late for that.
const brakeTo = (v, d) => { const w = speedTo(v, d); return v - w > 1.5 * BRAKE * H ? Math.max(w, v - Math.min(HARD, d > 0 ? v * v / (2 * d) : HARD) * H) : w; };

export function createTransit({ objects, signals, isCross, vehicle, tile = 32 }) {
  const { length, width } = vehicle, GAP = length, has = (o, name) => o.properties.lines.split("|").includes(name);
  const stops = objects.filter((o) => o.type === "stop" && o.properties.kind === "transmikino").map(({ name, x, y, properties: p }) => {
    const [c, r, w, h] = p.wait.split(",").map((n) => n * tile);
    return { name, x, y, lines: p.lines.split("|"), wait: { x: c, y: r, w, h } };
  });
  const middle = (o) => [o.x + o.w / 2, o.y + o.h / 2];

  // One way of a line; side: from the portals' middle to its lane, on the right. All along it is measured from the middle of the portal it starts from, in units; halts and lines: where a nose stops.
  function legOf([ax, ay], [bx, by], places, side) {
    const dir = DIR.findIndex(([x, y]) => x === Math.sign(bx - ax) && y === Math.sign(by - ay)), [hx, hy] = DIR[dir];
    const x0 = ax - hy * side, y0 = ay + hx * side, along = (x, y) => (x - x0) * hx + (y - y0) * hy, end = along(bx, by);
    const halts = places.map(({ stop, at }) => ({ stop, at: along(...at) + length / 2 })).sort((a, b) => a.at - b.at), gates = [];
    // cell by cell: a portal is an even number of them long, so its middle is the edge of one
    const cell = (s) => [Math.floor((x0 + hx * s) / tile), Math.floor((y0 + hy * s) / tile)];
    for (const J of signals.junctions) {
      const cs = J.cells.map((k) => k.c), rs = J.cells.map((k) => k.r), c0 = Math.min(...cs), c1 = Math.max(...cs), r0 = Math.min(...rs), r1 = Math.max(...rs);
      const inside = (s) => { const [c, r] = cell(s); return c >= c0 && c <= c1 && r >= r0 && r <= r1; };
      let from = tile / 2;
      while (from < end && !inside(from)) from += tile;
      if (from >= end) continue;
      let to = from;
      while (inside(to) || isCross(...cell(to))) to += tile;
      while (isCross(...cell(from - tile))) from -= tile;
      gates.push({ J, line: from - tile / 2 - LINE, end: to - tile / 2 });
    }
    return { dir, hx, hy, x0, y0, halts, gates: gates.sort((a, b) => a.line - b.line), slot: -1, due: false };
  }
  const lines = [...new Set(stops.flatMap((s) => s.lines))].map((name) => {
    const mine = objects.filter((o) => ["portal", "station"].includes(o.type) && has(o, name)), ends = mine.filter((o) => o.type === "portal").map(middle);
    // a median serves both ways, a stop at the kerb the one that has it on its right; at a portal there is one stop for all
    const [[ax, ay], [bx, by]] = ends, right = (o, k) => { const [x, y] = middle(o); return k * ((y - ay) * Math.sign(bx - ax) - (x - ax) * Math.sign(by - ay)); };
    const stopOf = (o) => stops.find((s) => s.name === o.name && (o.type === "portal" || (s.x >= o.x && s.x < o.x + o.w && s.y >= o.y && s.y < o.y + o.h)));
    const names = mine.filter((o) => o.type === "portal").map((o) => o.name), placesOf = (k) => mine.filter((o) => o.type === "portal" || (!names.includes(o.name) && right(o, k) >= 0)).map((o) => ({ stop: stopOf(o), at: middle(o) }));
    // close along the platforms, as a car that turns out of the lane beside swings its tail in
    const kerb = mine.some((o) => right(o, 1)), side = tile + (kerb ? 1 : -1) * (tile - width) / 2, legs = [legOf(ends[0], ends[1], placesOf(1), side), legOf(ends[1], ends[0], placesOf(-1), side)];
    const portal = mine.find((o) => o.type === "portal"), roof = Math.max(portal.w, portal.h) / 2;
    return { name, roof, stops: legs[0].halts.map((q) => q.stop), legs, least: kerb ? KERB_LEAST : 0, mean: kerb ? KERB_MEAN : MEAN };
  });

  let things = NOTHING;
  // s, v: nose and speed at the tick, a: until the next; halt, gate: the next stop and the next light it has no leave to pass; wait: ms left at a stop or in the portal
  const buses = lines.flatMap((line) => Array.from({ length: FLEET }, () => ({ x: -1e9, y: -1e9, angle: 0, hx: 1, hy: 0, placed: false, speed: 0, vehicle, line, next: null, doors: false, inside: false, leg: 0, s: 0, v: 0, a: 0, halt: 0, gate: 0, wait: 0 })));

  function ahead(b) {
    let best = null;
    for (let i = 0; i < buses.length; i++) { const o = buses[i]; if (o !== b && o.placed && o.line === b.line && o.leg === b.leg && o.s >= b.s && (!best || o.s < best.s)) best = o; }
    return best;
  }
  // Where a nose has to stop for the nearest thing in a leg's lane that is not all behind s; Infinity: nothing is.
  function before(leg, s) {
    let at = Infinity;
    for (let i = 0; i < things.length; i++) {
      const o = things[i], dx = o.x - leg.x0, dy = o.y - leg.y0, sin = Math.sin(o.angle), cos = Math.cos(o.angle);
      const along = Math.abs(sin * leg.hx - cos * leg.hy), across = Math.abs(sin * leg.hy + cos * leg.hx), reach = (o.w * along + o.h * across) / 2;
      const s0 = dx * leg.hx + dy * leg.hy;
      if (Math.abs(dy * leg.hx - dx * leg.hy) < (o.w * across + o.h * along + width) / 2 && s0 + reach > s) at = Math.min(at, s0 - reach - SPACE);
    }
    return at;
  }
  // May it drive through the junction of gate g? Only if it finds the light green (for LAG already), is out again, tail and all, before the
  // light is red, and there is room behind the bus ahead now.
  function leave(b, leg, g, front, t) {
    const { J, line, end } = leg.gates[g];
    if (front && front.s - length - GAP < end + length) return false;
    const thing = before(leg, b.s);
    if (thing < end + length) return false;
    const goal = Math.min(thing, leg.halts[b.halt].at, g + 1 < leg.gates.length ? leg.gates[g + 1].line : Infinity);
    let s = b.s, v = b.v, into = s >= line ? t : -1;
    for (let k = 1; k < 600; k++) {
      const w = speedTo(v, goal - s);
      s += (v + w) / 2 * H; v = w;
      if (into < 0 && s >= line) {
        into = t + k * TICK;
        if (signals.greenAt(J, leg.dir, into) !== 0) return false;
      }
      if (s >= end + length || goal - s < 0.5) return signals.greenAt(J, leg.dir, into) === 0 && signals.greenAt(J, leg.dir, into - LAG) === 0 && signals.greenAt(J, leg.dir, t + k * TICK) < 2;
    }
    return false;
  }

  // Would it only roll on to a red light by the stop, to the bus ahead or to a thing in its way? Then it keeps its doors open: who sees it stand there can get on.
  function held(b, leg, t) {
    const front = ahead(b), gate = leg.gates[b.gate];
    return (!!front && front.s - length - GAP - b.s < BY) || before(leg, b.s) - b.s < BY || (!!gate && gate.line - b.s < BY && !leave(b, leg, b.gate, front, t));
  }

  function tick(t, hour) {
    for (let i = 0; i < buses.length; i++) {
      const b = buses[i];
      if (b.placed) { b.s += b.v * H + b.a * H * H / 2; b.v += b.a * H; }
    }
    const minute = Math.floor(hour * 60 + 1e-6);
    for (let l = 0; l < lines.length; l++) for (let d = 0; d < 2; d++) {
      const leg = lines[l].legs[d], every = Math.max(headway(minute / 60), lines[l].least), slot = Math.floor((minute + d * every / 2) / every);
      if (slot !== leg.slot) { leg.due = leg.slot >= 0; leg.slot = slot; }
    }
    for (let i = 0; i < buses.length; i++) {
      const b = buses[i], leg = b.line.legs[b.leg];
      if (!b.placed) { // in the portal, out of sight
        if (b.wait > 0) b.wait -= TICK;
        else if (leg.due) {
          b.s = length / 2;
          const front = ahead(b);
          if ((front && front.s - length - GAP < b.s) || before(leg, b.s - length) < b.s) continue;
          leg.due = false;
          b.gate = 0; b.wait = DOORS_MS; b.placed = b.doors = true;
        }
        continue;
      }
      if (b.wait > 0) {
        b.wait -= TICK;
        if (b.wait > 0) continue;
        b.halt++;
        if (b.halt === leg.halts.length) { b.placed = b.doors = false; b.leg = 1 - b.leg; b.wait = TURN_MS; b.s = length / 2; b.halt = 0; continue; }
        if (held(b, leg, t)) { b.halt--; b.wait = TICK; continue; }
        b.doors = false;
      }
      const front = ahead(b), stop = leg.halts[b.halt].at, thing = before(leg, b.s);
      if (stop - b.s < 0.5 && b.v < 5) { b.s = stop; b.v = b.a = 0; b.wait = DOORS_MS; b.doors = true; continue; }
      let goal = Math.min(stop, thing, front ? front.s - length - GAP : Infinity);
      if (thing < stop && b.gate && b.s < leg.gates[b.gate - 1].line) b.gate--; // it was let through a light that may be red by the time it gets there
      if (b.gate < leg.gates.length && leg.gates[b.gate].line < goal) {
        if (leg.gates[b.gate].line - b.s < LOOK && leave(b, leg, b.gate, front, t)) b.gate++;
        else goal = leg.gates[b.gate].line;
      }
      b.a = (brakeTo(b.v, goal - b.s) - b.v) / H;
    }
  }

  const haltsOf = (b) => b.line.legs[b.leg].halts, terminal = (b) => haltsOf(b)[haltsOf(b).length - 1].stop;
  const following = (b) => haltsOf(b)[b.doors && b.next !== terminal(b) ? b.halt + 1 : b.halt].stop;
  const arriving = (b) => !b.doors && haltsOf(b)[b.halt].at - b.s < NEAR;
  function openAt(stop, side) {
    for (let i = 0; i < buses.length; i++) {
      const b = buses[i];
      if (b.placed && b.doors && b.next === stop && terminal(b) !== stop && ((b.hx ? b.y - stop.y : b.x - stop.x) > 0) === (side === 1)) return b;
    }
    return null;
  }
  function travelMs(from, to, hour) {
    const { legs: [{ halts }], least, mean } = lines.find((l) => from.lines.includes(l.name) && to.lines.includes(l.name)), at = ({ name }) => halts.find((q) => q.stop.name === name).at;
    return Math.max(headway(hour), least) * 1000 / 2 + Math.abs(at(to) - at(from)) / mean * 1000; // a game minute is a second
  }

  const body = { x: 0, y: 0, w: 0, h: 0 };
  function hits(car) {
    for (let i = 0; i < buses.length; i++) {
      const b = buses[i];
      if (!b.placed) continue;
      body.w = b.hx ? length : width; body.h = b.hx ? width : length; body.x = b.x - body.w / 2; body.y = b.y - body.h / 2;
      if (carOverlaps(car, body)) return true;
    }
    return false;
  }

  let last = -1, n = 0, starts = 0; // the clock at the last update, the last tick done
  function start(clock) {
    starts++;
    n = Math.floor((clock - WARM) / TICK);
    for (let i = 0; i < buses.length; i++) { const b = buses[i]; b.placed = b.doors = false; b.leg = i % 2; b.wait = b.v = b.a = b.halt = 0; b.s = length / 2; }
    for (let l = 0; l < lines.length; l++) for (let d = 0; d < 2; d++) { lines[l].legs[d].slot = -1; lines[l].legs[d].due = false; }
  }
  function update(dt, clock, hour, inTheWay = NOTHING) {
    things = inTheWay;
    if (last < 0 || Math.abs(clock - dt - last) > 1) start(clock);
    last = clock;
    while ((n + 1) * TICK <= clock) { n++; tick(n * TICK, (((hour - (clock - n * TICK) / 60000) % 24) + 24) % 24); }
    const r = clock / 1000 - n * H;
    for (let i = 0; i < buses.length; i++) {
      const b = buses[i], leg = b.line.legs[b.leg];
      b.next = leg.halts[b.halt].stop;
      b.speed = b.placed ? Math.max(0, b.v + b.a * r) : 0;
      const c = b.s + b.v * r + b.a * r * r / 2 - length / 2;
      b.inside = Math.min(c, leg.halts[leg.halts.length - 1].at - length / 2 - c) < b.line.roof + length / 2;
      b.hx = leg.hx; b.hy = leg.hy; b.angle = leg.dir * Math.PI / 2;
      b.x = leg.x0 + leg.hx * c; b.y = leg.y0 + leg.hy * c;
    }
  }
  return { lines, stops, buses, update, openAt, terminal, following, arriving, travelMs, hits, get starts() { return starts; } };
}
