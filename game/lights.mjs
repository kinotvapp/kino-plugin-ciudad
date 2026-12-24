// Day and night: the hour's colour, the map's lights in a grid, and the ones to draw each frame. Pure; only createLights allocates.
import { MARQUEE_Z, cinemas } from "./cinema.mjs";
import { LEANING, leanZ } from "./houses.mjs";
import { LEAN_MOST, leanOf } from "./kit/td-math.mjs";
import { createSun, sunAt } from "./sun.mjs";

export const MAX_LIGHTS = 64; // the most seen, running past the busiest junctions
const CELL = 512, FADE = 0.25; // FADE: the part of the reach over which the farthest lights go out

// hour, r, g, b. Night is the floor: Kino and the people must stay readable.
const NIGHT = [0.33, 0.375, 0.6];
const SKY = [
  [0, ...NIGHT], [5.2, ...NIGHT], [5.8, 0.52, 0.5, 0.68], [6.3, 0.86, 0.73, 0.76], [7, 1, 1, 1],
  [16, 1, 1, 1], [17.3, 1, 0.88, 0.68], [18, 0.93, 0.67, 0.5], [18.5, 0.6, 0.47, 0.62], [19, ...NIGHT], [24, ...NIGHT],
];
const wrap = (hour) => ((hour % 24) + 24) % 24;

/** The light of the hour, written into out. */
export function ambientAt(hour, out = [0, 0, 0]) {
  const h = wrap(hour);
  let i = 1;
  while (SKY[i][0] < h) i++;
  const a = SKY[i - 1], b = SKY[i], t = (h - a[0]) / (b[0] - a[0]), k = t * t * (3 - 2 * t);
  for (let c = 0; c < 3; c++) out[c] = a[c + 1] + (b[c + 1] - a[c + 1]) * k;
  return out;
}

