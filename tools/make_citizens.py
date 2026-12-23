"""Build game/sprites/people.png: 60 citizens, each one of the photographed persons in their own colours, and their dogs and
cats; and game/looks.mjs: what each one wears and where the pets are.

Sheet: 4096 px wide, 51 cols x (as many rows as the police need) of 80x80 cells, cell i = row * 51 + col; cells 600-607 and
1208-1215 are empty.
  Look 0..59:  i = look * 10 + d * 2 + step; d = s, se, e, ne, n; step 0 idle, 1 step.
  Fighting:    i = 608 + look * 10 + side * 3 + pose; side = s, e, n; pose 0 guard, 1 punch, 2 hurt.
               i = 608 + look * 10 + 9: down (sitting on the ground, facing e).
  Dogs and cats: from 1216, eleven cells a coat (PETS in looks.mjs). Art: tools/props/dog-sheet.png and cat-sheet.png
  (4x3: stand, step, other step, sit x front, right side, back): a golden dog and an orange and white cat, recoloured by
  coat. The sitting back view is left out.
  Police on duty: from 1344, the uniforms the officers of homes.json need (POLICE, UNIFORMS in looks.mjs), each drawing
  once; "stop" is the punch, the arm held out. Art: tools/citizens/real/police-man.png and police-woman.png (the same
  7x5), already in uniform: only their skin is recoloured (black hair for all). The flag, the words, the crest and the cap
  badges the drawings came with were painted out of the files: the police here is of no real force.
Art: tools/citizens/real/<person>.png (7x5: stand, step, other step, guard, punch, hurt, down x s, se, e, ne, n), with the
shirt or dress green, the trousers, skirt or shorts blue and the hair, moustache or cap red.
Saved as a truecolour PNG with soft alpha, the colours in steps of 4.

Usage: python tools/make_citizens.py          build both
       python tools/make_citizens.py --check  check both
"""
import io
import json
import random
import sys
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tools" / "citizens" / "real"
OUT = ROOT / "game" / "sprites" / "people.png"
LOOKS_OUT = ROOT / "game" / "looks.mjs"
CELL, COLS, FEET, WIDTH = 80, 51, 75, 4096
ADULT = 70  # px of a standing adult in their cell, on the average of all of them
LOOKS, DIRS, STEPS = 60, 5, 2
FIGHT0, FIGHT_PER_LOOK, SIDES = 608, 10, (0, 2, 4)  # sides are the source columns s, e, n
MAX_BYTES = 6_300_000
MAX_SIDE = 4096  # the sheet is past 2048 high since the pets; this is what Android GPUs take

SKIN = ["#FFE0C4", "#F1C27D", "#D9A066", "#B5763F", "#8D5524", "#5C3317"]
HAIR = ["#1F1A17", "#4A2C17", "#8B5A2B", "#D8B25A", "#B5502A", "#9A9A9A"]
TOP = ["#D64541", "#E67E22", "#F4D03F", "#27AE60", "#16A0A0", "#2E86DE", "#8E44AD", "#E86FA0", "#ECECEC"]
BOTTOM = ["#2C3E66", "#3B3B3B", "#7A5C3E", "#B8A678", "#6B2D3A", "#4F6B3A"]
NAMES = dict(zip(SKIN + HAIR + TOP + BOTTOM, [
    "very light", "light", "tan", "brown", "dark brown", "black",
    "black", "dark brown", "brown", "blond", "red", "grey",
    "red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "white",
    "navy", "charcoal", "brown", "khaki", "wine", "olive"], strict=True))
# The first art's outfits and heads: they still say each look's sex and who wears a cap, which the city's names and ages rest on.
OUTFITS, HEADS = ["pants", "dress", "skirt", "shorts"], ["short", "long", "curly", "cap"]
PERSONS = {  # sheet -> (sex, outfit, head): what is seen
    "man-pants": ("m", "pants", "short"), "man-shorts": ("m", "shorts", "curly"), "man-old": ("m", "pants", "short"),
    "man-cap": ("m", "pants", "cap"), "woman-pants": ("f", "pants", "long"), "woman-pants-2": ("f", "pants", "long"),
    "woman-dress": ("f", "dress", "long"), "woman-skirt": ("f", "skirt", "curly"), "woman-cap": ("f", "skirt", "cap")}
