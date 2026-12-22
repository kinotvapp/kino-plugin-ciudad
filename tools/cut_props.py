"""Compose game/sprites/props.png (yard and street props with their colour variants) and game/props.mjs.

Reads tools/props/{yard,street,plaza,pets,garden,ladera,transit,colonial,airport,stalls}-sheet.png and tools/cars/vehicles-sheet.png (owner art).
Usage: python tools/cut_props.py [--check]
"""
import struct
import sys
import zlib
from itertools import count
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from cut_cars import CARS, TABLE as VEHICLES

ROOT = Path(__file__).resolve().parent.parent
PROPS_PNG = ROOT / "game" / "sprites" / "props.png"
PROPS_MJS = ROOT / "game" / "props.mjs"
W, H, CELL, COLS = 1024, 1024, 128, 8
QUARTER, GUTTERS = CELL // 2, 8
SMALL = 35  # world units: up to here a quarter of a cell is as sharp as a tree in a whole one
SHEETS = {"yard": (ROOT / "tools" / "props" / "yard-sheet.png", 4, 2), "street": (ROOT / "tools" / "props" / "street-sheet.png", 3, 2),
          "plaza": (ROOT / "tools" / "props" / "plaza-sheet.png", 4, 2), "pets": (ROOT / "tools" / "props" / "pets-sheet.png", 3, 2),
          "garden": (ROOT / "tools" / "props" / "garden-sheet.png", 4, 2), "ladera": (ROOT / "tools" / "props" / "ladera-sheet.png", 4, 2),
          "transit": (ROOT / "tools" / "props" / "transit-sheet.png", 3, 2),
          "colonial": (ROOT / "tools" / "props" / "colonial-sheet.png", 4, 2),
          "airport": (ROOT / "tools" / "props" / "airport-sheet.png", 3, 2),
          "stalls": (ROOT / "tools" / "props" / "stalls-sheet.png", 4, 2),
          "kerb": (ROOT / "tools" / "props" / "pets-sheet.png", 3, 2),  # the lamp again: from the second half it leaves the first one's colours alone
          "lane": (ROOT / "tools" / "props" / "colonial-sheet.png", 4, 2)}
# these sheets fill the second half of props.png
SECOND_HALF = ("garden", "ladera", "transit", "colonial", "patrol", "airport", "stalls", "kerb", "lane")
# each of these gets 128 colours of its own, see repaint
OWN_PALETTE = ("ladera", "transit", "colonial", "patrol", "airport", "stalls")
# art of another sheet cut again: painted with that one's colours, giving it none
BORROWED = {"lane": "colonial"}
# these take a 2x2 block of cells
BIG = {"airliner", "airliner-mid"}
# the sofa starts left of its grid cell: move that edge into the gap after the stew, {(sheet, row, column): x}
EDGES = {("ladera", 1, 2): 846}
# drawings that cross their grid cell, cut by outline instead: {(sheet, row, column): (left, top, right, bottom)}
BOXES = {("transit", 0, 0): (36, 116, 629, 453), ("transit", 0, 1): (706, 50, 961, 489), ("transit", 0, 2): (1170, 58, 1425, 489),
         ("transit", 1, 0): (30, 558, 549, 977), ("transit", 1, 1): (586, 562, 1005, 973), ("transit", 1, 2): (1062, 546, 1511, 989),
         ("airport", 0, 0): (12, 40, 421, 545), ("airport", 0, 1): (464, 84, 793, 493), ("airport", 0, 2): (872, 144, 1221, 469),
         ("airport", 1, 0): (100, 656, 333, 1217), ("airport", 1, 1): (536, 636, 717, 1221), ("airport", 1, 2): (924, 652, 1165, 1213),
         ("stalls", 0, 0): (45, 62, 375, 512), ("stalls", 0, 1): (402, 93, 738, 514), ("stalls", 0, 2): (765, 93, 1126, 514), ("stalls", 0, 3): (1141, 93, 1501, 514),
         ("stalls", 1, 0): (36, 603, 379, 936), ("stalls", 1, 1): (391, 578, 734, 937), ("stalls", 1, 2): (755, 580, 1122, 937), ("stalls", 1, 3): (1120, 563, 1507, 937)}

