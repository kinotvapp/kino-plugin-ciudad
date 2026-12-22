// Kino's pesos on the #ui canvas and the taking of somebody's: who lies unconscious within reach, one press, his bending.
import { POSE } from "./citizens.mjs";
import { pesos } from "./prices.mjs";

const REACH = 30, BEND_MS = 400, FLOAT_MS = 1000;
const X = 100, Y = 16; // beside the health meter (health-hud.mjs)

/** kino: { x, y }; fight: createFight's; clock: its ms; people: createPeople's. */
export function createPurse({ people, citizens, fight, kino, clock }) {
  const { money } = people;
  let bentAt = -Infinity, nothingAt = -Infinity;
  const since = (at) => Math.abs(clock.ms - at);

  // Somebody unconscious within reach (the nearest; `full`: with something on them), or null. Never while a foe stands
  // or a blow is under way: then the button hits.
  function lying(full = false) {
    if (fight.busy || (fight.foe && fight.foe.pose !== POSE.DOWN)) return null;
    let best = null, bestD = REACH;
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i);
      if (p.pose !== POSE.DOWN || p.energy !== 0 || p.sink > 0) continue;
      const d = Math.hypot(p.x - kino.x, p.y - kino.y);
      if (d <= bestD && !(full && money.robbed(p.id))) { best = p; bestD = d; }
    }
    return best;
  }

  // The amount that came or went, while it floats, else null.
  function change() {
    const last = money.wallet.last, zero = since(nothingAt) < FLOAT_MS;
    return zero ? 0 : last && since(last.at) < FLOAT_MS ? last.n : null;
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
    get balance() { return money.wallet.balance; },
    /** The fist button: true when the press was not a punch. */
    press() {
      if (since(bentAt) < BEND_MS) return true;
      const p = lying(true) ?? lying();
      if (!p) return false;
      bentAt = clock.ms;
      nothingAt = people.rob(p) ? -Infinity : clock.ms;
      return true;
    },
    /** A coin, "$ 20.000", and under it what came in or went out, rising for a second. */
    draw(ctx) {
      const n = change();
      ctx.save();
      ctx.beginPath(); ctx.arc(X + 7, Y, 7, 0, 2 * Math.PI);
      ctx.fillStyle = "#f5c518"; ctx.fill();
      ctx.strokeStyle = "#8a6500"; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = "bold 13px sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.strokeStyle = "rgba(0,0,0,0.8)"; ctx.lineWidth = 3;
      say(ctx, pesos(money.wallet.balance), X + 18, Y, "#ffffff");
      if (n !== null) {
        const age = since(n === 0 ? nothingAt : money.wallet.last.at) / FLOAT_MS;
        say(ctx, n === 0 ? "0" : `${n > 0 ? "+" : "-"}${pesos(Math.abs(n))}`, X + 18, Y + 24 - 8 * age, n > 0 ? "#8ee66b" : n < 0 ? "#ff6b6b" : "#ffffff");
      }
      ctx.restore();
    },
  };
}
