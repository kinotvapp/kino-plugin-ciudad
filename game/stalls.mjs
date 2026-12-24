// The street stalls and hot dog carts are there only while somebody serves at them, and the craft tables, where nobody does, only by
// day: each is shut like the cover of a book and opened again (poseOf), and with its drawing go its shadow, its night bulb, its veil
// over Kino and what stops him. The walk grid of the people is frozen: for them it stays. Each has one live object, { whole, tall,
// light }, which its pieces carry (houses.mjs's `live`) and whoever draws them reads: whole, the city draws it, else draw() does;
// tall, of its shadow; light, of its bulb. Pure.
import { isOpen } from "./prices.mjs";

const NEAR = 64, WAIT_MS = 3000, AWAY = -1e9; // NEAR: at the seller's cell, or two short of it; WAIT_MS: without a seller before it goes
const SPREAD = 10; // game minutes inside its hours, at most, that a craft table opens late and shuts early, so that they do not move as one
// Shutting: it falls (FALL), rebounds (BOUNCE), lies (LIE) and goes (GO). Opening: it comes, lying (COME), and rises (RISE).
const FALL = 450, BOUNCE = 100, LIE = 300, GO = 250, COME = 200, RISE = 550, BACK = 1.2, PEAK = 1 - (2 * BACK) / (3 * (BACK + 1));
const FLAT = FALL + BOUNCE, SHUT = FLAT + LIE + GO, OPEN = COME + RISE;
const STRIPS = 6, LOW = 0.43, FAR = 0.82, DARK = 0.25, SINK = 0.6; // lying: of its height, of its width at the far edge, darker, lower
const rise = (u) => 1 + (BACK + 1) * (u - 1) ** 3 + BACK * (u - 1) ** 2; // 0 to 1, a little past it and back
const clamp = (n) => Math.max(0, Math.min(1, n));

/** How it is at t ms of opening, or of shutting: lie, 0 upright to 1 flat (a little under 0 as it overshoots), and alpha. */
export function poseOf(open, t, out = { lie: 0, alpha: 0 }) {
  if (open) { out.lie = t <= COME ? 1 : t < OPEN ? 1 - rise((t - COME) / RISE) : 0; out.alpha = clamp(t / COME); } else {
    out.lie = t < FALL ? (t / FALL) ** 2 : t < FLAT ? 1 - 0.09 * Math.sin(Math.PI * (t - FALL) / BOUNCE) : 1;
    out.alpha = clamp((SHUT - t) / GO);
  }
  return out;
}

/** The moment of the other way at which it is as at t of this one: it turns round from where it is. */
export function turned(open, t) {
  const { lie, alpha } = poseOf(open, t);
  if (open) return alpha < 1 ? SHUT - alpha * GO : lie >= 1 ? FLAT : FALL * Math.sqrt(Math.max(0, lie));
  if (alpha < 1) return alpha * COME;
  if (lie >= 1) return COME;
  let a = 0, b = PEAK;
  for (let i = 0; i < 20; i++) { const u = (a + b) / 2; if (1 - rise(u) > lie) a = u; else b = u; }
  return COME + a * RISE;
}

/** The page it makes of its drawing q lying so much: STRIPS + 1 rows from the foot line, which never moves, each { y, z, x0, x1, v }. */
export function pageOf(q, lie, rows = []) {
  const angle = lie * Math.PI / 2, sin = Math.sin(angle), l = clamp(lie);
  const high = (q.y1 - q.y0) * (sin < 0 ? 1 - 0.6 * sin : LOW + (1 - LOW) * Math.cos(angle)), far = 1 - (1 - FAR) * sin;
  const mid = (q.x0 + q.x1) / 2, half = (q.x1 - q.x0) / 2, foot = q.quad[2][2] - SINK * l, top = q.quad[0][2] + (foot - q.quad[0][2]) * l;
  for (let i = 0; i <= STRIPS; i++) {
    const s = i / STRIPS, near = 1 / (1 + s * (1 / far - 1)), r = rows[i] ??= {}; // near: how large a part that far up is seen
    r.y = q.y1 - high * s * near / far; r.z = foot + (top - foot) * s; r.x0 = mid - half * near; r.x1 = mid + half * near;
    r.v = q.uv.v1 + (q.uv.v0 - q.uv.v1) * s;
  }
  return rows;
}

