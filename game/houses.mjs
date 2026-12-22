// The barrio's `houses` and `props` object layers turned into mesh input and collision rects. Pure.
const RISE = 14, WALL_H = 14, BOOTH_H = 24, DOOR_W = 12, DOOR_H = 18, GARAGE_W = 30, GARAGE_H = 20;
const PATIO_Z = 0.5, COURT_Z = 0.5, LINE_Z = 0.75, LINE = 2;
const PROPS_W = 1024, PROPS_Y = 1024, ATLAS_H = 2048; // main.js draws props.png at y = PROPS_Y of the 1024x2048 atlas

export function houseScene(objects, atlas, PROPS, { tile, floorH }) {
  const cells = new Map(), boxes = [], decals = [], gables = [], solids = [];
  const box = (x0, y0, x1, y1, z1, uv) => boxes.push({ x0, y0, x1, y1, z0: 0, z1, top: uv, side: uv });
  const flat = (x0, y0, x1, y1, z, uv) => decals.push({ x0, y0, x1, y1, z, uv });
  for (const { type, x, y, w, h, properties: p } of objects) {
    if (type === "house") {
      const wall = atlas.houseWalls[p.color];
      let over = { wall, trim: wall }; // a flat house keeps its tile's roof
      if (p.roof === "gable") {
        const roof = atlas.houseRoofs[p.tiles];
        over = { wall, trim: wall, roof, gable: true };
        gables.push({ x0: x, y0: y, x1: x + w, y1: y + h, z: p.floors * floorH, h: RISE, ridge: p.ridge, roof, wall });
      }
      for (let r = y / tile; r < (y + h) / tile; r++) for (let c = x / tile; c < (x + w) / tile; c++) cells.set(`${c},${r}`, over);
      const y0 = p.front === "n" ? y - 1 : y + h;
      const front = (at, fw, fh, uv) => box(x + at - fw / 2, y0, x + at + fw / 2, y0 + 1, fh, uv);
      front(p.garage ? w / 4 : w / 2, DOOR_W, DOOR_H, atlas.door);
      if (p.garage) front(w * 0.68, GARAGE_W, GARAGE_H, atlas.garage);
    } else if (type === "wall") {
      box(x, y, x + w, y + h, WALL_H, atlas.fence);
      solids.push({ x, y, w, h });
    } else if (type === "patio") {
      flat(x, y, x + w, y + h, PATIO_Z, atlas.patios[p.surface]);
    } else if (type === "stripe") {
      flat(x, y, x + w, y + h, LINE_Z, atlas.line);
    } else if (type === "booth") {
      boxes.push({ x0: x, y0: y, x1: x + w, y1: y + h, z0: 0, z1: BOOTH_H, top: atlas.roof[3], side: atlas.houseWalls[0] });
      solids.push({ x, y, w, h });
    } else if (type === "court") {
      const x1 = x + w, y1 = y + h, line = (a, b, c, d) => flat(a, b, c, d, LINE_Z, atlas.line);
      flat(x, y, x1, y1, COURT_Z, atlas.court);
      line(x, y, x1, y + LINE); line(x, y1 - LINE, x1, y1);
      line(x, y + LINE, x + LINE, y1 - LINE); line(x1 - LINE, y + LINE, x1, y1 - LINE);
      if (w >= h) line(x + (w - LINE) / 2, y + LINE, x + (w + LINE) / 2, y1 - LINE);
      else line(x + LINE, y + (h - LINE) / 2, x1 - LINE, y + (h + LINE) / 2);
    } else if (Object.hasOwn(PROPS, type)) {
      const d = PROPS[type], px = d.cells[(p.variant ?? 0) % d.cells.length], x0 = x - d.w / 2, y0 = y - d.h / 2;
      // Ground props share one height above the walls: their art never overlaps, and one low height keeps the art over
      // its footprint. Pots and bikes stand on sidewalks: under the people (z 4 up). Roof props clear the roof details (14).
      const z = p.z !== undefined ? p.z + 15 : type === "pot" || type === "bike" ? 3 : 16;
      flat(x0, y0, x0 + d.w, y0 + d.h, z, { u0: px.u0 / PROPS_W, v0: (PROPS_Y + px.v0) / ATLAS_H, u1: px.u1 / PROPS_W, v1: (PROPS_Y + px.v1) / ATLAS_H });
      if (p.z === undefined && d.solid) solids.push({ x: x + d.solid.dx, y: y + d.solid.dy, w: d.solid.w, h: d.solid.h });
    }
  }
  return { houseAt: (c, r) => cells.get(`${c},${r}`) ?? null, boxes, decals, gables, solids };
}
