// Every vehicle's speed is PACE of what the city was first tuned with: none is left behind.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PACE, topOf } from "../game/driving.mjs";
import { SPEED } from "../game/patrol.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { buildLanes } from "../game/lanes.mjs";

const near = (got, was, what) => assert.ok(Math.abs(got - was * PACE) < 1e-9, `${what}: ${got}, not ${was} x ${PACE}`);

test("his own, the traffic's and the patrols' speeds", () => {
  [["car", 204], ["moto", 235], ["heavy", 150]].forEach(([k, v]) => near(topOf(k), v, `top ${k}`));
  [0, 0, 165, 180, 180, 196].forEach((v, heat) => near(SPEED[heat], v, `patrol at ${heat}`));
  const lanes = buildLanes(8, 8, (c, r) => c === 3 || c === 4);
  for (const [kind, v] of [["car", 150], ["moto", 170], ["heavy", 110]]) {
    const vehicle = { id: kind, kind, length: 50, width: 26 };
    near(createTraffic({ lanes, vehicles: [], count: 0, extra: [vehicle] }).cars[0].cruise, v, `cruise ${kind}`); // one of `extra` cruises at just that
  }
});

// Those the modules keep to themselves, as written.
test("the rest", () => {
  for (const [file, text] of [["driving.mjs", "REVERSE = 80 * PACE"], ["emergency.mjs", "SPEED = 160 * PACE"], ["emergency.mjs", "HURRIED = 180 * PACE"],
    ["ambulance.mjs", "HOME_SPEED = 110 * DRIVE"], ["transit.mjs", "CRUISE = 170 * PACE"], ["main.js", "FAST = 180 * PACE"], ["taxi.mjs", "MEAN_SPEED = 80 * DRIVE"], ["cops.mjs", "SPEED = RUN_SPEED * 3 / 4"]]) assert.ok(readFileSync(new URL(`../game/${file}`, import.meta.url), "utf8").includes(text), `${file}: ${text}`);
  for (const v of [260, 360, 130]) assert.ok(readFileSync(new URL("../game/driving.mjs", import.meta.url), "utf8").includes(`accel: ${v} * PACE`), `accel ${v}`);
});
