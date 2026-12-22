"""Cut the 8 Kino source sheets into tools/kino/kino-sheet.png (5 cols x 8 rows of 64x64),
and the fight poses into tools/kino/kino-fight-sheet.png: cell i = dir * 5 + k at column i % 11, row i // 11;
k = guard, punch, kick, hurt, down. Each kino-fight-<dir>.png is a row of those 5 figures; a missing one falls back.

Usage: python tools/cut_kino.py [--check]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, PngImagePlugin

ROOT = Path(__file__).resolve().parent.parent
DIRS = ["s", "se", "e", "ne", "n", "no", "o", "so"]  # row order = direction index
OUT = ROOT / "tools" / "kino" / "kino-sheet.png"
CELL, COLS, FEET = 64, 5, 60
FIGHT_OUT = ROOT / "tools" / "kino" / "kino-fight-sheet.png"
FIGHT_COLS, FIGHT_ROWS = 11, 4
# direction -> (file direction, mirrored) to try when it has no kino-fight file of its own
BORROW = {"se": ("e", False), "ne": ("e", False), "o": ("e", True), "so": ("e", True), "no": ("ne", True)}
WALK_FRAMES = (0, 1, 3, 0, 0)  # s and n without art: walking frames for guard, punch, kick, hurt, down
EMPTY, MIN_AREA = 16, 200  # alpha <= EMPTY is empty; smaller specks are not figures
# The sheets are drawn at different scales (west 20 % larger than north-west), so each one gets its own.
BODY = 31.0  # the television's size in a cell (square root of its area): what the east sheet had
BODY_R = 45  # source px: thinner than twice this is not the television
NUDGE = {"o": 0.99, "s": 1.03}  # by eye: west keeps 1 px from east in height; the front view looked small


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


def body_area(g):
    """Pixels of the television alone: an opening takes the antennas, legs, shoes and hands off the figure."""
    r = BODY_R
    n = 2 * r + 1
    def box(a):  # how many set pixels in the n x n square around each
        p = np.pad(a.astype(np.int32), ((r + 1, r), (r + 1, r))).cumsum(0).cumsum(1)
        return p[n:, n:] - p[:-n, n:] - p[n:, :-n] + p[:-n, :-n]
    solid = np.pad(np.asarray(g)[:, :, 3] >= 128, r + 1)
    return int((box(box(solid) == n * n) > 0).sum())


def scale_for(figs, d):
    """Source px -> cell px for one sheet: its typical television comes out BODY px a side."""
    return BODY * NUDGE.get(d, 1) / np.sqrt(np.median([body_area(f) for f in figs]))


def feet_middle(g):
    """x of the middle of what stands on the ground: the opaque span of the figure's bottom tenth. That is both feet in a
    two-footed pose, and only the standing foot in the kick and the hurt."""
    a = np.asarray(g)[:, :, 3] >= 128
    ys = np.where(a.any(axis=1))[0]
    xs = np.where(a[ys[-1] + 1 - max(2, (ys[-1] + 1 - ys[0]) // 10):].any(axis=0))[0]
    return (xs[0] + xs[-1] + 1) / 2


def fight_source(d):
    """(file, mirrored) a direction is drawn from, or None for the walking cells."""
    path = ROOT / "tools" / "kino" / f"kino-fight-{d}.png"
    if path.exists():
        return path, False
    if d not in BORROW:
        return None
    other, flip = BORROW[d]
    found = fight_source(other)
    return found and (found[0], found[1] != flip)


def body_middle(g):
    """x of the middle of the whole figure: what a fallen one is aligned by."""
    box = g.getchannel("A").point(lambda v: 255 if v >= 128 else 0).getbbox()
    return (box[0] + box[2]) / 2


def fight_cells(walk):
    """The 40 fight cells in order, and for each how many px right of where it is drawn it belongs (dx)."""
    cells, dx, cut = [], [], {}
    for r, d in enumerate(DIRS):
        idle = walk.crop((0, r * CELL, CELL, (r + 1) * CELL))
        box = idle.getchannel("A").point(lambda v: 255 if v >= 128 else 0).getbbox()
        source = fight_source(d)
        own = ROOT / "tools" / "kino" / f"kino-fight-{d}.png"
        if source is None or source[0] != own:
            used = "walking cells" if source is None else source[0].name + (" mirrored" if source[1] else "")
            print(f"fallback: kino {d} uses {used}")
        if source is None:
            for pose, frame in enumerate(WALK_FRAMES):
                cell = walk.crop((frame * CELL, r * CELL, (frame + 1) * CELL, (r + 1) * CELL))
                if pose == 4:  # flat on the ground
                    f = cell.crop(cell.getbbox()).transpose(Image.ROTATE_90)
                    cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
                    cell.alpha_composite(f, ((CELL - f.width) // 2, FEET - f.height))
                # A walking frame already stands where walking draws it. Its lifted foot must not move him, so no dx.
                dx.append(round(body_middle(idle) - body_middle(cell)) if pose == 4 else 0)
                cells.append(cell)
            continue
        path, flip = source
        row = cut[path] = cut.get(path) or figures(path)
        if flip:
            row = [f.transpose(Image.FLIP_LEFT_RIGHT) for f in row]
        k = scale_for(row[:4], d)  # not the last: somebody sitting has his shoes in front of the television
        for pose, f in enumerate(row):
            kf = min(k, FEET / f.height, (CELL - 2) / f.width)  # must fit inside the cell
            if kf < k:
                print(f"kino {d}: a figure shrunk to {kf / k:.3f} to fit")
            g = f.resize((max(1, round(f.width * kf)), max(1, round(f.height * kf))), Image.LANCZOS)
            middle = body_middle if pose == 4 else feet_middle
            wanted = round(middle(idle) - middle(g))
            x = min(max(wanted, 1), CELL - 1 - g.width)  # a wide blow does not fit where it belongs: dx says by how much
            dx.append(wanted - x)
            cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            cell.alpha_composite(g, (x, max(FEET, g.height + 1) - g.height))  # a 60 px one stays off the top border
            cells.append(cell)
    return cells, dx


def build():
    rows = [figures(ROOT / "tools" / "kino" / f"kino-{d}.png") for d in DIRS]
    sheet = Image.new("RGBA", (COLS * CELL, len(DIRS) * CELL), (0, 0, 0, 0))
    for r, row in enumerate(rows):
        k = scale_for(row, DIRS[r])
        print(f"kino {DIRS[r]} scale={k:.4f}")
        for c, f in enumerate(row):
            assert max(f.height * k, f.width * k) <= CELL - 5, f"{DIRS[r]} frame {c} does not fit its cell"
            w, h = max(1, round(f.width * k)), max(1, round(f.height * k))
            g = f.resize((w, h), Image.LANCZOS)
            sheet.alpha_composite(g, (c * CELL + 32 - w // 2, r * CELL + FEET - h))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT)
    print(f"wrote {OUT}")
    fight = Image.new("RGBA", (FIGHT_COLS * CELL, FIGHT_ROWS * CELL), (0, 0, 0, 0))
    cells, dx = fight_cells(sheet)
    for i, cell in enumerate(cells):
        fight.alpha_composite(cell, (i % FIGHT_COLS * CELL, i // FIGHT_COLS * CELL))
    info = PngImagePlugin.PngInfo()
    info.add_text("dx", ",".join(map(str, dx)))  # read by cut_cars.py
    fight.save(FIGHT_OUT, pnginfo=info)
    print(f"wrote {FIGHT_OUT}")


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
    fight = np.asarray(Image.open(FIGHT_OUT).convert("RGBA"))
    assert fight.shape == (FIGHT_ROWS * CELL, FIGHT_COLS * CELL, 4), fight.shape
    for i in range(FIGHT_COLS * FIGHT_ROWS):
        x, y = i % FIGHT_COLS * CELL, i // FIGHT_COLS * CELL
        cell = fight[y:y + CELL, x:x + CELL]
        a = cell[:, :, 3]
        if i >= len(DIRS) * COLS:
            assert not a.any(), f"fight cell {i} should be empty"
            continue
        assert (a >= 128).any(), f"empty fight cell {i}"
        bottom = np.where((a >= 128).any(axis=1))[0][-1] + 1
        assert abs(bottom - FEET) <= 1, f"fight cell {i} bottom {bottom}"
        solid = a >= 128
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
