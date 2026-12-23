"""The dogs and cats of people.png: cut from tools/props/alto, recoloured by coat and shrunk. make_citizens.py packs them.

{dog,cat}-walk.png: 8 steps x 5 views (s, se, e, ne, n: facing the camera, towards it and right, right, away and right,
away). {dog,cat}-poses.png: standing, sitting, lying with the head up, and barking (dog) or frightened (cat) x the same five
views. The west is not drawn: the game mirrors the east. A golden dog with a red collar and an orange tabby with whitish
paws; where a tail or a paw goes over the line between two cells the figure is taken whole (cut_kino.whole_figure).
The two sheets of an animal are not at one scale: POSE_SCALE brings the poses to the walking drawings.
The walking frames of a view are laid on one another by their upper body and shrunk on one canvas, so that the body stays
still as the legs move; the marks of a coat are laid on that canvas too, one place on the body for all of them.
"""
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image

from cut_kino import whole_figure

ART = Path(__file__).resolve().parent / "props" / "alto"
KINDS = ("dog", "cat")
VIEWS = ("s", "se", "e", "ne", "n")
# The steps of each view as columns (from 1) of the walking sheet. Several of the eight are near twins: six read better, the
# paws by turns and nothing jumping. From the front and the back: one paw far, near, passing, the other far, near, passing.
CYCLES = {
    "dog": ((1, 2, 4, 5, 7, 4), (1, 2, 3, 4, 6, 8), (1, 2, 3, 5, 6, 7), (1, 2, 3, 5, 6, 7), (1, 2, 5, 3, 7, 4)),
    "cat": ((1, 3, 4, 5, 7, 4), (1, 2, 3, 4, 5, 6), (1, 2, 3, 5, 6, 7), (1, 3, 4, 5, 7, 8), (1, 2, 3, 5, 8, 7)),
}
POSES = ("stand", "sit", "lie", "bark")  # the columns of the poses sheet; a cat's "bark" is it frightened
# px of people.png a px of the walking drawings: the side view of the dog about 84 px long, the cat's 80.
WALK_SCALE = {"dog": 0.48, "cat": 0.44}
POSE_SCALE = {"dog": 0.65, "cat": 0.665}  # px of the walking drawings a px of the poses
CELL, FEET = 112, 105  # the square an animal is drawn in, and the line of its paws (make_citizens.py)
BORDER = 2  # clear px round a piece

# coat key (identity-data.mjs) -> None (as drawn) or (fur, marks), each a (dark, light) pair the fur's lightness runs along
COATS = {
    "dog": {"brown": (((46, 24, 12), (168, 108, 62)), None), "black": (((12, 11, 15), (100, 94, 100)), None),
            "spotted": (((158, 150, 138), (250, 246, 236)), ((42, 24, 14), (140, 84, 44))), "golden": None,
            "grey": (((52, 55, 66), (184, 186, 192)), None)},
    "cat": {"grey": (((50, 54, 68), (172, 176, 190)), None), "orange": None,
            "black": (((10, 9, 14), (94, 90, 102)), None),
            "spotted": (((168, 160, 150), (250, 246, 236)), ((44, 30, 22), (164, 104, 56))),
            "siamese": (((150, 124, 98), (242, 230, 206)), ((28, 18, 14), (112, 80, 62)))},
}
WHITE_STAYS = ("grey", "spotted")  # coats on which the cat's white chest and paws stay white
# Spots of the spotted coats: (u, w, ru, rw) in the box of the figure (of the first step walking). One ear, the saddle, the
# rump; "up" is walking, standing and barking.
UP_SPOTS = (((.22, .66, .24, .09), (.62, .28, .34, .12), (.34, .06, .28, .07)),
            ((.82, .56, .14, .11), (.4, .36, .2, .13), (.12, .14, .17, .09)),
            ((.82, .2, .08, .2), (.46, .3, .14, .22), (.14, .44, .09, .2)),
            ((.8, .1, .12, .1), (.52, .42, .2, .13), (.27, .66, .14, .1)),
            ((.78, .08, .26, .07), (.36, .36, .32, .11), (.66, .66, .28, .09)))
