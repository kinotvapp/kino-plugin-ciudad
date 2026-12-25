// Where to cut off somebody who drives away: a point further on his street, or down a side street of a junction ahead.
import { DIR } from "./lanes.mjs";

export const ROLES = ["behind", "ahead", "left", "right", "far"];

const SLOW = 40; // u/s: slower, he is not driving away
const BESIDE = [0, 1, -1, 2, -2]; // cells to his right, nearest first: against the traffic, his street is the lane beside
const ON = { ahead: 10, far: 18 }, NEAR = 4; // cells on; where the street ends sooner, its last cell if this far
const REACH = 14, ACROSS = 4; // cells to a junction; the most between the two lanes of a crossing street
const DEEP = 5, CLEAR = 2, END = 12; // cells into a side street; at least these past his street's lanes; give up

export function createCutoff({ lanes, tile = 32 }) {
  const { nodes, at, jogs, cols } = lanes;
  const has = (n, d) => at(n.c, n.r, d) >= 0;
  const give = (out, c, r) => { out.x = (c + 0.5) * tile; out.y = (r + 0.5) * tile; return true; };

  const onward = (i, d) => { for (const j of nodes[i].next) if (nodes[j].dir === d) return j; return -1; };
  // the next node along the street; where the lane shifts over (a jog), through its short leg
  function straight(i, d) {
    const j = onward(i, d), n = nodes[i];
    if (j >= 0 || !jogs.has(n.r * cols + n.c)) return j;
    for (const leg of n.next) {
      const b = onward(leg, nodes[leg].dir), k = b < 0 ? -1 : onward(b, d);
      if (k >= 0) return k;
    }
    return -1;
  }

  function further(i, d, cells, out) {
    let k = 0, j;
    while (k < cells && (j = straight(i, d)) >= 0) { i = j; k++; }
    if (k < NEAR) return false;
    // inside a junction: one or two further, onto plain street
    for (let m = 0; m < 2 && (has(nodes[i], (d + 1) % 4) || has(nodes[i], (d + 3) % 4)) && (j = straight(i, d)) >= 0; m++) i = j;
    return give(out, nodes[i].c, nodes[i].r);
  }

  // From a cell of his lane to side s, along the lane going `lane`: false where that only crosses his own street.
  function into(c, r, d, s, lane, out) {
    const [sx, sy] = DIR[s];
    let past = 0;
    for (let k = 0; k < END && (k < DEEP || past < CLEAR) && at(c + sx, r + sy, lane) >= 0; k++) {
      c += sx; r += sy;
      past = at(c, r, d) >= 0 || at(c, r, (d + 2) % 4) >= 0 ? 0 : past + 1;
    }
    return past >= CLEAR && give(out, c, r);
  }

  function aside(i, d, s, out) {
    const back = (s + 2) % 4;
    let other = null, since = 0; // the first cell with only the lane that comes from that side
    for (let k = 1; k <= REACH + ACROSS && (i = straight(i, d)) >= 0; k++) {
      const n = nodes[i];
      if (k <= REACH || other) {
        if (has(n, s) && into(n.c, n.r, d, s, s, out)) return true;
        if (!other && has(n, back)) { other = n; since = k; }
      }
      // no lane leaves to that side: the street is one-way towards his
      if (other && k - since >= ACROSS) { if (into(other.c, other.r, d, s, back, out)) return true; other = null; }
    }
    return !!other && into(other.c, other.r, d, s, back, out);
  }

  return {
    at(role, kino, out) {
      const { x, y, vx, vy } = kino;
      if (role === "behind" || Math.hypot(vx, vy) < SLOW) return false;
      const d = Math.abs(vx) >= Math.abs(vy) ? (vx > 0 ? 1 : 3) : (vy > 0 ? 2 : 0), [rx, ry] = DIR[(d + 1) % 4];
      const c = Math.floor(x / tile), r = Math.floor(y / tile);
      for (const k of BESIDE) {
        const i = at(c + rx * k, r + ry * k, d);
        if (i < 0) continue;
        return role === "left" ? aside(i, d, (d + 3) % 4, out) : role === "right" ? aside(i, d, (d + 1) % 4, out) : further(i, d, ON[role], out);
      }
      return false;
    },
  };
}
