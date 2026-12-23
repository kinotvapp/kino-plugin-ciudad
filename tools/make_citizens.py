"""Build tools/sheets/people.png and people-dye.png: the photographed persons the citizens are, each drawn once and dyed on
the GPU in every look's colours, the police, and the dogs and cats; and game/looks.mjs: what each look wears, its colours
and where its cells are.

Two sheets of one layout: on top 21 cols of 112x112 cells, cell i = row * 21 + col; under them the pieces of the
neighbours in parts, packed. A pixel on screen is (premultiplied)
  people.png  + 1.6 * (w.r * skin + w.g * hair or cap + w.b * top + (1 - w.a) * 2 * bottom),  w = people-dye.png
with the colours of the look in DYES (looks.mjs). A very light colour (white, yellow) is shaded deeper: its alpha in DYES is
an exponent on the light (lit()). people.png holds what is not dyed (eyes, mouth, shoes, belts) and the
figure's alpha; people-dye.png how much of each colour the pixel shows, the shading included (the fourth in the upper half
of alpha, so a decoder that premultiplies loses nothing).
  Every look is drawn in three layers of pieces, legs, torso and head, any of one with any of the others of its sex (PARTS,
    WEAR, HEAD_PIECE, HEAD_AT in looks.mjs; art and cutting: citizen_parts.py, tools/citizens/parts).
  Police, from 0: each drawing once, his then hers (POLICE, UNIFORMS in looks.mjs); "stop" is the punch, the arm held
    out. Art: tools/citizens/real/police-man.png and police-woman.png (the same 7x5), already in uniform: only their skin
    is dyed. The flag, the words, the crest and the cap badges the drawings came with were painted out of the files: the
    police here is of no real force.
  Dogs and cats, from 52: seventeen cells a coat (PETS and PET_POSES in looks.mjs), ready in people.png, their dye empty.
    Art: tools/props/dog-walk.png and cat-walk.png (4x4 on a green screen, seen from above: eight side frames facing right,
    four front, four back) for walking and standing (a standing animal is one of its walking frames); dog-sheet.png and
    cat-sheet.png (the older 4x3 sheets) for sitting, front and side, their tone matched to the walking art. A golden dog and
    an orange cat, recoloured by coat.
Art of the police: tools/citizens/real (7x5: stand, step, other step, guard, punch, hurt, down x s, se, e, ne, n). The
drawings there of the persons the citizens once were only give the police their scale.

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

import citizen_parts as parts_
from citizen_parts import BODIES

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tools" / "citizens" / "real"
OUT = ROOT / "tools" / "sheets" / "people.png"
DYE_OUT = ROOT / "tools" / "sheets" / "people-dye.png"
LOOKS_OUT = ROOT / "game" / "looks.mjs"
CELL, COLS, FEET = 112, 21, 105
ADULT = 98  # px of a standing adult in their cell, on the average of all of them
LOOKS, DIRS, STEPS = 60, 5, 2
MAX_BYTES = 5_000_000  # the two files together
DYE_UNIT = 1.6  # a dye byte of 255: the pixel shows this much of the colour (a lit skin shows more than its tone)
MAX_SIDE = 4096  # what Android GPUs take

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
PET_WALK = {kind: ROOT / "tools" / "props" / f"{kind}-walk.png" for kind in PET_ART}
PET_HEIGHT = {"dog": 68, "cat": 58}  # px of the old sheet's standing front figure: the scale of the sitting cells
PET_LENGTH = {"dog": 96, "cat": 78}  # px of the walking side view, nose to tail: the scale of all the walking views
# The cycle of each view as (row, column) of the walking sheet, side, front, back. The side rows hold much the same half of
# a gait twice; in this order both near paws go forward and come back without a jump. The fifth drawing (legs under the
# body) opens the cycle and is the standing one; the first, a paw in the air, is left out.
CYCLES = (((1, 0), (0, 1), (0, 2), (0, 3), (1, 3), (1, 2), (1, 1)), ((2, 0), (2, 1), (2, 2), (2, 3)),
          ((3, 0), (3, 1), (3, 2), (3, 3)))
STANDS = (0, 1, 1)  # the standing frame of each view's cycle: legs under the body
SIT_FIGURES = (3, 7)  # of the old sheets: sitting, front and side
PET_CELLS = sum(map(len, CYCLES)) + len(SIT_FIGURES)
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
# in the cell for all the frames of a view, on the body rather than the legs, so they do not swim as the legs move.
SPOTS = {
    "dog": (((.34, .2, .24, .1), (.72, .38, .22, .09), (.35, .78, .2, .08)),
            ((.3, .24, .13, .2), (.55, .48, .12, .2), (.84, .34, .1, .2), (.05, .48, .08, .2)),
            ((.3, .42, .24, .1), (.72, .6, .2, .09), (.7, .14, .2, .07))),
    "cat": (((.36, .26, .24, .09), (.68, .44, .24, .09), (.34, .8, .22, .07)),
            ((.33, .38, .1, .18), (.55, .5, .12, .2), (.82, .24, .08, .18), (.04, .66, .07, .16)),
            ((.34, .36, .24, .09), (.68, .54, .22, .09), (.66, .16, .18, .07))),
}
SIT_SPOTS = {  # the same for the sitting figures (front, side), in the box of the old standing one
    "dog": (((.3, .1, .2, .14), (.72, .5, .2, .13), (.3, .7, .14, .1)),
            ((.87, .1, .1, .14), (.4, .4, .17, .18), (.08, .55, .1, .14), (.66, .7, .07, .1))),
    "cat": (((.34, .28, .2, .13), (.76, .56, .2, .14), (.3, .76, .16, .09)),
            ((.82, .27, .1, .15), (.45, .5, .15, .18), (.2, .62, .12, .15), (.04, .2, .08, .2))),
}
# The siamese's face and ears, tail and paws: (x, y, rx, ry), walking in the px of a cell of cat-walk.png (side, front,
# back), sitting in the px of cat-sheet.png.
POINTS = (((250, 116, 36, 34), (34, 150, 44, 30), (101, 216, 34, 22), (172, 220, 40, 20), (230, 222, 46, 18)),
          ((155, 212, 38, 40), (153, 34, 24, 34), (148, 270, 36, 22)),
          ((155, 36, 36, 32), (158, 250, 22, 52)))
SIT_POINTS = (((1092, 80, 33, 34), (1010, 222, 32, 26)), ((1172, 370, 34, 36), (998, 512, 50, 26)))
# The police on duty.
VEST_KEEP, VEST_LIGHT = 0.8, 0.92  # the vest's saturation and light: hi-vis cloth in daylight, not neon
POLICE0 = 0  # the police are the first cells; everybody else of LOOKS is drawn in parts
PET0 = POLICE0 + 2 * 26  # an officer of each sex: standing, step, stop, guard and hurt from 5 views (the punch is the stop), down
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


def lightness(colour):
    """How near white (0..1): white keeps its folds, its darker parts darker than the marker's own shade would leave them."""
    return np.clip((colour @ np.array([0.299, 0.587, 0.114]) - 190) / 40, 0, 1)


