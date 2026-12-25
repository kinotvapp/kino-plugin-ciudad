// What goes on the city's maps: which places, each once, their signs and the other marks. Pure but for what draws on a canvas.
//
// metres(units) -> what is left of a way in metres, by tens, never less than 10
// distance(metres, lang) -> it in words: "90 m", from 1000 on "1,2 km" (es) or "1.2 km"
// FILTERS                    6 of { id, name, sign, kinds }
// sitesOf({ places, objects }) -> [{ id, kind, name, zone, x, y, box, rank }]; objects: the map's, for its stations and portals.
//                            x, y in world units; box: the piece of a place with no door, null for the others
// spread(sites, k, gap)      those that fit, by rank and then by order, none nearer than `gap` view units at `k` units a cell
// signPictures({ canvas, atlas, make }) -> Map kind -> 48 x 48 canvas; canvas: the atlas's; make: () => a new canvas
// drawSign(ctx, picture, x, y, s), drawMission(ctx, x, y, s, main), drawPin(ctx, x, y, s) (its point at x, y)
// drawMe(ctx, x, y, s, angle)   angle as driving.mjs has it: 0 is up, clockwise
// drawWay(ctx, route, from, toMap, w)   route: { points: [{ x, y, s }] }; from: units gone along it; toMap(x, y, out)
// ARROW, arrowPicture(canvas) -> ImageData: the arrow of the way on the ground, pointing up, and its free place of the sheet
// ARROW_ALPHA                how much of it shows (gl.mark)
import { GOLD, INK, round } from "./ui-look.mjs";

