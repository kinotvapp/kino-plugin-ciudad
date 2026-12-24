// The neighbourhoods cut out of a makeCity() result on the 224x168 canvas they were drawn on, so the tests of each keep its own cells.
import { CANVAS, CITY_AT } from "../tools/layout.mjs";
import { PROP_BOX } from "../tools/make_city.mjs";

const W = 224, H = 168, LAWN = 7; // LAWN: the gid beyond the map's edge
// not the woods' props that the cut goes through
const whole = (o) => { const p = o.point && PROP_BOX[o.type]; return !p || (o.x >= p.w / 2 && o.y >= p.h / 2 && o.x <= W * 32 - p.w / 2 && o.y <= H * 32 - p.h / 2); };
function cut(city, [dx, dy], top = 0) { // top: the piece's first row that is its own
  const inside = (c, r) => c >= 0 && r >= 0 && c < CANVAS.W && r < CANVAS.H;
  const move = (b) => ({ ...b, x: b.x - dx, y: b.y - dy });
  const layers = city.tmj.layers.map((l) => (l.data
    ? { ...l, width: W, height: H, data: Array.from({ length: W * H }, (_, i) => { const c = i % W + dx, r = Math.floor(i / W) + dy; return inside(c, r) && r >= top + dy ? l.data[r * CANVAS.W + c] : l.name === "ground" ? LAWN : 0; }) }
    : { ...l, objects: l.objects.map((o) => ({ ...o, x: o.x - dx * 32, y: o.y - dy * 32 })).filter((o) => o.polyline || (o.x >= 0 && o.y >= top * 32 && o.x < W * 32 && o.y < H * 32 && whole(o))) }));
  const spawn = { spawnCol: dx, spawnRow: dy };
  return { ...city, tmj: { ...city.tmj, width: W, height: H, layers, properties: city.tmj.properties.map((p) => ({ ...p, value: p.name in spawn ? p.value - spawn[p.name] : p.value })) },
    lots: city.lots.map(move), uses: city.uses.map((u) => ({ ...u, lot: move(u.lot) })), park: move(city.park), plaza: move(city.plaza) };
}
// The city before Fontibón, which came last of all (tools/fontibon.mjs).
export function beforeFontibon(city) {
  const { cells, built, gone, fresh, cut } = city.fontibon, was = { ground: cells, buildings: built };
  const layers = city.tmj.layers.filter((l) => l.name !== "fontibon" && l.name !== "lamps").map((l) => (l.objects ? { ...l, objects: l.objects.filter((o) => !fresh.has(o)).map((o) => (o.id === cut.id && l.name === "props" ? { ...o, height: cut.was } : o)) } : { ...l, data: l.data.map((v, i) => was[l.name].get(i) ?? v) }));
  for (const [i, o] of gone) layers.find((l) => l.name === "props").objects.splice(i, 0, o);
  return { ...city, tmj: { ...city.tmj, layers, nextlayerid: city.tmj.nextlayerid - 2, nextobjectid: Math.min(...[...fresh].map((o) => o.id)) } };
}
// The city before San Cristóbal's crosswalks, feeder stops and park, which came last (tools/sancris.mjs, tools/park.mjs).
export function dayBefore(whole) {
  const city = beforeFontibon(whole);
  const fresh = new Set(city.tmj.layers.flatMap((l) => (l.name === "park" ? l.objects : l.name === "transit" ? l.objects.filter((o) => o.properties.some((p) => p.value === "Alimentador")) : [])));
  const layers = city.tmj.layers.filter((l) => l.name !== "park").map((l) => (l.objects ? { ...l, objects: l.objects.filter((o) => !fresh.has(o)) } : { ...l, data: l.name === "ground" ? l.data.map((v, i) => city.late.cells.get(i) ?? v) : l.data }));
  for (const [i, o] of city.late.gone) layers.find((l) => l.name === "props").objects.splice(i, 0, o);
  layers.at(-1).id--;
  return { ...city, tmj: { ...city.tmj, layers, nextlayerid: city.tmj.nextlayerid - 1, nextobjectid: Math.min(...[...fresh].map((o) => o.id)) } };
}
export const cityPiece = (city) => cut(dayBefore(city), CITY_AT, 1); // with San Cristóbal; the row above its edge sidewalk is La Candelaria's
export const chicoPiece = (city) => cut(beforeFontibon(city), city.chico);
