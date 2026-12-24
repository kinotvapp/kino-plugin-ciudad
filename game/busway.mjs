// What is on a busway and is no bus (pure): Kino's vehicle, driven or left, and cars that stand there. The buses' own ways are transit.mjs's.
import { carOverlaps } from "./hit.mjs";

const SLOW = 5; // u/s: it stands

/** lines: those of transit.mjs; width: of a bus. */
export function createBusway({ lines, width }) {
  // Each way from end to end, as wide as a bus.
  const strips = lines.flatMap((l) => l.legs).map(({ x0, y0, hx, hy, halts }) => {
    const s = halts.at(-1).at, across = Math.abs(hy) * width, along = Math.abs(hx) * width;
    return { x: Math.min(x0, x0 + hx * s) - across / 2, y: Math.min(y0, y0 + hy * s) - along / 2, w: Math.abs(hx) * s + across, h: Math.abs(hy) * s + along };
  });
  const list = [], pool = []; // pool: the things of the list, used again
  const on = (car) => { for (let i = 0; i < strips.length; i++) if (carOverlaps(car, strips[i])) return true; return false; };
  function add(car) {
    if (!on(car)) return;
    const t = pool[list.length] ??= { x: 0, y: 0, w: 0, h: 0, angle: 0 };
    t.x = car.x; t.y = car.y; t.w = car.vehicle.length; t.h = car.vehicle.width; t.angle = car.angle;
    list.push(t);
  }
  return {
    /** { x, y, w (length), h (width), angle } each: always the same array. */
    list, on,
    /** driven: the vehicle Kino drives, or null; standing: those with nobody in them; cars: the traffic's. */
    update(driven, standing, cars) {
      list.length = 0;
      if (driven) add(driven);
      for (let i = 0; i < standing.length; i++) if (!standing[i].parked) add(standing[i]); // the map parks none there
      for (let i = 0; i < cars.length; i++) if (cars[i].placed && (cars[i].halted || cars[i].loose || cars[i].speed < SLOW)) add(cars[i]);
    },
  };
}
