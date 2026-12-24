// The night's lamps: the map's lights in a grid, and the ones to draw each frame (the hour's own light is sun.mjs). Pure; only createLights allocates.
import { MARQUEE_Z, cinemas } from "./cinema.mjs";
import { LEANING, leanZ, reachOf } from "./houses.mjs";
import { createSun, sunAt } from "./sun.mjs";

export const MAX_LIGHTS = 64; // the most seen, running past the busiest junctions
const CELL = 512, FADE = 0.25; // FADE: the part of the reach over which the farthest lights go out
const BULB_FAR = 300; // units: a bulb over its lamp's pool counts as this much farther, so that when there are too many the far bulbs go first
const PATH_EVERY = 224, FRONT_EVERY = 128; // units between the lamps of a path, and between the uplights of a front

const wrap = (hour) => ((hour % 24) + 24) % 24;

const hash = (id, salt) => {
  let h = Math.imul(id + 1, 374761393) ^ Math.imul(salt + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Each lamp has its own moment: on between 17:45 and 18:30, off between 5:45 and 6:15. */
export const lampsOn = (hour, id) => { const h = wrap(hour); return h >= 17.75 + 0.75 * hash(id, 0) || h < 5.75 + 0.5 * hash(id, 1); };

/** The cars' lamps, each driver at their own moment: on between 17:00 and 17:40, before the street's, off between 6:00 and 6:40. */
export const headsOn = (hour, id) => { const h = wrap(hour); return h >= 17 + 0.67 * hash(id, 0) || h < 6 + 0.67 * hash(id, 1); };

// Colours are light added to the sky's, linear-ish, 0 to 2.
const SODIUM = [1.25, 0.78, 0.36], WARM = [1.15, 0.95, 0.68], COOL = [0.95, 1.02, 1.08], BULB = [1.2, 0.8, 0.42];
const LANTERN = [1.25, 0.72, 0.28], UPLIGHT = [1.25, 0.9, 0.5], POOL = [0.45, 1, 1.15], WINDOW = [0.8, 0.56, 0.3];
const PUMP = [1.05, 1.12, 1.19], STATION = [1.15, 0.95, 0.68], BULBS = [1.6, 1.15, 0.45], PLATE = [1.5, 1.35, 1.1];
const SODIUM_ZONES = new Set(["sancristobal", "candelaria", "restrepo", "fontibon"]); // the rest (Chicó, the offices) is whiter
// u, v: the bulb in the art box (v under 0: up in what rises above it); a mirrored variant has it on the other side. No rgb: by the neighbourhood.
// bulbs: where each is in the drawing, fractions of it from its top left (of the drawings in tools/props/faroles). core:
// the side of the small light on each. The pool of a lamp lies on the ground, POOL_DOWN of its height up from the foot.
const TWIN = { rgb: LANTERN, size: 210, core: 22, bulbs: [[0.125, 0.32], [0.875, 0.32]] };
const LAMPS = { lamp: { size: 340, bulbs: [[0.225, 0.205]] }, streetlamp: { size: 340, bulbs: [[0.114, 0.013]] }, lantern: TWIN, streetlantern: TWIN, pole: { rgb: SODIUM, size: 340, bulbs: [[0.88, 0.1251]], hung: true } };
const POOL_DOWN = 0.3;
const SHOPS = {
  tienda: [0.5, 1.1, 0.6], panaderia: [1.25, 0.85, 0.4], drogueria: [0.45, 1, 1.25], corrientazo: [1.3, 0.62, 0.42],
  super: [1.05, 1.15, 1.25], iglesia: [1.25, 0.9, 0.5],
  banco: [0.95, 0.9, 0.7], taller: [1.15, 0.75, 0.42], gasolinera: [1.3, 1.05, 0.95],
};
for (const rgb of Object.values(SHOPS)) rgb.spill = rgb.map((v, i) => 0.6 * WARM[i] + 0.4 * v); // through the door and the windows
const DOOR_GLOW = [0.65, 0.46, 0.25], DOOR_WIDE = 44, DOOR_LONG = 64;
const HEAD = [1.7, 1.6, 1.35], TAIL = [1, 0.05, 0.03], BLUE = [0, 0.35, 1.7], RED = [1.6, 0, 0.06], CABIN = [0.75, 0.8, 0.85];
const SIGNAL = [[0.8, 1.6, 1], [1.6, 1.4, 0.6], [1.6, 0.7, 0.6]]; // green, yellow, red
const JUNCTION = [0.75, 0.7, 0.6]; // what the lamps of its corners give together, in the middle of a junction
const FLOOR_H = 32, SIGN_Z = 16, STATION_Z = 20, BEACON_MS = 260;
const LAST_SHOWING = 23.5;

/** { list, draw }: list = the map's lights. zoneAt: places.mjs's, for the tone of the street lamps. fronted: the objects whose
 *  sign is on their south front (shops.mjs's frontSigns): no light on their roof. */
export function createLights(objects, PROPS, zoneAt, fronted = new Set(), angle = 0, live = () => undefined) { // angle: of the camera (camera.mjs TURNED); live: of stalls.mjs, whose bulbs go with them
  const sin = Math.sin(angle), cos = Math.cos(angle);
  const list = [], grid = new Map();
  // until: the hour it goes out if that comes before dawn (over 24: after midnight), 30 = stays on till dawn.
  // high: it is on a roof and lights roofs too. far: see BULB_FAR.
  const add = (id, x, y, z, w, h, [r, g, b], k = 1, until = 30, angle = 0, cone = 0, high = 0, far = 0, flicker = false) => {
    const L = { id, x, y, z, w, h, r: r * k, g: g * k, b: b * k, until, angle, cone, high, far, flicker }, key = Math.floor(y / CELL) * 4096 + Math.floor(x / CELL);
    list.push(L);
    (grid.get(key) ?? grid.set(key, []).get(key)).push(L);
  };
  // Light spilling out of the middle of a wall: a cone from just inside it, so that the roof behind stays dark.
  const spill = (id, x, y, w, h, face, wide, long, rgb, k, until, z = 0) => {
    const dx = face === "e" ? 1 : face === "w" ? -1 : 0, dy = face === "s" ? 1 : face === "n" ? -1 : 0, out = long / 2 - 8;
    add(id, x + w / 2 + dx * (w / 2 + out), y + h / 2 + dy * (h / 2 + out), z, wide, long, rgb, k, until, Math.atan2(dx, -dy), 1);
  };
  for (const { id, top, marquee, plate, clapper } of cinemas(objects, FLOOR_H)) {
    const lit = (r, z, more, rgb, high) => add(id, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, z, r.x1 - r.x0 + more, r.y1 - r.y0 + more, rgb, 1, LAST_SHOWING, 0, 0, high);
    lit(marquee, MARQUEE_Z, 170, BULBS, 0); lit(plate, top + SIGN_Z, 90, PLATE, 1); lit(clapper, top + SIGN_Z, 60, PLATE, 1);
  }
  // Who is still up: most go to bed between 21:00 and 22:30, one in eight is up all night.
  const windows = (id, x, y, w, h, face) => { if (hash(id, 2) < 0.45) spill(id, x, y, w, h, face, 90, 80, WINDOW, 1, hash(id, 3) < 0.125 ? 30 : 21 + 1.5 * hash(id, 4)); };
  // A lamp is a pool and, at the bulb, a small bright core that the air makes glow. No two quite alike; one in forty flickers.
  const lampPost = (id, type, x, y, p) => {
    const lamp = LAMPS[type], art = PROPS[type] ?? { w: 0, h: 0 }, [l, r] = reachOf(art, p.variant), high = art.h + (art.rise ?? 0), foot = y + art.h / 2;
    const at = lamp.bulbs.map(([u, v]) => ({ x: x - art.w / 2 - l + (p.variant ? 1 - u : u) * (art.w + l + r), up: (1 - v) * high }));
    const rgb = lamp.rgb ?? (!zoneAt || SODIUM_ZONES.has(zoneAt(x, y).key) ? SODIUM : WARM), k = 0.94 + 0.06 * hash(id, 5), flicker = hash(id, 6) < 1 / 40;
    const z = (up) => (LEANING.has(type) ? leanZ(up) : 0), mid = at.reduce((sum, b) => sum + b.x, 0) / at.length, pool = lamp.size > 300 ? 0.92 * k : k;
    // A pole's lamp hangs from its arm: its light falls a little below the bulb, at the bulb's height, as it was.
    // Turned, the post still rises up the screen from its foot (CITY_VERT): what is `up` over the foot goes west as much as north.
    const up = (L, x, u, more = 0) => add(id, x - u * sin, foot - u * cos + more, ...L);
    if (lamp.hung) up([z(at[0].up), lamp.size, lamp.size, rgb, pool, 30, 0, 0, 0, 0, flicker], mid, at[0].up, 8);
    else up([0, lamp.size, lamp.size, rgb, pool, 30, 0, 0, 0, 0, flicker], mid, POOL_DOWN * high);
    for (const b of at) up([z(b.up), lamp.core ?? 34, lamp.core ?? 34, rgb, 1.6 * k, 30, 0, 0, 0, BULB_FAR, flicker], b.x, b.up);
  };
  // Uplights at the foot of a front, evenly along it.
  const front = (id, x, y, w, h, face, rgb) => {
    const flat = face === "n" || face === "s", n = Math.max(1, Math.round((flat ? w : h) / FRONT_EVERY));
    for (let i = 0; i < n; i++) spill(id, flat ? x + i * w / n : x, flat ? y : y + i * h / n, flat ? w / n : w, flat ? h : h / n, face, 130, 90, rgb, 1, 30, 8);
  };
  for (const o of objects) {
    const { id, type, x, y, w, h, polyline, properties: p } = o, shop = SHOPS[type];
    if (LAMPS[type]) lampPost(id, type, x, y, p);
    else if (shop) {
      const until = type === "gasolinera" ? 30 : type === "super" ? 21 : type === "iglesia" ? 20.5 : 21.7 + 0.6 * hash(id, 3), roof = (p.floors ?? 1) * FLOOR_H + SIGN_Z;
      const onFront = fronted.has(o), faces = p.faces ?? "";
      if (!onFront) add(id, x + w / 2, y + h / 2, roof, 110, 110, shop, 1, until, 0, 0, 1);
      for (const f of onFront && !faces.includes("s") ? faces + "s" : faces) spill(id, x, y, w, h, f, (f === "n" || f === "s" ? w : h) + 60, 110, shop.spill, 1, until);
    } else if (type === "station" || type === "portal") add(id, x + w / 2, y + h / 2, STATION_Z, w + 60, h + 90, STATION, 1, 23.5);
    else if (type === "pump") add(id, x + w / 2, y + h / 2, 14, 170, 170, PUMP);
    else if (type === "house") windows(id, x, y, w, h, p.front === "n" ? "n" : "s");
    else if (type === "door" && !p.shop && p.w) windows(id, p.x0, p.y0, p.w, p.h, p.face);
    else if (type === "stall" || type === "cart") { add(id, x, y, 20, 130, 130, BULB, 1, 21.5 + hash(id, 3)); list.at(-1).live = live(o); }
    else if (type === "court") for (let i = 0; i < 4; i++) add(id, x + w * (i & 1 ? 0.85 : 0.15), y + h * (i & 2 ? 0.85 : 0.15), 40, 220, 220, COOL, 0.8, 23);
    else if (type === "path") {
      let next = PATH_EVERY / 2;
      for (let i = 1; i < polyline.length; i++) {
        const a = polyline[i - 1], b = polyline[i], long = Math.hypot(b.x - a.x, b.y - a.y);
        for (; next < long; next += PATH_EVERY) add(id, x + a.x + (b.x - a.x) * next / long, y + a.y + (b.y - a.y) * next / long, 16, 180, 180, WARM, 0.8);
        next -= long;
      }
    } else if (type === "church" || type === "congress" || type === "museum" || type === "city-hall") { if (p.part === "main") front(id, x, y, w, h, p.front, UPLIGHT); }
    else if (type === "hospital" || type === "police" || type === "police-post" || type === "health-post") { if (p.part === "main") front(id, x, y, w, h, p.front, COOL); }
    else if (type === "statue-base") add(id, x + w / 2, y + h / 2, 8, 240, 240, UPLIGHT, 1);
    else if (type === "fountain" || type === "fountain-stone") add(id, x, y, 8, 110, 110, COOL, 0.9);
    else if (type === "pool") add(id, x, y, 2, 90, 90, POOL, 0.9, 23);
    else if (type === "stop" && p.kind !== "transmikino") add(id, x, y, 24, 130, 130, COOL, 0.8); // a trunk stop is in its station's light
  }

  const margin = list.reduce((most, L) => Math.max(most, L.w, L.h), 0) / 2; // how far past the view a light still reaches it

  // the halls that cars drive through: half a car out, its tail is still under the roof
  const halls = objects.filter((o) => o.type === "portal" && o.properties.sign);
  const covered = (c) => { for (let i = 0; i < halls.length; i++) { const o = halls[i]; if (c.x > o.x - c.vehicle.length / 2 && c.x < o.x + o.w + c.vehicle.length / 2 && c.y > o.y && c.y < o.y + o.h) return true; } return false; };

  // The nearest lights so far, nearest first; one more than are drawn, to know where to fade.
  const near = Array.from({ length: MAX_LIGHTS + 1 }, () => ({ d: 0, x: 0, y: 0, z: 0, w: 0, h: 0, r: 0, g: 0, b: 0, angle: 0, cone: 0, high: 0 }));
  const sun = createSun(), view = { x: 0, y: 0, w: 0, h: 0, camX: 0, camY: 0 };
  let n = 0, reach = 0;
  const offer = (x, y, z, w, h, r, g, b, angle = 0, cone = 0, high = 0, far = 0) => {
    const half = Math.max(w, h) / 2, d = Math.hypot(x - view.camX, y - view.camY) + far;
    // One that is off the screen lights nothing, so dropping it does not show.
    if (x + half < view.x || x - half > view.x + view.w || y + half < view.y || y - half > view.y + view.h) return;
    if (n > MAX_LIGHTS && d >= near[MAX_LIGHTS].d) return;
    let i = n > MAX_LIGHTS ? MAX_LIGHTS : n++;
    const q = near[i];
    for (; i > 0 && near[i - 1].d > d; i--) near[i] = near[i - 1];
    near[i] = q;
    q.d = d; q.x = x; q.y = y; q.z = z; q.w = w; q.h = h; q.r = r; q.g = g; q.b = b; q.angle = angle; q.cone = cone; q.high = high;
  };
  // A red one at the back, a cone ahead that starts on the bonnet, the beacon, and the lit inside of a bus.
  const car = (c, i, hour, ms) => {
    const v = c.vehicle, half = v.length / 2, moto = v.kind === "moto";
    if (v.beacon && (c.siren || !v.lit)) { const f = Math.floor(ms / BEACON_MS) % 2 ? RED : BLUE; offer(c.x, c.y, 0, 170, 170, f[0], f[1], f[2]); } // who has two pictures of its lamps flashes only on a call
    if (!headsOn(hour, i)) return;
    if (v.length > 150 || v.id === "buseta") offer(c.x, c.y, 24, v.width * 1.7, v.length, CABIN[0], CABIN[1], CABIN[2], c.angle);
    const long = moto ? 210 : 300, ahead = half - 7 + long / 2;
    offer(c.x + c.hx * ahead, c.y + c.hy * ahead, 0, moto ? 110 : 180, long, HEAD[0], HEAD[1], HEAD[2], c.angle, 2);
    offer(c.x - c.hx * half, c.y - c.hy * half, 0, v.width * 1.7, 34, TAIL[0], TAIL[1], TAIL[2], c.angle);
  };
  // Traffic lights keep their colours: each bar gets a light its own size, and throws some of it on the asphalt around.
  // They come on top of MAX_LIGHTS, being tiny. k: how much the sun has gone.
  const signal = (gl, m, g, k) => {
    const c = SIGNAL[g];
    if (!c) return;
    gl.light(m.x, m.y, 0, 48, 20, c[0] * k, c[1] * k, c[2] * k, m.angle);
    gl.light(m.x, m.y, 0, 110, 110, c[0] * k * 0.35, c[1] * k * 0.35, c[2] * k * 0.35);
  };

  /** Queues the lights on the renderer. The camera's centre and ground size, the cars (one that is `inside`, under a roof,
   *  shows no lights), the junctions on screen, their signals and clock (ms). In full day it queues nothing. */
  function draw(gl, hour, camX, camY, camW, camH, cars, junctions, signals, clock, spills = null) { // spills: of the open doors (doors.mjs)
    const h = wrap(hour), since = h < 12 ? h + 24 : h;
    if (h >= 7.2 && h < 17) return;
    view.camX = camX; view.camY = camY; view.w = camW; view.h = camH; view.x = camX - camW / 2; view.y = camY - camH / 2;
    n = 0;
    const dusk = 1 - sunAt(hour, sun).strength; // the traffic lights do not show while the sun is out
    if (spills) for (let i = 0; i < spills.n; i++) { // a dim cone out of a door onto the pavement
      const q = spills[i];
      offer(q.x, q.y + DOOR_LONG / 2 - 6, 0, DOOR_WIDE, DOOR_LONG, DOOR_GLOW[0] * q.k, DOOR_GLOW[1] * q.k, DOOR_GLOW[2] * q.k, Math.PI, 1);
    }
    for (let i = 0; i < cars.length; i++) if (cars[i].placed && !cars[i].inside && !cars[i].empty && !covered(cars[i])) car(cars[i], i, hour, clock);
    const c0 = Math.floor((view.x - margin) / CELL), c1 = Math.floor((view.x + view.w + margin) / CELL), r1 = Math.floor((view.y + view.h + margin) / CELL);
    for (let r = Math.floor((view.y - margin) / CELL); r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const cell = grid.get(r * 4096 + c);
      if (cell) for (let i = 0; i < cell.length; i++) {
        const L = cell[i];
        if (since >= L.until || !lampsOn(hour, L.id) || (L.live && !L.live.light)) continue;
        const f = (L.live?.light ?? 1) * (L.flicker && hash(L.id, Math.floor(clock / 110)) < 0.25 ? 0.45 : 1);
        offer(L.x, L.y, L.z, L.w, L.h, L.r * f, L.g * f, L.b * f, L.angle, L.cone, L.high, L.far);
      }
    }
    // When there are too many, the farthest fade out; the reach moves slowly, so one more light does not dim the others at once.
    const want = n > MAX_LIGHTS ? near[MAX_LIGHTS].d : 2 * Math.hypot(camW, camH);
    reach = reach ? reach + (want - reach) * 0.1 : want;
    for (let i = 0; i < n && i < MAX_LIGHTS; i++) {
      const q = near[i], k = Math.min(1, (reach - q.d) / (FADE * reach));
      if (k > 0) gl.light(q.x, q.y, q.z, q.w, q.h, q.r * k, q.g * k, q.b * k, q.angle, q.cone, q.high);
    }
    if (dusk > 0) for (let j = 0; j < junctions.length; j++) {
      const { bars, x0, y0, x1, y1 } = junctions[j];
      for (let i = 0; i < bars.length; i++) signal(gl, bars[i], shown(signals, bars[i], clock), dusk);
      // Exactly the rect it is culled by, so it never pops. Its place is its id; the last 1: it throws no shadow.
      if (lampsOn(hour, y0 * 4096 + x0)) gl.light((x0 + x1) / 2, (y0 + y1) / 2, 0, x1 - x0, y1 - y0, JUNCTION[0], JUNCTION[1], JUNCTION[2], 0, 0, 0, 1);
    }
  }
  return { list, draw };
}
// The colour a bar shows: a left arrow on its own phase wins over the red. J, dir: a bar of the buses'.
const shown = (signals, { node, J, dir }, ms) => { if (J) return signals.greenAt(J, dir, ms); const g = signals.stateOf(node, ms); return g === 2 ? Math.min(2, signals.leftStateOf(node, ms)) : g; };