// Of the map object: the key of its workplace (places.mjs), of a craft table that of shopping.mjs.
const keyOf = (o) => `${o.type === "crafts" ? "crafts" : "stall"} ${Math.round(o.x)},${Math.round(o.y)}`;
const spread = (o, salt) => (Math.imul((Math.round(o.x) ^ Math.imul(Math.round(o.y), 31)) + salt, 2654435761) >>> 16) % (SPREAD + 1); // always the same for the same table

export function createStalls(objects) {
  const byObject = new Map(), byKey = new Map();
  for (const o of objects) if (o.type === "stall" || o.type === "cart" || o.type === "crafts") {
    const s = { open: false, t: SHUT, whole: false, solid: false, tall: 0, light: 0, idle: WAIT_MS, x: o.x, y: o.y, seller: null, art: null, solids: [],
      hours: o.type === "crafts" ? { late: spread(o, 1), early: spread(o, 2) } : null };
    byObject.set(o, s); byKey.set(keyOf(o), s);
  }
  const list = [...byObject.values()], pose = { lie: 0, alpha: 0 }, rows = [];
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const solidAt = (open, t) => (open ? t > COME : t < FALL); // from the start of its rise until it is flat

  /** places.workplaces(): where each one's seller stands. */
  function serve(places) { for (const w of places) { const s = byKey.get(w.key); if (s) s.seller = w.seller; } }

  /** houseScene's scene: binds each to its drawing and returns { ours(rect), solids }: its rects among the scene's, and copies of them
   *  that go when it goes, for Kino's grids. */
  function take({ veils, solids }) {
    for (const q of veils) if (q.live) q.live.art = q;
    const ours = new Set(), copies = [];
    for (const q of solids) if (q.live) {
      const copy = { x: q.x, y: q.y, w: q.w, h: q.h }; // bucketed where it stands (withRects); the first update() takes it away
      ours.add(q); copies.push(copy); q.live.solids.push({ copy, at: q });
    }
    return { ours: (q) => ours.has(q), solids: copies };
  }

  /** sells(p, stall): does citizen p serve at it? minute: of the game's day, for the craft tables. me: the box of Kino, or of what he
   *  drives; it does not rise under him. view: what is on screen. jump: the streets have just been filled. Whatever is off screen, or
   *  then, is at once open or shut, with no wait. */
  function update(dt, { citizens, sells, minute, me, view, jump = false }) {
    for (const s of list) {
      let served = !!s.hours && isOpen("crafts", null, minute - s.hours.late) && isOpen("crafts", null, minute + s.hours.early);
      for (let i = 0; s.seller && !served && i < citizens.count; i++) {
        const p = citizens.at(i);
        served = Math.hypot(p.x - s.seller.x, p.y - s.seller.y) <= NEAR && p.sink === 0 && !(p.out > 0) && sells(p, s);
      }
      const at = jump || s.x < view.x || s.x > view.x + view.w || s.y < view.y || s.y > view.y + view.h;
      s.idle = served ? 0 : at ? WAIT_MS : Math.min(WAIT_MS, s.idle + dt);
      let want = served || (s.open && s.idle < WAIT_MS), held = false;
      if (want && !s.solid) for (const { at: q } of s.solids) if (overlap(q, me)) held = true;
      if (held && (!s.open || at)) want = false;
      if (at) { s.open = want; s.t = want ? OPEN : SHUT; } else {
        if (want !== s.open) { s.t = turned(s.open, s.t); s.open = want; }
        s.t = Math.min(want ? (held ? COME : OPEN) : SHUT, s.t + dt); // held: it waits, lying, for him to leave
      }
      const { lie, alpha } = poseOf(s.open, s.t, pose);
      s.whole = s.open && s.t >= OPEN;
      s.solid = solidAt(s.open, s.t);
      s.tall = alpha * clamp(Math.cos(lie * Math.PI / 2));
      s.light = alpha * clamp(1 - lie);
      for (const { copy, at: q } of s.solids) copy.x = s.solid ? q.x : AWAY;
    }
  }

  /** Those on their way; the whole ones are in the city's own mesh. */
  function draw(gl) {
    for (const s of list) {
      const q = s.art;
      if (!q || s.whole) continue;
      const { lie, alpha } = poseOf(s.open, s.t, pose);
      if (alpha > 0) gl.page(pageOf(q, lie, rows), q.uv.u0, q.uv.u1, 1 - DARK * clamp(lie), alpha);
    }
  }

  return { list, of: (o) => byObject.get(o), there: (key) => byKey.get(key)?.solid ?? true, serve, take, update, draw };
}
