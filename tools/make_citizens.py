"""Build game/sprites/people.png: 60 citizens assembled from parts, seen a bit from above, and their dogs and cats; and
game/looks.mjs: what each one wears and where the pets are.

Sheet: 32 cols x (42 + the police's) rows of 64x64, cell i = row * 32 + col; cells 600-607 and 1208-1215 are empty.
  Look 0..59:  i = look * 10 + d * 2 + step; d = s, se, e, ne, n; step 0 idle, 1 step.
  Fighting:    i = 608 + look * 10 + side * 3 + pose; side = s, e, n; pose 0 guard, 1 punch, 2 hurt.
               i = 608 + look * 10 + 9: down (the hurt figure facing e, on its back).
  Dogs and cats: from 1216, eleven cells a coat (PETS in looks.mjs). Art: tools/props/dog-sheet.png and cat-sheet.png
  (4x3: stand, step, other step, sit x front, right side, back): a golden dog and an orange and white cat, recoloured by
  coat. The sitting back view is left out.
  Police on duty: from 1344, the uniforms the officers of homes.json need (POLICE, UNIFORMS in looks.mjs), each drawing
  once. Art: tools/citizens/police-body.png (5x3: standing, step, stop) and police-heads.png (5x4: man, woman, both angry).
A missing fight-N.png or heads-hurt.png / heads-angry.png falls back to the art there is.
Saved as a truecolour PNG with hard alpha: all but the pets in 255 colours, the pets as they are (they would band).

Usage: python tools/make_citizens.py          build both
       python tools/make_citizens.py --check  check both
"""
import io
import json
import random
import struct
import sys
import zlib
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tools" / "citizens"
OUT = ROOT / "game" / "sprites" / "people.png"
LOOKS_OUT = ROOT / "game" / "looks.mjs"
CELL, COLS, FEET = 64, 32, 60
LOOKS, DIRS, STEPS = 60, 5, 2
FIGHT0, FIGHT_PER_LOOK, SIDES = 608, 10, (0, 2, 4)  # sides are the source columns s, e, n
MAX_BYTES = 3_000_000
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
OUTFITS, HEADS = ["pants", "dress", "skirt", "shorts"], ["short", "long", "curly", "cap"]  # body-N.png, the rows of heads-1.png
PET_ART = {"dog": ROOT / "tools" / "props" / "dog-sheet.png", "cat": ROOT / "tools" / "props" / "cat-sheet.png"}
PET_HEIGHT = {"dog": 48, "cat": 40}  # px of the standing front figure in its 64 px cell; a taller dog does not fit sideways
PET_FIGURES = (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10)  # the sitting back view (11) is left out: the side one serves
PET_FEET = 60  # the people's feet line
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
MARKERS = ["#FFD800", "#E00000", "#00C800", "#0050FF"]
# The police on duty: of no real force. Shirt, trousers and cap dark olive; a bright yellow-green vest, its stripes white.
OLIVE, VEST = "#3B502C", "#C8F000"  # the olive is one the citizens' palette holds: it does not speckle
# Shades in entries no citizen uses, which the police's skin and cloth map to.
POLICE_SHADES = [(226, 178, 104), (200, 140, 70), (230, 150, 66), (190, 104, 34), (128, 132, 142)]
OFFICER_OWN = [VEST]  # the one entry left for them: no colour of the citizens is near it
POLICE0 = 1344  # the first police cell: the row after the last pet cell
SEED = 1  # createCitizens' default: the look of person `id` is hash(SEED, id, 10) % LOOKS
HOMES = ROOT / "game" / "assets" / "homes.json"
DUTY_DIRS, DUTY_POSES, MOODS2 = 5, 3, 2  # s, se, e, ne, n; standing, step, stop; calm, angry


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


