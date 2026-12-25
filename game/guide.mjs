// The way to where he wants to go, on foot or at the wheel. Pure.
//
// createPaths({ cols, rows, kinds, ways, lanes, open, tile = 32 }): kinds and ways as createWays; lanes as buildLanes; open(c, r)
// may Kino step on that cell (he crosses streets and lawns, which the neighbours do not).
//   snap(x, y)             the middle of the nearest cell people walk on that is joined to the rest of the city, or null
//   ask(from, to, driving) from { x, y, angle }, to { x, y, box? }: { run(nodes), route }. run looks at so many cells more at most
//                          and says whether it is done; then `route` is { points: [{ x, y, s }], length } or null: only the ends
//                          and the corners, s the units from the start. On foot it ends on reaching `box` { x0, y0, x1, y1 }.
// createGuide({ paths }): where he is being led: the errand's place, or the place he chose, or else the mission's.
//   set(place)             { x, y, name: { es, en }, box?, mission? }: chosen; with `mission` it is the mission's own mark
//   drop()                 the chosen place or, with none, the mission's way until its next step
//   errand(place | null)   { x, y, name: { es, en }, box? } of a job under way (a taxi's fare): over both, which wait as they were.
//                          Never "there": the job says when it is done
//   update(dt, me, mission) me { x, y, angle, driving, away }, away: on a bus, travelling, indoors, fainted or caught; mission
//                          { id, x, y, name } or null. "there" once when a chosen place is reached, else null
//   to, route              the place led to and the way there, or null; version grows with each new answer
//   searching              a way is being looked for: a question is out
//   onErrand               is there an errand?
//   at, left, turn         units gone along the route and to go (as the crow flies without one); the angle he takes at the next
//                          corner, or that of the last stretch; null without a route
//   afoot                  at the wheel, the way ends short of the place and he is at its end: the rest is walked. Where it ends
//                          short, `left` counts that rest, and the turn of its last stretch is towards the place
//   along(s, out)          out { x, y, angle } so many units along the route, or null
// wayMarks(guide, driving, out): fills `out` with the arrows ahead of him, counted back from the end: how many.
import { KIND } from "./citizens.mjs";
import { pop, push } from "./ways.mjs";
const { WALK, CROSS } = KIND;

const TURN = 3, NEAR = 8, ASTERN = 4; // a turn costs so many cells more; a car takes a lane this near; a quarter turn from its angle is as bad as so many cells

