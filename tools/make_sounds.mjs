// Builds the shipped sounds (game/sounds) from the originals in tools/sounds. Needs ffmpeg + ffprobe on PATH.
// Usage: node tools/make_sounds.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, statSync } from 'node:fs';

const SRC = new URL('./sounds/', import.meta.url);
const OUT = new URL('../game/sounds/', import.meta.url);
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
  return [a * f / R, (b + 1) * f / R];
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
  const picks = [];
  [...jump.keys()].sort((a, b) => jump[b] - jump[a]).forEach((i) => {
    if (picks.length < 2 && picks.every((q) => Math.abs(q - i) * f / R >= 0.4)) picks.push(i);
  });
  return picks.sort((a, b) => a - b).map((i) => { const s = Math.max(0, i * f / R - 0.02); return [s, s + len]; });
}

function encode(name, src, start, end, kbps) {
  const d = end - start, out = p(new URL(name + '.mp3', OUT));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', start.toFixed(3), '-t', d.toFixed(3), '-i', src,
    '-af', `volume=0.7,afade=t=in:d=${FADE},afade=t=out:st=${(d - Math.min(d / 2, name === 'horn-bus' ? 0.15 : FADE)).toFixed(3)}:d=${Math.min(d / 2, name === 'horn-bus' ? 0.15 : FADE)}`,
    '-ac', '1', '-ar', String(R), '-b:a', kbps + 'k', out]);
}

const jobs = [];
const s = (f) => p(new URL(f, SRC));
for (const [name, file] of [['passby-car', 'car_passby.mp3'], ['passby-bus', 'diesel_bus_passby.mp3'], ['passby-moto', 'motorcycle_125cc_passby.mp3']]) {
  const [a, b] = loudestWindow(decode(s(file)), 3);
  jobs.push([name, s(file), a, b, 48]);
}
for (const [name, file, cap] of [['horn-car', 'compact_car_double_horn.mp3', 9], ['horn-bus', 'bus_air_horn_long.mp3', 1.5], ['horn-moto', 'motorcycle_horn_short.mp3', 9], ['brake', 'car_tires_hard_brake.mp3', 9]]) {
  const [a, b] = trimSilence(decode(s(file)));
  jobs.push([name, s(file), a, Math.min(b, a + cap), 48]);
}
twoSteps(decode(s('cartoon_concrete_footsteps.mp3')), 0.3).forEach(([a, b], i) => jobs.push(['step-' + (i + 1), s('cartoon_concrete_footsteps.mp3'), a, b, 48]));
for (const j of jobs) encode(...j);

// ambience: last 1 s crossfades into the first 1 s so the loop has no seam
{
  const src = s('latin_city_ambience_loop.mp3'), L = decode(src).length / R, X = 1;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-filter_complex',
    `[0]atrim=${X}:${L - X},asetpts=N/SR/TB[b];[0]atrim=${L - X}:${L},asetpts=N/SR/TB[t];[0]atrim=0:${X},asetpts=N/SR/TB[h];[t][h]acrossfade=d=${X}[x];[b][x]concat=n=2:v=0:a=1`,
    '-ac', '1', '-ar', String(R), '-b:a', '32k', p(new URL('ambience.mp3', OUT))]);
}

const manifest = [], report = [];
for (const name of ['passby-car', 'passby-bus', 'passby-moto', 'horn-car', 'horn-bus', 'horn-moto', 'brake', 'step-1', 'step-2', 'ambience']) {
  const file = name + '.mp3', path = p(new URL(file, OUT)), x = decode(path);
  const duration = Math.round(x.length / R * 100) / 100, bytes = statSync(path).size;
  manifest.push({ name, file, duration, bytes });
  let pk = 0, pi = 0, sq = 0;
  x.forEach((v, i) => { if (Math.abs(v) > pk) { pk = Math.abs(v); pi = i; } sq += v * v; });
  report.push(`${name}: ${duration}s ${bytes}B peak ${(20 * Math.log10(pk)).toFixed(1)} dBFS at ${(pi / R).toFixed(2)}s rms ${(10 * Math.log10(sq / x.length)).toFixed(1)} dBFS`);
}
writeFileSync(new URL('manifest.json', OUT), JSON.stringify(manifest, null, 2) + '\n');
console.log(report.join('\n'));
console.log('total bytes', manifest.reduce((t, m) => t + m.bytes, 0));
