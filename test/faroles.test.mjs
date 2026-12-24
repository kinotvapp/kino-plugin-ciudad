// The lamps' own drawings (tools/props/faroles) as tools/cut_props.py takes them, with a small one made up here.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// A post with an arm to the left, amber, over clear green: a glow hidden where nothing shows.
const PY = `
import sys, json, numpy as np
from pathlib import Path
from PIL import Image
sys.path.insert(0, sys.argv[1])
import cut_props as c
c.FAROLES = Path(sys.argv[2])
a = np.zeros((100, 60, 4), np.uint8); a[..., 1] = 255
for y0, y1, x0, x1 in ((0, 100, 40, 44), (0, 6, 10, 40)):
    a[y0:y1, x0:x1] = (200, 120, 40, 254)
Image.fromarray(a, "RGBA").save(c.FAROLES / "parque.png")
art, own = c.lamp_art("lamp", "lamps", 0, 1)
g, wide = c.standing(art, 26.76, 70, 0.795)
cell = np.array(c.bled(g, (128, 256)))
print(json.dumps({"own": own, "other": c.lamp_art("streetlamp", "lamps", 1, 1)[1], "size": g.size, "wide": wide,
                  "clear": int((cell[..., 3] == 0).sum()), "colours": np.unique(cell[..., :3].reshape(-1, 3), axis=0).tolist()}))
`;

test("an owner's drawing takes the place of the sheet's, keeps its post on the spot and hides no other colour", () => {
  const dir = mkdtempSync(join(tmpdir(), "faroles-"));
  try {
    const got = JSON.parse(execFileSync("python", ["-c", PY, fileURLToPath(new URL("../tools", import.meta.url)), dir], { encoding: "utf8" }));
    assert.deepEqual([got.own, got.other], [true, false]);
    const [w, h] = got.size, [left, right] = got.wide, drawn = 26.76 + left + right;
    assert.equal(h, 248);
    assert.ok(Math.abs(drawn - 70 * w / h) < 0.02);
    assert.ok(Math.abs(-left + (32 / 34) * drawn - 0.795 * 26.76) < 0.2, "the post, 32 of 34 px across, where it stood");
    assert.ok(got.clear > 20000);
    for (const [r, g, b] of got.colours) assert.ok(r > 150 && g < 160 && b < 90, `${r},${g},${b}`); // the figure's, never the hidden green
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