# Photographed skin at the six tones of SKIN, which are drawing colours: too yellow and too pale on a photo.
SKIN_PHOTO = [(217, 177, 156), (202, 157, 130), (184, 134, 103), (153, 106, 78), (116, 78, 58), (82, 55, 43)]
PET_ART = {"dog": ROOT / "tools" / "props" / "dog-sheet.png", "cat": ROOT / "tools" / "props" / "cat-sheet.png"}
PET_HEIGHT = {"dog": 60, "cat": 50}  # px of the standing front figure in its 80 px cell; a taller dog does not fit sideways
PET_FIGURES = (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10)  # the sitting back view (11) is left out: the side one serves
PET_FEET = FEET  # the people's feet line
# coat key (identity-data.mjs) -> None (as drawn) or (fur, marks), each a (dark, light) pair the fur's lightness runs along
PET_COATS = {
    "dog": {"brown": (((46, 24, 12), (168, 108, 62)), None), "black": (((12, 11, 15), (100, 94, 100)), None),
            "spotted": (((158, 150, 138), (250, 246, 236)), ((42, 24, 14), (140, 84, 44))), "golden": None,
            "grey": (((52, 55, 66), (184, 186, 192)), None)},
    "cat": {"grey": (((50, 54, 68), (172, 176, 190)), None), "orange": None,
            "black": (((10, 9, 14), (94, 90, 102)), None),
            "spotted": (((168, 160, 150), (250, 246, 236)), ((44, 30, 22), (164, 104, 56))),
            "siamese": (((150, 124, 98), (242, 230, 206)), ((28, 18, 14), (112, 80, 62)))},
}
WHITE_STAYS = ("grey", "spotted")  # coats on which the cat's white chest and paws stay white
# Spots of the spotted coats, a view each (front, side, back): (x, y, rx, ry) in the box of its standing figure. One place
# in the cell for all the frames of a view, so they do not swim as the legs move.
SPOTS = {
    "dog": (((.3, .1, .2, .14), (.72, .5, .2, .13), (.3, .7, .14, .1)),
            ((.87, .1, .1, .14), (.4, .4, .17, .18), (.08, .55, .1, .14), (.66, .7, .07, .1)),
            ((.3, .1, .2, .12), (.68, .42, .26, .15), (.25, .66, .2, .11))),
    "cat": (((.34, .28, .2, .13), (.76, .56, .2, .14), (.3, .76, .16, .09)),
            ((.82, .27, .1, .15), (.45, .5, .15, .18), (.2, .62, .12, .15), (.04, .2, .08, .2)),
            ((.72, .3, .2, .13), (.38, .55, .24, .16), (.2, .14, .16, .12))),
}
# The siamese's face and ears, and tail: (x, y, rx, ry) in the px of cat-sheet.png, by figure. Its paws are the foot of each.
POINTS = (((157, 82, 33, 34), (100, 50, 20, 42)), ((468, 108, 33, 34), (484, 45, 24, 34)), ((780, 108, 33, 34), (794, 45, 24, 34)),
          ((1092, 80, 33, 34), (1010, 222, 32, 26)), ((263, 375, 34, 36), (44, 350, 30, 52)), ((578, 396, 34, 36), (358, 350, 30, 52)),
          ((892, 398, 34, 36), (665, 355, 30, 52)), ((1172, 370, 34, 36), (998, 512, 50, 26)), ((208, 624, 31, 30), (88, 624, 30, 56)),
          ((491, 632, 31, 30), (428, 625, 30, 56)), ((783, 634, 31, 30), (815, 725, 40, 38)))
PET0 = 1216  # the first pet cell: the row after the last fight cell
# The police on duty.
VEST_KEEP, VEST_LIGHT = 0.8, 0.92  # the vest's saturation and light: hi-vis cloth in daylight, not neon
POLICE0 = 1344  # the first police cell: the row after the last pet cell
SEED = 1  # createCitizens' default: the look of person `id` is hash(SEED, id, 10) % LOOKS
HOMES = ROOT / "game" / "assets" / "homes.json"
DUTY_POSES, MOODS2 = 3, 2  # standing, step, stop; calm, angry


def hash32(seed, i, salt):
    """citizens.mjs hash()."""
    m = 0xFFFFFFFF
    h = ((seed ^ 0x9e3779b9) * 0x85ebca6b) & m
    h = ((h ^ i ^ (h >> 13)) * 0xc2b2ae35) & m
    h = ((h ^ salt ^ (h >> 16)) * 0x27d4eb2f) & m
    return h ^ (h >> 15)


def rgb(colour):
    return [int(colour[i:i + 2], 16) for i in (1, 3, 5)]


def cell_box(i):
    x, y = i % COLS * CELL, i // COLS * CELL
    return x, y, x + CELL, y + CELL


def ramp(x, lo, hi):
    return np.clip((x - lo) / (hi - lo), 0, 1)


def grown(mask, n):
    """mask, n px wider."""
    for _ in range(n):
        m = mask.copy()
        m[1:] |= mask[:-1]
        m[:-1] |= mask[1:]
        m[:, 1:] |= m[:, :-1].copy()
        m[:, :-1] |= m[:, 1:].copy()
        mask = m
    return mask


