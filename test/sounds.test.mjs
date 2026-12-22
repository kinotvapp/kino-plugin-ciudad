import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

const dir = new URL('../game/sounds/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));

// [name, min s, max s]
const WINDOWS = [
  ['passby-car', 2.6, 3.4], ['passby-bus', 2.6, 3.4], ['passby-moto', 2.6, 3.4],
  ['horn-car', 0.3, 1.2], ['horn-bus', 1.0, 1.6], ['horn-moto', 0.2, 0.6],
  ['brake', 0.5, 1.7], ['step-1', 0.2, 0.4], ['step-2', 0.2, 0.4],
  ['ambience', 25, 30],
];

test('every expected sound is in the manifest and on disk, duration in window', () => {
  for (const [name, lo, hi] of WINDOWS) {
    const m = manifest.find((x) => x.name === name);
    assert.ok(m, name + ' missing');
    assert.ok(m.duration >= lo && m.duration <= hi, `${name} duration ${m.duration}`);
    assert.equal(statSync(new URL(m.file, dir)).size, m.bytes, name + ' bytes');
  }
  assert.equal(manifest.length, WINDOWS.length);
});

test('shipped files <= 350 KB in total', () => {
  const total = manifest.reduce((s, m) => s + m.bytes, 0);
  assert.ok(total <= 350 * 1024, 'total ' + total);
});

test('decoded effects (ambience streams) <= 1.5 MB', () => {
  const est = manifest.filter((m) => m.name !== 'ambience').reduce((s, m) => s + m.duration * 22050 * 4, 0);
  assert.ok(est <= 1.5 * 1024 * 1024, 'decoded ' + est);
});

test('the duplicate bus original is not kept', () => {
  assert.throws(() => statSync(new URL('../tools/sounds/diesel_bus_passby_2.mp3', import.meta.url)));
});