export const metres = (units) => Math.max(10, Math.round(units * 3 / 320) * 10); // a cell is 3 m
export const distance = (m, lang) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace(".", /^es\b/i.test(lang) ? "," : ".")} km`);

const filter = (id, es, en, sign, kinds) => ({ id, name: { es, en }, sign, kinds });
export const FILTERS = [
  filter("shops", "Tiendas", "Shops", "tienda", ["tienda", "super", "market"]),
  filter("food", "Comida", "Food", "corrientazo", ["panaderia", "corrientazo", "cafe"]),
  filter("health", "Salud", "Health", "drogueria", ["drogueria", "hospital", "health-post"]),
  filter("transit", "Transporte", "Transport", "station", ["station", "gasolinera", "taller"]),
  filter("parks", "Parques", "Parks", "park", ["park", "plaza", "court", "lake"]),
  filter("more", "Más", "More", "museum", ["banco", "cine", "police", "police-post", "church", "iglesia", "museum", "library", "school", "hotel", "city-hall", "congress", "airport"]),
];
const KINDS = new Set(FILTERS.flatMap((f) => f.kinds));
const RANK = ["hospital", "police", "station", "cine", "church", "congress", "city-hall", "museum", "hotel", "gasolinera", "banco", "market", "super", "library", "school", "health-post", "police-post", "iglesia", "park", "plaza", "lake", "court", "drogueria", "taller", "panaderia", "corrientazo", "tienda"];
const ONCE = new Set(["park", "plaza", "court", "lake"]); // workplaces() gives them in pieces; businesses of one name are not one place
const rankOf = (kind) => (RANK.indexOf(kind) + 1 || RANK.length + 1) - 1;
const bare = (name) => { const s = name.replace(/^(el|la|los|las|the) /i, ""); return s[0].toUpperCase() + s.slice(1); };

export function sitesOf({ places, objects }) {
  const out = [], kept = new Map(); // what is told once -> [where it is in out, the size of the piece]
  const add = (site, once, size) => {
    const had = once && kept.get(once);
    if (!had) { if (once) kept.set(once, [out.length, size]); out.push(site); }
    else if (size > had[1]) { had[1] = size; out[had[0]] = site; }
  };
  for (const w of places.workplaces()) {
    if (!KINDS.has(w.kind)) continue;
    const name = { es: bare(w.name.es), en: bare(w.name.en) };
    add({ id: w.key, kind: w.kind, name, zone: w.zone, x: w.x, y: w.y, box: w.box ?? null, rank: rankOf(w.kind) }, ONCE.has(w.kind) && `${w.kind} ${name.es} ${w.zone}`, w.cells);
  }
  // A portal and a station of one name are one place: the portal, the larger.
  for (const o of objects) {
    if (o.type !== "station" && o.type !== "portal") continue;
    const x = o.x + o.w / 2, y = o.y + o.h / 2, zone = places.zoneAt(x, y).key;
    const name = o.type === "portal" ? { es: o.name, en: o.name } : { es: `Estación ${o.name}`, en: `${o.name} station` };
    add({ id: `${o.type} ${x},${y}`, kind: "station", name, zone, x, y, box: { x0: o.x, y0: o.y, x1: o.x + o.w, y1: o.y + o.h }, rank: rankOf("station") }, `station ${o.name} ${zone}`, o.w * o.h);
  }
  return out;
}

export function spread(sites, k, gap) {
  const near = gap * 32 / k, out = [];
  for (const s of sites.slice().sort((a, b) => a.rank - b.rank)) if (out.every((q) => Math.hypot(q.x - s.x, q.y - s.y) >= near)) out.push(s);
  return out;
}

// The signs no street has, in the style of city-art's SIGNS: its 120 px box, white frame, one colour, one large white figure.
const W = "#ffffff";
const dot = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fill(); };
const line = (c, width, pts) => { c.lineWidth = width; c.beginPath(); pts.forEach(([x, y], i) => c[i ? "lineTo" : "moveTo"](x, y)); c.stroke(); };
const rects = (c, list) => { for (const r of list) c.fillRect(...r); };
const columns = (c) => {
  c.beginPath(); c.moveTo(60, 17); c.lineTo(104, 40); c.lineTo(16, 40); c.fill();
  rects(c, [[20, 44, 80, 9], [23, 56, 12, 32], [44, 56, 12, 32], [64, 56, 12, 32], [85, 56, 12, 32], [16, 92, 88, 11]]);
};
const DRAWN = {
  park: ["#2e7d43", (c) => { dot(c, 60, 46, 28); dot(c, 42, 58, 18); dot(c, 78, 58, 18); c.fillRect(54, 68, 12, 35); }],
  plaza: ["#8a6b45", (c) => { // fountain
    rects(c, [[18, 74, 84, 13], [30, 87, 60, 14], [53, 46, 14, 28], [34, 44, 52, 10], [54, 17, 12, 24]]);
    for (const [x, y] of [[36, 27], [84, 27], [25, 48], [95, 48]]) dot(c, x, y, 7);
  }],
  court: ["#2e7d43", (c, bg) => { // ball
    dot(c, 60, 60, 42);
    c.strokeStyle = bg;
    line(c, 7, [[18, 60], [102, 60]]); line(c, 7, [[60, 18], [60, 102]]);
    for (const [x, a] of [[8, -0.7], [112, Math.PI - 0.7]]) { c.beginPath(); c.arc(x, 60, 38, a, a + 1.4); c.stroke(); }
  }],
  lake: ["#1f69b3", (c) => { for (const y of [36, 61, 86]) line(c, 11, [[18, y], [32, y - 9], [46, y], [60, y + 9], [74, y], [88, y - 9], [102, y]]); }],
  station: ["#d3222a", (c, bg) => { // bus
    rects(c, [[22, 24, 76, 64], [30, 88, 14, 13], [76, 88, 14, 13]]);
    c.fillStyle = bg;
    rects(c, [[30, 33, 60, 26], [30, 70, 13, 9], [77, 70, 13, 9]]);
  }],
  church: ["#5b4a8a", (c) => rects(c, [[51, 16, 18, 88], [29, 36, 62, 18]])], // a Latin cross, white: never a red one
  congress: ["#17245c", columns],
  "city-hall": ["#17245c", columns],
  hotel: ["#7a4a28", (c) => { rects(c, [[17, 28, 12, 72], [29, 66, 74, 20], [91, 86, 12, 14], [55, 48, 48, 14]]); dot(c, 42, 53, 11); }],
};
const paintSign = (c, bg, figure) => {
  for (const [at, colour] of [[0, "#14151a"], [3, W], [10, bg]]) { c.fillStyle = colour; c.fillRect(at, at, 120 - 2 * at, 120 - 2 * at); }
  c.fillStyle = c.strokeStyle = W;
  c.lineCap = c.lineJoin = "round";
  figure(c, bg);
};

export function signPictures({ canvas, atlas, make }) {
  const { signs, civic: { signs: civic } } = atlas, out = new Map();
  const street = { ...signs, market: civic.market, hospital: civic.hospital, "health-post": civic.health, police: civic.police, "police-post": civic.police,
    school: civic.school, library: civic.school, museum: atlas.temple };
  for (const kind of KINDS) {
    const uv = street[kind], drawn = DRAWN[kind];
    if (!uv && !drawn) continue; // cafe, airport: no such place today
    const picture = make();
    picture.width = picture.height = 48;
    const c = picture.getContext("2d");
    c.fillStyle = "rgba(0,0,0,0.45)"; c.fillRect(3, 4, 44, 44); // its shadow, here once rather than blurred at every drawing
    c.imageSmoothingQuality = "high";
    if (uv) c.drawImage(canvas, uv.u0 * canvas.width, uv.v0 * canvas.height, (uv.u1 - uv.u0) * canvas.width, (uv.v1 - uv.v0) * canvas.height, 2, 2, 44, 44);
    else {
      c.save(); c.translate(2, 2); c.scale(44 / 120, 44 / 120);
      paintSign(c, ...drawn);
      c.restore();
    }
    out.set(kind, picture);
  }
  return out;
}

// Stamped on the sprite sheet (gl.stamp). gl.mark blends it; the margin is against the mipmaps.
export const ARROW = { x: 192, y: 320, w: 64, h: 64 };
export const ARROW_ALPHA = 0.55;
export function arrowPicture(canvas) {
  canvas.width = ARROW.w; canvas.height = ARROW.h;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  g.beginPath();
  for (const [x, y] of [[32, 13], [56, 37], [46, 51], [32, 37], [18, 51], [8, 37]]) g.lineTo(x, y);
  g.closePath();
  g.lineJoin = "round"; g.lineWidth = 8; g.strokeStyle = "#3c2600"; g.stroke();
  g.fillStyle = GOLD; g.fill();
  return g.getImageData(0, 0, ARROW.w, ARROW.h);
}

export function drawSign(ctx, picture, x, y, s) {
  if (picture) ctx.drawImage(picture, x - s / 2, y - s / 2, s, s);
}

const golds = new WeakMap(); // a gradient a context, made once: in the units of a mark of size 1
function goldOf(ctx) {
  let g = golds.get(ctx);
  if (!g) {
    g = ctx.createLinearGradient(-0.5, -0.5, 0.5, 0.5);
    g.addColorStop(0, "#ffe98f"); g.addColorStop(1, "#f0a500");
    golds.set(ctx, g);
  }
  return g;
}
const circle = (ctx, x, y, r, fill) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = fill; ctx.fill(); };

// A gold diamond with "!" for the main one, a turquoise disc with a star for the others.
export function drawMission(ctx, x, y, s, main) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  if (main) {
    ctx.save();
    ctx.rotate(Math.PI / 4);
    round(ctx, -0.52, -0.52, 1.04, 1.04, 0.22); ctx.fillStyle = "rgba(255,200,40,0.35)"; ctx.fill(); // its glow
    round(ctx, -0.42, -0.42, 0.84, 0.84, 0.16); ctx.fillStyle = goldOf(ctx); ctx.fill();
    ctx.strokeStyle = W; ctx.lineWidth = 0.07; ctx.stroke();
    ctx.restore();
    ctx.fillStyle = INK; round(ctx, -0.075, -0.3, 0.15, 0.36, 0.06); ctx.fill();
    circle(ctx, 0, 0.2, 0.09, INK);
  } else {
    circle(ctx, 0, 0, 0.6, "rgba(40,220,210,0.35)");
    circle(ctx, 0, 0, 0.46, "#19b5ad");
    ctx.strokeStyle = W; ctx.lineWidth = 0.08; ctx.stroke();
    ctx.beginPath();
    for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5, d = k % 2 ? 0.12 : 0.27; ctx.lineTo(d * Math.sin(a), -d * Math.cos(a)); }
    ctx.closePath(); ctx.fillStyle = W; ctx.fill();
  }
  ctx.restore();
}

export function drawPin(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath(); ctx.arc(0, -0.62, 0.4, Math.PI * 0.85, Math.PI * 0.15); ctx.lineTo(0, 0); ctx.closePath();
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 0.2; ctx.stroke();
  ctx.fillStyle = GOLD; ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 0.06; ctx.stroke();
  circle(ctx, 0, -0.62, 0.16, INK);
  ctx.restore();
}

export function drawMe(ctx, x, y, s, angle) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle); ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(0, -0.62); ctx.lineTo(0.44, 0.5); ctx.lineTo(0, 0.26); ctx.lineTo(-0.44, 0.5); ctx.closePath();
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(0,0,0,0.4)"; ctx.lineWidth = 0.3; ctx.stroke();
  ctx.fillStyle = W; ctx.fill();
  ctx.strokeStyle = INK; ctx.lineWidth = 0.09; ctx.stroke();
  ctx.restore();
}

const here = { x: 0, y: 0 }, corner = { x: 0, y: 0 }, after = { x: 0, y: 0 }; // for toMap

export function drawWay(ctx, route, from, toMap, w) {
  const p = route?.points;
  let i = 1;
  while (p && i < p.length && p[i].s <= from) i++;
  if (!p || i >= p.length) return;
  const a = p[i - 1], b = p[i], t = Math.max(0, from - a.s) / (b.s - a.s || 1);
  toMap(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, here);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(here.x, here.y);
  let x = here.x, y = here.y; // the corner before, to round no corner by more than half a stretch
  for (; i < p.length - 1; i++) {
    toMap(p[i].x, p[i].y, corner); toMap(p[i + 1].x, p[i + 1].y, after);
    ctx.arcTo(corner.x, corner.y, after.x, after.y, Math.min(w * 1.2, Math.hypot(corner.x - x, corner.y - y) / 2, Math.hypot(after.x - corner.x, after.y - corner.y) / 2));
    x = corner.x; y = corner.y;
  }
  toMap(p[i].x, p[i].y, corner);
  ctx.lineTo(corner.x, corner.y);
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(90,61,0,0.75)"; ctx.lineWidth = w * 1.75; ctx.stroke();
  ctx.strokeStyle = GOLD; ctx.lineWidth = w; ctx.stroke();
  ctx.restore();
}