def parts(name, cols, rows):
    """Cut a source sheet by equal grid into [row][col] RGBA arrays with hard alpha."""
    a = np.array(Image.open(SRC / f"{name}.png").convert("RGBA"))
    a[a[:, :, 3] < 200] = 0  # drops the glow around the figures
    a[a[:, :, 3] > 0, 3] = 255
    h, w = a.shape[:2]
    out = []
    for r in range(rows):
        row = []
        for c in range(cols):
            sub = a[r * h // rows:(r + 1) * h // rows, c * w // cols:(c + 1) * w // cols]
            ys = np.where((sub[:, :, 3] > 0).sum(axis=1) > 3)[0]
            xs = np.where((sub[:, :, 3] > 0).sum(axis=0) > 3)[0]
            row.append(sub[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1])
        out.append(row)
    return out


def recolour(part, skin, hair, top, bottom):
    """Replace the four marker colours, keeping their shading."""
    c = part[:, :, :3].astype(float)
    r, g, b = c[:, :, 0], c[:, :, 1], c[:, :, 2]
    hi, lo = c.max(axis=2), c.min(axis=2)
    paint = (hi > 25) & (hi - lo > 0.45 * hi)
    out = part.copy()
    for mask, colour, ref in (
        ((r > 1.8 * b) & (g > 0.5 * r) & (r > 0.8 * g), skin, 255),
        ((r > 2 * g) & (r > 2 * b), hair, 224),
        ((g > 1.5 * r) & (g > 1.5 * b), top, 185),
        ((b > 1.5 * r) & (b > 1.3 * g), bottom, 255),
    ):
        m = mask & paint
        out[:, :, :3][m] = np.clip(np.outer(hi[m] / ref, rgb(colour)), 0, 255).round()
    return out


def assemble(body, head):
    """Foreshorten the body and draw a larger head over it. Returns the figure and the neck x inside it."""
    xs = np.where(body[8, :, 3] > 0)[0]
    neck = (xs[0] + xs[-1] + 1) // 2
    body = Image.fromarray(body)
    body = body.resize((body.width, round(body.height * 0.74)), Image.LANCZOS)
    head = Image.fromarray(head)
    head = head.resize((round(head.width * 1.05), round(head.height * 1.05)), Image.LANCZOS)
    hx, hy = neck - head.width // 2, 62 - head.height  # relative to the body's top left
    left, top = min(0, hx), min(0, hy)
    size = (max(body.width, hx + head.width) - left, max(body.height, hy + head.height) - top)
    fig = Image.new("RGBA", size, (0, 0, 0, 0))
    fig.alpha_composite(body, (-left, -top))
    fig.alpha_composite(head, (hx - left, hy - top))
    box = fig.getbbox()
    return fig.crop(box), neck - left - box[0]


def art(name, cols, rows, fallback, what):
    """parts(), or the fallback (and say so) while that drawing does not exist."""
    if (SRC / f"{name}.png").exists():
        return parts(name, cols, rows)
    print(f"fallback: no {name}.png, {what}")
    return fallback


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
    """A figure scaled by k, hard alpha again, cropped to what is left."""
    g = Image.fromarray(a).resize((round(a.shape[1] * k), round(a.shape[0] * k)), Image.LANCZOS)
    g = np.array(g)
    g[g[:, :, 3] < 128] = 0
    g[g[:, :, 3] > 0, 3] = 255
    g = Image.fromarray(g)
    return g.crop(g.getbbox())


def upper(figure):
    """Where the figure's upper body is in a cell's height, standing on the feet line: the top 60 %."""
    a = np.array(figure)[..., 3] > 0
    out = np.zeros((CELL, a.shape[1]), bool)
    out[PET_FEET - a.shape[0]:PET_FEET - a.shape[0] + round(a.shape[0] * 0.6)] = a[:round(a.shape[0] * 0.6)]
    return out


def best_shift(first, frame):
    """The x of `frame` from `first`'s left edge at which their upper bodies overlap best."""
    a, b = (np.pad(m, ((0, 0), (CELL, CELL))) for m in (first, np.pad(frame, ((0, 0), (0, CELL - frame.shape[1])))))
    a = np.pad(a, ((0, 0), (0, b.shape[1] - a.shape[1]))) if b.shape[1] > a.shape[1] else a
    return max(range(-CELL // 2, CELL // 2 + 1), key=lambda s: (int((a & np.roll(b, s, 1)).sum()), -abs(s)))


def pet_cells(kind):
    """{coat: eleven 64 px cells}. One scale a kind; feet on one line; the frames of a view keep the upper body in one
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
def officers():
    """({look: uniform}, uniforms as (sex, skin, hair)): only what the officers of homes.json wear."""
    ids = json.loads(HOMES.read_text(encoding="utf-8"))["officers"]
    looks = sorted({hash32(SEED, int(i), 10) % LOOKS for i in ids})
    hairs = []
    colours = choices(hairs)
    of = {look: (sex_of(look), colours[look][0], hairs[look]) for look in looks}
    uniforms = sorted(set(of.values()))
    return {look: uniforms.index(u) for look, u in of.items()}, uniforms


def police_art():
    body = parts("police-body", DIRS, 3)
    heads = parts("police-heads", DIRS, 4)  # man, woman, man angry, woman angry
    return body, heads


def police_figures():
    """(duty, fight): the figures (image, neck) of every uniform, duty[u][mood * 15 + pose * 5 + d], and of every (sex, skin)
    in them, fight[(sex, skin)][ten]: guard, punch, hurt from s, e, n, then down. There is no uniform art for blows or
    for lying: the walking people's fight bodies (body 1), dyed, under the police heads."""
    body, heads = police_art()
    fights = parts("fight-1", DIRS, 3)
    _, uniforms = officers()
    duty, fight = [], {}
    for sex, skin, hair in uniforms:
        row = 0 if sex == "m" else 1
        head = [[recolour(heads[row + 2 * mood][d], skin, hair, OLIVE, OLIVE) for d in range(DIRS)] for mood in range(MOODS2)]
        duty.append([assemble(recolour(body[pose][d], skin, VEST, OLIVE, OLIVE), head[mood if d < 3 else 0][d])
                     for mood in range(MOODS2) for pose in range(DUTY_POSES) for d in range(DIRS)])  # from behind no face shows
        if (sex, skin) not in fight:
            ten = [assemble(recolour(fights[pose][d], skin, hair, OLIVE, OLIVE), head[1][d]) for d in SIDES for pose in range(3)]
            f = ten[1 * 3 + 2][0].transpose(Image.ROTATE_90)  # hurt facing e, turned onto its back
            fight[(sex, skin)] = [*ten, (f, f.width / 2)]
    return duty, fight


@lru_cache(None)
def police_cells(k):
    """(cells, table): the police cells in order, each drawing once, and table[u] = {"duty": [30], "fight": [10]} of cell numbers."""
    duty, fight = police_figures()
    _, uniforms = officers()
    cells, seen = [], {}
    top = min(k, FEET / max(f.height for u in duty for f, _ in u))  # one scale for all on duty: the caps stand taller than hair

    def put(figure):
        f, neck = figure
        cell, _ = place(f, neck, min(top, FEET / f.height, (CELL - 2) / f.width))
        key = cell.tobytes()
        if key not in seen:
            seen[key] = POLICE0 + len(cells)
            cells.append(cell)
        return seen[key]

    table = [{"duty": [put(f) for f in duty[u]], "fight": [put(f) for f in fight[(sex, skin)]]}
             for u, (sex, skin, _) in enumerate(uniforms)]
    return cells, table


def place(f, neck, k):
    """The figure scaled by k in a cell of its own, the neck in the middle and the feet on the line."""
    w, h = max(1, round(f.width * k)), max(1, round(f.height * k))
    g = f.resize((w, h), Image.LANCZOS)
    x = min(max(CELL // 2 - round(neck * k), 1), CELL - 1 - w)
    bottom = max(FEET, h + 1)  # a 60 px figure sits one lower to stay off the top border
    cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    cell.alpha_composite(g, (x, bottom - h))
    return cell, h


@lru_cache(None)
def scale():
    """The one scale of the walking cells, which every other figure takes too unless it does not fit."""
    bodies = [parts(f"body-{n}", DIRS, 3) for n in range(1, 5)]
    heads = parts("heads-1", DIRS, 4)
    figures = [assemble(recolour(bodies[look % 4][step][d], skin, hair, top, bottom),
                        recolour(heads[(look // 4) % 4][d], skin, hair, top, bottom))
               for look, (skin, hair, top, bottom) in enumerate(choices()) for d in range(DIRS) for step in range(STEPS)]
    return min(FEET / max(f.height for f, _ in figures), (CELL - 2) / max(f.width for f, _ in figures))


def rows():
    """The sheet's rows of cells: as many as the police need."""
    return (POLICE0 + len(police_cells(scale())[0]) + COLS - 1) // COLS


def looks_module():
    lines = ["// Written by tools/make_citizens.py: what each look of sprites/people.png wears. A dress is all of the colour `top`."]
    lines.append("export const LOOKS = [")
    for look, colours in enumerate(choices()):
        outfit, head = OUTFITS[look % 4], HEADS[(look // 4) % 4]
        skin, hair, top, bottom = (NAMES[c] for c in colours)
        sex = sex_of(look)
        lines.append(f'  {{ sex: "{sex}", outfit: "{outfit}", head: "{head}", skin: "{skin}", {"cap" if head == "cap" else "hair"}: "{hair}", '
                     f'top: "{top}", bottom: "{bottom}" }},')
    lines += ["];", "// Dogs and cats, facing right in the side view: the first of each coat's eleven cells (front stand, step, other step,",
              "// sit; side the same; back stand, step, other step).", "export const PETS = {"]
    lines += [f"  {kind}: {{ " + ", ".join(f"{name}: {first}" for name, first in coats.items()) + " }," for kind, coats in pet_first().items()]
    of, uniforms = officers()
    _, table = police_cells(scale())
    lines += ["};", "// The police on duty (only what the officers of homes.json wear): a look's uniform, and each uniform's cells.",
              "// duty[mood * 15 + pose * 5 + d]: mood 0 calm, 1 angry; pose 0 standing, 1 step, 2 stop; d = s, se, e, ne, n.",
              "// fight[side * 3 + pose] with side s, e, n and pose guard, punch, hurt; fight[9] down.",
              f"export const PEOPLE_ROWS = {rows()};", "export const POLICE = {" + ", ".join(f"{look}: {u}" for look, u in of.items()) + "};",
              "export const UNIFORMS = ["]
    lines += [f"  {{ duty: {t['duty']}, fight: {t['fight']} }}," for t in table]
    return "\n".join([*lines, "];", ""]).encode()


def encode(a):
    """RGBA PNG bytes with unfiltered rows: flat colours pack to half of what PIL's filters give."""
    h, w = a.shape[:2]
    rows_ = np.zeros((h, 1 + w * 4), np.uint8)
    rows_[:, 1:] = a.reshape(h, -1)
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    return b"".join([b"\x89PNG\r\n\x1a\n", chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)),
                     chunk(b"IDAT", zlib.compress(rows_.tobytes(), 9)), chunk(b"IEND", b"")])


def render():
    """The sheet as PNG bytes, and the scale used."""
    bodies = [parts(f"body-{n}", DIRS, 3) for n in range(1, 5)]
    heads = parts("heads-1", DIRS, 4)
    fights = [art(f"fight-{n}", DIRS, 3, [b[0], b[1], b[1]], f"body {n} fights with its walking body")  # guard, punch, hurt
              for n, b in enumerate(bodies, 1)]
    angry = art("heads-angry", DIRS, 4, heads, "angry heads are the calm ones")
    hurt = art("heads-hurt", DIRS, 4, angry, "hurt heads are the angry ones")
    figures, fighting = [], []  # in cell order
    for look, (skin, hair, top, bottom) in enumerate(choices()):
        body, head = bodies[look % 4], (look // 4) % 4
        for d in range(DIRS):
            for step in range(STEPS):
                figures.append(assemble(recolour(body[step][d], skin, hair, top, bottom),
                                        recolour(heads[head][d], skin, hair, top, bottom)))
        for d in SIDES:
            for body_art, face in zip(fights[look % 4], (angry, angry, hurt)):
                fighting.append(assemble(recolour(body_art[d], skin, hair, top, bottom),
                                         recolour(face[head][d], skin, hair, top, bottom)))
        f = fighting[-4][0].transpose(Image.ROTATE_90)  # hurt facing e, turned onto its back
        fighting.append((f, f.width / 2))
    k = min(FEET / max(f.height for f, _ in figures), (CELL - 2) / max(f.width for f, _ in figures))

    police, _ = police_cells(k)
    sheet = Image.new("RGBA", (COLS * CELL, rows() * CELL), (0, 0, 0, 0))
    shrunk = []
    placed = [*enumerate(figures), *enumerate(fighting, FIGHT0)]  # the scale comes from the walking cells alone
    for i, (f, neck) in placed:
        kf = k if i < FIGHT0 else min(k, FEET / f.height, (CELL - 2) / f.width)  # a taller or wider fight pose must still fit
        if kf < k:
            shrunk.append(kf / k)
        sheet.alpha_composite(place(f, neck, kf)[0], cell_box(i)[:2])
    if shrunk:
        print(f"{len(shrunk)} fight cells shrunk to fit, the most to {min(shrunk):.3f}")
    for i, cell in enumerate(police, POLICE0):
        sheet.alpha_composite(cell, cell_box(i)[:2])
    a = np.array(sheet)
    solid = a[:, :, 3] >= 128  # hard alpha
    # Only the opaque pixels are quantized; index 0 is transparent. An RGBA octree speckles the flat colours.
    # The palette comes from the walking cells alone, so the fight and pet cells cannot shift their colours.
    walk = solid.copy()
    walk[FIGHT0 // COLS * CELL:] = False
    q = Image.fromarray(a[walk][None, :, :3]).quantize(colors=255, method=Image.Quantize.MEDIANCUT, kmeans=3,
                                                       dither=Image.Dither.NONE)
    fight = solid & ~walk
    index = np.zeros(solid.shape, np.uint8)
    index[walk] = np.asarray(q)[0] + 1
    index[fight] = np.asarray(Image.fromarray(a[fight][None, :, :3]).quantize(palette=q, dither=Image.Dither.NONE))[0] + 1
    police_mask = fight.copy()
    police_mask[:POLICE0 // COLS * CELL] = False
    index[police_mask] = 0
    colours = q.getpalette()[:255 * 3]
    free = [i for i in range(255) if not (index == i + 1).any()]
    for i, colour in zip(free, POLICE_SHADES):
        colours[3 * i:3 * i + 3] = colour
    # The police: the vest takes the entry left unused; every other pixel the nearest colour there is, found exactly (PIL's
    # palette mapping rounds and speckles the flat cloth).
    # A colour held twice leaves an entry: the pixels of the second move to the first, the same colour.
    first = {}
    for i in range(255):
        keep = first.setdefault(tuple(colours[3 * i:3 * i + 3]), i)
        if keep != i:
            index[index == i + 1] = keep + 1
    free = [i for i in range(255) if not (index == i + 1).any() and tuple(colours[3 * i:3 * i + 3]) not in POLICE_SHADES]
    assert len(free) >= len(OFFICER_OWN), "no palette entry left for the police vest"
    for i, colour in zip(free, OFFICER_OWN):
        colours[3 * i:3 * i + 3] = rgb(colour)
    uniques, back = np.unique(a[police_mask][:, :3], axis=0, return_inverse=True)
    near = ((uniques[:, None].astype(int) - np.array(colours).reshape(-1, 3)[None]) ** 2).sum(axis=2).argmin(axis=1)
    index[police_mask] = near[back.ravel()] + 1
    table = np.array([0, 0, 0, 0] + [v for i in range(255) for v in (*colours[3 * i:3 * i + 3], 255)], np.uint8)
    png = Image.fromarray(table.reshape(256, 4)[index])
    for kind, coats in pet_first().items():  # after the palette: the pets keep their own colours
        for name, cells in pet_cells(kind).items():
            for i, cell in enumerate(cells, coats[name]):
                png.paste(cell, cell_box(i)[:2])
    return encode(np.array(png)), k


def build():
    data, k = render()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(data)
    LOOKS_OUT.write_bytes(looks_module())
    print(f"wrote {OUT} scale={k:.4f} {len(data)} bytes")


def check():
    assert OUT.exists(), f"missing {OUT}"
    data = OUT.read_bytes()
    assert len(data) < MAX_BYTES, f"{len(data)} bytes"
    im = Image.open(OUT)
    assert im.mode == "RGBA", im.mode
    assert im.size == (COLS * CELL, rows() * CELL), im.size
    assert max(im.size) <= MAX_SIDE, im.size
    assert set(np.unique(np.asarray(im)[:, :, 3])) == {0, 255}, "soft alpha"
    cells = [np.asarray(im.crop(cell_box(i))) for i in range(COLS * rows())]
    police = len(police_cells(scale())[0])
    markers = np.array([rgb(m) for m in MARKERS])
    tallest = 0
    PETS_CELLS = sum(len(c) for c in PET_COATS.values()) * len(PET_FIGURES)
    for i, cell in enumerate(cells):
        a = cell[:, :, 3]
        walking = i < LOOKS * DIRS * STEPS
        if not walking and not FIGHT0 <= i < FIGHT0 + LOOKS * FIGHT_PER_LOOK and not PET0 <= i < PET0 + PETS_CELLS and not POLICE0 <= i < POLICE0 + police:
            assert not a.any(), f"cell {i} should be empty"
            continue
        assert a.any(), f"empty cell {i}"
        used = np.where(a.any(axis=1))[0]
        if walking:
            tallest = max(tallest, used[-1] + 1 - used[0])
        bottom = used[-1] + 1
        assert abs(bottom - FEET) <= 1, f"cell {i} feet {bottom}"
        assert not (a[0].any() or a[-1].any() or a[:, 0].any() or a[:, -1].any()), f"cell {i} touches a border"
        opaque = cell[a >= 200][:, :3].astype(int)
        left = (np.abs(opaque[:, None, :] - markers[None]) <= 12).all(axis=2).any()
        assert not left or PET0 <= i < PET0 + PETS_CELLS, f"cell {i} has a marker colour"
    assert tallest == FEET, f"tallest figure {tallest}"
    idle = {cells[look * DIRS * STEPS].tobytes() for look in range(LOOKS)}
    assert len(idle) == LOOKS, f"only {len(idle)} different looks"
    assert LOOKS_OUT.read_bytes() == looks_module(), "looks.mjs is stale"
    assert data == render()[0], "people.png is stale"
    print("check ok")


if __name__ == "__main__":
    check() if "--check" in sys.argv else build()
