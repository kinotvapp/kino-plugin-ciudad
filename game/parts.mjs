// The neighbours in parts: legs, torso and head, three layers of sprites/people.webp over one another. looks.mjs says
// whose look is drawn so (WEAR) and where each piece is (PARTS, HEAD_PIECE, HEAD_AT); everybody else has the whole cells
// of uniform.mjs.
import * as looks from "./looks.mjs";
import { POSE, walkStep } from "./citizens.mjs";

const CELL = looks.PEOPLE_CELL;
// The sheet in cells, for the renderer: the grid of whole cells is at its top and the pieces are packed below.
export const SHEET_COLS = looks.PEOPLE_W / CELL;
export const SHEET_ROWS = looks.PEOPLE_H / CELL;

/** Where partsOf() writes. */
export const newParts = () => ({ pose: 0, mirror: false, dye: 0, layers: [0, 1, 2].map(() => ({ x: 0, y: 0, w: 0, h: 0, dx: 0, dy: 0 })) });

// Fills out from a piece of PARTS, moved by (mx, my) and flipped about the middle of the cell when mirrored.
function lay(out, parts, piece, mx, my, mirror) {
  const o = piece * 6;
  out.x = parts[o]; out.y = parts[o + 1]; out.w = parts[o + 2]; out.h = parts[o + 3];
  const dx = parts[o + 4] + mx;
  out.dx = mirror ? CELL - dx - out.w : dx; out.dy = parts[o + 5] + my;
}

/** p: { look, pose, dir, gait }. Fills and returns out: { pose: 0..60, mirror, dye, layers: in the order they are drawn,
 *  each { x, y, w, h: its rect in the sheet; dx, dy: its place in the 112 px cell } }; null for who is drawn whole: on
 *  duty, or with no WEAR. */
export function partsOf(p, onDuty, out, from = looks) {
  const wear = onDuty ? null : from.WEAR?.[p.look];
  if (!wear) return null;
  const d = p.dir > 4 ? 8 - p.dir : p.dir, mirror = p.dir > 4;
  let pose;
  if (p.pose === POSE.DOWN) pose = 60;
  else if (p.pose) pose = 45 + d * 3 + (p.pose === POSE.KICK ? POSE.PUNCH : p.pose) - 1;
  else {
    const step = walkStep(p);
    pose = step < 0 ? 40 + d : d * 8 + step;
  }
  out.pose = pose; out.mirror = mirror; out.dye = p.look;
  // The neck is the torso's, and hair hangs over the back and shoulders: the head comes last. But for fists held up before
  // the face, seen from the front.
  const fists = pose >= 45 && pose < 60 && d < 3 && p.pose !== POSE.HURT, { layers } = out;
  lay(layers[0], from.PARTS, wear[0] + pose, 0, 0, mirror);
  lay(layers[fists ? 2 : 1], from.PARTS, wear[1] + pose, 0, 0, mirror);
  lay(layers[fists ? 1 : 2], from.PARTS, wear[2] + from.HEAD_PIECE[pose], from.HEAD_AT[pose * 2], from.HEAD_AT[pose * 2 + 1], mirror);
  return out;
}
