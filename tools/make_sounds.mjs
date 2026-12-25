// Builds the sounds (tools/sounds/made, then packed into game/sounds/pack.bin) from the originals in tools/sounds. Needs ffmpeg + ffprobe on PATH.
// Usage: node tools/make_sounds.mjs (after tools/make_foley.py, whose sounds it only lists)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { writePack } from './pack_sounds.mjs';

const SRC = new URL('./sounds/', import.meta.url);
const OUT = new URL('./sounds/made/', import.meta.url);
const R = 22050;
const FADE = 0.015;
mkdirSync(OUT, { recursive: true });
const p = (u) => u.pathname.replace(/^\/([A-Za-z]:)/, '$1');

function decode(path) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-ac', '1', '-ar', String(R), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength >> 2);
}

// RMS per frame of `frame` samples
function rmsFrames(x, frame) {
  const n = Math.floor(x.length / frame), r = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < frame; j++) s += x[i * frame + j] ** 2;
    r[i] = Math.sqrt(s / frame);
  }
  return r;
}

// start/end (s) of the part above -30 dB of the peak frame
function trimSilence(x) {
  const f = Math.round(R * 0.01), r = rmsFrames(x, f), th = Math.max(...r) * 0.03;
  let a = 0, b = r.length - 1;
  while (a < b && r[a] < th) a++;
  while (b > a && r[b] < th) b--;
  return [a * f / R, Math.min(x.length / R, (b + 1) * f / R + 0.3)]; // keep 300 ms after the last loud frame (quiet tails)
}

// ~len s window centred on the loudest 0.5 s (smoothed RMS)
function loudestWindow(x, len) {
  const f = Math.round(R * 0.05), r = rmsFrames(x, f), w = 10;
  let best = 0, bi = 0;
  for (let i = 0; i + w <= r.length; i++) {
    let s = 0;
    for (let j = 0; j < w; j++) s += r[i + j] ** 2;
    if (s > best) { best = s; bi = i; }
  }
  const centre = (bi + w / 2) * f / R, total = x.length / R;
  const start = Math.min(Math.max(0, centre - len / 2), Math.max(0, total - len));
  return [start, Math.min(total, start + len)];
}

// the two strongest onsets (energy jump over 10 ms frames), at least 0.4 s apart
function twoSteps(x, len) {
  const f = Math.round(R * 0.01), r = rmsFrames(x, f);
  const jump = r.map((v, i) => (i < 3 ? 0 : v - Math.max(r[i - 1], r[i - 2], r[i - 3])));
  const top = Math.max(...jump), picks = [];
  // only the loud hit of each cycle (jump >= 50% of the max); the soft follow-up is skipped
  [...jump.keys()].sort((a, b) => jump[b] - jump[a]).forEach((i) => {
    if (picks.length < 2 && jump[i] >= top * 0.5 && picks.every((q) => Math.abs(q - i) * f / R >= 0.4)) picks.push(i);
  });
  if (picks.length < 2) throw new Error('fewer than two loud steps found');
  // start each step 30 ms before its peak (within 150 ms of the onset) so both hits line up in their clips
  return picks.sort((a, b) => a - b).map((i) => {
    let pk = i * f, best = 0;
    for (let k = i * f; k < Math.min(x.length, (i * f) + 0.15 * R); k++) if (Math.abs(x[k]) > best) { best = Math.abs(x[k]); pk = k; }
    const s = Math.max(0, pk / R - 0.03);
    return [s, s + len];
  });
}

function encode(name, src, start, end, kbps, fade = FADE, gain = 1, soft = '') {
  const d = end - start, out = p(new URL(name + '.mp3', OUT));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', start.toFixed(3), '-t', d.toFixed(3), '-i', src,
    '-af', `${soft}volume=${(0.7 * gain).toFixed(4)},afade=t=in:d=${fade},afade=t=out:st=${(d - fade).toFixed(3)}:d=${fade}`,
    '-ac', '1', '-ar', String(R), '-b:a', kbps + 'k', out]);
}

