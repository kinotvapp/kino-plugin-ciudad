// What things cost in the city, in Colombian pesos (rounded, about 2026). Pure data, shared by shops, transport and people.
// Keys are the shops' kinds and the `use` of public buildings; each has the few things one can pay for there.
export const PRICES = {
  tienda: { gaseosa: 3500, empanada: 2500, mercado: 28000 },
  panaderia: { tinto: 1800, pan: 1000, desayuno: 12000 },
  drogueria: { curitas: 4000, remedio: 18000 },
  corrientazo: { almuerzo: 16000, sopa: 7000 },
  cine: { boleta: 15000, crispetas: 14000 },
  taller: { despinche: 10000, reparacion: 60000 },
  gasolinera: { recarga: 15000 }, // Kino's battery
  market: { fruta: 5000, mercado: 45000, jugo: 6000 },
  cafe: { tinto: 3000, torta: 9000 },
  // street stalls, by what they sell
  stall: { "ice-cream": 5000, arepas: 6000, wafers: 4500, fruit: 5000, coffee: 1500, empanadas: 2500, sweets: 1000, flowers: 12000 },
  hospital: { urgencias: 40000 },
  "health-post": { consulta: 5000 },
  hotel: { noche: 140000 },
  airport: { tiquete: 280000 },
  transit: { transmikino: 3500, bus: 3200, alimentador: 0 },
  taxi: { minima: 6500, cuadra: 350 }, // the least one pays, and each block (10 cells) beyond the first five
};

/** Price of a thing, or 0 when nobody sells it there. */
export const priceOf = (place, thing) => PRICES[place]?.[thing] ?? 0;

/** Taxi fare in pesos for a ride of `cells` cells, rounded up to 100. */
export const taxiFare = (cells) => Math.ceil((PRICES.taxi.minima + Math.max(0, cells / 10 - 5) * PRICES.taxi.cuadra) / 100) * 100;

/** "$ 16.000", as prices are written in Colombia. */
export const pesos = (n) => "$ " + String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ".");
