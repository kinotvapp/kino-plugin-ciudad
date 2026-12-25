import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHealth } from '../game/health.mjs';

test('one hit per invulnerable window', () => {
  const h = createHealth();
  assert.equal(h.hit(30), true);
  assert.equal(h.hit(30), false);
  assert.equal(h.value, 70);
  assert.equal(h.invulnerable, true);
  h.update(1000);
  assert.equal(h.invulnerable, false);
  assert.equal(h.hit(10), true);
});

test('health comes back by itself very slowly: 10 a minute, after 4 s with no hit; eating is quicker', () => {
  const h = createHealth();
  h.hit(50);
  h.update(1000); // invulnerability over
  h.update(3000);
  assert.equal(h.value, 50);
  h.update(60000);
  assert.ok(Math.abs(h.value - 60) < 1e-9);
  h.heal(10); // a coffee: a minute of waiting
  assert.ok(Math.abs(h.value - 70) < 1e-9);
  h.update(600000);
  assert.equal(h.value, 100);
});

test('blink toggles every 100 ms while invulnerable', () => {
  const h = createHealth();
  assert.equal(h.blink, false);
  h.hit(10);
  h.update(50);
  assert.equal(h.blink, false);
  h.update(100);
  assert.equal(h.blink, true);
  h.update(100);
  assert.equal(h.blink, false);
  h.update(2000);
  assert.equal(h.blink, false);
});

test('switch-off respawns once', () => {
  const h = createHealth();
  assert.equal(h.hit(150), true);
  assert.equal(h.value, 0);
  assert.equal(h.phase, 'off');
  assert.equal(h.hit(10), false); // ignored while off
  const out = [h.update(250), h.update(600), h.update(150)];
  assert.deepEqual(out, [null, null, 'respawn']);
  assert.equal(h.phase, 'alive');
  assert.equal(h.value, 100);
  assert.equal(h.invulnerable, true);
  assert.equal(h.hit(10), false);
  assert.equal(h.update(1500), null);
  assert.equal(h.invulnerable, true);
  assert.equal(h.update(600), null);
  assert.equal(h.invulnerable, false);
  assert.equal(h.update(1000), null);
});

test('a sure hit (the lake) costs health inside the invulnerable window, never while off', () => {
  const h = createHealth();
  h.hit(30);
  assert.equal(h.hit(30, true), true);
  assert.equal(h.value, 40);
  assert.equal(h.invulnerable, true);
  assert.equal(h.hit(40, true), true);
  assert.equal(h.phase, 'off');
  assert.equal(h.hit(30, true), false);
});

test('a sure hit does not shorten a longer protection', () => {
  const h = createHealth();
  h.hit(150);
  h.update(1000); // respawn: 2000 ms of protection
  assert.equal(h.hit(30, true), true);
  h.update(1500);
  assert.equal(h.invulnerable, true);
  h.update(500);
  assert.equal(h.invulnerable, false);
});

test('a hit may open another window: a blow of the foe opens none', () => {
  const h = createHealth();
  assert.equal(h.hit(9, false, 0), true);
  assert.equal(h.invulnerable, false);
  h.hit(10); // the usual 1000 ms
  assert.equal(h.hit(5, true, 0), true);
  h.update(999);
  assert.equal(h.invulnerable, true, 'a short one never cuts a longer one');
});

test('heal gives some back, never above the maximum nor while off', () => {
  const h = createHealth();
  h.hit(50);
  h.heal(30);
  assert.equal(h.value, 80);
  h.heal(30);
  assert.equal(h.value, 100);
  h.hit(150, true);
  h.heal(30);
  assert.deepEqual([h.value, h.phase], [0, 'off']);
});

test('rise: from the ground, with what he is given, and no faint goes on', () => {
  const h = createHealth();
  h.hit(150);
  h.rise(30);
  assert.deepEqual([h.value, h.phase, h.invulnerable], [30, 'alive', true]);
  assert.equal(h.update(1999), null);
  assert.equal(h.invulnerable, true);
  h.update(1);
  assert.deepEqual([h.value, h.invulnerable], [30, false]);
});

test('restore from the ground too', () => {
  const h = createHealth();
  h.hit(150);
  h.restore();
  assert.deepEqual([h.value, h.phase], [100, 'alive']);
  assert.equal(h.update(1500), null);
});
