"""Cut the 8 Kino source sheets into tools/kino/kino-sheet.png (5 cols x 8 rows of 64x64).

Usage: python tools/cut_kino.py [--check]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DIRS = ["s", "se", "e", "ne", "n", "no", "o", "so"]  # row order = direction index
OUT = ROOT / "tools" / "kino" / "kino-sheet.png"
CELL, COLS, FEET = 64, 5, 60
EMPTY, MIN_AREA = 16, 200  # alpha <= EMPTY is empty; smaller specks are not figures


def figures(path):
    im = Image.open(path).convert("RGBA")
    mask = np.asarray(im)[:, :, 3] > EMPTY
    filled = mask.any(axis=0)
    runs, start = [], None
    for x, f in enumerate(list(filled) + [False]):
        if f and start is None:
            start = x
        elif not f and start is not None:
            runs.append((start, x))
            start = None
    runs = [(a, b) for a, b in runs if mask[:, a:b].sum() >= MIN_AREA]
    if len(runs) != COLS:
        sys.exit(f"{path.name}: found {len(runs)} figures, expected {COLS}")
    out = []
    for a, b in runs:
        ys = np.where(mask[:, a:b].any(axis=1))[0]
        sub = im.crop((a, ys[0], b, ys[-1] + 1))
        a_ch = np.asarray(sub)[:, :, 3] <= EMPTY
        arr = np.array(sub)
        arr[a_ch] = 0  # drop near-zero specks
        xs = np.where((arr[:, :, 3] > 0).any(axis=0))[0]
        out.append(Image.fromarray(arr).crop((xs[0], 0, xs[-1] + 1, arr.shape[0])))
    return out


def build():
    rows = [figures(ROOT / "tools" / "kino" / f"kino-{d}.png") for d in DIRS]
    frames = [f for r in rows for f in r]
    k = min(60 / max(f.height for f in frames), CELL / max(f.width for f in frames))
    sheet = Image.new("RGBA", (COLS * CELL, len(DIRS) * CELL), (0, 0, 0, 0))
    for r, row in enumerate(rows):
        for c, f in enumerate(row):
            w, h = max(1, round(f.width * k)), max(1, round(f.height * k))
            g = f.resize((w, h), Image.LANCZOS)
            sheet.alpha_composite(g, (c * CELL + 32 - w // 2, r * CELL + FEET - h))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT)
    print(f"wrote {OUT} scale={k:.4f}")


def check():
    im = Image.open(OUT).convert("RGBA")
    assert im.size == (COLS * CELL, len(DIRS) * CELL), im.size
    a = np.asarray(im)[:, :, 3]
    for r in range(len(DIRS)):
        for c in range(COLS):
            cell = a[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] > 0
            assert cell.any(), f"empty cell r{r} c{c}"
            xs = np.where(cell.any(axis=0))[0]
            ys = np.where(cell.any(axis=1))[0]
            cx, bottom = (xs[0] + xs[-1] + 1) / 2, ys[-1] + 1
            assert abs(cx - 32) <= 3, f"r{r} c{c} centre x {cx}"
            assert abs(bottom - FEET) <= 1, f"r{r} c{c} bottom {bottom}"
    print("check ok")


if __name__ == "__main__":
    build()
    if "--check" in sys.argv:
        check()