export function createPaths({ cols, rows, kinds, ways, lanes, open, tile = 32 }) {
  const cell = (v) => Math.floor(v / tile), middle = (c) => (c + 0.5) * tile;
  const four = (i) => [i - cols, i + cols, i % cols ? i - 1 : -1, (i + 1) % cols ? i + 1 : -1];

  // The pavement cells of the largest piece of people's ground, made at the first question.
  let joined = null, pavement;
  function join() {
    const size = kinds.length, seen = new Uint8Array(size), queue = new Int32Array(size); // no array a cell: it is one frame's work
    const add = (j, end) => { if (seen[j] || (kinds[j] !== WALK && kinds[j] !== CROSS)) return end; seen[j] = 1; queue[end] = j; return end + 1; };
    let largest = [], most = 0;
    for (let start = 0, from = 0; start < size; start++) {
      let end = add(start, from);
      if (end === from) continue;
      for (let k = from; k < end; k++) {
        const i = queue[k], c = i % cols;
        if (i >= cols) end = add(i - cols, end);
        if (i + cols < size) end = add(i + cols, end);
        if (c) end = add(i - 1, end);
        if (c < cols - 1) end = add(i + 1, end);
      }
      if (end - from > most) { most = end - from; largest = queue.subarray(from, end); }
      from = end;
    }
    pavement = largest.filter((i) => kinds[i] === WALK);
    joined = new Uint8Array(size);
    for (const i of pavement) joined[i] = 1;
  }

  function snap(x, y) {
    if (!joined) join();
    let best = null, least = Infinity;
    for (const i of pavement) {
      const dx = middle(i % cols) - x, dy = middle(Math.floor(i / cols)) - y, far = dx * dx + dy * dy;
      if (far < least) { least = far; best = i; }
    }
    return best === null ? null : { x: middle(best % cols), y: middle(Math.floor(best / cols)) };
  }

  // The route over these cells, each in a straight line from the one before, up to the first inside `box`.
  function routeOf(cells, box) {
    const points = [];
    let c = cells[0] % cols, r = Math.floor(cells[0] / cols), s = 0;
    const inside = () => !!box && middle(c) >= box.x0 && middle(c) < box.x1 && middle(r) >= box.y0 && middle(r) < box.y1;
    const put = () => {
      const x = middle(c), y = middle(r), b = points.at(-1), a = points.at(-2);
      if (a && Math.sign(b.x - a.x) === Math.sign(x - b.x) && Math.sign(b.y - a.y) === Math.sign(y - b.y)) { b.x = x; b.y = y; b.s = s; }
      else points.push({ x, y, s });
    };
    put();
    for (const i of cells) {
      const tc = i % cols, tr = Math.floor(i / cols);
      while ((c !== tc || r !== tr) && !inside()) { c += Math.sign(tc - c); r += Math.sign(tr - r); s += tile; put(); }
    }
    return { points, length: s };
  }

  // From his cell over open ground to the first joined pavement: run(nodes) looks at so many cells more at most and says how many
  // are left of them, -1 while it has not ended; then `path` is the cells gone over, or null.
  function wayOut(x, y) {
    const c = cell(x), r = cell(y), inside = c >= 0 && r >= 0 && c < cols && r < rows;
    const queue = inside ? [r * cols + c] : [], from = new Map([[queue[0], -1]]);
    let k = 0;
    const search = {
      path: null,
      run(nodes) {
        for (; k < queue.length; k++, nodes--) {
          if (nodes <= 0) return -1;
          const i = queue[k];
          if (joined[i]) {
            const path = [];
            for (let j = i; j >= 0; j = from.get(j)) path.push(j);
            search.path = path.reverse();
            break;
          }
          for (const j of four(i)) if (j >= 0 && j < kinds.length && !from.has(j) && open(j % cols, Math.floor(j / cols))) { from.set(j, i); queue.push(j); }
        }
        return nodes;
      },
    };
    return search;
  }

  function onFoot(x, y, to) {
    const { box } = to, tx = to.x, ty = to.y;
    let search, path, inner;
    const question = {
      route: null,
      run(nodes) {
        if (search === undefined) {
          if (!joined) join();
          search = wayOut(x, y);
        }
        if (search) {
          nodes = search.run(nodes);
          if (nodes < 0) return false;
          ({ path } = search);
          search = null;
          const end = path && snap(tx, ty);
          if (end) { const last = path.at(-1); inner = ways.ask({ x: middle(last % cols), y: middle(Math.floor(last / cols)) }, end, 0, true); }
        }
        if (!inner) return true;
        if (!inner.run(nodes)) return false;
        const way = inner.trip?.first;
        if (way) question.route = routeOf([...path, ...way.cells], box);
        inner = null;
        return true;
      },
    };
    return question;
  }

  // A* over the lanes, to any node about as near `to` as the nearest there is.
  function atWheel(x, y, angle, to) {
    const { nodes } = lanes, n = nodes.length, c = cell(x), r = cell(y), tc = cell(to.x), tr = cell(to.y);
    const heading = Math.round(angle / (Math.PI / 2)), far = (node) => Math.abs(node.c - tc) + Math.abs(node.r - tr);
    let best, from, heap, goal, done = false;
    // the guess never says more than it is to the nearest node that will do
    const guess = (i) => Math.max(0, far(nodes[i]) - goal);
    function begin() {
      let start = -1, least = Infinity, nearest = -1, away = Infinity;
      goal = Infinity;
      for (let i = 0; i < n; i++) {
        const node = nodes[i], d = Math.abs(node.c - c) + Math.abs(node.r - r), q = (node.dir - heading) & 3, score = d + ASTERN * Math.min(q, 4 - q);
        if (d <= NEAR && score < least) { least = score; start = i; }
        if (d < away) { away = d; nearest = i; }
        goal = Math.min(goal, far(node));
      }
      if (start < 0) start = nearest;
      goal += 1;
      best = new Int32Array(n).fill(0x7fffffff); from = new Int32Array(n).fill(-1); heap = [];
      if (start < 0) return;
      // with it those on its cell heading its way: where one turns off, the lane that turns lies on the one that goes straight on
      const { c: sc, r: sr, dir } = nodes[start];
      for (let i = 0; i < n; i++) if (nodes[i].c === sc && nodes[i].r === sr && nodes[i].dir === dir) { best[i] = 0; push(heap, guess(i) * n + i); }
    }
    function route(end) {
      const cells = [];
      for (let i = end; i >= 0; i = from[i]) cells.push(nodes[i].r * cols + nodes[i].c);
      return routeOf(cells.reverse());
    }
    const question = {
      route: null,
      run(count) {
        if (done) return true;
        if (!heap) begin();
        while (heap.length) {
          if (count <= 0) return false;
          const v = pop(heap), i = v % n, node = nodes[i];
          if ((v - i) / n !== best[i] + guess(i)) continue; // a cheaper way there was found since
          count--;
          if (far(node) <= goal) { question.route = route(i); break; }
          for (const j of node.next) {
            const next = nodes[j], g = best[i] + Math.abs(next.c - node.c) + Math.abs(next.r - node.r) + (next.dir === node.dir ? 0 : TURN);
            if (g < best[j]) { best[j] = g; from[j] = i; push(heap, (g + guess(j)) * n + j); }
          }
        }
        done = true; heap = best = from = null;
        return true;
      },
    };
    return question;
  }

  return {
    snap,
    ask: (from, to, driving) => (driving ? atWheel(from.x, from.y, from.angle, to) : onFoot(from.x, from.y, to)),
  };
}

