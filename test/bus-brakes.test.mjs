// The big buses and what is in their way (game/transit.mjs with the things of game/busway.mjs), on both lines of the map that ships.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PACE } from "../game/driving.mjs";
import { carOverlaps } from "../game/hit.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTransit } from "../game/transit.mjs";

const L = 205, STEP = 50, CAR = { length: 48, width: 24 };
const map = await loadTiled("city.tmj", { loadJson: async (u) => JSON.parse(readFileSync(new URL(`../game/assets/${u.split("/").pop()}`, import.meta.url))), loadImage: async () => null });
const isCross = (c, r) => map.tileAt("ground", c, r)?.id === 3, signals = buildSignals(buildLanes(map.cols, map.rows, laneRoad(map), busways(map)), map.cols, map.rows, isCross);
const fleet = () => createTransit({ objects: map.objects, signals, isCross, vehicle: { length: L, width: 28, kind: "heavy" } });

// One way of a line with things on it. step() checks what must always hold; on: the buses that drive that way.
function play(name, way, from = 0) {
  const tr = fleet(), leg = tr.lines.find((l) => l.name === name).legs[way], things = [], was = new Map();
  let clock = 100000 + from;
  tr.update(0, clock, 12);
  const g = {
    tr, leg, things, on: () => tr.buses.filter((b) => b.placed && b.line.name === name && b.leg === way), clock: () => clock,
    nose: (b) => (b.x - leg.x0) * leg.hx + (b.y - leg.y0) * leg.hy + L / 2,
    put: (s, o = {}) => ({ x: leg.x0 + leg.hx * s, y: leg.y0 + leg.hy * s, w: CAR.length, h: CAR.width, angle: leg.dir * Math.PI / 2, ...o }),
    step() {
      clock += STEP; tr.update(STEP, clock, 12 + (clock - 100000) / 60000 % 6, things);
      const on = g.on();
      for (const b of on) {
        const s = g.nose(b), old = was.get(b);
        for (const o of things) assert.ok(!carOverlaps({ x: o.x, y: o.y, hx: Math.sin(o.angle), hy: -Math.cos(o.angle), vehicle: { length: o.w, width: o.h } }, { x: b.x - L / 2, y: b.y - 14, w: L, h: 28 }), `on a thing at ${o.x / 32}`);
        for (const q of on) if (q !== b) assert.ok(Math.abs(g.nose(q) - s) >= L - 0.5, "one bus in another");
        if (old) {
          assert.ok(s >= old.s - 1e-6, "backwards");
          assert.ok(old.v - b.speed <= 21, `brakes from ${old.v} to ${b.speed}`);
          for (const { J, line } of leg.gates) if (old.s < line - 0.5 && s >= line + 0.5) assert.equal(signals.greenAt(J, leg.dir, clock), 0, "over the line, and it is not green");
        }
      }
      was.clear();
      for (const b of on) was.set(b, { s: g.nose(b), v: b.speed });
    },
    // the nearest nose behind s
    behind: (s) => Math.min(...g.on().map((b) => s - g.nose(b)).filter((d) => d > -L - 40)),
    // is there no bus over s, nor just past it?
    free: (s) => g.on().every((b) => g.nose(b) < s || g.nose(b) - L > s + 40),
  };
  return g;
}
const WAYS = [["K", 0], ["K", 1], ["B", 0], ["B", 1]];

