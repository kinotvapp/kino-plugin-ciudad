// The cell of sprites/people.png for somebody who may be on duty as police (Task 9 says who and when). Beside citizens.mjs'
// cellOf and mirrored, which it gives for everybody else.
import { cellOf, mirrored, POSE } from "./citizens.mjs";
import { BODY, POLICE, UNIFORMS } from "./looks.mjs";

// cellOf numbers ten walking and sixteen fight cells a look; the sheet holds them once a person: walking, then fighting.
// A kick draws as a punch, the pose three cells before it.
const body = (p) => { const n = cellOf(p); return BODY[p.look] + (p.pose ? 10 + (n - 608 - (p.pose === POSE.KICK ? 3 : 0)) % 16 : n % 10); };

/** p: { look, pose, dir, phase }; { onDuty, stop: the arm held out, angry }. Fills and returns `out`: { cell, mirror, dye: the
 *  row of DYES }. */
export function dutyCell(p, { onDuty = false, stop = false, angry = false } = {}, out = {}) {
  const u = onDuty ? UNIFORMS[POLICE[p.look]] : undefined;
  if (!u) { out.cell = body(p); out.mirror = mirrored(p); out.dye = p.look; return out; }
  out.dye = u.dye;
  if (p.pose) {
    const d = p.dir > 4 ? 8 - p.dir : p.dir, pose = p.pose === POSE.KICK ? POSE.PUNCH : p.pose;
    out.cell = u.fight[p.pose === POSE.DOWN ? 15 : d * 3 + pose - 1];
    out.mirror = p.dir > 4;
    return out;
  }
  const d = p.dir > 4 ? 8 - p.dir : p.dir;
  out.cell = u.duty[(angry ? 15 : 0) + (stop ? 10 : (p.phase & 1) * 5) + d];
  out.mirror = p.dir > 4 || (!stop && (p.dir === 0 || p.dir === 4) && p.phase === 3);
  return out;
}
