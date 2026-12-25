// The full screen map where he chooses where to go: the city's picture, its places, its missions and the way to what is chosen.
// The city is not turned: north is to the left. Pure but for draw(), which paints it all on the #ui canvas.
//
// createCityMap({ sites, signs, zones, places, paths, guide, cols, rows, lang }): sites and signs of map-marks.mjs; zones
// [{ key, name: { es, en } }]; places of places.mjs; paths and guide of guide.mjs; cols and rows of the map, in cells; lang "es" | "en"
//   on, dirty        open; something of draw() has changed (set it when the canvas is cleared from outside)
//   picture          map.webp, or null until it arrives
//   open(me, missions, keys)   me { x, y, angle, driving } in world units; missions [{ id, name, who, x, y, main, active }];
//                    keys: each button shows its key
//   close()
//   down(x, y, id), move(x, y, id), up(id), wheel(dy, x, y)   fingers and mouse, in view units; down and wheel: true when taken
//   key(name)        of device.mjs: 1 to 6 the filters, "act" the golden button, "back" and "map" close; true when taken
//   update(dt, push) push: the keys held as a stick, or null. It also asks the ways, a little each time
//   draw(ctx, viewW, viewH, px)   the whole view, only when dirty; px: view units a css px takes
import { cut } from "./card.mjs";
import { FILTERS, drawMe, drawMission, drawPin, drawSign, drawWay, spread } from "./map-marks.mjs";
import { GOLD, INK, SOFT, TEXT, font, glass, goldButton, round, roundButton } from "./ui-look.mjs";

