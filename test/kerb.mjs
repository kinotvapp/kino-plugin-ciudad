// kerb for stopsOf, as main.js makes it: where a buseta can stand.
import { createBerths } from "../game/buseta.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";

export function kerbOf(map) {
  const { cols, rows } = map, isCross = (c, r) => map.tileAt("ground", c, r)?.id === 3, lanes = buildLanes(cols, rows, laneRoad(map), busways(map));
  const berths = createBerths({ lanes, signals: buildSignals(lanes, cols, rows, isCross), isCross });
  return (x, y) => berths(x, y).length > 0;
}
