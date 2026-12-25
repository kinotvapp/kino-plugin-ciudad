"""Compose tools/sheets/props.png (yard and street props with their colour variants) and game/props.mjs.

Reads tools/props/*-sheet.png and tools/cars/{vehicles,effects}-sheet.png (owner art, all photographs: they keep their
own colours, and each figure is cut by its outline). The metal things get their relief baked in (metal_relief.py).
Usage: python tools/cut_props.py [--check]
"""
import functools
import sys
from io import BytesIO
from itertools import count
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from cut_cars import CARS, TABLE as VEHICLES, png_bytes
from metal_relief import bake

ROOT = Path(__file__).resolve().parent.parent
PROPS_PNG = ROOT / "tools" / "sheets" / "props.png"
PROPS_MJS = ROOT / "game" / "props.mjs"
NORMALS_PNG = ROOT / "tools" / "props" / "metal-normal.png"  # of the metal things, where they are on the sheet
W, H, CELL, COLS = 1024, 1024, 128, 8
QUARTER, GUTTERS = CELL // 2, 8
GROUND_Y = 768  # from here down the first half stays empty: the ground textures go there in the city's atlas
SPECK = 6  # px: smaller loose pieces are dust
SMALL = 35  # world units: up to here a quarter of a cell is as sharp as a tree in a whole one
def art_sheet(name, cols, rows, folder="props"):
    return ROOT / "tools" / folder / f"{name}-sheet.png", cols, rows


SHEETS = {"yard": art_sheet("yard", 4, 2), "plaza": art_sheet("plaza", 5, 2), "stalls": art_sheet("stalls", 4, 2), "shrubs": art_sheet("shrubs", 4, 3),
          "lamps": art_sheet("lamps", 3, 2), "cats": art_sheet("cat", 4, 3), "dogs": art_sheet("dog", 4, 3),
          "street": art_sheet("street", 3, 2), "garden": art_sheet("garden", 4, 2), "bridge": art_sheet("bridge", 1, 1),
          "ducks": art_sheet("ducks", 3, 1), "ladera": art_sheet("ladera", 4, 2), "pole-hen": art_sheet("pole-hen", 3, 1),
          "transit": art_sheet("transit", 3, 2), "colonial": art_sheet("colonial", 4, 2), "airport": art_sheet("airport", 3, 2),
          "effects": art_sheet("effects", 4, 2, "cars"), "info-post": (ROOT / "tools" / "props" / "info-post.png", 1, 1),
          "roof": art_sheet("roof", 3, 2), "flag": art_sheet("flag", 2, 1)}
# photographed on pure green: keyed out here
KEYED = {"roof", "flag"}
# these take a 2x2 block of cells
BIG = {"airliner", "airliner-mid"}
# thin or tall things that keep a whole cell however small they are
SHARP = {"bike", "pump", "flag", "yagi"}
# A recolour is a list of rules (hue from, hue to, new hue, saturation factor, value factor). Only saturated, lit pixels
# match, so whites and greys survive; scaling S and V keeps the painted shading.
MIN_S, MIN_V = 0.30, 0.15
LEAF = (65, 170)
PINK = (310, 355)
RED = (340, 15)  # wraps through 0; stops before the browns of trunks, posts and wood
BLUE = (185, 250)
# white plastic is the one thing with no hue: rule selected by low saturation instead
WHITE_TO_RED = "white-to-red"
# ("grey", value from, value to, hue, saturation, value factor): stone and fur have no hue either
YELLOW = (38, 68)
CROWN = (62, 170)  # the leaves of a photograph, short of its olive trunk
# ("ramp", darkest, lightest): a coat by the fur's lightness; the red and blue collars stay
CREAM, BROWN = ("ramp", (96, 78, 58), (255, 246, 226)), ("ramp", (22, 12, 8), (170, 116, 80))
SILVER, BLACK = ("ramp", (34, 36, 42), (232, 234, 238)), ("ramp", (8, 8, 10), (112, 108, 106))
# bronze to grey stone
STONE = "stone"
# the carts and parasols share their food's and chairs' colours: recolour inside the umbrella only (fractions of the art box)
UMBRELLA = {"cart": [(0.42, 0), (0.62, 0.02), (0.9, 0.17), (1, 0.4), (0.92, 0.5), (0.74, 0.53), (0.5, 0.57), (0.3, 0.5), (0, 0.42), (0.1, 0.17)],
            "parasol": [(0, 0), (1, 0), (1, 0.42), (0.5, 0.5), (0, 0.42)]}
