"""The paint of the cars (cut_cars.py). A pixel of paint is stored green, (s, s + w, s): w how much paint is seen with its light (a well
lit flat roof about 150), s the white gloss over it. The game takes w = g - max(r, b) and shows w * 1.7 of the car's colour + s.
Everything else has g <= max(r, b), so it takes none.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from make_goods import cut as demagenta

ROOT = Path(__file__).resolve().parent.parent
MODEL_ART = {s: ROOT / "tools" / "cars" / f"models-{s}.jpeg" for s in ("closed", "open", "crashed")}
ROOF = 150  # w of a well lit flat roof

# What is not paint on the silver sedan, the black SUV and the white truck, in px of each drawing cropped to what is solid: glass,
# lamps, seats, the door's inside, rails, plate. The damaged ones are those of the drawing with the door open; "dented" is them
# moved left by what the open door adds.
SILVER = [[(29, 73), (50, 64), (70, 62), (95, 64), (117, 75), (111, 105), (90, 101), (50, 101), (34, 106)],
          [(37, 194), (70, 197), (108, 194), (118, 232), (95, 240), (48, 240), (28, 232)]]
SILVER_LAMPS = [[(20, 30), (24, 16), (36, 10), (30, 20), (24, 32)], [(122, 30), (118, 16), (106, 10), (112, 20), (118, 32)]]
SILVER_OPEN = [[(57, 59), (72, 52), (95, 49), (117, 52), (130, 61), (124, 84), (95, 79), (68, 81)],
               [(72, 152), (127, 153), (134, 182), (115, 188), (85, 188), (66, 182)],
               [(40, 100), (62, 100), (68, 112), (68, 150), (40, 140)]]
SILVER_OPEN_LAMPS = [[(50, 24), (55, 13), (67, 7), (61, 18), (54, 29)], [(138, 24), (133, 13), (121, 7), (127, 18), (134, 29)]]
SILVER_CRACKED = [[(57, 58), (80, 50), (100, 49), (120, 52), (132, 62), (128, 88), (95, 84), (66, 88)]]
SUV = [[(28, 74), (50, 62), (85, 58), (120, 62), (144, 74), (134, 108), (115, 103), (85, 100), (55, 103), (41, 110)],
       [(38, 243), (60, 248), (85, 250), (110, 248), (134, 243), (146, 273), (120, 280), (85, 283), (50, 280), (26, 273)],
       [(23, 102), (31, 112), (37, 140), (36, 232), (27, 250), (23, 240), (22, 115)],
       [(146, 102), (137, 115), (134, 140), (134, 232), (142, 248), (147, 240), (148, 115)],
       [(34.5, 137), (39.5, 137), (39.5, 215), (34.5, 215)], [(130, 137), (135.5, 137), (135.5, 215), (130, 215)],
       [(19, 33), (22, 18), (35, 9), (48, 6), (40, 16), (30, 28)], [(150, 33), (147, 18), (134, 9), (122, 6), (130, 16), (140, 28)],
       [(52, 286), (118, 286), (118, 300), (52, 300)], [(30, 297), (140, 297), (130, 310), (40, 310)]]
SUV_OPEN = [[(57, 60), (75, 49), (100, 46), (125, 49), (146, 60), (142, 84), (120, 80), (100, 77), (80, 80), (62, 85)],
            [(62, 190), (85, 194), (100, 195), (140, 190), (149, 212), (125, 217), (100, 218), (75, 217), (52, 212)],
            [(51, 153), (60, 152), (60, 185), (55, 195), (51, 188)], [(148, 82), (141, 95), (139, 180), (145, 195), (150, 198), (153, 185), (153, 90)],
            [(62.5, 105), (67.5, 105), (67.5, 170), (62.5, 170)], [(136.5, 105), (142, 105), (142, 170), (136.5, 170)],
            [(52, 28), (54, 15), (66, 8), (75, 5), (68, 12), (60, 22)], [(155, 28), (153, 15), (141, 8), (131, 5), (139, 12), (147, 22)],
            [(75, 221), (133, 221), (133, 236), (75, 236)], [(60, 235), (145, 235), (135, 244), (70, 244)],
            [(40, 76), (58, 72), (64, 95), (64, 155), (40, 150)],  # seats
            [(4, 119), (12, 108), (38, 88), (52, 82), (52, 96), (30, 120), (16, 144), (8, 132)]]  # the door's inside
SUV_DENTED = [[(58, 70), (75, 63), (100, 59), (125, 62), (152, 70), (143, 101), (120, 98), (90, 96), (65, 100)], *SUV_OPEN[1:]]
TRUCK = [[(22, 52), (40, 42), (80, 37), (110, 42), (134, 53), (130, 71), (100, 66), (60, 66), (25, 72)]]
TRUCK_LAMPS = [[(22, 22), (26, 12), (40, 6), (36, 16), (28, 24)], [(134, 22), (130, 12), (116, 6), (120, 16), (128, 24)]]
TRUCK_OPEN = [[(63, 56), (80, 47), (120, 42), (160, 47), (184, 58), (179, 77), (140, 72), (100, 72), (66, 78)],
              [(8, 48), (48, 68), (60, 90), (58, 112), (40, 115), (12, 95)]]
TRUCK_OPEN_LAMPS = [[(62, 22), (68, 12), (80, 6), (76, 14), (68, 24)], [(188, 22), (182, 12), (168, 6), (174, 14), (182, 24)]]
TRUCK_CRACKED = [[(30, 78), (50, 72), (80, 67), (110, 70), (142, 82), (146, 112), (25, 112)]]
# The truck's box, which stays white, starts here (row of the drawing).
BOX_AT = {"": 99, "open": 108, "dented": 107}


def luma(a):
    return a[..., :3] @ np.array((0.299, 0.587, 0.114))


def chroma(a):
    return a[..., :3].max(-1) - a[..., :3].min(-1)


def inside(size, polygons, move=0):
    """How much of each pixel is inside the polygons (soft edges), moved left by move."""
    im = Image.new("L", (size[0] * 4, size[1] * 4), 0)
    d = ImageDraw.Draw(im)
    for poly in polygons:
        d.polygon([((x - move) * 4, y * 4) for x, y in poly], fill=255)
    return np.asarray(im.resize(size, Image.BOX)) / 255


def green(art, w, s, p):
    """The drawing with p (0 to 1) of each pixel as paint of amount w and gloss s; the rest takes no colour."""
    a = np.asarray(art.convert("RGBA")).astype(float)
    plain = a[..., :3].copy()
    plain[..., 1] = np.minimum(plain[..., 1], np.maximum(plain[..., 0], plain[..., 2]))
    s = np.clip(s, 0, 255)
    paint = np.dstack([s, np.clip(s + w, 0, 255), s])
    a[..., :3] = plain * (1 - p[..., None]) + paint * p[..., None]
    return Image.fromarray(a.round().astype(np.uint8), "RGBA")


def grey_paint(art, keep, move=0, roof=None, below=None, whole=()):
    """A silver or white car's paint, from its light. below: from this row down nothing is. whole: kept however light it is (lamps,
    cracked glass). Returns the drawing and its roof's light."""
    a = np.asarray(art).astype(float)
    lum = luma(a)
    # the polygons are drawn loosely: light pixels that run on from the body into them are body, a reflection behind the
    # glass's dark rim is not
    held = inside(art.size, keep, move)
    bright = (lum > 100) & (chroma(a) < 48) & (a[..., 3] > 0)
    body = bright & (held < 0.5)
    for _ in range(12):
        body |= morph(body, 1) & bright
    kept = np.maximum(np.where(morph(body, 1), 0, held), inside(art.size, whole, move))
    p = np.clip((lum - 55) / 30, 0, 1) * np.clip((48 - chroma(a)) / 16, 0, 1) * (1 - kept)
    if below:
        p[below:] = 0
    roof = roof or np.percentile(lum[(p > 0.9) & (a[..., 3] > 200)], 75)
    return green(art, np.minimum(lum / roof, 1.08) * ROOF, (lum - roof) * 1.6, p), roof


