import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gapTo, offFeet, carOverlaps, hitDamage, knockback, pushOut, nearestFree, respawnCell } from '../game/hit.mjs';
import { solidGrid } from '../game/collide.mjs';

const car = (o = {}) => ({ x: 100, y: 100, hx: 1, hy: 0, speed: 100, vehicle: { kind: 'car', length: 40, width: 20 }, ...o });
const box = (x, y) => ({ x, y, w: 8, h: 8 });

test('axis-aligned car overlap', () => {
  assert.equal(carOverlaps(car(), box(116, 96)), true); // inside the 80..120 x 90..110 body
  assert.equal(carOverlaps(car(), box(121, 96)), false); // just past the nose
  assert.equal(carOverlaps(car(), box(96, 111)), false); // beside
});

test('car at 45 degrees overlap', () => {
  const k = Math.SQRT1_2, c = car({ hx: k, hy: k });
  assert.equal(carOverlaps(c, box(96, 96)), true);
  // The corner of the axis-aligned bounding box of the car is empty: the rotated body does not reach it.
  assert.equal(carOverlaps(c, box(124, 70)), false);
  assert.equal(carOverlaps(c, box(104, 88)), true); // near the body side
});

test('hitDamage', () => {
  assert.equal(hitDamage(150, 'car'), 30);
  assert.equal(hitDamage(10, 'car'), 0);
  assert.equal(hitDamage(19.9, 'heavy'), 0);
  assert.ok(hitDamage(100, 'heavy') > hitDamage(100, 'car'));
  assert.ok(hitDamage(100, 'car') > hitDamage(100, 'moto'));
  assert.equal(hitDamage(20, 'moto'), 5);
  assert.equal(hitDamage(1000, 'car'), 39);
});

test('knockback goes along the heading and away from the centre line', () => {
  const north = box(96, 60); // car heads east, box above (y smaller) the centre line
  const south = box(96, 130);
  const a = knockback(car(), north), b = knockback(car(), south);
  assert.ok(Math.abs(a.vx - 80) < 1e-9 && Math.abs(b.vx - 80) < 1e-9);
  assert.ok(Math.abs(a.vy + 120) < 1e-9);
  assert.ok(Math.abs(b.vy - 120) < 1e-9);
});

test('unpin: a box wedged between a car and walls leaves via nearestFree', () => {
  // Dead-end 2-cell corridor at column 2 (rows 0,1) sealed by walls, plus an open area at rows 5..7.
  const g = solidGrid(6, 8, 32, (c, r) => !((c === 2 && r < 2) || r >= 5));
  const c = car({ x: 80, y: 32, hx: 0, hy: 1, vehicle: { kind: 'car', length: 80, width: 20 } });
  const b = box(76, 28);
  assert.equal(carOverlaps(c, b), true);
  assert.equal(pushOut(c, b, g), false);
  assert.equal(nearestFree(g, b, (cc, rr) => !carOverlaps(c, box(cc * 32 + 12, rr * 32 + 12)), 6), true);
  assert.ok(Math.floor((b.y + 4) / 32) >= 5);
  assert.equal(carOverlaps(c, b), false);
});

test('pushOut clears an open box', () => {
  const g = solidGrid(10, 10, 32, () => false);
  const c = car({ x: 160, y: 160 }), b = box(158, 158);
  assert.equal(pushOut(c, b, g), true);
  assert.equal(carOverlaps(c, b), false);
});

test('nearestFree returns false when nothing is in range', () => {
  const g = solidGrid(4, 4, 32, () => true);
  assert.equal(nearestFree(g, box(10, 10), () => true), false);
});

const OPEN = { cols: 100, rows: 100 };
test('respawn prefers a sidewalk cell with no lane beside it', () => {
  const side = (c, r) => r === 50 && c >= 10 && c <= 20;
  const lane = (c, r) => r === 51 && c <= 15; // lanes run under the west half
  const cell = respawnCell(OPEN.cols, OPEN.rows, { c: 12, r: 50 }, side, lane, { c: 0, r: 0 });
  assert.deepEqual(cell, { c: 16, r: 50 });
});

test('respawn takes a sidewalk beside a lane when that is all there is', () => {
  const side = (c, r) => r === 50 && c >= 10 && c <= 20;
  const lane = (c, r) => r === 51;
  assert.deepEqual(respawnCell(OPEN.cols, OPEN.rows, { c: 12, r: 50 }, side, lane, { c: 0, r: 0 }), { c: 12, r: 50 });
});

test('respawn fallback', () => {
  const spawn = { c: 3, r: 4 };
  assert.deepEqual(respawnCell(OPEN.cols, OPEN.rows, { c: 50, r: 50 }, () => false, () => false, spawn), spawn);
  assert.deepEqual(respawnCell(OPEN.cols, OPEN.rows, { c: 50, r: 50 }, (c) => c === 99, () => false, spawn), spawn); // beyond 40
});

test('gapTo: from a point to the body, whichever way it is turned; 0 in it', () => {
  const car = { x: 100, y: 100, hx: 0, hy: -1, vehicle: { length: 48, width: 26 } }, turned = { ...car, hx: Math.SQRT1_2, hy: -Math.SQRT1_2 };
  assert.deepEqual([gapTo(car, 100, 100), gapTo(car, 123, 100), gapTo(car, 100, 144), gapTo(car, 116, 128)], [0, 10, 20, 5]);
  assert.ok(Math.abs(gapTo(turned, 100 + 40 * Math.SQRT1_2, 100 + 40 * Math.SQRT1_2) - 27) < 1e-9);
});

test('offFeet: behind a car he goes back until his feet are off it; not beside it, before it, nor when they are clear', () => {
  const car = { x: 100, y: 100, hx: 1, hy: 0, vehicle: { length: 48, width: 26 } }, at = (x, y) => offFeet(car, { x: x - 4, y: y - 4, w: 8, h: 8 }, 10); // its north side is at y 87
  assert.ok(Math.abs(at(100, 82) - 9) < 0.1, `${at(100, 82)}`);
  assert.ok(Math.abs(at(120, 76) - 3) < 0.1, `${at(120, 76)}`);
  assert.deepEqual([at(100, 72), at(130, 82), at(100, 120), at(100, 90)], [0, 0, 0, 0]);
});