def shaded(v, ref, colour):
    """colour under the light the marker was under."""
    light = lightness(colour)
    t = (v / ref)[..., None]
    t = np.where(t < 1, t ** (1 + 0.8 * light), t)
    colour = colour * (1 - 0.05 * light)
    return np.clip(np.where(t <= 1, colour * t, colour + (255 - colour) * (t - 1) * 0.4), 0, 255)


def dressed(name, row, col, skin, hair, top, bottom, cap=None, keep=0.8):
    """The figure (RGBA image) in these colours. cap: the cap's, where the person wears one."""
    rows_, ref, middle = person(name)
    f = rows_[row][col]
    out = recoloured(f, ref, middle, skin, hair, top, bottom, cap, keep)
    return Image.fromarray(np.dstack([np.clip(out, 0, 255), f["alpha"]]).round().astype(np.uint8))


def recoloured(f, ref, middle, skin, hair, top, bottom, cap=None, keep=0.8, hair_keep=0.85):
    """The colours of a figure (its masks, see person()) dyed in these."""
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
    red = shaded(v, ref["red"], muted(hair, hair_keep))
    if cap:
        # hair and moustache are darker than the cap or well under its top
        at = np.where((f["red"] > 0.9).any(axis=1))[0]
        under = ramp(np.arange(len(v)) - (at[0] if len(at) else 0), 0.085 * f["tall"], 0.115 * f["tall"])[:, None]
        worn = ramp(v, 0.5 * ref["red"], 0.66 * ref["red"]) * (1 - under)
        red = red + worn[..., None] * (shaded(v, ref["red"], muted(cap, keep)) - red)
    lay(f["red"], red)
    return out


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


def premultiplied(cells):
    a = np.stack([np.asarray(c) for c in cells]).astype(np.float32)
    a[..., :3] *= a[..., 3:] / 255
    return a


def colour_of(name, k, tone):
    """(colour, lightness): what dye k of a look puts on the GPU (DYES in looks.mjs)."""
    if k == 0:
        return np.array(SKIN_PHOTO[SKIN.index(tone)], float), 0.0
    colour = muted(tone, 0.85 if k == 1 and PERSONS[name][2] != "cap" else 0.8)
    light = float(lightness(colour))
    return colour * (1 - 0.05 * light), light


def fit(render, choices_, colours, used):
    """(detail rgb, w per dye): for each dye the line c = a + w * colour that comes nearest, pixel by pixel, to the
    recolouring over its tones, weighted by how many looks wear each. The light colours are left out of it: the renderer
    shades them from the same w (lit()). render(tones) -> premultiplied cells."""
    plain = [[t for t in options if colours[k] is None or not colours[k](t)[1]] for k, options in enumerate(choices_)]
    ref = tuple(c[0] for c in plain)
    base = render(*ref)
    detail = base[..., :3].copy()
    weights = []
    for k, options in enumerate(plain):
        if colours[k] is None:
            weights.append(np.zeros(base.shape[:-1], np.float32))
            continue
        n = np.array([used[k].count(t) + 0.02 for t in options])
        n /= n.sum()
        c = np.array([colours[k](t)[0] for t in options], np.float32)
        c_mean = (n[:, None] * c).sum(axis=0).astype(np.float32)
        out = [base[..., :3] if t == ref[k] else render(*ref[:k], t, *ref[k + 1:])[..., :3] for t in options]
        mean = sum(float(m) * o for m, o in zip(n, out))
        over = sum(float(m) * ((o - mean) * (cj - c_mean)).sum(axis=-1) for m, o, cj in zip(n, out, c))
        w = np.clip(over / float((n[:, None] * (c - c_mean) ** 2).sum()), 0, DYE_UNIT)
        w[w < 0.02] = 0
        detail += mean - base[..., :3] - w[..., None] * c_mean
        weights.append(w)
    return np.clip(detail, 0, base[..., 3:]), np.stack(weights, axis=-1), base[..., 3]