const jobs = [];
const s = (f) => p(new URL(f, SRC));
for (const [name, file] of [['passby-car', 'car_passby.mp3'], ['passby-bus', 'diesel_bus_passby.mp3']]) { // the motorbike is the car, played higher (sound-events.mjs)
  const [a, b] = loudestWindow(decode(s(file)), 3);
  jobs.push([name, s(file), a, b, 48, 0.1]); // mid-sound cuts: long fades
}
for (const [name, file, cap] of [['horn-car', 'compact_car_double_horn.mp3', 99], ['horn-bus', 'bus_air_horn_long.mp3', 1.5], ['horn-moto', 'motorcycle_horn_short.mp3', 99], ['brake', 'car_tires_hard_brake.mp3', 99]]) {
  const [a, b] = trimSilence(decode(s(file)));
  jobs.push([name, s(file), a, Math.min(b, a + cap), 48, name === 'horn-bus' ? 0.15 : FADE]);
}
const stepsFile = s('cartoon_concrete_footsteps.mp3');
const SOFT = 'highpass=f=70,lowpass=f=750:p=2,lowpass=f=1400:p=1,'; // a shoe, not a knock: the recording's click stood out of the street (owner)
const outRms = (name) => { const y = decode(p(new URL(name + '.mp3', OUT))); return Math.sqrt(y.reduce((t, v) => t + v * v, 0) / y.length); };
twoSteps(decode(stepsFile), 0.3).forEach(([a, b], i) => jobs.push(['step-' + (i + 1), stepsFile, a, b, 48, FADE, 1, SOFT]));
for (const j of jobs) encode(...j);
// both steps get the same RMS, measured on the encoded output (seek and encoder delay shift the window a little)
for (let pass = 0; pass < 2; pass++) {
  for (const j of jobs.filter((q) => q[0].startsWith('step-'))) { j[6] *= 0.06 / outRms(j[0]); encode(...j); }
}

// ambience: a 12 s loop decoded into the bank like the effects (no media element: see the sound design, Ruling). The
// first 13 s are cut and their last 1 s crossfades into the first 1 s, so the loop has no seam.
{
  const src = s('latin_city_ambience_loop.mp3'), X = 1, L = Math.min(decode(src).length / R, 12 + X);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-filter_complex',
    `[0]atrim=${X}:${L - X},asetpts=N/SR/TB[b];[0]atrim=${L - X}:${L},asetpts=N/SR/TB[t];[0]atrim=0:${X},asetpts=N/SR/TB[h];[t][h]acrossfade=d=${X}[x];[b][x]concat=n=2:v=0:a=1`,
    '-ac', '1', '-ar', String(R), '-b:a', '48k', p(new URL('ambience.mp3', OUT))]);
}

const manifest = [], report = [];
for (const name of ['passby-car', 'passby-bus', 'horn-car', 'horn-bus', 'horn-moto', 'brake', 'step-1', 'step-2', 'ambience',
  // made by make_foley.py, only listed here
  'punch-1', 'punch-2', 'punch-3', 'kick-1', 'kick-2', 'step-tile-1', 'step-tile-2', 'step-grass-1', 'step-grass-2', 'step-earth-1', 'step-earth-2', 'bird-1', 'bird-2', 'bird-3']) {
  const file = name + '.mp3', path = p(new URL(file, OUT)), x = decode(path);
  const duration = Math.round(x.length / R * 100) / 100, bytes = statSync(path).size;
  let pk = 0, pi = 0, sq = 0;
  x.forEach((v, i) => { if (Math.abs(v) > pk) { pk = Math.abs(v); pi = i; } sq += v * v; });
  const db = (v) => Math.round(20 * Math.log10(v) * 10) / 10;
  const sha256 = createHash('sha256').update(readFileSync(path)).digest('hex');
  // contentDuration: exact decoded length (ffmpeg drops the MP3 encoder delay/padding); sfx.mjs loops the ambience on it
  manifest.push({ name, file, duration, contentDuration: Math.round(x.length / R * 1e4) / 1e4, bytes, peakDb: db(pk), rmsDb: db(Math.sqrt(sq / x.length)), sha256 });
  report.push(`${name}: ${duration}s ${bytes}B peak ${(20 * Math.log10(pk)).toFixed(1)} dBFS at ${(pi / R).toFixed(2)}s rms ${(10 * Math.log10(sq / x.length)).toFixed(1)} dBFS`);
}
writeFileSync(new URL('manifest.json', OUT), JSON.stringify(manifest, null, 2) + '\n');
console.log(report.join('\n'));
console.log('total bytes', manifest.reduce((t, m) => t + m.bytes, 0));
writePack();
