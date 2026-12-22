import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dutyCell } from "../game/uniform.mjs";
import { cellOf, hash, mirrored, POSE } from "../game/citizens.mjs";
import { LOOKS, PEOPLE_ROWS, POLICE, UNIFORMS } from "../game/looks.mjs";

const officers = Object.keys(JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url))).officers);
const looks = officers.map((id) => hash(1, Number(id), 10) % LOOKS.length); // createCitizens' seed
const who = (look, o = {}) => ({ look, pose: POSE.NONE, dir: 0, phase: 0, ...o });
const out = {};
const cell = (p, how) => ({ ...dutyCell(p, how, out) });

test("every officer of the register has a uniform, inside the sheet", () => {
  assert.ok(looks.length > 0);
  for (const look of looks) {
    const u = UNIFORMS[POLICE[look]];
    assert.ok(u, `look ${look} has no uniform: run python tools/make_citizens.py`);
    assert.deepEqual([u.duty.length, u.fight.length], [30, 10]);
    for (const i of [...u.duty, ...u.fight]) assert.ok(i >= 42 * 32 && i < PEOPLE_ROWS * 32, `${i}`);
  }
  assert.ok(PEOPLE_ROWS * 64 <= 4096);
});

test("off duty, or with no uniform, a person looks as ever", () => {
  const civil = LOOKS.findIndex((_, i) => !(i in POLICE));
  for (const [p, how] of [[who(looks[0], { dir: 6, phase: 3 }), { onDuty: false, stop: true }], [who(civil, { dir: 2 }), { onDuty: true }]]) {
    assert.deepEqual(cell(p, how), { cell: cellOf(p), mirror: mirrored(p) });
  }
});

test("on duty: five directions and their mirrors, standing, step and stop, calm and angry", () => {
  const look = looks[0], on = { onDuty: true };
  const at = (o, how = {}) => cell(who(look, o), { ...on, ...how });
  assert.equal(new Set([0, 1, 2, 3, 4].map((dir) => at({ dir }).cell)).size, 5);
  for (const [dir, twin] of [[5, 3], [6, 2], [7, 1]]) assert.deepEqual(at({ dir }), { cell: at({ dir: twin }).cell, mirror: true });
  assert.notEqual(at({ dir: 2, phase: 1 }).cell, at({ dir: 2 }).cell, "step");
  assert.deepEqual(at({ dir: 0, phase: 3 }), { cell: at({ dir: 0, phase: 1 }).cell, mirror: true }, "the other foot");
  assert.notEqual(at({ dir: 2 }, { stop: true }).cell, at({ dir: 2 }).cell, "stop");
  assert.equal(at({ dir: 2, phase: 1 }, { stop: true }).cell, at({ dir: 2 }, { stop: true }).cell);
  for (const dir of [0, 1, 2]) assert.notEqual(at({ dir }, { angry: true }).cell, at({ dir }).cell, `angry ${dir}`);
  for (const dir of [3, 4]) assert.equal(at({ dir }, { angry: true }).cell, at({ dir }).cell, "no face from behind");
});

test("on duty, blows and the floor in the uniform", () => {
  const look = looks[0], u = UNIFORMS[POLICE[look]], cells = new Set();
  for (const pose of [POSE.GUARD, POSE.PUNCH, POSE.HURT]) for (const dir of [0, 2, 4]) cells.add(cell(who(look, { pose, dir }), { onDuty: true }).cell);
  assert.equal(cells.size, 9);
  assert.equal(cell(who(look, { pose: POSE.DOWN, dir: 4 }), { onDuty: true }).cell, u.fight[9]);
  assert.equal(cell(who(look, { pose: POSE.KICK, dir: 2 }), { onDuty: true }).cell, cell(who(look, { pose: POSE.PUNCH, dir: 2 }), { onDuty: true }).cell);
  assert.equal(cell(who(look, { pose: POSE.GUARD, dir: 6 }), { onDuty: true }).mirror, true);
});
