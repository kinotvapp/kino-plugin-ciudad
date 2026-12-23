// kerb for stopsOf, as main.js makes it: where a buseta can stand.
import { createBerths } from "../game/buseta.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTransit } from "../game/transit.mjs";
import { BUSES } from "../game/vehicles.mjs";

export function kerbOf(map) {
  const { cols, rows } = map, isCross = (c, r) => map.tileAt("ground", c, r)?.id === 3, lanes = buildLanes(cols, rows, laneRoad(map), busways(map));
  const berths = createBerths({ lanes, signals: buildSignals(lanes, cols, rows, isCross), isCross });
  return (x, y) => berths(x, y).length > 0;
}

/** The TransmiKino of a map, as main.js makes it. */
export function realTransit(map) {
  const { cols, rows } = map, isCross = (c, r) => map.tileAt("ground", c, r)?.id === 3, signals = buildSignals(buildLanes(cols, rows, laneRoad(map), busways(map)), cols, rows, isCross);
  return createTransit({ objects: map.objects, signals, isCross, vehicle: { length: 205, width: BUSES.front.width, kind: "heavy" } });
}
