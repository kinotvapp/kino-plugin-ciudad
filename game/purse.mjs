// Kino's pesos on the #ui canvas and the money of who lies unconscious: a bundle of bills comes out beside them and is
// taken by itself when he passes (no DOM but billsPicture's canvas).
import { KIND, POSE } from "./citizens.mjs";
import { pesos } from "./prices.mjs";
import { CORNER } from "./health-hud.mjs";
import { capsule, font } from "./ui-look.mjs";

const REACH = 26, SEEN_MS = 900, FLY_MS = 220, FLOAT_MS = 1000, HOP_MS = 350;
// Whoever falls slides (to the kerb, too): the bills come out once they lie still, or after MOST_MS anyway.
const FALL_MS = 350, STILL_MS = 150, MOST_MS = 3000;
const AWAY = 18, HALF_W = 7, HALF_H = 5; // from their middle; half of what the bundle covers
const SIDES = [90, 35, 145, 0, 180, -35, -145, -90].map((a) => [Math.cos(a * Math.PI / 180) * AWAY, Math.sin(a * Math.PI / 180) * AWAY]); // below them first
const X = 56, Y = 18.5, H = 21, TEXT_X = X + 22, MOST = CORNER.w - TEXT_X - 6; // beside the face (health-hud.mjs); MOST: of the figures
const CELL = 192; // one drawing in sprites/rob.png: button, pressed, notes, coin

// The bills and their glint, stamped on a free corner of the sprite sheet (gl.stamp) at (0, 320).
export const PICTURE = { x: 0, y: 320, w: 128, h: 64 };
const uv = (x, y, w, h) => ({ u0: x / 1024, v0: (PICTURE.y + y) / 1024, u1: (x + w) / 1024, v1: (PICTURE.y + y + h) / 1024 });
const BILLS = uv(0, 0, 64, 48), GLINT = uv(80, 8, 32, 32);

/** canvas: an empty one; -> the ImageData of PICTURE. */
export function billsPicture(canvas) {
  canvas.width = PICTURE.w; canvas.height = PICTURE.h;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  const box = (colour, x, y, w, h) => { g.fillStyle = colour; g.fillRect(x, y, w, h); };
  for (const [dx, dy, turn, paper] of [[-4, -5, -0.3, "#2f8f45"], [3, -1, 0.2, "#3da852"], [0, 6, -0.04, "#55c265"]]) {
    g.save(); g.translate(32 + dx, 24 + dy); g.rotate(turn);
    box("#0c2411", -24, -13, 48, 26); // the dark outline
    box(paper, -21, -10, 42, 20);
    box("#c9efb9", -18, -7, 36, 14); box(paper, -16, -5, 32, 10);
    box("#e8f7d2", -5, -5, 10, 10); box("#f2c94c", 10, -4, 5, 8); // the face's oval and the gold mark
    g.restore();
  }
  box("#ffffff", 94, 10, 4, 28); box("#ffffff", 82, 22, 28, 4); box("#ffffff", 91, 19, 10, 10);
  return g.getImageData(0, 0, PICTURE.w, PICTURE.h);
}

