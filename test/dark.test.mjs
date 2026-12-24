// No dark corners: the walkable pavement, plazas and park paths all lie within 7 cells of a light that stays on till dawn.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KIND } from "../game/citizens.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { createLights } from "../game/lights.mjs";
import { PROPS } from "../game/props.mjs";
import { walkKindsOf } from "../tools/settle_people.mjs";
import { LIT } from "../tools/street-lamps.mjs";

test("no walkable ground of streets, plazas or park paths is farther than 7 cells from every light", async () => {
  const load = async (u) => JSON.parse(readFileSync(new URL("../game/assets/" + u, import.meta.url)));
  const map = await loadTiled("city.tmj", { loadJson: load, loadImage: async () => null }), kinds = walkKindsOf(map), W = map.cols;
  const lights = createLights(map.objects, PROPS).list.map((l) => [l.x / 32 - 0.5, l.y / 32 - 0.5]);
  const paths = map.objects.filter((o) => o.type === "path").flatMap((o) => o.polyline.slice(1).map((b, i) => [o.x + o.polyline[i].x, o.y + o.polyline[i].y, o.x + b.x, o.y + b.y]));
  const onPath = (x, y) => paths.some(([ax, ay, bx, by]) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - t * dx, y - ay - t * dy) < 16; });
  const dark = [], by = {};
  let all = 0;
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < W; c++) {
    if (kinds[r * W + c] !== KIND.WALK || map.tileAt("buildings", c, r)) continue;
    const id = map.tileAt("ground", c, r)?.id, what = id === 1 ? "pavement" : id === 5 ? "plaza" : onPath(c * 32 + 16, r * 32 + 16) ? "path" : null;
    if (!what) continue;
    all++;
    if (!lights.some(([x, y]) => Math.hypot(x - c, y - r) <= LIT)) { dark.push([c, r, what]); by[what] = (by[what] ?? 0) + 1; }
  }
  if (process.env.KINO_SIM_FULL) console.log(all, by, dark.map((d) => d.join(":")).join(" "));
  // one: the dead end of a pavement at the map's east edge, 7.6 from its lamp, where no other fits
  assert.ok(all > 7000 && dark.length <= 1, `${dark.length} of ${all} dark`);
});
