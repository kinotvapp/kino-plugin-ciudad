"""Build tools/sheets/people.png and people-dye.png: the photographed persons the citizens are, each drawn once and dyed on
the GPU in every look's colours, and the dogs and cats; and game/looks.mjs: what each look wears, its colours and where its
cells and pieces are.

Two sheets of one layout, the pieces of the neighbours in parts and of the animals, packed. A pixel on screen is (premultiplied)
  people.png  + 1.6 * (w.r * skin + w.g * hair or cap + w.b * top + (1 - w.a) * 2 * bottom),  w = people-dye.png
with the colours of the look in DYES (looks.mjs). A very light colour (white, yellow) is shaded a little deeper: its alpha
in DYES is an exponent on the light (lit()). people.png holds what is not dyed (eyes, mouth, shoes, belts) and the
figure's alpha; people-dye.png how much of each colour the pixel shows, the shading included (the fourth in the upper half
of alpha, so a decoder that premultiplies loses nothing).
  Every look is drawn in three layers of pieces, legs, torso and head, any of one with any of the others of its sex (PARTS,
    WEAR, HEAD_PIECE, HEAD_AT in looks.mjs; art and cutting: citizen_parts.py, tools/citizens/alto).
  Police: the same pieces in fixed colours, jacket (her blouse), long trousers and cap (POLICE, UNIFORMS in looks.mjs). No
    words, flags, crests or badges: the police here is of no real force.
  Dogs and cats: fifty drawings a coat (PETS, PET_POSES and PET_PARTS in looks.mjs), ready in people.png, their dye empty.
    Art and cutting: pet_parts.py, tools/props/alto, seen from the same camera in five views.

Usage: python tools/make_citizens.py          build both
       python tools/make_citizens.py --check  check both
"""
import io
import json
import random
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image

import citizen_parts as parts_
import pet_parts as pets_
from citizen_parts import BODIES

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "tools" / "sheets" / "people.png"
DYE_OUT = ROOT / "tools" / "sheets" / "people-dye.png"
LOOKS_OUT = ROOT / "game" / "looks.mjs"
CELL, COLS, FEET = 112, 21, 105
LOOKS = 60
MAX_BYTES = 6_500_000  # the two files together (the phone downloads them as WebP, half of it)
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
# The police on duty: the reflective yellow-green of their jackets (muted and dimmed: hi-vis cloth in daylight, not neon),
# the dark navy green of their long trousers and the dark green of their caps.
VEST, TROUSERS, POLICE_CAP = "#B2C556", "#1F3A36", "#1D4D2B"
VEST_KEEP = 0.8
SOFT = 0.25  # how much deeper a white is shaded
# What an officer wears of the pieces: the set of legs and of torso (his jacket, her blouse) and the head with the cap.
UNIFORM = {"man": (0, 1, 5), "woman": (0, 1, 5)}
SEED = 1  # createCitizens' default: the look of person `id` is hash(SEED, id, 10) % LOOKS
HOMES = ROOT / "game" / "assets" / "homes.json"


def hash32(seed, i, salt):
    """citizens.mjs hash()."""
    m = 0xFFFFFFFF
    h = ((seed ^ 0x9e3779b9) * 0x85ebca6b) & m
    h = ((h ^ i ^ (h >> 13)) * 0xc2b2ae35) & m
    h = ((h ^ salt ^ (h >> 16)) * 0x27d4eb2f) & m
    return h ^ (h >> 15)


def rgb(colour):
    return [int(colour[i:i + 2], 16) for i in (1, 3, 5)]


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
    """How near white (0..SOFT): white keeps its folds, its darker parts a little darker than the marker's own shade would
    leave them (deeper, and they came out as dark stripes)."""
    return SOFT * np.clip((colour @ np.array([0.299, 0.587, 0.114]) - 190) / 40, 0, 1)


