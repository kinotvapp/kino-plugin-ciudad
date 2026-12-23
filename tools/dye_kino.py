"""The dye of Kino's hair, shirt and trousers: what game/outfit.mjs repaints him with.

tools/kino/kino-dye.png is the owner's sheet again with red hair, a green shirt and blue trousers. It goes through the moves of
cut_kino.py with kino-sheet.png, so tools/sheets/kino-dye.png is pixel on pixel with kino.png. Opaque: R how much of the pixel
is that part (0-255), G the light of the cloth there (128: the part's usual), B the part (0 none, 85 hair, 170 shirt, 255
trousers). tools/sheets/kino-moto-dye.png is the same for him on the motorbike (vehicle.kino of sheet.png, where no dyed
drawing exists: the parts are told apart by place and colour).

Usage: python tools/dye_kino.py [--check]
"""
import re
import sys
from pathlib import Path
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cut_kino as kino  # noqa: E402
from cut_kino import BEHIND, CELL, COLS, ROWS, cell_of  # noqa: E402

ROOT = kino.ROOT
DYED = ROOT / "tools" / "kino" / "kino-dye.png"
OUT = ROOT / "tools" / "sheets" / "kino-dye.png"
MOTO_OUT = ROOT / "tools" / "sheets" / "kino-moto-dye.png"
SHEET = ROOT / "tools" / "sheets" / "sheet.png"
HAIR, TOP, LEGS = 85, 170, 255
PARTS = (HAIR, TOP, LEGS)
CLOTH = {HAIR: (33, 26, 23), TOP: (55, 57, 65), LEGS: (24, 29, 44)}  # the parts' usual colours as drawn; outfit.mjs has the same
STEP = 2  # of the light: finer is only noise, and a heavier file
NEAR = ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1))


def luma(rgb):
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


def ramp(x, lo, hi):
    return np.clip((x - lo) / (hi - lo), 0, 1)


def grow(mask, n=1):
    for _ in range(n):
        out = mask.copy()
        for dy, dx in NEAR:
            out |= np.roll(mask, (dy, dx), (0, 1))
        mask = out
    return mask


def pieces(mask):
    """The connected pieces of mask, the largest first."""
    left, out = set(zip(*np.nonzero(mask))), []
    while left:
        stack, piece = [left.pop()], []
        while stack:
            y, x = stack.pop()
            piece.append((y, x))
            for dy, dx in NEAR:
                q = (y + dy, x + dx)
                if q in left:
                    left.remove(q)
                    stack.append(q)
        out.append(piece)
    return sorted(out, key=lambda p: (-len(p), min(p)))


def filled(mask, piece):
    out = np.zeros_like(mask)
    for y, x in piece:
        out[y, x] = True
    return out


def coverage(dyed):
    """How much of each pixel is hair, shirt, trousers, told by the hue the dyed drawing has there."""
    r, g, b = (dyed[..., i] for i in range(3))
    seen = dyed[..., 3] >= 8
    hair = ramp((r - np.maximum(g, b)) / np.maximum(r, 45), 0.38, 0.7) * seen
    top = ramp((g - np.maximum(r, b)) / np.maximum(g, 45), 0.06, 0.5) * seen
    legs = ramp((b - np.maximum(r, g)) / np.maximum(b, 40), 0.14, 0.55) * seen
    return hair, top, legs


def head_only(hair, cloth, base, row, col):
    """Red hands are no hair: only the piece that is his head, and what touches it. And the hair the dye missed."""
    found = pieces(hair > 0.5)
    assert found, f"no hair r{row} c{col}"
    # the head is the largest piece; in a few cells a red fist is as large, and the head is then the higher
    head = min((p for p in found if len(p) >= 0.6 * len(found[0])), key=lambda p: np.mean([y for y, _ in p]))
    near = grow(filled(hair > 0, head), 3)
    for p in found:
        if p is not head and len(p) >= 4 and any(near[q] for q in p):
            near |= grow(filled(hair > 0, p), 2)
    hair = hair * near
    if row > 0:  # the nape, and seen from the side the hair behind the ear: there is no face there to mistake for it
        rgb = base[..., :3]
        ys, xs = [y for y, _ in head], [x for _, x in head]
        low = min(ys) + (max(ys) - min(ys)) * 1.45
        dark = (base[..., 3] >= 128) & (luma(rgb) < 75) & (rgb[..., 0] - rgb[..., 2] < 38) & (cloth < 0.3)
        dark[int(low) + 1:] = False
        if row < 3:  # se and e: he faces right
            dark[:, int(np.mean(xs)):] = False
        mine = hair > 0.5
        for _ in range(3):
            mine = mine | (grow(mine) & dark)
        hair = np.maximum(hair, mine & dark)
    return hair


def closed(base, covers):
    """The dye says nothing in the darkest folds, where it has no hue: a dark pixel hemmed in by cloth is that cloth."""
    covers = [c.copy() for c in covers]
    dark = (base[..., 3] >= 128) & (luma(base[..., :3]) < 50)
    for _ in range(3):
        bare = dark & (np.max(covers, axis=0) < 0.5)
        counts = np.stack([sum(np.roll(c >= 0.5, d, (0, 1)).astype(int) for d in NEAR) for c in covers])
        fill = bare & (counts.sum(axis=0) >= 5)
        which = counts.argmax(axis=0)
        for i, c in enumerate(covers):
            c[fill & (which == i)] = 1
    return covers


