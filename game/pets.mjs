// The dogs and cats near the camera (no DOM, no GL). A dog out with its owner walks in their steps, so it goes only where
// they went and is never alone on the road; a cat keeps to the sidewalk by its house; a few dogs are nobody's. None
// appears or vanishes on screen, except a cat that gets over a wall. Twelve at most, their objects made once.
import { hash, KIND, POSE } from "./citizens.mjs";

const { WALK, CROSS, ROAD } = KIND;
const OUT_WITH_DOG = 6; // of ten dog owners in the street; later their routine says (withDog)
const RARE = new Set(["centro", "chapinero"]), RARE_CAT = 10; // one cat household in ten shows there
const TRAIL = 64, STEP = 4; // points kept of the owner's way, and how far apart
// Where the dog is seen: BESIDE them (left or right) when they go north or south, else BEHIND along the way; FAR behind
// north or south where a wall leaves no room beside (their figure would hide it any closer).
const BESIDE = 20, BEHIND = 22, FAR = 26;
const SIT_MS = 1200, BARK_MS = 2000, GONE_MS = 30000, FLEE_MS = 1200, LOOK_PER_UPDATE = 4, BUCKET = 512;
const FRONT = 0, SIDE = 1, BACK = 2;
const STRAY_COATS = ["brown", "black", "spotted", "golden", "grey"];
const bucket = (bx, by) => by * 1024 + bx;

/** Which of its coat's eleven cells a pet shows: front 0-3 (stand, step, other step, sit), side 4-7, back 8-10. */
export const poseOf = (p) => (p.sit ? (p.view === FRONT ? 3 : 7) : p.view * 4 + p.frame); // nobody sits with their back to us: the side does

