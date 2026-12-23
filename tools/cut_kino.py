"""Kino's sheet, tools/sheets/kino.png, and the dye of his hair, shirt and trousers, tools/sheets/kino-dye.png (dye_kino.py), from
the owner's drawings in marker colours: red hair, green shirt, blue jeans. 128 px cells, 16 x 8 in a 2048x1024 picture (power
of two, for mipmaps). Rows 0-4, a view each (s, se, e, ne, n), columns standing, steps 1-8, guard, punch, kick, hurt, down,
and standing with half a breath and a whole one. Rows 5-7, the running cells: n = view * 8 + step (0-7) at row 5 + n // 16,
column n % 16; the last 8 cells are empty. The west is not on the sheet: the game draws the east mirrored (walker.mjs
kinoCell). The edges stay soft. In kino.png he wears what he begins with.

tools/kino/kino-guide.png: 8 x 10 cells, two rows a direction: standing and seven figures; one more, guard, punch, kick, hurt, down
(and two of breathing, too unlike each other: his breath is made from the standing one). kino-guide-se.png,
kino-guide-e.png and kino-guide-ne.png, 4 x 2: those walks with whole steps, which the first has not. What their clear pixels hide is of no account. The figures are not drawn in
walking order: STEPS is the animation. kino-run-{s,se,e,ne,n}.png, 4 x 2: the eight moments of his run, in the order RUN from RUN_FROM,
each as tall as RUN_TALL and as high over the ground as it is drawn in its cell. poses-art.png beside them has Kino on the
motorbike (cut_cars.py).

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
VIEWS = ("s", "se", "e", "ne", "n")
RUN_ROW, RUN_STEPS = 5, 8
RUN_CELLS = len(VIEWS) * RUN_STEPS
# The cells of each run drawing, row by row from 1, in running order.
RUN = [(1, 2, 3, 8, 5, 6, 7, 4), (1, 2, 3, 3, 5, 6, 4, 7), (1, 2, 7, 3, 5, 6, 8, 4), (1, 2, 7, 4, 5, 6, 8, 8), (1, 6, 7, 8, 2, 5, 3, 4)]
# Where in that order each view's step 1 is, so that a walking step and the running one of the same number are the same moment,
# with the same leg forward: he changes from one to the other on the same foot (walker.mjs keeps the number).
RUN_FROM = (0, 7, 0, 0, 3)
# px of the tallest figure of each run: what gives his head the size it has walking. Less than TALL where he leans.
RUN_TALL = (111, 108, 108, 108, 111)


def drawn():
    """(row, column, view) of every cell that holds a figure."""
    for r in range(len(VIEWS)):
        for c in range(COLS):
            yield r, c, r
    for n in range(RUN_CELLS):
        yield RUN_ROW + n // COLS, n % COLS, n // RUN_STEPS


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


def trunk_x(g):
    """x of the middle of his upper body: between the middle of his head and that of his shirt."""
    import dye_kino  # which takes this module's moves
    hair, top, _ = dye_kino.coverage(g)
    head = dye_kino.pieces(hair > 0.5)[0]
    return (np.mean([x for _, x in head]) + np.nonzero(top > 0.5)[1].mean()) / 2 + 0.5


def runs(out):
    """The running cells: one scale a view, the lowest foot of the view on the ground, the others as far over it as drawn."""
    for v, name in enumerate(VIEWS):
        figs = figures(f"kino-run-{name}.png", 4, 2)
        spans = [extent(g) for g in figs]
        k = RUN_TALL[v] / max(foot - top for top, foot in spans)
        low = max(foot for _, foot in spans)
        for step in range(RUN_STEPS):
            n, g = v * RUN_STEPS + step, figs[RUN[v][(step + RUN_FROM[v]) % RUN_STEPS] - 1]
            cell_of(out, RUN_ROW + n // COLS, n % COLS)[:] = draw(g, k, trunk_x(g), low - TALL / k)


def guide():
    """The sheet, in the marker colours (float RGBA, ROWS x COLS cells)."""
    art, walks = figures("kino-guide.png", 8, 10), {r: figures(f"kino-guide-{d}.png", 4, 2) for r, d in ((1, "se"), (2, "e"), (3, "ne"))}
    out = np.zeros((ROWS * CELL, COLS * CELL, 4))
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
    runs(out)
    return out


def build():
    import dye_kino  # which takes this module's moves
    base, _ = dye_kino.sheets()
    Image.fromarray(base, "RGBA").save(OUT, optimize=True)
    print(f"wrote {OUT}")


def check():
    a = np.asarray(Image.open(OUT).convert("RGBA"))[:, :, 3]
    assert a.shape == (ROWS * CELL, COLS * CELL), a.shape
    lows = {}
    for r, c, view in drawn():
        solid = cell_of(a, r, c) >= 128
        assert solid.any(), f"empty cell r{r} c{c}"
        bottom = np.where(solid.any(axis=1))[0][-1] + 1
        if r < RUN_ROW:
            assert abs(bottom - FEET) <= 4, f"r{r} c{c} bottom {bottom}"
        else:  # running he leaves the ground, a little
            assert FEET - 8 <= bottom <= FEET + 1, f"r{r} c{c} bottom {bottom}"
            lows[view] = max(lows.get(view, 0), bottom)
            assert not solid[:2].any() and not solid[-2:].any(), f"r{r} c{c} touches the row above or below"
        assert not solid[:, :2].any() and not solid[:, -2:].any(), f"r{r} c{c} touches its neighbour"
    assert all(abs(v - FEET) <= 1 for v in lows.values()), f"a run off the ground: {lows}"
    for n in range(RUN_CELLS, (ROWS - RUN_ROW) * COLS):
        assert not cell_of(a, RUN_ROW + n // COLS, n % COLS).any(), f"cell {n} of the run is to be empty"
    print("check ok")


if __name__ == "__main__":
    if "--check" not in sys.argv:
        build()
    else:
        before = OUT.read_bytes()
        build()
        assert before == OUT.read_bytes(), "kino.png was stale"
        check()
