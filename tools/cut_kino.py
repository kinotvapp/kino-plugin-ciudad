"""Kino's sheet, tools/sheets/kino.png, and the dye of his hair, shirt and trousers, tools/sheets/kino-dye.png (dye_kino.py), from
the owner's drawings of him seen from a high camera, as the city is, in marker colours: red hair, a green shirt, blue jeans.
128 px cells, 16 x 8 in a 2048x1024 picture (power of two, for mipmaps). Rows 0-4, a view each (s, se, e, ne, n), columns
standing, steps 1-8, guard, punch, kick, hurt, down, the fist drawn back and the fist half way. Rows 5-7, the running cells:
n = view * 8 + step (0-7) at row 5 + n // 16, column n % 16; after them, n = 40 + view, the knee up of the kick; the last 3 cells
are empty. The west is not on the sheet: the game
draws the east mirrored (walker.mjs kinoCell). The edges stay soft. In kino.png he wears what he begins with.

tools/kino/alto/kino-walk.png and kino-run.png: 8 steps x 5 views. kino-fight-<view>.png, 4 x 2: guard, fist drawn back, half
way, punch, coming back (not used: half way serves), knee up, kick, hurt. kino-poses.png: standing, guard, punch, kick, hurt, down
x 5 views; only down is used. Their clear pixels hide nothing of account. The sheets are not drawn at one size, nor his body at one height in
them: each row of each is scaled so that his head is as large as walking, and what is under his head is then drawn out or in so
that he is STAND tall; standing, if his head is still larger, smaller yet. His head keeps its place: its top in one row, and aside of it what his trunk is in that view, so that it
neither jumps nor shakes as he goes from one drawing to another. WALK and RUN are the animations: step 1 is the right foot
forward and step 5 the left, walking and running (walker.mjs keeps the number when he changes from one to the other).
tools/kino/poses-art.png has Kino on the motorbike (cut_cars.py).

Usage: python tools/cut_kino.py [--check | --shifts]
"""
import sys
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "tools" / "kino" / "alto"
OUT = ROOT / "tools" / "sheets" / "kino.png"
CELL, COLS, ROWS = 128, 16, 8
FINE = 4  # the cells are drawn so much finer, then shrunk
MARGIN = 2  # px of a cell that stay empty on every side
FEET = 113  # the row under his soles as he stands; main.js HERO_FEET
UNIT = 198.4  # px a cell of the walking drawings is taken to be high, whatever it is
STAND = 166  # his height, in those px
ZOOM = 0.6  # px of a cell a px of the walking drawings is: as large as the highest and the widest pose allow
NECK = 42  # px of the walking drawings under the top of his head that are never drawn out or in
VIEWS = ("s", "se", "e", "ne", "n")
RUN_ROW, RUN_STEPS = 5, 8
RUN_CELLS = len(VIEWS) * RUN_STEPS
KNEE = RUN_CELLS  # of the run rows, the first cell after the run: the knee up, a view each
# The columns of the fight's drawings (kino-fight-<view>.png, from 0) and the cell of its view's row; the knee is at KNEE.
GUARD, COCKED, HALF, PUNCH, KNEE_UP, KICK, HURT = 0, 1, 2, 3, 5, 6, 7
FIGHT = {GUARD: 9, PUNCH: 10, KICK: 11, HURT: 12, COCKED: 14, HALF: 15}
BLOWS = ((COCKED, HALF, PUNCH), (KNEE_UP, KICK))  # the moments of each, moved as one if they do not fit
# How far right of the middle of a cell the fist and the foot may get, px: 0.28 units each, so 14 and 14.2 units; with the throw
# of fight.mjs (jab, 2) they meet the chest of whoever stands GAP away and do not go through it. A blow that reaches farther is
# drawn that much farther back, all its moments alike.
REACH = {PUNCH: 50, KICK: 50.7}
# Where his feet are in each view's fight drawings, in px of the drawing's cell. In guard, fist drawn back, half way, punch and
# hurt, half way between his two shoes; knee up and kick, the shoe he stands on.
GROUND = [  # s, se, e, ne, n
    {0: (200, 368), 1: (201, 366), 2: (201, 366), 3: (200, 362), 5: (221, 371), 6: (221, 354), 7: (200, 350)},
    {0: (192, 349), 1: (190, 346), 2: (188, 346), 3: (185, 343), 5: (203, 348), 6: (185, 336), 7: (184, 335)},
    {0: (191, 364), 1: (186, 364), 2: (186, 363), 3: (182, 362), 5: (186, 356), 6: (158, 356), 7: (179, 352)},
    {0: (194, 366), 1: (191, 368), 2: (190, 368), 3: (187, 369), 5: (179, 361), 6: (160, 374), 7: (186, 356)},
    {0: (201, 380), 1: (200, 382), 2: (200, 381), 3: (198, 381), 5: (175, 392), 6: (175, 411), 7: (200, 379)}]