for (const [name, way] of WAYS) test(`a car left on the busway for a minute: the buses stop a little before it, queue, and go on when it is gone (line ${name}, way ${way})`, () => {
  const { leg: { gates, halts } } = play(name, way), spots = [halts[1].at + 90, halts[1].at - 60, gates[1].line + 60, gates[2].line - 30, (gates[2].end + gates[3].line) / 2, halts[0].at + 60, gates[3].line - 30, gates[4].line - 30];
  let stopped = 0, queued = 0;
  spots.forEach((s, k) => {
    const g = play(name, way, k * 7000), thing = g.put(s, { angle: k % 2 ? 0.4 : g.leg.dir * Math.PI / 2 }); // some stand askew
    for (let i = 0; i < 4000 && g.behind(s) < 160; i++) g.step(); // the car comes when no bus is about to pass
    g.things.push(thing);
    let near = Infinity;
    for (let i = 0; i < 60000 / STEP; i++) { g.step(); for (const b of g.on()) if (g.nose(b) < s && b.speed === 0) near = Math.min(near, s - g.nose(b)); }
    const left = near - (k % 2 ? 24 * Math.sin(0.4) + 12 * Math.cos(0.4) : 24); // more: a light or a stop held it before
    assert.ok(left > 11, `${left} before it`);
    if (left < 13) stopped++;
    if (g.on().filter((b) => g.nose(b) < s).length > 1) queued++;
    g.things.length = 0;
    const waiting = g.on().filter((b) => g.nose(b) < s && s - g.nose(b) < 500).at(0);
    if (waiting) { const at = g.nose(waiting); for (let i = 0; i < 90000 / STEP && waiting.placed && g.nose(waiting) < at + L; i++) g.step(); assert.ok(!waiting.placed || g.nose(waiting) >= at + L, "stays though the way is free"); }
  });
  assert.ok(stopped && queued, `${stopped} ${queued}`);
});

for (const [name, way] of WAYS) test(`Kino's car goes slowly ahead of a bus, and a bus lets him cross on foot (line ${name}, way ${way})`, () => {
  const g = play(name, way), { leg } = g, end = leg.halts.at(-1).at + 400, ahead = (b) => b.speed > 100 && g.nose(b) < end / 2 && g.free(g.nose(b) + 200);
  for (let i = 0; i < 4000 && !g.on().some((b) => ahead(b)); i++) g.step();
  const bus = g.on().find((b) => ahead(b));
  let s = g.nose(bus) + 200, close = Infinity;
  g.things.push(g.put(s));
  for (let i = 0; s < end && bus.placed; i++) { s += (i % 200 < 150 && g.free(s) ? 40 : 0) * STEP / 1000; Object.assign(g.things[0], g.put(s)); g.step(); close = Math.min(close, s - g.nose(bus)); if (s - g.nose(bus) > 900) break; }
  assert.ok(close < 60, `never near him: ${close}`);

  g.things.length = 0;
  let fast;
  for (let i = 0; i < 8000 && !fast; i++) { g.step(); fast = g.on().find((b) => b.speed > 160 * PACE && !b.inside); }
  const at = g.nose(fast) + 60; // too near to brake at ease, not too near to brake
  g.things.push(g.put(at, { w: 14, h: 14, angle: 0 }));
  for (let i = 0; i < 60; i++) g.step();
  assert.ok(fast.speed === 0 && Math.abs(at - 7 - g.nose(fast)) < 13);
  g.things.length = 0;
  for (let i = 0; i < 1200 && g.nose(fast) < at + 100; i++) g.step();
  assert.ok(g.nose(fast) >= at + 100);
});

test("what is beside a busway, or behind a bus, holds up nobody; at a stop the doors stay open for what stands ahead", () => {
  const a = play("B", 1), b = play("B", 1), { leg } = a;
  for (let s = 100; s < leg.halts.at(-1).at; s += 300) a.things.push(a.put(s, { x: leg.x0 + leg.hx * s, y: leg.y0 + 34, h: 28 })); // the cars of the row beside
  for (let i = 0; i < 3000; i++) { a.step(); b.step(); }
  assert.deepEqual(a.tr.buses.map((q) => [q.x, q.placed]), b.tr.buses.map((q) => [q.x, q.placed]));
  const stop = b.leg.halts[1], open = () => b.on().find((q) => q.doors && q.next === stop.stop);
  for (let i = 0; i < 9000 && !open(); i++) b.step();
  const bus = open();
  b.things.push(b.put(stop.at + 50));
  for (let i = 0; i < 40000 / STEP; i++) { b.step(); assert.ok(bus.doors && bus.speed === 0); }
  b.things.length = 0;
  for (let i = 0; i < 40000 / STEP && bus.doors; i++) b.step();
  assert.ok(!bus.doors);
});
