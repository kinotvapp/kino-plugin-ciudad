"""Build game/sprites/goods.webp, the pictures of what is bought (game/goods.mjs), 128 px a cell, 4 cells a row, out of the
owner's two pictures on flat magenta:
  first   4 columns by 3 rows: gaseosa, empanada, tinto, pan / desayuno, almuerzo, sopa, torta / fruta, jugo, hot-dogs, arepas
  second  4 by 4: ice-cream, wafers, sweets, flowers / curitas, remedio, urgencias, consulta / recarga, camiseta, pantalon, tinte /
          boleta, crispetas, savings, mercado
The T-shirt and the trousers are white and light grey: the game dyes them.

Usage: python tools/make_goods.py [first.jpeg second.jpeg [out.webp]]
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from citizen_parts import grown, labels

ROOT = Path(__file__).resolve().parent.parent
SOURCE = [ROOT / "tools" / "ui" / "goods-food.jpeg", ROOT / "tools" / "ui" / "goods-rest.jpeg"]
OUT = ROOT / "game" / "sprites" / "goods.webp"
PX, MARGIN, COLUMNS, MOST = 128, 4, 4, 200 * 1000  # MOST: bytes of the sheet
MAGENTA = np.array([255.0, 0.0, 255.0])
ROWS = (3, 4)  # of the two pictures


def cut(art, glass):
    """The magenta of a picture made clear, its rim without pink. glass: also seen through the glasses and the steam."""
    c = np.asarray(art.convert("RGB")).astype(float)
    c0, pink = c, np.minimum(c[..., 0], c[..., 2]) - c[..., 1]  # how much more red and blue than green
    # only by the flat magenta is anything made clear: a pink flower or sweet inside stays whole
    rim = grown(pink > 180, 3)
    alpha = np.where(rim, 1 - np.clip((pink - 40) / (200 - 40), 0, 1), 1.0)
    alpha = np.where(rim, np.minimum(alpha, 1 - np.clip(pink / 255, 0, 1)), alpha)
    # a rim pixel is a mix with the magenta: the magenta is taken out of it
    part = np.maximum(alpha, 0.05)[..., None]
    c = np.where(rim[..., None], np.clip((c - (1 - part) * MAGENTA) / part, 0, 255), c)
    spill = np.where(rim, np.clip(np.minimum(c[..., 0], c[..., 2]) - c[..., 1], 0, None), 0)
    c[..., 0] -= spill
    c[..., 2] -= spill
    if glass:  # nothing to eat or drink has as much red as blue: that is magenta seen through something (specks are a red onion)
        even = np.abs(c0[..., 0] - c0[..., 2])
        lab, _ = labels((alpha > 0) & (pink > 30) & (even < 22))
        sizes = np.bincount(lab.ravel())
        sizes[0] = 0
        through = (alpha > 0) & (pink > 15) & (even < 60) & grown((sizes >= 250)[lab], 5)
        part = np.maximum(1 - pink / 255, 0.05)
        clear = np.clip((c0 - (1 - part[..., None]) * MAGENTA) / part[..., None], 0, 255).min(-1, keepdims=True)
        c = np.where(through[..., None], clear, c)
        alpha = np.where(through, np.minimum(alpha, part), alpha)
    alpha[alpha < 0.05] = 0
    return np.dstack([c, alpha * 255]).round().astype(np.uint8)


def centred(cell):
    """One thing, trimmed and centred in a PX square. Crumbs of less than 30 px are dropped."""
    lab, _ = labels(cell[..., 3] > 40)
    sizes = np.bincount(lab.ravel())
    sizes[0] = 0
    keep = sizes >= 30
    if not keep.any():
        raise SystemExit("an empty cell")
    cell = np.where(grown(keep[lab], 2)[..., None], cell, 0).astype(np.uint8)
    ys, xs = np.where(cell[..., 3] > 20)
    thing = Image.fromarray(cell[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
    k = (PX - 2 * MARGIN) / max(thing.size)
    # premultiplied, or the clear pixels' colour comes into the rim
    thing = thing.convert("RGBa").resize((max(1, round(thing.width * k)), max(1, round(thing.height * k))), Image.LANCZOS).convert("RGBA")
    out = Image.new("RGBA", (PX, PX))
    out.paste(thing, ((PX - thing.width) // 2, (PX - thing.height) // 2))
    return out


def main(sources, out=OUT):
    things = []
    for path, rows in zip(sources, ROWS):
        art = cut(Image.open(path), glass=path == sources[0])
        h, w = art.shape[:2]
        for r in range(rows):
            for n in range(COLUMNS):
                x0, x1, y0, y1 = (round(v) for v in (n * w / COLUMNS, (n + 1) * w / COLUMNS, r * h / rows, (r + 1) * h / rows))
                things.append(centred(art[y0 + 4:y1 - 4, x0 + 4:x1 - 4]))  # inside the lines between cells
    sheet = Image.new("RGBA", (COLUMNS * PX, len(things) // COLUMNS * PX))
    for i, thing in enumerate(things):
        sheet.paste(thing, (i % COLUMNS * PX, i // COLUMNS * PX))
    for quality in (92, 85, 78, 70, 60):
        sheet.save(out, quality=quality, method=6, alpha_quality=90)
        if Path(out).stat().st_size < MOST:
            break
    print(f"{out} {Path(out).stat().st_size} B, quality {quality}")


if __name__ == "__main__":
    main(sys.argv[1:3] if len(sys.argv) > 2 else SOURCE, Path(sys.argv[3]) if len(sys.argv) > 3 else OUT)