# A recolour is a list of rules (hue from, hue to, new hue, saturation factor, value factor). Only saturated, lit pixels
# match, so outlines, whites and greys survive; scaling S and V keeps the painted shading.
MIN_S, MIN_V = 0.30, 0.15
LEAF = (65, 170)
PINK = (310, 355)
RED = (340, 15)  # wraps through 0; stops before the browns of trunks, posts and wood
BLUE = (185, 250)
# white plastic is the one thing with no hue: rule selected by low saturation instead
WHITE_TO_RED = "white-to-red"
# ("grey", value from, value to, hue, saturation, value factor): stone and fur have no hue either
ORANGE_BROWN, YELLOW = (10, 50), (38, 68)
# the duck's body and its shading, above the orange bill
PLUMAGE = (34, 65)
BRONZE = ("grey", 0.2, 1.01, 155, 0.48, 0.72)
# the cart's body shares the umbrella's colours: recolour inside this outline only (fractions of the art box)
UMBRELLA = [(0, 0), (1, 0), (1, 0.34), (0.94, 0.36), (0.82, 0.42), (0.73, 0.51), (0.51, 0.53), (0.29, 0.51), (0.15, 0.44), (0, 0.35)]
REGIONS = {"cart": UMBRELLA}
# upside down: the net goes south and the mouth opens north
FLIPPED = {"goal-back"}
# the second variant looks the other way
MIRRORED = {"streetlamp"}
CAR_IDS = ("sedan-red", "sedan-blue", "sedan-silver", "taxi", "suv-black")
CAR_BOXES = {v[0]: v[2:6] for v in VEHICLES}
# the police bike is the red one in a white tank with green ends
TANK = [(0, 0.3), (1, 0.3), (1, 0.66), (0, 0.66)]

