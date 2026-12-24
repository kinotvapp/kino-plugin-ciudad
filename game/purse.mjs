// Kino's pesos on the #ui canvas and the taking of somebody's: who lies unconscious within reach, one press, his bending.
import { POSE } from "./citizens.mjs";
import { pesos } from "./prices.mjs";

const REACH = 30, BEND_MS = 400, FLOAT_MS = 1000;
const DOWN_FOR_MS = 700; // a mash right after the knock-out is still hitting
const X = 100, Y = 16; // beside the health meter (health-hud.mjs)
const CELL = 192; // one drawing in sprites/rob.png: button, pressed, notes, coin

/** kino: { x, y }; fight: createFight's; clock: its ms; people: createPeople's. */
export function createPurse({ people, citizens, fight, kino, clock, untouchable = () => false }) {
  const { money } = people;
  let bentAt = -Infinity;
  const down = new Map(); // id of the unconscious -> { at they went down, lifted: the finger has been up since }
  const since = (at) => Math.abs(clock.ms - at);

  const out = (p) => p.pose === POSE.DOWN && p.energy === 0 && p.sink === 0 && p.out > 0; // not whoever is being carried

  // The nearest within reach to take something from, or null. Never while a foe stands or a blow is under way: then
  // the button hits.
  function lying() {
    if (!money.read || fight.busy || (fight.foe && fight.foe.pose !== POSE.DOWN)) return null;
    let best = null, bestD = REACH;
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i);
      if (!out(p)) continue;
      const d = Math.hypot(p.x - kino.x, p.y - kino.y), seen = down.get(p.id);
      if (d <= bestD && seen?.lifted && since(seen.at) >= DOWN_FOR_MS && !untouchable(p.id) && money.has(people.who(p.id))) { best = p; bestD = d; }
    }
    return best;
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
    get hand() { return lying() !== null; },
    get bending() { return since(bentAt) < BEND_MS; },
    get moving() { return change() !== null; },
    /** What is painted: "…" until the saved money has been read. */
    get balance() { return money.read ? pesos(money.wallet.balance) : "…"; },
    /** Every frame; held: a finger is on the fist button. */
    update(held) {
      for (let i = 0; i < citizens.count; i++) {
        const p = citizens.at(i);
        if (!out(p)) { down.delete(p.id); continue; }
        let seen = down.get(p.id);
        if (!seen) down.set(p.id, seen = { at: clock.ms, lifted: false });
        if (!held) seen.lifted = true;
      }
    },
    /** The fist button: true when the press was not a punch. */
    press() {
      if (since(bentAt) < BEND_MS) return true;
      const p = lying();
      if (!p) return false;
      bentAt = clock.ms;
      people.rob(p);
      return true;
    },
    /** A coin, "$ 20.000", and under it what came in or went out, rising for a second. sheet: sprites/rob.png. */
    draw(ctx, sheet) {
      const n = change();
      ctx.save();
      if (sheet) { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; ctx.drawImage(sheet, 3 * CELL, 0, CELL, CELL, X - 1, Y - 8, 16, 16); }
      else {
        ctx.beginPath(); ctx.arc(X + 7, Y, 7, 0, 2 * Math.PI);
        ctx.fillStyle = "#f5c518"; ctx.fill();
        ctx.strokeStyle = "#8a6500"; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.font = "bold 13px sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.strokeStyle = "rgba(0,0,0,0.8)"; ctx.lineWidth = 3;
      say(ctx, this.balance, X + 18, Y, "#ffffff");
      if (n !== null) {
        const age = since(money.wallet.last.at) / FLOAT_MS;
        if (sheet) ctx.drawImage(sheet, 2 * CELL, 0, CELL, CELL, X - 2, Y + 15 - 8 * age, 18, 18);
        say(ctx, `${n > 0 ? "+" : "-"}${pesos(Math.abs(n))}`, X + 18, Y + 24 - 8 * age, n > 0 ? "#8ee66b" : "#ff6b6b");
      }
      ctx.restore();
    },
  };
}
