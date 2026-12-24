// The doors of the south fronts, which open when somebody goes in or out. The shut door is in the front's picture (facades.mjs):
// only an open one, or one somebody is behind, is painted over it. Pure but for under() and over(); nothing per frame allocates.
import { DOORWAY } from "./citizens.mjs";
import { KINO_SIZE } from "./camera.mjs";

const OPEN_MS = 350, HOLD_MS = 250;
const NEAR = 8; // u before the wall line: who goes in needs the door no more, so that it shuts over them by when they are gone
const DEEP = 17; // u past it where they are gone (30 behind the wall, less their feet)
const FEET = KINO_SIZE * 0.44, REACH = 48, MOST = 8, SPILLS = 4, CELL = 96;
const SWING = 80 * Math.PI / 180, EDGE = 2 / 120 * 32; // EDGE: what is left of a sliding leaf, u (2 px of its picture)
const PICTURE = 120, CITY_HIGH = 120, HOUSE_HIGH = 56; // px of the fronts' pictures
// The leaves of each picture, in its px: [from, to, the side it goes to on screen: -1 left, 1 right]; top: the px row they begin at.
// A wall shows its picture mirrored (td-mesh.mjs's side): px 0 is at the cell's east end.
const PICTURES = {
  portalBeige: { kind: "portal", top: 51, leaves: [[33, 60, 1], [60, 88, -1]] },
  portalCream: { kind: "portal", top: 51, leaves: [[33, 60, 1], [60, 88, -1]] },
  office: { kind: "office", top: 51, leaves: [[31, 60, 1], [60, 88, -1]] },
  shopBrick: { kind: "brick", top: 51, leaves: [[75, 106, 1]] },
  superDoor: { kind: "super", top: 30, leaves: [[30, 60, 1], [60, 90, -1]] },
  iglesiaDoor: { kind: "iglesia", top: 34, leaves: [[34, 60, 1], [60, 86, -1]] },
  wood: { kind: "wood", top: 16, leaves: [[40, 80, 1]], hinged: true },
  shop: { kind: "shop", top: 18, leaves: [[75, 108, -1]], borrowed: true }, // an open doorway: its leaf is office's, shut or not
};
const BOX_W = 12, BOX_H = 24; // the door before a house whose picture has none (houses.mjs)
const COLONIAL_W = 11, COLONIAL_H = 19; // colonial.mjs's
const ease = (t) => t * t * (3 - 2 * t), clamp = (v) => Math.min(1, Math.max(0, v));
export const isNight = (hour) => hour >= 17.75 || hour < 6;

/** The doors, from the map's objects as drawn: those of type "door" or "entrance" that face south, the front doors of the houses
 *  that do, and the houses' open doorways (their leaf). nameAt, wallAt: facadeWalls's; plain(c, r): the uv of that building's plain wall, if there is one there; lift(c, r, z): how far up the screen a point z
 *  high of that cell's front is drawn. Each: { kind, c, r, cx, y (the wall's line), x0, x1 (its opening), z, s (its top), hinged,
 *  always (its leaf is drawn shut too), leaves: [{ x0, x1, u0, v0, u1, v1, to }], walls: the pieces of front at its sides }. */
