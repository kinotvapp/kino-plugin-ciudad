// Who drives which car (pure): somebody else for every car that is put on the street, who fits it. Looked for one a frame, long before Kino hits
// the car, because it takes a while to tell who somebody is.
// shortcut: anybody who is not in the streets may be at the wheel; right once presence.mjs says who is on their way by car.
import { hash } from "./citizens.mjs";

const STAYS = new Set(["transmikino", "police"]); // their drivers are not of the register, and stay in
const AGES = [18, 75], SPARES = 4;
const JUMP = 64; // u in a frame: it has been taken off and put somewhere else
const STRIDE = 1009; // through the register, so that those who live together do not follow each other
const TRADE = { taxi: "taxi", "airport-taxi": "taxi", bus: "buseta", "school-bus": "buseta" }; // a job -> what they drive for a living
const FITS = { "suv-black": (w) => w.lives.stratum >= 4, motorbike: (w) => w.age <= 50 && w.lives.stratum <= 4, "delivery-truck": (w) => w.age <= 65 && w.lives.stratum <= 3 };
const fits = (kind, w) => FITS[kind]?.(w) ?? w.lives.stratum >= 2;

/** cars: those of traffic.mjs; ids: the register; who(id): whoIs; free(id): neither in the streets nor drowned, nor in a car that has been hit. */
export function createDrivers({ cars, ids, who, free, seed = 1 }) {
  const seats = cars.map(() => ({ id: -1, x: 0, y: 0 })), trade = { taxi: [], buseta: [] }, spares = [], first = hash(seed, 0, 70) % ids.length;
  let looked = 0; // so many of the register; from its length on all who drive for a living are known
  const ready = (id) => free(id) && !seats.some((s) => s.id === id);
  // The next of them who can go, or -1; each goes to the end of the list.
  function next(list) {
    for (let k = list.length; k > 0; k--) { const id = list.shift(); list.push(id); if (ready(id)) return id; }
    return -1;
  }
  const waits = (i) => cars[i].placed && seats[i].id < 0 && !STAYS.has(cars[i].vehicle.id);

  return {
    /** Once a frame. */
    update() {
      let waiting = false;
      for (let i = 0; i < cars.length; i++) {
        const car = cars[i], s = seats[i];
        if (!car.placed || Math.abs(car.x - s.x) + Math.abs(car.y - s.y) > JUMP) s.id = -1;
        s.x = car.x; s.y = car.y;
        if (waits(i) && trade[car.vehicle.id]) s.id = next(trade[car.vehicle.id]);
        waiting ||= waits(i);
      }
      if (!waiting) return;
      const id = ids[(first + looked++ * STRIDE) % ids.length], w = who(id), kind = TRADE[w.job.key];
      if (w.age < AGES[0] || w.age > AGES[1] || w.job.key === "police") return;
      if (kind) { if (looked <= ids.length) trade[kind].push(id); return; }
      if (!ready(id)) return;
      for (let i = 0; i < cars.length; i++) if (waits(i) && (trade[cars[i].vehicle.id] ? looked > ids.length : fits(cars[i].vehicle.id, w))) { seats[i].id = id; return; }
      spares.push(id);
      if (spares.length > SPARES) spares.shift();
    },
    /** The id of who drives the car, the same while it is about, or -1: nobody who gets out. */
    of(car) {
      const s = seats[cars.indexOf(car)];
      if (STAYS.has(car.vehicle.id)) return -1;
      if (s.id < 0 || !free(s.id)) s.id = next(spares);
      return s.id;
    },
  };
}