def black_paint(art, keep, move=0, roof=None):
    """The black SUV: all of it but what is kept, its light stretched to a painted car's."""
    a = np.asarray(art).astype(float)
    lum = luma(a)
    p = np.clip((48 - chroma(a)) / 16, 0, 1) * (1 - inside(art.size, keep, move))
    roof = roof or np.percentile(lum[(p > 0.9) & (a[..., 3] > 200)], 75)
    return green(art, np.minimum((lum / roof) ** 0.85, 1.15) * ROOF, (lum - roof * 1.25) * 0.9, p), roof


def red_paint(art):
    """The motorbike's red, and the helmet's: the white stripe stays white, and so do the rider's skin and the orange lamps."""
    a = np.asarray(art.convert("RGBA")).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    red = np.maximum(r - np.maximum(g, b), 0)
    # a dull dark red is not paint: his brown hair and the shade of his skin; a pale pink is the red beside the white stripe
    p = ((np.abs(g - b) < 0.3 * red + 6) & ((red > 0.45 * r) | (np.maximum(g, b) > 115))).astype(float) * np.clip((red - 4) / 10, 0, 1)
    return green(art, red * 0.95, np.maximum(g, b) - 0.2 * red, p)


def green_paint(art):
    """The owner's new models, drawn in pure green."""
    a = np.asarray(art).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    w = g - np.maximum(r, b)
    return green(art, np.maximum(w, 0), ((r + b) / 2 - 0.27 * w) * 0.85, np.clip((w - 6) / 12, 0, 1))


