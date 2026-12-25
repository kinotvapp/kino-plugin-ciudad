// Packs the made sounds (tools/sounds/made) into game/sounds/pack.bin, one file: Kino takes 200 files a game at most.
// The pack: 4 bytes little-endian length, a JSON header { name: [offset, bytes] } in the manifest's order, the mp3s untouched.
// Usage: node tools/pack_sounds.mjs (make_sounds.mjs runs it at its end)
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MADE = new URL('./sounds/made/', import.meta.url);
const OUT = new URL('../game/sounds/', import.meta.url);

export function packSounds() {
  const head = {}, files = [];
  let at = 0;
  for (const { name, file } of JSON.parse(readFileSync(new URL('manifest.json', MADE), 'utf8'))) {
    const b = readFileSync(new URL(file, MADE));
    head[name] = [at, b.length];
    at += b.length;
    files.push(b);
  }
  const json = Buffer.from(JSON.stringify(head)), n = Buffer.alloc(4);
  n.writeUInt32LE(json.length);
  return Buffer.concat([n, json, ...files]);
}

export function writePack() {
  mkdirSync(OUT, { recursive: true });
  const b = packSounds();
  writeFileSync(new URL('pack.bin', OUT), b);
  console.log('pack.bin', b.length, 'bytes');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writePack();
