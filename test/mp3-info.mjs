import { readFileSync } from 'node:fs';

const BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]; // kbps, MPEG-2 layer III
const RATES = [22050, 24000, 16000];

// Walks the frame headers of a mono MPEG-2 layer III file and returns its duration (frames x 576 samples),
// so tests check the file itself and not what the tool wrote in the manifest.
export function mp3Info(path) {
  const b = readFileSync(path);
  let i = 0;
  if (b.toString('latin1', 0, 3) === 'ID3') i = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]);
  let frames = 0, rate = 0;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff || (b[i + 1] & 0xfe) !== 0xf2) { i++; continue; } // MPEG-2, layer III
    const br = BITRATES[b[i + 2] >> 4] * 1000;
    rate = RATES[(b[i + 2] >> 2) & 3];
    const size = Math.floor(72 * br / rate) + ((b[i + 2] >> 1) & 1);
    if (!br || i + size > b.length) break;
    if (((b[i + 3] >> 6) & 3) !== 3) throw new Error('not mono: ' + path);
    frames++;
    i += size;
  }
  return { duration: frames * 576 / rate, frames };
}
