// The dogs and cats near the camera (no DOM, no GL). A dog out with its owner walks in their steps, so it goes only where
// they went and is never alone on the road; a cat keeps to the sidewalk by its house; a few dogs are nobody's. None
// appears or vanishes on screen, except a cat that gets over a wall. Twelve at most, their objects made once.
import { BODY } from "./stance.mjs";
import { DOORWAY, hash, KIND, POSE } from "./citizens.mjs";
import { PET_POSES } from "./looks.mjs";

const { SOLID, WALK, CROSS } = KIND;
const OUT_WITH_DOG = 6; // of ten dog owners in the street; later their routine says (withDog)
const RARE = new Set(["centro", "chapinero"]), RARE_CAT = 10; // one cat household in ten shows there
const TRAIL = 64, STEP = 4; // points kept of the owner's way, and how far apart
// Where the dog is seen: BESIDE them (left or right) when they go north or south, else BEHIND along the way; FAR behind
// north or south where a wall leaves no room beside (their figure would hide it any closer).
const BESIDE = 20, BEHIND = 22, FAR = 26;
const SIT_MS = 1200, BARK_MS = 2000, GONE_MS = 30000, FLEE_MS = 1200, LOOK_PER_UPDATE = 4, BUCKET = 512;
const FRONT = 0, SLANT = 1; // of the five views s, se, e, ne, n (and, mirrored, the west)
// A view is held this long, and the way must be this far (rad) from it, more than the half of an eighth turn: no flicker.
const TURN_MS = 300, TURN_BY = 0.55, EIGHTH = Math.PI / 4;
const LIE_MS = { dog: 20000, cat: 8000 }; // seated so long, it lies down
const BARK_SHOW = 600, STARTLE_MS = 250; // a bark's drawing; a cat's fright before it runs
const BARKS = 3, CALM_MS = 5000, STAY_MS = 15000, JUMP = 64; // barks an incident; a dog left alone waits this long, then goes home
const ON_TOP = 16, STANDS_MS = 200, BACK_AGAIN = 44; // too close to a standing owner; a lost owner is theirs again this near
// Ground covered in one cycle of the legs; running, the stride grows so that there are CYCLES a second at most (under
// 30 new drawings at 60 fps). Legs still for STILL_MS: standing, not between two steps.
const STRIDE = { dog: 14 * BODY, cat: 10 * BODY }, CYCLES = 4 / BODY, STILL_MS = 120;
const BORED_MS = 30000, FOLLOW_MS = 8000, FILL_MS = 1000; // a stray's company and its not caring; the longest first fill
const STRAY_COATS = ["brown", "black", "spotted", "golden", "grey"];
const bucket = (bx, by) => by * 1024 + bx;
const len = (x, y) => Math.sqrt(x * x + y * y); // Math.hypot makes garbage in V8

/** Which of its coat's drawings a pet shows (PET_POSES): p.gait is where its legs are in their cycle, -1 standing; p.sat how
 *  long it has rested seated; p.jolt what is left of a bark or of a cat's fright. A cat frightened stands arched. */
export function poseOf(p) {
  const at = PET_POSES[p.kind], v = p.view;
  if (p.kind === "cat" ? p.jolt > 0 || (p.mode === 1 && !p.sit && p.gait < 0) : p.jolt > 0 && p.gait < 0) return at.bark[v];
  if (p.sit) return (p.sat >= LIE_MS[p.kind] && !(p.kind === "cat" && p.mode === 3) ? at.lie : at.sit)[v]; // washing, it sits up
  const [first, n] = at.walk[v];
  return p.gait < 0 ? at.stand[v] : first + (p.gait * n | 0);
}