def shaded(v, ref, colour):
    """colour under the light the marker was under."""
    light = lightness(colour)
    t = (v / ref)[..., None]
    t = np.where(t < 1, t ** (1 + 0.8 * light), t)
    colour = colour * (1 - 0.05 * light)
    return np.clip(np.where(t <= 1, colour * t, colour + (255 - colour) * (t - 1) * 0.4), 0, 255)


def recoloured(f, ref, middle, skin, hair, top, bottom, keep=0.8, hair_keep=0.85):
    """The colours of a figure (its masks, see citizen_parts.figure) dyed in these."""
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
    lay(f["skin"], np.clip(from_ycc(y, (want[1] + hue[..., 0] * 0.7) * k, (want[2] + hue[..., 1] * 0.7) * k), 0, 255))
    lay(f["top"], shaded(v, ref["top"], muted(top, keep)))
    lay(f["bottom"], shaded(v, ref["bottom"], muted(bottom, keep)))
    lay(f["red"], shaded(v, ref["red"], muted(hair, hair_keep)))
    return out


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
def cuts():
    """The pieces of every body (citizen_parts.py), cut side by side."""
    with ProcessPoolExecutor(min(len(BODIES), 4)) as pool:
        return dict(zip(BODIES, pool.map(parts_.cut_body, BODIES)))


def cut(body):
    return cuts()[body]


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


def skin_middle(c, skin, alpha):
    """The middle skin tone (YCbCr) of some pixels."""
    sk = c[(skin > 0.9) & (alpha >= 128)]
    sk = sk[sk[:, 0] > sk[:, 2] * 1.15]
    return np.median(ycc(sk), axis=0) if len(sk) else np.array([150.0, -20.0, 30.0])


@lru_cache(None)
def head_middle(body):
    figures = [f for row in cut(body)["head"] for f in row]
    return skin_middle(*(np.concatenate([f[k].reshape(-1, *f[k].shape[2:]) for f in figures]) for k in ("c", "skin", "alpha")))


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
    index, total = np.concatenate(index), start

    values = {key: flat["v"][(flat[key] > 0.9) & (flat["alpha"] >= 128)] for key in ("top", "bottom", "red")}
    ref = {key: float(np.percentile(x, 80)) if len(x) else 1 for key, x in values.items()}
    # one middle skin tone for every head of a body: a face under a cap stays in its shade, not lit up to the others'
    middle = head_middle(body) if layer == "head" else skin_middle(flat["c"], flat["skin"], flat["alpha"])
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


def pet_drawings():
    """(kind, coat, drawing) in the order of PET_PARTS."""
    for kind in pets_.KINDS:
        for name in pets_.COATS[kind]:
            for n in range(pets_.poses(kind)["frames"]):
                yield kind, name, n


@lru_cache(None)
def packing():
    """(PARTS as rows of x, y, w, h, dx, dy; {(body, layer, set): its first piece}; the sheet's height; PET_PARTS, rows as
    PARTS): the drawings of the neighbours and of the animals in shelves, the tallest first. A head's 61 pieces point at its
    eleven drawings, each moved as its pose."""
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
    animals = []
    for kind, _, n in pet_drawings():
        w, h, dx, dy = pets_.pieces(kind)[0][n]
        animals.append((len(sizes), dx, dy))
        sizes.append((w, h))
    shelves, place = [], {}  # a shelf: [y, height, filled width]
    bottom = 0
    for i in sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0], i)):
        w, h = sizes[i]
        shelf = next((s for s in shelves if s[1] >= h and s[2] + w <= COLS * CELL), None)
        if shelf is None:
            shelf = [bottom, h, 0]
            shelves.append(shelf)
            bottom += h
        place[i] = (shelf[2], shelf[0])
        shelf[2] += w
    out, animals = ([(*place[i], *sizes[i], dx, dy) for i, dx, dy in table] for table in (rows_, animals))
    return out, firsts, bottom, animals