// petOf(id): { kind, name, coat: { key } } | null, as on their card. people: homes.json's id -> ["x,y" of the door, unit,
// spouse]. kinds: the walk grid. strays: where the dogs of nobody live.
export function createPets({ petOf, people = {}, zoneAt = () => null, kinds, cols, rows, tile = 32, strays = [], seed = 1, max = 12 }) {
  let s = seed >>> 0 || 1;
  const random = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const pool = Array.from({ length: max }, () => ({ on: false, x: 0, y: 0, kind: "dog", coat: "brown", name: "", role: "own", owner: -1,
    view: FRONT, frame: 0, mirror: false, sit: false, t: 0, walked: 0, still: 0, ox: 0, oy: 0, hx: 0, hy: 0, tx: 0, ty: 0, mode: 0, home: null,
    bx: 0, by: 0, off: 0, side: 1, lag: 0, trail: new Float32Array(2 * TRAIL), head: 0, len: 0 }));
  const known = new Map(); // id -> its pet, or null: whoIs is not asked twice
  const houses = new Map(); // bucket (a number: nothing is built per frame) -> [{ id, x, y, away }]
  for (const [key, entry] of Object.entries(people)) {
    const id = Number(key), [x, y] = entry[0].split(",").map(Number), spouse = entry[2] ?? null;
    if (spouse !== null && spouse < id && people[spouse]) continue; // one pet a home: asked of the lower id
    const k = bucket(Math.floor(x / BUCKET), Math.floor(y / BUCKET));
    (houses.get(k) ?? houses.set(k, []).get(k)).push({ id, x, y, away: 0 });
  }
  const lairs = strays.map((p, i) => ({ id: -2 - i, x: p.x, y: p.y, away: 0, pet: { coat: { key: STRAY_COATS[hash(seed, -2 - i, 41) % 5] }, name: "" } }));
  const list = [], scares = [], scarePool = Array.from({ length: 2 * max }, () => ({ x: 0, y: 0, r: 0 }));
  const spot = { x: 0, y: 0 };
  const api = { list, count: 0, scares, bark: null, update };
  let first = true, clock = 0, barked = -BARK_MS, looks = 0;

  const kindAt = (x, y) => {
    const c = Math.floor(x / tile), r = Math.floor(y / tile);
    return c >= 0 && r >= 0 && c < cols && r < rows ? kinds[r * cols + c] : 0;
  };
  const walk = (x, y) => kindAt(x, y) === WALK;
  const open = (x, y) => walk(x, y) || kindAt(x, y) === CROSS;
  const inRect = (a, x, y) => !!a && x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h;
  const hidden = (view, x, y) => first || !inRect(view, x, y);

  function lookUp(id) {
    let pet = known.get(id);
    if (pet === undefined) {
      if (!first && looks >= LOOK_PER_UPDATE) return undefined; // next time
      looks++;
      known.set(id, pet = petOf(id));
    }
    return pet;
  }

  function has(key, value) {
    for (const p of pool) if (p.on && p[key] === value) return true;
    return false;
  }

  // A free slot; an owner's dog may take that of a cat or a stray nobody sees.
  function slot(view, forOwner) {
    for (const p of pool) if (!p.on) return p;
    if (forOwner) for (const p of pool) if (p.role !== "own" && !inRect(view, p.x, p.y)) return p;
    return null;
  }

  function start(p, kind, coat, name, role, x, y) {
    p.on = true; p.kind = kind; p.coat = coat; p.name = name; p.role = role; p.x = x; p.y = y; p.view = FRONT; p.frame = 0;
    p.mirror = random() < 0.5; p.sit = role !== "own"; p.t = random() * 3000; p.walked = 0; p.still = 0; p.mode = 0; p.head = 0; p.len = 0; p.owner = -1; p.home = null;
  }

  function face(p, dx, dy) {
    if (Math.abs(dx) >= Math.abs(dy)) { p.view = SIDE; p.mirror = dx < 0; } else p.view = dy > 0 ? FRONT : BACK;
  }

  // Towards (x, y) at `speed`; returns whether it got there. Its legs move by the ground covered.
  function go(p, x, y, speed, dt) {
    const dx = x - p.x, dy = y - p.y, left = Math.hypot(dx, dy), reach = speed * dt / 1000;
    if (left < 0.5) return true;
    const k = Math.min(1, reach / left);
    p.x += dx * k; p.y += dy * k;
    face(p, dx, dy);
    p.sit = false; p.walked += left * k;
    p.frame = [1, 0, 2, 0][Math.floor(p.walked / 5) % 4];
    return k === 1;
  }

  const rest = (p, sit) => { p.frame = 0; p.sit = sit; };

  function bark(p) {
    if (clock - barked < BARK_MS) return;
    barked = clock;
    api.bark = p;
  }

  // ---- the dog with its owner: in their steps, and shifted to their side ----
  // follow() moves it along their way (bx, by); it is drawn `off` to the left or right of there.
  function beside(p, o, dt) {
    let want = 0;
    p.lag = BEHIND;
    if (Math.abs(p.hy) >= Math.abs(p.hx)) { // north, south or not yet known
      const fits = (side) => open(o.x + side * BESIDE, o.y) && open(o.x + side * BESIDE, o.y + p.hy * 24);
      if (!fits(p.side) && fits(-p.side)) p.side = -p.side;
      if (fits(p.side)) { want = p.side * BESIDE; p.lag = 0; } else p.lag = FAR;
    }
    p.x = p.bx; p.y = p.by;
    follow(p, o, dt);
    p.bx = p.x; p.by = p.y;
    const ease = 60 * dt / 1000;
    p.off += Math.max(-ease, Math.min(ease, want - p.off));
    while (p.off && !open(p.x + p.off, p.y)) p.off = Math.abs(p.off) <= 4 ? 0 : p.off - Math.sign(p.off) * 4;
    p.x += p.off;
    if (p.sit) face(p, o.x - p.x, 0);
  }

  // Where a dog joins its owner: beside them, else behind; null where neither is sidewalk.
  function place(o) {
    const side = random() < 0.5 ? -1 : 1;
    for (const s of [side, -side]) if (open(o.x + s * BESIDE, o.y)) return { side: s, off: s * BESIDE, y: o.y };
    for (const d of [-FAR, FAR]) if (open(o.x, o.y + d)) return { side, off: 0, y: o.y + d };
    return null;
  }

  function follow(p, o, dt) {
    const moved = Math.hypot(o.x - p.ox, o.y - p.oy);
    p.still = moved > 0.01 ? 0 : p.still + dt;
    if (moved > 0.01) { p.hx = (o.x - p.ox) / moved; p.hy = (o.y - p.oy) / moved; }
    p.ox = o.x; p.oy = o.y;
    const last = 2 * ((p.head + TRAIL - 1) % TRAIL);
    if (!p.len || Math.hypot(o.x - p.trail[last], o.y - p.trail[last + 1]) >= STEP) {
      p.trail[2 * p.head] = o.x; p.trail[2 * p.head + 1] = o.y;
      p.head = (p.head + 1) % TRAIL; p.len = Math.min(TRAIL, p.len + 1);
    }
    // What is left of their way: from the dog along the steps it has still to take, to them.
    let x = p.x, y = p.y, left = 0;
    for (let i = p.len; i > 0; i--) {
      const j = 2 * ((p.head + TRAIL - i) % TRAIL);
      left += Math.hypot(p.trail[j] - x, p.trail[j + 1] - y);
      x = p.trail[j]; y = p.trail[j + 1];
    }
    left += Math.hypot(o.x - x, o.y - y);
    const fighting = o.pose !== POSE.NONE;
    if (fighting) { if (o.pose === POSE.DOWN || o.pose === POSE.HURT || o.pose === POSE.PUNCH) bark(p); p.mode = 0; }
    p.t -= dt;
    if (p.t <= 0) {
      // Now and then it stays behind to sniff (only off the road, with them off it too).
      p.mode = p.mode === 0 && !fighting && walk(p.x, p.y) && walk(o.x, o.y) && random() < 0.4 ? 1 : 0;
      p.t = p.mode ? 1000 + random() * 1500 : 3000 + random() * 4000;
    }
    if (p.mode === 1 && walk(o.x, o.y) && left < 4 * BEHIND) return rest(p, false);
    p.mode = 0;
    if (left <= p.lag + 0.5) {
      // Caught up: it waits, and sits once they stand.
      if (fighting) { face(p, o.x - p.x, o.y - p.y); return rest(p, false); }
      if (p.still > SIT_MS) return rest(p, true);
      return rest(p, p.sit);
    }
    let room = Math.min(left - p.lag, (left > 3 * BEHIND ? 150 : Math.min(150, 45 + left)) * dt / 1000);
    while (room > 1e-6) {
      const at = p.len ? 2 * ((p.head + TRAIL - p.len) % TRAIL) : -1;
      const tx = at < 0 ? o.x : p.trail[at], ty = at < 0 ? o.y : p.trail[at + 1], d = Math.hypot(tx - p.x, ty - p.y);
      if (d <= room) {
        if (d >= 0.5) go(p, tx, ty, d * 1000 / dt, dt);
        room -= d;
        if (at < 0) break;
        p.len--;
      } else { go(p, tx, ty, room * 1000 / dt, dt); break; }
    }
  }

  function owners(dt, citizens, view) {
    for (let i = 0; i < citizens.count; i++) {
      const o = citizens.at(i);
      if (o.id < 0 || o.sink > 0 || has("owner", o.id)) continue;
      const pet = lookUp(o.id);
      if (pet?.kind !== "dog" || !api.withDog(o.id) || !hidden(view, o.x, o.y)) continue;
      const p = slot(view, true);
      if (!p) return;
      const at = place(o);
      if (!at) continue;
      start(p, "dog", pet.coat.key, pet.name, "own", o.x + at.off, at.y);
      p.owner = o.id; p.ox = o.x; p.oy = o.y; p.hx = 0; p.hy = 0;
      p.side = at.side; p.off = at.off; p.bx = o.x; p.by = at.y;
    }
  }

  // ---- cats by their house, and the dogs of nobody ----
  function settle(h, view, area, kind, pet, role) {
    if (h.away > clock || !inRect(area, h.x, h.y) || has("home", h)) return;
    for (let n = 0; n < 8; n++) {
      spot.x = h.x + (random() - 0.5) * 64; spot.y = h.y + (random() - 0.5) * 48;
      if (!walk(spot.x, spot.y) || !hidden(view, spot.x, spot.y)) continue;
      const p = slot(view, false);
      if (!p) return;
      start(p, kind, pet.coat.key, pet.name, role, spot.x, spot.y);
      p.home = h; p.tx = spot.x; p.ty = spot.y;
      return;
    }
  }

  function homesNear(view, area) {
    for (let by = Math.floor(area.y / BUCKET); by <= Math.floor((area.y + area.h) / BUCKET); by++) {
      for (let bx = Math.floor(area.x / BUCKET); bx <= Math.floor((area.x + area.w) / BUCKET); bx++) {
        const near = houses.get(bucket(bx, by));
        if (near) for (const h of near) {
          if (!inRect(area, h.x, h.y)) continue;
          const pet = lookUp(h.id);
          if (pet?.kind !== "cat" || (RARE.has(zoneAt(h.x, h.y)?.key) && hash(seed, h.id, 40) % RARE_CAT)) continue;
          settle(h, view, area, "cat", pet, "cat");
        }
      }
    }
    for (const h of lairs) settle(h, view, area, "dog", h.pet, "stray");
  }

  const away = (p) => { p.on = false; if (p.home) p.home.away = clock + GONE_MS; };

  // One step of a free animal: on sidewalk only (a dog of nobody, too). False when the way is shut.
  function stride(p, x, y, speed, dt) {
    const d = Math.hypot(x - p.x, y - p.y) || 1, reach = Math.min(d, speed * dt / 1000);
    if (!walk(p.x + (x - p.x) / d * Math.max(reach, 6), p.y + (y - p.y) / d * Math.max(reach, 6))) return false;
    go(p, x, y, speed, dt);
    return true;
  }

  // Runs from (x, y): straight away, else slantwise. Nowhere left, or run long enough: over the wall or round the corner, gone.
  function flee(p, x, y, dt) {
    if ((p.still += dt) > FLEE_MS) return away(p);
    const a = Math.atan2(p.y - y, p.x - x);
    for (const turn of [0, 0.8, -0.8, 1.6, -1.6]) if (stride(p, p.x + Math.cos(a + turn) * 40, p.y + Math.sin(a + turn) * 40, 140, dt)) return;
    away(p);
  }

  function cat(p, dt, kino, pigeons) {
    let from = kino.running && Math.hypot(kino.x - p.x, kino.y - p.y) < 80 ? kino : null;
    if (!from) for (const q of pool) if (q.on && q.kind === "dog" && Math.hypot(q.x - p.x, q.y - p.y) < 50) { from = q; break; }
    if (from) { p.mode = 1; p.t = 1500; p.fx = from.x; p.fy = from.y; }
    p.t -= dt;
    if (p.mode === 1) { // running away
      if (p.t > 0) return flee(p, p.fx, p.fy, dt);
      p.mode = 0;
    }
    p.still = 0;
    // A pigeon on the ground nearby: creep up on it. It always gets away.
    let bird = null, best = 90;
    if (pigeons) for (let i = 0; i < pigeons.count; i++) {
      const b = pigeons.list[i], d = Math.hypot(b.x - p.x, b.y - p.y);
      if (!b.flying && d < best) { best = d; bird = b; }
    }
    if (bird) {
      if (best < 22) { scare(bird.x, bird.y, 4); return rest(p, true); }
      if (stride(p, bird.x, bird.y, 14, dt)) return;
    }
    if (p.t <= 0) { // sit, wash, or a few steps about the house
      const r = random();
      p.t = 1500 + random() * 4000;
      p.mode = r < 0.35 ? 2 : r < 0.6 ? 3 : 0;
      if (p.mode === 2) { p.tx = p.home.x + (random() - 0.5) * 96; p.ty = p.home.y + (random() - 0.5) * 64; }
    }
    if (p.mode === 2) { if (!stride(p, p.tx, p.ty, 22, dt) || Math.hypot(p.tx - p.x, p.ty - p.y) < 1) p.mode = 0; return; }
    if (p.mode === 3) { p.view = p.t % 900 < 450 ? FRONT : SIDE; return rest(p, true); } // washing: the head goes to and fro
    rest(p, true);
  }

  function stray(p, dt, kino) {
    const d = Math.hypot(kino.x - p.x, kino.y - p.y);
    if (d < 40 && !kino.running && (kino.vx || kino.vy) && p.mode !== 3) { p.mode = 3; p.t = 8000; } // somebody to walk with
    p.t -= dt;
    if (p.mode === 3 && p.t > 0 && !kino.running) return d > 24 && stride(p, kino.x, kino.y, 70, dt) ? undefined : rest(p, false);
    if (p.t <= 0) {
      p.mode = random() < 0.5 ? 2 : 0;
      p.t = 2000 + random() * 5000;
      if (p.mode === 2) { p.tx = p.home.x + (random() - 0.5) * 320; p.ty = p.home.y + (random() - 0.5) * 240; }
    }
    if (p.mode === 2 && Math.hypot(p.tx - p.x, p.ty - p.y) >= 1 && stride(p, p.tx, p.ty, 32, dt)) return;
    rest(p, true); // lying about
  }

  function scare(x, y, r) {
    if (scares.length >= scarePool.length) return;
    const e = scarePool[scares.length];
    e.x = x; e.y = y; e.r = r;
    scares.push(e);
  }

  // { kino: { x, y, vx, vy, running }, citizens, view: what is on screen, area: what may be soon, pigeons }
  function update(dtMs, { kino, citizens, view, area, pigeons = null }) {
    clock += dtMs;
    looks = 0;
    api.bark = null;
    scares.length = 0;
    owners(dtMs, citizens, view);
    homesNear(view, area);
    for (const p of pool) {
      if (!p.on) continue;
      if (p.role === "own") {
        let o = null;
        for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === p.owner) { o = citizens.at(i); break; }
        if (o && o.sink === 0) beside(p, o, dtMs);
        else if (!inRect(view, p.x, p.y)) away(p);
        else { bark(p); rest(p, false); } // they are gone in front of it: it stays, barking
      } else if (!inRect(area, p.x, p.y)) p.on = false;
      else if (p.role === "cat") cat(p, dtMs, kino, pigeons);
      else stray(p, dtMs, kino);
      // A dog on the move puts up the birds it runs into.
      if (p.on && p.kind === "dog" && !p.sit && pigeons) {
        for (let i = 0; i < pigeons.count; i++) {
          const b = pigeons.list[i];
          if (!b.flying && Math.hypot(b.x - p.x, b.y - p.y) < 28) { scare(p.x, p.y, 30); break; }
        }
      }
    }
    let n = 0;
    for (const p of pool) if (p.on) list[n++] = p;
    list.length = api.count = n;
    first = false;
  }

  api.withDog = (id) => hash(seed, id, 42) % 10 < OUT_WITH_DOG;
  return api;
}

// Where the dogs of nobody live: one for every 150 people, on sidewalks, most in the south and some by the markets.
export function strayHomes({ kinds, cols, rows, tile = 32, people, markets = [], seed = 1 }) {
  const n = Math.round(people / 150), out = [];
  for (let i = 0; out.length < n && i < 4000; i++) {
    const market = markets.length && out.length % 6 === 5, south = out.length % 6 < 4;
    const m = market && markets[out.length % markets.length];
    const c = m ? Math.floor(m.x / tile) + (hash(seed, i, 50) % 9) - 4 : hash(seed, i, 50) % cols;
    const r = m ? Math.floor(m.y / tile) + (hash(seed, i, 51) % 9) - 4 : south ? Math.floor(rows * 0.6) + (hash(seed, i, 51) % Math.ceil(rows * 0.4)) : hash(seed, i, 51) % rows;
    if (c >= 0 && r >= 0 && c < cols && r < rows && kinds[r * cols + c] === WALK) out.push({ x: (c + 0.5) * tile, y: (r + 0.5) * tile });
  }
  return out;
}
