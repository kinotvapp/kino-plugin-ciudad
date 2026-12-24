// Fight controls on the #ui canvas: the fist button, a foe's energy bar and the ground-to-screen mapping.
import { touchButton } from "./kit/touch.mjs";
import { COLOURS, colourIndex } from "./health-hud.mjs";

export const R = 30, MARGIN = 46; // of the round buttons on the right (ride.mjs has its own)
const CELL = 192; // CELL: one state in sprites/fist.png (tools/cut_fist.py)

/**
 * The punch button, bottom right. layout(viewW, viewH) places it, draw(ctx) paints it, `held` while a finger is on it.
 * onPunch fires once per touch, at touch down. visible(): false hides it and ignores touches.
 * image: sprites/fist.png, the normal cell then the pressed one. other(): a sheet of the same layout to show instead
 * (sprites/rob.png where a press robs), or null; what a press began with stays until the finger is up.
 */
export function createFistButton({ pointers, onPunch, visible = () => true, image, other = () => null }) {
  let pressed = null;
  // The kit button sees only unclaimed fingers while shown, so it never takes the joystick's.
  const own = {
    onUp: pointers.onUp,
    onDown: (press) => pointers.onDown((q) => {
      if (q.claimed || !visible()) return;
      const was = button.held;
      press(q);
      if (!was && button.held) { pressed = other(); onPunch(); }
    }),
  };
  const button = touchButton({ pointers: own, r: R });
  return {
    get held() { return button.held; },
    layout(viewW, viewH) { button.x = viewW - MARGIN; button.y = viewH - MARGIN; },
    draw(ctx) {
      if (!visible()) return;
      const down = button.held;
      ctx.save();
      ctx.globalAlpha = down ? 1 : 0.85;
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.drawImage((down ? pressed : other()) ?? image, down ? CELL : 0, 0, CELL, CELL, button.x - R, button.y - R, 2 * R, 2 * R);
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

/** Ground point to #ui coordinates; the camera looks straight down and cam is the centre and size of the ground it sees. With the
 *  picture turned (clampCamera): cam.angle, and cam.vw/vh the screen's size. rise: so many units up the screen from the point. */
export function toView(x, y, cam, viewW, viewH, out, rise = 0) {
  const w = cam.vw ?? cam.w, h = cam.vh ?? cam.h;
  let dx = x - cam.x, dy = y - cam.y;
  if (cam.angle) { const c = Math.cos(cam.angle), s = Math.sin(cam.angle), t = dx * c - dy * s; dy = dx * s + dy * c; dx = t; }
  out.x = (dx / w + 0.5) * viewW;
  out.y = ((dy - rise) / h + 0.5) * viewH;
  return out;
}

/** toView backwards: the ground point under (vx, vy) of #ui. */
export function fromView(vx, vy, cam, viewW, viewH, out) {
  let dx = (vx / viewW - 0.5) * (cam.vw ?? cam.w), dy = (vy / viewH - 0.5) * (cam.vh ?? cam.h);
  if (cam.angle) { const c = Math.cos(cam.angle), s = Math.sin(cam.angle), t = dx * c + dy * s; dy = dy * c - dx * s; dx = t; }
  out.x = cam.x + dx;
  out.y = cam.y + dy;
  return out;
}
