// Who takes which line, and how they get in and out, on the real map with the real buses.
import test from "node:test";
import assert from "node:assert/strict";
import { createRiders } from "../game/riders.mjs";
import { realTransit } from "./kerb.mjs";
import { loadMap } from "../tools/settle_people.mjs";

const T = 32, map = await loadMap(), transit = realTransit(map), riders = createRiders({ transit }), at = (c, r) => ({ x: c * T + 16, y: r * T + 16 });
const names = (r) => [r.line.name, r.on.name, r.off.name];

test("from near one stop to near another, and back on the other side of the avenue", () => {
  const { there, back } = riders.commute(at(320, 100), at(280, 120));
  assert.deepEqual([names(there), names(back)], [["B", "Portal Sur", "Caracas - Calle 13"], ["B", "Caracas - Calle 13", "Portal Sur"]]);
  assert.notEqual(there.leg, back.leg);
  assert.notEqual(there.off, back.on, "the two sides of the avenue have a stop each");
  assert.ok(there.min > 35 && there.min < 70 && Math.abs(there.min - back.min) < 4 && !there.out, `${there.min} minutes`);
});

test("not for a short way, nor when the stops are too far, nor when they would walk further than they ride", () => {
  assert.equal(riders.commute(at(280, 100), at(284, 120)), null);
  assert.equal(riders.commute(at(320, 100), at(280, 190)), null);
  assert.equal(riders.commute(at(300, 60), at(250, 60)), null);
  assert.equal(riders.commute(at(331, 215), null), null, "three hours to the other end of Carrera 30 to leave town");
});

test("out of town by a portal: in the bus to its end, and from its beginning in the evening", () => {
  const { there, back } = riders.commute(at(270, 100), null), { halts } = there.line.legs[there.leg];
  assert.ok(there.out && back.out && there.off === halts.at(-1).stop && back.on === back.line.legs[back.leg].halts[0].stop);
  assert.equal(there.on.name, "Caracas - Calle 13");
});

test("a bus with open doors at their stop on their way is theirs; it opens at the other stop later, and never is anybody else's", () => {
  const { there } = riders.commute(at(320, 100), at(230, 100)); // from Portal Sur to Calle 16
  assert.equal(there.off.name, "Caracas - Calle 16");
  let clock = 1000, hour = 7, bus = null, out = 0;
  transit.update(0, clock, hour);
  const step = () => { clock += 50; hour += 50 / 60000; transit.update(50, clock, hour); };
  for (let k = 0; k < 4000 && !bus; k++) { step(); bus = riders.openFor(there); }
  assert.ok(bus && bus.next === there.on && bus.doors);
  const spot = riders.spots(there.on)[0], door = riders.door(bus, there.on, spot.x, spot.y);
  assert.ok(Math.abs(door.x - bus.x) <= 103 && Math.abs(door.y - bus.y) < bus.vehicle.width / 2 && Math.sign(door.y - bus.y) === Math.sign(there.on.y - bus.y), "not on the platform's side of the bus");
  assert.ok(Math.hypot(door.x - spot.x, door.y - spot.y) < 110);
  for (let k = 0; k < 6000 && !riders.openAt(there, bus); k++) { step(); assert.ok(!riders.gone(there, bus)); out++; }
  assert.ok(riders.openAt(there, bus) && Math.abs(out * 50 / 1000 - there.min) < 60, `${out * 50 / 1000} s for ${there.min}`);
  for (let k = 0; k < 6000 && !riders.gone(there, bus); k++) step();
  assert.ok(riders.gone(there, bus), "still theirs after the end of the line");
});

test("one platform for both ways (Carrera 30): the bus that goes the other way is not theirs", () => {
  const line = transit.lines.find((l) => l.name === "K"), [there, back] = [0, 1].map((leg) => ({ line, leg, halts: line.legs[leg].halts })), stop = there.halts.slice(1, -1).map((h) => h.stop).find((s) => back.halts.slice(1, -1).some((h) => h.stop === s));
  assert.ok(stop, "no stop of the line serves both ways");
  const rides = [there, back].map(({ leg, halts }) => ({ line, leg, on: stop, off: halts.at(-1).stop })), seen = [0, 0];
  let clock = 1000, hour = 7;
  for (let k = 0; k < 40000 && !(seen[0] && seen[1]); k++) {
    clock += 50; hour += 50 / 60000; transit.update(50, clock, hour);
    for (const b of transit.buses) if (b.placed && b.line === line && b.doors && b.next === stop) { seen[b.leg]++; assert.equal(riders.openFor(rides[1 - b.leg])?.leg ?? 1 - b.leg, 1 - b.leg, "into the bus that goes the other way"); assert.ok(riders.gone(rides[1 - b.leg], b)); }
  }
  assert.ok(seen[0] && seen[1], `${seen}`);
});

test("they fill a stop from the end away from the way in", () => {
  for (const stop of transit.stops) {
    const list = riders.spots(stop), off = (p) => Math.abs(p.x - stop.x) + Math.abs(p.y - stop.y);
    assert.ok(list.length >= 6 && off(list[0]) >= off(list.at(-1)));
  }
});
