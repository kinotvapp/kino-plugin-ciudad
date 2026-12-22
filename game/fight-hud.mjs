// Fight controls on the #ui canvas: the fist button, a foe's energy bar and the ground-to-screen mapping.
import { touchButton } from "./kit/touch.mjs";
import { COLOURS, colourIndex } from "./health-hud.mjs";

const R = 30, MARGIN = 46, TAU = Math.PI * 2;

// Rounded box path, filled white and outlined black.
function part(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.arc(x + w - r, y + r, r, -TAU / 4, 0);
  ctx.arc(x + w - r, y + h - r, r, 0, TAU / 4);
  ctx.arc(x + r, y + h - r, r, TAU / 4, TAU / 2);
  ctx.arc(x + r, y + r, r, TAU / 2, TAU * 3 / 4);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
}

// A clenched glove seen from the front, about 38x38 around (0, 0): flared cuff, palm, four curled fingers, thumb across.
function fist(ctx) {
  ctx.fillStyle = "#ffffff"; ctx.strokeStyle = "#000000"; ctx.lineWidth = 2.2; ctx.lineJoin = "round";
  ctx.rotate(-0.12);
  ctx.beginPath(); // cuff, wider at the bottom
  ctx.moveTo(-10, 8); ctx.lineTo(10, 8); ctx.lineTo(14, 19); ctx.quadraticCurveTo(0, 22, -14, 19); ctx.closePath();
  ctx.fill(); ctx.stroke();
  part(ctx, -17, -5, 34, 17, 7); // palm
  part(ctx, -18, -14, 10, 17, 5);
  part(ctx, -9, -18, 10, 21, 5);
  part(ctx, 0, -17, 10, 20, 5);
  part(ctx, 9, -13, 9, 17, 4.5);
  ctx.rotate(-0.1);
  part(ctx, -18, -1, 28, 10, 5); // thumb
  ctx.beginPath(); ctx.moveTo(-4, 14.5); ctx.lineTo(-5, 18); ctx.moveTo(3, 14.5); ctx.lineTo(3.5, 18); ctx.stroke(); // cuff seams
}

/**
 * The punch button, bottom right. layout(viewW, viewH) places it, draw(ctx) paints it, `held` while a finger is on it.
 * onPunch fires once per touch, at touch down. visible(): false hides it and ignores touches.
 */
export function createFistButton({ pointers, onPunch, visible = () => true }) {
  // The kit button sees only unclaimed fingers while shown, so it never takes the joystick's.
  const own = {
    onUp: pointers.onUp,
    onDown: (press) => pointers.onDown((q) => {
      if (q.claimed || !visible()) return;
      const was = button.held;
      press(q);
      if (!was && button.held) onPunch();
    }),
  };
  const button = touchButton({ pointers: own, r: R });
  return {
    get held() { return button.held; },
    layout(viewW, viewH) { button.x = viewW - MARGIN; button.y = viewH - MARGIN; },
    draw(ctx) {
      if (!visible()) return;
      const down = button.held, s = down ? 0.86 : 1;
      ctx.save();
      ctx.translate(button.x, button.y);
      ctx.fillStyle = down ? "rgba(229,57,53,0.8)" : "rgba(0,0,0,0.5)";
      ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = down ? 4 : 2;
      ctx.beginPath(); ctx.arc(0, 0, R - ctx.lineWidth / 2, 0, TAU); ctx.stroke();
      ctx.scale(s, s);
      fist(ctx);
      ctx.restore();
    },
    dispose: button.dispose,
  };
}

/** A foe's energy: a 34x6 bar centred on x, its top at y, frac 0..1. */
export function drawEnergy(ctx, x, y, frac) {
  const f = Math.min(1, Math.max(0, frac));
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.7)"; ctx.fillRect(x - 17, y, 34, 6);
  if (f > 0) { ctx.fillStyle = COLOURS[colourIndex(f, false)]; ctx.fillRect(x - 16, y + 1, 32 * f, 4); }
  ctx.restore();
}

/** Ground point to #ui coordinates; the camera looks straight down and cam is the centre and size of the ground it sees. */
export function toView(x, y, cam, viewW, viewH, out) {
  out.x = ((x - cam.x) / cam.w + 0.5) * viewW;
  out.y = ((y - cam.y) / cam.h + 0.5) * viewH;
  return out;
}
