import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { mp3Info } from './mp3-info.mjs';
import { MADE, AMB_CONTENT, unpack } from '../game/sfx.mjs';
import { packSounds } from '../tools/pack_sounds.mjs';

const dir = new URL('../tools/sounds/made/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));

// [name, min s, max s]
const WINDOWS = [
  ['passby-car', 2.6, 3.4], ['passby-bus', 2.6, 3.4],
  ['horn-car', 0.3, 1.2], ['horn-bus', 1.0, 1.6], ['horn-moto', 0.2, 0.6],
  ['brake', 0.5, 1.7], ['step-1', 0.2, 0.4], ['step-2', 0.2, 0.4],
  ['ambience', 11.5, 12.5],
  ['punch-1', 0.3, 0.4], ['punch-2', 0.3, 0.4], ['punch-3', 0.3, 0.4], ['kick-1', 0.4, 0.5], ['kick-2', 0.4, 0.5],
  ['step-tile-1', 0.2, 0.4], ['step-tile-2', 0.2, 0.4], ['step-grass-1', 0.2, 0.4], ['step-grass-2', 0.2, 0.4], ['step-earth-1', 0.2, 0.4], ['step-earth-2', 0.2, 0.4],
  ['bird-1', 0.4, 0.8], ['bird-2', 0.4, 0.8], ['bird-3', 0.4, 0.8],
];

test('every expected sound is in the manifest and on disk, duration in window', () => {
  for (const [name, lo, hi] of WINDOWS) {
    const m = manifest.find((x) => x.name === name);
    assert.ok(m, name + ' missing');
    assert.ok(m.duration >= lo && m.duration <= hi, `${name} duration ${m.duration}`);
    // duration of the MP3 itself (frame count), not just what the tool wrote down; encoder padding adds ~0.1 s
    const real = mp3Info(fileURLToPath(new URL(m.file, dir))).duration;
    assert.ok(real >= lo && real <= hi + 0.15, `${name} real duration ${real}`);
    assert.ok(Math.abs(real - m.duration) < 0.15, `${name} manifest ${m.duration} vs file ${real}`);
    assert.equal(statSync(new URL(m.file, dir)).size, m.bytes, name + ' bytes');
  }
  assert.equal(manifest.length, WINDOWS.length);
});

test('the ambience loop length in sfx.mjs is the decoded content length the tool wrote', () => {
  assert.equal(manifest.find((m) => m.name === 'ambience').contentDuration, AMB_CONTENT);
});

test('shipped files <= 350 KB in total', () => {
  const total = manifest.reduce((s, m) => s + m.bytes, 0);
  assert.ok(total <= 350 * 1024, 'total ' + total);
});

test('decoded at 22.05 kHz: files (ambience included) plus code-made sounds (with the 7 s of leaves of a park) <= 4 MB', () => {
  const secs = manifest.reduce((s, m) => s + m.duration, 0) + Object.values(MADE).reduce((s, d) => s + d, 0) + 7.11;
  const est = secs * 22050 * 4;
  assert.ok(est <= 4 * 1024 * 1024, 'decoded ' + est);
});

test('the duplicate bus original is not kept', () => {
  assert.throws(() => statSync(new URL('../tools/sounds/diesel_bus_passby_2.mp3', import.meta.url)));
});

test('the two footsteps have the same level (manifest levels are tied to the exact file bytes)', () => {
  const [a, b] = ['step-1', 'step-2'].map((n) => manifest.find((x) => x.name === n));
  for (const m of [a, b]) {
    assert.equal(createHash('sha256').update(readFileSync(new URL(m.file, dir))).digest('hex'), m.sha256, m.name + ' file changed without the tool');
    assert.equal(typeof m.rmsDb, 'number', m.name + ' rmsDb');
    assert.ok(m.peakDb <= -1, m.name + ' peak ' + m.peakDb);
  }
  assert.ok(Math.abs(a.rmsDb - b.rmsDb) <= 2, `step levels ${a.rmsDb} vs ${b.rmsDb}`);
});

test('what make_foley.py makes is small, and comes out at the levels the gains count on', () => {
  const of = (re) => manifest.filter((m) => re.test(m.name));
  assert.ok(of(/^(punch|kick|step-(tile|grass|earth))-/).reduce((s, m) => s + m.bytes, 0) < 40 * 1024);
  for (const m of of(/^bird-/)) assert.ok(m.bytes < 6 * 1024, `${m.name} ${m.bytes}`);
  for (const m of of(/^(punch|kick)-/)) assert.ok(Math.abs(m.peakDb) <= 0.3, `${m.name} peak ${m.peakDb}`);
  for (const [name, rms] of [['tile', -24.4], ['grass', -26], ['earth', -25.2]]) for (const m of of(new RegExp(`^step-${name}-`))) assert.ok(Math.abs(m.rmsDb - rms) <= 0.3, `${m.name} rms ${m.rmsDb}`);
});

test('the shipped pack holds exactly the made files, byte for byte, and is the only file of game/sounds', async () => {
  const pack = readFileSync(new URL('../game/sounds/pack.bin', import.meta.url));
  assert.ok(pack.equals(packSounds()), 'stale: node tools/pack_sounds.mjs');
  assert.deepEqual(readdirSync(new URL('../game/sounds/', import.meta.url)), ['pack.bin']);
  const n = pack.readUInt32LE(0), head = JSON.parse(pack.subarray(4, 4 + n));
  assert.deepEqual(Object.keys(head), manifest.map((m) => m.name));
  assert.equal(pack.length, 4 + n + manifest.reduce((s, m) => s + m.bytes, 0));
  assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.mp3')).sort(), manifest.map((m) => m.file).sort());
  const get = unpack(async () => new Uint8Array(pack).buffer, 'sounds/');
  for (const m of manifest) assert.ok(Buffer.from(await get(`sounds/${m.file}`)).equals(readFileSync(new URL(m.file, dir))), m.name);
});
