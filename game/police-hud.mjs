// What the police put on the screen: the shout over the officer and, while they are out of view, a mark at the edge they come from.
import { toView } from "./fight-hud.mjs";
import { t } from "./kit/text.mjs";

const SAY_MS = 1200, EDGE = 14;

export function createPoliceHud({ police }) {
  let word = "", ms = 0;
  const at = { x: 0, y: 0 };
  // The officer after him nearest to (x, y), or null.
  function nearest(x, y) {
    let best = null, most = Infinity;
    for (const m of police.crew) {
      const d = Math.hypot(m.p.x - x, m.p.y - y);
      if (d < most) { most = d; best = m.p; }
    }
    return best;
  }
  return {
    nearest,
    /** Something to draw, or to clear. */
    get on() { return ms > 0 || police.state === "chase"; },
    /** Every frame, after police.update; true when a shout begins. */
    update(dt) {
      ms -= dt;
      const say = police.say;
      if (!say) return false;
      word = t(say); ms = SAY_MS;
      return true;
    },
    /** (x, y): Kino. */
    draw(ctx, x, y, cam, viewW, viewH) {
      const p = nearest(x, y);
      if (!p) return;
      toView(p.x, p.y - 26, cam, viewW, viewH, at);
      const seen = at.x >= 0 && at.x <= viewW && at.y >= 0 && at.y <= viewH;
      const ex = Math.max(EDGE, Math.min(viewW - EDGE, at.x)), ey = Math.max(EDGE, Math.min(viewH - EDGE, at.y));
      ctx.save();
      if (!seen && police.state === "chase") { // an arrowhead, towards them
        ctx.translate(ex, ey);
        ctx.rotate(Math.atan2(at.y - viewH / 2, at.x - viewW / 2));
        ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-7, 7); ctx.lineTo(-3, 0); ctx.lineTo(-7, -7); ctx.closePath();
        ctx.fillStyle = "#4f8dff"; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.stroke(); ctx.fill();
      }
      ctx.restore();
      if (ms > 0) {
        ctx.save();
        ctx.font = "bold 15px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.lineWidth = 4; ctx.strokeStyle = "#10131c"; ctx.fillStyle = "#ffffff";
        const tx = Math.max(32, Math.min(viewW - 32, at.x)), ty = seen ? at.y : Math.max(EDGE + 18, Math.min(viewH - EDGE - 18, at.y)); // out of view: heard from their side
        ctx.strokeText(word, tx, ty); ctx.fillText(word, tx, ty);
        ctx.restore();
      }
    },
  };
}
