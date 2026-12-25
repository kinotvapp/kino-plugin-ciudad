// Fight controls on the #ui canvas: the fist button, the button over a vehicle he can take, a foe's energy bar and the ground-to-screen mapping.
import { touchButton } from "./kit/touch.mjs";
import { COLOURS, CORNER, colourIndex } from "./health-hud.mjs";
import { GOLD, INK, TEXT, capsule, font, goldButton, orb } from "./ui-look.mjs";

export let R = 30; // of the round buttons on the right
export const MARGIN = 46; // theirs from the corner (ride.mjs has its own)
/** Smaller for a mouse (browser.mjs). Set before createFistButton: what a finger hits stays as made. */
export const setRound = (r) => { R = r; };
/** On a computer (the small buttons), the digit that picks the n-th row, from 1 to 9. */
export function digit(ctx, n, x, y) {
  if (R === 30 || n > 9) return;
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, 6.5, 0, 2 * Math.PI); ctx.fillStyle = "rgba(16,19,28,0.9)"; ctx.fill(); // read on a yellow swatch too
  ctx.font = "bold 10px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#f5c518";
  ctx.fillText(String(n), x, y);
  ctx.restore();
}
/** draw() of an icon made for R = 30, about its button's middle. */
export function shrunk(ctx, x, y, draw) {
  if (R === 30) return draw();
  ctx.save(); ctx.translate(x, y); ctx.scale(R / 30, R / 30); ctx.translate(-x, -y);
  draw();
  ctx.restore();
}
const CELL = 192; // CELL: one state in sprites/fist.png (tools/cut_fist.py)

/**
 * The punch button, bottom right. layout(viewW, viewH) places it, draw(ctx) paints it, `held` while a finger is on it.
 * onPunch fires once per touch, at touch down. visible(): false hides it and ignores touches.
 * image: sprites/fist.png, its first cell the drawing (the disc is ui-look.mjs's). other(): a sheet of the same layout to show instead
 * (sprites/getout.png at the wheel), or null; what a press began with stays until the finger is up.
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
      const down = button.held, own = down ? pressed : other(), y = button.y + (down ? 1.5 : 0);
      ctx.save();
      ctx.globalAlpha = down ? 1 : 0.85;
      orb(ctx, button.x, y, R, !!own && own !== image); // the fist itself is always there
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.drawImage(own ?? image, 0, 0, CELL, CELL, button.x - R, y - R, 2 * R, 2 * R);
      ctx.restore();
    },
    dispose: button.dispose,
  };
}

const W = 64, PAD = 16, H = 30, HIT = 44, TOP = CORNER.h; // of the button over a vehicle. W: its width, unless its word asks for more (PAD around it); HIT: how high a finger hits it; TOP: under health, money and the stars

/**
 * The button over the car or motorbike Kino can take: what it is for, said where the vehicle is.
 * onPress fires once per touch, at touch down; visible(): false hides it and ignores touches. label(): what it says.
 * lit(): gold, else dark with a gold edge; the same shape serves the buttons at the wheel that are on or off.
 */
export function createCarButton({ pointers, onPress, visible, label, lit = () => true }) {
  const at = { x: -1e4, y: -1e4 }; // its middle; nowhere until it is put
  let finger = null, w = W, said = null, wide = Infinity; // w: for the word it last drew; wide: the screen it was last put on
  const offs = [
    pointers.onDown((q) => {
      if (q.claimed || !visible() || Math.abs(q.x - at.x) > w / 2 || Math.abs(q.y - at.y) > HIT / 2) return;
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
      wide = viewW;
      at.x = Math.min(viewW - w / 2, Math.max(w / 2, x));
      at.y = Math.min(viewH - HIT / 2, Math.max(TOP + HIT / 2, y));
      const left = viewW - MARGIN - R - w / 2;
      if (at.x > left && at.y + HIT / 2 > viewH - MARGIN - R) at.x = left;
    },
    /** Over the fist button, with room for its key between the two: where the buttons at the wheel go. */
    above(viewW, viewH) { this.place(viewW - MARGIN, viewH - MARGIN - R - H - 4, viewW, viewH); },
    draw(ctx) {
      if (!visible()) return;
      ctx.save();
      const gold = lit(), text = label();
      ctx.font = font(13, true);
      if (text !== said) { said = text; w = Math.max(W, Math.ceil(ctx.measureText(text).width) + PAD); }
      at.x = Math.min(at.x, wide - w / 2); // it may have grown since it was put
      if (gold) goldButton(ctx, at.x - w / 2, at.y - H / 2, w, H, H / 2, finger !== null);
      else { // off: dark, so that it is read over a light pavement too, with a thin gold edge
        capsule(ctx, at.x - w / 2, at.y - H / 2, w, H);
        if (finger !== null) { ctx.fillStyle = "rgba(255,255,255,0.3)"; ctx.fill(); }
        ctx.strokeStyle = GOLD; ctx.stroke();
      }
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = gold ? INK : TEXT;
      ctx.fillText(text, at.x, at.y);
      ctx.restore();
    },
    dispose() { offs.forEach((f) => f()); },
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