/** kino: { x, y }; clock: its ms; people: createPeople's; citizens: createCitizens'. */
export function createPurse({ people, citizens, kino, clock, untouchable = () => false }) {
  const { money } = people;
  const down = new Map(); // id of the unconscious -> { at they went down, x, y and since: where and since when they lie still, bill, taken, seen }
  const flying = []; // bills on their way to him: { x, y, at }
  const since = (at) => Math.abs(clock.ms - at);
  let frame = 0, lying = 0, shown = null, written = "…"; // written: of shown, made once

  const out = (p) => p.pose === POSE.DOWN && p.energy === 0 && p.sink === 0 && p.out > 0; // not whoever is being carried

  // Where the bills of who lies at p come to rest: on walkable ground, out of the roadway if any side allows.
  function spot(p) {
    for (const road of [false, true]) for (const [dx, dy] of SIDES) {
      const x = p.x + dx, y = p.y + dy;
      let clear = true;
      for (let k = 0; k < 4 && clear; k++) {
        const kind = citizens.kindAt(x + (k & 1 ? HALF_W : -HALF_W), y + (k & 2 ? HALF_H : -HALF_H));
        clear = kind !== KIND.SOLID && kind !== KIND.WATER && (road || (kind !== KIND.ROAD && kind !== KIND.CROSS));
      }
      if (clear) return { x, y };
    }
    return { x: p.x, y: p.y };
  }

  // The amount that came or went, while it floats, else null.
  function change() {
    const last = money.wallet.last;
    return last && since(last.at) < FLOAT_MS ? last.n : null;
  }

  function say(ctx, text, x, y, colour) {
    ctx.strokeText?.(text, x, y);
    ctx.fillStyle = colour;
    ctx.fillText(text, x, y);
  }

  return {
    /** Bills on the ground or on their way to him: two sprites each, at most. */
    get count() { return lying + flying.length; },
    get moving() { return change() !== null; },
    /** What is painted: "…" until the saved money has been read. */
    get balance() {
      if (money.read && money.wallet.balance !== shown) written = pesos(shown = money.wallet.balance);
      return written;
    },
    /** Every frame; able: he is on foot and can act. The pesos he has just picked up, else 0. */
    update(able) {
      let got = 0;
      frame++; lying = 0;
      for (let i = flying.length - 1; i >= 0; i--) if (since(flying[i].at) >= FLY_MS) flying.splice(i, 1);
      for (let i = 0; i < citizens.count; i++) {
        const p = citizens.at(i);
        if (!out(p)) continue;
        let e = down.get(p.id);
        if (!e) down.set(p.id, e = { at: clock.ms, x: p.x, y: p.y, since: clock.ms, bill: null, taken: false, seen: 0 });
        e.seen = frame;
        if (e.taken) continue;
        if (!e.bill) {
          if (Math.abs(p.x - e.x) + Math.abs(p.y - e.y) > 0.5) { e.x = p.x; e.y = p.y; e.since = clock.ms; }
          if (since(e.at) < MOST_MS && (since(e.at) < FALL_MS || since(e.since) < STILL_MS)) continue;
          if (!money.read || untouchable(p.id) || !money.has(people.who(p.id))) continue;
          // Whose fault is told now: nobody else can have him down while he lies here.
          e.bill = { ...spot(p), from: { x: p.x, y: p.y }, at: clock.ms, his: people.felledByKino(p.id) };
        }
        lying++;
        const b = e.bill;
        if (!able || since(b.at) < SEEN_MS || Math.min(Math.hypot(b.x - kino.x, b.y - kino.y), Math.hypot(p.x - kino.x, p.y - kino.y)) > REACH) continue;
        const amount = people.rob(p, b.his);
        e.taken = true; lying--;
        if (amount) { flying.push({ x: b.x, y: b.y, at: clock.ms }); got += amount; }
      }
      // Up, carried off or gone: what was not taken went with them.
      for (const [id, e] of down) if (e.seen !== frame) down.delete(id);
      return got;
    },
    /** The bills, as marks on the ground: before the frame's first shadow. shade: brighter than the hour leaves them. */
    ground(gl, shade = 1) {
      const put = (x, y, w, h, q) => gl.quad(x, y, 2, w, h, q.u0, q.v0, q.u1, q.v1, 0, shade);
      for (const { bill: b, taken } of down.values()) {
        if (!b || taken) continue;
        const t = Math.min(1, since(b.at) / HOP_MS), x = b.from.x + (b.x - b.from.x) * t, y = b.from.y + (b.y - b.from.y) * t - 9 * Math.sin(Math.PI * t);
        put(x, y, 17, 12.75, BILLS);
        const g = since(b.at) % 2400 - 1200;
        if (g >= 0 && g < 240) { const s = 7 * Math.sin(Math.PI * g / 240); put(x + 4, y - 3, s, s, GLINT); }
      }
      for (const f of flying) {
        const t = Math.min(1, since(f.at) / FLY_MS), k = 1 - 0.5 * t;
        put(f.x + (kino.x - f.x) * t * t, f.y + (kino.y - f.y) * t * t - 14 * Math.sin(Math.PI * t), 17 * k, 12.75 * k, BILLS);
      }
    },
    /** A capsule with a gold coin and "$ 20.000", and under it what came in or went out, rising for a second. sheet:
     *  sprites/rob.png; below: the stars are there (stars-hud.mjs). */
    draw(ctx, sheet, below = false) {
      const n = change();
      ctx.save();
      ctx.font = font(12, true);
      const figures = Math.min(MOST, ctx.measureText(this.balance).width);
      capsule(ctx, X, Y - H / 2, TEXT_X - X + figures + 6, H);
      const coin = ctx.createRadialGradient(X + 9, Y - 3, 1, X + 11, Y, 8);
      coin.addColorStop(0, "#ffe88f"); coin.addColorStop(0.6, "#ffc21f"); coin.addColorStop(1, "#d18e00");
      ctx.beginPath(); ctx.arc(X + 11, Y, 8, 0, 2 * Math.PI); ctx.fillStyle = coin; ctx.fill();
      ctx.textBaseline = "middle"; ctx.textAlign = "center"; ctx.font = font(11, true); ctx.fillStyle = "#6b4700";
      ctx.fillText("$", X + 11, Y + 0.5);
      ctx.font = font(12, true); ctx.textAlign = "left"; ctx.fillStyle = "#ffffff";
      ctx.fillText(this.balance, TEXT_X, Y + 0.5, MOST);
      if (n !== null) {
        const age = since(money.wallet.last.at) / FLOAT_MS, y = (below ? 66 : 46) - 8 * age;
        if (sheet) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; ctx.drawImage(sheet, 2 * CELL, 0, CELL, CELL, X + 2, y - 9, 18, 18); }
        ctx.strokeStyle = "rgba(0,0,0,0.8)"; ctx.lineWidth = 3;
        say(ctx, `${n > 0 ? "+" : "-"}${pesos(Math.abs(n))}`, TEXT_X, y, n > 0 ? "#8ee66b" : "#ff6b6b");
      }
      ctx.restore();
    },
  };
}