def pet_first():
    """{kind: {coat: its first row of PET_PARTS}}."""
    out = {}
    for i, (kind, name, n) in enumerate(pet_drawings()):
        if n == 0:
            out.setdefault(kind, {})[name] = i
    return out


def wear(look):
    """WEAR[look]: the first piece of its legs, torso and head."""
    w, body = wardrobe()[look], body_name(look)
    return tuple(packing()[1][body, layer, n] for layer, n in zip(("legs", "torso", "head"), w))


def uniform_wear(body):
    """An officer's (legs, torso, head), as wear()."""
    return tuple(packing()[1][body, layer, n] for layer, n in zip(("legs", "torso", "head"), UNIFORM[body]))


def size():
    """The sheets' (width, height)."""
    return COLS * CELL, packing()[2]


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


def police_tones(skin):
    """What an officer of that skin is dyed: skin, cap, jacket, trousers."""
    return skin, POLICE_CAP, VEST, TROUSERS


def dyes():
    """The colour table, four colours a row, RGBA (the alpha the lightness): the looks, then the uniforms."""
    def entry(name, k, tone):
        colour, light = colour_of(name, k, tone)
        return [*colour, light * 255]

    out = [[entry(name, k, tone) for k, tone in enumerate(choices()[look])] for look, name in enumerate(persons())]
    out += [[entry("man-cap", k, tone) for k, tone in enumerate(police_tones(skin))] for _, skin in officers()[1]]
    return np.round(np.array(out)).astype(np.uint8)


def looks_module():
    lines = ["// Written by tools/make_citizens.py: what each look of the neighbours wears. A dress is all of the colour `top`."]
    lines.append("export const LOOKS = [")
    for look, (colours, name) in enumerate(zip(choices(), persons())):
        sex, outfit, head = PERSONS[name]
        skin, hair, top, bottom = (NAMES[c] for c in colours)
        lines.append(f'  {{ sex: "{sex}", outfit: "{outfit}", head: "{head}", skin: "{skin}", {"cap" if head == "cap" else "hair"}: "{hair}", '
                     f'top: "{top}", bottom: "{bottom}" }},')
    poses = ", ".join(f"{kind}: " + json.dumps(pets_.poses(kind)).replace('"', "") for kind in pets_.KINDS)
    lines += ["];", "// Dogs and cats, in five views as the citizens (s, se, e, ne, n), the west mirrored. PET_POSES: within a coat's drawings,",
              "// the walking steps of each view as first and count, and the drawing of each view standing, sitting, lying and barking",
              "// (a cat: frightened).",
              "export const PET_POSES = { " + poses + " };",
              "// The first row of PET_PARTS of each coat.", "export const PETS = {"]
    lines += [f"  {kind}: {{ " + ", ".join(f"{name}: {first}" for name, first in coats.items()) + " }," for kind, coats in pet_first().items()]
    of, uniforms = officers()
    lines += ["};", "// The square a person or an animal is drawn in: PEOPLE_CELL px of the sheets (people.png and people-dye.png).",
              f"export const PEOPLE_CELL = {CELL};",
              "// The sheets' size in px.",
              "export const PEOPLE_W = {}, PEOPLE_H = {};".format(*size()),
              "// The police on duty (only what the officers of homes.json wear): a look's uniform; each uniform's dye row and, as WEAR,",
              "// the first piece of its legs, torso and head.",
              "export const POLICE = {" + ", ".join(f"{look}: {u}" for look, u in of.items()) + "};",
              "export const UNIFORMS = ["]
    lines += [f"  {{ dye: {LOOKS + u}, wear: {list(uniform_wear('man' if sex == 'm' else 'woman'))} }}," for u, (sex, _) in enumerate(uniforms)]
    lines += ["];", "// The colours the sheets are dyed with, a row a look then a uniform: skin, hair or cap, top, bottom, as RGBA (A: lightness).",
              "export const DYES = new Uint8Array(["]
    lines += ["  " + ", ".join(str(v) for v in row.ravel()) + "," for row in dyes()]
    table = packing()[0]
    lines += ["]);", "// The neighbours in parts: six numbers a piece, x, y, w, h in the sheets' px and dx, dy, where that rect's top left is in",
              "// the PEOPLE_CELL square of the person. A set of a garment has 110 pieces: d * 8 + step walking (d = s, se, e, ne, n),",
              "// 40 + d standing, 45 + d * 4 + k with k guard, punch, kick, hurt, 65 + d down, 70 + d * 8 + step running. Drawn legs,",
              "// torso, head; with a fist before the face legs, head, torso (parts.mjs). Mirrored, dx is PEOPLE_CELL - dx - w.",
              "export const PARTS = new Int16Array(["]
    lines += ["  " + ", ".join(str(v) for row in table[i:i + 4] for v in row) + "," for i in range(0, len(table), 4)]
    lines += ["]);", "// The animals' drawings, six numbers each as PARTS; mirrored likewise.", "export const PET_PARTS = new Int16Array(["]
    animals = packing()[3]
    lines += ["  " + ", ".join(str(v) for row in animals[i:i + 4] for v in row) + "," for i in range(0, len(animals), 4)]
    lines += ["]);", "// Which of a head's pieces each pose uses (its own: many point at one drawing) and a move of it, already in dx, dy.",
              "export const HEAD_PIECE = [" + ", ".join(map(str, parts_.HEAD_PIECE)) + "];",
              "export const HEAD_AT = [" + ", ".join(["0"] * 2 * parts_.POSES) + "];",
              "// Per look, the first piece (PARTS / 6) of its legs, torso and head.",
              "export const WEAR = [" + ", ".join(str(list(wear(k))) for k in range(LOOKS)) + "];"]
    return "\n".join([*lines, ""]).encode()


