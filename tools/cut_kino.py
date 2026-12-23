"""Cut Kino from the owner's drawings into game/sprites/kino.png: 128 px cells, a row a direction, columns standing, steps
1-8, guard, punch, kick, hurt, down, in a 2048x1024 picture (power of two, for mipmaps). The edges stay soft.

tools/kino/walk-art.png: rows s, e, ne, n, se of 8 figures. poses-art.png: rows s, se, e, ne, n of 15 (1 standing, 10 guard,
11 punch, 12 kick, 13 other kick, 14 hurt, 15 down) and, below, Kino on the motorbike (cut_cars.py). extra-art.png: punch s,
guard ne, punch ne, punch n; below, figure 2 is a step for e. West is east mirrored.

Usage: python tools/cut_kino.py [--check]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "tools" / "kino"
DIRS = ["s", "se", "e", "ne", "n", "no", "o", "so"]  # row order = direction index
MIRRORED = {"no": "ne", "o": "e", "so": "se"}
OUT = ROOT / "game" / "sprites" / "kino.png"
CELL, COLS, FEET = 128, 14, 120
SIZE = (2048, 1024)
WALK_ROW = {"s": 0, "e": 1, "ne": 2, "n": 3, "se": 4}
POSE_ROW = {"s": 0, "se": 1, "e": 2, "ne": 3, "n": 4}
# The figures of walk-art are not drawn in walking order: this order is the animation. "X": the step in extra-art.
STEPS = {"s": (4, 1, 3, 8, 6, 5, 7, 2), "se": (2, 8, 3, 7, 5, 6, 1, 3), "e": (8, 4, 3, 7, "X", 2, 6, 3),
         "ne": (8, 3, 6, 5, 1, 7, 2, 4), "n": (6, 4, 3, 7, 8, 1, 5, 2)}
# guard, punch, kick, hurt, down: B = a figure of its row of poses-art, X = one of extra-art's first row
FIGHT = {"s": ("B10", "X1", "B13", "B14", "B15"), "se": ("B10", "B11", "B12", "B14", "B15"),
         "e": ("B10", "B11", "B12", "B14", "B15"), "ne": ("X2", "X3", "B12", "B14", "B15"), "n": ("B10", "X4", "B12", "B14", "B15")}
# Source px -> cell px, one for each drawing sheet (they are drawn at different sizes).
WALK_K = 224 / 285
POSE_K = WALK_K * 278 / 228 * 1.04
EXTRA_K = WALK_K * 285 / 670
BIG_HEAD = 1.22  # the standing figures of poses-art have smaller heads than the walking ones


def bbox(g):
    return g.getchannel("A").point(lambda v: 255 if v >= 128 else 0).getbbox()


def runs(filled, least):
    out, start = [], None
    for i, f in enumerate(list(filled) + [False]):
        if f and start is None:
            start = i
        elif not f and start is not None:
            if i - start >= least:
                out.append((start, i))
            start = None
    return out


def figures(name, counts):
    """The figures of a drawing sheet, row by row and left to right, cropped."""
    im = Image.open(ART / name).convert("RGBA")
    mask = np.asarray(im)[:, :, 3] >= 128
    rows = []
    for y0, y1 in runs(mask.any(axis=1), 30):
        row = [im.crop((x0, y0, x1, y1)) for x0, x1 in runs(mask[y0:y1].any(axis=0), 10)]
        rows.append([g.crop(bbox(g)) for g in row])
    if [len(r) for r in rows] != counts:
        sys.exit(f"{name}: found rows of {[len(r) for r in rows]} figures, expected {counts}")
    return rows


def shrink(g, k):
    """g at k, its edges soft (PIL resizes RGBA premultiplied: no pale fringe), and the box of what is solid in it."""
    a = np.array(g.resize((round(g.width * k), round(g.height * k)), Image.LANCZOS))
    a[a[:, :, 3] < 8] = 0  # the ringing of the filter
    g = Image.fromarray(a)
    return g, bbox(g)


def head_x(g):
    return np.where(np.asarray(g)[:int(g.height * 0.13), :, 3] >= 128)[1].mean()


def torso_x(g):
    """The middle of the shirt: it stays when arms and legs swing."""
    a = np.asarray(g).astype(int)[int(g.height * 0.3):int(g.height * 0.5)]
    return np.median(np.where((a[:, :, 3] >= 128) & (abs(a[:, :, 0] - a[:, :, 2]) < 22))[1])


def big_head(g):
    """The head BIG_HEAD times larger, about the neck."""
    neck = int(g.height * 0.19)
    x = head_x(g)
    big = g.crop((0, 0, g.width, neck)).resize((round(g.width * BIG_HEAD), round(neck * BIG_HEAD)), Image.LANCZOS)
    up = big.height - neck
    out = Image.new("RGBA", (g.width + 40, g.height + up), (0, 0, 0, 0))
    out.alpha_composite(g.crop((0, neck, g.width, g.height)), (20, neck + up))
    out.alpha_composite(big, (round(20 + x - x * BIG_HEAD), 0))
    return out.crop(bbox(out))


def blank():
    return Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))


def put(g, box, x, y, what):
    """g on a cell of its own, at (x, y); box: what is solid in it, which must stay off the borders."""
    assert x + box[0] >= 2 and x + box[2] <= CELL - 2 and y + box[1] >= 2 and y + box[3] <= CELL - 2, f"{what} does not fit: {box} at {x}, {y}"
    cell = blank()
    cell.paste(g, (x, y))
    return cell


def walk_cells(walk, poses, extra):
    """{direction: standing and the 8 steps}, head and torso still from step to step."""
    cells = {}
    for d, order in STEPS.items():
        steps = [(extra[1][1], EXTRA_K) if n == "X" else (walk[WALK_ROW[d]][n - 1], WALK_K) for n in order]
        top = round(FEET - np.mean([b[3] - b[1] for b in (shrink(g, k)[1] for g, k in steps)]))  # feet on FEET on average
        standing = poses[POSE_ROW[d]][0]
        if d == "se":  # drawn looking the other way
            standing = standing.transpose(Image.FLIP_LEFT_RIGHT)
        standing = big_head(standing)
        cells[d] = []
        # standing: its head on the steps' line and its shoes on the ground, so that stopping does not make him jump
        for g, k in [(standing, (FEET - top) / standing.height), *steps]:
            r, box = shrink(g, k)
            cells[d].append(put(r, box, round(CELL / 2 - (head_x(g) + torso_x(g)) / 2 * k), top - box[1], f"kino {d}"))
    return cells


def feet_middle(g):
    """x of the middle of what stands on the ground: the opaque span of the figure's bottom tenth. That is both feet in a
    two-footed pose, and only the standing foot in the kick and the hurt."""
    a = np.asarray(g)[:, :, 3] >= 128
    ys = np.where(a.any(axis=1))[0]
    xs = np.where(a[ys[-1] + 1 - max(2, (ys[-1] + 1 - ys[0]) // 10):].any(axis=0))[0]
    return (xs[0] + xs[-1] + 1) / 2


def body_middle(g):
    """x of the middle of the whole figure: what a fallen one is aligned by."""
    box = bbox(g)
    return (box[0] + box[2]) / 2


def fight_cells(d, idle, poses, extra):
    """The 5 fight cells of a direction, his feet where standing has them."""
    out = []
    for pose, source in enumerate(FIGHT[d]):
        art, scale = (poses[POSE_ROW[d]], POSE_K) if source[0] == "B" else (extra[0], EXTRA_K)
        f = art[int(source[1:]) - 1]
        k = min(scale, (FEET - 1) / f.height, (CELL - 2) / f.width)  # must fit inside the cell
        if k < scale:
            print(f"kino {d}: a figure shrunk to {k / scale:.3f} to fit")
        g, box = shrink(f, k)
        middle = body_middle if pose == 4 else feet_middle
        wanted = round(middle(idle) - middle(g))
        x = min(max(wanted, 2 - box[0]), CELL - 2 - box[2])  # the widest blow is a hair short of room
        assert abs(wanted - x) <= 2, f"kino {d} pose {pose}: his feet would move {wanted - x} px"
        out.append(put(g, box, x, FEET - box[3], f"kino {d} pose {pose}"))
    return out


def build():
    walk = figures("walk-art.png", [8] * 5)
    poses = figures("poses-art.png", [15] * 5 + [1])
    extra = figures("extra-art.png", [4, 4])
    cells = walk_cells(walk, poses, extra)
    fights = {d: fight_cells(d, cells[d][0], poses, extra) for d in STEPS}
    for d, other in MIRRORED.items():
        cells[d] = [c.transpose(Image.FLIP_LEFT_RIGHT) for c in cells[other]]
        fights[d] = [c.transpose(Image.FLIP_LEFT_RIGHT) for c in fights[other]]
    sheet = Image.new("RGBA", SIZE, (0, 0, 0, 0))
    for r, d in enumerate(DIRS):
        for c, cell in enumerate(cells[d] + fights[d]):
            sheet.alpha_composite(cell, (c * CELL, r * CELL))
    sheet.save(OUT, optimize=True)
    print(f"wrote {OUT}")


def check():
    a = np.asarray(Image.open(OUT).convert("RGBA"))[:, :, 3]
    assert a.shape == (SIZE[1], SIZE[0]), a.shape
    assert not a[:, COLS * CELL:].any(), "drawn past the last pose"
    for r in range(len(DIRS)):
        for c in range(COLS):
            solid = a[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] >= 128
            assert solid.any(), f"empty cell r{r} c{c}"
            bottom = np.where(solid.any(axis=1))[0][-1] + 1
            assert abs(bottom - FEET) <= (4 if 0 < c < 9 else 1), f"r{r} c{c} bottom {bottom}"
    print("check ok")


if __name__ == "__main__":
    if "--check" not in sys.argv:
        build()
    else:
        before = OUT.read_bytes()
        build()
        assert before == OUT.read_bytes(), "kino.png was stale"
        check()