def bleed(c, known, n):
    """c (h x w x 3, float), where each pixel not `known` within n px of one takes the average of its known neighbours."""
    c, known = np.where(known[..., None], c, 0.0), known.copy()
    for _ in range(n):
        total, count = np.zeros_like(c), np.zeros(known.shape)
        pc, pk = np.pad(c, ((1, 1), (1, 1), (0, 0))), np.pad(known, 1)
        for dy in range(3):
            for dx in range(3):
                total += pc[dy:dy + known.shape[0], dx:dx + known.shape[1]]
                count += pk[dy:dy + known.shape[0], dx:dx + known.shape[1]]
        new = ~known & (count > 0)
        c[new] = total[new] / count[new][:, None]
        known |= new
    return c


def classes(c, alpha):
    """How much of each pixel (0..1) is shirt, trousers, red (hair or cap) and skin, and its value."""
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    v, lo = c.max(-1), c.min(-1)
    d = np.maximum(v - lo, 1e-6)
    s = (v - lo) / np.maximum(v, 1)
    hue = 60 * np.where(v == r, (g - b) / d, np.where(v == g, 2 + (b - r) / d, 4 + (r - g) / d))  # -60..300
    seen = (alpha > 0) * ramp(v, 18, 35)
    marker = seen * ramp(s, 0.12, 0.25)
    top = marker * ((hue >= 70) & (hue <= 180))
    bottom = marker * ((hue > 180) & (hue <= 270))
    # an edge pixel is half skin, half cloth: a yellowish one beside the cloth is the cloth's
    top = np.maximum(top, seen * ramp(s, 0.12, 0.22) * ((hue > 36) & (hue < 70)) * grown(top > 0.5, 2))
    red = seen * ramp(s, 0.62, 0.74) * ramp(-np.abs(hue - 0), -16, -10)
    red = np.maximum(red, seen * ramp(s, 0.5, 0.62) * ((hue > -20) & (hue < 16)) * grown(red > 0.6, 1))
    skin = (alpha > 0) * ramp(s, 0.1, 0.18) * ((hue > -20) & (hue < 48)) * (1 - red) * (1 - top) * (1 - bottom)
    return top, bottom, red, skin, v