def piece_of(key, i):
    """The first row of PARTS that shows drawing i of a set."""
    first = packing()[1][key]
    if key[1] == "head":  # a head's drawing is found by the first pose that uses it
        return first + [n for n, _ in cut(key[0])["moves"][key[2]]].index(i)
    return first + i


@lru_cache(None)
def sheets():
    """(people, dye) as RGBA arrays."""
    width, height = size()
    people = np.zeros((height, width, 4), np.uint8)
    dye = np.zeros_like(people)
    dye[..., 3] = 255

    table, firsts, _, animals = packing()
    for (kind, name, n), (x, y, w, h, _, _) in zip(pet_drawings(), animals):
        people[y:y + h, x:x + w] = pets_.pieces(kind)[1][name][n]
    for key in all_sets():
        for i, (d, w) in enumerate(part_set(*key)[0]):
            x, y, w_, h = table[piece_of(key, i)][:4]
            people[y:y + h, x:x + w_], dye[y:y + h, x:x + w_] = d, w
    return people, dye


def dyed(box, row):
    """What the shader makes of a rect of the sheets dyed with a row of DYES, premultiplied: its lit()."""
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


def composed(look, pose, mirror=False, uniform=None):
    """A look drawn in parts in a pose (0..109), as the game lays it: premultiplied, in a square of the cell and a margin of
    parts_.MARGIN px. uniform: an officer's (row of DYES, (sex, skin)) instead."""
    table, m = packing()[0], parts_.MARGIN
    out = np.zeros((CELL + 2 * m, CELL + 2 * m, 4))
    legs, torso, head = wear(look) if uniform is None else uniform_wear("man" if uniform[1][0] == "m" else "woman")
    row = look if uniform is None else uniform[0]
    layers = [legs + pose, torso + pose, head + parts_.HEAD_PIECE[pose]]
    if parts_.head_under(pose):
        layers[1:] = layers[:0:-1]
    for piece in layers:
        x, y, w, h, left, dy = table[piece]
        c = dyed((x, y, x + w, y + h), row)
        a = np.concatenate([c, sheets()[0][y:y + h, x:x + w, 3:].astype(float)], axis=-1)
        if mirror:
            a, left = a[:, ::-1], CELL - left - w
        at = out[dy + m:dy + m + h, left + m:left + m + w]
        at[:] = a + at * (1 - a[..., 3:] / 255)
    return out


