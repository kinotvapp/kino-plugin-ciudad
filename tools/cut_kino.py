"""Cut Kino from the owner's drawings into tools/kino/kino-sheet.png (9 cols x 8 rows of 64x64: standing, then steps 1-8)
and the fight poses into tools/kino/kino-fight-sheet.png: cell i = dir * 5 + k at column i % 11, row i // 11;
k = guard, punch, kick, hurt, down.

tools/kino/walk-art.png: rows s, e, ne, n, se of 8 figures. poses-art.png: rows s, se, e, ne, n of 15 (1 standing, 10 guard,
11 punch, 12 kick, 13 other kick, 14 hurt, 15 down) and, below, Kino on the motorbike (cut_cars.py). extra-art.png: punch s,
guard ne, punch ne, punch n; below, figure 2 is a step for e. West is east mirrored.

Usage: python tools/cut_kino.py [--check]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, PngImagePlugin

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "tools" / "kino"
DIRS = ["s", "se", "e", "ne", "n", "no", "o", "so"]  # row order = direction index
MIRRORED = {"no": "ne", "o": "e", "so": "se"}
OUT = ART / "kino-sheet.png"
CELL, COLS, FEET = 64, 9, 60
FIGHT_OUT = ART / "kino-fight-sheet.png"
FIGHT_COLS, FIGHT_ROWS = 11, 4
WALK_ROW = {"s": 0, "e": 1, "ne": 2, "n": 3, "se": 4}
POSE_ROW = {"s": 0, "se": 1, "e": 2, "ne": 3, "n": 4}
# The figures of walk-art are not drawn in walking order: this order is the animation. "X": the step in extra-art.
STEPS = {"s": (4, 1, 3, 8, 6, 5, 7, 2), "se": (2, 8, 3, 7, 5, 6, 1, 3), "e": (8, 4, 3, 7, "X", 2, 6, 3),
         "ne": (8, 3, 6, 5, 1, 7, 2, 4), "n": (6, 4, 3, 7, 8, 1, 5, 2)}
# guard, punch, kick, hurt, down: B = a figure of its row of poses-art, X = one of extra-art's first row
FIGHT = {"s": ("B10", "X1", "B13", "B14", "B15"), "se": ("B10", "B11", "B12", "B14", "B15"),
         "e": ("B10", "B11", "B12", "B14", "B15"), "ne": ("X2", "X3", "B12", "B14", "B15"), "n": ("B10", "X4", "B12", "B14", "B15")}
# Source px -> cell px, one for each drawing sheet (they are drawn at different sizes).
WALK_K = 112 / 285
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
    """g at k, with hard alpha (the renderer cuts at 0.5: a pale fringe shows as a halo), cropped; and what the crop took on the left."""
    a = np.array(g.resize((round(g.width * k), round(g.height * k)), Image.LANCZOS))
    a[:, :, 3] = np.where(a[:, :, 3] >= 128, 255, 0)
    a[a[:, :, 3] == 0] = 0
    g = Image.fromarray(a)
    box = g.getbbox()
    return g.crop(box), box[0]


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


def walk_cells(walk, poses, extra):
    """{direction: standing and the 8 steps}, head and torso still from step to step."""
    cells = {}
    for d, order in STEPS.items():
        steps = [(extra[1][1], EXTRA_K) if n == "X" else (walk[WALK_ROW[d]][n - 1], WALK_K) for n in order]
        top = round(FEET - np.mean([shrink(g, k)[0].height for g, k in steps]))  # feet on FEET on average
        standing = poses[POSE_ROW[d]][0]
        if d == "se":  # drawn looking the other way
            standing = standing.transpose(Image.FLIP_LEFT_RIGHT)
        standing = big_head(standing)
        cells[d] = []
        # standing: its head on the steps' line and its shoes on the ground, so that stopping does not make him jump
        for g, k in [(standing, (FEET - top) / standing.height), *steps]:
            r, left = shrink(g, k)
            x = round(CELL / 2 - (head_x(g) + torso_x(g)) / 2 * k + left)
            assert 0 < x and x + r.width < CELL and top + r.height < CELL, f"kino {d} does not fit: {r.size} at {x}, {top}"
            cell = blank()
            cell.alpha_composite(r, (x, top))
            cells[d].append(cell)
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
    """The 5 cells of a direction, each with how many px right of where it is drawn it belongs (dx)."""
    out = []
    for pose, source in enumerate(FIGHT[d]):
        art, scale = (poses[POSE_ROW[d]], POSE_K) if source[0] == "B" else (extra[0], EXTRA_K)
        f = art[int(source[1:]) - 1]
        k = min(scale, (FEET - 1) / f.height, (CELL - 2) / f.width)  # must fit inside the cell
        if k < scale:
            print(f"kino {d}: a figure shrunk to {k / scale:.3f} to fit")
        g, _ = shrink(f, k)
        middle = body_middle if pose == 4 else feet_middle
        wanted = round(middle(idle) - middle(g))
        x = min(max(wanted, 1), CELL - 1 - g.width)  # a wide blow does not fit where it belongs: dx says by how much
        cell = blank()
        cell.alpha_composite(g, (x, FEET - g.height))
        out.append((cell, wanted - x))
    return out


def build():
    walk = figures("walk-art.png", [8] * 5)
    poses = figures("poses-art.png", [15] * 5 + [1])
    extra = figures("extra-art.png", [4, 4])
    cells = walk_cells(walk, poses, extra)
    fights = {d: fight_cells(d, cells[d][0], poses, extra) for d in STEPS}
    for d, other in MIRRORED.items():
        cells[d] = [c.transpose(Image.FLIP_LEFT_RIGHT) for c in cells[other]]
        fights[d] = [(c.transpose(Image.FLIP_LEFT_RIGHT), -dx) for c, dx in fights[other]]
    sheet = Image.new("RGBA", (COLS * CELL, len(DIRS) * CELL), (0, 0, 0, 0))
    for r, d in enumerate(DIRS):
        for c, cell in enumerate(cells[d]):
            sheet.alpha_composite(cell, (c * CELL, r * CELL))
    sheet.save(OUT)
    print(f"wrote {OUT}")
    fight = Image.new("RGBA", (FIGHT_COLS * CELL, FIGHT_ROWS * CELL), (0, 0, 0, 0))
    flat = [c for d in DIRS for c in fights[d]]
    for i, (cell, _) in enumerate(flat):
        fight.alpha_composite(cell, (i % FIGHT_COLS * CELL, i // FIGHT_COLS * CELL))
    info = PngImagePlugin.PngInfo()
    info.add_text("dx", ",".join(str(dx) for _, dx in flat))  # read by cut_cars.py
    fight.save(FIGHT_OUT, pnginfo=info)
    print(f"wrote {FIGHT_OUT}")


def check():
    a = np.asarray(Image.open(OUT).convert("RGBA"))[:, :, 3]
    assert a.shape == (len(DIRS) * CELL, COLS * CELL), a.shape
    for r in range(len(DIRS)):
        for c in range(COLS):
            cell = a[r * CELL:(r + 1) * CELL, c * CELL:(c + 1) * CELL] > 0
            assert cell.any(), f"empty cell r{r} c{c}"
            bottom = np.where(cell.any(axis=1))[0][-1] + 1
            assert abs(bottom - FEET) <= 2, f"r{r} c{c} bottom {bottom}"
            assert not (cell[0].any() or cell[-1].any() or cell[:, 0].any() or cell[:, -1].any()), f"r{r} c{c} touches a border"
    fight = np.asarray(Image.open(FIGHT_OUT).convert("RGBA"))
    assert fight.shape == (FIGHT_ROWS * CELL, FIGHT_COLS * CELL, 4), fight.shape
    for i in range(FIGHT_COLS * FIGHT_ROWS):
        x, y = i % FIGHT_COLS * CELL, i // FIGHT_COLS * CELL
        solid = fight[y:y + CELL, x:x + CELL, 3] >= 128
        if i >= len(DIRS) * 5:
            assert not solid.any(), f"fight cell {i} should be empty"
            continue
        assert solid.any(), f"empty fight cell {i}"
        bottom = np.where(solid.any(axis=1))[0][-1] + 1
        assert bottom == FEET, f"fight cell {i} bottom {bottom}"
        assert not (solid[0].any() or solid[-1].any() or solid[:, 0].any() or solid[:, -1].any()), f"fight cell {i} touches a border"
    print("check ok")


if __name__ == "__main__":
    if "--check" not in sys.argv:
        build()
    else:
        before = (OUT.read_bytes(), FIGHT_OUT.read_bytes())
        build()
        assert before == (OUT.read_bytes(), FIGHT_OUT.read_bytes()), "outputs were stale"
        check()