def packed(detail, w, alpha):
    """The two sheets' pixels of fitted cells: detail straight, as PNG keeps it, and the dye."""
    d, w = straight(detail, w, alpha)
    return d.reshape(-1, CELL, 4), w.reshape(-1, CELL, 4)


def straight(detail, w, alpha):
    """The two sheets' pixels of anything fitted."""
    a = np.round(alpha).astype(np.uint8)
    c = np.where(a[..., None] > 0, detail * 255 / np.maximum(alpha, 1)[..., None], 0)
    c = np.clip(np.round(c), 0, 255).astype(np.uint8)
    dye = np.clip(np.round(w * 255 / DYE_UNIT), 0, 255)
    dye[..., 3] = 255 - np.round(dye[..., 3] / 2)
    return np.concatenate([c, a[..., None]], axis=-1), dye.astype(np.uint8)


def body_name(look):
    """The body in parts a look is drawn with, or None."""
    return next((name for name, b in BODIES.items() if b["sex"] == sex_of(look)), None)


@lru_cache(None)
def cut(body):
    """The pieces of a body (citizen_parts.py)."""
    return parts_.Cut(BODIES[body], classes, bleed).pieces()


@lru_cache(None)
def wardrobe():
    """[per look: (legs set, torso set, head)]: what its record says of it, the sets that fit shared out in turn (BODIES)."""
    out, turn = [], {}

    def share(key, options):
        turn[key] = turn.get(key, -1) + 1
        return options[turn[key] % len(options)]

    for look, name in enumerate(persons()):
        body = body_name(look)
        b = BODIES[body]
        _, outfit, head = PERSONS[name]
        legs = share((body, "legs", outfit), b["legs"][outfit])
        torso = share((body, "torso"), b["torso"].get(outfit, range(len(b["sets"]))))
        if head != "cap" and NAMES[choices()[look][1]] == "grey":
            top = b["grey"]
        else:
            top = share((body, "head", head), b["head"][head])
        out.append((legs, torso, top))
    return out


def set_choices(body, layer, n):
    """The tones of each dye of a set of pieces (None: a dye it has none of)."""
    b = BODIES[body]
    hair = TOP if n in b["caps"] else HAIR
    dress = layer == "legs" and n == len(b["sets"])
    return (SKIN, hair if layer == "head" else [None], TOP if layer == "torso" or dress else [None],
            BOTTOM if layer == "legs" and not dress else [None])


def small(a):
    """Premultiplied, each SS x SS px into one."""
    k = parts_.SS
    h, w = a.shape[0] // k, a.shape[1] // k
    return a.reshape(h, k, w, k, 4).mean(axis=(1, 3))


