// Reads an RGBA PNG of 8 bits, whatever its rows' filters.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

/** { width, height, px(x, y): 0xrrggbbaa } */
export function readPng(url) {
  const png = readFileSync(url), width = png.readUInt32BE(16), height = png.readUInt32BE(20), idat = [], line = width * 4;
  if (png[24] !== 8 || png[25] !== 6) throw new Error("not an 8 bit RGBA png");
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) if (png.toString("latin1", at + 4, at + 8) === "IDAT") idat.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const raw = inflateSync(Buffer.concat(idat)), out = Buffer.alloc(line * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (line + 1)], from = y * (line + 1) + 1, to = y * line;
    for (let i = 0; i < line; i++) {
      const left = i < 4 ? 0 : out[to + i - 4], up = y ? out[to + i - line] : 0, corner = y && i >= 4 ? out[to + i - line - 4] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) { const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner); guess = a <= b && a <= c ? left : b <= c ? up : corner; }
      out[to + i] = raw[from + i] + guess;
    }
  }
  return { width, height, px: (x, y) => out.readUInt32BE(y * line + x * 4) };
}