export function listDoors({ objects, atlas, tile, floorH, nameAt, wallAt, plain, floorsAt, lift }) {
  const out = [], taken = new Set(), houses = new Map();
  for (const o of objects) if (o.type === "house" && o.w > 0) for (let r = o.y / tile; r < (o.y + o.h) / tile; r++) for (let c = o.x / tile; c < (o.x + o.w) / tile; c++) houses.set(`${c},${r}`, o);
  // The uv of world x on the front of cell c.
  const uAt = (uv, c, x) => uv.u1 - (uv.u1 - uv.u0) * (x - c * tile) / tile;
  const wallOf = (c, r) => wallAt(c, r, "s", 0) ?? plain(c, r);
  // The front at the sides of the opening, up to its top, piece by piece of its cells: what hides who stands behind the wall.
  const walls = (x0, x1, r, z, y) => {
    const list = [];
    for (let [a, end] of [[x0 - 9, x0], [x1, x1 + 9]]) while (a < end) {
      const c = Math.floor(a / tile), b = Math.min(end, (c + 1) * tile), uv = wallOf(c, r); // none: past the building's end
      if (uv) list.push({ y, x0: a, x1: b, u0: uAt(uv, c, a), u1: uAt(uv, c, b), v0: uv.v1 - (uv.v1 - uv.v0) * z / floorH, v1: uv.v1 });
      a = b;
    }
    return list;
  };
  // wide: how far out of the opening the front begins on each side, what is between being frame: pieces of its own.
  const add = (kind, c, r, y, z, hinged, always, leaves, wide = 0, frame = []) => {
    const x0 = Math.min(...leaves.map((l) => l.x0)), x1 = Math.max(...leaves.map((l) => l.x1));
    out.push({ kind, c, r, cx: (x0 + x1) / 2, y, x0, x1, z, s: lift(c, r, z), hinged, always, leaves, walls: [...walls(x0 - wide, x1 + wide, r, z, (r + 1) * tile), ...frame], t: 0, hold: 0, need: false, deep: -1 });
  };
  const picture = (c, r) => {
    const at = nameAt(c, r, "s", 0), p = at && PICTURES[at.name], key = `${c},${r}`;
    if (!p || taken.has(key)) return;
    taken.add(key);
    const house = at.name === "wood" || at.name === "shop", high = house ? HOUSE_HIGH : CITY_HIGH;
    const uv = house ? atlas.facade.house[at.name][at.colour] : atlas.facade.city[at.name] ?? atlas.facade.site[at.name], z = floorH * (high - p.top) / high;
    const worldX = (px) => (c + 1) * tile - px * tile / PICTURE;
    const leaves = p.leaves.map(([from, to, side]) => {
      const x0 = worldX(to), x1 = worldX(from);
      if (p.borrowed) {
        const o = atlas.facade.city.office, u = (px) => o.u0 + (o.u1 - o.u0) * px / PICTURE;
        return { x0, x1, u0: u(88), u1: u(60), v0: o.v0 + (o.v1 - o.v0) * 51 / CITY_HIGH, v1: o.v1, to: side };
      }
      return { x0, x1, u0: uAt(uv, c, x0), u1: uAt(uv, c, x1), v0: uv.v0 + (uv.v1 - uv.v0) * p.top / high, v1: uv.v1, to: side };
    });
    add(p.kind, c, r, (r + 1) * tile, z, !!p.hinged, !!p.borrowed, leaves);
  };
  for (const o of objects) {
    const { type, x, y, w, h, properties: p = {} } = o;
    if ((type === "door" || type === "entrance") && p.face === "s" && p.w && !p.use && p.shop !== "cine") picture(Math.floor(x / tile), (p.y0 + p.h) / tile - 1);
    else if (type === "house" && w > 0 && p.style !== "tower") {
      const colonial = p.style === "colonial", { exit } = o; // exit: the door on this side of one that faces elsewhere (entrances.mjs)
      if (!exit && (colonial ? p.front !== "s" : p.front === "n")) continue;
      const at = exit?.x ?? x + (p.garage && !colonial ? w / 4 : w / 2), c = Math.floor(at / tile), r = (y + h) / tile - 1;
      if (floorsAt(c, r + 1)) continue; // something stands against it
      if (colonial) { // colonial.mjs's: one plank of its colour
        const uv = atlas.colonial.ink.wood[(p.color ?? 1) % 8], line = y + h + 1;
        add("colonial", c, r, line, COLONIAL_H, true, false, [{ x0: at - COLONIAL_W / 2, x1: at + COLONIAL_W / 2, ...uv, to: 1 }]);
      } else if (nameAt(c, r, "s", 0)?.name === "wood" && at % tile === tile / 2) picture(c, r);
      else {
        // The wood of atlas.door, inside its white frame (10 px of 120 at the sides, 8 over it), which stays. Its knob shows on the
        // left, so it hangs on the right.
        const uv = atlas.door, side = 10 / PICTURE, du = uv.u1 - uv.u0, v0 = uv.v0 + (uv.v1 - uv.v0) * 8 / PICTURE, wide = BOX_W * side, x0 = at - BOX_W / 2, x1 = at + BOX_W / 2, line = y + h + 1;
        add("box", c, r, line, BOX_H * (1 - 8 / PICTURE), true, false, [{ x0: x0 + wide, x1: x1 - wide, u0: uv.u1 - du * side, u1: uv.u0 + du * side, v0, v1: uv.v1, to: 1 }],
          wide, [{ y: line, x0, x1: x0 + wide, u0: uv.u1, u1: uv.u1 - du * side, v0, v1: uv.v1 }, { y: line, x0: x1 - wide, x1, u0: uv.u0 + du * side, u1: uv.u0, v0, v1: uv.v1 }]);
      }
    }
  }
  for (const o of houses.values()) for (let r = o.y / tile; r < (o.y + o.h) / tile; r++) for (let c = o.x / tile; c < (o.x + o.w) / tile; c++) if (nameAt(c, r, "s", 0)?.name === "shop") picture(c, r);
  return out;
}

