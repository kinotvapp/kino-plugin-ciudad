"""Kino's sheet, tools/sheets/kino.png, from the owner's tools/kino/kino-sheet.png (the same grid,
larger; what its clear pixels hide is of no account): 128 px cells, a row a direction (s, se, e,
ne, n, no, o, so), columns standing, steps 1-8, guard, punch, kick, hurt, down, and standing with half a breath and a whole
one, in a 2048x1024 picture (power of two, for mipmaps). The edges stay soft.

The owner's sheet is taken as it is, but for the necks of the walk from behind, where two drawings were joined badly, and for
where he fights: his feet stay where standing has them. West is east mirrored.
poses-art.png beside it has Kino on the motorbike (cut_cars.py).

tools/dye_kino.py makes the dye of his clothes and hair with the same moves.

Usage: python tools/cut_kino.py [--check]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "tools" / "kino" / "kino-sheet.png"
OUT = ROOT / "tools" / "sheets" / "kino.png"
CELL, COLS, ROWS, FEET = 128, 16, 8, 120
BEHIND = 4  # the row seen from behind
SHIRT = 34  # where the shirt begins in its walking cells
SHOULDERS = 28  # and where it does in the standing one: the body is drawn out up to there, a twentieth taller


def cell_of(a, r, c):
    return a[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL]


def middle(cell):
    """x of the middle of his head."""
    return np.where(cell[10:24, :, 3] >= 128)[1].mean()


def over(top, base):
    """top on base, both of straight alpha."""
    ta, ba = top[..., 3:] / 255, base[..., 3:] / 255 * (1 - top[..., 3:] / 255)
    alpha = ta + ba
    return np.dstack([(top[..., :3] * ta + base[..., :3] * ba) / np.maximum(alpha, 1e-6), alpha * 255])


def mend_neck(cells, standings):
    """The head and neck of the standing figure on a walking body, which comes up to them. cells, standings: the same cell of
    every layer; where things go is decided by the first."""
    shift = round(middle(cells[0]) - middle(standings[0]))
    skin, outs = None, []
    for cell, standing in zip(cells, standings):
        body = Image.fromarray(cell[SHIRT:FEET + 2].round().astype(np.uint8), "RGBA").resize((CELL, FEET + 2 - SHOULDERS), Image.LANCZOS)
        out = np.zeros_like(cell)
        out[SHOULDERS:FEET + 2] = np.asarray(body)
        head = np.roll(standing, shift, axis=1).copy()
        head[SHOULDERS + 2:] = 0
        if skin is None:
            skin = head[SHOULDERS - 2:, :, 0] > head[SHOULDERS - 2:, :, 2] + 25  # of the rows by the shirt, only his neck
        head[SHOULDERS - 2:][~skin] = 0
        out = over(head, out)
        out[out[..., 3] < 8] = 0
        outs.append(out)
    return outs


def feet_middle(cell):
    """x of the middle of what stands on the ground: the opaque span of the figure's bottom tenth. That is both feet in a
    two-footed pose, and only the standing foot in the kick and the hurt."""
    a = cell[..., 3] >= 128
    ys = np.where(a.any(axis=1))[0]
    xs = np.where(a[ys[-1] + 1 - max(2, (ys[-1] + 1 - ys[0]) // 10):].any(axis=0))[0]
    return (xs[0] + xs[-1] + 1) / 2


def on_his_feet(cell, standing):
    """How far cell is to be moved aside, as far as it has room, to stand where he stood."""
    xs = np.where((cell[..., 3] >= 128).any(axis=0))[0]
    return min(max(round(feet_middle(standing) - feet_middle(cell)), 2 - xs[0]), CELL - 3 - xs[-1])


def fit(path):
    """An owner sheet at our size."""
    art = Image.open(path)
    assert art.mode == "RGBA" and art.width == 2 * art.height, (art.mode, art.size)
    a = np.asarray(art.resize((COLS * CELL, ROWS * CELL), Image.LANCZOS)).astype(float)  # PIL weighs the colours by their alpha
    a[a[..., 3] < 8] = 0
    return a


def arrange(*layers):
    """The corrections, in place, the same moves for every layer: the first is the drawing that decides them."""
    a = layers[0]

    def move(r, c, x):
        for l in layers:
            cell_of(l, r, c)[:] = np.roll(cell_of(l, r, c).copy(), x, axis=1)

    standings = [cell_of(l, BEHIND, 0).copy() for l in layers]
    for c in range(1, 9):
        for l, out in zip(layers, mend_neck([cell_of(l, BEHIND, c).copy() for l in layers], standings)):
            cell_of(l, BEHIND, c)[:] = out
    for r in range(5):
        aside = max(-1, min(1, round(CELL / 2 - feet_middle(cell_of(a, r, 0)))))  # the widest punch has no more room
        for c in (0, 14, 15):
            move(r, c, aside)
        for c in range(9, 13):  # guard, punch, kick, hurt
            move(r, c, on_his_feet(cell_of(a, r, c), cell_of(a, r, 0)))
    for east, west in ((1, 7), (2, 6), (3, 5)):
        for c in range(COLS):
            for l in layers:
                cell_of(l, west, c)[:] = cell_of(l, east, c)[:, ::-1]
    return layers


def build():
    a, = arrange(fit(ART))
    Image.fromarray(a.round().astype(np.uint8), "RGBA").save(OUT, optimize=True)
    print(f"wrote {OUT}")


def check():
    a = np.asarray(Image.open(OUT).convert("RGBA"))[:, :, 3]
    assert a.shape == (ROWS * CELL, COLS * CELL), a.shape
    for r in range(ROWS):
        for c in range(COLS):
            solid = cell_of(a, r, c) >= 128
            assert solid.any(), f"empty cell r{r} c{c}"
            bottom = np.where(solid.any(axis=1))[0][-1] + 1
            assert abs(bottom - FEET) <= 4, f"r{r} c{c} bottom {bottom}"
            assert not solid[:, :2].any() and not solid[:, -2:].any(), f"r{r} c{c} touches its neighbour"
    print("check ok")


if __name__ == "__main__":
    if "--check" not in sys.argv:
        build()
    else:
        before = OUT.read_bytes()
        build()
        assert before == OUT.read_bytes(), "kino.png was stale"
        check()