const hash = (id, salt) => {
  let h = Math.imul(id + 1, 374761393) ^ Math.imul(salt + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Each lamp has its own moment: on between 17:45 and 18:30, off between 5:45 and 6:15. */
export const lampsOn = (hour, id) => { const h = wrap(hour); return h >= 17.75 + 0.75 * hash(id, 0) || h < 5.75 + 0.5 * hash(id, 1); };

/** The cars' lamps, each driver at their own moment: on between 17:00 and 17:40, before the street's, off between 6:00 and 6:40. */
export const headsOn = (hour, id) => { const h = wrap(hour); return h >= 17 + 0.67 * hash(id, 0) || h < 6 + 0.67 * hash(id, 1); };

// Colours are how much of the way from the hour's colour to full daylight a light goes in each channel, so a pool never
// saturates with a hard rim and pales as the day comes. Over 1 widens the bright middle.
const LAMP = [1, 0.8, 0.36], LANTERN = [1, 0.66, 0.18], POLE = [1, 0.62, 0.14], WINDOW = [1, 0.68, 0.2], PUMP = [0.85, 0.92, 0.95], STATION = [0.95, 0.8, 0.6], BULBS = [1.5, 0.95, 0.25], PLATE = [2, 1.8, 1.5];
const LAMPS = { lamp: { rgb: LAMP, size: 270, u: 0.34, v: 0.34 }, streetlamp: { rgb: LAMP, size: 230, u: 0.26, v: 0.13 }, lantern: { rgb: LANTERN, size: 210, u: 0.5, v: 0.33 }, streetlantern: { rgb: LANTERN, size: 210, u: 0.5, v: 0.33 }, pole: { rgb: POLE, size: 260, u: 0.88, v: -0.52 } }; // u, v: the bulb in the art box (v under 0: up in what rises above it); a mirrored variant has it on the other side
const SHOPS = {
  tienda: [0.4, 0.8, 0.45], panaderia: [0.9, 0.6, 0.28], drogueria: [0.3, 0.7, 0.9], corrientazo: [0.95, 0.45, 0.3],
  banco: [0.7, 0.62, 0.4], taller: [0.85, 0.55, 0.3], gasolinera: [0.95, 0.75, 0.7],
};
const HEAD = [1.9, 1.75, 1.3], TAIL = [1.2, 0.05, 0.03], BLUE = [0, 0.3, 1.5], RED = [1.3, 0, 0.05], SCREEN = [0.45, 0.62, 0.9];
const SIGNAL = [[0.8, 1.6, 1], [1.6, 1.4, 0.6], [1.6, 0.7, 0.6]]; // green, yellow, red
const FLOOR_H = 32, SIGN_Z = 16, STATION_Z = 20, BEACON_MS = 260;
const LAST_SHOWING = 23.5;

/** { list, draw }: list = the map's lights. */
export function createLights(objects, PROPS) {
  const list = [], grid = new Map();
  // until: the hour it goes out if that comes before dawn (over 24: after midnight), 30 = stays on till dawn.
  const add = (id, x, y, z, w, h, [r, g, b], k = 1, until = 30, angle = 0, cone = 0) => {
    const L = { id, x, y, z, w, h, r: r * k, g: g * k, b: b * k, until, angle, cone }, key = Math.floor(y / CELL) * 4096 + Math.floor(x / CELL);
    list.push(L);
    (grid.get(key) ?? grid.set(key, []).get(key)).push(L);
  };
  // Light spilling out of the middle of a wall: a cone from just inside it, so that the roof behind stays dark; to the north, from
  // where the roof, leaning, ends.
  const spill = (id, x, y, w, h, face, wide, long, rgb, k, until) => {
    const dx = face === "e" ? 1 : face === "w" ? -1 : 0, dy = face === "s" ? 1 : face === "n" ? -1 : 0, out = long / 2 - 8 + (dy < 0 ? LEAN_MOST : 0);
    add(id, x + w / 2 + dx * (w / 2 + out), y + h / 2 + dy * (h / 2 + out), 0, wide, long, rgb, k, until, Math.atan2(dx, -dy), 1);
  };
  for (const { id, top, marquee, plate, clapper } of cinemas(objects, FLOOR_H)) {
    const lit = (r, z, more, rgb) => add(id, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2 - leanOf(z), z, r.x1 - r.x0 + more, r.y1 - r.y0 + more, rgb, 1, LAST_SHOWING);
    lit(marquee, MARQUEE_Z, 170, BULBS); lit(plate, top + SIGN_Z, 90, PLATE); lit(clapper, top + SIGN_Z, 60, PLATE);
  }
  // Who is still up: most go to bed between 21:00 and 22:30, one in eight is up all night.
  const windows = (id, x, y, w, h, face) => { if (hash(id, 2) < 0.45) spill(id, x, y, w, h, face, 90, 80, WINDOW, 1, hash(id, 3) < 0.125 ? 30 : 21 + 1.5 * hash(id, 4)); };
  for (const { id, type, x, y, w, h, properties: p } of objects) {
    const lamp = LAMPS[type], shop = SHOPS[type];
    if (lamp) {
      const art = PROPS[type] ?? { w: 0, h: 0 }, u = p.variant ? 1 - lamp.u : lamp.u;
      add(id, x + (u - 0.5) * art.w, y + (lamp.v - 0.5) * art.h + 8, LEANING.has(type) ? leanZ((1 - lamp.v) * art.h) : 0, lamp.size, lamp.size, lamp.rgb); // a little below the bulb: both it and the ground at the foot are lit
    } else if (shop) {
      const until = type === "gasolinera" ? 30 : 21.7 + 0.6 * hash(id, 3), roof = (p.floors ?? 1) * FLOOR_H + SIGN_Z;
      add(id, x + w / 2, y + h / 2 - leanOf(roof), roof, 110, 110, shop, 1, until);
      for (const f of p.faces ?? "") spill(id, x, y, w, h, f, (f === "n" || f === "s" ? w : h) + 60, 110, shop, 1, until);
    } else if (type === "station" || type === "portal") add(id, x + w / 2, y + h / 2, STATION_Z, w + 60, h + 90, STATION, 1, 23.5);
    else if (type === "pump") add(id, x + w / 2, y + h / 2, 14, 170, 170, PUMP);
    else if (type === "house") windows(id, x, y, w, h, p.front === "n" ? "n" : "s");
    else if (type === "door" && !p.shop && p.w) windows(id, p.x0, p.y0, p.w, p.h, p.face);
  }

  // the halls that cars drive through; 24: half a car, whose tail is still under the roof
  const halls = objects.filter((o) => o.type === "portal" && o.properties.sign);
  const covered = (c) => { for (let i = 0; i < halls.length; i++) { const o = halls[i]; if (c.x > o.x - 24 && c.x < o.x + o.w + 24 && c.y > o.y && c.y < o.y + o.h) return true; } return false; };

  // The nearest lights so far, nearest first; one more than are drawn, to know where to fade.
  const near = Array.from({ length: MAX_LIGHTS + 1 }, () => ({ d: 0, x: 0, y: 0, z: 0, w: 0, h: 0, r: 0, g: 0, b: 0, angle: 0, cone: 0 }));
  const sun = createSun(), sky = [1, 1, 1], view = { x: 0, y: 0, w: 0, h: 0, camX: 0, camY: 0 };
  let n = 0, reach = 0;
  const offer = (x, y, z, w, h, r, g, b, angle = 0, cone = 0) => {
    const half = Math.max(w, h) / 2, d = Math.hypot(x - view.camX, y - view.camY);
    // One that is off the screen lights nothing, so dropping it does not show.
    if (x + half < view.x || x - half > view.x + view.w || y + half < view.y || y - half > view.y + view.h) return;
    if (n > MAX_LIGHTS && d >= near[MAX_LIGHTS].d) return;
    let i = n > MAX_LIGHTS ? MAX_LIGHTS : n++;
    const q = near[i];
    for (; i > 0 && near[i - 1].d > d; i--) near[i] = near[i - 1];
    near[i] = q;
    q.d = d; q.x = x; q.y = y; q.z = z; q.w = w; q.h = h; q.r = r; q.g = g; q.b = b; q.angle = angle; q.cone = cone;
  };
  // A red one at the back, a cone ahead that starts on the bonnet, and the beacon of the police.
  const car = (c, i, hour, ms) => {
    const v = c.vehicle, half = v.length / 2, moto = v.kind === "moto";
    if (v.id === "police") { const f = Math.floor(ms / BEACON_MS) % 2 ? RED : BLUE; offer(c.x, c.y, 0, 170, 170, f[0], f[1], f[2]); }
    if (!headsOn(hour, i)) return;
    const long = moto ? 170 : 240, ahead = half - 7 + long / 2;
    offer(c.x + c.hx * ahead, c.y + c.hy * ahead, 0, moto ? 100 : 170, long, HEAD[0], HEAD[1], HEAD[2], c.angle, 2);
    offer(c.x - c.hx * half, c.y - c.hy * half, 0, v.width * 1.7, 34, TAIL[0], TAIL[1], TAIL[2], c.angle);
  };
  // Traffic lights keep their colours: each bar gets a light its own size that undoes the night there.
  // They come on top of MAX_LIGHTS, being tiny.
  const signal = (gl, m, g, w, h, z) => { const c = SIGNAL[g]; if (c) gl.light(m.x, m.y, z, w, h, c[0] * (1 - sky[0]), c[1] * (1 - sky[1]), c[2] * (1 - sky[2]), m.angle); };

  /** Queues the hour's colour and lights on the renderer. The camera's centre and ground size,
   *  the cars (one that is `inside`, under a roof, shows no lights), Kino and his size, the junctions on screen, their signals and clock (ms). By day it queues nothing. */
  function draw(gl, hour, camX, camY, camW, camH, cars, kinoX, kinoY, kinoSize, junctions, signals, clock) {
    ambientAt(hour, sky);
    gl.ambient(sky[0], sky[1], sky[2]);
    if (sky[2] === 1) return;
    const h = wrap(hour), since = h < 12 ? h + 24 : h, r0 = 1 - sky[0], g0 = 1 - sky[1], b0 = 1 - sky[2];
    view.camX = camX; view.camY = camY; view.w = camW; view.h = camH; view.x = camX - camW / 2; view.y = camY - camH / 2;
    n = 0;
    const k = 1 - sunAt(hour, sun).strength; // his screen does not show while the sun is out
    if (k > 0) offer(kinoX, kinoY, 12, kinoSize * 2.6, kinoSize * 2.6, SCREEN[0] * k, SCREEN[1] * k, SCREEN[2] * k);
    for (let i = 0; i < cars.length; i++) if (cars[i].placed && !cars[i].inside && !cars[i].empty && !covered(cars[i])) car(cars[i], i, hour, clock);
    const c0 = Math.floor((view.x - 128) / CELL), c1 = Math.floor((view.x + view.w + 128) / CELL), r1 = Math.floor((view.y + view.h + 128) / CELL);
    for (let r = Math.floor((view.y - 128) / CELL); r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const cell = grid.get(r * 4096 + c);
      if (cell) for (let i = 0; i < cell.length; i++) { const L = cell[i]; if (since < L.until && lampsOn(hour, L.id)) offer(L.x, L.y, L.z, L.w, L.h, L.r, L.g, L.b, L.angle, L.cone); }
    }
    // When there are too many, the farthest fade out; the reach moves slowly, so one more light does not dim the others at once.
    const want = n > MAX_LIGHTS ? near[MAX_LIGHTS].d : 2 * Math.hypot(camW, camH);
    reach = reach ? reach + (want - reach) * 0.1 : want;
    for (let i = 0; i < n && i < MAX_LIGHTS; i++) {
      const q = near[i], k = Math.min(1, (reach - q.d) / (FADE * reach));
      if (k > 0) gl.light(q.x, q.y, q.z, q.w, q.h, q.r * k * r0, q.g * k * g0, q.b * k * b0, q.angle, q.cone);
    }
    for (let j = 0; j < junctions.length; j++) {
      const { bars } = junctions[j];
      for (let i = 0; i < bars.length; i++) signal(gl, bars[i], shown(signals, bars[i], clock), 48, 20, 0);
    }
  }
  return { list, draw };
}
// The colour a bar shows: a left arrow on its own phase wins over the red. J, dir: a bar of the buses'.
const shown = (signals, { node, J, dir }, ms) => { if (J) return signals.greenAt(J, dir, ms); const g = signals.stateOf(node, ms); return g === 2 ? Math.min(2, signals.leftStateOf(node, ms)) : g; };
