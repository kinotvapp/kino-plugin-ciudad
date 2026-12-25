// The minimap, top right on a canvas of its own (#mini, under #ui, so that it never makes #ui repaint): the city round him on
// sprites/map.webp, the way, the places near, the missions and where he goes; under it a box with what is left of the way.
//
// createMinimap({ canvas, lang }) -> { picture, layout(view, dpr), hit(x, y), show(on), update(now, state) }
//   picture     sprites/map.webp, set when it arrives; until then the ground is plain
//   layout      view: fitScreen's; dpr: css to device px. Places the canvas as #ui is placed
//   hit(x, y)   in view units: on the circle or the box under it, while shown
//   update      now in ms; state { x, y, angle, driving, guide, sites, signs, missions: [{ x, y, main }],
//                                  box: { lines: [string], metres, turn, afoot, carrying } | null, key: string | null }
//                                  box.metres: as map-marks.mjs's metres() gives them
// createBoxWords({ lang }) -> (guide, story, arrived) => state.box: the goal or the name, the metres, the turn, that he is to go on
//   on foot and what he carries, or that he is there; with a mission under way and its way taken off, the goal and what he carries. One object, reused: called every frame, it makes nothing while the words are the same
import { TURNED } from "./camera.mjs";
import { easeTo } from "./kit/td-math.mjs";
import { t } from "./kit/text.mjs";
import { MAP_CORNER } from "./health-hud.mjs";
import { distance, drawMe, drawMission, drawPin, drawSign, drawWay, metres, spread } from "./map-marks.mjs";
import { block } from "./story-hud.mjs";
import { GOLD, SOFT, TEXT, font, glass } from "./ui-look.mjs";

const R = 52, EDGE = 8, BOX_W = 140, BOX_Y = 118, PAD = 7, LINE = 13;
const W = BOX_W + EDGE, H = MAP_CORNER.h; // of the canvas, in view units
const WALK = 2.6, DRIVE = 1.9; // view units a cell (32 world units), on foot and at the wheel
const PX = 6 / 32; // px of the picture a world unit
const EVERY = 50, ZOOM_MS = 300, GAP = 18, SIGN = 10, RIM = R - 4;
const GROUND = "#111a30", NAME = font(11, true), SMALL = font(10), METRES = font(11);
const CARRY = { es: "Lleva: ", en: "Carrying: " }, ARRIVED = { es: "Llegó", en: "You have arrived" }, AFOOT = { es: "Siga a pie", en: "Go on on foot" };

export function createBoxWords({ lang } = {}) {
  const box = { lines: [""], metres: null, turn: null, afoot: null, carrying: null };
  // t() makes objects: only when the { es, en } it is asked about is another.
  const once = () => { let from = null, said = null; return (source) => { if (source !== from) { from = source; said = source && t(source, lang); } return said; }; };
  const name = once(), thing = once(), walk = once();
  return (guide, story, arrived) => {
    const { to } = guide;
    if (arrived) { box.lines[0] = name(ARRIVED); box.metres = box.turn = box.afoot = box.carrying = null; return box; }
    if (!to) {
      if (!story.goal) return null;
      box.lines[0] = name(story.goal); box.metres = box.turn = box.afoot = null; box.carrying = thing(story.carrying ?? null); // Quitar on the mission's way
      return box;
    }
    box.lines[0] = name((to.mission && story.goal) || to.name); // a mission just done: the guide hears of it at its next update
    box.metres = metres(guide.left); box.turn = guide.turn;
    box.afoot = walk(guide.afoot ? AFOOT : null);
    box.carrying = thing((to.mission && story.carrying) || null);
    return box;
  };
}