SIT_SPOTS = (((.2, .5, .2, .11), (.62, .18, .3, .12), (.82, .8, .2, .1)),
             ((.8, .44, .14, .12), (.5, .2, .24, .13), (.18, .74, .2, .12)),
             ((.8, .14, .12, .11), (.46, .46, .18, .18), (.24, .76, .17, .13)),
             ((.8, .12, .13, .1), (.54, .44, .22, .16), (.3, .78, .2, .11)),
             ((.74, .1, .2, .08), (.38, .4, .3, .14), (.66, .72, .26, .1)))
LIE_SPOTS = (((.24, .62, .2, .12), (.56, .22, .3, .14), (.84, .2, .18, .1)),
             ((.78, .5, .12, .12), (.34, .3, .2, .17), (.1, .28, .14, .14)),
             ((.82, .2, .09, .17), (.42, .4, .15, .24), (.14, .66, .11, .2)),
             ((.8, .12, .12, .12), (.5, .46, .2, .18), (.22, .74, .17, .16)),
             ((.74, .12, .2, .1), (.38, .4, .3, .16), (.64, .72, .26, .13)))
SPOTS = {"stand": UP_SPOTS, "walk": UP_SPOTS, "bark": UP_SPOTS, "sit": SIT_SPOTS, "lie": LIE_SPOTS}
# The siamese's face with its ears, and its tail: (x, y, rx, ry) in px of the sheet, read off the figure of the view (of the
# first step walking). Its paws are where the drawing's are whitish.
POINTS = {
    "walk": (((105, 180, 29, 25), (117, 32, 21, 28)), ((130, 372, 28, 25), (76, 262, 24, 24)),
             ((175, 492, 21, 21), (33, 480, 27, 19)), ((155, 606, 19, 23), (45, 679, 28, 16)),
             ((108, 790, 25, 17), (99, 925, 19, 44))),
    "stand": (((152, 240, 42, 38), (156, 45, 22, 34)), ((208, 505, 42, 38), (100, 346, 36, 25)),
              ((250, 703, 33, 30), (52, 682, 36, 22)), ((232, 874, 28, 34), (72, 1010, 30, 42)),
              ((152, 1102, 34, 25), (148, 1320, 27, 54))),
    "sit": (((433, 216, 44, 38), (365, 228, 34, 32), (433, 100, 21, 20)), ((468, 455, 44, 38), (388, 522, 46, 26)),
            ((496, 686, 33, 32), (398, 780, 50, 19)), ((492, 880, 30, 36), (402, 1030, 54, 21)),
            ((431, 1122, 36, 26), (398, 1312, 58, 30))),
    "lie": (((695, 236, 44, 38), (628, 212, 19, 26)), ((736, 496, 42, 38), (640, 506, 40, 22)),
            ((775, 702, 33, 31), (630, 766, 50, 17)), ((761, 890, 30, 34), (660, 1034, 50, 22)),
            ((684, 1136, 36, 26), (722, 1300, 48, 30))),
    "bark": (((970, 240, 42, 38), (945, 55, 42, 47)), ((1022, 500, 44, 38), (914, 348, 30, 42)),
             ((1068, 710, 36, 28), (886, 646, 30, 42)), ((1042, 884, 30, 30), (900, 930, 30, 66)),
             ((972, 1108, 36, 25), (988, 1232, 37, 62))),
}


def ramp(x, lo, hi):
    return np.clip((x - lo) / (hi - lo), 0, 1)


def luma(a):
    return a[..., :3] @ np.array([0.299, 0.587, 0.114])


def furred(kind, a):
    """How much of each pixel is fur (0..1): not the eyes, nose, mouth, tongue or the dog's red collar."""
    r, g, b = (a[..., i].astype(float) for i in range(3))
    dark = ramp(luma(a), 30, 55)
    if kind == "dog":  # the collar and the tongue: far redder than the gold
        return dark * (1 - ramp((r - g) / np.maximum(r, 1), 0.44, 0.54))
    eye = (g > r * 0.86) & (g - b > 45)
    return np.where(eye, 0, dark)


def whitish(a):
    r = a[..., :3].astype(float)
    saturation = np.ptp(r, axis=-1) / np.maximum(r.max(-1), 1)
    return np.clip((0.34 - saturation) / 0.12, 0, 1) * ramp(luma(a), 130, 160)


def ellipses(x, y, list_):
    """0..1 inside any of the (x, y, rx, ry), with a soft edge."""
    out = np.zeros(x.shape)
    for cx, cy, rx, ry in list_:
        out = np.maximum(out, np.clip((1.15 - np.hypot((x - cx) / rx, (y - cy) / ry)) / 0.3, 0, 1))
    return out