SHEETS = {"walk": 8, "run": 8, "poses": 6}  # drawings in a row
# The drawings of each view's row, from 1, in the order of the steps; -n: drawing n mirrored, which gives the other leg.
WALK = [(1, 2, 3, 4, 5, 6, 7, 8)] * 5
RUN = [(1, 2, 3, 8, 5, 6, -3, 4), (1, 2, 3, 3, 6, 7, 8, 4), (1, 2, 3, 4, 5, 6, 7, 8), (8, 8, 1, 2, 3, 4, 5, 6), (1, 2, 3, 4, 5, 6, 7, 8)]  # the near arm swings back, through and forward, and back again


def drawn():
    """(row, column, view) of every cell that holds a figure."""
    for r in range(len(VIEWS)):
        for c in range(COLS):
            yield r, c, r
    for n in range(RUN_CELLS):
        yield RUN_ROW + n // COLS, n % COLS, n // RUN_STEPS
    for v in range(len(VIEWS)):
        yield RUN_ROW + (KNEE + v) // COLS, (KNEE + v) % COLS, v


def cell_of(a, r, c):
    return a[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL]


def figures(name, cols, rows):
    """The cells of a drawing, their colours weighed by alpha."""
    im = Image.open(ART / name)
    assert im.mode == "RGBA", (name, im.mode)
    a = np.asarray(im).astype(np.float32)
    a = np.dstack([a[..., :3] * (a[..., 3:] / 255), a[..., 3]])
    w, h = im.width / cols, im.height / rows
    return [whole_figure(a, *(round(q) for q in (r * h, (r + 1) * h, c * w, (c + 1) * w))) for r in range(rows) for c in range(cols)]


def whole_figure(a, y0, y1, x0, x1, more=30):
    """The figure of a cell of the drawing a: where it, or its neighbour, goes over the line between them, all of it and nothing
    of the other."""
    g = a[y0:y1, x0:x1]
    solid = g[..., 3] >= 8
    if not (solid[0].any() or solid[-1].any() or solid[:, 0].any() or solid[:, -1].any()):
        return g
    import dye_kino  # which takes this module's moves
    top, left = max(0, y0 - more), max(0, x0 - more)
    wide = a[top:y1 + more, left:x1 + more].copy()
    inside = lambda piece: sum(y0 - top <= y < y1 - top and x0 - left <= x < x1 - left for y, x in piece)
    own = dye_kino.filled(wide[..., 3] >= 8, max(dye_kino.pieces(wide[..., 3] >= 8), key=inside))
    wide[~own] = 0
    return wide


@lru_cache(maxsize=None)
def sheet(name):
    """Each row of the drawings name: its figures."""
    figs = figures(f"kino-{name}.png", SHEETS[name], len(VIEWS))
    rows = [figs[v * SHEETS[name]:(v + 1) * SHEETS[name]] for v in range(len(VIEWS))]
    for v, view in enumerate(VIEWS):  # a view drawn again on its own, 4 x 2, already in the order of the steps
        if (ART / f"kino-{name}-{view}.png").exists():
            rows[v] = figures(f"kino-{name}-{view}.png", 4, 2)
    return rows


def extent(g):
    ys = np.nonzero((g[..., 3] >= 128).any(1))[0]
    return ys[0], ys[-1] + 1


def parts(g):
    """Of a drawing: the pixels of his head (its hair), and x of the middle of his shirt."""
    import dye_kino  # which takes this module's moves
    hair, top, _ = dye_kino.coverage(np.dstack([g[..., :3] * 255 / np.maximum(g[..., 3:], 1e-6), g[..., 3]]))
    found = dye_kino.pieces(hair > 0.5)
    head = min((p for p in found if len(p) >= 0.6 * len(found[0])), key=lambda p: np.mean([y for y, _ in p]))
    return head, np.nonzero(top > 0.5)[1].mean() + 0.5


def measure(g):
    """(how wide his head is, the top of it, x of its middle, x of the middle of his trunk). Its width: how much of his hair shows
    depends on how high the camera was."""
    head, shirt = parts(g)
    xs = [x for _, x in head]
    x = np.mean(xs) + 0.5
    return np.subtract(*np.percentile(xs, (98, 2))), min(y for y, _ in head), x, (x + shirt) / 2