# The new models: their cell (column, row) on the three sheets, and the badges to paint over (centre and half size, sheet px): the
# closed and open pictures', and the crashed one's where its crumpled nose moved them.
CELLS = {"hatchback": (0, 0), "classic": (1, 0), "pickup": (2, 0), "sport": (3, 0), "jeep": (0, 1), "minivan": (1, 1), "crossover": (2, 1), "convertible": (3, 1)}
BADGES = {
    "hatchback": [(360, 124, 11, 6), (360, 588, 15, 8)],
    "classic": [(1080, 83, 7, 7), (1080, 639, 5, 5)],
    "pickup": [(1800, 54, 15, 6), (1800, 656, 18, 5)],
    "sport": [(2520, 106, 8, 9)],
    "jeep": [],
    "minivan": [(1080, 786, 13, 7), (1080, 1369, 11, 6)],
    "crossover": [(1800, 800, 14, 6), (1800, 1350, 9, 7)],
    "convertible": [(2520, 798, 8, 8), (2520, 1357, 9, 6)],
}
CRASHED_BADGES = {
    "hatchback": [(360, 588, 15, 8)],
    "jeep": [(360, 820, 7, 7)],
    "classic": [(1078, 94, 7, 7), (1080, 639, 5, 5)],
    "pickup": [(1800, 656, 18, 5)],
    "sport": [(2520, 110, 8, 9)],
    "minivan": [(1080, 1369, 11, 6)],
    "crossover": [(1800, 1350, 9, 7)],
    "convertible": [(2520, 821, 9, 9), (2520, 1357, 9, 6)],
}  # where they differ


def painted_over(rgb, badges):
    """Each badge's ellipse filled, row by row, with what is left and right of it."""
    for x, y, rx, ry in badges:
        for j in range(-ry, ry + 1):
            half = int(round(rx * (1 - (j / (ry + 0.5)) ** 2) ** 0.5)) + 1
            row = rgb[y + j]
            left, right = row[x - half - 3:x - half].mean(0), row[x + half + 1:x + half + 4].mean(0)
            t = np.linspace(0, 1, 2 * half + 1)[:, None]
            row[x - half:x + half + 1] = left * (1 - t) + right * t
    return rgb


def morph(mask, *steps):
    """Grow (positive) and shrink (negative) a mask by that many px, in turn."""
    im = Image.fromarray(mask.astype(np.uint8) * 255)
    for n in steps:
        im = im.filter((ImageFilter.MaxFilter if n > 0 else ImageFilter.MinFilter)(2 * abs(n) + 1))
    return np.asarray(im) > 0


def models():
    """{model: {state: its cell of the sheet, magenta out, not yet green}}. dentedOpen: the crashed one with the open door over it."""
    sheets = {s: np.asarray(Image.open(f).convert("RGB")).astype(float) for s, f in MODEL_ART.items()}
    out = {}
    for name, (col, row) in CELLS.items():
        got = {}
        for state, sheet in sheets.items():
            badges = (CRASHED_BADGES if state == "crashed" else BADGES).get(name, BADGES[name])
            rgb = painted_over(sheet.copy(), badges)
            h, w = rgb.shape[0] // 2, rgb.shape[1] // 4
            g = demagenta(Image.fromarray(rgb[row * h:(row + 1) * h, col * w:(col + 1) * w].round().astype(np.uint8)), False).astype(int)
            # magenta seen through a door's window, away from the rim: nothing on these cars is pink or purple
            pink = np.clip(np.minimum(g[..., 0], g[..., 2]) - g[..., 1] - 4, 0, None)
            g[..., 0] -= pink
            g[..., 2] -= pink
            got[state] = g
        closed, opened, crashed = (got[s] for s in ("closed", "open", "crashed"))
        # where the door and its hole are: opened first, or the noise of the two pictures makes islands, then closed by a few px
        door = morph(np.abs(opened - closed).max(-1) > 36, -1, 1, 4, -4)
        door = morph(door, 1)
        both = np.where(door[..., None], opened, crashed)
        out[name] = {s: Image.fromarray(v.astype(np.uint8), "RGBA") for s, v in (("", closed), ("open", opened), ("dented", crashed), ("dentedOpen", both))}
    return out
