// The cell of sprites/people.png for somebody who may be on duty as police (Task 9 says who and when). Beside citizens.mjs'
// cellOf and mirrored, which it gives for everybody else.
import { cellOf, mirrored, POSE } from "./citizens.mjs";
import { POLICE, UNIFORMS } from "./looks.mjs";

/** p: { look, pose, dir, phase }; { onDuty, stop: the arm held out, angry }. Fills and returns `out`: { cell, mirror }. */
export function dutyCell(p, { onDuty = false, stop = false, angry = false } = {}, out = {}) {
  const u = onDuty ? UNIFORMS[POLICE[p.look]] : undefined;
  if (!u) { out.cell = cellOf(p); out.mirror = mirrored(p); return out; }
  if (p.pose) {
    const side = p.dir === 0 ? 0 : p.dir === 4 ? 2 : 1, pose = p.pose === POSE.KICK ? POSE.PUNCH : p.pose;
    out.cell = u.fight[p.pose === POSE.DOWN ? 9 : side * 3 + pose - 1];
    out.mirror = p.dir > 4;
    return out;
  }
  const d = p.dir > 4 ? 8 - p.dir : p.dir;
  out.cell = u.duty[(angry ? 15 : 0) + (stop ? 10 : (p.phase & 1) * 5) + d];
  out.mirror = p.dir > 4 || (!stop && (p.dir === 0 || p.dir === 4) && p.phase === 3);
  return out;
}
