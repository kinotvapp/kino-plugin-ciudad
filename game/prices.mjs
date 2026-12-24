// What things cost in the city, in Colombian pesos (rounded, about 2026). Pure data, shared by shops, transport and people.
// Keys are the shops' kinds and the `use` of public buildings; each has the few things one can pay for there.
export const PRICES = {
  tienda: { gaseosa: 3500, empanada: 2500, mercado: 28000 },
  super: { gaseosa: 2900, empanada: 2000, pan: 800, fruta: 4000, jugo: 4800, curitas: 3200, camiseta: 12000, pantalon: 36000 }, // the D1: some 20 % under the others
  panaderia: { tinto: 1800, pan: 1000, desayuno: 12000 },
  drogueria: { curitas: 4000, remedio: 18000, tinte: 15000 }, // tinte: a new hair colour (wardrobe.mjs)
  corrientazo: { almuerzo: 16000, sopa: 7000 },
  cine: { boleta: 15000, crispetas: 14000 },
  taller: { despinche: 10000, reparacion: 60000 },
  gasolinera: { recarga: 15000 }, // Kino's battery
  market: { fruta: 5000, mercado: 45000, jugo: 6000, camiseta: 15000, pantalon: 45000 },
  crafts: { camiseta: 15000, pantalon: 45000 }, // the craft stalls (the map's `crafts` objects)
  cafe: { tinto: 3000, torta: 9000 },
  // street stalls, by what they sell
  stall: { "hot-dogs": 9000, "ice-cream": 5000, arepas: 6000, wafers: 4500, fruit: 5000, coffee: 1500, empanadas: 2500, sweets: 1000, flowers: 12000 },
  hospital: { urgencias: 40000 },
  "health-post": { consulta: 5000 },
  hotel: { noche: 140000 },
  airport: { tiquete: 280000 },
  transit: { transmikino: 3500, bus: 3200, alimentador: 0 },
  taxi: { minima: 6500, cuadra: 350 }, // the least one pays, and each block (10 cells) beyond the first five
};

// The north is dearer (owner): factor by neighbourhood, named as in the map's `barrios` layer. Unknown ones pay the plain price.
export const BARRIO = { "Chicó": 1.8, Chapinero: 1.3, "La Candelaria": 1.15, Centro: 1, "Fontibón": 0.95, Restrepo: 0.85, "San Cristóbal": 0.7 };
// Names match with or without accents and in any case.
const plain = (name) => String(name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const FACTOR = new Map(Object.entries(BARRIO).map(([name, k]) => [plain(name), k]));
// One tariff for the whole city: fares, public hospitals.
const SAME = new Set(["transit", "taxi", "hospital", "health-post", "airport"]);

/** Price of a thing in a neighbourhood, in pesos rounded to 100 (to 50 under 2000); 0 when nobody sells it there. */
export function priceOf(place, thing, barrio) {
  const n = PRICES[place]?.[thing] ?? 0, k = SAME.has(place) ? 1 : FACTOR.get(plain(barrio)) ?? 1, step = n * k < 2000 ? 50 : 100;
  return k === 1 ? n : Math.round((n * k) / step) * step;
}

/** Taxi fare in pesos for a ride of `cells` cells, rounded up to 100. */
export const taxiFare = (cells) => Math.ceil((PRICES.taxi.minima + Math.max(0, cells / 10 - 5) * PRICES.taxi.cuadra) / 100) * 100;

/** "$ 16.000", as prices are written in Colombia. */
export const pesos = (n) => "$ " + String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ".");

const h = (from, to) => [from * 60, to * 60];
/** Opening hours in minutes of the day [from, to); "to" beyond 1440 runs past midnight. A place that is not listed never closes. */
export const HOURS = {
  tienda: h(6, 22), panaderia: h(5, 20), drogueria: h(7, 22), corrientazo: h(11, 16), cine: h(14, 24), taller: h(8, 18), banco: h(8, 16),
  super: h(7, 21), iglesia: h(18.5, 20.5), market: h(5, 17), crafts: h(9, 18), cafe: h(8, 21), school: h(6, 21), "health-post": h(7, 19), museum: h(9, 17), library: h(8, 20), church: h(6, 20),
  "city-hall": h(8, 17), congress: h(8, 18), transit: h(4.5, 24),
  // street stalls, by what they sell; fast food closes at 20:00 (owner)
  stall: { arepas: h(11, 20), empanadas: h(11, 20), "hot-dogs": h(11, 20), coffee: h(5, 12), fruit: h(8, 17), "ice-cream": h(10, 18), wafers: h(10, 18), sweets: h(8, 20), flowers: h(8, 18) },
};

const SUNDAYS = { iglesia: h(9, 12) }; // besides HOURS, on Sundays

/** The opening spans of a day (clock.day: 6 is a Sunday), the earlier first; none for what never closes. */
export function spansOf(place, thing, day) {
  const t = HOURS[place], span = Array.isArray(t) ? t : t?.[thing];
  return !span ? [] : SUNDAYS[place] && ((day % 7) + 7) % 7 === 6 ? [SUNDAYS[place], span] : [span];
}

/** Is it open at this minute of the day (clock.minuteOfDay)? `thing` only matters for stalls, `day` for what has other hours on Sundays. */
export function isOpen(place, thing, minuteOfDay, day) {
  const spans = spansOf(place, thing, day);
  if (!spans.length) return true;
  const m = ((minuteOfDay % 1440) + 1440) % 1440;
  return spans.some((span) => (m >= span[0] && m < span[1]) || m + 1440 < span[1]);
}