// petOf(id): { kind, name, coat: { key } } | null, as on their card. people: homes.json's id -> ["x,y" of the door, unit,
// spouse]. kinds: the walk grid. strays: where the dogs of nobody live.
export function createPets({ petOf, people = {}, zoneAt = () => null, kinds, cols, rows, tile = 32, strays = [], seed = 1, max = 12 }) {
  let s = seed >>> 0 || 1;
  const random = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const pool = Array.from({ length: max }, () => ({ on: false, x: 0, y: 0, kind: "dog", coat: "brown", name: "", role: "own", owner: -1,
    view: FRONT, gait: -1, went: 0, lx: 0, ly: 0, mirror: false, sit: false, t: 0, walked: 0, still: 0, ox: 0, oy: 0, hx: 0, hy: 0, tx: 0, ty: 0, mode: 0, home: null,
    aside: false, inside: false, turned: 0, sat: 0, jolt: 0, barks: 0, calm: 0, alone: 0, cold: 0, fx: 0, fy: 0, bx: 0, by: 0, off: 0, side: 1, lag: 0, trail: new Float32Array(2 * TRAIL), head: 0, len: 0 }));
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
  let first = true, clock = 0, since = 0, barked = -BARK_MS, looks = 0, deferred = false;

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
      if (looks >= LOOK_PER_UPDATE) { deferred = true; return undefined; } // next time: who() is dear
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
    p.on = true; p.kind = kind; p.coat = coat; p.name = name; p.role = role; p.x = x; p.y = y; p.view = FRONT; p.gait = -1; p.went = -STILL_MS;
    p.mirror = random() < 0.5; p.sit = role !== "own"; p.t = random() * 3000; p.walked = 0; p.still = 0; p.mode = 0; p.head = 0; p.len = 0; p.owner = -1; p.home = null;
    p.turned = -TURN_MS; p.sat = 0; p.jolt = 0; p.aside = p.inside = false; p.barks = 0; p.calm = 0; p.alone = 0; p.cold = 0;
  }

  function face(p, dx, dy) {
    if (!dx && !dy) return;
    // From the south towards the east: the citizens' eight ways.
    const a = Math.atan2(dx, dy), now = p.mirror && p.view % 4 ? 8 - p.view : p.view;
    let off = Math.abs(a - now * EIGHTH) % (8 * EIGHTH);
    if (off > 4 * EIGHTH) off = 8 * EIGHTH - off;
    if (off <= TURN_BY || clock - p.turned < TURN_MS) return;
    const d = Math.round(a / EIGHTH) & 7;
    p.view = d > 4 ? 8 - d : d;
    if (d % 4) p.mirror = d > 4;
    p.turned = clock;
  }

  // Towards (x, y) at `speed`; returns whether it got there.
  function go(p, x, y, speed, dt) {
    const dx = x - p.x, dy = y - p.y, left = len(dx, dy), reach = speed * dt / 1000;
    if (left < 0.5) return true;
    const k = Math.min(1, reach / left);
    p.x += dx * k; p.y += dy * k;
    face(p, dx, dy);
    p.sit = false;
    return k === 1;
  }

  const rest = (p, sit) => { if (sit && !p.sit) p.turned = clock; p.sit = sit; };
  const settled = (p) => p.sit && clock - p.turned < TURN_MS; // just sat down: not up again at once

  function bark(p) {
    if (p.barks >= BARKS || clock - barked < BARK_MS) return;
    p.barks++;
    p.jolt = BARK_SHOW;
    barked = clock;
    api.bark = p;
  }

  // ---- the dog with its owner: in their steps, and shifted to their side ----
  // follow() moves it along their way (bx, by); it is drawn `off` to the left or right of there.
  const fits = (o, hy, side) => open(o.x + side * BESIDE, o.y) && open(o.x + side * BESIDE, o.y + hy * 24);
  // Somebody else walking with them on that side.
  function taken(o, side, citizens) {
    for (let i = 0; i < citizens.count; i++) {
      const q = citizens.at(i), dx = (q.x - o.x) * side;
      if (q !== o && dx > 0 && dx < 40 && Math.abs(q.y - o.y) < 16) return true;
    }
    return false;
  }

  // What the dog notes of its owner: their way, whether they stand, a quarrel; and what it takes into its head.
  function mind(p, o, dt) {
    const moved = len(o.x - p.ox, o.y - p.oy);
    p.still = moved > 0.01 ? 0 : p.still + dt;
    if (moved > 0.01) { p.hx = (o.x - p.ox) / moved; p.hy = (o.y - p.oy) / moved; }
    p.ox = o.x; p.oy = o.y;
    const fighting = o.pose !== POSE.NONE;
    if (fighting) {
      p.calm = 0; p.mode = 0;
      if (o.pose === POSE.DOWN || o.pose === POSE.HURT || o.pose === POSE.PUNCH || o.pose === POSE.KICK) bark(p);
    } else if ((p.calm += dt) > CALM_MS) p.barks = 0;
    p.t -= dt;
    if (p.t <= 0) {
      // Now and then it stays behind to sniff or trots ahead (only off the road, with them off it too).
      const r = random();
      p.mode = p.mode === 0 && !fighting && walk(p.x, p.y) && walk(o.x, o.y) ? (r < 0.3 ? 1 : r < 0.5 ? 2 : 0) : 0;
      p.t = p.mode ? 1000 + random() * 1500 : 3000 + random() * 4000;
    }
  }

  const poor = (p, o, side, citizens) => !fits(o, p.hy, side) || (Math.abs(p.off) < 1 && taken(o, side, citizens));

  // A free spot by a standing owner, the side it is on first, then north or south; false when there is none.
  function spotBeside(p, o, citizens) {
    const side = p.x >= o.x ? 1 : -1;
    for (let k = 0; k < 4; k++) {
      const s = k % 2 ? -side : side;
      p.tx = k < 2 ? o.x + s * BESIDE : o.x; p.ty = k < 2 ? o.y : o.y + s * FAR;
      if (open(p.tx, p.ty) && !(k < 2 && taken(o, s, citizens))) return true;
    }
    return false;
  }

  function beside(p, o, citizens, dt) {
    mind(p, o, dt);
    p.inside = !!o.leaving;
    // Stood on top of them: it steps out beside before it sits, and stays there until they move on.
    if (o.pose !== POSE.NONE || p.still <= STANDS_MS) p.aside = false;
    else if (!p.aside && len(p.x - o.x, p.y - o.y) < ON_TOP) p.aside = spotBeside(p, o, citizens);
    if (p.aside) {
      p.len = 0; p.off = 0;
      if (len(p.tx - p.x, p.ty - p.y) < 0.5) { rest(p, p.still > SIT_MS); if (p.sit) face(p, o.x - p.x, 0); }
      else if (!settled(p)) go(p, p.tx, p.ty, 60, dt);
      p.bx = p.x; p.by = p.y;
      return;
    }
    const north = Math.abs(p.hy) >= Math.abs(p.hx); // or south, or not yet known
    let want = 0;
    p.lag = BEHIND;
    if (north) {
      // The side is chosen while it is behind them, so that it never crosses them: the outer one of two walking together.
      if (poor(p, o, p.side, citizens) && !poor(p, o, -p.side, citizens)) p.side = -p.side;
      if (fits(o, p.hy, p.side)) { want = p.side * BESIDE; p.lag = 0; } else p.lag = FAR;
    }
    // Ahead of them: trotting there beside them, or already there as they turned round (it does not cross back through them).
    let tx = o.x, ty = o.y, lead = false;
    if (o.pose === POSE.NONE && len(p.bx - o.x, p.by - o.y) <= 2 * BEHIND && walk(o.x, o.y)) {
      if (north) { if (p.mode === 2 && want) { ty += Math.sign(p.hy) * BESIDE; lead = true; } }
      else if ((p.bx + p.off - o.x) * p.hx > 4 * Math.abs(p.hx)) { tx += Math.sign(p.hx) * BEHIND; lead = walk(tx, ty); }
      // Straight there, so round no wall's corner: the two side points, as in stride().
      const x = north ? tx + p.off : tx;
      lead &&= walk(x, ty) && walk(x, p.by) && walk(p.bx + p.off, ty);
    }
    if (lead && !north) { p.bx += p.off; p.off = 0; }
    p.x = p.bx; p.y = p.by;
    if (lead) {
      p.len = 0;
      if (settled(p)) { /* a moment */ }
      else if (len(tx - p.x, ty - p.y) < 0.5) rest(p, p.still > SIT_MS);
      else go(p, tx, ty, 90, dt);
    } else follow(p, o, dt);
    p.bx = p.x; p.by = p.y;
    const ease = 60 * dt / 1000;
    p.off += Math.max(-ease, Math.min(ease, want - p.off));
    while (p.off && !open(p.x + p.off, p.y)) p.off = Math.abs(p.off) <= 4 ? 0 : p.off - Math.sign(p.off) * 4;
    p.x += p.off;
    if (p.sit) face(p, o.x - p.x, 0);
  }

  // Its owner drowned, jumped away or is gone while it is seen: it waits there, then makes for home.
  function alone(p, dt) {
    p.bx = p.x; p.by = p.y; p.off = 0;
    if ((p.alone += dt) < STAY_MS) { bark(p); return rest(p, p.barks >= BARKS); }
    const door = people[p.owner]?.[0].split(",");
    if (!door || !stride(p, +door[0], +door[1], 45, dt)) rest(p, true);
  }

  // Where a dog joins its owner: beside them (the outer side first), else behind; null where neither is sidewalk.
  function place(o, citizens) {
    let side = random() < 0.5 ? -1 : 1;
    if (taken(o, side, citizens) && !taken(o, -side, citizens)) side = -side;
    for (let k = 0; k < 2; k++, side = -side) if (open(o.x + side * BESIDE, o.y)) return { side, off: side * BESIDE, y: o.y };
    for (let d = -FAR; d <= FAR; d += 2 * FAR) if (open(o.x, o.y + d)) return { side, off: 0, y: o.y + d };
    return null;
  }

  function follow(p, o, dt) {
    const last = 2 * ((p.head + TRAIL - 1) % TRAIL);
    if (!p.len || len(o.x - p.trail[last], o.y - p.trail[last + 1]) >= STEP) {
      p.trail[2 * p.head] = o.x; p.trail[2 * p.head + 1] = o.y;
      p.head = (p.head + 1) % TRAIL; p.len = Math.min(TRAIL, p.len + 1);
    }
    // What is left of their way: from the dog along the steps it has still to take, to them.
    let x = p.x, y = p.y, left = 0;
    for (let i = p.len; i > 0; i--) {
      const j = 2 * ((p.head + TRAIL - i) % TRAIL);
      left += len(p.trail[j] - x, p.trail[j + 1] - y);
      x = p.trail[j]; y = p.trail[j + 1];
    }
    left += len(o.x - x, o.y - y);
    const fighting = o.pose !== POSE.NONE;
    if (p.mode === 1 && walk(o.x, o.y) && left < 4 * BEHIND) return rest(p, false);
    if (p.mode === 1) p.mode = 0;
    if (left <= p.lag + 0.5) {
      // Caught up: it waits, and sits once they stand.
      if (fighting) { face(p, o.x - p.x - p.off, o.y - p.y); return rest(p, p.barks >= BARKS); } // said its say: it sits by them
      if (p.still > SIT_MS) return rest(p, true);
      return rest(p, p.sit);
    }
    if (settled(p)) return;
    let room = Math.min(left - p.lag, (left > 3 * BEHIND ? 150 : Math.min(150, 45 + left)) * dt / 1000);
    while (room > 1e-6) {
      const at = p.len ? 2 * ((p.head + TRAIL - p.len) % TRAIL) : -1;
      const tx = at < 0 ? o.x : p.trail[at], ty = at < 0 ? o.y : p.trail[at + 1], d = len(tx - p.x, ty - p.y);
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
      const mate = people[o.id]?.[2]; // one dog a home: not while the other of the two has it out
      if (mate != null && has("owner", mate)) continue;
      const pet = lookUp(o.id);
      const comes = o.move === DOORWAY && !o.leaving && kindAt(o.x, o.y) === SOLID; // out of a door with them, from behind the wall
      if (pet?.kind !== "dog" || !api.withDog(o.id) || o.leaving || !(comes || hidden(view, o.x, o.y))) continue;
      const p = slot(view, true);
      if (!p) return;
      const at = comes ? { side: 1, off: 0, y: o.y } : place(o, citizens);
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
          if (pet?.kind !== "cat") continue;
          h.rare ??= RARE.has(zoneAt(h.x, h.y)?.key) && hash(seed, h.id, 40) % RARE_CAT !== 0; // zoneAt makes garbage: asked once
          if (h.rare) continue;
          settle(h, view, area, "cat", pet, "cat");
        }
      }
    }
    for (const h of lairs) settle(h, view, area, "dog", h.pet, "stray");
  }

  const away = (p) => { p.on = false; if (p.home) p.home.away = clock + GONE_MS; };

  // One step of a free animal: on sidewalk only (a dog of nobody, too), round no wall's corner. False when the way is shut.
  function stride(p, x, y, speed, dt) {
    const d = len(x - p.x, y - p.y) || 1, reach = Math.max(Math.min(d, speed * dt / 1000), 6);
    const nx = p.x + (x - p.x) / d * reach, ny = p.y + (y - p.y) / d * reach;
    if (!walk(nx, ny) || !walk(nx, p.y) || !walk(p.x, ny)) return false;
    go(p, x, y, speed, dt);
    return true;
  }

  // A wall (or the corner of a house) within a leap.
  const walled = (p) => kindAt(p.x - 24, p.y) === SOLID || kindAt(p.x + 24, p.y) === SOLID || kindAt(p.x, p.y - 24) === SOLID || kindAt(p.x, p.y + 24) === SOLID;
  const TURNS = [0, 0.8, -0.8, 1.6, -1.6];

  // Runs from (x, y): straight away, else slantwise. It is gone only where that is not seen happening: over a wall, round a
  // corner or out of view.
  function flee(p, view, dt) {
    const unseen = () => walled(p) || !inRect(view, p.x, p.y);
    if ((p.still += dt) > FLEE_MS && unseen()) return away(p);
    const a = Math.atan2(p.y - p.fy, p.x - p.fx);
    for (let i = 0; i < TURNS.length; i++) if (stride(p, p.x + Math.cos(a + TURNS[i]) * 40, p.y + Math.sin(a + TURNS[i]) * 40, 140, dt)) return;
    if (unseen()) away(p); else rest(p, false);
  }

  function cat(p, dt, kino, pigeons, view) {
    let from = kino.running && len(kino.x - p.x, kino.y - p.y) < 80 ? kino : null;
    if (!from) for (const q of pool) if (q.on && q.kind === "dog" && len(q.x - p.x, q.y - p.y) < 50) { from = q; break; }
    if (from) {
      if (p.mode !== 1) p.jolt = STARTLE_MS;
      p.mode = 1; p.t = 1500; p.fx = from.x; p.fy = from.y;
    }
    p.t -= dt;
    if (p.mode === 1) { // running away
      if (p.t > 0) return p.jolt > 0 ? rest(p, false) : flee(p, view, dt); // arched a moment, then away
      p.mode = 0;
    }
    p.still = 0;
    // A pigeon on the ground nearby: creep up on it. It always gets away.
    let bird = null, best = 90;
    if (pigeons) for (let i = 0; i < pigeons.count; i++) {
      const b = pigeons.list[i], d = len(b.x - p.x, b.y - p.y);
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
    if (p.mode === 2) { if (!stride(p, p.tx, p.ty, 22, dt) || len(p.tx - p.x, p.ty - p.y) < 1) p.mode = 0; return; }
    if (p.mode === 3) { p.view = p.t % 900 < 450 ? FRONT : SLANT; return rest(p, true); } // washing: the head goes to and fro
    rest(p, true);
  }

  function stray(p, dt, kino) {
    const d = len(kino.x - p.x, kino.y - p.y);
    if (d < 40 && !kino.running && (kino.vx || kino.vy) && clock >= p.cold) { // somebody to walk with, for a while
      p.mode = 3; p.t = FOLLOW_MS; p.cold = clock + FOLLOW_MS + BORED_MS;
    }
    p.t -= dt;
    if (p.mode === 3 && p.t > 0 && !kino.running) return d > 24 && stride(p, kino.x, kino.y, 70, dt) ? undefined : rest(p, false);
    if (p.t <= 0) {
      p.mode = random() < 0.5 ? 2 : 0;
      p.t = 2000 + random() * 5000;
      if (p.mode === 2) { p.tx = p.home.x + (random() - 0.5) * 320; p.ty = p.home.y + (random() - 0.5) * 240; }
    }
    if (p.mode === 2 && len(p.tx - p.x, p.ty - p.y) >= 1 && stride(p, p.tx, p.ty, 32, dt)) return;
    rest(p, true); // lying about
  }

  function scare(x, y, r) {
    if (scares.length >= scarePool.length) return;
    const e = scarePool[scares.length];
    e.x = x; e.y = y; e.r = r;
    scares.push(e);
  }

  // Out of the way of Kino's car, always and in time: no animal is ever hurt. Returns whether it is at that.
  function leap(p, car, dt) {
    const v = Math.abs(car.speed), way = Math.sign(car.speed) || 1, rx = p.x - car.x, ry = p.y - car.y, gap = (rx * car.hx + ry * car.hy) * way - car.vehicle.length / 2, b = ry * car.hx - rx * car.hy, half = car.vehicle.width / 2 + 12;
    if (Math.abs(b) >= half || gap < -car.vehicle.length - 6 || gap > v * 0.5 + 24) return false;
    const by = (side) => side * half - b, there = (side) => { const k = kindAt(p.x - car.hy * by(side), p.y + car.hx * by(side)); return k === WALK ? 2 : k !== SOLID && k !== KIND.WATER ? 1 : 0; };
    const near = b < 0 ? -1 : 1, side = there(near) >= there(-near) ? near : -near, d = Math.abs(by(side)) + 1, late = gap < v * dt / 500 + 4;
    if (!there(side)) { // walls on both sides: over the car, to behind it
      if (late) { const back = way * (car.vehicle.length / 2 + 14); p.x = car.x - car.hx * back; p.y = car.y - car.hy * back; }
      return late;
    }
    if (walk(p.x, p.y)) { p.tx = p.x; p.ty = p.y; } // back there afterwards, from the road
    go(p, p.x - car.hy * by(side) * 1.05, p.y + car.hx * by(side) * 1.05, late ? d * 2000 / dt : Math.max(260, 1.5 * d * v / gap), dt);
    p.mode = 1; p.t = 1500; p.fx = car.x; p.fy = car.y; p.still = 0;
    return true;
  }

  // Its legs move by the ground it covered in this update, however it did.
  function legs(p, dt) {
    const moved = len(p.x - p.lx, p.y - p.ly);
    // Rested: long since it went anywhere, seated; up for a sniff where it is does not end that.
    if (moved > dt / 500) p.sat = 0; else if (p.sit) p.sat += dt;
    if (!p.sit && moved > dt / 500) { // over 2 u/s
      p.went = clock;
      p.walked = (p.walked + Math.min(moved / STRIDE[p.kind], CYCLES * dt / 1000)) % 1;
      p.gait = p.walked;
    } else if (p.sit || clock - p.went >= STILL_MS) p.gait = -1;
  }

  // { kino: { x, y, vx, vy, running }, citizens, view: what is on screen, area: what may be soon, pigeons, car: the one he drives, or null }
  function update(dtMs, { kino, citizens, view, area, pigeons = null, car = null }) {
    clock += dtMs;
    looks = 0;
    deferred = false;
    api.bark = null;
    scares.length = 0;
    owners(dtMs, citizens, view);
    homesNear(view, area);
    for (const p of pool) {
      if (!p.on) continue;
      p.lx = p.x; p.ly = p.y;
      if (p.jolt > 0) p.jolt -= dtMs;
      if (car && leap(p, car, dtMs)) { legs(p, dtMs); continue; }
      if (p.role === "own") {
        let o = null;
        for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === p.owner) { o = citizens.at(i); break; }
        // Lost, and back near the dog from anywhere: theirs again, its old way forgotten.
        if (o && o.sink === 0 && len(o.x - p.ox, o.y - p.oy) > JUMP && len(o.x - p.x, o.y - p.y) <= BACK_AGAIN) {
          p.ox = o.x; p.oy = o.y; p.len = 0; p.bx = p.x; p.by = p.y; p.off = 0;
        }
        if (o && o.sink === 0 && len(o.x - p.ox, o.y - p.oy) <= JUMP) { p.alone = 0; beside(p, o, citizens, dtMs); }
        else if (!inRect(view, p.x, p.y)) away(p);
        else if (p.inside) { p.x = p.bx; p.y = p.by; if (go(p, p.ox, p.oy, 60, dtMs)) away(p); p.bx = p.x; p.by = p.y; } // after them, through the door
        else alone(p, dtMs);
      } else if (!inRect(area, p.x, p.y)) p.on = false;
      else if (p.mode === 1 && !walk(p.x, p.y)) go(p, p.tx, p.ty, 140, dtMs);
      else if (p.role === "cat") cat(p, dtMs, kino, pigeons, view);
      else stray(p, dtMs, kino);
      if (p.on && car) leap(p, car, dtMs); // who has just stepped in
      legs(p, dtMs);
      // A dog on the move puts up the birds it runs into.
      if (p.on && p.kind === "dog" && !p.sit && pigeons) {
        for (let i = 0; i < pigeons.count; i++) {
          const b = pigeons.list[i];
          if (!b.flying && len(b.x - p.x, b.y - p.y) < 28) { scare(p.x, p.y, 30); break; }
        }
      }
    }
    let n = 0;
    for (const p of pool) if (p.on) list[n++] = p;
    list.length = api.count = n;
    first = first && deferred && clock - since < FILL_MS; // the first fill goes on while there is still somebody to ask about
  }

  /** After a respawn or a jump: the animals of the new place are there at once, as at the start. */
  api.reset = () => {
    for (const p of pool) p.on = false;
    list.length = api.count = 0;
    first = true; since = clock;
  };
  api.withDog = (id) => hash(seed, id, 42) % 10 < OUT_WITH_DOG;
  return api;
}

// The people's batch writes no depth: the later one covers. `order` comes near first (citizens.order()), the animals in any
// order; `out`, an array kept by the caller, gets them all far to near. No garbage: an insertion into a sorted list.
export function farToNear(out, order, pets, count) {
  let n = 0;
  for (let i = order.length - 1; i >= 0; i--) out[n++] = order[i];
  for (let k = 0; k < count; k++) {
    const p = pets[k];
    let j = n++;
    for (; j > 0 && out[j - 1].y > p.y; j--) out[j] = out[j - 1];
    out[j] = p;
  }
  out.length = n;
  return out;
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