/** { list, update, cross, plan, under, over, spills }. inside: of the atlas's facade, its left half the room by day, the right by
 *  night. held: how open every door is kept, for pictures (?doors=). */
export function createDoors(list, { inside, held = null }) {
  const grid = new Map(), key = (x, y) => Math.floor(y / CELL) * 4096 + Math.floor(x / CELL);
  for (const d of list) (grid.get(key(d.cx, d.y)) ?? grid.set(key(d.cx, d.y), []).get(key(d.cx, d.y))).push(d);
  const near = (x, y) => {
    let best = null, far = REACH * REACH;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cell = grid.get(key(x + i * CELL, y + j * CELL));
      if (cell) for (let k = 0; k < cell.length; k++) {
        const d = cell[k], q = (d.cx - x) ** 2 + (d.y - y) ** 2;
        if (q < far) { far = q; best = d; }
      }
    }
    return best;
  };
  // The door p is crossing: in, to a point behind its wall; out, down from there. A bus's doorway has none.
  const doorOf = (p) => {
    if (p.move !== DOORWAY) return null;
    const d = near(p.x, p.y);
    return d && (p.leaving ? p.ty < d.y : p.ty > d.y && p.ty > p.y) ? d : null;
  };
  const active = new Set(), shown = [], shut = [], spills = Object.assign([...Array(SPILLS)].map(() => ({ x: 0, y: 0, k: 0, d: 0 })), { n: 0 });
  const crossing = { x: 0, y: 0, scale: 1, behind: false, line: 0, room: 0 };
  let night = false;
  const open = (d) => held ?? ease(d.t);

  function update(dt, people, kino = null) {
    for (const d of active) { d.need = false; d.deep = -1; }
    for (let i = 0; i < people.count; i++) {
      const p = people.at(i), d = doorOf(p);
      if (!d) continue;
      const feet = p.y + FEET;
      active.add(d);
      if (p.leaving ? feet > d.y + NEAR : feet < d.y + NEAR) d.need = true;
      if (feet < d.y) d.deep = Math.max(d.deep, clamp((d.y - feet) / DEEP));
    }
    const at = kino && near(kino.x, kino.y);
    if (at) { active.add(at); at.need = true; }
    for (const d of active) {
      if (d.need) { d.hold = HOLD_MS; d.t = Math.min(1, d.t + dt / OPEN_MS); }
      else if (d.hold > 0) d.hold -= dt;
      else d.t = Math.max(0, d.t - dt / OPEN_MS);
      if (!d.need && d.t === 0 && d.deep < 0) active.delete(d);
    }
  }

  /** Where and how large whoever is going through a door is drawn, or null. behind: past the wall's line, so held at it. line: the wall's. room: how much of the
   *  room's light is on them, by night. */
  function cross(p) {
    const d = doorOf(p);
    if (!d) return null;
    const feet = p.y + FEET, deep = clamp((d.y - feet) / DEEP);
    crossing.scale = 1 - 0.12 * deep;
    crossing.behind = feet < d.y;
    crossing.line = d.y;
    crossing.room = night ? clamp((d.y + 16 - feet) / 16) : 0;
    crossing.x = p.x + (d.cx - 1.5 - p.x) * clamp((d.y + 16 - feet) / 16); // into line with the door
    crossing.y = crossing.behind ? d.y - FEET * crossing.scale - 0.8 : p.y; // 0.8: their soles end a little under their feet
    return crossing;
  }

  // view: the camera's: its middle and the ground's size (with room for the picture's turn).
  const seen = (d, view) => Math.abs(d.cx - view.x) < view.w / 2 + 32 && d.y > view.y - view.h / 2 - 32 && d.y - d.s < view.y + view.h / 2 + 32;
  const far = (d, view) => (d.cx - view.x) ** 2 + (d.y - view.y) ** 2;
  /** Chooses what this frame draws of what `view` shows (at most MOST open ones, the nearest its middle) and returns how many
   *  sprites that takes. */
  function plan(view, hour) {
    night = isNight(hour);
    shown.length = shut.length = 0;
    for (const d of held === null ? active : list) if (seen(d, view) && (open(d) > 0 || d.deep >= 0)) shown.push(d);
    if (shown.length > MOST) { shown.sort((a, b) => far(a, view) - far(b, view)); shown.length = MOST; }
    let n = 0;
    for (const d of shown) n += (open(d) > 0 ? 1 : 0) + d.leaves.length + (d.deep >= 0 ? d.walls.length : 0);
    for (let i = 0; i < list.length; i++) { const d = list[i]; if (d.always && seen(d, view) && !shown.includes(d)) shut.push(d); }
    spills.n = 0;
    if (night) for (const d of shown) {
      const k = open(d), q = far(d, view);
      if (!k || (spills.n === SPILLS && q >= spills[SPILLS - 1].d)) continue;
      let i = spills.n < SPILLS ? spills.n++ : SPILLS - 1;
      const slot = spills[i];
      for (; i > 0 && spills[i - 1].d > q; i--) spills[i] = spills[i - 1];
      spills[i] = slot; slot.x = d.cx; slot.y = d.y; slot.k = k; slot.d = q;
    }
    return n + shut.length;
  }

  // A piece of the front at height 0 to d's top. Its z: over the wall's own depth, under nothing that stands before it.
  const piece = (gl, d, xa, ya, xb, yb, u0, v0, u1, v1, shade) => gl.panel(xa, ya, xb, yb, 0, d.s, 1.6, d.z + 1.6, u0, v0, u1, v1, shade);
  function leaves(gl, d) {
    const k = open(d);
    for (let i = 0; i < d.leaves.length; i++) {
      const l = d.leaves[i], w = l.x1 - l.x0, y = d.y + 0.1;
      if (d.hinged) { // about its hinge, out over the pavement
        const a = k * SWING, out = w * Math.cos(a), down = w * Math.sin(a);
        if (l.to < 0) piece(gl, d, l.x0, y, l.x0 + out, y + down, l.u0, l.v0, l.u1, l.v1, 11);
        else piece(gl, d, l.x1 - out, y + down, l.x1, y, l.u0, l.v0, l.u1, l.v1, 11);
      } else { // behind the wall at its side: less of the picture, never squeezed
        const left = Math.max(EDGE, (1 - k) * w), cut = (l.u1 - l.u0) * (left / w);
        if (l.to < 0) piece(gl, d, l.x0, y, l.x0 + left, y, l.u1 - cut, l.v0, l.u1, l.v1, 11);
        else piece(gl, d, l.x1 - left, y, l.x1, y, l.u0, l.v0, l.u0 + cut, l.v1, 11);
      }
    }
  }
  // The half of `inside` for the hour.
  const room = () => (night ? (inside.u0 + inside.u1) / 2 : inside.u0);
  const half = () => (inside.u1 - inside.u0) / 2;

  /** Before anybody: the rooms behind the open doors, and the leaves of those nobody is behind. */
  function under(gl) {
    for (let i = 0; i < shown.length; i++) {
      const d = shown[i];
      if (open(d) > 0) piece(gl, d, d.x0, d.y + 0.05, d.x1, d.y + 0.05, room(), inside.v0, room() + half(), inside.v1, night ? 1.7 : 1);
      if (d.deep < 0) leaves(gl, d);
    }
    for (let i = 0; i < shut.length; i++) leaves(gl, shut[i]);
  }
  /** After the people: what hides who is past a wall's line, and the room's tint over them: a little darker by day, warm by night. */
  function over(gl) {
    for (let i = 0; i < shown.length; i++) {
      const d = shown[i];
      if (d.deep < 0) continue;
      leaves(gl, d);
      for (let j = 0; j < d.walls.length; j++) { const w = d.walls[j]; piece(gl, d, w.x0, w.y + 0.15, w.x1, w.y + 0.15, w.u0, w.v0, w.u1, w.v1, 11); }
      // The shade: over what of the opening no leaf covers.
      let x0 = d.x0, x1 = d.x1;
      for (let j = 0; j < d.leaves.length; j++) {
        const l = d.leaves[j], wide = d.hinged ? (l.x1 - l.x0) * Math.cos(open(d) * SWING) : Math.max(EDGE, (1 - open(d)) * (l.x1 - l.x0));
        if (l.to < 0) x0 = Math.max(x0, l.x0 + wide); else x1 = Math.min(x1, l.x1 - wide);
      }
      if (x1 - x0 > 0.5) gl.ghost(x0, d.y - d.s, x1, d.y, d.z + 1.8, 1.8, room(), inside.v0 + (inside.v1 - inside.v0) * 0.25, room() + half(), inside.v0 + (inside.v1 - inside.v0) * 0.6, 0.1 + 0.2 * d.deep, d.y); // a plain band of its wall
    }
  }
  return { list, update, cross, plan, under, over, spills };
}