# the second variant looks the other way
MIRRORED = {"streetlamp"}
# the map was laid out with this many of their variants: the rest go last on the sheet
MAP_VARIANTS = {"bush": 4, "fountain": 1}
# where the post of a lamp stands across its box, as it did: the map and its solid count on it
POSTS = {"lamp": 0.795, "streetlamp": 0.795, "pole": 0.455}
# a utility pole is tall: its height with the box, kept narrow so that the post stays over its solid
TALL = {"pole": 68}
# the lamps are taller than the box the map was laid out with: their height, foot to top. The drawing rises and widens
# out of the box, its post staying where it stood. Each in a cell of 128 x 256 (top left, px of the sheet), shared if equal
LAMP_TALL = {"lamp": 70, "streetlamp": 96, "lantern": 64, "streetlantern": 64}
LAMP_CELLS = {"lamp": (512, 640), "streetlamp": (640, 640), "lantern": (896, 640), "streetlantern": (896, 640)}
MIRROR_CELL = (768, 640)
# the owner's own drawings, if he leaves them there: one lamp each, clear backdrop, any size, the arm to the left
FAROLES = ROOT / "tools" / "props" / "faroles"
FAROL = {"streetlamp": "avenida", "lamp": "parque", "lantern": "candelaria", "streetlantern": "candelaria"}
# the bridge is too long for its place: the planks between these two gaps between planks are left out (px of its sheet's art)
BRIDGE_CUT = (273, 949)
# the information post's drawing is too slim to read: the share of its height left out of its plain lower panel
POST_CUT = (0.562, 0.933)
# a net is mostly holes: kept from less cover, or its threads vanish
THIN = {"yagi": 0.25, "goal": 0.2, "goal-back": 0.2, "pole": 0.25, "swing": 0.3, "bike": 0.35, "grill": 0.35}
CAR_IDS = ("sedan-red", "sedan-blue", "sedan-silver", "taxi", "suv-black")
# the parked cars of the props keep their own colours: the red and blue sedans are the owner sheet's, not the traffic's
CAR_BOXES = {v[0]: v[2:6] for v in VEHICLES}
CAR_BOXES |= {"sedan-red": (193, 337, 175, 459), "sedan-blue": (361, 505, 176, 459), "sedan-silver": CAR_BOXES["sedan"], "suv-black": CAR_BOXES["suv"]}
# the police bike is the red one with a white tank and green ends
TANK = [(0.25, 0.22), (0.75, 0.22), (0.75, 0.47), (0.25, 0.47)]