# The usual light of his shirt, his jeans and his hair, and the usual colour of his skin, in all the drawings: they came lighter and
# darker, and he changed as he stopped.
LIGHT, SKIN = (88.0, 32.0, 62.0), (156.0, 108.0, 80.0)


def evened(figs):
    """A row of drawings in the usual light: each part of him times one number."""
    import dye_kino  # which takes this module's moves
    seen = []
    for g in figs:
        c = np.dstack([g[..., :3] * 255 / np.maximum(g[..., 3:], 1e-6), g[..., 3]])
        hair, top, legs = dye_kino.coverage(c)
        r, gr, b = c[..., 0], c[..., 1], c[..., 2]
        skin = ramp(r / np.maximum(gr, 1), 1.12, 1.22) * ramp(gr / np.maximum(b, 1), 1.0, 1.08) * ramp(r, 60, 90) * (1 - hair) * (1 - top) * (1 - legs)
        seen.append((c, (top, legs, hair, skin)))
    solid = lambda c, m: c[(m > 0.95) & (c[..., 3] >= 250)][:, :3]
    all_of = lambda i: np.concatenate([solid(c, m[i]) for c, m in seen])
    gains = [np.full(3, LIGHT[i] / np.median(all_of(i) @ (0.299, 0.587, 0.114))) for i in range(3)] + [np.array(SKIN) / np.median(all_of(3), 0)]
    out = []
    for g, (_, masks) in zip(figs, seen):
        gain = 1 + sum(m[..., None] * (np.clip(q, 0.5, 2) - 1) for m, q in zip(masks, gains))
        out.append(np.dstack([np.minimum(g[..., :3] * gain, g[..., 3:]), g[..., 3]]))
    return out


def ramp(x, lo, hi):
    return np.clip((x - lo) / (hi - lo), 0, 1)


def girth(g):
    """How wide his shirt is, half way down it."""
    import dye_kino
    shirt = dye_kino.coverage(np.dstack([g[..., :3] * 255 / np.maximum(g[..., 3:], 1e-6), g[..., 3]]))[1] > 0.5
    ys = np.nonzero(shirt.sum(1) > 3)[0]
    a, b = ys[0], ys[-1]
    return np.median(shirt[round(a + (b - a) * 0.45):round(a + (b - a) * 0.9)].sum(1))


def draw(g, k, x0, y0, out_of=1.0, slim=1.0):
    """g on a cell, k walking px a px of it: x0 in the middle of the cell, y0 (the top of his head) where it is standing; under
    NECK drawn out_of times as long, and slim times as wide."""
    n = CELL * FINE
    top = FEET - STAND * ZOOM
    y = (np.arange(n) + 0.5) / FINE - top
    y = y / ZOOM
    y = np.where(y <= NECK, y, NECK + (y - NECK) / out_of)
    broad = 1 + (slim - 1) * ramp(y, NECK * 0.7, NECK * 1.2)  # not his head
    ys, xs = y0 + y / k - 0.5, x0 + ((np.arange(n) + 0.5) / FINE - CELL / 2)[None] / (ZOOM * k * broad[:, None]) - 0.5
    i, j = np.clip(np.floor(ys).astype(int), 0, g.shape[0] - 2)[:, None], np.clip(np.floor(xs).astype(int), 0, g.shape[1] - 2)
    fy, fx = np.clip(ys[:, None] - i, 0, 1)[..., None], np.clip(xs - j, 0, 1)[..., None]
    a, b, c, d = g[i, j], g[i, j + 1], g[i + 1, j], g[i + 1, j + 1]
    out = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
    out[(ys < -0.5) | (ys > g.shape[0] - 0.5)] = 0
    out[(xs < -0.5) | (xs > g.shape[1] - 0.5)] = 0
    out = out.reshape(CELL, FINE, CELL, FINE, 4).mean((1, 3))
    alpha = out[..., 3:]
    out = np.dstack([out[..., :3] * 255 / np.maximum(alpha, 1e-6), alpha])
    out[alpha[..., 0] < 8] = 0
    return np.clip(out, 0, 255)


def span(g, axis):
    """The first and last but one px of g that show at all, down (0) or across (1)."""
    at = np.nonzero((g[..., 3] >= 8).any(1 - axis))[0]
    return at[0], at[-1] + 1