const CELL = 32, METRES = 3 / 32, NEAR = 3, MOST = 9, NAMED = 6; // view units a cell: on opening, at most, from where names show
const GAP = 26, FILTERED_GAP = 18, TAP = 22, MOVED = 8, PAN = 0.3, BUTTON_ZOOM = 1.4, NODES = 2000; // PAN: view units a ms
const WIDE = 760, SIDE_W = 186, FILTERS_X = 212, BOX_W = 360, BIN = 6, AROUND = 4; // BIN, AROUND: cells and bins to find a neighbourhood's middle
const NUDGES = [0, -24, 24, -48, 48, -72, 72].flatMap((x) => [0, -16, 16, -32, 32, -48, 48, -64, 64, -80, 80].map((y) => [x, y])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
const LAND = "#101b30", TURQUOISE = "#4fe0d6", EDGE = "rgba(8,12,24,0.9)";
const both = (es, en) => ({ es, en });
const WORDS = { main: both("PRINCIPAL", "MAIN"), side: both("SECUNDARIAS", "SIDE"), take: both("Llévame", "Take me there"), remove: both("Quitar", "Remove"), foot: both("a pie", "on foot"), car: both("en carro", "by car") };

export function createCityMap({ sites, signs, zones, places, paths, guide, cols, rows, lang }) {
  let on = false, dirty = true, picture = null, W = 640, H = 360, px = 1;
  let k = NEAR, cx = 0, cy = 0; // view units a cell, and the cell in the middle of the view
  let me = null, keys = false, missions = [], pick = null, filter = null, labels = null, shown = [], shownFor = "";
  const hits = [], fingers = new Map(); // hits: { x, y, w, h, go } as last painted, the topmost last
  const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
  const word = (w) => w[lang];
  const X = (x) => W / 2 + (x / CELL - cx) * k, Y = (y) => H / 2 + (y / CELL - cy) * k;
  const toMap = (x, y, out) => { out.x = X(x); out.y = Y(y); };

  function keepIn() {
    k = clamp(k, Math.min(W / cols, H / rows), MOST);
    const hw = W / 2 / k, hh = H / 2 / k;
    cx = cols > 2 * hw ? clamp(cx, hw, cols - hw) : cols / 2;
    cy = rows > 2 * hh ? clamp(cy, hh, rows - hh) : rows / 2;
  }
  function pan(dx, dy) { cx -= dx / k; cy -= dy / k; keepIn(); dirty = true; }
  // Nearer or further, the cell under (x, y) staying there; it may go to (tx, ty).
  function zoom(x, y, by, tx = x, ty = y) {
    const c = cx + (x - W / 2) / k, r = cy + (y - H / 2) / k;
    k = clamp(k * by, Math.min(W / cols, H / rows), MOST);
    cx = c - (tx - W / 2) / k; cy = r - (ty - H / 2) / k;
    keepIn(); dirty = true;
  }

  // Each neighbourhood's name goes where most of it is built around: once.
  function labelsOf() {
    const bins = new Map();
    for (const p of [...(places.homes ?? []), ...sites]) {
      const key = places.zoneAt(p.x, p.y)?.key, c = Math.floor(p.x / CELL / BIN), r = Math.floor(p.y / CELL / BIN);
      (bins.get(key) ?? bins.set(key, new Map()).get(key)).set(`${c},${r}`, [c, r]);
    }
    return zones.flatMap((z) => {
      const all = [...(bins.get(z.key)?.values() ?? [])];
      let best = [];
      for (const [c, r] of all) {
        const by = all.filter(([a, b]) => Math.abs(a - c) <= AROUND && Math.abs(b - r) <= AROUND);
        if (by.length > best.length) best = by;
      }
      const mid = (i) => (best.reduce((sum, b) => sum + b[i], 0) / best.length + 0.5) * BIN * CELL;
      return best.length ? [{ name: z.name, x: mid(0), y: mid(1) }] : [];
    });
  }

  // Something to go to: { x, y, name, box, sign, mission, main, who, q, route }; main only in the missions' own.
  const entry = (at) => ({ ...at, q: paths.ask(me, at, me.driving), route: null });
  function open(where, list, withKeys) {
    me = where; keys = withKeys;
    missions = list.map((m) => entry({ x: m.x, y: m.y, name: m.name, who: m.who, main: m.main, mission: !!m.active }));
    on = dirty = true; pick = filter = null; k = NEAR; cx = me.x / CELL; cy = me.y / CELL;
    fingers.clear(); hits.length = 0;
    keepIn();
    labels ??= labelsOf();
  }
  function close() { on = false; pick = null; missions = []; fingers.clear(); hits.length = 0; }

  const isTo = (e) => !!guide.to && (e.mission ? !!guide.to.mission : guide.to.x === e.x && guide.to.y === e.y);
  function golden() {
    if (!pick) return;
    if (isTo(pick)) guide.drop();
    else guide.set({ x: pick.x, y: pick.y, name: pick.name, box: pick.box, mission: !!pick.mission });
    close();
  }
  function choose(e) { pick = e; dirty = true; }
  function filterBy(f) { filter = filter === f ? null : f; dirty = true; }

  function sitesShown() {
    const now = `${filter?.id} ${k}`;
    if (now !== shownFor) { shownFor = now; shown = spread(filter ? sites.filter((s) => filter.kinds.includes(s.kind)) : sites, k, filter ? FILTERED_GAP : GAP); }
    return shown;
  }
  const placeOf = (s) => entry({ x: s.x, y: s.y, name: s.name, box: s.box ?? undefined, sign: s.kind });

  // The nearest mark under the finger, the missions first; else the point itself.
  function tapped(x, y) {
    const nearest = (list) => {
      let best = null, least = TAP * px;
      for (const e of list) { const d = Math.hypot(X(e.x) - x, Y(e.y) - y); if (d <= least) { least = d; best = e; } }
      return best;
    };
    const mission = nearest(missions);
    if (mission) return choose(mission);
    const to = guide.to && !guide.to.mission ? guide.to : null;
    const hit = nearest(to ? [to, ...sitesShown()] : sitesShown());
    if (hit) {
      const site = hit === to ? sites.find((s) => s.x === to.x && s.y === to.y) : hit;
      return choose(site ? placeOf(site) : entry({ x: to.x, y: to.y, name: to.name, box: to.box }));
    }
    const at = paths.snap((cx + (x - W / 2) / k) * CELL, (cy + (y - H / 2) / k) * CELL);
    if (at) { const here = places.whereIs(at.x, at.y); choose(entry({ x: at.x, y: at.y, name: here.street ?? here.zone.name })); }
  }

  function down(x, y, id) {
    if (!on) return false;
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) { h.go?.(); return true; }
    }
    fingers.set(id, { x, y, x0: x, y0: y, moved: false });
    if (fingers.size > 1) for (const f of fingers.values()) f.moved = true;
    return true;
  }
  function move(x, y, id) {
    const f = fingers.get(id);
    if (!f) return;
    if (!f.moved && Math.hypot(x - f.x0, y - f.y0) <= MOVED * px) return;
    f.moved = true;
    let other = null;
    for (const g of fingers.values()) if (g !== f) { other = g; break; }
    if (other) {
      const was = Math.hypot(f.x - other.x, f.y - other.y), now = Math.hypot(x - other.x, y - other.y);
      zoom((f.x + other.x) / 2, (f.y + other.y) / 2, was && now ? now / was : 1, (x + other.x) / 2, (y + other.y) / 2);
    } else pan(x - f.x, y - f.y);
    f.x = x; f.y = y;
  }
  function up(id) {
    const f = fingers.get(id);
    fingers.delete(id);
    if (f && !f.moved) tapped(f.x0, f.y0);
  }
  function wheel(dy, x, y) {
    if (!on) return false;
    zoom(x, y, Math.exp(-dy * 0.002));
    return true;
  }
  function key(name) {
    if (!on) return false;
    if (name === "back" || name === "map") close();
    else if (name === "act") golden();
    else if (FILTERS[name - 1]) filterBy(FILTERS[name - 1]);
    else return false;
    return true;
  }
  function update(dt, push) {
    if (!on) return;
    if (push?.strength) pan(-push.dx * push.strength * PAN * dt, -push.dy * push.strength * PAN * dt);
    let asking = pick?.q ? pick : null;
    for (let i = 0; !asking && i < missions.length; i++) if (missions[i].q) asking = missions[i];
    if (asking?.q.run(NODES)) { asking.route = asking.q.route; asking.q = null; dirty = true; }
  }

  // ---- the drawing

  const metres = (e) => {
    if (e.q) return "…";
    if (!e.route) return ""; // no way there is known
    const m = Math.round(e.route.length * METRES / 10) * 10;
    return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace(".", lang === "es" ? "," : ".")} km`;
  };
  // What a finger may hit: never under 44 css px either way. go: null where the map is only covered.
  function hit(x, y, w, h, go) {
    const hw = Math.max(w, 44 * px), hh = Math.max(h, 44 * px);
    hits.push({ x: x + (w - hw) / 2, y: y + (h - hh) / 2, w: hw, h: hh, go });
  }
  function say(ctx, words, x, y, f, colour, align = "left") {
    ctx.font = f; ctx.fillStyle = colour; ctx.textAlign = align; ctx.textBaseline = "middle";
    ctx.fillText(words, x, y);
  }
  // Words straight on the map, with a dark edge.
  function onMap(ctx, words, x, y, f, colour) {
    ctx.font = f; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    ctx.strokeStyle = EDGE; ctx.lineWidth = 3; ctx.strokeText(words, x, y);
    ctx.fillStyle = colour; ctx.fillText(words, x, y);
  }
  // How much of the box of w x h centred on (x, y) is under these.
  function covered(taken, x, y, w, h) {
    let area = 0;
    for (const t of taken) area += Math.max(0, (t.w + w) / 2 - Math.abs(t.x - x)) * Math.max(0, (t.h + h) / 2 - Math.abs(t.y - y));
    return area;
  }
  // Takes that box if nothing has any of it.
  function free(taken, x, y, w, h) {
    if (covered(taken, x, y, w, h)) return false;
    taken.push({ x, y, w, h });
    return true;
  }
  function tag(ctx, words, x, y) {
    if (!keys) return;
    ctx.font = font(9, true);
    const w = Math.max(13, ctx.measureText(words).width + 7);
    round(ctx, x - w / 2, y - 6.5, w, 13, 6.5); ctx.fillStyle = "#10131c"; ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.lineWidth = 1; ctx.stroke();
    say(ctx, words, x, y + 0.5, font(9, true), GOLD, "center");
  }

  function ground(ctx) {
    ctx.fillStyle = LAND; ctx.fillRect(0, 0, W, H);
    if (picture) { ctx.imageSmoothingEnabled = true; ctx.drawImage(picture, X(0), Y(0), cols * k, rows * k); }
    // A name steps aside from the marks and from what covers the map's top, to where the least of it is under them,
    // but never far in cells: it would name the neighbourhood next door.
    const reach = Math.max(32, 16 * k);
    const under = [...sitesShown(), ...missions, me].map((e) => ({ x: X(e.x), y: Y(e.y), w: 18, h: 18 })), named = [];
    under.push({ x: W / 2, y: 22, w: W, h: 44 });
    if (missions.length) under.push({ x: 12 + SIDE_W / 2, y: 56, w: SIDE_W, h: 90 });
    for (const z of labels) {
      const words = word(z.name).toUpperCase(), x = X(z.x), y = Y(z.y);
      ctx.font = font(13, true);
      const w = ctx.measureText(words).width + 8;
      let at = NUDGES[0], least = Infinity;
      for (let i = 0; i < NUDGES.length && least; i++) {
        const [dx, dy] = NUDGES[i];
        if (Math.abs(dx) > reach || Math.abs(dy) > reach) continue;
        const area = covered(under, x + dx, y + dy, w, 17);
        if (area < least && !covered(named, x + dx, y + dy, w, 17)) { least = area; at = NUDGES[i]; }
      }
      if (free(named, x + at[0], y + at[1], w, 17)) onMap(ctx, words, x + at[0], y + at[1], font(13, true), GOLD);
    }
    if (pick) drawWay(ctx, pick.route, 0, toMap, 3.6);
    else if (guide.to) drawWay(ctx, guide.route, guide.at, toMap, 3.6);
  }
  function marks(ctx) {
    const size = k < NAMED ? 16 : 19, taken = [{ x: X(me.x), y: Y(me.y), w: 18, h: 18 }], seen = [];
    const inView = (e) => X(e.x) > -40 && X(e.x) < W + 40 && Y(e.y) > -40 && Y(e.y) < H + 40;
    for (const s of sitesShown()) if (inView(s)) { seen.push(s); taken.push({ x: X(s.x), y: Y(s.y), w: size, h: size }); }
    for (const s of seen) drawSign(ctx, signs.get(s.kind), X(s.x), Y(s.y), size);
    if (k >= NAMED) for (const s of seen) {
      ctx.font = font(10, true);
      const words = cut(ctx, word(s.name), 170), x = X(s.x), wide = ctx.measureText(words).width + 4;
      for (const y of [Y(s.y) + size / 2 + 7, Y(s.y) - size / 2 - 7]) if (free(taken, x, y, wide, 12)) { onMap(ctx, words, x, y, font(10, true), TEXT); break; } // under its sign, else over it
    }
    for (const m of missions) drawMission(ctx, X(m.x), Y(m.y), m === pick ? 26 : 22, m.main);
    if (pick && pick.main === undefined) { if (pick.sign) drawSign(ctx, signs.get(pick.sign), X(pick.x), Y(pick.y), size + 3); drawPin(ctx, X(pick.x), Y(pick.y) - (pick.sign ? size / 2 : 0), 26); }
    const to = guide.to;
    if (to && !to.mission && !(pick && isTo(pick))) drawPin(ctx, X(to.x), Y(to.y), 22);
    drawMe(ctx, X(me.x), Y(me.y), 17, me.angle);
  }

  function missionList(ctx) {
    if (!missions.length) return;
    const rowH = Math.max(40, 44 * px), groups = [[WORDS.main, GOLD, missions.filter((m) => m.main)], [WORDS.side, TURQUOISE, missions.filter((m) => !m.main)]].filter((g) => g[2].length);
    const room = H - 12 - 66; // over the box below
    let h = 8;
    for (const g of groups) { g[3] = Math.max(0, Math.min(g[2].length, Math.floor((room - h - 20) / rowH))); h += g[3] ? 20 + g[3] * rowH : 0; }
    glass(ctx, 12, 12, SIDE_W, h, 12);
    hits.push({ x: 12, y: 12, w: SIDE_W, h, go: null });
    let y = 16;
    for (const [title, colour, list, n] of groups) {
      if (!n) continue;
      say(ctx, word(title), 24, y + 10, font(10, true), colour);
      y += 20;
      for (const m of list.slice(0, n)) {
        if (m === pick) { round(ctx, 17, y + 1, SIDE_W - 10, rowH - 3, 8); ctx.fillStyle = "rgba(255,211,77,0.15)"; ctx.fill(); }
        const mid = y + rowH / 2;
        drawMission(ctx, 34, mid, 20, m.main);
        ctx.font = font(13, true);
        say(ctx, cut(ctx, word(m.name), SIDE_W - 50), 52, mid - 8, font(13, true), TEXT);
        ctx.font = font(11);
        const far = metres(m), tail = far && ` · ${far}`;
        say(ctx, cut(ctx, word(m.who), SIDE_W - 50 - ctx.measureText(tail).width) + tail, 52, mid + 8, font(11), SOFT);
        hit(12, y, SIDE_W, rowH, () => choose(m));
        y += rowH;
      }
    }
  }
  function filterBar(ctx) {
    const wide = W >= WIDE, gap = Math.max(6, 44 * px - 38);
    let x = FILTERS_X;
    FILTERS.forEach((f, i) => {
      const lit = f === filter, named = wide || lit;
      ctx.font = font(11, true);
      const w = named ? Math.ceil(ctx.measureText(word(f.name)).width) + 36 : 38;
      if (lit) goldButton(ctx, x, 12, w, 26, 13); else glass(ctx, x, 12, w, 26, 13);
      drawSign(ctx, signs.get(f.sign), named ? x + 15 : x + w / 2, 25, 18);
      if (named) say(ctx, word(f.name), x + 27, 26, font(11, true), lit ? INK : TEXT);
      tag(ctx, String(i + 1), x + w - 4, 39);
      hit(x, 12, w, 26, () => filterBy(f));
      x += w + gap;
    });
  }
  function corner(ctx) {
    const x = W - 27;
    glass(ctx, x - 15, 10, 30, 30, 15);
    roundButton(ctx, x, 25, "×", 15);
    tag(ctx, "Esc", x, 45);
    hit(x - 15, 10, 30, 30, close);
    const step = Math.max(46, 46 * px), low = H - 27, high = low - step;
    glass(ctx, x - 16, high - 18, 32, step + 36, 16);
    ctx.fillStyle = "rgba(255,255,255,0.14)"; ctx.fillRect(x - 10, low - step / 2, 20, 1);
    for (const [sign, y, by] of [["+", high, BUTTON_ZOOM], ["−", low, 1 / BUTTON_ZOOM]]) {
      say(ctx, sign, x, y, font(19, true), TEXT, "center");
      hit(x - 16, y - 18, 32, 36, () => zoom(W / 2, H / 2, by));
    }
    // north is to the left
    const nx = W - 66;
    glass(ctx, nx - 15, low - 13, 30, 26, 13);
    say(ctx, "N", nx + 3, low + 0.5, font(11, true), TEXT, "center");
    ctx.beginPath(); ctx.moveTo(nx - 11, low); ctx.lineTo(nx - 5, low - 4); ctx.lineTo(nx - 5, low + 4); ctx.closePath(); ctx.fillStyle = GOLD; ctx.fill();
  }
  function box(ctx) {
    if (!pick) return;
    const w = Math.min(BOX_W, W - 24), h = Math.max(50, 44 * px + 6), x = (W - w) / 2, y = H - 12 - h, mid = y + h / 2;
    glass(ctx, x, y, w, h, 12);
    hits.push({ x, y, w, h, go: null });
    if (pick.main !== undefined) drawMission(ctx, x + 26, mid, 28, pick.main);
    else if (pick.sign) drawSign(ctx, signs.get(pick.sign), x + 26, mid, 30);
    else drawPin(ctx, x + 26, mid + 13, 26);
    const words = word(isTo(pick) ? WORDS.remove : WORDS.take);
    ctx.font = font(14, true);
    const bw = Math.max(100, Math.ceil(ctx.measureText(words).width) + 24), bx = x + w - bw - 8, room = bx - x - 56;
    goldButton(ctx, bx, mid - 17, bw, 34, 9);
    say(ctx, words, bx + bw / 2, mid + 1, font(14, true), INK, "center");
    tag(ctx, "E", bx + bw - 3, mid - 17);
    hit(bx, mid - 17, bw, 34, golden);
    ctx.font = font(14, true);
    say(ctx, cut(ctx, word(pick.name), room), x + 48, mid - 8, font(14, true), TEXT);
    const zone = word(places.zoneAt(pick.x, pick.y).name), far = metres(pick);
    const line = [zone === word(pick.name) ? "" : zone, far && `${far} ${word(me.driving ? WORDS.car : WORDS.foot)}`].filter(Boolean).join(" · ");
    ctx.font = font(11);
    say(ctx, cut(ctx, line, room), x + 48, mid + 9, font(11), SOFT);
  }

  function draw(ctx, viewW, viewH, css) {
    if (!on || (!dirty && viewW === W && viewH === H)) return;
    W = viewW; H = viewH; px = css; dirty = false; hits.length = 0;
    keepIn();
    ctx.save();
    ground(ctx);
    marks(ctx);
    missionList(ctx);
    filterBar(ctx);
    corner(ctx);
    box(ctx);
    ctx.restore();
  }

  return {
    get on() { return on; },
    get dirty() { return dirty; }, set dirty(v) { dirty = v; },
    get picture() { return picture; }, set picture(p) { picture = p; dirty = true; },
    open, close, down, move, up, wheel, key, update, draw,
  };
}