@lru_cache(None)
def figures(kind, sheet):
    """Every figure of a sheet, row by row: (RGBA, straight, cut to its box; x and y of that in the sheet)."""
    im = Image.open(ART / f"{kind}-{sheet}.png")
    assert im.mode == "RGBA", (kind, sheet, im.mode)
    cols = 8 if sheet == "walk" else len(POSES)
    a = np.asarray(im).astype(np.float32)
    a = np.dstack([a[..., :3] * (a[..., 3:] / 255), a[..., 3]])
    w, h = im.width / cols, im.height / len(VIEWS)
    out = []
    for r in range(len(VIEWS)):
        for c in range(cols):
            y0, y1, x0, x1 = (round(q) for q in (r * h, (r + 1) * h, c * w, (c + 1) * w))
            g = whole_figure(a, y0, y1, x0, x1)
            at = (x0, y0) if g.shape[:2] == (y1 - y0, x1 - x0) else (max(0, x0 - 30), max(0, y0 - 30))
            g = np.where(g[..., 3:] >= 8, g, 0)
            ys, xs = np.nonzero(g[..., 3])
            g = g[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            straight = np.dstack([np.clip(g[..., :3] * 255 / np.maximum(g[..., 3:], 1), 0, 255), g[..., 3]])
            out.append((np.round(straight).astype(np.uint8), (at[0] + int(xs.min()), at[1] + int(ys.min()))))
    return out


def shift_of(ref, g):
    """Where g goes on ref's canvas (dx, dy) for their upper halves to lie on one another."""
    pad = 40
    h, w = max(ref.shape[0], g.shape[0]) + 2 * pad, max(ref.shape[1], g.shape[1]) + 2 * pad
    half = pad + ref.shape[0] * 3 // 5

    def laid(a, x, y):
        out = np.zeros((h, w), bool)
        out[y:y + a.shape[0], x:x + a.shape[1]] = a[..., 3] >= 128
        return out[:half]

    want = laid(ref, pad, pad)
    # from their middles, then px by px
    mid = lambda a: np.array([np.nonzero(a[:a.shape[0] * 3 // 5, :, 3] >= 128)[i].mean() for i in (1, 0)])
    x0, y0 = np.round(mid(ref) - mid(g)).astype(int)
    moves = ((x0 + dx, y0 + dy) for dy in range(-7, 8) for dx in range(-7, 8))
    return min(moves, key=lambda m: int((want ^ laid(g, pad + m[0], pad + m[1])).sum()))


@lru_cache(None)
def canvases(kind):
    """The drawings of a coat in PET_POSES' order: the walking steps of the five views, then standing, sitting, lying and
    barking. Each (RGBA canvas at the sheet's scale; the box its marks are laid in; dx, dy from the sheet's px to the
    canvas's; px of people.png a canvas px; x in the canvas at the middle of the square; y at the line of the paws; what; view)."""
    walk, poses = figures(kind, "walk"), figures(kind, "poses")
    out = []
    for v in range(len(VIEWS)):
        row = [walk[v * 8 + c - 1] for c in CYCLES[kind][v]]
        ref, origin = row[0]
        moves = [(0, 0)] + [shift_of(ref, g) for g, _ in row[1:]]
        left, top = min(x for x, _ in moves), min(y for _, y in moves)
        w = max(x + g.shape[1] for (x, _), (g, _) in zip(moves, row)) - left
        h = max(y + g.shape[0] for (_, y), (g, _) in zip(moves, row)) - top
        box = -left, -top, ref.shape[1], ref.shape[0]
        for (x, y), (g, _) in zip(moves, row):
            canvas = np.zeros((h, w, 4), np.uint8)
            canvas[y - top:y - top + g.shape[0], x - left:x - left + g.shape[1]] = g
            out.append((canvas, box, (-left - origin[0], -top - origin[1]), WALK_SCALE[kind],
                        box[0] + box[2] / 2, h, "walk", v))
    for n, what in enumerate(POSES):
        for v in range(len(VIEWS)):
            g, origin = poses[v * len(POSES) + n]
            h, w = g.shape[:2]
            out.append((g, (0, 0, w, h), (-origin[0], -origin[1]), WALK_SCALE[kind] * POSE_SCALE[kind], w / 2, h, what, v))
    return out


@lru_cache(None)
def tones(kind):
    """(the fur's darkest and lightest, what brings the poses to the walking drawings' colour)."""
    def fur(sheet):
        return np.concatenate([g[..., :3][(g[..., 3] > 200) & (furred(kind, g) > 0.99)] for g, _ in figures(kind, sheet)])

    walk, poses = fur("walk").astype(float), fur("poses").astype(float)
    gain = walk.mean(axis=0) / poses.mean(axis=0)
    both = np.concatenate([walk, poses * gain]) @ np.array([0.299, 0.587, 0.114])
    return tuple(np.percentile(both, (3, 97))), gain


def coat(kind, name, drawing):
    """A drawing of canvases() in one coat, the shading kept: the fur's lightness along the coat's ramp, along the marks'
    ramp where it has marks."""
    a, (bx, by, bw, bh), (ox, oy), _, _, _, what, v = drawing
    span, gain = tones(kind)
    if what != "walk":
        a = a.copy()
        a[..., :3] = np.round(np.clip(a[..., :3] * (1 + furred(kind, a)[..., None] * (gain - 1)), 0, 255))
    ramps = COATS[kind][name]
    if ramps is None:
        return a
    fur, mark = ramps
    y, x = np.mgrid[:a.shape[0], :a.shape[1]].astype(float)
    u, w = (x - bx) / bw, (y - by) / bh
    marks = None
    if name == "spotted":  # ragged, not dots
        marks = ellipses(u + 0.025 * np.sin(17 * w + 5 * u), w + 0.018 * np.sin(13 * u + 2), SPOTS[what][v])
    elif name == "siamese":
        points = [(cx + ox, cy + oy, rx, ry) for cx, cy, rx, ry in POINTS[what][v]]
        marks = np.maximum(ellipses(x, y, points), whitish(a) * ramp(w, 0.6, 0.7))  # the paws: whitish and low
    t = np.clip((luma(a) - span[0]) / (span[1] - span[0]), 0, 1)[..., None]
    colour = np.array(fur[0]) + t * np.subtract(fur[1], fur[0])
    if mark:
        colour += marks[..., None] * (np.array(mark[0]) + t * np.subtract(mark[1], mark[0]) - colour)
    weight = furred(kind, a)
    if kind == "cat" and name in WHITE_STAYS:
        weight = weight * (1 - whitish(a) * (1 if marks is None else 1 - marks))
    out = a.copy()
    out[..., :3] = np.round(a[..., :3] + weight[..., None] * (colour - a[..., :3])).astype(np.uint8)
    return out


def shrunk(a, k):
    """a, straight RGBA, k times as large, its colours weighed by alpha."""
    size = round(a.shape[1] * k), round(a.shape[0] * k)
    g = np.asarray(Image.fromarray(a, "RGBA").resize(size, Image.LANCZOS))
    return np.where(g[..., 3:] >= 8, g, 0).astype(np.uint8)


@lru_cache(None)
def pieces(kind):
    """([(w, h, dx, dy) of each drawing: its size and where its top left is in the CELL square], {coat: [RGBA of each]})."""
    boxes, out = [], {name: [] for name in COATS[kind]}
    for drawing in canvases(kind):
        k, middle, foot = drawing[3], drawing[4], drawing[5]
        cut = None
        for name in COATS[kind]:
            g = np.pad(shrunk(coat(kind, name, drawing), k), ((BORDER, BORDER), (BORDER, BORDER), (0, 0)))
            if cut is None:  # the same of every coat
                ys, xs = np.nonzero(g[..., 3])
                cut = xs.min() - BORDER, ys.min() - BORDER, xs.max() + BORDER + 1, ys.max() + BORDER + 1
                w, h = int(cut[2] - cut[0]), int(cut[3] - cut[1])
                dx = round(CELL / 2 - middle * k) + int(cut[0]) - BORDER
                dy = FEET - round(foot * k) + int(cut[1]) - BORDER
                boxes.append((w, h, dx, dy))
            out[name].append(g[cut[1]:cut[3], cut[0]:cut[2]])
    return boxes, out


def poses(kind):
    """PET_POSES[kind] (looks.mjs): the first and count of each view's walk, the drawing of each view in each pose."""
    walk, n = [], 0
    for cycle in CYCLES[kind]:
        walk.append([n, len(cycle)])
        n += len(cycle)
    out = {"walk": walk}
    for what in POSES:
        out[what] = list(range(n, n + len(VIEWS)))
        n += len(VIEWS)
    return {**out, "frames": n}
