// Kino in the way of the traffic (pure). The cars brake for him and honk; once he has stood still in the road for a while, on foot or in a vehicle, he is
// to them as something parked: they go round him where they can. Until he moves.
const STILL_MS = 6000, MOVED = 1; // u

/** traffic: { setObstacle, giveBack, take }. */
export function createInWay(traffic) {
  let ms = 0, x = NaN, y = NaN, thing = null;
  const free = () => { if (thing) traffic.take(thing); thing = null; ms = 0; };
  return {
    /** Is he as something parked now? */
    get parked() { return thing !== null; },
    /** Every frame, before traffic.update. box: his, { x, y, w, h } along the axes, or null while he is not there. */
    update(dt, box) {
      const moved = !box || !(Math.abs(box.x - x) < MOVED && Math.abs(box.y - y) < MOVED);
      if (moved) { free(); x = box ? box.x : NaN; y = box ? box.y : NaN; } else if (!thing && (ms += dt) > STILL_MS) {
        ms = 0;
        const t = { x: x + box.w / 2, y: y + box.h / 2, w: box.w, h: box.h, angle: Math.PI / 2 };
        if (traffic.giveBack(t)) thing = t; // on the pavement he is in nobody's way
      }
      traffic.setObstacle(thing ? null : box);
    },
  };
}