# id, sheet, col, row, world size, axis the size refers to, solid, variants
TABLE = [
    # "rise": as (w, h), but a taller drawing stands up out of the box instead of shrinking
    ("tree", "yard", 0, 0, (64, 64), "rise", ("trunk", 10, 8), [[], [("soft", *CROWN, 50, 1.15, 1.9)], [("soft", *CROWN, 268, 0.75, 1.55)]]),
    ("tree-small", "yard", 1, 0, (44, 45.12), "rise", ("trunk", 8, 6), [[], [("soft", *CROWN, 125, 1.0, 0.7)], [("soft", *CROWN, 335, 0.65, 1.5)]]),
    ("bush", "shrubs", 0, 0, 26, "w", None, [[] for _ in range(12)]),
    ("pot", "yard", 3, 0, (14, 15.42), None, None, [[]]),
    ("clothesline", "yard", 0, 1, 46, "w", None, [
        [],
        [(*BLUE, 130, 0.9, 0.85), (*RED, 212, 0.95, 0.98)],
        [(*BLUE, 280, 0.65, 0.9), (*RED, 172, 0.95, 0.85)],
    ]),
    ("tank", "yard", 1, 1, (22, 27.5), "rise", "full", [[], [("soft", 170, 300, 220, 0.12, 0.33)]]),
    ("doghouse", "yard", 2, 1, (22, 25.64), "rise", "full", [[], [(*RED, 215, 1.0, 0.95)], [(*RED, 128, 0.95, 0.75)]]),
    # table top only: the chairs can be brushed past
    ("table", "yard", 3, 1, (34, 34.28), "rise", ("part", 0.26, 0.25, 0.74, 0.70), [[], [WHITE_TO_RED]]),
    ("bin", "street", 0, 0, (14, 16.8), "rise", "full", [[], [("soft", 80, 200, 212, 1.05, 1.35)]]),
    ("bench", "street", 1, 0, (30, 18.5), "rise", "full", [[]]),
    ("bike", "roof", 0, 0, 24, "w", None, [[], [(*RED, 215, 1.0, 1.0)], [(*RED, 128, 0.95, 0.8)]]),
    ("slide", "street", 0, 1, (23.6, 48), None, "full", [[]]),
    ("swing", "street", 1, 1, 50, "w", None, [[]]),
    ("goal", "lamps", 0, 0, 56, "w", None, [[]]),
    # basin only: the jet above it can be walked behind
    ("fountain", "plaza", 0, 0, (72, 73.84), "rise", ("part", 0, 0.2, 1, 1), [[], [], []]),
    ("statue", "plaza", 3, 0, (44, 69.48), None, ("part", 0, 0.6, 1, 1), [[STONE], []]),
    ("cart", "plaza", 4, 0, (34, 41.64), None, ("part", 0.13, 0.54, 0.92, 1), [
        [],
        [(*RED, 128, 0.95, 0.85), (170, 300, 128, 0.95, 0.85), (*YELLOW, 48, 0.07, 1.1)],
        [(*RED, 282, 0.7, 0.9), (170, 300, 172, 1.0, 0.9), (*YELLOW, 330, 0.65, 1.0)],
    ]),
    ("parasol", "plaza", 0, 1, (46, 50.64), None, ("part", 0.22, 0.52, 0.78, 0.78), [[], [(*RED, 212, 1.0, 1.0)], [(*RED, 135, 0.95, 0.75)]]),
    ("pigeons", "plaza", 1, 1, 24, "w", None, [[]]),
    ("gym", "plaza", 2, 1, (24, 29.38), None, ("part", 0, 0.5, 1, 1), [[], [(*YELLOW, 132, 0.95, 0.78)]]),
    ("mixer", "plaza", 3, 1, (42, 41.3), None, "full", [[]]),
    ("lettuce", "plaza", 4, 1, 11, "w", None, [[], [(*LEAF, 292, 0.7, 0.85)]]),
    ("goal-back", "lamps", 1, 0, 56, "w", None, [[]]),
    ("dog", "dogs", 3, 1, (18, 10.94), "rise", None, [[], [BROWN], [CREAM]]),
    ("cat", "cats", 3, 0, (11, 11.9), "rise", None, [[], [SILVER], [BLACK]]),
    ("moto", "effects", 0, 0, (15.2, 25), None, "full", [[], [(*RED, 215, 1.0, 1.0)], [(*RED, 230, 0.15, 0.32)]]),
    ("ball", "lamps", 2, 0, 7, "w", None, [[]]),
    # size as (w, h): the box the map was laid out with; the drawing is fitted inside it
    ("lamp", "lamps", 0, 1, (26.76, 44), None, ("part", 0.62, 0.84, 0.98, 1), [[]]),
    # one variant per car of the traffic sheet, not recolours
    ("car", "cars", 0, 0, (25.6, 48), None, "full", [[] for _ in CAR_IDS]),
    # the garden ids go to a second half of the sheet, so the ones above keep their place
    ("pine", "garden", 0, 0, (50, 63.82), "rise", ("trunk", 8, 7), [[], [("soft", 50, 180, 150, 1.0, 1.3)]]),
    ("palm", "garden", 1, 0, (52, 53.8), "rise", ("trunk", 9, 7), [[]]),
    ("mailbox", "garden", 2, 0, (14, 17.88), "rise", ("trunk", 4, 4), [[], [(*RED, 215, 1.0, 1.0)], [(*RED, 128, 0.95, 0.75)]]),
    ("grill", "garden", 3, 0, (18, 20.18), "rise", ("part", 0, 0.5, 1, 1), [[]]),
    ("pool", "garden", 0, 1, (92, 63.64), None, "full", [[]]),
    ("bridge", "bridge", 0, 0, (96, 60.8), None, None, [[]]),
    ("duck", "ducks", 0, 0, 18, "w", None, [[], [], []]),
    ("rock", "garden", 3, 1, (30, 26), "rise", ("part", 0, 1 / 3, 1, 1), [[], [("grey", 0.2, 1.01, 28, 0.36, 0.92)]]),
    # the lamp arm reaches right of the post
    ("pole", "pole-hen", 0, 0, (30, 39.14), "rise", ("part", 0.37, 0.87, 0.54, 1), [[]]),
    ("tyres", "ladera", 1, 0, (16, 18.82), "rise", ("part", 0, 0.5, 1, 1), [[]]),
    ("dish", "ladera", 2, 0, 16, "w", None, [[]]),
    # variants are drawings of their own: see hen_families
    ("hen", "ladera", 3, 0, 15, "w", None, [[], [], []]),
    ("recycler", "ladera", 0, 1, (32, 26.66), "rise", ("part", 0, 0.5, 0.8, 1), [[]]),
    ("stew", "ladera", 1, 1, (22, 24.9), "rise", ("part", 0, 0.5, 1, 1), [[]]),
    ("sofa", "ladera", 2, 1, (30, 20.24), "rise", ("part", 0, 1 / 3, 1, 1), [[], [(*RED, 135, 0.8, 0.95)], [(*RED, 215, 0.85, 1.05)]]),
    ("basin", "ladera", 3, 1, (28, 21.46), "rise", ("part", 0, 1 / 3, 1, 1), [[]]),
    # people wait inside the shelters, so they have no solid
    ("shelter", "transit", 0, 0, 72, "w", None, [[]]),
    ("stop-sign", "transit", 1, 0, (15, 26.08), "rise", ("trunk", 5, 4), [[], [(*RED, 215, 1.0, 1.0)], [(*RED, 128, 0.95, 0.75)]]),
    ("taxi-sign", "transit", 2, 0, (15, 25.36), "rise", ("trunk", 5, 4), [[]]),
    ("shelter-wood", "transit", 0, 1, 60, "w", None, [[]]),
    ("route-map", "transit", 1, 1, (28, 27.3), "rise", ("part", 0, 2 / 3, 1, 1), [[]]),
    ("taxi-booth", "transit", 2, 1, (44, 43.26), "rise", ("part", 0, 0.5, 1, 1), [[]]),
    # basin only, the jet can be walked behind
    ("fountain-stone", "colonial", 0, 0, (60, 51.5), "rise", ("part", 0, 0.12, 1, 1), [[]]),
    ("lantern", "lamps", 2, 1, (13, 21.08), None, ("trunk", 5, 4), [[]]),
    ("well", "colonial", 2, 0, (30, 37.9), "rise", ("part", 0, 0.5, 1, 1), [[]]),
    # the round table, not the chairs
    ("cafe-table", "colonial", 3, 0, (32, 21.6), "rise", ("part", 0.25, 0.18, 0.75, 1), [[]]),
    ("crafts", "colonial", 0, 1, (38, 35.14), "rise", ("part", 0, 1 / 3, 1, 1), [[]]),
    ("geraniums", "colonial", 1, 1, 20, "w", None, [[], [(340, 10, 330, 0.6, 1.08)], [(340, 10, 0, 0.05, 1.12)]]),
    ("bell", "colonial", 2, 1, (34, 33.44), "rise", ("part", 0, 0.75, 1, 1), [[]]),
    ("easel", "colonial", 3, 1, (28, 30.54), "rise", ("part", 0, 2 / 3, 1, 1), [[]]),
    # the police car of the traffic sheet and the parked bike repainted
    ("patrol", "cars", 0, 0, (25.6, 48), None, "full", [[]]),
    ("patrol-moto", "effects", 0, 0, (15.2, 25), None, "full", [[(*RED, 135, 0.95, 0.8)]]),
    # planes block along the fuselage only: wings and tail can be walked under
    ("airliner", "airport", 0, 0, (202.62, 250), None, ("part", 0.38, 0, 0.62, 1), [[], [(*RED, 215, 1.0, 1.0)]]),
    ("airliner-mid", "airport", 1, 0, (161.3, 200), None, ("part", 0.38, 0, 0.62, 1), [[]]),
    ("light-plane", "airport", 2, 0, (78, 72.8), None, ("part", 0.38, 0, 0.62, 1), [[], [(25, 68, 0, 1.0, 0.92)]]),
    ("fire-engine", "airport", 0, 1, (27.5, 66), None, "full", [[]]),
    ("luggage", "airport", 1, 1, (22.2, 74), None, "full", [[]]),
    ("stairs", "airport", 2, 1, (20.4, 48), None, "full", [[]]),
    # one variant per drawing of its sheet; the body under the awning, inside one map cell
    ("stall", "stalls", 0, 0, (37, 43.1), None, ("part", 0.08, 0.58, 0.86, 1), [[] for _ in range(8)]),
    # a thin post at the kerb, walked past: the arm to the left, then to the right
    ("streetlamp", "lamps", 1, 1, (26.76, 44), None, None, [[], []]),
    ("streetlantern", "lamps", 2, 1, (13, 21.08), None, None, [[]]),
    # the street names' post (the map's `sign`); no solid: the neighbours' routes are frozen, houses.mjs gives Kino its base
    ("sign", "info-post", 0, 0, (10.8, 36), None, None, [[]]),
    # the gas pump, on the box it was drawn as; houses.mjs stands it in its rectangle, shops.mjs blocks with its cell
    ("pump", "roof", 1, 0, (13.4, 16), "rise", None, [[]]),
    # two drawings of one mast, in its middle: only the cloth moves
    ("flag", "flag", 0, 0, 60, "h", None, [[], []]),
    # what stands on the flat roofs, seen from above
    ("aircon", "roof", 0, 1, 9, "w", None, [[]]),
    ("skylight", "roof", 1, 1, 12, "w", None, [[]]),
    ("yagi", "roof", 2, 1, 17, "w", None, [[]]),
]


def hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    v = rgb.max(-1)
    d = v - rgb.min(-1)
    s = d / np.maximum(v, 1e-6)
    dd = np.maximum(d, 1e-6)
    h = np.where(v == r, (g - b) / dd, np.where(v == g, 2 + (b - r) / dd, 4 + (r - g) / dd))
    return (h * 60) % 360, s, v


def rgb_of(h, s, v):
    def channel(n):
        k = (n + h / 60) % 6
        return v - v * s * np.clip(np.minimum(k, 4 - k), 0, 1)

    return np.stack([channel(5), channel(3), channel(1)], -1)


def recolour(art, rules):
    rgb = art[..., :3]
    h, s, v = hsv(rgb)
    out = rgb.copy()
    for rule in rules:
        if rule == STONE:
            grey = (rgb @ (0.3, 0.59, 0.11)) ** 0.7
            m, new = np.ones(h.shape, bool), np.clip(grey[..., None] * (1.0, 0.98, 0.94), 0, 1)
        elif rule[0] == "soft":
            # a photograph goes pale in the light and dark in the shade, where MIN_S would leave freckles of the old colour
            _, lo, hi, to, ks, kv = rule
            m = (h >= lo) & (h < hi) & (s > 0.08)
            new = rgb_of(np.full(h.shape, float(to)), np.clip(s * ks, 0, 1), np.clip(v * kv, 0, 1))
        elif rule[0] == "ramp":
            dark, light = np.array(rule[1:]) / 255
            m = ~((s > 0.45) & (((h >= 335) | (h < 12)) | ((h >= BLUE[0]) & (h < BLUE[1]))))
            fur = rgb @ (0.3, 0.59, 0.11)
            new = dark + np.clip((fur - 0.12) / 0.76, 0, 1)[..., None] * (light - dark)
        elif rule == WHITE_TO_RED:
            # chair shading is greyish, the outline is near black: value splits them
            m = (s < MIN_S) & (v > 0.35)
            new = rgb_of(np.full(h.shape, 358.0), np.full(h.shape, 0.82), np.clip(v * 0.94, 0, 1))
        elif rule[0] == "grey":
            _, lo, hi, to, sat, kv = rule
            m = (s < MIN_S) & (v >= lo) & (v < hi)
            new = rgb_of(np.full(h.shape, float(to)), np.full(h.shape, sat), np.clip(v * kv, 0, 1))
        else:
            lo, hi, to, ks, kv = rule
            m = ((h >= lo) & (h < hi)) if lo < hi else ((h >= lo) | (h < hi))
            m &= (s >= MIN_S) & (v >= MIN_V)
            new = rgb_of(np.full(h.shape, float(to)), np.clip(s * ks, 0, 1), np.clip(v * kv, 0, 1))
        out[m] = new[m]
    return np.dstack([out, art[..., 3]])


def inside(art, polygon):
    h, w = art.shape[:2]
    m = Image.new("1", (w, h), 0)
    ImageDraw.Draw(m).polygon([(x * w, y * h) for x, y in polygon], fill=1)
    return np.asarray(m)