@lru_cache(None)
def part_set(body, layer, n):
    """A set of pieces fitted: ([(people, dye) of each piece, RGBA], [their (dx, dy) in the cell], render), render(skin, hair,
    top, bottom) giving the recolouring of the pieces, premultiplied, one list of px after another, as the pieces are trimmed."""
    figures = cut(body)[layer][n]
    k = parts_.SS
    boxes, index, chosen, start = [], [], {key: [] for key in ("c", "alpha", "top", "bottom", "red", "skin", "v")}, 0
    for f in figures:
        seen = f["alpha"] > 0
        ys, xs = np.where(seen)
        small = np.bincount((ys // k) * (seen.shape[1] // k) + xs // k, weights=f["alpha"][seen],
                            minlength=seen.size // (k * k)).reshape(seen.shape[0] // k, -1) / (k * k)
        sy, sx = np.where(small >= 8)
        x0, y0, x1, y1 = sx.min() - 2, sy.min() - 2, sx.max() + 3, sy.max() + 3  # may start before the figure
        boxes.append((int(x0), int(y0), int(x1), int(y1)))
        u, v = xs // k - x0, ys // k - y0
        inside = (u >= 0) & (v >= 0) & (u < x1 - x0) & (v < y1 - y0)
        index.append(start + v[inside] * (x1 - x0) + u[inside])
        for key in chosen:
            chosen[key].append(f[key][seen][inside])
        start += (x1 - x0) * (y1 - y0)
    flat = {key: np.concatenate(x) for key, x in chosen.items()}
    flat["vest"] = None
    index, total = np.concatenate(index), start

    values = {key: flat["v"][(flat[key] > 0.9) & (flat["alpha"] >= 128)] for key in ("top", "bottom", "red")}
    ref = {key: float(np.percentile(x, 80)) if len(x) else 1 for key, x in values.items()}
    sk = flat["c"][(flat["skin"] > 0.9) & (flat["alpha"] >= 128)]
    sk = sk[sk[:, 0] > sk[:, 2] * 1.15]
    middle = np.median(ycc(sk), axis=0) if len(sk) else np.array([150.0, -20.0, 30.0])
    cap = layer == "head" and n in BODIES[body]["caps"]

    @lru_cache(None)
    def render(skin, hair, top, bottom):
        c = recoloured(flat, ref, middle, skin, hair or HAIR[0], top or TOP[0], bottom or BOTTOM[0],
                       hair_keep=0.8 if cap else 0.85)
        c = np.clip(c, 0, 255) * flat["alpha"][:, None] / 255
        out = np.stack([np.bincount(index, weights=x, minlength=total) for x in (*c.T, flat["alpha"])], axis=-1) / (k * k)
        out[out[:, 3] < 8] = 0
        return out.astype(np.float32)

    part = ("legs", "torso", "head").index(layer)
    looks = [look for look, w in enumerate(wardrobe()) if body_name(look) == body and w[part] == n]
    options = set_choices(body, layer, n)
    used = [[choices()[look][j] for look in looks] for j in range(4)]
    person_of = "man-cap" if cap else "man-pants"  # colour_of() asks whose hair or cap it is
    colours = [None if options[j] == [None] else (lambda t, j=j: colour_of(person_of, j, t)) for j in range(4)]
    d, w = straight(*fit(lambda *t: render(*t)[None], options, colours, used))
    pieces, at, start = [], [], 0
    for f, (x0, y0, x1, y1) in zip(figures, boxes):
        end = start + (x1 - x0) * (y1 - y0)
        shape = (y1 - y0, x1 - x0, 4)
        pieces.append((d[0, start:end].reshape(shape), w[0, start:end].reshape(shape)))
        at.append((int(f["at"][0] + x0), int(f["at"][1] + y0)))
        start = end

    def recolouring(*tones):
        """render()'s list cut into the pieces."""
        out, start = render(*tones), 0
        for d_, _ in pieces:
            yield out[start:start + d_.shape[0] * d_.shape[1]].reshape(d_.shape)
            start += d_.shape[0] * d_.shape[1]

    return pieces, at, recolouring


def all_sets():
    """(body, layer, set) in the order of PARTS: of each body its legs, torsos and heads."""
    for body, b in BODIES.items():
        for layer, count_ in (("legs", parts_.legs_sets(b)), ("torso", len(b["sets"])), ("head", b["head_count"])):
            for n in range(count_):
                yield body, layer, n


@lru_cache(None)
def packing():
    """(PARTS as rows of x, y, w, h, dx, dy; {(body, layer, set): its first piece}; the sheet's height): the drawings in
    shelves under the cells, the tallest first. A head's 61 pieces point at its eleven drawings, each moved as its pose."""
    firsts, sizes, rows_ = {}, [], []  # rows_: (drawing, dx, dy) of each piece
    for key in all_sets():
        pieces, offsets, _ = part_set(*key)
        firsts[key] = len(rows_)
        drawn = len(sizes)
        sizes += [(p[0].shape[1], p[0].shape[0]) for p in pieces]
        if key[1] == "head":
            for n, (mx, my) in cut(key[0])["moves"][key[2]]:
                rows_.append((drawn + n, offsets[n][0] + mx, offsets[n][1] + my))
        else:
            rows_ += [(drawn + i, *at) for i, at in enumerate(offsets)]
    shelves, place = [], {}  # a shelf: [y, height, filled width]
    bottom = rows() * CELL
    for i in sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0], i)):
        w, h = sizes[i]
        shelf = next((s for s in shelves if s[1] >= h and s[2] + w <= COLS * CELL), None)
        if shelf is None:
            shelf = [bottom, h, 0]
            shelves.append(shelf)
            bottom += h
        place[i] = (shelf[2], shelf[0])
        shelf[2] += w
    out = [(*place[i], *sizes[i], dx, dy) for i, dx, dy in rows_]
    return out, firsts, bottom


def wear(look):
    """WEAR[look]: the first piece of its legs, torso and head."""
    w, body = wardrobe()[look], body_name(look)
    return tuple(packing()[1][body, layer, n] for layer, n in zip(("legs", "torso", "head"), w))


def size():
    """The sheets' (width, height)."""
    return COLS * CELL, packing()[2]


@lru_cache(None)
def police_art():
    """(cells, layout): the officers' cells, each drawing once, fitted (detail, w, alpha), and layout[sex] = {"duty": [30],
    "fight": [16]} of cell numbers."""
    parts, layout, n = [], {}, POLICE0
    for sex, name in (("m", "police-man"), ("f", "police-woman")):
        skins = sorted({skin for s_, skin in officers()[1] if s_ == sex})

        @lru_cache(None)
        def render(skin, *_):
            at = lambda row, col: shrunk(name, row, col, skin, HAIR[0], TOP[0], BOTTOM[0])  # no marker to take the last three
            stand = [at(d, 0) for d in range(DIRS)]
            cells = [walking(f) for f in stand] + [walking(at(d, 1)) for d in range(DIRS)]
            cells += [fighting(at(d, 4), stand[d]) for d in range(DIRS)]
            cells += [fighting(at(d, pose), stand[d]) for d in range(DIRS) for pose in (3, 4, 5)]
            return premultiplied([*cells, lying(at(2, 6))])

        every = render(skins[0])
        first = {}
        for i, cell in enumerate(every):
            first.setdefault(cell.tobytes(), i)
        own = sorted(first.values())
        number = [n + own.index(first[c.tobytes()]) for c in every]
        colours = [lambda t, n=name: colour_of(n, 0, t), None, None, None]
        parts.append(fit(lambda *t: render(*t)[own], (skins, [None], [None], [None]), colours, [skins, [], [], []]))
        layout[sex] = {"duty": number[:15] * MOODS2, "fight": number[15:]}  # an angry officer is drawn the same
        n += len(own)
    assert n == PET0, f"{n - POLICE0} police cells"
    return [np.concatenate(x) for x in zip(*parts)], layout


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