const CELL = 32, THERE = 160, AFOOT = 96, JUMP = 320, AHEAD = 40 * CELL; // units
export { THERE };
const ASTRAY = 4 * CELL, ASTRAY_DRIVING = 6 * CELL, MOVED = 2 * CELL, OFF_MS = 700, AGAIN_MS = 1000, NODES = 800; // NODES: a frame
const heading = (a, b) => Math.atan2(b.x - a.x, a.y - b.y);

export function createGuide({ paths }) {
  const ours = { x: 0, y: 0, name: null, mission: true }; // the mission's place
  const from = { x: 0, y: 0 }, sought = { x: 0, y: 0 }; // where he was and where it was at the last question
  const last = { x: NaN, y: NaN };
  let chosen = null, job = null, mission = null, dropped = null, key = null, driving = false, asked = false, pending = null, since = 0, offMs = 0;
  let onIt = false; // whether he has been near the route since the last answer

  const guide = { to: null, route: null, at: 0, left: 0, turn: null, version: 0, set, drop, errand, update, along, get searching() { return !!pending; }, get onErrand() { return !!job; } };

  function forget() {
    guide.route = guide.turn = pending = null;
    guide.afoot = false;
    guide.at = offMs = 0;
    asked = onIt = false;
  }
  function aim() {
    if (job) guide.to = job;
    else if (chosen) guide.to = chosen;
    else if (mission && mission.id !== dropped) { ours.x = mission.x; ours.y = mission.y; ours.name = mission.name; guide.to = ours; }
    else guide.to = null;
  }
  function set(place) {
    chosen = place.mission ? null : place;
    if (place.mission) dropped = null;
    forget();
    guide.to = job ?? place;
  }
  function errand(place) {
    if (place === job) return;
    job = place;
    forget();
    aim();
  }
  function drop() {
    if (chosen) chosen = null;
    else if (mission) dropped = mission.id;
    forget();
    aim();
  }

  const reached = ({ x, y }, { x: px, y: py, box }) => Math.hypot(px - x, py - y) <= THERE || (!!box && x >= box.x0 && x < box.x1 && y >= box.y0 && y < box.y1);

  function ask(me) {
    from.x = me.x; from.y = me.y; sought.x = guide.to.x; sought.y = guide.to.y;
    pending = paths.ask(me, guide.to, me.driving);
    asked = true;
    since = offMs = 0;
  }

  // The nearest point of the route in the stretch ahead of `at`, which moves there: how far he is from it.
  function follow({ x, y }) {
    const { points } = guide.route;
    let best = Math.hypot(x - points[0].x, y - points[0].y), at = guide.at;
    if (points.length > 1) best = Infinity;
    for (let k = 1; k < points.length; k++) {
      const a = points[k - 1], b = points[k], long = b.s - a.s, low = Math.max(0, guide.at - a.s), high = Math.min(long, guide.at + AHEAD - a.s);
      if (high < low) continue;
      const ux = (b.x - a.x) / long, uy = (b.y - a.y) / long, t = Math.max(low, Math.min(high, (x - a.x) * ux + (y - a.y) * uy));
      const far = Math.hypot(x - a.x - ux * t, y - a.y - uy * t);
      if (far < best) { best = far; at = a.s + t; }
    }
    guide.at = at;
    return best;
  }

  // The stretch of the route that s is on: the index of its end.
  function stretch(points, s) {
    let k = 1;
    while (k < points.length - 1 && points[k].s <= s) k++;
    return k;
  }

  function along(s, out) {
    if (!guide.route) return null;
    const { points } = guide.route;
    if (points.length < 2) { out.x = points[0].x; out.y = points[0].y; out.angle = 0; return out; }
    const k = stretch(points, s), a = points[k - 1], b = points[k], t = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s)));
    out.x = a.x + (b.x - a.x) * t; out.y = a.y + (b.y - a.y) * t; out.angle = heading(a, b);
    return out;
  }

  function update(dt, me, now) {
    const jumped = Math.hypot(me.x - last.x, me.y - last.y) > JUMP; // false the first time: NaN
    last.x = me.x; last.y = me.y;
    mission = now;
    aim();
    let said = null;
    if (!me.away && !jumped && !job && chosen && reached(me, chosen)) { said = "there"; chosen = null; aim(); }
    const want = job ?? chosen ?? (guide.to && mission.id);
    if (want !== key || me.driving !== driving || jumped || me.away) forget();
    key = want; driving = me.driving;
    const { to } = guide;
    if (to && !me.away) {
      since += dt;
      if (!asked) ask(me);
      if (pending?.run(NODES)) {
        guide.route = pending.route; guide.at = 0; guide.version++;
        pending = null; onIt = false;
      }
      const off = guide.route ? follow(me) : Infinity;
      // astray: far from the way; until he has been near it, far too from where it was asked for (a car park may be further from
      // its lane than that)
      const limit = driving ? ASTRAY_DRIVING : ASTRAY;
      onIt ||= off <= limit;
      offMs = !pending && off > limit && (onIt || Math.hypot(me.x - from.x, me.y - from.y) > limit) ? offMs + dt : 0;
      if (!pending && since >= AGAIN_MS && (offMs >= OFF_MS || Math.hypot(to.x - sought.x, to.y - sought.y) > MOVED)) ask(me);
    }
    const { route } = guide;
    guide.left = !to ? 0 : route ? route.length - guide.at : Math.hypot(to.x - me.x, to.y - me.y);
    guide.turn = null;
    if (route && route.points.length > 1) {
      const { points } = route, k = stretch(points, guide.at), next = Math.min(k + 1, points.length - 1);
      guide.turn = heading(points[next - 1], points[next]);
    }
    // at the wheel the lane may end short of the place
    const end = driving && route?.points.at(-1), rest = end ? Math.hypot(to.x - end.x, to.y - end.y) : 0, short = rest > THERE;
    guide.afoot = short && route.length - guide.at <= AFOOT;
    if (short) { guide.left += rest; if (stretch(route.points, guide.at) >= route.points.length - 1) guide.turn = heading(end, to); }
    return said;
  }

  return guide;
}

export function wayMarks(guide, driving, out) {
  const { route } = guide;
  if (!route) return 0;
  const gap = driving ? 40 : 22, first = guide.at + (driving ? 44 : 18); // at the wheel, clear of the car's nose
  let n = 0;
  for (let k = Math.floor((route.length - first) / gap); k >= 0 && n < out.length; k--) guide.along(route.length - k * gap, out[n++]);
  return n;
}