@lru_cache(None)
def person(name):
    """[row][col] figures of a sheet, cropped, ready to recolour, and the figures' own references (the light each colour is
    shaded from, the skin's middle tone)."""
    art = np.array(Image.open(SRC / f"{name}.png").convert("RGBA")).astype(float)
    art[art[..., 3] < 16] = 0
    h, w = art.shape[:2]
    rows_, values, skins = [], {"top": [], "bottom": [], "red": []}, []
    for r in range(5):
        row = []
        for col in range(7):
            a = art[r * h // 5:(r + 1) * h // 5, col * w // 7:(col + 1) * w // 7]
            ys, xs = np.where(a[..., 3] >= 128)
            a = np.pad(a[ys.min():ys.max() + 1, xs.min():xs.max() + 1], ((2, 2), (2, 2), (0, 0)))
            alpha, c = a[..., 3], a[..., :3]
            # the rim of the cut-out is pale with the paper behind it: it takes the colour from inside
            core = ~grown(alpha < 250, 1)
            c = np.where(core[..., None], c, bleed(c, core, 3))
            c = np.where(c.any(axis=-1, keepdims=True), c, a[..., :3])  # too thin to have an inside
            top, bottom, red, skin, v = classes(c, alpha)
            vest = None
            if name.startswith("police"):  # not marker art: the yellow-green vest, and skin, which is redder than any cloth
                hi, lo = c.max(axis=-1), c.min(axis=-1)
                s = (hi - lo) / np.maximum(hi, 1)
                red_most = c[..., 0] >= hi
                hue = 60 * (c[..., 1] - c[..., 2]) / np.maximum(hi - lo, 1e-6)  # where red is the most
                skin = (alpha > 0) * red_most * ramp(s, 0.16, 0.24) * ((hue > -20) & (hue < 42)) * ramp(v, 45, 70)
                yellow_green = (c[..., 1] >= hi) | (red_most & (hue >= 45))
                vest = (alpha > 0) * yellow_green * ramp(s, 0.3, 0.45) * ramp(v, 80, 120)
                top, bottom, red = (np.zeros(v.shape),) * 3
            solid = alpha >= 128
            for key, m in (("top", top), ("bottom", bottom), ("red", red)):
                values[key].append(v[(m > 0.9) & solid])
            sk = c[(skin > 0.9) & solid]
            skins.append(sk[(sk[:, 0] > sk[:, 2] * 1.15)])
            tall = ys.max() + 1 - ys.min()
            head = np.where(solid[2:2 + round(tall * 0.13)])[1].mean()
            chest = np.where(((top if vest is None else vest) > 0.5)[2 + round(tall * 0.2):2 + round(tall * 0.5)])[1]
            anchor = (head + np.median(chest)) / 2 + 0.5 if len(chest) else head
            row.append({"c": c, "alpha": alpha, "top": top, "bottom": bottom, "red": red, "skin": skin, "v": v,
                        "tall": tall, "anchor": anchor, "vest": vest})
        rows_.append(row)
    ref = {k: np.percentile(np.concatenate(x), 80) if any(map(len, x)) else 1 for k, x in values.items()}
    middle = np.median(ycc(np.concatenate(skins)), axis=0)
    return rows_, ref, middle


def ycc(c):
    y = c @ np.array([0.299, 0.587, 0.114])
    return np.stack([y, c[..., 2] - y, c[..., 0] - y], axis=-1)


def from_ycc(y, cb, cr):
    r, b = y + cr, y + cb
    return np.stack([r, (y - 0.299 * r - 0.114 * b) / 0.587, b], axis=-1)


def muted(colour, keep):
    c = np.array(rgb(colour), float)
    grey = c @ np.array([0.299, 0.587, 0.114])
    return grey + (c - grey) * keep


def shaded(v, ref, colour):
    """colour under the light the marker was under."""
    # white keeps its folds: the darker parts darker than the marker's own shade would leave them
    light = np.clip((colour @ np.array([0.299, 0.587, 0.114]) - 190) / 40, 0, 1)
    t = (v / ref)[..., None]
    t = np.where(t < 1, t ** (1 + 0.8 * light), t)
    colour = colour * (1 - 0.05 * light)
    return np.clip(np.where(t <= 1, colour * t, colour + (255 - colour) * (t - 1) * 0.4), 0, 255)


def dressed(name, row, col, skin, hair, top, bottom, cap=None, keep=0.8):
    """The figure (RGBA image) in these colours. cap: the cap's, where the person wears one."""
    rows_, ref, middle = person(name)
    f = rows_[row][col]
    c, v = f["c"], f["v"]
    out = c.copy()

    def lay(weight, colour):
        nonlocal out
        out = out + weight[..., None] * (colour - out)

    # skin: its own light and shade, about the tone asked for
    want = ycc(np.array(SKIN_PHOTO[SKIN.index(skin)], float))
    mine = ycc(c)
    y = want[0] * (np.maximum(mine[..., 0], 0) / middle[0]) ** 0.95
    y = np.where(y > 196, 196 + (y - 196) * 0.45, y)  # light skin does not burn out
    k = np.clip(y / want[0], 0.5, 1.15)
    hue = mine[..., 1:] - middle[1:]
    if f["vest"] is not None:  # her shaded hands went burgundy
        hue = np.clip(hue, -10, 10)
    lay(f["skin"], np.clip(from_ycc(y, (want[1] + hue[..., 0] * 0.7) * k, (want[2] + hue[..., 1] * 0.7) * k), 0, 255))
    if f["vest"] is not None:
        grey = (c @ np.array([0.299, 0.587, 0.114]))[..., None]
        lay(f["vest"], (grey + (c - grey) * VEST_KEEP) * VEST_LIGHT)
    lay(f["top"], shaded(v, ref["top"], muted(top, keep)))
    lay(f["bottom"], shaded(v, ref["bottom"], muted(bottom, keep)))
    red = shaded(v, ref["red"], muted(hair, 0.85))
    if cap:
        # hair and moustache are darker than the cap or well under its top
        at = np.where((f["red"] > 0.9).any(axis=1))[0]
        under = ramp(np.arange(len(v)) - (at[0] if len(at) else 0), 0.085 * f["tall"], 0.115 * f["tall"])[:, None]
        worn = ramp(v, 0.5 * ref["red"], 0.66 * ref["red"]) * (1 - under)
        red = red + worn[..., None] * (shaded(v, ref["red"], muted(cap, keep)) - red)
    lay(f["red"], red)
    return Image.fromarray(np.dstack([np.clip(out, 0, 255), f["alpha"]]).round().astype(np.uint8))


@lru_cache(None)
def scale():
    """The one scale of every person: their own heights stay."""
    return ADULT / float(np.mean([person(name)[0][0][0]["tall"] for name in PERSONS]))


def shrunk(name, row, col, *colours, **more):
    """(figure at the scale of the cells, the x of its head and chest, its lowest solid row + 1)."""
    f, k = person(name)[0][row][col], scale()
    g = dressed(name, row, col, *colours, **more)
    g = np.array(g.resize((round(g.width * k), round(g.height * k)), Image.LANCZOS))
    g[g[..., 3] < 8] = 0
    box = Image.fromarray(g).getbbox()
    g = g[box[1]:box[3], box[0]:box[2]]
    assert g.shape[0] <= FEET - 1 and g.shape[1] <= CELL - 2, f"{name} {row},{col} does not fit: {g.shape}"
    return g, f["anchor"] * k - box[0], np.where((g[..., 3] >= 128).any(axis=1))[0][-1] + 1


def feet_middle(g):
    """x of the middle of what stands on the ground: the span of the figure's bottom tenth (cut_kino.py's measure)."""
    a = g[..., 3] >= 128
    ys = np.where(a.any(axis=1))[0]
    xs = np.where(a[ys[-1] + 1 - max(2, (ys[-1] + 1 - ys[0]) // 10):].any(axis=0))[0]
    return (xs[0] + xs[-1] + 1) / 2


def placed(figure, x):
    """A cell with the figure's left edge at x (kept off the borders) and its feet on the line."""
    g, _, bottom = figure
    x = min(max(round(x), 1), CELL - 1 - g.shape[1])
    cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    cell.alpha_composite(Image.fromarray(g), (x, int(min(FEET - bottom, CELL - 1 - g.shape[0]))))
    return cell


def walking(figure):
    """Head and chest in the middle of the cell, so they stay put as the legs move and in the mirrored step."""
    return placed(figure, CELL / 2 - figure[1])


def fighting(figure, idle):
    """The feet where they were in the standing figure of that side."""
    return placed(figure, round(CELL / 2 - idle[1]) + feet_middle(idle[0]) - feet_middle(figure[0]))


def lying(figure):
    return placed(figure, (CELL - figure[0].shape[1]) / 2)


def look_cells(name, *colours, **more):
    """(walking, fight): the ten and the ten cells of one person in these colours."""
    at = lambda row, col: shrunk(name, row, col, *colours, **more)
    stand = [at(d, 0) for d in range(DIRS)]
    walk = [walking(f) for d in range(DIRS) for f in (stand[d], at(d, 1))]
    fight = [fighting(at(d, pose), stand[d]) for d in SIDES for pose in (3, 4, 5)]
    return walk, [*fight, lying(at(2, 6))]


def pet_figures(path):
    """The twelve figures of a 4x3 sheet in reading order: (hard alpha RGBA array, cropped; its left and top in the sheet)."""
    art = np.array(Image.open(path).convert("RGBA"))
    h, w = art.shape[:2]
    out = []
    for i in range(12):
        x0, y0 = i % 4 * w // 4, i // 4 * h // 3
        a = art[y0:(i // 4 + 1) * h // 3, x0:(i % 4 + 1) * w // 4].copy()
        a[a[:, :, 3] < 128] = 0
        a[a[:, :, 3] > 0, 3] = 255
        left, top, right, bottom = Image.fromarray(a).getbbox()
        out.append((a[top:bottom, left:right], (x0 + left, y0 + top)))
    return out


def luma(a):
    return a[..., :3] @ np.array([0.299, 0.587, 0.114])


def furred(a):
    """How much of each pixel is fur (0..1): not the eyes, nose, mouth, tongue or collar."""
    r, g, b = (a[..., i].astype(float) for i in range(3))
    blue = b > r + 8  # the cat's collar
    red = ((g <= b * 1.08) & (r > g * 1.25)) | (g < r * 0.42)  # tongue, nose, the dog's collar
    eye = (g > r * 0.86) & (g - b > 45)  # the cat's
    return np.where(blue | red | eye, 0, np.clip((luma(a) - 30) / 25, 0, 1))


def ellipses(x, y, list_):
    """0..1 inside any of the (x, y, rx, ry), with a soft edge."""
    out = np.zeros(x.shape)
    for cx, cy, rx, ry in list_:
        out = np.maximum(out, np.clip((1.15 - np.hypot((x - cx) / rx, (y - cy) / ry)) / 0.3, 0, 1))
    return out


def coat(a, ramps, span, marks, keep_white):
    """The figure in one coat, the shading kept: the fur's lightness (span: its darkest and lightest) along the coat's ramp,
    along the marks' ramp where marks is set."""
    fur, mark = ramps
    t = np.clip((luma(a) - span[0]) / (span[1] - span[0]), 0, 1)[..., None]
    colour = np.array(fur[0]) + t * np.subtract(fur[1], fur[0])
    if mark:
        colour += marks[..., None] * (np.array(mark[0]) + t * np.subtract(mark[1], mark[0]) - colour)
    w = furred(a)
    if keep_white:
        rgb_ = a[..., :3].astype(float)
        saturation = np.ptp(rgb_, axis=-1) / np.maximum(rgb_.max(-1), 1)
        white = np.clip((0.3 - saturation) / 0.12, 0, 1) * np.clip((luma(a) - 130) / 30, 0, 1)
        w = w * (1 - white * (1 if marks is None else 1 - marks))
    out = a.copy()
    out[..., :3] = np.round(a[..., :3] + w[..., None] * (colour - a[..., :3])).astype(np.uint8)
    return out


def small(a, k):
    """A figure scaled by k, its edge left soft, cropped to what is seen."""
    g = Image.fromarray(a).resize((round(a.shape[1] * k), round(a.shape[0] * k)), Image.LANCZOS)
    g = np.array(g)
    g[g[:, :, 3] < 8] = 0
    g = Image.fromarray(g)
    return g.crop(g.getbbox())


def upper(figure):
    """Where the figure's upper body is in a cell's height, standing on the feet line: the top 60 %."""
    a = np.array(figure)[..., 3] >= 128
    out = np.zeros((CELL, a.shape[1]), bool)
    out[PET_FEET - a.shape[0]:PET_FEET - a.shape[0] + round(a.shape[0] * 0.6)] = a[:round(a.shape[0] * 0.6)]
    return out


def best_shift(first, frame):
    """The x of `frame` from `first`'s left edge at which their upper bodies overlap best."""
    a, b = (np.pad(m, ((0, 0), (CELL, CELL))) for m in (first, np.pad(frame, ((0, 0), (0, CELL - frame.shape[1])))))
    a = np.pad(a, ((0, 0), (0, b.shape[1] - a.shape[1]))) if b.shape[1] > a.shape[1] else a
    return max(range(-CELL // 2, CELL // 2 + 1), key=lambda s: (int((a & np.roll(b, s, 1)).sum()), -abs(s)))


def pet_cells(kind):
    """{coat: eleven cells}. One scale a kind; feet on one line; the frames of a view keep the upper body in one
    place, so the body does not shake as the legs move."""
    art = pet_figures(PET_ART[kind])
    k = PET_HEIGHT[kind] / art[0][0].shape[0]
    plain = [small(a, k) for a, _ in art]
    at, box = {}, {}
    for v, view in enumerate((PET_FIGURES[0:4], PET_FIGURES[4:8], PET_FIGURES[8:])):
        rel = [best_shift(upper(plain[view[0]]), upper(plain[i])) for i in view]
        anchor = (CELL - max(r + plain[i].width for r, i in zip(rel, view)) - min(rel)) // 2
        at.update({i: min(max(anchor + r, 1), CELL - 1 - plain[i].width) for r, i in zip(rel, view)})
        first = plain[view[0]]
        box.update({i: (v, at[view[0]], PET_FEET - first.height, first.width, first.height) for i in view})
    span = np.percentile(np.concatenate([luma(a)[(a[..., 3] > 0) & (furred(a) == 1)] for a, _ in art]), (3, 97))
    out = {name: [] for name in PET_COATS[kind]}
    for i in PET_FIGURES:
        a, (sx, sy) = art[i]
        y, x = np.mgrid[:a.shape[0], :a.shape[1]].astype(float)
        v, bx, by, bw, bh = box[i]
        # px of the cell, as shares of the box of the view's standing figure
        u, w = (at[i] + x * k - bx) / bw, (PET_FEET - (a.shape[0] - y) * k - by) / bh
        for name, ramps in PET_COATS[kind].items():
            marks = None
            if name == "spotted":
                marks = ellipses(u, w, SPOTS[kind][v])
            elif name == "siamese":
                marks = np.maximum(ellipses(x + sx, y + sy, POINTS[i]), np.clip((y - a.shape[0] * 0.86) / 8, 0, 1))
            g = small(a if ramps is None else coat(a, ramps, span, marks, name in WHITE_STAYS), k)
            assert g.width <= CELL - 2 and g.height <= PET_FEET - 1, f"{kind} figure {i} does not fit: {g.size}"
            cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            cell.alpha_composite(g, (at[i], PET_FEET - g.height))
            out[name].append(cell)
    return out


def pet_first():
    """{kind: {coat: its first cell}}."""
    out, n = {}, PET0
    for kind, coats in PET_COATS.items():
        out[kind] = {}
        for name in coats:
            out[kind][name] = n
            n += len(PET_FIGURES)
    return out


def choices(hairs=None):
    """(skin, hair or cap, top, bottom) of every look: the one draw behind the sheet and looks.mjs. hairs: a list to take
    every look's own hair, a capped one's too (on duty the police cap replaces theirs)."""
    rng, out = random.Random(7), []
    for look in range(LOOKS):
        skin, hair, top, bottom = (rng.choice(p) for p in (SKIN, HAIR, TOP, BOTTOM))
        if hairs is not None:
            hairs.append(hair)
        if HEADS[(look // 4) % 4] == "cap":  # the cap is dyed like a top
            hair = rng.choice(TOP)
        out.append((skin, hair, top, bottom))
    return out


def sex_of(look):
    return "f" if OUTFITS[look % 4] in ("dress", "skirt") or HEADS[(look // 4) % 4] == "long" else "m"


@lru_cache(None)
def persons():
    """The person each look is: a capped look stays capped (identity.mjs gives ages by it); the others of each sex are shared
    out evenly among the persons without a cap, each keeping its outfit and head where it can."""
    def cost(look, name):
        _, outfit, head = PERSONS[name]
        return (outfit != OUTFITS[look % 4]) + (head != HEADS[(look // 4) % 4])

    out = {}
    for sex in "mf":
        looks = [i for i in range(LOOKS) if sex_of(i) == sex]
        bare = [i for i in looks if HEADS[(i // 4) % 4] != "cap"]
        names = [n for n, p in PERSONS.items() if p[0] == sex and p[2] != "cap"]
        out.update({i: next(n for n, p in PERSONS.items() if p[0] == sex and p[2] == "cap") for i in looks if i not in bare})
        for most in (len(bare) // len(names), -(-len(bare) // len(names))):
            for _, i, n in sorted((cost(i, name), i, n) for i in bare for n, name in enumerate(names)):
                if i not in out and sum(out.get(j) == names[n] for j in bare) < most:
                    out[i] = names[n]
        for i in bare:  # swaps that keep more of what each wore
            for j in bare:
                if cost(i, out[j]) + cost(j, out[i]) < cost(i, out[i]) + cost(j, out[j]):
                    out[i], out[j] = out[j], out[i]
    colours = choices()

    def twin(i):
        return any(j != i and out[j] == out[i] and colours[j] == colours[i] for j in range(LOOKS))

    for i in range(LOOKS):  # two looks drawn alike would be one person twice: one trades persons
        if twin(i):
            for _, j in sorted((cost(i, out[j]) + cost(j, out[i]), j) for j in range(LOOKS)
                               if sex_of(j) == sex_of(i) and out[j] != out[i] and "-cap" not in out[i] + out[j]):
                out[i], out[j] = out[j], out[i]
                if not (twin(i) or twin(j)):
                    break
                out[i], out[j] = out[j], out[i]
    return [out[i] for i in range(LOOKS)]


@lru_cache(None)
def officers():
    """({look: uniform}, uniforms as (sex, skin)): only what the officers of homes.json wear."""
    ids = json.loads(HOMES.read_text(encoding="utf-8"))["officers"]
    looks = sorted({hash32(SEED, int(i), 10) % LOOKS for i in ids})
    colours = choices()
    of = {look: (sex_of(look), colours[look][0]) for look in looks}
    uniforms = sorted(set(of.values()))
    return {look: uniforms.index(u) for look, u in of.items()}, uniforms


@lru_cache(None)
def police_cells():
    """(cells, table): the police cells in order, each drawing once, and table[u] = {"duty": [30], "fight": [10]} of cell numbers."""
    cells, seen, table = [], {}, []

    def put(cell):
        key = cell.tobytes()
        if key not in seen:
            seen[key] = POLICE0 + len(cells)
            cells.append(cell)
        return seen[key]

    for sex, skin in officers()[1]:
        name = "police-man" if sex == "m" else "police-woman"
        at = lambda row, col: shrunk(name, row, col, skin, HAIR[0], TOP[0], BOTTOM[0])  # no marker to take the last three
        stand = [at(d, 0) for d in range(DIRS)]
        duty = [put(walking(f)) for f in stand]
        duty += [put(walking(at(d, 1))) for d in range(DIRS)]
        duty += [put(fighting(at(d, 4), stand[d])) for d in range(DIRS)]
        fight = [put(fighting(at(d, pose), stand[d])) for d in SIDES for pose in (3, 4, 5)]
        table.append({"duty": duty * MOODS2, "fight": [*fight, put(lying(at(2, 6)))]})  # an angry officer is drawn the same
    return cells, table


def rows():
    """The sheet's rows of cells: as many as the police need."""
    return (POLICE0 + len(police_cells()[0]) + COLS - 1) // COLS


def looks_module():
    lines = ["// Written by tools/make_citizens.py: what each look of sprites/people.png wears. A dress is all of the colour `top`."]
    lines.append("export const LOOKS = [")
    for look, (colours, name) in enumerate(zip(choices(), persons())):
        sex, outfit, head = PERSONS[name]
        skin, hair, top, bottom = (NAMES[c] for c in colours)
        lines.append(f'  {{ sex: "{sex}", outfit: "{outfit}", head: "{head}", skin: "{skin}", {"cap" if head == "cap" else "hair"}: "{hair}", '
                     f'top: "{top}", bottom: "{bottom}" }},')
    lines += ["];", "// Dogs and cats, facing right in the side view: the first of each coat's eleven cells (front stand, step, other step,",
              "// sit; side the same; back stand, step, other step).", "export const PETS = {"]
    lines += [f"  {kind}: {{ " + ", ".join(f"{name}: {first}" for name, first in coats.items()) + " }," for kind, coats in pet_first().items()]
    of, _ = officers()
    _, table = police_cells()
    lines += ["};", "// The police on duty (only what the officers of homes.json wear): a look's uniform, and each uniform's cells.",
              "// duty[mood * 15 + pose * 5 + d]: mood 0 calm, 1 angry; pose 0 standing, 1 step, 2 stop; d = s, se, e, ne, n.",
              "// fight[side * 3 + pose] with side s, e, n and pose guard, punch, hurt; fight[9] down.",
              "// The sheet's cells: PEOPLE_CELL px each, PEOPLE_COLS to a row.",
              f"export const PEOPLE_CELL = {CELL}, PEOPLE_COLS = {COLS}, PEOPLE_ROWS = {rows()};",
              "export const POLICE = {" + ", ".join(f"{look}: {u}" for look, u in of.items()) + "};",
              "export const UNIFORMS = ["]
    lines += [f"  {{ duty: {t['duty']}, fight: {t['fight']} }}," for t in table]
    return "\n".join([*lines, "];", ""]).encode()


def render():
    """The sheet as PNG bytes."""
    sheet = Image.new("RGBA", (WIDTH, rows() * CELL), (0, 0, 0, 0))
    hairs = []
    for look, ((skin, hair, top, bottom), name) in enumerate(zip(choices(hairs), persons())):
        cap = hair if PERSONS[name][2] == "cap" else None
        walk, fight = look_cells(name, skin, hairs[look], top, bottom, cap=cap)
        for i, cell in (*enumerate(walk, look * DIRS * STEPS), *enumerate(fight, FIGHT0 + look * FIGHT_PER_LOOK)):
            sheet.paste(cell, cell_box(i)[:2])
    for kind, coats in pet_first().items():
        for name, cells in pet_cells(kind).items():
            for i, cell in enumerate(cells, coats[name]):
                sheet.paste(cell, cell_box(i)[:2])
    for i, cell in enumerate(police_cells()[0], POLICE0):
        sheet.paste(cell, cell_box(i)[:2])
    a = np.array(sheet)
    seen = a[..., 3] > 0
    c = np.round(a[..., :3] / 4) * 4  # the two lowest bits do not show, and halve the file
    near = grown(seen, 2)
    y, x = np.where(near.any(axis=1))[0], np.where(near.any(axis=0))[0]
    box = np.s_[y[0]:y[-1] + 1, x[0]:x[-1] + 1]
    c[box] = np.round(bleed(c[box], seen[box], 2) / 4) * 4  # what is hidden carries its neighbour's colour: no dark or pale rim
    c[~near] = 0
    a[..., :3] = np.clip(c, 0, 255)
    out = io.BytesIO()
    Image.fromarray(a).save(out, "PNG", optimize=True)
    return out.getvalue()


def build():
    data = render()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(data)
    LOOKS_OUT.write_bytes(looks_module())
    changed = sum(PERSONS[n][1:] != (OUTFITS[i % 4], HEADS[(i // 4) % 4]) for i, n in enumerate(persons()))
    print(f"wrote {OUT} scale={scale():.4f} {len(data)} bytes, {(WIDTH, rows() * CELL)}; {changed} looks changed outfit or head")


def check():
    assert OUT.exists(), f"missing {OUT}"
    data = OUT.read_bytes()
    assert len(data) < MAX_BYTES, f"{len(data)} bytes"
    im = Image.open(OUT)
    assert im.mode == "RGBA", im.mode
    assert im.size == (WIDTH, rows() * CELL), im.size
    assert max(im.size) <= MAX_SIDE, im.size
    assert len(np.unique(np.asarray(im)[:, :, 3])) > 2, "hard alpha"
    cells = [np.asarray(im.crop(cell_box(i))) for i in range(COLS * rows())]
    police = len(police_cells()[0])
    pets = sum(len(c) for c in PET_COATS.values()) * len(PET_FIGURES)
    for i, cell in enumerate(cells):
        a = cell[:, :, 3]
        if not (i < LOOKS * DIRS * STEPS or FIGHT0 <= i < FIGHT0 + LOOKS * FIGHT_PER_LOOK or PET0 <= i < PET0 + pets
                or POLICE0 <= i < POLICE0 + police):
            assert not a.any(), f"cell {i} should be empty"
            continue
        assert a.any(), f"empty cell {i}"
        bottom = np.where((a >= 128).any(axis=1))[0][-1] + 1
        assert abs(bottom - FEET) <= 1, f"cell {i} feet {bottom}"
        assert not (a[0].any() or a[-1].any() or a[:, 0].any() or a[:, -1].any()), f"cell {i} touches a border"
    idle = {cells[look * DIRS * STEPS].tobytes() for look in range(LOOKS)}
    assert len(idle) == LOOKS, f"only {len(idle)} different looks"
    assert LOOKS_OUT.read_bytes() == looks_module(), "looks.mjs is stale"
    assert data == render(), "people.png is stale"
    print("check ok")


if __name__ == "__main__":
    check() if "--check" in sys.argv else build()
