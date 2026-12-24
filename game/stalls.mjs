// The street stalls and hot dog carts are there only while somebody serves at them: each comes and goes with a short fade, and with it
// its drawing, its shadow, its night bulb, its veil over Kino and what stops him. The walk grid of the people is frozen: for them it stays.
// Each has one live object, { k: 0 gone to 1 there }, which its pieces carry (houses.mjs's `live`) and whoever draws them reads. Pure.
const NEAR = 64, WAIT_MS = 3000, FADE_MS = 500, AWAY = -1e9; // NEAR: at the seller's cell, or two short of it; WAIT_MS: without a seller before it goes

export function createStalls(objects) {
  const byObject = new Map(), byKey = new Map();
  for (const o of objects) if (o.type === "stall" || o.type === "cart") {
    const s = { k: 0, idle: WAIT_MS, x: o.x, y: o.y, seller: null, art: null, solids: [] };
    byObject.set(o, s); byKey.set(`stall ${Math.round(o.x)},${Math.round(o.y)}`, s);
  }
  const list = [...byObject.values()];
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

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

  /** sells(p, stall): does citizen p serve at it? me: the box of Kino, or of what he drives; it does not appear on him. view: what
   *  is on screen. jump: the streets have just been filled. Whatever is off screen, or then, has no fade and no wait. */
  function update(dt, { citizens, sells, me, view, jump = false }) {
    for (const s of list) {
      let served = false;
      for (let i = 0; s.seller && !served && i < citizens.count; i++) {
        const p = citizens.at(i);
        served = Math.hypot(p.x - s.seller.x, p.y - s.seller.y) <= NEAR && p.sink === 0 && !(p.out > 0) && sells(p, s);
      }
      const at = jump || s.x < view.x || s.x > view.x + view.w || s.y < view.y || s.y > view.y + view.h;
      s.idle = served ? 0 : at ? WAIT_MS : Math.min(WAIT_MS, s.idle + dt);
      let want = served || (s.k > 0 && s.idle < WAIT_MS);
      if (want && s.k === 0) for (const { at: q } of s.solids) if (overlap(q, me)) want = false;
      s.k = at ? Number(want) : Math.max(0, Math.min(1, s.k + (want ? dt : -dt) / FADE_MS));
      for (const { copy, at: q } of s.solids) copy.x = s.k > 0 ? q.x : AWAY;
    }
  }

  /** Those half there, see-through; the whole ones are in the city's own mesh. */
  function draw(gl) {
    for (const s of list) {
      const q = s.art;
      if (!q || s.k <= 0 || s.k >= 1) continue;
      gl.ghost(q.x0, q.y0, q.x1, q.y1, q.quad[0][2], q.quad[2][2], q.uv.u0, q.uv.v0, q.uv.u1, q.uv.v1, s.k, q.y1, true);
    }
  }

  return { list, of: (o) => byObject.get(o), there: (key) => (byKey.get(key)?.k ?? 1) > 0, serve, take, update, draw };
}
