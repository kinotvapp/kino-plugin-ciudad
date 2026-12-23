import test from "node:test";
import assert from "node:assert/strict";
import { topOf } from "../game/driving.mjs";
import { engineOf } from "../game/engine-sound.mjs";

test("the engine: higher with the speed in each gear, lower at each change, never outside its range; the bike high, the truck low", () => {
  const out = {}, idle = {}, full = {};
  for (const [kind, changes] of [["car", 2], ["moto", 3], ["heavy", 2]]) {
    const top = topOf(kind);
    let was = 0, drops = 0;
    for (let v = 0; v <= top; v++) {
      const { hz, cut, gain } = engineOf(kind, v, top, out);
      if (hz < was) drops++;
      was = hz;
      assert.ok(hz >= 40 && hz <= 300 && cut >= 500 && cut <= 1600 && gain >= 0.05 && gain <= 0.11, `${kind} at ${v}: ${hz} ${cut} ${gain}`);
    }
    assert.equal(drops, changes, kind);
    assert.equal(engineOf(kind, -30, top, out).hz, engineOf(kind, 30, top, {}).hz, "backwards");
    assert.equal(engineOf(kind, 3 * top, top, out).hz, engineOf(kind, top, top, {}).hz);
    idle[kind] = engineOf(kind, 0, top, {}).hz; full[kind] = engineOf(kind, top, top, {}).hz;
  }
  for (const at of [idle, full]) assert.ok(at.moto > at.car && at.car > at.heavy);
});