def whole(g, k, x):
    """x, moved as little as it takes for all of g's width to be on the cell."""
    left, right = span(g, 1)
    room = (CELL / 2 - MARGIN - 0.5) / (ZOOM * k)
    return min(max(x, right - room), left + room)


def shoes_row(cell):
    """The row half way between the two shoes of a figure on a cell."""
    import dye_kino
    rgb = cell[..., :3]
    white = (cell[..., 3] >= 128) & (rgb.min(2) > 125) & (rgb.max(2) - rgb.min(2) < 50)
    two = dye_kino.pieces(white)[:2]
    return np.mean([np.mean([y for y, _ in p]) + 0.5 for p in two])


def blows(figs, k, out_of, trunk, stands_y, view):
    """Guard, the moments of punch and kick, and hurt, on cells: by drawing. Guard has its middle over where he stands and its
    shoes where they are standing; every other keeps his feet (GROUND) on the ground where guard has them. The knee up keeps his
    trunk where guard has it, and the kick the foot he stands on where the knee up has it."""
    at, zk = GROUND[view], ZOOM * k
    top_row = FEET - STAND * ZOOM
    fx, fy = at[GUARD]
    y_guard = fy - (NECK + ((stands_y - top_row) / ZOOM - NECK) / out_of) / k  # the source line that falls on the top of a head
    place = {d: (trunk[GUARD] + at[d][0] - fx, y_guard + at[d][1] - fy) for d in (GUARD, COCKED, HALF, PUNCH, HURT)}
    knee_x, knee_y = at[KNEE_UP]
    place[KNEE_UP] = (trunk[KNEE_UP], y_guard + knee_y - fy)
    place[KICK] = (trunk[KNEE_UP] + at[KICK][0] - knee_x, y_guard + at[KICK][1] - fy)

    def rows(y, y0):  # the row of the cell a line of the drawing falls on
        u = (y - y0) * k
        return top_row + ZOOM * np.where(u <= NECK, u, NECK + (u - NECK) * out_of)

    def room(d):  # how far it can be moved: (least, most) across, and down, in px of the cell
        g, (x0, y0) = figs[d], place[d]
        (left, right), (high, low) = span(g, 1), span(g, 0)
        edge = MARGIN + 0.25
        return (edge - (CELL / 2 + (left - x0) * zk), CELL - edge - (CELL / 2 + (right - x0) * zk),
                edge - rows(high, y0), CELL - edge - rows(low, y0))

    moved = {}
    for group in ((GUARD,),) + BLOWS + ((HURT,),):
        x_lo, x_hi, y_lo, y_hi = (f(r[i] for r in map(room, group)) for i, f in enumerate((max, min, max, min)))
        for d in set(group) & set(REACH):
            x_hi = min(x_hi, REACH[d] - (span(figs[d], 1)[1] - place[d][0]) * zk)
        assert x_lo <= x_hi and y_lo <= y_hi, (view, group, x_lo, x_hi, y_lo, y_hi)
        dx, dy = float(min(max(0, x_lo), x_hi)), float(min(max(0, y_lo), y_hi))
        for d in group:
            moved[d] = dx, dy
    if "--shifts" in sys.argv:
        print(VIEWS[view], {d: (round(a, 1), round(b, 1)) for d, (a, b) in moved.items()})
    return {d: draw(figs[d], k, x0 - moved[d][0] / zk, y0 - moved[d][1] / zk, out_of) for d, (x0, y0) in place.items()}


