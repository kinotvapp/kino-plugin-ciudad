// The footballs of the courts: Kino dribbles and shoots them, and a goal is shouted by whoever is about. No DOM, no GL (draw takes
// the #ui context); nothing is allocated after createFootball, and nothing is kept.
import { boxSolid } from "./collide.mjs";
import { toView } from "./fight-hud.mjs";

export const R = 3.5; // the ball's radius
const STEP_MS = 5; // at SHOT it moves 1.35 u a step: through nothing, and the same at any frame rate
export const SHOT = 270, TOUCH = 1.85, FRICTION = 170; // u/s of a shot; of a walking touch, times his speed; u/s² lost rolling
const RUNNING = 80; // u/s: slower is no shot, whatever the walker says
const REACH = 4.5, ABOVE = 6, FEET = 14; // of his body: from a little over his middle to his feet, so that the ball ahead of him is seen
const BEND = 0.7, CENTRE = 0.15, GLANCE = 1.4; // how much the side he touches bends it: a shot; a dribble, which stays ahead unless he clips it
const BOUNCE = 0.6, NET_BOUNCE = 0.15, NET_FRICTION = 700;
const NUDGE = 40; // u/s, from a neighbour who walks into it
// Of a goal's drawing, from its point: the line at the posts' feet and the back of the net, down the screen.
const NORTH = { line: 16, back: 4, field: 1 }, SOUTH = { line: 3, back: 16, field: -1 };
const POST = 26.8, THICK = 2.4, MOUTH = POST - THICK / 2;
const OUT_MS = 8000, FAR = 12 * 32, NET_MS = 2000, SWAP_MS = 250, SOUND_MS = 200;
export const BUBBLES = 8, HEAR = 7 * 32, SHOUT_MS = 2000, LATE_MS = 450, CHEER_MS = 1800;
const PLAY = 0, NET = 1, SHRINK = 2, GROW = 3;

const within = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
const never = () => false;

function goalOf(o, side) {
  const x = o.x, line = o.y + side.line, back = o.y + side.back, y = Math.min(line, back) - THICK / 2, h = Math.abs(line - back) + THICK;
  // The posts are the near ends of the sides.
  const walls = [{ x: x - POST - THICK / 2, y, w: THICK, h }, { x: x + POST - THICK / 2, y, w: THICK, h }, { x: x - POST, y: back - 1, w: 2 * POST, h: 2 }];
  return { x, line, back, field: side.field, walls };
}

/** The ground each goal and goal-back takes up, post to post and from the line to the back of the net: solid for Kino, not for
 *  the ball, which has walls of its own. */
export const goalSolids = (goals, backs) => [...goals.map((o) => goalOf(o, NORTH)), ...backs.map((o) => goalOf(o, SOUTH))]
  .map(({ walls: [a, b] }) => ({ x: a.x, y: a.y, w: b.x + b.w - a.x, h: a.h }));

/**
 * courts ({ x, y, w, h }), balls, goals, backs: the map's `court`, `ball`, `goal` and `goal-back` objects; grid: collide.mjs's. gone(x, y): is it in the
 * water or under a car there? words: { big, said: [...] }, what a goal is shouted with.
 */
