// cam.x / cam.y are the camera CENTRE (td-math clampCamera); true when a box [x0,x1]x[y0,y1] touches the view.
export const lightVisible = (L, camX, camY, w, h) => {
  const vx = camX - w / 2, vy = camY - h / 2;
  return !(L.x1 < vx || L.x0 > vx + w || L.y1 < vy || L.y0 > vy + h);
};

// Head position for an approach heading dir (0 N, 1 E, 2 S, 3 W): the junction corner at the driver's right, pushed
// out by q. When that cell is not `ok` (apron drawn as road), step outward along the diagonal, then along x, then y,
// up to 2 tiles; keep the original if nothing fits. Setup-time only (allocates the result).
export function headCorner(x0, y0, x1, y1, dir, q, tile, ok) {
  const sx = dir === 0 || dir === 3 ? 1 : -1, sy = dir === 0 || dir === 1 ? 1 : -1;
  const bx = sx > 0 ? x1 + q : x0 - q, by = sy > 0 ? y1 + q : y0 - q;
  for (const [ax, ay] of [[1, 1], [1, 0], [0, 1]]) {
    for (let k = 0; k <= 2; k++) {
      const x = bx + sx * ax * k * tile, y = by + sy * ay * k * tile;
      if (ok(Math.floor(x / tile), Math.floor(y / tile))) return { x, y };
    }
  }
  return { x: bx, y: by };
}