export function createMinimap({ canvas, lang }) {
  const ctx = canvas.getContext("2d"), words = block(2), carry = block(1);
  let vw = 0, cx = 0, cy = EDGE + R, scale = 1, shown = false, shade = null, boxH = 0; // boxH: of the box as painted
  let k = 0, ticked = 0, painted = -Infinity, state = null;
  // What the circle and the box show now.
  const seen = { x: 0, y: 0, angle: 0, k: 0, at: 0, version: 0, route: null, to: null, tx: 0, ty: 0, picture: null, signs: null, key: null, marks: [] };
  const said = { first: null, second: null, metres: null, afoot: null, carrying: null, turn: null };
  let fresh = true, freshBox = true;
  let near = null, nearOf = null; // the places that fit, on foot and at the wheel
  const p = { x: 0, y: 0 };
  function toMap(x, y, out) {
    const dx = (x - state.x) * k / 32, dy = (y - state.y) * k / 32, c = Math.cos(TURNED), s = Math.sin(TURNED);
    out.x = cx + dx * c - dy * s; out.y = cy + dx * s + dy * c;
    return out;
  }
  // What is beyond the edge stays on the rim, in its direction.
  function onRim(at) {
    toMap(at.x, at.y, p);
    const d = Math.hypot(p.x - cx, p.y - cy);
    if (d > RIM) { p.x = cx + (p.x - cx) * RIM / d; p.y = cy + (p.y - cy) * RIM / d; }
    return p;
  }
  const circle = (x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); };
  function disc(x, y, letter) {
    circle(x, y, 6.5); ctx.fillStyle = "#0a0f1d"; ctx.fill();
    ctx.font = font(8, true); ctx.fillStyle = TEXT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(letter, x, y + 0.5);
  }

  function moved() {
    const { guide, missions } = state, px = k / 32 * scale, { to } = guide;
    if (fresh || Math.abs(state.x - seen.x) * px >= 1 || Math.abs(state.y - seen.y) * px >= 1 || Math.abs(state.angle - seen.angle) >= 0.05 || k !== seen.k) return true;
    if (guide.route !== seen.route || guide.version !== seen.version || Math.abs(guide.at - seen.at) * px >= 1) return true;
    if (to !== seen.to || (to && (Math.abs(to.x - seen.tx) * px >= 1 || Math.abs(to.y - seen.ty) * px >= 1))) return true;
    if (map.picture !== seen.picture || state.signs !== seen.signs || state.key !== seen.key || missions.length * 2 !== seen.marks.length) return true;
    for (let i = 0; i < missions.length; i++) if (Math.abs(missions[i].x - seen.marks[2 * i]) * px >= 1 || Math.abs(missions[i].y - seen.marks[2 * i + 1]) * px >= 1) return true;
    return false;
  }
  function remember() {
    const { guide, missions } = state, { to } = guide;
    seen.x = state.x; seen.y = state.y; seen.angle = state.angle; seen.k = k;
    seen.route = guide.route; seen.version = guide.version; seen.at = guide.at;
    seen.to = to; seen.tx = to?.x; seen.ty = to?.y;
    seen.picture = map.picture; seen.signs = state.signs; seen.key = state.key;
    seen.marks.length = missions.length * 2;
    for (let i = 0; i < missions.length; i++) { seen.marks[2 * i] = missions[i].x; seen.marks[2 * i + 1] = missions[i].y; }
    fresh = false;
  }

  function paint() {
    const { guide, sites, signs, missions, driving } = state;
    ctx.clearRect(vw - W, 0, W, BOX_Y - 1);
    ctx.save();
    circle(cx, cy, R); ctx.fillStyle = GROUND; ctx.fill(); ctx.clip();
    if (map.picture) {
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(TURNED); ctx.scale(k / 6, k / 6); // 6 px of it a cell
      ctx.drawImage(map.picture, -state.x * PX, -state.y * PX);
      ctx.restore();
    }
    drawWay(ctx, guide.route, guide.at, toMap, 3.4);
    if (sites !== nearOf) { nearOf = sites; near = [spread(sites, WALK, GAP), spread(sites, DRIVE, GAP)]; }
    for (const s of near[driving ? 1 : 0]) {
      toMap(s.x, s.y, p);
      if (Math.hypot(p.x - cx, p.y - cy) < R) drawSign(ctx, signs?.get(s.kind), p.x, p.y, SIGN);
    }
    if (!shade) { shade = ctx.createRadialGradient(cx, cy, R * 0.72, cx, cy, R); shade.addColorStop(0, "rgba(0,0,0,0)"); shade.addColorStop(1, "rgba(0,0,0,0.4)"); }
    circle(cx, cy, R); ctx.fillStyle = shade; ctx.fill();
    ctx.restore();
    ctx.save();
    circle(cx, cy, R);
    ctx.strokeStyle = "rgba(8,11,20,0.95)"; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 1.6; ctx.stroke();
    disc(cx - R * Math.cos(TURNED), cy - R * Math.sin(TURNED), "N"); // north is to the left in this city
    for (const m of missions) { onRim(m); drawMission(ctx, p.x, p.y, 14, m.main); }
    if (guide.to && !guide.to.mission) { onRim(guide.to); drawPin(ctx, p.x, p.y + 5, 14); }
    drawMe(ctx, cx, cy, 13, state.angle + TURNED);
    if (state.key) disc(cx + R * Math.SQRT1_2, cy + R * Math.SQRT1_2, state.key);
    ctx.restore();
  }

  function paintBox() {
    const b = state.box, first = b?.lines[0] ?? null, second = b?.lines[1] ?? null, m = b?.metres ?? null, afoot = b?.afoot ?? null, carrying = b?.carrying ?? null;
    const turn = b && b.turn !== null ? Math.round(b.turn * 20) / 20 : null;
    if (!freshBox && first === said.first && second === said.second && m === said.metres && afoot === said.afoot && carrying === said.carrying && turn === said.turn) return;
    freshBox = false;
    said.first = first; said.second = second; said.metres = m; said.afoot = afoot; said.carrying = carrying; said.turn = turn;
    ctx.clearRect(vw - W, BOX_Y - 1, W, H - BOX_Y + 1);
    boxH = 0;
    if (!b) return;
    const x = vw - EDGE - BOX_W, max = BOX_W - 2 * PAD;
    ctx.save();
    const name = words(ctx, NAME, second === null ? first : `${first} ${second}`, max);
    const extra = carry(ctx, SMALL, carrying ? t(CARRY, lang) + carrying : "", max);
    boxH = Math.min(H - BOX_Y, 10 + LINE * name.lines.length + (m === null ? 0 : 15) + (afoot ? 12 : 0) + 12 * extra.lines.length); // at its fullest, a unit less under it
    glass(ctx, x, BOX_Y, BOX_W, boxH, 10);
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.font = NAME; ctx.fillStyle = TEXT;
    let y = BOX_Y + 5;
    for (const line of name.lines) { ctx.fillText(line, x + PAD, y + LINE / 2); y += LINE; }
    if (m !== null) {
      if (turn !== null) arrow(x + PAD + 6, y + 8, turn + TURNED);
      ctx.font = METRES; ctx.fillStyle = SOFT;
      ctx.fillText(distance(m, lang), x + PAD + (turn === null ? 0 : 17), y + 8.5);
      y += 15;
    }
    ctx.font = SMALL; ctx.fillStyle = GOLD;
    if (afoot) { ctx.fillText(afoot, x + PAD, y + 6); y += 12; }
    for (const line of extra.lines) ctx.fillText(line, x + PAD, y + 6);
    ctx.restore();
  }
  // As the mockup's: it points up at 0.
  function arrow(x, y, angle) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(angle); ctx.scale(0.75, 0.75);
    ctx.beginPath(); ctx.moveTo(0, -9);
    for (const [u, v] of [[7.5, 1], [2.6, 1], [2.6, 9], [-2.6, 9], [-2.6, 1], [-7.5, 1]]) ctx.lineTo(u, v);
    ctx.closePath(); ctx.fillStyle = GOLD; ctx.fill();
    ctx.restore();
  }

  const map = {
    picture: null,
    layout(view, dpr) {
      scale = view.scale; vw = view.viewW; cx = vw - EDGE - R; shade = null;
      canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
      const css = canvas.style;
      css.width = `${canvas.width / dpr}px`; css.height = `${canvas.height / dpr}px`;
      css.left = `${(view.offsetX + (vw - W) * scale) / dpr}px`; css.top = `${view.offsetY / dpr}px`;
      ctx.setTransform(scale, 0, 0, scale, -(vw - W) * scale, 0); // drawn in the view's units
      fresh = freshBox = true; painted = -Infinity;
    },
    hit: (x, y) => shown && (Math.hypot(x - cx, y - cy) <= R || (x >= vw - EDGE - BOX_W && x < vw - EDGE && y >= BOX_Y && y < BOX_Y + boxH)),
    show(on) {
      if (on === shown) return;
      shown = on;
      canvas.style.display = on ? "block" : "none";
    },
    update(now, next) {
      state = next;
      const zoom = state.driving ? DRIVE : WALK;
      k = k ? easeTo(k, zoom, now - ticked, ZOOM_MS) : zoom;
      if (Math.abs(k - zoom) < 0.01) k = zoom;
      ticked = now;
      paintBox();
      if (now - painted < EVERY || !moved()) return;
      painted = now;
      remember();
      paint();
    },
  };
  return map;
}