def pieces(mask):
    """(labels, sizes) of the 8-connected pieces of a mask, labelled from 1: runs of each row joined with the row above."""
    parent, runs, above = [0], [], []

    def root(i):
        while parent[i] != i:
            parent[i] = i = parent[parent[i]]
        return i

    for y, row in enumerate(mask):
        edges = np.flatnonzero(np.diff(np.concatenate(([0], row.view(np.int8), [0]))))
        here = []
        for x0, x1 in zip(edges[::2], edges[1::2]):
            n = len(parent)
            parent.append(n)
            for a0, a1, m in above:
                if a0 <= x1 and x0 <= a1:
                    parent[root(m)] = root(n)
            here.append((x0, x1, n))
            runs.append((y, x0, x1, n))
        above = here
    labels = np.zeros(mask.shape, np.int32)
    for y, x0, x1, n in runs:
        labels[y, x0:x1] = root(n)
    return labels, np.bincount(labels.ravel())


def keyed(a):
    """The green of the backdrop made clear, and its spill taken off what stays."""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    side = np.maximum(r, b)
    return np.dstack([r, np.minimum(g, side), b, g - side < 0.35])


@functools.cache
def load(sheet):
    a = np.asarray(Image.open(SHEETS[sheet][0]).convert("RGBA"), dtype=np.float64) / 255
    return keyed(a) if sheet in KEYED else a


