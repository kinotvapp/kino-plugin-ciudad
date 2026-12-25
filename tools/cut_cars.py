"""Compose tools/sheets/sheet.png (the vehicles, the stop bars, the pigeons and the signs) and game/vehicles.mjs.

Reads tools/cars/vehicles-sheet.png and models-{closed,open,crashed}.jpeg (owner art); what takes a colour is painted green (car_paint.py).
Pigeons: tools/props/pigeon-sheet.png (3x2: stand, step, peck, wings up, level, down; all facing right).
Signs over the heads: tools/ui/moods-sheet.png (4x2, see MOOD_NAMES).
The football: tools/props/lamps-sheet.png, cell (0,2) of its 3x2.
The photographs would band in 256 colours: the sheet is written as truecolour.
The vehicles in every state, the effects, Kino on the motorbike, the trunk buses, the ambulance and the patrol car are packed (pack).
Usage: python tools/cut_cars.py [--check]
"""
import struct
import sys
import zlib
from math import atan2, cos, sin
from pathlib import Path
import numpy as np
from PIL import Image, ImageChops, ImageDraw

import car_paint

ROOT = Path(__file__).resolve().parent.parent
PIGEONS = ROOT / "tools" / "props" / "pigeon-sheet.png"
PIGEON_X, PIGEON_Y, PIGEON_PX = 768, 448, 32  # six cells, columns 12-15 of row 7
PIGEON_STAND = 22  # px width of the standing bird; every pose takes its scale, and the three wing cells still fit at 22
BALL_ART = ROOT / "tools" / "props" / "lamps-sheet.png"
BALL_X, BALL_Y, BALL_PX = 4, 4, 32  # the free block at the top left
MOOD_ART = ROOT / "tools" / "ui" / "moods-sheet.png"
MOOD_NAMES = ["sad", "angry", "scared", "happy", "love", "surprise", "sleepy", "talking"]
MOOD_W, MOOD_H = 32, 38  # three to a row in the free block at the top right, 8 and 6 px apart
MOOD_CELLS = [(900 + i % 3 * 40, 4 + i // 3 * 44) for i in range(len(MOOD_NAMES))]
CARS = ROOT / "tools" / "cars" / "vehicles-sheet.png"
SHEET_PNG = ROOT / "tools" / "sheets" / "sheet.png"
VEHICLES_MJS = ROOT / "game" / "vehicles.mjs"
W, H, CELL, COLS, ROWS = 1024, 1024, 64, 16, 16
FIT_W, FIT_H = 60, 184
# What is not packed: the ball, the stop bars, the signs, the pigeons, and what the game itself stamps on the sheet (the bills of
# purse.mjs, the arrow of map-marks.mjs).
RESERVED = [(0, 0, 40, 40), (320, 236, 540, 252), (896, 0, 1024, 224), (768, 448, 960, 480), (0, 320, 128, 384), (192, 320, 256, 384)]
# World units, 32 per 3 m tile. No vehicle is wider than 31: a lane is 32, and two of them side by side are to clear each other. The cars are 1.2
# times as long and wide as they first were, to the scale of the people (the owner's choice); the widest, the SUV, only up to 31.
# id, kind, x0, x1, y0, y1 (source box on the owner sheet), length and width in world units, spawn weight. The traffic is
# made with those sizes: the drawing is fitted to them, not they to the drawing. The seventh figure, a red bus, is not used.
TABLE = [
    ("taxi", "car", 24, 170, 173, 459, 57.50, 31.00, 4),
    ("sedan", "car", 527, 670, 176, 459, 57.60, 30.60, 2.4),  # the silver one: every car of those is painted
    ("suv", "car", 688, 857, 163, 473, 55.04, 31.00, 1.3),
    ("buseta", "heavy", 883, 1045, 92, 526, 85.33, 30, 1),
    ("motorbike", "moto", 1245, 1360, 212, 441, 28, 15.03, 2),  # drawn larger than its body: ZOOM
    ("delivery-truck", "heavy", 1382, 1538, 163, 494, 74.67, 30, 1),
    ("police", "car", 1564, 1710, 176, 461, 57.60, 30.74, 1),  # its box is not used: it is drawn as PATROL_BASE, painted
]
POLICE = TABLE[-1]
TRUCK_ROW = [t[0] for t in TABLE].index("delivery-truck")
# The new models (car_paint.CELLS): id, length in world units, spawn weight. As wide as their drawing gives.
# None longer than the sedan: a longer one swings its corners over the kerb and into the busway's buses (traffic.mjs).
MODELS = [("hatchback", 49, 2.4), ("classic", 57.2, 0.5), ("pickup", 57.6, 0.8), ("sport", 57, 0.25), ("jeep", 57.6, 0.65), ("minivan", 57.6, 0.8), ("crossover", 56.7, 1.6), ("convertible", 57.6, 0.3)]
PX_UNIT = 1.96  # sheet px of a world unit, as the sedan is drawn
PAINTED = {"sedan", "suv", "motorbike", "delivery-truck", *(m[0] for m in MODELS)}  # the game gives each its colour
SQUEEZED = {"buseta", "delivery-truck"}  # drawn as wide for their length as on the owner sheet: the game squeezes them to their width
ZOOM = {"motorbike": 1.08}  # Kino on it is as big as on foot (people are drawn large beside the cars); its body for the walls stays smaller
BEACON = {"police"}  # its roof lights blink (lights.mjs)
# Stop-bar cells at x 320.., y 240, index 0 red, 1 yellow, 2 green; 4 px pitch gutter.
LIGHT_X, BAR_Y, BAR_W, BAR_H, PITCH = 322, 240, 32, 8, 36
DAMAGE = ROOT / "tools" / "cars" / "damage-sheet.png"
EFFECT_ART = ROOT / "tools" / "cars" / "effects-sheet.png"
RIDER_ART = ROOT / "tools" / "kino" / "poses-art.png"  # its sixth row: Kino on the motorbike
BUS_ART = ROOT / "tools" / "cars" / "trunk-buses-sheet.png"
GAP = 4
STATES = ["open", "dented", "dentedOpen"]
FALLEN_TILT = atan2(86, 157)  # radians the lying bike's wheels rise to the right
EFFECT_SIZES = {"smoke": (0, 10, 40), "smokeBig": (1, 26, 72), "glass": (2, 16, 48), "star": (3, 20, 64)}  # column, world width, px width
MADE = ("headlamp",)  # made here: a lamp that is on
BUS_W, BUS_PX = 28, 60
# x0, y0, x1, y1 on the owner sheet, without the mirrors, and the length in world units
BUS_BOXES = {"front": (200, 40, 332, 499, 95.67), "rear": (682, 44, 818, 504, 93.66), "bellows": (167, 699, 358, 843, 21.52), "feeder": (682, 566, 819, 978, 81.76)}
# The ambulance is the delivery truck painted (a blue cross: the red one is a protected emblem). The box's roof in each of the
# truck's source drawings (everyday, open, dented); the paint is placed in the everyday one and follows that roof in the others.
AMB_ROOF = {"": (9, 98, 148, 268), "open": (49, 107, 200, 282), "dented": (8, 108, 157, 282)}
AMB_BLUE = (20, 84, 170, 255)
# The police's cars (the traffic's "police" and the chases' PATROL, one drawing) are the silver sedan painted: white with a broad green stripe and a light bar, with no letters, shield nor the
# colours of any real force's badge.
PATROL_BASE = 1  # in TABLE: the sedan
DAMAGE_COLUMN = {"taxi": 0, "sedan": 3, "suv": 4, "police": 3}  # of the damage sheet
PATROL_GREEN = (34, 150, 86)
LAMPS = [((235, 50, 50), (70, 20, 20)), ((250, 200, 40), (80, 65, 15)), ((60, 220, 90), (20, 70, 30))]


def arrow_bar_cell(state):
    """Stop-bar strip with a dark arrow pointing left (the bar quad is rotated per approach, so left stays the driver's left)."""
    im = bar_cell(2 - state)
    ImageDraw.Draw(im).polygon([(4, 4), (18, 0), (18, 3), (28, 3), (28, 4), (18, 4), (18, 7)], fill=(20, 22, 26, 255))
    return im


def bar_cell(state):
    """Solid strip with a 1 px darker edge."""
    on = LAMPS[state][0]
    im = Image.new("RGBA", (BAR_W, BAR_H), tuple(c * 6 // 10 for c in on) + (255,))
    ImageDraw.Draw(im).rectangle((1, 1, BAR_W - 2, BAR_H - 2), fill=on + (255,))
    return im


def pigeon_art():
    """The six birds of the owner's 3x2 sheet, hard alpha, cropped."""
    art = Image.open(PIGEONS).convert("RGBA")
    birds = []
    for i in range(6):
        x, y = i % 3, i // 3
        a = np.array(art.crop((x * art.width // 3, y * art.height // 2, (x + 1) * art.width // 3, (y + 1) * art.height // 2)))
        g = hard(Image.fromarray(a))
        birds.append(g.crop(g.getbbox()))
    return birds


def centre(m):
    ys, xs = np.nonzero(m)
    return xs.mean(), ys.mean()


def feet_of(g):
    """Centre of the red-pink feet."""
    a = np.asarray(g).astype(int)
    m = (a[:, :, 3] >= 128) & (a[:, :, 0] > 120) & (a[:, :, 0] - a[:, :, 1] > 50) & (a[:, :, 2] > a[:, :, 1] - 5)
    m[:int(a.shape[0] * 0.8)] = False
    return centre(m)


def eye_of(g):
    """Centre of the orange eye (the tucked feet, lower down, are left out)."""
    a = np.asarray(g).astype(int)
    m = (a[:, :, 3] >= 128) & (a[:, :, 0] > 140) & (a[:, :, 0] - a[:, :, 1] > 50) & (a[:, :, 1] - a[:, :, 2] > 15)
    m[int(a.shape[0] * 0.7):] = False
    return centre(m)


def pigeon_cells():
    """The six 32 px cells in a row, one scale. On the ground (stand, step, peck) the feet stay on one line and in one
    place; in the air the eye, which moves with the body and not with the wings, stays in one place."""
    art = pigeon_art()
    k = PIGEON_STAND / art[0].width
    birds = [hard(g.resize((max(1, round(g.width * k)), max(1, round(g.height * k))), Image.LANCZOS)) for g in art]
    feet = [feet_of(g)[0] * k for g in art[:3]]
    x0 = (PIGEON_PX - birds[0].width) // 2 + feet[0]
    at = [(round(x0 - f), PIGEON_PX - 2 - g.height) for g, f in zip(birds[:3], feet)]
    eyes = [tuple(v * k for v in eye_of(g)) for g in art[3:]]
    rel = [(-ex, -ey) for ex, ey in eyes]  # top left of each wing cell's bird, seen from its eye
    lo = [min(r[i] for r in rel) for i in (0, 1)]
    hi = [max(r[i] + g.size[i] for r, g in zip(rel, birds[3:])) for i in (0, 1)]
    anchor = [(PIGEON_PX - hi[i] - lo[i]) / 2 for i in (0, 1)]  # the three together, centred
    at += [(round(anchor[0] + rx), round(anchor[1] + ry)) for rx, ry in rel]
    row = Image.new("RGBA", (6 * PIGEON_PX, PIGEON_PX), (0, 0, 0, 0))
    for i, (g, (x, y)) in enumerate(zip(birds, at)):
        assert x >= 1 and y >= 1 and x + g.width <= PIGEON_PX - 1 and y + g.height <= PIGEON_PX - 1, f"pigeon {i} does not fit"
        row.alpha_composite(g, (i * PIGEON_PX + x, y))
    return row


def mood_cells():
    """The eight signs, hard alpha (drops the glow), one scale, each centred with its point on the cell's foot."""
    art = Image.open(MOOD_ART).convert("RGBA")
    signs = []
    for i in range(len(MOOD_NAMES)):
        x, y = i % 4, i // 4
        a = np.array(art.crop((x * art.width // 4, y * art.height // 2, (x + 1) * art.width // 4, (y + 1) * art.height // 2)))
        a[a[:, :, 3] < 200] = 0
        a[a[:, :, 3] > 0, 3] = 255
        g = Image.fromarray(a)
        signs.append(g.crop(g.getbbox()))
    k = min((MOOD_W - 2) / max(g.width for g in signs), (MOOD_H - 2) / max(g.height for g in signs))
    cells = []
    for g in signs:
        g = g.resize((round(g.width * k), round(g.height * k)), Image.LANCZOS)
        cell = Image.new("RGBA", (MOOD_W, MOOD_H), (0, 0, 0, 0))
        cell.alpha_composite(g, ((MOOD_W - g.width) // 2, MOOD_H - 1 - g.height))
        cells.append(cell)
    return cells


def hard(g):
    """The renderer cuts alpha at 0.5: a pale fringe would show as a halo."""
    a = np.array(g)
    a[:, :, 3] = np.where(a[:, :, 3] >= 128, 255, 0)
    a[a[:, :, 3] == 0] = 0
    return Image.fromarray(a)


def cut(path, box):
    """The drawing in a box of an owner sheet, cropped to what is solid."""
    g = Image.open(path).convert("RGBA").crop(box)
    return g.crop(g.getchannel("A").point(lambda v: 255 if v >= 128 else 0).getbbox())


def cell(path, cols, rows, col, row):
    w, h = Image.open(path).size
    return cut(path, (round(col * w / cols), round(row * h / rows), round((col + 1) * w / cols), round((row + 1) * h / rows)))


def right_gap(g):
    """Columns right of the body: what the mirror takes, measured under it."""
    a = np.asarray(g)[int(g.height * 0.45):int(g.height * 0.9), :, 3] >= 128
    return g.width - np.mean([np.where(row)[0][-1] + 1 for row in a if row.any()])


def ambulance_paint(art, state="", lit=False):
    """The truck's drawing at its source size, painted; lit: the blue half of the light bar is on instead of the red one."""
    w, h = TABLE[TRUCK_ROW][3] - TABLE[TRUCK_ROW][2], TABLE[TRUCK_ROW][5] - TABLE[TRUCK_ROW][4]
    (ax0, ay0, ax1, ay1), (bx0, by0, bx1, by1) = AMB_ROOF[""], AMB_ROOF[state]
    kx, ky = (bx1 - bx0) / (ax1 - ax0), (by1 - by0) / (ay1 - ay0)
    X = lambda f: round(bx0 + (f * w - ax0) * kx)  # f: a fraction of the everyday drawing
    Y = lambda f: round(by0 + (f * h - ay0) * ky)
    white = Image.new("RGBA", art.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(white)
    for x in (.055, .875):  # the box's sides
        d.rectangle((X(x), Y(.32), X(x + .07), Y(.79)), fill=AMB_BLUE)
    cx, cy, r, t = X(.5), Y(.585), round(.27 * w * kx), round(.095 * w * kx)
    d.rectangle((cx - r, cy - t, cx + r, cy + t), fill=AMB_BLUE)
    d.rectangle((cx - t, cy - r, cx + t, cy + r), fill=AMB_BLUE)
    d.rectangle((X(.2), Y(.045), X(.8), Y(.07)), fill=AMB_BLUE)  # the bonnet
    d.rounded_rectangle((X(.16), Y(.325), X(.84), Y(.375)), round(.03 * w), fill=(40, 42, 48, 255))  # light bar, front of the box
    red, blue = ((150, 25, 25, 255), (80, 150, 255, 255)) if lit else ((255, 60, 50, 255), (40, 70, 170, 255))
    d.rounded_rectangle((X(.18), Y(.331), X(.44), Y(.369)), round(.025 * w), fill=red)
    d.rounded_rectangle((X(.56), Y(.331), X(.82), Y(.369)), round(.025 * w), fill=blue)
    d.rectangle((X(.45), Y(.334), X(.55), Y(.366)), fill=(225, 228, 232, 255))
    # the light of the photo (and its dents) stays on the paint
    light = art.convert("L").point(lambda v: min(255, int(v * 1.08)))
    paint = ImageChops.multiply(white.convert("RGB"), Image.merge("RGB", (light,) * 3)).convert("RGBA")
    paint.putalpha(ImageChops.multiply(white.getchannel("A"), art.getchannel("A")))
    out = art.copy()
    out.alpha_composite(paint)
    return out


def patrol_paint(art, lit=False, body=None):
    """The sedan's drawing at its source size, painted; lit: the blue half of the light bar is on instead of the red one.
    body: the width of the car in it, at its right: an open door makes the drawing wider."""
    a = np.array(art).astype(float)
    h, width = a.shape[:2]
    w = body or width
    left = width - w
    rgb = a[:, :, :3]
    lum = rgb @ np.array((0.299, 0.587, 0.114))
    paint = (a[:, :, 3] > 0) & (lum > 88) & (rgb.max(axis=2) - rgb.min(axis=2) < 40)  # the silver: not glass, lamps nor tyres
    y, x = np.mgrid[0:h, 0:width] + 0.5
    x = x - left
    stripe = (np.abs(x / w - 0.5) < 0.17) | ((np.abs(x / w - 0.5) > 0.31) & (y / h > 0.4) & (y / h < 0.75))  # down the middle, and along the doors
    colour = np.where(stripe[..., None], np.array(PATROL_GREEN) * 1.0, np.array((255.0, 255.0, 255.0)))
    a[:, :, :3] = np.where(paint[..., None], np.clip(colour * np.clip(lum * 1.35 / 255, 0, 1)[..., None], 0, 255), rgb)
    out = Image.fromarray(a.round().astype(np.uint8), "RGBA")
    d = ImageDraw.Draw(out)
    X, Y = lambda f: round(left + f * w), lambda f: round(f * h)
    d.rounded_rectangle((X(.23), Y(.43), X(.77), Y(.492)), round(.035 * w), fill=(40, 42, 48, 255))  # light bar, on the roof
    red, blue = ((150, 25, 25, 255), (80, 150, 255, 255)) if lit else ((255, 60, 50, 255), (40, 70, 170, 255))
    d.rounded_rectangle((X(.255), Y(.437), X(.465), Y(.485)), round(.03 * w), fill=red)
    d.rounded_rectangle((X(.535), Y(.437), X(.745), Y(.485)), round(.03 * w), fill=blue)
    return out


def patrol_source(cars):
    """The silver sedan on the owner sheet, painted."""
    _, _, x0, x1, y0, y1, *_ = TABLE[PATROL_BASE]
    return patrol_paint(cars.crop((x0, y0, x1, y1)))


def patrol_damage(state):
    """The silver sedan of the damage sheet in that state, painted."""
    art = cell(DAMAGE, 6, 3, DAMAGE_COLUMN["police"], STATES.index(state))
    closed = cell(DAMAGE, 6, 3, DAMAGE_COLUMN["police"], STATES.index("dented"))
    return patrol_paint(art, body=closed.width if "open" in state.lower() else None)


def drawn(src, length, width, squeezed=False):
    """An everyday vehicle at the sheet's size: in the world's proportions, as it is drawn, but those that are SQUEEZED."""
    aspect = src.height / src.width if squeezed else length / width
    w = min(FIT_W, round(FIT_H / aspect))
    return hard(src.resize((w, round(w * aspect)), Image.LANCZOS))


def body_fit(art, table, everyday):
    """A vehicle in another state at the size of its everyday picture: the same top and bottom, the right side of the body in
    the same column, and on the left as many columns more as the door needs. Returns the picture and its width and dx in the world."""
    (_, _, x0, x1, y0, y1, _, width, _) = table
    ew, eh = everyday.size
    g = hard(art.resize((round(art.width * eh / art.height * (ew / (x1 - x0)) / (eh / (y1 - y0))), eh), Image.LANCZOS))  # squeezed as that one is
    right = round(right_gap(everyday) - right_gap(g))  # its mirror may stick out more or less
    wide = g.width + right
    wide = ew if wide - ew <= 2 else wide  # up to 2 px is the ragged edge of a dent
    out = Image.new("RGBA", (wide, eh), (0, 0, 0, 0))
    out.paste(g, (wide - g.width - right, 0))
    unit = width / ew
    return out, wide * unit, (ew - wide) / 2 * unit


def whole(art, px_w, px_h=None):
    """The drawing px_w wide (in its own proportions, or px_h high), and its height for a width of 1."""
    g = hard(art.resize((round(px_w), round(px_h or px_w * art.height / art.width)), Image.LANCZOS))
    g = g.crop(g.getbbox())
    return g, g.height / g.width


def damaged(vid):
    """The sedan's or SUV's drawings of the damage sheet, painted; the taxi's as they are."""
    col = DAMAGE_COLUMN[vid]
    art = {state: cell(DAMAGE, 6, 3, col, row) for row, state in enumerate(STATES)}
    if vid == "taxi":
        return art
    # dented: the door is shut, so without the seats and the door's inside, the last of the lists
    if vid == "sedan":
        paint = car_paint.grey_paint
        opened = {"keep": car_paint.SILVER_OPEN, "whole": car_paint.SILVER_OPEN_LAMPS}
        right = car_paint.SILVER_OPEN_LAMPS[1:]  # the left lamp is smashed
        shut = {"keep": car_paint.SILVER_OPEN[1:-1], "whole": car_paint.SILVER_CRACKED + right}
        both = {"keep": car_paint.SILVER_OPEN[1:], "whole": car_paint.SILVER_CRACKED + right}
    else:
        paint = car_paint.black_paint
        opened, shut, both = {"keep": car_paint.SUV_OPEN}, {"keep": car_paint.SUV_DENTED[:-2]}, {"keep": car_paint.SUV_DENTED}
    door = art["open"].width - art["dented"].width
    roof = paint(art["dented"], move=door, **shut)[1]  # one light for the three: a car keeps its colour
    return {"open": paint(art["open"], roof=roof, **opened)[0], "dented": paint(art["dented"], move=door, roof=roof, **shut)[0],
            "dentedOpen": paint(art["dentedOpen"], roof=roof, **both)[0]}


def everyday(cars, vid, x0, x1, y0, y1):
    """A vehicle's box on the owner sheet, painted if it is to take a colour."""
    art = cars.crop((x0, y0, x1, y1))
    if vid not in PAINTED:
        return art
    at = art.getchannel("A").point(lambda v: 255 if v >= 128 else 0).getbbox()
    solid = art.crop(at)
    if vid == "motorbike":
        solid = car_paint.red_paint(solid)
    elif vid == "delivery-truck":
        solid = car_paint.grey_paint(solid, car_paint.TRUCK, below=car_paint.BOX_AT[""], whole=car_paint.TRUCK_LAMPS)[0]
    else:
        solid = (car_paint.grey_paint(solid, car_paint.SILVER, whole=car_paint.SILVER_LAMPS) if vid == "sedan" else car_paint.black_paint(solid, car_paint.SUV))[0]
    art.paste(solid, at[:2])
    return art


def model_pieces(name, length, weight, states):
    """A new model: its everyday picture and the three others, all cut by the closed one's box, the door's side further out."""
    box = lambda g: g.getchannel("A").point(lambda v: 255 if v >= 128 else 0).getbbox()
    left, top, right, bottom = box(states[""])
    h = round(length * PX_UNIT)
    w = round(h * (right - left) / (bottom - top))
    unit = length / h
    out = {}
    for state, art in states.items():
        out_left = min(left, box(art)[0])
        wide = w if left - out_left <= 2 else round((right - out_left) * w / (right - left))  # up to 2 px is the ragged edge of a dent
        out_left = left if wide == w else out_left
        t, b = (box(art)[1], box(art)[3]) if "dented" in state else (top, bottom)  # a crumpled nose is shorter: as long as ever, as body_fit does
        g = hard(car_paint.green_paint(art.crop((out_left, t, right, b))).resize((wide, h), Image.LANCZOS))
        fields = {"width": wide * unit, "dx": (w - wide) / 2 * unit} if state else {}
        out[f"{name} {state}".strip()] = g, fields
    return out, w * unit


def lower_half(old):
    """Pictures of the other states and of what is not in the traffic, {name: (image, fields for vehicles.mjs)}. old: the everyday
    vehicles, {id: (its row of TABLE, its picture)}."""
    out = {}
    for vid in DAMAGE_COLUMN:
        for state, art in ({s: patrol_damage(s) for s in STATES} if vid == "police" else damaged(vid)).items():
            g, w, dx = body_fit(art, *old[vid])
            out[f"{vid} {state}"] = g, {"width": w, "dx": dx}
    for col, state, keep, held in ((2, "open", car_paint.TRUCK_OPEN, car_paint.TRUCK_OPEN_LAMPS), (3, "dented", [], car_paint.TRUCK_CRACKED)):
        art = car_paint.grey_paint(cell(EFFECT_ART, 4, 2, col, 0), keep, below=car_paint.BOX_AT[state], whole=held)[0]
        g, w, dx = body_fit(art, *old["delivery-truck"])
        out[f"delivery-truck {state}"] = g, {"width": w, "dx": dx}
    truck = TABLE[TRUCK_ROW]
    _, _, x0, x1, y0, y1, length, width, _ = truck
    src = Image.open(CARS).convert("RGBA").crop((x0, y0, x1, y1))
    for name, lit in (("ambulance", False), ("ambulance lit", True)):
        g = drawn(ambulance_paint(src, lit=lit), length, width, squeezed=True)
        out[name] = g.crop(g.getbbox()), {}
    for col, state in ((2, "open"), (3, "dented")):
        g, w, dx = body_fit(ambulance_paint(cell(EFFECT_ART, 4, 2, col, 0), state), truck, out["ambulance"][0])
        out[f"ambulance {state}"] = g, {"width": w, "dx": dx}
    _, _, x0, x1, y0, y1, *_ = TABLE[PATROL_BASE]
    *_, length, width, _ = POLICE
    g = drawn(patrol_paint(Image.open(CARS).convert("RGBA").crop((x0, y0, x1, y1)), lit=True), length, width)
    out["patrol lit"] = g.crop(g.getbbox()), {}
    moto, standing = old["motorbike"]
    length, tall = moto[6], standing.height
    rider = cut(RIDER_ART, (0, 670, 160, 800))
    for state, art in (("empty", cell(EFFECT_ART, 4, 2, 0, 0)), ("kino", rider)):  # both as long as the everyday one
        g, ratio = whole(car_paint.red_paint(art), tall * art.width / art.height, tall)
        out[f"motorbike {state}"] = g, {"width": length / ratio, "dx": 0}
    art = cell(EFFECT_ART, 4, 2, 1, 0)
    ys, xs = np.nonzero(np.asarray(art)[:, :, 3] >= 128)
    k = length / np.ptp(xs * cos(FALLEN_TILT) - ys * sin(FALLEN_TILT))  # as long from wheel to wheel as the standing one
    g, ratio = whole(car_paint.red_paint(art), art.width * k * tall / length)
    out["motorbike fallen"] = g, {"length": art.width * k * ratio, "width": art.width * k}
    for name, (col, w, px) in EFFECT_SIZES.items():
        g, ratio = whole(cell(EFFECT_ART, 4, 2, col, 1), px)
        out[name] = g, {"w": w, "h": w * ratio}
    yy, xx = np.mgrid[0:16, 0:24] + 0.5
    far = np.clip(np.hypot((xx - 12) / 12, (yy - 8) / 8), 0, 1)[..., None]
    lamp = np.array((255, 255, 250)) * (1 - far) + np.array((255, 236, 178)) * far
    out["headlamp"] = Image.fromarray(np.dstack([lamp, np.where(far[..., 0] < 1, 255, 0)]).round().astype(np.uint8), "RGBA"), {"w": 6, "h": 4}
    for name, (*box, length) in BUS_BOXES.items():
        g, _ = whole(cut(BUS_ART, tuple(box)), BUS_PX, BUS_PX * length / BUS_W)
        out[name] = g, {"length": length, "width": BUS_W}
    return out


def pack(sheet, pieces):
    """Paste the pieces where they first fit, the tallest first, GAP px from each other and from the edges; returns
    {name: (x0, y0, x1, y1)}."""
    taken = np.zeros((H, W), np.int32)
    for x0, y0, x1, y1 in RESERVED:
        taken[y0:y1, x0:x1] = 1
    at = {}
    for name, (g, _) in sorted(pieces.items(), key=lambda p: (-p[1][0].height, -p[1][0].width)):
        bw, bh = g.width + 2 * GAP, g.height + 2 * GAP
        total = np.pad(taken, ((1, 0), (1, 0))).cumsum(0).cumsum(1)
        free = np.argwhere(total[bh:, bw:] - total[:-bh, bw:] - total[bh:, :-bw] + total[:-bh, :-bw] == 0)
        assert len(free), f"{name} does not fit"
        x, y = int(free[0][1]) + GAP, int(free[0][0]) + GAP
        sheet.paste(g, (x, y))
        taken[y:y + g.height, x:x + g.width] = 1
        at[name] = (x, y, x + g.width, y + g.height)
    print(f"packed {len(at)} pictures, down to y {max(b[3] for b in at.values())}")
    return at


def uv_of(box):
    return ", ".join(f"{k}: {v / n:.6f}" for k, v, n in zip(("u0", "v0", "u1", "v1"), box, (W, H, W, H)))


def png_bytes(a):
    """Truecolour PNG with unfiltered rows: flat art deflates 40 % smaller than with PIL's adaptive filters, which it cannot turn off.
    cut_props.py writes its sheet with it."""
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    head = struct.pack(">IIBBBBB", a.shape[1], a.shape[0], 8, 6, 0, 0, 0)
    rows = b"".join(b"\0" + row.tobytes() for row in a)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")


def bleed(sheet, reach=8):
    """The hidden pixels take the colour beside them: the sheet is filtered and mipmapped, which mixes them into the edges."""
    a = np.array(sheet).astype(np.int32)
    rgb, seen = a[:, :, :3], a[:, :, 3] > 0
    for _ in range(reach):
        total, n = np.zeros_like(rgb), np.zeros(seen.shape, np.int32)
        for step in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            near = np.roll(seen, step, (0, 1))
            total += np.roll(rgb, step, (0, 1)) * near[:, :, None]
            n += near
        new = ~seen & (n > 0)
        rgb[new] = total[new] // n[new][:, None]
        seen |= new
    return Image.fromarray(a.astype(np.uint8))


def build():
    cars = Image.open(CARS).convert("RGBA")
    sheet = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    pieces, rows, old = {}, [], {}
    for t in TABLE:
        vid, kind, x0, x1, y0, y1, length, width, weight = t
        g = drawn(patrol_source(cars) if vid == "police" else everyday(cars, vid, x0, x1, y0, y1), length, width, vid in SQUEEZED)
        g = g.crop(g.getbbox())
        pieces[vid], old[vid] = (g, {}), (t, g)
        rows.append((vid, kind, length, width, weight))
    pieces.update(lower_half(old))
    art = car_paint.models()
    for vid, length, weight in MODELS:
        got, width = model_pieces(vid, length, weight, art[vid])
        pieces.update(got)
        rows.append((vid, "car", length, width, weight))
    at = pack(sheet, pieces)
    entries = {}
    for name, (_, fields) in pieces.items():
        entries[name] = f"{{ {', '.join([uv_of(at[name]), *(f'{k}: {v:.2f}' if v else f'{k}: 0' for k, v in fields.items())])} }}"
    light_rects = {"bar": [], "arrowBar": []}
    for i in range(3):
        x = LIGHT_X + i * PITCH
        sheet.alpha_composite(bar_cell(i), (x, BAR_Y))
        light_rects["bar"].append((x, BAR_Y, x + BAR_W, BAR_Y + BAR_H))
    for i in range(2):  # arrow bars: index 0 green, 1 yellow
        x = LIGHT_X + (4 + i) * PITCH
        sheet.alpha_composite(arrow_bar_cell(i), (x, BAR_Y))
        light_rects["arrowBar"].append((x, BAR_Y, x + BAR_W, BAR_Y + BAR_H))
    SHEET_PNG.parent.mkdir(parents=True, exist_ok=True)
    sheet.alpha_composite(pigeon_cells(), (PIGEON_X, PIGEON_Y))
    for sign, (x, y) in zip(mood_cells(), MOOD_CELLS):
        sheet.alpha_composite(sign, (x, y))
    ball, _ = whole(cell(BALL_ART, 3, 2, 2, 0), BALL_PX - 2, BALL_PX - 2)
    sheet.alpha_composite(ball, (BALL_X + (BALL_PX - ball.width) // 2, BALL_Y + (BALL_PX - ball.height) // 2))
    bleed(sheet).save(SHEET_PNG, optimize=True)
    lines = [
        "// GENERATED by tools/cut_cars.py from tools/cars/*.png. Do not edit.",
        "// Regenerate: python tools/cut_cars.py   (uv normalised to the 1024x1024 shared sheet; sizes in world units)",
        f"export const SHEET = {{ w: {W}, h: {H}, cols: {COLS}, rows: {ROWS} }};",
        "// Pigeons, facing right: stand, step, peck, wings up, wings level, wings down.",
        "export const PIGEON = [" + ", ".join(
            f"{{ u0: {(PIGEON_X + i * PIGEON_PX) / W:.6f}, v0: {PIGEON_Y / H:.6f}, u1: {(PIGEON_X + (i + 1) * PIGEON_PX) / W:.6f}, v1: {(PIGEON_Y + PIGEON_PX) / H:.6f} }}"
            for i in range(6)) + "];",
        "// The football, seen from above.",
        f"export const BALL = {{ u0: {BALL_X / W:.6f}, v0: {BALL_Y / H:.6f}, u1: {(BALL_X + BALL_PX) / W:.6f}, v1: {(BALL_Y + BALL_PX) / H:.6f} }};",
        "// Signs over the heads, in sheet px (tools/ui/moods-sheet.png).",
        "export const MOODS = {",
        *[f"  {n}: {{ x: {x}, y: {y}, w: {MOOD_W}, h: {MOOD_H} }}," for n, (x, y) in zip(MOOD_NAMES, MOOD_CELLS)],
        "};",
        "// open, dented, dentedOpen (motorbike: empty, fallen, kino): the vehicle in another state. width: world width to draw it, as long as",
        "// the vehicle unless it has a length; dx: the picture's centre from the vehicle's, across it (negative: left, facing up). zoom: all of its",
        "// pictures are drawn that much larger. paint: the game gives each one its colour, where its drawings are green (car_paint.py).",
        "export const VEHICLES = [",
    ]
    for vid, kind, length, width, weight in rows:
        lines.append(f'  {{ id: "{vid}", kind: "{kind}", {uv_of(at[vid])}, length: {length:.2f}, width: {width:.2f}, weight: {weight}')
        if vid in PAINTED:
            lines[-1] += ", paint: true"
        if vid in BEACON:
            lines[-1] += ", beacon: true"
        if vid in ZOOM:
            lines[-1] += f", zoom: {ZOOM[vid]}"
        states = [f"    {name.split()[1]}: {e}," for name, e in entries.items() if name.startswith(vid + " ")]
        if vid == "police":
            states.insert(0, f"    lit: {entries['patrol lit']},")
        lines[-1] += "," if states else " },"
        lines += [*states, "  },"] if states else []
    lines.append("];")
    _, kind, _, _, _, _, length, width, weight = TABLE[TRUCK_ROW]
    lines += [
        "// The delivery truck as an ambulance; not in VEHICLES, or the traffic would spawn it. lit: the other half of its light bar on.",
        "export const AMBULANCE = {",
        f'  id: "ambulance", kind: "{kind}", {entries["ambulance"][2:-2]}, length: {length:.2f}, width: {width:.2f}, weight: {weight}, beacon: true,',
        *[f"    {s}: {entries['ambulance ' + s]}," for s in ("lit", "open", "dented")],
        "};",
    ]
    _, kind, length, width, weight = next(q for q in rows if q[0] == "police")
    lines += [
        "// The police's car as the chases bring it (patrol.mjs): the drawing of the traffic's \"police\". lit: the other half of its light bar on.",
        "export const PATROL = {",
        f'  id: "patrol", kind: "{kind}", {uv_of(at["police"])}, length: {length:.2f}, width: {width:.2f}, weight: {weight}, beacon: true,',
        f"    lit: {entries['patrol lit']},",
        f"    dented: {entries['police dented']},",
        "};",
    ]
    for const, note, names in (("EFFECTS", "w, h: world size.", (*EFFECT_SIZES, *MADE)), ("BUSES", "Trunk buses, noses up; not in VEHICLES, or the traffic would spawn them.", BUS_BOXES)):
        lines += [f"// {note}", f"export const {const} = {{", *[f"  {n}: {entries[n]}," for n in names], "};"]
    lines.append("// Stop bars, 32x8 px strips: index 0 red, 1 yellow, 2 green; arrowBar: 0 green, 1 yellow left arrow.")
    lines.append("export const LIGHTS = {")
    for name in ("bar", "arrowBar"):
        uv = ", ".join(f"{{ u0: {l / W:.6f}, v0: {t / H:.6f}, u1: {r / W:.6f}, v1: {b / H:.6f} }}" for l, t, r, b in light_rects[name])
        lines.append(f"  {name}: [{uv}],")
    lines.append("};")
    VEHICLES_MJS.write_bytes(("\n".join(lines) + "\n").encode("utf-8"))
    print(f"wrote {SHEET_PNG} and {VEHICLES_MJS}")


def check():
    im = Image.open(SHEET_PNG)
    assert im.size == (W, H), im.size
    before = (SHEET_PNG.read_bytes(), VEHICLES_MJS.read_text(encoding="utf-8"))
    build()
    assert before == (SHEET_PNG.read_bytes(), VEHICLES_MJS.read_text(encoding="utf-8")), "outputs were stale"
    print("check ok")


if __name__ == "__main__":
    if "--check" in sys.argv:
        check()
    else:
        build()
