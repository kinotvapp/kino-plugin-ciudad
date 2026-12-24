// The neighbours, all of them in parts: legs, torso and head, three layers of sprites/people.webp over one another.
// looks.mjs says what each look wears (WEAR) and each police uniform (POLICE, UNIFORMS), and where each piece is (PARTS,
// HEAD_PIECE, HEAD_AT).
import * as looks from "./looks.mjs";
import { POSE, walkStep } from "./citizens.mjs";
import { dyeOf } from "./clothes.mjs";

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

// Of 45 + d * 4 + k.
const BLOW = { [POSE.GUARD]: 0, [POSE.PUNCH]: 1, [POSE.KICK]: 2, [POSE.HURT]: 3 };

/** p: { look, variant, pose, dir, gait, run }; duty: { onDuty, stop: the arm held out, which is the punch held; crew: at work in an ambulance }. Fills and returns
 *  out: { pose: 0..109, mirror, dye: the row of COLOURS (clothes.mjs), layers: in the order they are drawn, each { x, y, w, h: its rect in the
 *  sheet; dx, dy: its place in the 112 px cell } }; null for who has nothing to wear. */
export function partsOf(p, duty, out, from = looks) {
  const uniform = duty?.onDuty ? from.UNIFORMS?.[from.POLICE?.[p.look]] : undefined;
  const wear = uniform ? uniform.wear : from.WEAR?.[p.look];
  if (!wear) return null;
  const d = p.dir > 4 ? 8 - p.dir : p.dir, mirror = p.dir > 4;
  let k = BLOW[p.pose] ?? -1, pose;
  if (p.pose === POSE.DOWN) pose = 65 + d;
  else {
    const step = walkStep(p);
    if (k < 0 && uniform && duty.stop) k = BLOW[POSE.PUNCH];
    pose = k >= 0 ? 45 + d * 4 + k : step < 0 ? 40 + d : (p.run ? 70 : 0) + d * 8 + step;
  }
  out.pose = pose; out.mirror = mirror; out.dye = uniform ? uniform.dye : dyeOf(p.look, p.variant ?? 0, duty?.crew);
  // The head comes last, over the collar, the shoulders and the back. But for a fist or an arm before the face.
  const under = (k >= 0 && k < 2 && d < 3) || (k === 2 && d === 2), { layers } = out;
  lay(layers[0], from.PARTS, wear[0] + pose, 0, 0, mirror);
  lay(layers[under ? 2 : 1], from.PARTS, wear[1] + pose, 0, 0, mirror);
  lay(layers[under ? 1 : 2], from.PARTS, wear[2] + from.HEAD_PIECE[pose], from.HEAD_AT[pose * 2], from.HEAD_AT[pose * 2 + 1], mirror);
  return out;
}