export function createFootball({ courts, balls, goals = [], backs = [], grid, gone = never, words = { big: "¡GOOOL!", said: ["¡GOOOL!"] } }) {
  const list = [];
  for (const o of balls) {
    const rect = courts.find((c) => within(c, o.x, o.y));
    if (!rect) continue;
    const x = rect.x + rect.w / 2, y = rect.y + rect.h / 2; // the centre spot
    const here = [...goals.filter((g) => within(rect, g.x, g.y)).map((g) => goalOf(g, NORTH)), ...backs.filter((g) => within(rect, g.x, g.y)).map((g) => goalOf(g, SOUTH))];
    list.push({ x, y, vx: 0, vy: 0, angle: 0, size: 1, homeX: x, homeY: y, court: rect, goals: here, phase: PLAY, t: 0, idle: 0 });
  }
  const box = { x: 0, y: 0, w: 2 * R, h: 2 * R };
  const shouts = Array.from({ length: BUBBLES }, () => ({ on: false, id: -1, x: 0, y: 0, t: 0, d: 0, text: "", w: 0 }));
  const placed = Array.from({ length: BUBBLES }, () => ({ x: 0, y: 0, w: 0 })), at = { x: 0, y: 0 };
  const cheer = { x: 0, y: 0, t: CHEER_MS };
  let prevX = 0, prevY = 0, soundWait = 0, kick = 0, kickX = 0, kickY = 0;

  function free(b, x, y) {
    box.x = x - R; box.y = y - R;
    if (boxSolid(grid, box)) return false;
    for (let g = 0; g < b.goals.length; g++) {
      const walls = b.goals[g].walls;
      for (let i = 0; i < walls.length; i++) { const q = walls[i]; if (q.x < box.x + box.w && q.x + q.w > box.x && q.y < box.y + box.h && q.y + q.h > box.y) return false; }
    }
    return true;
  }

  function sound(b, loud) {
    if (soundWait > 0) return;
    soundWait = SOUND_MS; kick = loud; kickX = b.x; kickY = b.y;
  }

  // His body against the ball, where he is at this step.
  function touch(b, kx, ky, vx, vy, running) {
    const cy = Math.max(ky - ABOVE, Math.min(ky + FEET, b.y)), dx = b.x - kx, dy = b.y - cy, d = Math.hypot(dx, dy);
    if (d >= REACH + R) return;
    const speed = Math.hypot(vx, vy), mx = speed ? vx / speed : 0, my = speed ? vy / speed : 0;
    const nx = d ? dx / d : mx, ny = d ? dy / d : my || 1;
    if ((vx - b.vx) * nx + (vy - b.vy) * ny <= 0) return; // it is leaving him already
    b.idle = 0;
    if (speed > 5 && mx * nx + my * ny > -0.3) {
      // How far to one side of his way it is, -1..1 of what he reaches across: he is taller than he is wide.
      const lat = (b.y - ky - (FEET - ABOVE) / 2) * mx - (b.x - kx) * my;
      const across = Math.abs(my) * (REACH + R) + Math.abs(mx) * ((ABOVE + FEET) / 2 + REACH + R);
      const side = Math.max(-1, Math.min(1, lat / across)), far = Math.abs(side), shot = running && speed > RUNNING;
      const bend = shot ? BEND * side : (far < 0.5 ? -CENTRE * far : (far - 0.5) * GLANCE - CENTRE / 2) * Math.sign(side);
      const ux = mx - my * bend, uy = my + mx * bend, k = (shot ? SHOT : speed * TOUCH) / Math.hypot(ux, uy);
      b.vx = ux * k; b.vy = uy * k;
      sound(b, shot ? 0.9 : 0.25);
    } else { // it rolls into him as he stands
      const into = b.vx * nx + b.vy * ny;
      if (into < 0) { b.vx -= 1.3 * into * nx; b.vy -= 1.3 * into * ny; }
    }
    const x = kx + nx * (REACH + R), y = cy + ny * (REACH + R);
    if (free(b, x, y)) { b.x = x; b.y = y; }
  }

  function scored(g) {
    cheer.x = g.x; cheer.y = g.line; cheer.t = 0;
  }

  // Whoever hears it: the nearest to the goal first, BUBBLES at most.
  function shout(g, people, view, busy) {
    let n = 0;
    for (let i = 0; i < BUBBLES; i++) shouts[i].on = false;
    for (let i = 0; i < (people?.count ?? 0); i++) {
      const p = people.at(i), d = Math.hypot(p.x - g.x, p.y - g.line);
      if (d > HEAR || !within(view, p.x, p.y) || busy(p)) continue;
      let k = n;
      while (k > 0 && shouts[k - 1].d > d) k--;
      if (k >= BUBBLES) continue;
      const last = shouts[Math.min(n, BUBBLES - 1)]; // the one that drops out, or an empty one
      for (let j = Math.min(n, BUBBLES - 1); j > k; j--) shouts[j] = shouts[j - 1];
      shouts[k] = last;
      const mix = Math.imul(p.id + 1, 2654435761) >>> 8;
      last.on = true; last.id = p.id; last.x = p.x; last.y = p.y; last.d = d; last.t = -(mix % LATE_MS); last.text = words.said[mix % words.said.length]; last.w = 0;
      if (n < BUBBLES) n++;
    }
  }

  function home(b, view) {
    b.vx = b.vy = 0; b.idle = 0; b.t = 0;
    if (within(view, b.x, b.y) || within(view, b.homeX, b.homeY)) b.phase = SHRINK;
    else { b.x = b.homeX; b.y = b.homeY; b.phase = PLAY; b.size = 1; }
  }

  function roll(b, h, people, view, busy) {
    const net = b.phase === NET, v = Math.hypot(b.vx, b.vy);
    if (!v) return;
    const left = Math.max(0, v - (net ? NET_FRICTION : FRICTION) * h), mean = (v + left) / 2 / v, was = b.y, x = b.x + b.vx * h * mean, y = b.y + b.vy * h * mean;
    const bounce = net ? NET_BOUNCE : BOUNCE, keep = left / v;
    b.vx *= keep; b.vy *= keep;
    const fromX = b.x;
    if (free(b, x, b.y)) b.x = x; else b.vx *= -bounce;
    if (free(b, b.x, y)) b.y = y; else b.vy *= -bounce;
    const d = Math.hypot(b.x - fromX, b.y - was);
    b.angle += ((b.vx || b.vy) < 0 ? -d : d) / R;
    if (net) return;
    for (let i = 0; i < b.goals.length; i++) {
      const g = b.goals[i];
      // Over the line from the field's side, between the posts.
      if ((was - g.line) * g.field < 0 || (b.y - g.line) * g.field >= 0 || Math.abs(b.x - g.x) >= MOUTH) continue;
      b.phase = NET; b.t = 0;
      scored(g); shout(g, people, view, busy);
    }
  }

  function neighbours(b, people) {
    if (b.phase !== PLAY || Math.hypot(b.vx, b.vy) >= NUDGE) return;
    for (let i = 0; i < people.count; i++) {
      const p = people.at(i), dx = b.x - p.x, dy = b.y - Math.max(p.y, Math.min(p.y + FEET, b.y)), d = Math.hypot(dx, dy);
      if (p.sink > 0 || d >= REACH + R || !d) continue;
      b.vx = dx / d * NUDGE; b.vy = dy / d * NUDGE; b.idle = 0;
      return;
    }
  }

  return {
    list,
    shouts,
    cheer,
    /** 0, or how loud a kick sounds in this update, at (kickX, kickY). */
    get kick() { return kick; },
    get kickX() { return kickX; },
    get kickY() { return kickY; },
    /** Is something of a goal on #ui? */
    get showing() {
      if (cheer.t < CHEER_MS) return true;
      for (let i = 0; i < BUBBLES; i++) if (shouts[i].on) return true;
      return false;
    },
    /**
     * Once a frame. kino: { x, y, vx, vy, running, alive }; people: { count, at(i) }; area: balls outside it rest; view: what is on screen;
     * busy(p): has other things to do than shout.
     */
    update(dt, kino, people, area, view = area, busy = never) {
      kick = 0; soundWait -= dt;
      if (cheer.t < CHEER_MS) cheer.t += dt;
      for (let i = 0; i < BUBBLES; i++) {
        const s = shouts[i];
        if (!s.on) continue;
        let p = null;
        for (let k = 0; k < (people?.count ?? 0); k++) if (people.at(k).id === s.id) { p = people.at(k); break; }
        if ((s.t += dt) >= SHOUT_MS || !p || busy(p)) s.on = false;
        else { s.x = p.x; s.y = p.y; }
      }
      if (Math.abs(kino.x - prevX) > 30 || Math.abs(kino.y - prevY) > 30) { prevX = kino.x; prevY = kino.y; } // he was put elsewhere
      const n = Math.max(1, Math.ceil(dt / STEP_MS)), h = dt / n / 1000;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (!within(area, b.x, b.y)) continue;
        if (b.phase === SHRINK || b.phase === GROW) {
          b.t += dt;
          b.size = Math.min(1, b.t / SWAP_MS);
          if (b.phase === SHRINK) {
            b.size = 1 - b.size;
            if (b.t >= SWAP_MS) { b.x = b.homeX; b.y = b.homeY; b.phase = GROW; b.t = 0; }
          } else if (b.t >= SWAP_MS) b.phase = PLAY;
          continue;
        }
        if (!free(b, b.x, b.y)) { home(b, view); continue; } // a car has been left on it
        for (let k = 1; k <= n; k++) {
          if (b.phase === PLAY && kino.alive !== false) touch(b, prevX + (kino.x - prevX) * k / n, prevY + (kino.y - prevY) * k / n, kino.vx, kino.vy, kino.running);
          roll(b, h, people, view, busy);
        }
        if (people) neighbours(b, people);
        if (b.phase === NET) { if ((b.t += dt) >= NET_MS) home(b, view); continue; }
        const c = b.court;
        if (within(c, b.x, b.y)) b.idle = 0; else b.idle += dt;
        if (b.idle >= OUT_MS || Math.hypot(b.x - b.homeX, b.y - b.homeY) > FAR || gone(b.x, b.y)) home(b, view);
      }
      prevX = kino.x; prevY = kino.y;
    },
    /** A goal's shouts on #ui: the big one over the goal, then the bubbles over the heads, none on top of another. */
    draw(ctx, cam, viewW, viewH) {
      ctx.save();
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
      if (cheer.t < CHEER_MS) {
        const k = cheer.t / CHEER_MS;
        toView(cheer.x, cheer.y, cam, viewW, viewH, at);
        const y = Math.max(40, at.y - 30 - 36 * k);
        ctx.globalAlpha = Math.min(1, 3 * (1 - k)) * 0.9;
        ctx.font = "bold 34px sans-serif"; ctx.lineWidth = 5; ctx.strokeStyle = "rgba(16,19,28,0.55)";
        ctx.strokeText?.(words.big, at.x, y);
        ctx.fillStyle = "#fff3a6"; ctx.fillText(words.big, at.x, y);
        ctx.globalAlpha = 1;
      }
      ctx.font = "bold 12px sans-serif";
      let n = 0;
      for (let i = 0; i < BUBBLES; i++) {
        const s = shouts[i];
        if (!s.on || s.t < 0) continue;
        toView(s.x, s.y - 18, cam, viewW, viewH, at);
        if (at.x < 0 || at.x > viewW || at.y < 0 || at.y > viewH) continue;
        s.w ||= ctx.measureText(s.text).width + 14;
        const x = Math.max(2, Math.min(viewW - s.w - 2, at.x - s.w / 2)), h = 19;
        let y = at.y - h - 5;
        for (let j = 0; j < n; j++) { // upwards, past every one it would cover
          const q = placed[j];
          if (x < q.x + q.w + 2 && x + s.w + 2 > q.x && y < q.y + h + 2 && y + h + 2 > q.y) { y = q.y - h - 2; j = -1; }
        }
        const slot = placed[n++];
        slot.x = x; slot.y = y; slot.w = s.w;
        const top = y - 4 * Math.abs(Math.sin(s.t / 140)), tail = Math.max(x + 8, Math.min(x + s.w - 8, at.x)), r = 8;
        ctx.beginPath();
        ctx.moveTo(x + r, top);
        ctx.arcTo(x + s.w, top, x + s.w, top + h, r); ctx.arcTo(x + s.w, top + h, x, top + h, r);
        ctx.lineTo(tail + 4, top + h); ctx.lineTo(tail, top + h + 5); ctx.lineTo(tail - 4, top + h);
        ctx.arcTo(x, top + h, x, top, r); ctx.arcTo(x, top, x + s.w, top, r);
        ctx.closePath();
        ctx.fillStyle = "#ffffff"; ctx.fill();
        ctx.strokeStyle = "rgba(16,19,28,0.6)"; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = "#10131c"; ctx.fillText(s.text, x + s.w / 2, top + h / 2 + 1);
      }
      ctx.restore();
    },
  };
}
