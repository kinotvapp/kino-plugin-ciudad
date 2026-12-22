// The vehicles parked in the streets: the map's `parked` points (tools/parked.mjs), which never move. Pure.

/** list: { id (the map object's), x, y, w (length), h (width), angle (as in traffic.mjs), kind, vehicle (its entry of VEHICLES) },
 * which is what setParked takes. solids: their boxes along the axes. at(x, y): the one under that point, or null. */
export function createParked(objects, VEHICLES) {
  const list = objects.filter((o) => o.type === "parked").map(({ id, x, y, properties: p }) => {
    const vehicle = VEHICLES.find((v) => v.id === p.vehicle);
    return { id, x, y, w: vehicle.length, h: vehicle.width, angle: p.dir * Math.PI / 2, kind: vehicle.kind, vehicle };
  });
  const solids = list.map(({ x, y, w, h, angle }) => {
    const across = Math.abs(Math.round(Math.sin(angle))), sx = across ? w : h, sy = across ? h : w; // always a quarter turn
    return { x: x - sx / 2, y: y - sy / 2, w: sx, h: sy };
  });
  function at(x, y) {
    for (let i = 0; i < solids.length; i++) { const b = solids[i]; if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return list[i]; }
    return null;
  }
  return { list, solids, at };
}