@functools.cache
def figures(sheet):
    """{(column, row): art} of a sheet: every piece goes to the cell its middle is in, as figures cross the grid."""
    _, cols, rows = SHEETS[sheet]
    a = load(sheet)
    labels, sizes = pieces(a[..., 3] >= 128 / 255)
    ys, xs = np.nonzero(labels)
    of = labels[ys, xs]
    mx, my = (np.bincount(of, v, len(sizes)) / np.maximum(sizes, 1) for v in (xs, ys))
    cell_of = (my * rows // a.shape[0]).astype(int) * cols + (mx * cols // a.shape[1]).astype(int)
    out = {}
    for row in range(rows):
        for col in range(cols):
            mine = (labels > 0) & (cell_of[labels] == row * cols + col)
            out[col, row] = solid_art(np.dstack([a[..., :3], mine]))
    return out


def flag_frames():
    """The flag's two drawings with the foot of the mast on one spot, in the middle of one box."""
    a = load("flag")
    halves = [a[:, :a.shape[1] // 2], a[:, a.shape[1] // 2:]]
    at = []
    for h in halves:
        ys, xs = np.nonzero(h[..., 3])
        foot = xs[ys > ys.max() - 20]
        at.append((int(round((foot.min() + foot.max()) / 2)), ys.min(), ys.max() + 1, max(xs.min(), 0), xs.max() + 1))
    reach = max(max(mx - x0, x1 - mx) for mx, _, _, x0, x1 in at)
    high = max(y1 - y0 for _, y0, y1, _, _ in at)
    out = []
    for h, (mx, y0, y1, x0, x1) in zip(halves, at):
        g = np.zeros((high, 2 * reach, 4))
        g[high - (y1 - y0):, reach - (mx - x0):reach + (x1 - mx)] = h[y0:y1, x0:x1]
        out.append(g)
    return out


def cut_car(vid):
    x0, x1, y0, y1 = CAR_BOXES[vid]
    return solid_art(np.asarray(Image.open(CARS).convert("RGBA").crop((x0, y0, x1, y1)), dtype=np.float64) / 255)


def one_scale(arts):
    """Padded to the box of the biggest, standing on its bottom edge: one id has one w x h."""
    h, w = (max(a.shape[i] for a in arts) for i in (0, 1))
    return [np.pad(a, ((h - a.shape[0], 0), ((w - a.shape[1]) // 2, (w - a.shape[1] + 1) // 2), (0, 0))) for a in arts]


def water_frames():
    """The fountain's low jet, tall jet and full fall (one scale already), standing on one bottom edge, with the stone of
    the first in all three: only the water moves."""
    arts = [figures("plaza")[c, 0] for c in range(3)]
    h, w = max(a.shape[0] for a in arts), arts[0].shape[1]
    assert all(a.shape[1] == w for a in arts), "the fountain's drawings are not of one width"
    arts = [np.pad(a, ((h - a.shape[0], 0), (0, 0), (0, 0))) for a in arts]
    # the pool inside the rim, and the column of the bowl and its jets over it (fractions of the width, px from the bottom)
    water = Image.new("1", (w, h))
    pen = ImageDraw.Draw(water)
    pen.ellipse((0.09 * w, h - 0.67 * w, 0.91 * w, h - 0.27 * w), fill=1)
    pen.rectangle((0.22 * w, 0, 0.78 * w, h - 0.47 * w), fill=1)
    water = np.asarray(water)[..., None]
    return [np.where(water, a, arts[0]) for a in arts]


def hen_families():
    """The white hen with her chicks; the brown one with two loose chicks placed about her the same way; her again near
    black. One scale, one box."""
    white = figures("ladera")[3, 0]
    brown = figures("pole-hen")[1, 0]
    loose = figures("pole-hen")[2, 0]
    labels, sizes = pieces(loose[..., 3] > 0)
    chicks = sorted((np.nonzero(labels == n) for n in np.argsort(sizes[1:])[-3:] + 1), key=lambda at: at[1].min())
    # the one that looks right stands on the left, the one that looks left on the right
    left, right = (solid_art(loose[ys.min(): ys.max() + 1, xs.min(): xs.max() + 1]) for ys, xs in (chicks[1], chicks[0]))
    out = [white]
    for rules in ([], [("ramp", (8, 8, 10), (92, 88, 90))]):
        hen = recolour(brown, rules)
        h, w = hen.shape[:2]
        g = Image.new("RGBA", (round(1.32 * w), round(1.05 * h)))
        for art, x, y, k in ((hen, 0.05 * w, 0, 1), (left, 0, None, 1.1), (right, None, None, 1.1)):
            im = Image.fromarray(np.round(art * 255).astype(np.uint8), "RGBA")
            im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
            g.alpha_composite(im, (round(g.width - im.width if x is None else x), round(g.height - im.height if y is None else y)))
        k = white.shape[0] / g.height
        out.append(solid_art(np.asarray(g.resize((round(g.width * k), white.shape[0]), Image.LANCZOS), dtype=np.float64) / 255))
    return one_scale(out)


def ducks():
    """The three, afloat: no orange foot showing under the breast, and nothing below the line of the water."""
    out = []
    for c in range(3):
        art = figures("ducks")[c, 0].copy()
        h, w = art.shape[:2]
        hue, sat, _ = hsv(art[..., :3])
        foot = (hue > 5) & (hue < 40) & (sat > 0.5)
        foot[:int(0.7 * h)] = foot[:, w // 2:] = False  # the bill and the brown duck's breast stay
        art[foot, 3] = 0
        art[int(0.95 * h):, :, 3] = 0
        out.append(solid_art(art))
    return one_scale(out)


def bridge():
    art = figures("bridge")[0, 0]
    return np.concatenate([art[:, :BRIDGE_CUT[0]], art[:, BRIDGE_CUT[1]:]], 1)


def info_post():
    art = figures("info-post")[0, 0]
    return np.concatenate([art[:round(POST_CUT[0] * len(art))], art[round(POST_CUT[1] * len(art)):]])


def solid_art(a):
    """Alpha binary from half up, cropped."""
    a = np.dstack([a[..., :3], a[..., 3] >= 128 / 255])
    ys, xs = np.nonzero(a[..., 3])
    return a[ys.min(): ys.max() + 1, xs.min(): xs.max() + 1]


def shrink(art, size, cover):
    """Resize to size (w, h) px: premultiplied so hidden pixels cannot bleed, then cut hard at `cover`, and loose specks
    dropped."""
    pre = np.dstack([art[..., :3] * art[..., 3:], art[..., 3]])
    bands = [Image.fromarray(pre[..., i].astype(np.float32)).resize(size, Image.LANCZOS) for i in range(4)]
    p = np.stack([np.asarray(b, dtype=np.float64) for b in bands], -1)
    alpha = np.clip(p[..., 3], 0, 1)
    rgb = np.clip(p[..., :3] / np.maximum(alpha, 1e-3)[..., None], 0, 1)
    labels, sizes = pieces(alpha >= cover)
    hard = ((labels > 0) & (sizes[labels] >= SPECK)).astype(np.float64)
    rgb[hard == 0] = 0
    return Image.fromarray(np.round(np.dstack([rgb, hard]) * 255).astype(np.uint8), "RGBA")


def longest(w, h, fit):
    k = fit / max(w, h)
    return round(w * k), round(h * k)


def boxed(art, box, fit, post=None, cover=0.5):
    """The drawing inside a box of the world's proportions: undistorted but for 4 % to fill it, on its bottom edge, and
    what stands on the ground in the middle, or at `post` of the width."""
    bw, bh = box
    ah, aw = art.shape[:2]
    k = min(bw / aw, bh / ah)
    cw, ch = longest(bw, bh, fit)
    w, h = (min(c, round(v * k * 1.04 * cw / bw)) for v, c in ((aw, cw), (ah, ch)))
    foot = np.flatnonzero(art[int(ah * 0.92):, :, 3].any(0))
    x = round((post or 0.5) * cw - (foot[0] + foot[-1] + 1) / 2 / aw * w)
    g = Image.new("RGBA", (cw, ch))
    g.paste(shrink(art, (w, h), cover), (min(max(x, 0), cw - w), ch - h))
    return g


def lamp_art(pid, sheet, col, row):
    """(the lamp's drawing, whether it is the owner's own file)."""
    own = FAROLES / f"{FAROL[pid]}.png"
    if own.exists():
        return solid_art(np.asarray(Image.open(own).convert("RGBA"), dtype=np.float64) / 255), True
    return figures(sheet)[col, row], False


def standing(art, box, tall, post):
    """(the drawing up to 248 px tall and 120 wide, how far it reaches left and right out of a box `box` wide when it is
    `tall` world units high and its post stays at `post` of the box)."""
    ah, aw = art.shape[:2]
    k = min(248 / ah, 120 / aw)
    g = shrink(art, (round(aw * k), round(ah * k)), 0.3)  # posts and scrollwork are a px or two: kept from less cover
    g = g.crop(g.getbbox(alpha_only=True))
    foot = np.flatnonzero(np.asarray(g)[int(g.height * 0.92):, :, 3].any(0))
    wide = tall * g.width / g.height
    left = (foot[0] + foot[-1] + 1) / 2 / g.width * wide - post * box
    return g, (round(float(left), 2), round(float(wide - box - left), 2))


def bled(g, size):
    """g in the middle of a clear cell of `size`, the colour under every clear px taken from the nearest edge of the
    figure, so that the filtering and the mipmaps find no halo there."""
    cell = Image.new("RGBA", size)
    cell.paste(g, ((size[0] - g.width) // 2, (size[1] - g.height) // 2))
    a = np.array(cell)
    rgb, known = a[..., :3].astype(float), a[..., 3] > 0
    while not known.all():
        c, k = np.pad(rgb * known[..., None], ((1, 1), (1, 1), (0, 0))), np.pad(known, 1).astype(float)
        total, n = (sum(v[1 + i:v.shape[0] - 1 + i, 1 + j:v.shape[1] - 1 + j] for i, j in ((-1, 0), (1, 0), (0, -1), (0, 1))) for v in (c, k))
        new = ~known & (n > 0)
        rgb[new] = total[new] / n[new][:, None]
        known |= new
    a[..., :3] = np.rint(rgb)
    return Image.fromarray(a, "RGBA")


def num(v):
    return f"{round(v, 2) + 0:g}"


def solid_box(spec, w, h):
    """Footprint as {dx, dy} = top-left corner relative to the prop's centre."""
    if spec is None:
        return "null"
    if spec == "full":
        box = (-w / 2, -h / 2, w, h)
    elif spec[0] == "trunk":
        box = (-spec[1] / 2, h / 2 - spec[2], spec[1], spec[2])
    else:
        _, x0, y0, x1, y1 = spec
        box = ((x0 - 0.5) * w, (y0 - 0.5) * h, (x1 - x0) * w, (y1 - y0) * h)
    dx, dy, bw, bh = box
    return f"{{ dx: {num(dx)}, dy: {num(dy)}, w: {num(bw)}, h: {num(bh)} }}"


def free_block(taken, span):
    """First free block of span x span quarters, aligned to its own size: cell by cell, and the quarters of one together."""
    for n in count():
        for q in range(4 if span == 1 else 1):
            x, y = 2 * (n % COLS) + q % 2, 2 * (n // COLS) + q // 2
            block = {(x + i, y + j) for i in range(span) for j in range(span)}
            if x % span == 0 and y % span == 0 and not block & taken:
                taken |= block
                return x * QUARTER, y * QUARTER


def compose():
    sheet = Image.new("RGBA", (2 * W, H), (0, 0, 0, 0))
    normals = Image.new("RGB", sheet.size, (128, 128, 255))
    lines = [
        "// GENERATED by tools/cut_props.py from tools/props/*.png. Do not edit.",
        "// Regenerate: python tools/cut_props.py",
        "// w, h: world size of the art box (centred on the prop); rise: the drawing stands that much above it; wide: it reaches that much out of it, [left, right], swapped when mirrored. solid: footprint, {dx, dy} = its top-left relative to that",
        "// centre. cells: one per variant, px of props.png: tight to its art, or a box padded around it.",
        "export const PROPS = {",
    ]
    taken = [{(x, y) for x in range(2 * COLS) for y in range(GROUND_Y // QUARTER, H // QUARTER)}, set()]  # quarters taken in each half
    taken[0] |= {(x, y) for x in range(512 // QUARTER, W // QUARTER) for y in range(640 // QUARTER, GROUND_Y // QUARTER)}  # the lamps'

    second = [row[0] for row in TABLE].index("pine")  # from there on, the second half of the sheet

    def place(pid, g, span, half):
        g, normal = bake(pid, g, pid in MIRRORED and g.info.get("mirrored", False))
        x, y = free_block(taken[half], span)
        x += half * W + (span * QUARTER - g.width) // 2
        y += (span * QUARTER - g.height) // 2
        assert y + g.height <= H, f"{pid}: the sheet is full"
        sheet.paste(g, (x, y))
        if normal:
            normals.paste(normal, (x, y))
        return f"{{ u0: {x}, v0: {y}, u1: {x + g.width}, v1: {y + g.height} }}"

    lamp_cells = {}  # where on the sheet -> its cell, pasted once

    def stand(pid, g, at, own):
        if at not in lamp_cells:
            g, normal = (g, None) if own else bake(pid, g, g.info.get("mirrored", False))
            x, y = at[0] + (128 - g.width) // 2, at[1] + (256 - g.height) // 2
            sheet.paste(bled(g, (128, 256)), at)
            if normal:
                normals.paste(normal, (x, y))
            lamp_cells[at] = f"{{ u0: {x}, v0: {y}, u1: {x + g.width}, v1: {y + g.height} }}"
        return lamp_cells[at]

    later = []  # variants the map was not laid out with go after everything, so that nothing moves to make room
    for index, (pid, src, col, row, size, axis, solid, variants) in enumerate(TABLE):
        if src == "cars":
            arts = [cut_car(v) for v in CAR_IDS] if pid == "car" else [cut_car("police")]
        elif pid == "bridge":
            arts = [bridge()]
        elif pid == "flag":
            arts = flag_frames()
        elif pid == "sign":
            arts = [info_post()]
        elif pid == "duck":
            arts = ducks()
        elif src == "stalls":
            arts = one_scale([figures(src)[c, r] for r in range(2) for c in range(4)])
        elif pid == "hen":
            arts = hen_families()
        elif pid == "fountain":
            arts = water_frames()
        elif src == "shrubs":
            arts = one_scale([figures(src)[c, r] for r in range(3) for c in range(4)])
        else:
            arts = [figures(src)[col, row]] * len(variants)
        fixed, rise = size if axis in (None, "rise") else None, 0
        if axis == "rise":
            tall = TALL.get(pid) or size[0] * arts[0].shape[0] / arts[0].shape[1] * (1.04 if pid == "fountain" else 1)  # its basin is flatter than the footprint
            over = tall - size[1]
            rise = round(over, 2) if over > 0.04 * size[1] else 0
            fixed = size[0], size[1] + rise
        half = int(index >= second)
        cells, wide = [], None
        if pid in LAMP_TALL:
            for _ in variants:  # the places it had stay empty: nothing else moves
                free_block(taken[half], 1 if max(size) <= SMALL else 2)
            art, own = lamp_art(pid, src, col, row)
            (w, h), rise = size, round(LAMP_TALL[pid] - size[1], 2)
            g, wide = standing(art, w, LAMP_TALL[pid], POSTS.get(pid, 0.5))
            cells.append(stand(pid, g, LAMP_CELLS[pid], own))
            if pid in MIRRORED:
                g = g.transpose(Image.FLIP_LEFT_RIGHT)
                g.info["mirrored"] = True
                cells.append(stand(pid, g, MIRROR_CELL, own))
            variants = []
        for art, rules in zip(arts, variants):
            if pid in THIN:  # the grass it was photographed on shows at the foot of a goal
                hue, sat, _ = hsv(art[..., :3])
                art = np.dstack([art[..., :3], art[..., 3] * ~((hue > 40) & (hue < 170) & (sat > 0.25))])
            painted = recolour(art, rules)
            if pid in UMBRELLA:
                painted = np.where(inside(art, UMBRELLA[pid])[..., None], painted, art)
            if pid == "patrol-moto":
                painted = np.where(inside(art, TANK)[..., None], recolour(art, [(*RED, 0, 0.03, 1.5)]), painted)

            def fitted(span):
                fit = span * QUARTER - GUTTERS
                if fixed:
                    return boxed(painted, fixed, fit, POSTS.get(pid), THIN.get(pid, 0.5))
                size = longest(painted.shape[1], painted.shape[0], fit)
                g = shrink(painted, size, THIN.get(pid, 0.5))
                return g if pid in ("bush", "hen", "duck", "flag") else g.crop(g.getbbox(alpha_only=True))  # those are padded to one box already

            span = 4 if pid in BIG else 2
            g = fitted(span)
            # every variant shares one silhouette, so the last crop stands for all
            w, h = size if fixed else (size if axis == "w" else size * g.width / g.height, size if axis == "h" else size * g.height / g.width)
            if max(w, h) <= SMALL and pid not in SHARP:
                span = 1
                g = fitted(span)
            if pid == "flag":
                if cells:  # the first's mast, pixel for pixel: only the cloth moves
                    g.paste(mast, (0, 0))
                else:
                    mast = g.crop((0, 0, g.width // 2 + 2, g.height))
            if pid in MIRRORED and cells:
                g = g.transpose(Image.FLIP_LEFT_RIGHT)
                g.info["mirrored"] = True
            if len(cells) >= MAP_VARIANTS.get(pid, 99):
                later.append((len(lines), len(cells), pid, g, span, half))
                cells.append(None)
            else:
                cells.append(place(pid, g, span, half))
        # even hundredths: half sizes stay exact, so a full footprint never rounds outside the art box
        w, h = round(w / 2, 2) * 2, round(h / 2, 2) * 2
        key = f'"{pid}"' if "-" in pid else pid
        up = f" rise: {num(rise)}," if rise else ""
        if wide:
            up += f" wide: [{num(wide[0])}, {num(wide[1])}],"
        lines.append(f"  {key}: {{ w: {num(w)}, h: {num(h)},{up} solid: {solid_box(solid, w, h)}, cells: [")
        lines += [None if c is None else f"    {c}," for c in cells]
        lines.append("  ] },")
    lines.append("};")
    for at, i, *what in later:
        lines[at + 1 + i] = f"    {place(*what)},"
    ground = (sheet.crop((0, GROUND_Y, W // 2, H)), sheet.crop((0, 896, W, H)))  # the lamps reach 896 in the right half
    assert not any(g.getbbox(alpha_only=True) for g in ground), "the ground's place is taken"
    print("free cells:", *(sum(all((x + i, y + j) not in t for i in (0, 1) for j in (0, 1)) for y in range(0, 2 * COLS, 2) for x in range(0, 2 * COLS, 2)) for t in taken))
    return sheet, "\n".join(lines) + "\n", normals


def outputs():
    sheet, mjs, normals = compose()
    out = BytesIO()
    normals.save(out, "PNG", optimize=True)
    return png_bytes(np.asarray(sheet)), mjs.encode("utf-8"), out.getvalue()


def build():
    png, mjs, normals = outputs()
    PROPS_PNG.parent.mkdir(parents=True, exist_ok=True)
    PROPS_PNG.write_bytes(png)
    PROPS_MJS.write_bytes(mjs)
    NORMALS_PNG.write_bytes(normals)
    print(f"wrote {PROPS_PNG} ({PROPS_PNG.stat().st_size // 1024} KB) and {PROPS_MJS}")


def check():
    assert outputs() == (PROPS_PNG.read_bytes(), PROPS_MJS.read_bytes(), NORMALS_PNG.read_bytes()), "outputs are stale"
    print("check ok")


if __name__ == "__main__":
    check() if "--check" in sys.argv else build()