def part_differences():
    """{(row of DYES, piece): mean difference, of 255, between the dyed piece and the recolouring over its seen pixels} of
    what each look and each uniform wears."""
    out = {}
    worn = [(look, body_name(look), wardrobe()[look], choices()[look]) for look in range(LOOKS)]
    worn += [(LOOKS + u, body, UNIFORM[body], police_tones(skin)) for u, (sex, skin) in enumerate(officers()[1])
             for body in ["man" if sex == "m" else "woman"]]
    for row, body, sets, colours in worn:
        for layer, n in zip(("legs", "torso", "head"), sets):
            options = set_choices(body, layer, n)
            tones = [None if options[k] == [None] else colours[k] for k in range(4)]
            key = body, layer, n
            for i, want in enumerate(part_set(*key)[2](*tones)):
                piece = piece_of(key, i)
                x, y, w, h = packing()[0][piece][:4]
                seen = want[..., 3] > 0
                out[row, piece] = float(np.abs(dyed((x, y, x + w, y + h), row) - want[..., :3])[seen].mean())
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
    print(f"wrote {OUT} and {DYE_OUT.name}: {len(people)} + {len(dye)} bytes, {(w, h)}, "
          f"{2 * w * h * 4 / 2 ** 20:.1f} MB as textures; {changed} looks changed outfit or head")


def check():
    assert OUT.exists() and DYE_OUT.exists(), f"missing {OUT} or {DYE_OUT}"
    data = OUT.read_bytes(), DYE_OUT.read_bytes()
    assert sum(map(len, data)) < MAX_BYTES, f"{[len(d) for d in data]} bytes"
    people, dye = (np.asarray(Image.open(io.BytesIO(d))) for d in data)
    assert people.shape == dye.shape == (size()[1], COLS * CELL, 4), (people.shape, dye.shape)
    assert max(people.shape[:2]) <= MAX_SIDE, people.shape
    assert len(np.unique(people[:, :, 3])) > 2, "hard alpha"
    used = np.zeros(people.shape[:2], bool)
    for x, y, w, h in sorted({tuple(row[:4]) for row in packing()[0] + packing()[3]}):
        assert x + w <= people.shape[1] and y + h <= people.shape[0], f"piece out: {x}, {y}"
        assert not used[y:y + h, x:x + w].any(), f"pieces overlap at {x}, {y}"
        used[y:y + h, x:x + w] = True
        a = people[y:y + h, x:x + w, 3]
        assert a.any() and not (a[:2].any() or a[-2:].any() or a[:, :2].any() or a[:, -2:].any()), f"piece border at {x}, {y}"
    assert not people[..., 3][~used].any(), "something between the pieces"
    for x, y, w, h, _, _ in packing()[3]:
        assert (dye[y:y + h, x:x + w] == (0, 0, 0, 255)).all(), f"an animal is dyed at {x}, {y}"
    idle = {composed(look, 40).tobytes() for look in range(LOOKS)}
    assert len(idle) == LOOKS, f"only {len(idle)} different looks"
    apart = part_differences()
    (row, piece), worst = max(apart.items(), key=lambda x: x[1])
    mean = sum(apart.values()) / len(apart)
    print(f"dyed against recoloured, of 255: mean {mean:.2f}, worst {worst:.2f} (dye row {row}, piece {piece})")
    assert mean < 3 and worst < 9, "the dyed pieces are not the recoloured ones"
    assert LOOKS_OUT.read_bytes() == looks_module(), "looks.mjs is stale"
    assert data == tuple(map(png, sheets())), "the sheets are stale"
    print("check ok")


if __name__ == "__main__":
    check() if "--check" in sys.argv else build()