# id, sheet, col, row, world size, axis the size refers to, solid, variants
TABLE = [
    ("tree", "yard", 0, 0, 64, "w", ("trunk", 10, 8), [[], [(*LEAF, 48, 1.05, 1.65)], [(*LEAF, 278, 0.68, 1.35)]]),
    ("tree-small", "yard", 1, 0, 44, "w", ("trunk", 8, 6), [[], [(*LEAF, 122, 1.0, 0.8)], [(*LEAF, 335, 0.52, 1.14)]]),
    ("bush", "yard", 2, 0, 26, "w", None, [[], [(*PINK, 48, 1.7, 1.0)], [(*PINK, 0, 0.04, 1.02)], [(*PINK, 357, 1.55, 0.92)]]),
    ("pot", "yard", 3, 0, 14, "w", None, [[]]),
    ("clothesline", "yard", 0, 1, 46, "w", None, [
        [],
        [(*BLUE, 130, 0.9, 0.85), (*RED, 212, 0.95, 0.98)],
        [(*BLUE, 280, 0.65, 0.9), (*RED, 172, 0.95, 0.85)],
    ]),
    ("tank", "yard", 1, 1, 22, "w", "full", [[], [(*BLUE, 220, 0.12, 0.33)]]),
    ("doghouse", "yard", 2, 1, 22, "w", "full", [[], [(*RED, 215, 1.0, 0.95)], [(*RED, 128, 0.95, 0.75)]]),
    # table top only: the chairs can be brushed past
    ("table", "yard", 3, 1, 34, "w", ("part", 0.26, 0.25, 0.74, 0.70), [[], [WHITE_TO_RED]]),
    ("bin", "street", 0, 0, 14, "w", "full", [[], [(*LEAF, 212, 1.05, 1.1)]]),
    ("bench", "street", 1, 0, 30, "w", "full", [[]]),
    ("bike", "street", 2, 0, 20, "h", None, [[], [(*RED, 215, 1.0, 1.0)], [(*RED, 128, 0.95, 0.8)]]),
    ("slide", "street", 0, 1, 48, "h", "full", [[]]),
    ("swing", "street", 1, 1, 50, "w", None, [[]]),
    ("goal", "street", 2, 1, 56, "w", None, [[]]),
    # basin only: the jet above it can be walked behind
    ("fountain", "plaza", 0, 0, 72, "w", ("part", 0, 0.2, 1, 1), [[]]),
    ("statue", "plaza", 1, 0, 44, "w", ("part", 0, 0.6, 1, 1), [[], [BRONZE]]),
    ("cart", "plaza", 2, 0, 34, "w", ("part", 0.13, 0.54, 0.92, 1), [
        [],
        [(*RED, 128, 0.95, 0.78), (*BLUE, 46, 1.0, 1.0), (*YELLOW, 48, 0.07, 1.02)],
        [(*RED, 282, 0.7, 0.9), (*BLUE, 172, 1.0, 0.9), (*YELLOW, 330, 0.65, 1.0)],
    ]),
    ("parasol", "plaza", 3, 0, 46, "w", ("part", 0.22, 0.52, 0.78, 0.78), [[], [(*RED, 212, 1.0, 1.0)], [(*RED, 135, 0.95, 0.75)]]),
    ("pigeons", "plaza", 0, 1, 24, "w", None, [[]]),
    ("gym", "plaza", 1, 1, 24, "w", ("part", 0, 0.5, 1, 1), [[], [(*YELLOW, 132, 0.95, 0.78)]]),
    ("mixer", "plaza", 2, 1, 42, "w", "full", [[]]),
    ("lettuce", "plaza", 3, 1, 11, "w", None, [[], [(*LEAF, 292, 0.7, 0.85)]]),
    ("goal-back", "pets", 0, 0, 56, "w", None, [[]]),
    ("dog", "pets", 1, 0, 18, "w", None, [[], [(*ORANGE_BROWN, 22, 0.8, 0.48)], [(*ORANGE_BROWN, 43, 1.0, 1.2)]]),
    ("cat", "pets", 2, 0, 11, "w", None, [[], [("grey", 0.22, 0.8, 28, 0.82, 1.9)], [("grey", 0.22, 0.8, 240, 0.12, 0.55)]]),
    ("moto", "pets", 0, 1, 25, "h", "full", [[], [(*RED, 215, 1.0, 1.0)], [(*RED, 230, 0.15, 0.32)]]),
    ("ball", "pets", 1, 1, 7, "w", None, [[]]),
    # the post stands right of centre, under the arm
    ("lamp", "pets", 2, 1, 44, "h", ("part", 0.62, 0.84, 0.98, 1), [[]]),
    # one variant per car of the traffic sheet, not recolours
    ("car", "cars", 0, 0, 48, "h", "full", [[] for _ in CAR_IDS]),
    # the garden ids go to a second half of the sheet, so the ones above keep their place
    ("pine", "garden", 0, 0, 50, "w", ("trunk", 8, 7), [[], [(*LEAF, 150, 1.0, 1.3)]]),
    ("palm", "garden", 1, 0, 52, "w", ("trunk", 9, 7), [[]]),
    ("mailbox", "garden", 2, 0, 14, "w", ("trunk", 4, 4), [[], [(*RED, 215, 1.0, 1.0)], [(*RED, 128, 0.95, 0.75)]]),
    ("grill", "garden", 3, 0, 18, "w", ("part", 0, 0.5, 1, 1), [[]]),
    ("pool", "garden", 0, 1, 92, "w", "full", [[]]),
    ("bridge", "garden", 1, 1, 96, "w", None, [[]]),
    ("duck", "garden", 2, 1, 13, "w", None, [[], [(*PLUMAGE, 45, 0.08, 1.0)], [(*PLUMAGE, 24, 0.85, 0.62)]]),
    ("rock", "garden", 3, 1, 30, "w", ("part", 0, 1 / 3, 1, 1), [[], [("grey", 0.2, 1.01, 32, 0.22, 1.0)]]),
    # the post stands left of centre, beside the lamp arm
    ("pole", "ladera", 0, 0, 30, "w", ("part", 0.37, 0.87, 0.54, 1), [[]]),
    ("tyres", "ladera", 1, 0, 16, "w", ("part", 0, 0.5, 1, 1), [[]]),
    ("dish", "ladera", 2, 0, 16, "w", None, [[]]),
    # the chicks are saturated, so only the white hen changes
    ("hen", "ladera", 3, 0, 15, "w", None, [[], [("grey", 0.3, 1.01, 24, 0.72, 0.68)], [("grey", 0.3, 1.01, 240, 0.12, 0.36)]]),
    ("recycler", "ladera", 0, 1, 32, "w", ("part", 0, 0.5, 0.8, 1), [[]]),
    ("stew", "ladera", 1, 1, 22, "w", ("part", 0, 0.5, 1, 1), [[]]),
    ("sofa", "ladera", 2, 1, 30, "w", ("part", 0, 1 / 3, 1, 1), [[], [(*RED, 135, 0.8, 0.95)], [(*RED, 215, 0.85, 1.05)]]),
    ("basin", "ladera", 3, 1, 28, "w", ("part", 0, 1 / 3, 1, 1), [[]]),
    # people wait inside the shelters, so they have no solid
    ("shelter", "transit", 0, 0, 72, "w", None, [[]]),
    ("stop-sign", "transit", 1, 0, 15, "w", ("trunk", 5, 4), [[], [(*RED, 215, 1.0, 1.0)], [(*RED, 128, 0.95, 0.75)]]),
    ("taxi-sign", "transit", 2, 0, 15, "w", ("trunk", 5, 4), [[]]),
    ("shelter-wood", "transit", 0, 1, 60, "w", None, [[]]),
    ("route-map", "transit", 1, 1, 28, "w", ("part", 0, 2 / 3, 1, 1), [[]]),
    ("taxi-booth", "transit", 2, 1, 44, "w", ("part", 0, 0.5, 1, 1), [[]]),
    # basin only, the jet can be walked behind
    ("fountain-stone", "colonial", 0, 0, 60, "w", ("part", 0, 0.12, 1, 1), [[]]),
    ("lantern", "colonial", 1, 0, 13, "w", ("trunk", 5, 4), [[]]),
    ("well", "colonial", 2, 0, 30, "w", ("part", 0, 0.5, 1, 1), [[]]),
    # the round table, not the chairs
    ("cafe-table", "colonial", 3, 0, 32, "w", ("part", 0.25, 0.18, 0.75, 1), [[]]),
    ("crafts", "colonial", 0, 1, 38, "w", ("part", 0, 1 / 3, 1, 1), [[]]),
    ("geraniums", "colonial", 1, 1, 20, "w", None, [[], [(*RED, 330, 0.6, 1.08)], [(*RED, 0, 0.05, 1.1)]]),
    ("bell", "colonial", 2, 1, 34, "w", ("part", 0, 0.75, 1, 1), [[]]),
    ("easel", "colonial", 3, 1, 28, "w", ("part", 0, 2 / 3, 1, 1), [[]]),
    # no sheet of their own: the police car of the traffic sheet and the parked bike repainted
    ("patrol", "patrol", 0, 0, 48, "h", "full", [[]]),
    ("patrol-moto", "patrol", 0, 0, 25, "h", "full", [[(*RED, 135, 0.95, 0.8)]]),
    # planes block along the fuselage only: wings and tail can be walked under
    ("airliner", "airport", 0, 0, 250, "h", ("part", 0.38, 0, 0.62, 1), [[], [(*RED, 215, 1.0, 1.0)]]),
    ("airliner-mid", "airport", 1, 0, 200, "h", ("part", 0.38, 0, 0.62, 1), [[]]),
    # the shaded yellow reaches into orange
    ("light-plane", "airport", 2, 0, 78, "w", ("part", 0.38, 0, 0.62, 1), [[], [(25, 68, 0, 1.0, 0.92)]]),
    ("fire-engine", "airport", 0, 1, 66, "h", "full", [[]]),
    ("luggage", "airport", 1, 1, 74, "h", "full", [[]]),
    ("stairs", "airport", 2, 1, 48, "h", "full", [[]]),
    # one variant per drawing of its sheet; the body under the awning, inside one map cell
    ("stall", "stalls", 0, 0, 37, "w", ("part", 0.08, 0.58, 0.86, 1), [[] for _ in range(8)]),
    # a thin post at the kerb, walked past: the arm to the left, then to the right
    ("streetlamp", "kerb", 2, 1, 44, "h", None, [[], []]),
    ("streetlantern", "lane", 1, 0, 13, "w", None, [[]]),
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
        if rule == WHITE_TO_RED:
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


def cut(sheet, col, row):
    """One sheet cell as float RGBA, alpha binary (drops the glow of the street sheet), cropped to the art."""
    path, cols, rows = SHEETS[sheet]
    im = Image.open(path).convert("RGBA")
    x0, x1 = (EDGES.get((sheet, row, c), c * im.width // cols) for c in (col, col + 1))
    box = BOXES.get((sheet, row, col), (x0, row * im.height // rows, x1, (row + 1) * im.height // rows))
    art = solid_art(im.crop(box))
    return centre_piece(art) if sheet in ("airport", "stalls") else art


def centre_piece(art):
    """Only the piece under the centre: the airport background holds faint specks, and a stall's box a bit of its neighbour."""
    m = Image.fromarray((art[..., 3] > 0).astype(np.uint8) * 255).copy()  # floodfill needs a writable image
    centre = (m.width // 2, m.height // 2)
    assert m.getpixel(centre), "no art under the centre"
    ImageDraw.floodfill(m, centre, 128)
    return np.dstack([art[..., :3], np.asarray(m) == 128])


def cut_car(vid):
    x0, x1, y0, y1 = CAR_BOXES[vid]
    im = Image.open(CARS).convert("RGBA").crop((x0, y0, x1, y1))
    # one id has one w x h: every car takes the first one's proportions (the suv is squeezed about 5 %)
    fx0, fx1, fy0, fy1 = CAR_BOXES[CAR_IDS[0]]
    return solid_art(im.resize((fx1 - fx0, fy1 - fy0), Image.LANCZOS))


def cut_stalls():
    """The eight stalls at one scale in one box, standing on its bottom edge: one id has one w x h."""
    arts = [cut("stalls", c, r) for r in range(2) for c in range(4)]
    h, w = (max(a.shape[i] for a in arts) for i in (0, 1))
    return [np.pad(a, ((h - a.shape[0], 0), ((w - a.shape[1]) // 2, (w - a.shape[1] + 1) // 2), (0, 0))) for a in arts]


def solid_art(im):
    a = np.asarray(im, dtype=np.float64) / 255
    a[..., 3] = a[..., 3] >= 200 / 255
    ys, xs = np.nonzero(a[..., 3])
    return a[ys.min(): ys.max() + 1, xs.min(): xs.max() + 1]


def shrink(art, fit):
    """Fit the longest side in fit px: premultiplied so hidden pixels cannot bleed, then a steep alpha for a clean edge."""
    k = fit / max(art.shape[:2])
    size = (round(art.shape[1] * k), round(art.shape[0] * k))
    pre = np.dstack([art[..., :3] * art[..., 3:], art[..., 3]])
    bands = [Image.fromarray(pre[..., i].astype(np.float32)).resize(size, Image.LANCZOS) for i in range(4)]
    p = np.stack([np.asarray(b, dtype=np.float64) for b in bands], -1)
    alpha = np.clip(p[..., 3], 0, 1)
    rgb = np.clip(p[..., :3] / np.maximum(alpha, 1e-3)[..., None], 0, 1)
    hard = np.clip((alpha - 0.5) * 2.5 + 0.5, 0, 1)
    rgb[hard == 0] = 0
    return Image.fromarray(np.round(np.dstack([rgb, hard]) * 255).astype(np.uint8), "RGBA")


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
    lines = [
        "// GENERATED by tools/cut_props.py from tools/props/*.png. Do not edit.",
        "// Regenerate: python tools/cut_props.py",
        "// w, h: world size of the art box (centred on the prop). solid: footprint, {dx, dy} = its top-left relative to that",
        "// centre. cells: one per variant, px of props.png, tight to the art (the stalls share the box of the biggest).",
        "export const PROPS = {",
    ]
    taken = [set(), set()]  # quarters taken in each half
    # palette -> where it paints, and the pixels its colours come from; "" is everybody else's, from the first half only
    masks = {s: np.zeros((H, 2 * W), bool) for s in ("", *OWN_PALETTE)}
    pixels = {s: [] for s in masks}
    for pid, src, col, row, size, axis, solid, variants in TABLE:
        if src == "patrol":
            arts = [cut_car("police") if pid == "patrol" else cut("pets", 0, 1)]
        elif src == "stalls":
            arts = cut_stalls()
        else:
            arts = [cut_car(v) for v in CAR_IDS] if src == "cars" else [cut(src, col, row)] * len(variants)
        cells = []
        for art, rules in zip(arts, variants):
            painted = recolour(art, rules)
            if pid in REGIONS:
                painted = np.where(inside(art, REGIONS[pid])[..., None], painted, art)
            if pid == "patrol-moto":
                painted = np.where(inside(art, TANK)[..., None], recolour(art, [(*RED, 0, 0.03, 1.15)]), painted)
            if pid in FLIPPED:
                painted = painted[::-1]
            if pid in MIRRORED and cells:
                painted = painted[:, ::-1]

            def fitted(span):
                g = shrink(painted, span * QUARTER - GUTTERS)
                return g if src == "stalls" else g.crop(g.getbbox(alpha_only=True))

            span = 4 if pid in BIG else 2
            g = fitted(span)
            own, half = BORROWED.get(src, src if src in OWN_PALETTE else ""), int(src in SECOND_HALF)
            if (own or not half) and src not in BORROWED:  # from the full size, so that repacking changes no colour
                a = np.asarray(g)
                pixels[own].append(a[a[..., 3] == 255][:, :3])
            # every variant shares one silhouette, so the last crop stands for all
            w = size if axis == "w" else size * g.width / g.height
            h = size if axis == "h" else size * g.height / g.width
            if max(w, h) <= SMALL:
                span = 1
                g = fitted(span)
            x, y = free_block(taken[half], span)
            x += half * W + (span * QUARTER - g.width) // 2
            y += (span * QUARTER - g.height) // 2
            assert y + g.height <= H, f"{pid}: the sheet is full"
            masks[own][y: y + g.height, x: x + g.width] = True
            sheet.paste(g, (x, y))
            cells.append(f"{{ u0: {x}, v0: {y}, u1: {x + g.width}, v1: {y + g.height} }}")
        # even hundredths: half sizes stay exact, so a full footprint never rounds outside the art box
        w, h = round(w / 2, 2) * 2, round(h / 2, 2) * 2
        key = f'"{pid}"' if "-" in pid else pid
        lines.append(f"  {key}: {{ w: {num(w)}, h: {num(h)}, solid: {solid_box(solid, w, h)}, cells: [")
        lines += [f"    {c}," for c in cells]
        lines.append("  ] },")
    lines.append("};")
    print("free cells:", *(sum(all((x + i, y + j) not in t for i in (0, 1) for j in (0, 1)) for y in range(0, 2 * COLS, 2) for x in range(0, 2 * COLS, 2)) for t in taken))
    return sheet, [(masks[s], np.concatenate(pixels[s])) for s in masks], "\n".join(lines) + "\n"


def repaint(sheet, palettes):
    """Few colours, so that the PNG stays small. One palette for everybody has no wine or mid greens, and later art turns
    blotchy in it: that one keeps the 240 colours of the first half and each group of OWN_PALETTE gets 128 of its own, so
    adding to one never repaints another. The soft edge (always the black outline) gets its own alpha steps."""
    src = np.asarray(sheet)
    alpha = src[..., 3]
    a = np.zeros_like(src)
    a[..., 3] = np.where(alpha % 255 == 0, alpha, np.clip(np.round(alpha / 17), 1, 14) * 17)
    for n, (mask, pixels) in enumerate(palettes):
        size = 128 if n else 240
        q = Image.fromarray(pixels[None]).quantize(colors=size, method=Image.Quantize.MEDIANCUT, kmeans=4)
        colours = np.array(q.getpalette()[: size * 3]).reshape(-1, 3)
        mask = mask & (alpha == 255)
        new, back = np.unique(src[mask][:, :3].astype(int), axis=0, return_inverse=True)
        near = np.concatenate([((c[:, None] - colours) ** 2).sum(-1).argmin(1) for c in np.array_split(new, len(new) // 4096 + 1)])
        a[mask, :3] = colours[near[back.ravel()]]
    return a


def png_bytes(a):
    """Unfiltered rows: flat art deflates 40 % smaller than with PIL's adaptive filters, which it cannot turn off."""
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    head = struct.pack(">IIBBBBB", a.shape[1], a.shape[0], 8, 6, 0, 0, 0)
    rows = b"".join(b"\0" + row.tobytes() for row in a)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")


def outputs():
    sheet, palettes, mjs = compose()
    return png_bytes(repaint(sheet, palettes)), mjs.encode("utf-8")


def build():
    png, mjs = outputs()
    PROPS_PNG.parent.mkdir(parents=True, exist_ok=True)
    PROPS_PNG.write_bytes(png)
    PROPS_MJS.write_bytes(mjs)
    print(f"wrote {PROPS_PNG} ({PROPS_PNG.stat().st_size // 1024} KB) and {PROPS_MJS}")


def check():
    assert outputs() == (PROPS_PNG.read_bytes(), PROPS_MJS.read_bytes()), "outputs are stale"
    print("check ok")


if __name__ == "__main__":
    check() if "--check" in sys.argv else build()