def keyed(a):
    """A piece of the green screen (RGB) as RGBA: hard alpha, one px off the edge, where the screen bleeds into the fur,
    and no green cast left."""
    c = a.astype(int)
    seen = ~grown(c[..., 1] - np.maximum(c[..., 0], c[..., 2]) > 45, 1)
    c[..., 1] = np.minimum(c[..., 1], np.round(0.65 * c[..., 0] + 0.35 * c[..., 2]).astype(int))
    return np.where(seen[..., None], np.dstack([c, np.full(seen.shape, 255)]), 0).astype(np.uint8)


def walk_figures(path):
    """{(row, column): the figure in its whole cell of the 4x4 sheet, RGBA}."""
    art = np.array(Image.open(path).convert("RGB"))
    step = art.shape[0] / 4
    side = int(step)
    return {(r, c): keyed(art[round(r * step):round(r * step) + side, round(c * step):round(c * step) + side])
            for r in range(4) for c in range(4)}


def aligned(frames, stand):
    """The frames of a view moved the few px that lay their upper bodies on the standing one's: back, head and collar."""
    rows_ = np.where((frames[stand][..., 3] > 0).any(axis=1))[0]
    half = (rows_[0] + rows_[-1]) // 2
    want = frames[stand][:half, :, 3] > 0
    out = []
    for f in frames:
        shifts = ((dx, dy) for dy in range(-5, 6) for dx in range(-5, 6))
        dx, dy = min(shifts, key=lambda s: (int((want ^ (np.roll(f[..., 3], s[::-1], (0, 1))[:half] > 0)).sum()), abs(s[0]) + abs(s[1])))
        out.append(np.roll(f, (dy, dx), (0, 1)))
    return out


def walk_views(kind):
    """The cycles of the three views, side, front, back: (frames RGBA in the sheet's cell, one box of them all), and the
    scale that makes the side view PET_LENGTH long."""
    art = walk_figures(PET_WALK[kind])
    views = []
    for cycle, stand in zip(CYCLES, STANDS):
        frames = aligned([art[at] for at in cycle], stand)
        boxes = np.array([Image.fromarray(f).getbbox() for f in frames])
        views.append((frames, (*boxes[:, :2].min(axis=0).tolist(), *boxes[:, 2:].max(axis=0).tolist())))
    left, _, right, _ = views[0][1]
    return views, PET_LENGTH[kind] / (right - left)


def furs(figures):
    """The fur pixels of some figures, RGB."""
    return np.concatenate([a[..., :3][(a[..., 3] > 0) & (furred(a) == 1)] for a in figures])


def sitting(a, gain):
    """A sitting figure of the old sheets, as the walking art has the animal: the cat's blue collar painted out with what is
    round it, the fur in the new tone."""
    blue = (a[..., 2].astype(int) > a[..., 0].astype(int) + 8) & (a[..., 3] > 0)
    if blue.sum() > 200:  # a collar, not a speck
        blue = grown(blue, 2) & (a[..., 3] > 0)
        a = a.copy()
        a[..., :3] = np.where(blue[..., None], np.round(bleed(a[..., :3].astype(float), ~blue & (a[..., 3] > 0), 30)), a[..., :3])
    out = a.copy()
    out[..., :3] = np.round(np.clip(a[..., :3] * (1 + furred(a)[..., None] * (gain - 1)), 0, 255))
    return out


def marked(kind, name, a, x, y, box, spots, points):
    """Where the coat's marks are on a figure, or None. x, y: its px in the art; box: (x, y, w, h) the spots are laid in."""
    if name == "spotted":
        bx, by, bw, bh = box
        u, w = (x - bx) / bw, (y - by) / bh
        return ellipses(u + 0.025 * np.sin(17 * w + 5 * u), w + 0.018 * np.sin(13 * u + 2), spots)  # ragged, not dots
    if name == "siamese":
        return ellipses(x, y, points)
    return None


