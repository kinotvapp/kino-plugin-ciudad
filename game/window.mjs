// The window that opens round Kino (topdown-gl.mjs see): only over a street that a building south of it hides. Pure; only
// createCovered allocates.
const SIDES = 10, SOUTH = 8; // cells: how far along the street it is followed, and how far south a building can still cover it

/** floorsAt(c, r): of the building tile there, or 0. covered(x, y): { on, west, east, bottom }, one object, reused: the stretch of
 *  street through (x, y) between the buildings at its sides, down to the first building south of any of it. Beside it and further
 *  south they stand on their own lots, with nothing behind them to show. */
export function createCovered(floorsAt, tile) {
  const street = { on: false, west: 0, east: 0, bottom: 0 };
  return (x, y) => {
    const c = Math.floor(x / tile), r = Math.floor(y / tile);
    let a = c, b = c;
    street.on = false;
    if (floorsAt(c, r)) return street;
    while (c - a < SIDES && !floorsAt(a - 1, r)) a--;
    while (b - c < SIDES && !floorsAt(b + 1, r)) b++;
    for (let k = 1; k <= SOUTH && !street.on; k++) for (let i = a; i <= b; i++) if (floorsAt(i, r + k)) {
      street.on = true; street.west = a * tile; street.east = (b + 1) * tile; street.bottom = (r + k) * tile;
      break;
    }
    return street;
  };
}

/** walled(p): is that person within a building, where a front would not hide them? feet: how far under them their shoes are drawn. Both
 *  must be in it: who comes out shows in the doorway, and who stands behind a building, or fights there, has only the shoes on its lot. */
export const createWalled = (floorsAt, tile, feet) => (p) => {
  const c = Math.floor(p.x / tile);
  return floorsAt(c, Math.floor(p.y / tile)) > 0 && floorsAt(c, Math.floor((p.y + feet) / tile)) > 0;
};
