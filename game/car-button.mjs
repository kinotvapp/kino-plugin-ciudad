// The button over the car or motorbike Kino can take, on the #ui canvas: what it is for, said where the vehicle is.
import { MARGIN, R } from "./fight-hud.mjs";

const W = 64, H = 30, HIT = 44, TOP = 40; // W: room for the longest of its words; HIT: how high a finger hits it; TOP: under health, money and the stars

/** onPress fires once per touch, at touch down; visible(): false hides it and ignores touches. label(): what it says. */
export function createCarButton({ pointers, onPress, visible, label }) {
  const at = { x: -1e4, y: -1e4 }; // its middle; nowhere until it is put
  let finger = null;
  const offs = [
    pointers.onDown((q) => {
      if (q.claimed || !visible() || Math.abs(q.x - at.x) > W / 2 || Math.abs(q.y - at.y) > HIT / 2) return;
      q.claimed = true; // a second finger on a held button is the button's too
      if (finger !== null) return;
      finger = q.id;
      onPress();
    }),
    pointers.onUp((q) => { if (q.id === finger) finger = null; }),
  ];
  return {
    at,
    get held() { return finger !== null; },
    /** Its middle at (x, y), or as near as it is whole on the screen and off the fist button's circle. */
    place(x, y, viewW, viewH) {
      at.x = Math.min(viewW - W / 2, Math.max(W / 2, x));
      at.y = Math.min(viewH - HIT / 2, Math.max(TOP + HIT / 2, y));
      const left = viewW - MARGIN - R - W / 2;
      if (at.x > left && at.y + HIT / 2 > viewH - MARGIN - R) at.x = left;
    },
    draw(ctx) {
      if (!visible()) return;
      const l = at.x - W / 2 + H / 2, r = at.x + W / 2 - H / 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(l, at.y, H / 2, Math.PI / 2, 1.5 * Math.PI);
      ctx.arc(r, at.y, H / 2, -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fillStyle = finger !== null ? "#2b3147" : "rgba(16,19,28,0.92)"; ctx.fill();
      ctx.strokeStyle = "#f5c518"; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = "bold 13px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
      ctx.fillText(label(), at.x, at.y);
      ctx.restore();
    },
    dispose() { offs.forEach((f) => f()); },
  };
}