def paint(base, covers):
    """R, G, B of a cell's dye: covers, in the order of PARTS; where two meet the larger takes the pixel."""
    stack = np.stack(covers)
    which = stack.argmax(axis=0)
    amount = stack.max(axis=0) * (base[..., 3] > 0)
    amount[amount < 0.06] = 0
    out = np.zeros(base.shape[:2] + (3,), np.uint8)
    y = luma(base[..., :3])
    for i, part in enumerate(PARTS):
        mine = (which == i) & (amount > 0)
        if not mine.any():
            continue
        # The light of the cloth: of a pixel that is only partly cloth, that of the surer cloth beside it (else its own colour,
        # which is half skin or half grey, would pass for light or shade of the cloth).
        w = np.where(mine, amount, 0) ** 4
        sum_y, sum_w = y * w, w.copy()
        for dy, dx in NEAR:
            sum_y += 0.5 * np.roll(y * w, (dy, dx), (0, 1))
            sum_w += 0.5 * np.roll(w, (dy, dx), (0, 1))
        near = sum_y / np.maximum(sum_w, 1e-9)
        light = np.where((amount < 0.9) & (sum_w > 1e-9), near, y)
        light = light / luma(np.array(CLOTH[part], float)) * 128
        out[..., 1][mine] = np.clip(np.round(light[mine] / STEP) * STEP, 0, 255)
        out[..., 2][mine] = part
    out[..., 0] = np.round(amount * 255)
    return out


def dye_sheet():
    base, dyed = kino.arrange(kino.fit(kino.ART), kino.fit(DYED))
    out = np.zeros((ROWS * CELL, COLS * CELL, 3), np.uint8)
    for r in range(ROWS):
        for c in range(COLS):
            if r >= 5:  # west is east mirrored, as in the drawing
                cell_of(out, r, c)[:] = cell_of(out, {7: 1, 6: 2, 5: 3}[r], c)[:, ::-1]
                continue
            b, d = cell_of(base, r, c), cell_of(dyed, r, c)
            hair, top, legs = coverage(d)
            hair = head_only(hair, np.maximum(top, legs), b, r, c)
            cell_of(out, r, c)[:] = paint(b, closed(b, [hair, top * (1 - (hair > 0.5)), legs]))
    return out


def moto_cell():
    """vehicle.kino in sheet.png."""
    text = (ROOT / "game" / "vehicles.mjs").read_text(encoding="utf-8")
    u0, v0, u1, v1 = map(float, re.search(r"kino: \{ u0: ([\d.]+), v0: ([\d.]+), u1: ([\d.]+), v1: ([\d.]+)", text).groups())
    sheet = Image.open(SHEET).convert("RGBA")
    return np.asarray(sheet.crop((round(u0 * sheet.width), round(v0 * sheet.height), round(u1 * sheet.width), round(v1 * sheet.height)))).astype(float)


def moto_dye():
    a = moto_cell()
    h, w = a.shape[:2]
    assert (w, h) == (43, 112), (w, h)  # the places below are of this drawing
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    yy, xx = np.mgrid[0:h, 0:w] + 0.5
    solid = a[..., 3] >= 128

    def inside(points):
        hit = np.zeros((h, w), bool)
        for (x0, y0), (x1, y1) in zip(points, points[1:] + points[:1]):
            cross = (y0 > yy) != (y1 > yy)
            hit ^= cross & (xx < (x1 - x0) * (yy - y0) / (y1 - y0 + 1e-9) + x0)
        return hit

    red = (r - np.maximum(g, b)) / np.maximum(r, 45)
    hair = (((xx - 21.5) / 6.2) ** 2 + ((yy - 41) / 7.4) ** 2 <= 1) & solid & (red < 0.45) & (luma(a) < 80)
    shirt_at = inside([(16, 46), (27, 46), (33, 45), (39, 49), (37, 54), (33, 56), (32, 66), (31, 75), (22, 76), (13, 75), (11, 66), (10, 56), (5, 54), (4, 49), (10, 45)])
    skin = (r - b > 28) & (r > 70)
    shirt = shirt_at & solid & ~hair & ~skin & (red < 0.3) & (np.abs(r - b) < 30)
    legs_at = inside([(3, 54), (13, 55), (13, 75), (3, 75)]) | inside([(30, 55), (40, 54), (40, 75), (30, 75)])
    legs = legs_at & solid & ~shirt & (b - r > 7) & (luma(a) < 90)
    soft = lambda m: m.astype(float)
    return paint(a, [soft(hair), soft(shirt), soft(legs)])


def save(rgb, path):
    """Opaque: a canvas then gives back its numbers untouched."""
    Image.fromarray(np.dstack([rgb, np.full(rgb.shape[:2], 255, np.uint8)]), "RGBA").save(path, optimize=True)


def build():
    save(dye_sheet(), OUT)
    save(moto_dye(), MOTO_OUT)
    print(f"wrote {OUT} and {MOTO_OUT}")


def check():
    base = np.asarray(Image.open(kino.OUT).convert("RGBA")).astype(int)
    dye = np.asarray(Image.open(OUT).convert("RGBA")).astype(int)
    assert dye.shape == base.shape and (dye[..., 3] == 255).all(), dye.shape
    for r in range(ROWS):
        for c in range(COLS):
            b, d = cell_of(base, r, c), cell_of(dye, r, c)
            for part in PARTS:
                mine = (d[..., 2] == part) & (d[..., 0] >= 128)
                assert mine.sum() >= 20, f"r{r} c{c}: no part {part}"
    assert not dye[..., 0][base[..., 3] == 0].any(), "dye off the figure"
    print("check ok")


if __name__ == "__main__":
    if "--check" not in sys.argv:
        build()
    else:
        before = OUT.read_bytes(), MOTO_OUT.read_bytes()
        build()
        assert before == (OUT.read_bytes(), MOTO_OUT.read_bytes()), "the dye was stale"
        check()