def guide():
    """The sheet, in the marker colours (float RGBA, ROWS x COLS cells)."""
    out = np.zeros((ROWS * CELL, COLS * CELL, 4))
    walk, run, poses = sheet("walk"), sheet("run"), sheet("poses")
    high = Image.open(ART / "kino-walk.png").height / len(VIEWS)
    figs = figures("kino-walk.png", 8, len(VIEWS))
    first = [walk[v] if not (ART / f"kino-walk-{view}.png").exists() else figs[v * 8:v * 8 + 8] for v, view in enumerate(VIEWS)]
    walk, run, poses = ([evened(row) for row in rows] for rows in (walk, run, poses))
    stands = [evened([g])[0] for g in figures("kino-stand.png", len(VIEWS), 2)[:len(VIEWS)]]
    for v in range(len(VIEWS)):
        seen = {name: [measure(g) for g in rows[v]] for name, rows in (("walk", walk), ("run", run), ("poses", poses))}
        drawn_first = seen["walk"] if not (ART / f"kino-walk-{VIEWS[v]}.png").exists() else [measure(g) for g in first[v]]
        head = np.median([m[0] for m in drawn_first]) * UNIT / high  # of the sheet with all the views: one size of head for them all

        def fit(name, figs, count):
            """Of a row of drawings: its scale, how much its bodies are drawn out, and how far its heads are from its trunks."""
            k = head / np.median([m[0] for m in seen[name]])
            tall = np.median([(extent(g)[1] - m[1]) * k for g, m in zip(figs[:count], seen[name])])
            aside = np.median([m[2] - m[3] for m in seen[name][:count]])
            return k, (STAND - NECK) / (tall - NECK), aside

        def stepping(name, figs, n):
            k, out_of, aside = fit(name, figs, len(figs))
            g, (_, top, x, _) = figs[abs(n) - 1], seen[name][abs(n) - 1]
            cell = draw(g, k, whole(g, k, x - aside), top, out_of)
            return cell[:, ::-1] if n < 0 else cell

        across = lambda figs, k: np.median([girth(g) * k for g in figs])
        broad = across(walk[v], head / np.median([m[0] for m in seen["walk"]]))
        stand = stands[v]
        wide, top, x, trunk = measure(stand)
        own = head / wide
        longer = (STAND - NECK) / ((extent(stand)[1] - top) * own - NECK)
        cell_of(out, v, 0)[:] = draw(stand, own, whole(stand, own, trunk), top, longer, min(1.0, broad / across([stand], own)))
        k, _, _ = fit("poses", poses[v], 1)  # he is drawn there broader than he walks: as in the first of them, standing
        top = seen["poses"][0][1]
        slim = min(1.0, broad / across(poses[v][:1], k))
        g = poses[v][5]  # down: the middle of him where he stood, what is lowest of him on the line of his soles
        (left, right), low = span(g, 1), extent(g)[1]
        flat = min(k, (CELL - 2 * MARGIN - 1) / ZOOM / (right - left))  # his legs stretched out have to fit
        cell_of(out, v, 13)[:] = draw(g, flat, (left + right) / 2, low - STAND / flat, 1, slim)
        for i in range(RUN_STEPS):
            q = v * RUN_STEPS + i
            cell_of(out, v, 1 + i)[:] = stepping("walk", walk[v], WALK[v][i])
            cell_of(out, RUN_ROW + q // COLS, q % COLS)[:] = stepping("run", run[v], RUN[v][i])
        figs = evened(figures(f"kino-fight-{VIEWS[v]}.png", 4, 2))
        marks = [measure(g) for g in figs]
        _, out_of, _ = fit("walk", walk[v], 8)  # the same man: his body as much drawn out as walking
        cells = blows(figs, head / np.median([m[0] for m in marks]), out_of, [m[3] for m in marks], shoes_row(cell_of(out, v, 0)), v)
        for d, c in FIGHT.items():
            cell_of(out, v, c)[:] = cells[d]
        cell_of(out, RUN_ROW + (KNEE + v) // COLS, (KNEE + v) % COLS)[:] = cells[KNEE_UP]
    return out


def build():
    import dye_kino  # which takes this module's moves
    base, _ = dye_kino.sheets()
    Image.fromarray(base, "RGBA").save(OUT, optimize=True)
    print(f"wrote {OUT}")


def check():
    a = np.asarray(Image.open(OUT).convert("RGBA"))[:, :, 3]
    assert a.shape == (ROWS * CELL, COLS * CELL), a.shape
    for r, c, _ in drawn():
        cell = cell_of(a, r, c)
        assert (cell >= 128).any(), f"empty cell r{r} c{c}"
        rim = cell.copy()
        rim[MARGIN:-MARGIN, MARGIN:-MARGIN] = 0
        assert not (rim >= 128).any(), f"r{r} c{c} touches its border"
    for v in range(len(VIEWS)):
        # Seen from above his feet are not on one line (a step towards the camera is lower): what is steady is his head.
        going = [cell_of(a, v, c) for c in (0, 1, 2, 3, 4, 5, 6, 7, 8)]
        going += [cell_of(a, RUN_ROW + q // COLS, q % COLS) for q in range(v * RUN_STEPS, (v + 1) * RUN_STEPS)]
        tops = [extent(np.dstack([cell] * 4))[0] for cell in going]
        assert max(tops) - min(tops) <= 2, f"view {v}: his head goes up and down, {tops}"
        low = extent(np.dstack([going[0]] * 4))[1]
        assert abs(low - FEET) <= 3, f"view {v}: standing, his soles are at {low}"
    for n in range(RUN_CELLS + len(VIEWS), (ROWS - RUN_ROW) * COLS):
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
