"""Kino's sheet, tools/sheets/kino.png, and the dye of his hair, shirt and trousers, tools/sheets/kino-dye.png (dye_kino.py), from
the owner's drawings in marker colours: red hair, green shirt, blue jeans. 128 px cells, a row a direction (s, se, e, ne, n,
no, o, so), columns standing, steps 1-8, guard, punch, kick, hurt, down, and standing with half a breath and a whole one, in
a 2048x1024 picture (power of two, for mipmaps). The edges stay soft. In kino.png he wears what he begins with.

tools/kino/kino-guide.png: 8 x 10 cells, two rows a direction: standing and seven figures; one more, guard, punch, kick, hurt, down
(and two of breathing, too unlike each other: his breath is made from the standing one). kino-guide-se.png,
kino-guide-e.png and kino-guide-ne.png, 4 x 2: those walks with whole steps, which the first has not. What their clear pixels hide is of no account. The figures are not drawn in
walking order: STEPS is the animation. West is east mirrored. poses-art.png beside them has Kino on the motorbike
(cut_cars.py).

Usage: python tools/cut_kino.py [--check]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "tools" / "kino"
OUT = ROOT / "tools" / "sheets" / "kino.png"
CELL, COLS, ROWS, FEET = 128, 16, 8, 120
TALL = 111  # px of him standing
FINE = 4  # the cells are drawn so much finer, then shrunk
# 0-7: the figures of a direction's first row; 8: the second's first. For se, e and ne, those of their own drawings.
STEPS = [(5, 8, 1, 3, 4, 2, 6, 2), (0, 5, 6, 2, 4, 3, 1, 7), (4, 5, 1, 7, 0, 6, 2, 3), (4, 5, 1, 7, 0, 6, 2, 3), (7, 2, 5, 8, 1, 3, 6, 4)]
STANDING = [0, 14, 0, 0, 0]  # se: the first looks the other way, a breathing one does not
BREATH = {0: 0, 14: 0.7, 15: 1.4}  # px his chest is higher, by column
BELT, CHEST = 0.47, 0.2  # down his height: from the one up the body is drawn out, and from the other up only lifted


def cell_of(a, r, c):
    return a[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL]


def figures(name, cols, rows):
    """The cells of a drawing, their colours weighed by alpha."""
    im = Image.open(ART / name)
    assert im.mode == "RGBA", (name, im.mode)
    a = np.asarray(im).astype(np.float32)
    a = np.dstack([a[..., :3] * (a[..., 3:] / 255), a[..., 3]])
    w, h = im.width / cols, im.height / rows
    return [a[round(r * h):round((r + 1) * h), round(c * w):round((c + 1) * w)] for r in range(rows) for c in range(cols)]


def extent(g):
    ys = np.nonzero((g[..., 3] >= 128).any(1))[0]
    return ys[0], ys[-1] + 1


def head_x(g, top, tall):
    return np.nonzero(g[top:top + round(tall * 0.1), :, 3] >= 128)[1].mean() + 0.5


def draw(g, k, x0, y0, lift=0.0):
    """g at k on a cell: its (x0, y0) at the middle of the cell, TALL over the ground line; lift: BREATH."""
    n = CELL * FINE
    y = (np.arange(n) + 0.5) / FINE - (FEET - TALL)
    if lift:  # which line of the standing figure is seen at each
        belt, chest = BELT * TALL, CHEST * TALL
        y = np.where(y >= belt, y, np.where(y <= chest - lift, y + lift, belt - (belt - y) * (belt - chest) / (belt - chest + lift)))
    ys, xs = y0 + y / k - 0.5, x0 + ((np.arange(n) + 0.5) / FINE - CELL / 2) / k - 0.5
    i, j = np.clip(np.floor(ys).astype(int), 0, g.shape[0] - 2), np.clip(np.floor(xs).astype(int), 0, g.shape[1] - 2)
    fy, fx = np.clip(ys - i, 0, 1)[:, None, None], np.clip(xs - j, 0, 1)[None, :, None]
    a, b, c, d = g[i][:, j], g[i][:, j + 1], g[i + 1][:, j], g[i + 1][:, j + 1]
    out = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
    out[(ys < -0.5) | (ys > g.shape[0] - 0.5)] = 0
    out[:, (xs < -0.5) | (xs > g.shape[1] - 0.5)] = 0
    out = out.reshape(CELL, FINE, CELL, FINE, 4).mean((1, 3))
    alpha = out[..., 3:]
    out = np.dstack([out[..., :3] * 255 / np.maximum(alpha, 1e-6), alpha])
    out[alpha[..., 0] < 8] = 0
    return np.clip(out, 0, 255)


def feet_middle(cell):
    """x of the middle of what stands on the ground: the opaque span of the figure's bottom tenth. That is both feet in a
    two-footed pose, and only the standing foot in the kick and the hurt."""
    a = cell[..., 3] >= 128
    ys = np.where(a.any(axis=1))[0]
    xs = np.where(a[ys[-1] + 1 - max(2, (ys[-1] + 1 - ys[0]) // 10):].any(axis=0))[0]
    return (xs[0] + xs[-1] + 1) / 2


def aside(cell, x):
    """cell moved by x, as far as it has room."""
    xs = np.where((cell[..., 3] >= 128).any(axis=0))[0]
    return np.roll(cell, min(max(round(x), 2 - xs[0]), CELL - 3 - xs[-1]), axis=1)


def guide():
    """The sheet's rows s to n, in the marker colours (float RGBA, 5 x COLS cells)."""
    art, walks = figures("kino-guide.png", 8, 10), {r: figures(f"kino-guide-{d}.png", 4, 2) for r, d in ((1, "se"), (2, "e"), (3, "ne"))}
    out = np.zeros((5 * CELL, COLS * CELL, 4))
    for r in range(5):
        own = art[r * 16:r * 16 + 16]
        stand = own[STANDING[r]]
        top, foot = extent(stand)
        k, middle = TALL / (foot - top), head_x(stand, top, foot - top)
        for c, lift in BREATH.items():
            cell_of(out, r, c)[:] = draw(stand, k, middle, top, lift)
        steps = [walks.get(r, own)[i] for i in STEPS[r]]
        tall = np.max([np.subtract(*extent(g)[::-1]) for g in steps])
        for n, g in enumerate(steps):
            y0 = extent(g)[0]
            cell_of(out, r, 1 + n)[:] = draw(g, TALL / tall, head_x(g, y0, tall), y0)
        for n in range(5):  # guard, punch, kick, hurt, down: on the ground, at the size he stands
            g = own[9 + n]
            wide = np.nonzero((g[..., 3] >= 128).any(0))[0]
            y1 = extent(g)[1]
            cell = draw(g, k, (wide[0] + wide[-1] + 1) / 2, y1 - TALL / k)
            cell_of(out, r, 9 + n)[:] = aside(cell, feet_middle(cell_of(out, r, 0)) - feet_middle(cell)) if n < 4 else cell
    return out


def mirrored(a):
    """The rows s to n with those of the west under them."""
    west = [np.concatenate([cell_of(a, r, c)[:, ::-1] for c in range(COLS)], 1) for r in (3, 2, 1)]
    return np.concatenate([a, *west])


def build():
    import dye_kino  # which takes this module's moves
    base, _ = dye_kino.sheets()
    Image.fromarray(base, "RGBA").save(OUT, optimize=True)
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