def pet_cells(kind):
    """{coat: PET_CELLS cells}: the walking frames of the side, front and back views, then sitting front and side. The frames
    of a view are cut with one box, at one scale, and put at one place: the body stays still as the legs move."""
    views, k = walk_views(kind)
    old = pet_figures(PET_ART[kind])
    k_old = PET_HEIGHT[kind] / old[0][0].shape[0]
    new = furs([f for frames, _ in views for f in frames])
    gain = new.mean(axis=0) / furs([a for a, _ in old]).mean(axis=0)
    sits = [(sitting(old[i][0], gain), old[i][1]) for i in SIT_FIGURES]
    span = np.percentile(np.concatenate([new, furs([a for a, _ in sits])]) @ np.array([0.299, 0.587, 0.114]), (3, 97))
    out = {name: [] for name in PET_COATS[kind]}

    def put(figure, size, at):
        g = Image.fromarray(figure).resize(size, Image.LANCZOS)
        g = np.array(g)
        g[g[:, :, 3] < 8] = 0
        cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
        cell.alpha_composite(Image.fromarray(g), at)
        return cell

    for v, (frames, (left, top, right, bottom)) in enumerate(views):
        size = round((right - left) * k), round((bottom - top) * k)
        assert size[0] <= CELL - 2 and size[1] <= PET_FEET - 1, f"{kind} view {v} does not fit: {size}"
        at = (CELL - size[0]) // 2, PET_FEET - size[1]
        stand = Image.fromarray(frames[STANDS[v]]).getbbox()
        box = stand[0], stand[1], stand[2] - stand[0], stand[3] - stand[1]
        for a in frames:
            a = a[top:bottom, left:right]
            y, x = np.mgrid[top:bottom, left:right].astype(float)
            for name, ramps in PET_COATS[kind].items():
                marks = marked(kind, name, a, x, y, box, SPOTS[kind][(1, 0, 2)[v]], POINTS[v] if kind == "cat" else ())
                out[name].append(put(a if ramps is None else coat(a, ramps, span, marks, name in WHITE_STAYS), size, at))
    for n, (a, (sx, sy)) in enumerate(sits):
        stand, (ox, oy) = old[n * 4]
        y, x = np.mgrid[:a.shape[0], :a.shape[1]].astype(float)
        x, y = x + sx, y + sy
        # the standing figure's box, its left and feet on this one's
        box = sx, sy + a.shape[0] - stand.shape[0], stand.shape[1], stand.shape[0]
        size = round(a.shape[1] * k_old), round(a.shape[0] * k_old)
        assert size[0] <= CELL - 2 and size[1] <= PET_FEET - 1, f"{kind} sit {n} does not fit: {size}"
        for name, ramps in PET_COATS[kind].items():
            marks = marked(kind, name, a, x, y, box, SIT_SPOTS[kind][n], SIT_POINTS[n] if kind == "cat" else ())
            if name == "siamese":  # the paws are the foot of the figure
                marks = np.maximum(marks, np.clip((y - sy - a.shape[0] * 0.86) / 8, 0, 1))
            out[name].append(put(a if ramps is None else coat(a, ramps, span, marks, name in WHITE_STAYS), size,
                                 ((CELL - size[0]) // 2, PET_FEET - size[1])))
    return out


def pet_first():
    """{kind: {coat: its first cell}}."""
    out, n = {}, PET0
    for kind, coats in PET_COATS.items():
        out[kind] = {}
        for name in coats:
            out[kind][name] = n
            n += PET_CELLS
    return out


@lru_cache(None)
def choices():
    """(skin, hair or cap, top, bottom) of every look: the one draw behind DYES and looks.mjs."""
    rng, out = random.Random(7), []
    for look in range(LOOKS):
        skin, hair, top, bottom = (rng.choice(p) for p in (SKIN, HAIR, TOP, BOTTOM))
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


def count():
    """Cells in use: the pets are the last."""
    return PET0 + sum(len(c) for c in PET_COATS.values()) * PET_CELLS


def rows():
    return (count() + COLS - 1) // COLS


def dyes():
    """The colour table, four colours a row, RGBA (the alpha the lightness): the looks, then the uniforms (skin alone)."""
    def entry(name, k, tone):
        colour, light = colour_of(name, k, tone)
        return [*colour, light * 255]

    out = [[entry(name, k, tone) for k, tone in enumerate(choices()[look])] for look, name in enumerate(persons())]
    out += [[entry("police-man", 0, skin), *np.zeros((3, 4))] for _, skin in officers()[1]]
    return np.round(np.array(out)).astype(np.uint8)


def looks_module():
    lines = ["// Written by tools/make_citizens.py: what each look of the neighbours wears. A dress is all of the colour `top`."]
    lines.append("export const LOOKS = [")
    for look, (colours, name) in enumerate(zip(choices(), persons())):
        sex, outfit, head = PERSONS[name]
        skin, hair, top, bottom = (NAMES[c] for c in colours)
        lines.append(f'  {{ sex: "{sex}", outfit: "{outfit}", head: "{head}", skin: "{skin}", {"cap" if head == "cap" else "hair"}: "{hair}", '
                     f'top: "{top}", bottom: "{bottom}" }},')
    lens = [len(c) for c in CYCLES]
    firsts = [0, lens[0], lens[0] + lens[1]]
    lines += ["];", "// Dogs and cats, facing right in the side view. PET_POSES: within a coat's cells, the walking cycle of each view",
              "// (side, front, back) as first and count, its standing cell, and the sitting cells (front, side).",
              "export const PET_POSES = { " + f"walk: {[list(x) for x in zip(firsts, lens)]}, stand: {[f + s for f, s in zip(firsts, STANDS)]}, "
              f"sit: {[sum(lens), sum(lens) + 1]}, cells: {PET_CELLS}" + " };",
              "// The first cell of each coat.", "export const PETS = {"]
    lines += [f"  {kind}: {{ " + ", ".join(f"{name}: {first}" for name, first in coats.items()) + " }," for kind, coats in pet_first().items()]
    of, uniforms = officers()
    _, layout = police_art()
    lines += ["};", "// The sheets' cells (people.png and people-dye.png): PEOPLE_CELL px each, PEOPLE_COLS to a row.",
              f"export const PEOPLE_CELL = {CELL}, PEOPLE_COLS = {COLS}, PEOPLE_ROWS = {rows()};",
              "// The sheets' size in px: the cells on top, the pieces under them.",
              "export const PEOPLE_W = {}, PEOPLE_H = {};".format(*size()),
              "// Kept for who is not in WEAR: nobody now, every look is drawn in parts.",
              "export const BODY = [" + ", ".join(["0"] * LOOKS) + "];",
              "// The police on duty (only what the officers of homes.json wear): a look's uniform, and each uniform's cells and dye row.",
              "// duty[mood * 15 + pose * 5 + d]: mood 0 calm, 1 angry; pose 0 standing, 1 step, 2 stop; d = s, se, e, ne, n.",
              "// fight[d * 3 + pose] with pose guard, punch, hurt; fight[15] down.",
              "export const POLICE = {" + ", ".join(f"{look}: {u}" for look, u in of.items()) + "};",
              "export const UNIFORMS = ["]
    lines += [f"  {{ dye: {LOOKS + u}, duty: {layout[sex]['duty']}, fight: {layout[sex]['fight']} }}," for u, (sex, _) in enumerate(uniforms)]
    lines += ["];", "// The colours the sheets are dyed with, a row a look then a uniform: skin, hair or cap, top, bottom, as RGBA (A: lightness).",
              "export const DYES = new Uint8Array(["]
    lines += ["  " + ", ".join(str(v) for v in row.ravel()) + "," for row in dyes()]
    table = packing()[0]
    lines += ["]);", "// The neighbours in parts: six numbers a piece, x, y, w, h in the sheets' px and dx, dy, where that rect's top left is in",
              "// the PEOPLE_CELL square of the person. A set of a garment has 61 pieces: d * 8 + step walking (d = s, se, e, ne, n),",
              "// 40 + d standing, 45 + d * 3 + k with k guard, punch, hurt, 60 down. Drawn legs, torso, head; only with the fists up",
              "// (guard and punch, d 0..2) legs, head, torso. Mirrored, dx is PEOPLE_CELL - dx - w.",
              "export const PARTS = new Int16Array(["]
    lines += ["  " + ", ".join(str(v) for row in table[i:i + 4] for v in row) + "," for i in range(0, len(table), 4)]
    lines += ["]);", "// Which of a head's pieces each pose uses (its own: many point at one drawing) and a move of it, already in dx, dy.",
              "export const HEAD_PIECE = [" + ", ".join(map(str, parts_.HEAD_PIECE)) + "];",
              "export const HEAD_AT = [" + ", ".join(["0"] * 2 * parts_.POSES) + "];",
              "// Per look, the first piece (PARTS / 6) of its legs, torso and head.",
              "export const WEAR = [" + ", ".join(str(list(wear(k))) for k in range(LOOKS)) + "];"]
    return "\n".join([*lines, ""]).encode()


@lru_cache(None)
def sheets():
    """(people, dye) as RGBA arrays."""
    width, height = size()
    people = np.zeros((height, width, 4), np.uint8)
    dye = np.zeros_like(people)
    dye[..., 3] = 255

    def put(first, fitted_):
        d, w = packed(*fitted_)
        for i in range(len(d) // CELL):
            x0, y0, x1, y1 = cell_box(first + i)
            people[y0:y1, x0:x1], dye[y0:y1, x0:x1] = d[i * CELL:(i + 1) * CELL], w[i * CELL:(i + 1) * CELL]

    put(POLICE0, police_art()[0])
    for kind, coats in pet_first().items():
        for name, cells in pet_cells(kind).items():
            cells = premultiplied(cells)
            put(coats[name], (cells[..., :3], np.zeros(cells.shape, np.float32), cells[..., 3]))
    table, firsts, _ = packing()
    for key in all_sets():
        for i, (d, w) in enumerate(part_set(*key)[0]):
            first = firsts[key]
            x, y, w_, h = table[first + ([n for n, _ in cut(key[0])["moves"][key[2]]].index(i) if key[1] == "head" else i)][:4]
            people[y:y + h, x:x + w_], dye[y:y + h, x:x + w_] = d, w
    return people, dye


def rebuilt(cell, row):
    """What the shader makes of a cell dyed with a row of DYES, premultiplied: its lit()."""
    return dyed(cell_box(cell), row)


def dyed(box, row):
    """rebuilt() of any rect of the sheets."""
    people, dye = sheets()
    x0, y0, x1, y1 = box
    a = people[y0:y1, x0:x1].astype(float)
    w = dye[y0:y1, x0:x1].astype(float) / 255
    w[..., 3] = (1 - w[..., 3]) * 2
    d = np.round(a[..., :3] * a[..., 3:] / 255)
    table = dyes()[row].astype(float)
    light = np.clip((DYE_UNIT * w.sum(axis=-1) * 255 + d.min(axis=-1)) / np.maximum(a[..., 3], 1), 0.001, 1)
    c = d + DYE_UNIT * np.einsum("hwk,kc->hwc", w * light[..., None] ** (0.8 * table[:, 3] / 255), table[:, :3])
    return np.minimum(c, a[..., 3:])


def composed(look, pose, mirror=False):
    """A look drawn in parts in a pose (0..60), as the game lays it: premultiplied, in a square of the cell and a margin of
    parts_.MARGIN px."""
    table, m = packing()[0], parts_.MARGIN
    out = np.zeros((CELL + 2 * m, CELL + 2 * m, 4))
    legs, torso, head = wear(look)
    layers = [legs + pose, torso + pose, head + parts_.HEAD_PIECE[pose]]
    if parts_.head_under(pose):
        layers[1:] = layers[:0:-1]
    for piece in layers:
        x, y, w, h, left, dy = table[piece]
        c = dyed((x, y, x + w, y + h), look)
        a = np.concatenate([c, sheets()[0][y:y + h, x:x + w, 3:].astype(float)], axis=-1)
        if mirror:
            a, left = a[:, ::-1], CELL - left - w
        at = out[dy + m:dy + m + h, left + m:left + m + w]
        at[:] = a + at * (1 - a[..., 3:] / 255)
    return out


def differences():
    """{(row of DYES, cell): mean difference, of 255, between the dyed cell and the recolouring over its seen pixels}."""
    out = {}

    def compare(row, cell, want):
        seen = want[..., 3] > 0
        out[row, cell] = float(np.abs(rebuilt(cell, row) - want[..., :3])[seen].mean())

    for u, (sex, skin) in enumerate(officers()[1]):
        name, t = "police-man" if sex == "m" else "police-woman", police_art()[1][sex]
        for i, cell in enumerate(t["duty"][:15]):
            d, pose = i % 5, i // 5
            stand, f = (shrunk(name, d, col, skin, HAIR[0], TOP[0], BOTTOM[0]) for col in (0, (0, 1, 4)[pose]))
            compare(LOOKS + u, cell, premultiplied([walking(f) if pose < 2 else fighting(f, stand)])[0])
    return out


def part_differences():
    """differences() of the pieces each look wears: {(look, piece): mean difference}."""
    table, firsts, _ = packing()
    out = {}
    for look in range(LOOKS):
        body = body_name(look)
        for layer, n in zip(("legs", "torso", "head"), wardrobe()[look]):
            options = set_choices(body, layer, n)
            tones = [None if options[k] == [None] else choices()[look][k] for k in range(4)]
            first = firsts[body, layer, n]
            for i, want in enumerate(part_set(body, layer, n)[2](*tones)):
                # a head's drawing is found by the first pose that uses it
                piece = first + ([d for d, _ in cut(body)["moves"][n]].index(i) if layer == "head" else i)
                x, y, w, h = table[piece][:4]
                seen = want[..., 3] > 0
                out[look, piece] = float(np.abs(dyed((x, y, x + w, y + h), look) - want[..., :3])[seen].mean())
    return out


def png(a):
    out = io.BytesIO()
    Image.fromarray(a).save(out, "PNG", optimize=True)
    return out.getvalue()


def build():
    people, dye = map(png, sheets())
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(people)
    DYE_OUT.write_bytes(dye)
    LOOKS_OUT.write_bytes(looks_module())
    changed = sum(PERSONS[n][1:] != (OUTFITS[i % 4], HEADS[(i // 4) % 4]) for i, n in enumerate(persons()))
    w, h = size()
    print(f"wrote {OUT} and {DYE_OUT.name}: scale={scale():.4f} {len(people)} + {len(dye)} bytes, {(w, h)}, "
          f"{2 * w * h * 4 / 2 ** 20:.1f} MB as textures; {changed} looks changed outfit or head")


def check():
    assert OUT.exists() and DYE_OUT.exists(), f"missing {OUT} or {DYE_OUT}"
    data = OUT.read_bytes(), DYE_OUT.read_bytes()
    assert sum(map(len, data)) < MAX_BYTES, f"{[len(d) for d in data]} bytes"
    people, dye = (np.asarray(Image.open(io.BytesIO(d))) for d in data)
    assert people.shape == dye.shape == (size()[1], COLS * CELL, 4), (people.shape, dye.shape)
    assert max(people.shape[:2]) <= MAX_SIDE, people.shape
    assert len(np.unique(people[:, :, 3])) > 2, "hard alpha"
    for i in range(COLS * rows()):
        x0, y0, x1, y1 = cell_box(i)
        a = people[y0:y1, x0:x1, 3]
        if i >= count():
            assert not a.any(), f"cell {i} should be empty"
            continue
        assert a.any(), f"empty cell {i}"
        bottom = np.where((a >= 128).any(axis=1))[0][-1] + 1
        # a walking animal's lowest paw comes and goes a little above the line
        assert -(12 if i >= PET0 else 1) <= bottom - FEET <= 1, f"cell {i} feet {bottom}"
        assert not (a[0].any() or a[-1].any() or a[:, 0].any() or a[:, -1].any()), f"cell {i} touches a border"
    used = np.zeros(people.shape[:2], bool)
    used[:rows() * CELL] = True
    for x, y, w, h in sorted({tuple(row[:4]) for row in packing()[0]}):
        assert y >= rows() * CELL and x + w <= people.shape[1] and y + h <= people.shape[0], f"piece out: {x}, {y}"
        assert not used[y:y + h, x:x + w].any(), f"pieces overlap at {x}, {y}"
        used[y:y + h, x:x + w] = True
        a = people[y:y + h, x:x + w, 3]
        assert a.any() and not (a[:2].any() or a[-2:].any() or a[:, :2].any() or a[:, -2:].any()), f"piece border at {x}, {y}"
    assert not people[..., 3][~used].any(), "something between the pieces"
    idle = {composed(look, 40).tobytes() for look in range(LOOKS)}
    assert len(idle) == LOOKS, f"only {len(idle)} different looks"
    apart = differences()
    (row, cell), worst = max(apart.items(), key=lambda x: x[1])
    mean = sum(apart.values()) / len(apart)
    print(f"dyed against recoloured, of 255: mean {mean:.2f}, worst cell {worst:.2f} (dye row {row}, cell {cell})")
    assert mean < 3 and worst < 9, "the dyed cells are not the recoloured ones"
    apart = part_differences()
    (look, piece), worst = max(apart.items(), key=lambda x: x[1])
    mean = sum(apart.values()) / len(apart)
    print(f"the same of the pieces: mean {mean:.2f}, worst {worst:.2f} (look {look}, piece {piece})")
    assert mean < 3 and worst < 9, "the dyed pieces are not the recoloured ones"
    assert LOOKS_OUT.read_bytes() == looks_module(), "looks.mjs is stale"
    assert data == tuple(map(png, sheets())), "the sheets are stale"
    print("check ok")


if __name__ == "__main__":
    check() if "--check" in sys.argv else build()
