"""Compose game/sprites/sheet.png (Kino's 5x8 grid, his fight cells, the pigeons and the vehicles) and game/vehicles.mjs.

Reads tools/kino/kino-sheet.png and kino-fight-sheet.png (cut_kino.py) and tools/cars/vehicles-sheet.png (owner art).
Pigeons: tools/props/pigeon-sheet.png (3x2: stand, step, peck, wings up, level, down; all facing right).
Signs over the heads: tools/ui/moods-sheet.png (4x2, see MOOD_NAMES).
The photographs would band in 256 colours: the sheet is written as truecolour.
Lower half: open and dented vehicles, effects, Kino on the motorbike and the trunk buses (see lower_half).
Usage: python tools/cut_cars.py [--check]
"""
import struct
import sys
import zlib
from math import atan2, cos, sin
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
KINO = ROOT / "tools" / "kino" / "kino-sheet.png"
KINO_FIGHT = ROOT / "tools" / "kino" / "kino-fight-sheet.png"
# His steps 5-8, a direction after another: cell i = dir * 4 + step - 5 at column col + i % cols, row row + i // cols.
WALK_COL, WALK_ROW, WALK_COLS = 5, 12, 11
FIGHT_COL, FIGHT_ROW, FIGHT_COLS = 5, 4, 11  # where the fight cells start, and their row length
PIGEONS = ROOT / "tools" / "props" / "pigeon-sheet.png"
PIGEON_X, PIGEON_Y, PIGEON_PX = 768, 448, 32  # six cells after Kino's fight cells (columns 12-15, row 7)
PIGEON_STAND = 22  # px width of the standing bird; every pose takes its scale, and the three wing cells still fit at 22
MOOD_ART = ROOT / "tools" / "ui" / "moods-sheet.png"
MOOD_NAMES = ["sad", "angry", "scared", "happy", "love", "surprise", "sleepy", "talking"]
MOOD_W, MOOD_H = 32, 38  # three to a row in the free block at the top right, 8 and 6 px apart
MOOD_CELLS = [(900 + i % 3 * 40, 4 + i // 3 * 44) for i in range(len(MOOD_NAMES))]
CARS = ROOT / "tools" / "cars" / "vehicles-sheet.png"
SHEET_PNG = ROOT / "game" / "sprites" / "sheet.png"
VEHICLES_MJS = ROOT / "game" / "vehicles.mjs"
W, H, CELL, COLS, ROWS = 1024, 1024, 64, 16, 16
HALF = 512  # where the lower half starts
X0, SLOT_W, SLOT_H, FIT_W, FIT_H = 320, 64, 192, 60, 184
MAX_W = 30  # widest a vehicle may be, in world units (32 per 3 m tile)
# id, kind, x0, x1, y0, y1 (source box on the owner sheet), length and width in world units, spawn weight. The traffic is
# made with those sizes: the drawing is fitted to them, not they to the drawing. The seventh figure, a red bus, is not used.
TABLE = [
    ("taxi", "car", 24, 170, 173, 459, 48, 25.88, 4),
    ("sedan-red", "car", 193, 337, 175, 459, 48, 25.69, 3),
    ("sedan-blue", "car", 361, 505, 176, 459, 48, 25.76, 3),
    ("sedan-silver", "car", 527, 670, 176, 459, 48, 25.50, 3),
    ("suv-black", "car", 688, 857, 163, 473, 51.2, 28.84, 2),
    ("buseta", "heavy", 883, 1045, 92, 526, 85.33, 30, 1),
    ("motorbike", "moto", 1245, 1360, 212, 441, 28, 15.03, 2),  # drawn larger than its body: ZOOM
    ("delivery-truck", "heavy", 1382, 1538, 163, 494, 74.67, 30, 1),
    ("police", "car", 1564, 1710, 176, 461, 48, 25.62, 1),
]
ZOOM = {"motorbike": 1.2}  # Kino on it is as big as on foot (people are drawn large beside the cars); its body for the walls stays smaller
# Traffic-light cells in the free area (x 320.., y 200..), index 0 red, 1 yellow, 2 green; 4 px pitch gutter.
LIGHT_X, HEAD_Y, BAR_Y, HEAD_PX, BAR_W, BAR_H, PITCH, POLE_PX = 322, 200, 240, 32, 32, 8, 36, 16
DAMAGE = ROOT / "tools" / "cars" / "damage-sheet.png"
EFFECT_ART = ROOT / "tools" / "cars" / "effects-sheet.png"
RIDER_ART = ROOT / "tools" / "kino" / "poses-art.png"  # its sixth row: Kino on the motorbike
BUS_ART = ROOT / "tools" / "cars" / "trunk-buses-sheet.png"
GAP = 4
DAMAGED = ["taxi", "sedan-red", "sedan-blue", "sedan-silver", "suv-black", "police"]
STATES = ["open", "dented", "dentedOpen"]
FALLEN_TILT = atan2(86, 157)  # radians the lying bike's wheels rise to the right
EFFECT_SIZES = {"smoke": (0, 10, 40), "smokeBig": (1, 26, 72), "glass": (2, 16, 48), "star": (3, 20, 64)}  # column, world width, px width
BUS_W, BUS_PX = 28, 60
# x0, y0, x1, y1 on the owner sheet, without the mirrors, and the length in world units
BUS_BOXES = {"front": (200, 40, 332, 499, 95.67), "rear": (682, 44, 818, 504, 93.66), "bellows": (167, 699, 358, 843, 21.52), "feeder": (682, 566, 819, 978, 81.76)}
# Shelves of the lower half, top to bottom.
SHELVES = [
    [f"{v} {s}" for v in DAMAGED[:4] for s in STATES] + ["star"],
    [f"{v} {s}" for v in DAMAGED[4:] for s in STATES] + ["motorbike empty", "motorbike fallen", "motorbike kino", "delivery-truck open", "delivery-truck dented", "glass", "smoke", "smokeBig"],
    ["front", "rear", "feeder", "bellows"],
]
LAMPS = [((235, 50, 50), (70, 20, 20)), ((250, 200, 40), (80, 65, 15)), ((60, 220, 90), (20, 70, 30))]


def head_cell(state):
    """Dark rounded head: the lit lamp is one big bright circle, the other two are small dim dots in the corners."""
    k = 4  # supersample
    im = Image.new("RGBA", (HEAD_PX * k, HEAD_PX * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, HEAD_PX * k - 1, HEAD_PX * k - 1), 9 * k, fill=(22, 24, 30, 255), outline=(70, 74, 84, 255), width=k)
    on = LAMPS[state][0]
    c = 16 * k
    d.ellipse((c - 13 * k, c - 13 * k, c + 13 * k, c + 13 * k), fill=on + (90,))
    d.ellipse((c - 10 * k, c - 10 * k, c + 10 * k, c + 10 * k), fill=on + (255,))
    d.ellipse((c - 5 * k, c - 5 * k, c + 5 * k, c + 5 * k), fill=tuple(min(255, v + 90) for v in on) + (255,))
    for i, (cx, cy) in zip([j for j in range(3) if j != state], ((6, 6), (26, 26))):
        d.ellipse(((cx - 2) * k, (cy - 2) * k, (cx + 2) * k, (cy + 2) * k), fill=LAMPS[i][1] + (255,))
    return im.resize((HEAD_PX, HEAD_PX), Image.LANCZOS)


def arrow_head_cell(state):
    """Dark head with one big arrow in the lamp colour (state 0 green, 1 yellow). Drawn pointing right: the head quad is
    rotated to face its approach, which turns "right in the cell" into the driver's left."""
    k = 4
    im = Image.new("RGBA", (HEAD_PX * k, HEAD_PX * k), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, HEAD_PX * k - 1, HEAD_PX * k - 1), 9 * k, fill=(22, 24, 30, 255), outline=(70, 74, 84, 255), width=k)
    on = LAMPS[2 - state][0]
    pts = [(5, 12), (17, 12), (17, 5), (28, 16), (17, 27), (17, 20), (5, 20)]
    d.polygon([(x * k, y * k) for x, y in pts], fill=on + (255,), outline=tuple(min(255, v + 90) for v in on) + (255,), width=k)
    return im.resize((HEAD_PX, HEAD_PX), Image.LANCZOS)


def arrow_bar_cell(state):
    """Stop-bar strip with a dark arrow pointing left (the bar quad is rotated per approach, so left stays the driver's left)."""
    im = bar_cell(2 - state)
    ImageDraw.Draw(im).polygon([(4, 4), (18, 0), (18, 3), (28, 3), (28, 4), (18, 4), (18, 7)], fill=(20, 22, 26, 255))
    return im


def pole_cell():
    """Soft dark disc: the pole's foot and shadow on the sidewalk."""
    k = 4
    im = Image.new("RGBA", (POLE_PX * k, POLE_PX * k), (0, 0, 0, 0))
    ImageDraw.Draw(im).ellipse((0, 0, POLE_PX * k - 1, POLE_PX * k - 1), fill=(10, 10, 14, 200))
    return im.resize((POLE_PX, POLE_PX), Image.LANCZOS)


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
    unit = min(width, MAX_W) / ew
    return out, wide * unit, (ew - wide) / 2 * unit


def whole(art, px_w, px_h=None):
    """The drawing px_w wide (in its own proportions, or px_h high), and its height for a width of 1."""
    g = hard(art.resize((round(px_w), round(px_h or px_w * art.height / art.width)), Image.LANCZOS))
    g = g.crop(g.getbbox())
    return g, g.height / g.width


def lower_half(sheet, rows):
    """Pictures of the lower half, {name: (image, fields for vehicles.mjs)}. rows: the everyday vehicles, as placed on sheet."""
    old = {t[0]: (t, sheet.crop(r[2])) for t, r in zip(TABLE, rows)}
    out = {}
    for col, vid in enumerate(DAMAGED):
        for row, state in enumerate(STATES):
            g, w, dx = body_fit(cell(DAMAGE, 6, 3, col, row), *old[vid])
            out[f"{vid} {state}"] = g, {"width": w, "dx": dx}
    for col, state in ((2, "open"), (3, "dented")):
        g, w, dx = body_fit(cell(EFFECT_ART, 4, 2, col, 0), *old["delivery-truck"])
        out[f"delivery-truck {state}"] = g, {"width": w, "dx": dx}
    moto, standing = old["motorbike"]
    length, tall = moto[6], standing.height
    rider = cut(RIDER_ART, (0, 670, 160, 800))
    for state, art in (("empty", cell(EFFECT_ART, 4, 2, 0, 0)), ("kino", rider)):  # both as long as the everyday one
        g, ratio = whole(art, tall * art.width / art.height, tall)
        out[f"motorbike {state}"] = g, {"width": length / ratio, "dx": 0}
    art = cell(EFFECT_ART, 4, 2, 1, 0)
    ys, xs = np.nonzero(np.asarray(art)[:, :, 3] >= 128)
    k = length / np.ptp(xs * cos(FALLEN_TILT) - ys * sin(FALLEN_TILT))  # as long from wheel to wheel as the standing one
    g, ratio = whole(art, art.width * k * tall / length)
    out["motorbike fallen"] = g, {"length": art.width * k * ratio, "width": art.width * k}
    for name, (col, w, px) in EFFECT_SIZES.items():
        g, ratio = whole(cell(EFFECT_ART, 4, 2, col, 1), px)
        out[name] = g, {"w": w, "h": w * ratio}
    for name, (*box, length) in BUS_BOXES.items():
        g, _ = whole(cut(BUS_ART, tuple(box)), BUS_PX, BUS_PX * length / BUS_W)
        out[name] = g, {"length": length, "width": BUS_W}
    return out


def shelve(sheet, pieces):
    """Paste the pieces on their shelves; returns {name: "{ u0.. }" for vehicles.mjs}."""
    entries, y = {}, HALF + GAP
    for shelf in SHELVES:
        x = GAP
        for name in shelf:
            g, fields = pieces[name]
            assert x + g.width + GAP <= W and y + g.height + GAP <= H, f"{name} does not fit"
            assert x + g.width <= WALK_COL * CELL or y + g.height <= WALK_ROW * CELL, f"{name} is on Kino's steps"
            sheet.paste(g, (x, y))
            uv = f"u0: {x / W:.6f}, v0: {y / H:.6f}, u1: {(x + g.width) / W:.6f}, v1: {(y + g.height) / H:.6f}"
            entries[name] = f"{{ {uv}, {', '.join(f'{k}: {v:.2f}' if v else f'{k}: 0' for k, v in fields.items())} }}"
            x += g.width + GAP
        print(f"shelf at y {y}: free from x {x}")
        y += max(pieces[n][0].height for n in shelf) + GAP
    print(f"free from y {y}")
    return entries


def png_bytes(a):
    """Truecolour PNG with unfiltered rows: flat art deflates 40 % smaller than with PIL's adaptive filters, which it cannot turn off.
    cut_props.py writes its sheet with it."""
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    head = struct.pack(">IIBBBBB", a.shape[1], a.shape[0], 8, 6, 0, 0, 0)
    rows = b"".join(b"\0" + row.tobytes() for row in a)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")


def build():
    cars = Image.open(CARS).convert("RGBA")
    sheet = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rows = []
    for i, (vid, kind, x0, x1, y0, y1, length, width, weight) in enumerate(TABLE):
        src = cars.crop((x0, y0, x1, y1))
        # in the world's proportions, as it is drawn; the two that are capped (MAX_W) are squeezed by the game
        aspect = length / width if width < MAX_W else src.height / src.width
        w = min(FIT_W, round(FIT_H / aspect))
        g = hard(src.resize((w, round(w * aspect)), Image.LANCZOS))
        px, py = X0 + i * SLOT_W + (SLOT_W - g.width) // 2, (SLOT_H - g.height) // 2
        sheet.alpha_composite(g, (px, py))
        l, t, r, b = g.getbbox()
        rows.append((vid, kind, (px + l, py + t, px + r, py + b), length, width, weight))
    light_rects = {"head": [], "bar": [], "arrowHead": [], "arrowBar": []}
    for i in range(3):
        x = LIGHT_X + i * PITCH
        sheet.alpha_composite(head_cell(i), (x, HEAD_Y))
        sheet.alpha_composite(bar_cell(i), (x, BAR_Y))
        light_rects["head"].append((x, HEAD_Y, x + HEAD_PX, HEAD_Y + HEAD_PX))
        light_rects["bar"].append((x, BAR_Y, x + BAR_W, BAR_Y + BAR_H))
    for i in range(2):  # arrow cells after the pole: index 0 green, 1 yellow
        x = LIGHT_X + (4 + i) * PITCH
        sheet.alpha_composite(arrow_head_cell(i), (x, HEAD_Y))
        sheet.alpha_composite(arrow_bar_cell(i), (x, BAR_Y))
        light_rects["arrowHead"].append((x, HEAD_Y, x + HEAD_PX, HEAD_Y + HEAD_PX))
        light_rects["arrowBar"].append((x, BAR_Y, x + BAR_W, BAR_Y + BAR_H))
    px = LIGHT_X + 3 * PITCH
    sheet.alpha_composite(pole_cell(), (px, HEAD_Y))
    light_rects["pole"] = [(px, HEAD_Y, px + POLE_PX, HEAD_Y + POLE_PX)]
    SHEET_PNG.parent.mkdir(parents=True, exist_ok=True)
    kino = Image.open(KINO)  # standing and the 8 steps: the first five stay where they were, the others go to the free block
    sheet.alpha_composite(kino.crop((0, 0, 5 * CELL, kino.height)), (0, 0))
    for d in range(8):
        for step in range(4):
            i = d * 4 + step
            x, y = (5 + step) * CELL, d * CELL
            sheet.alpha_composite(kino.crop((x, y, x + CELL, y + CELL)), ((WALK_COL + i % WALK_COLS) * CELL, (WALK_ROW + i // WALK_COLS) * CELL))
    fight = Image.open(KINO_FIGHT)
    dx = [int(v) for v in fight.text["dx"].split(",")]  # see cut_kino.py
    sheet.alpha_composite(fight, (FIGHT_COL * CELL, FIGHT_ROW * CELL))
    sheet.alpha_composite(pigeon_cells(), (PIGEON_X, PIGEON_Y))
    for sign, (x, y) in zip(mood_cells(), MOOD_CELLS):
        sheet.alpha_composite(sign, (x, y))
    entries = shelve(sheet, lower_half(sheet, rows))
    sheet.save(SHEET_PNG, optimize=True)
    lines = [
        "// GENERATED by tools/cut_cars.py from tools/cars/*.png. Do not edit.",
        "// Regenerate: python tools/cut_cars.py   (uv normalised to the 1024x1024 shared sheet; sizes in world units)",
        f"export const SHEET = {{ w: {W}, h: {H}, cols: {COLS}, rows: {ROWS} }};",
        "// Kino's steps 5-8 (1-4 are columns 1-4 of rows 0-7): cell i = dir * 4 + step - 5 at column col + i % cols, row row + i // cols.",
        f"export const KINO_WALK = {{ col: {WALK_COL}, row: {WALK_ROW}, cols: {WALK_COLS} }};",
        "// Kino's fight cells: cell i = dir * 5 + k (guard, punch, kick, hurt, down) at column col + i % cols, row row + i // cols.",
        "// dx[i]: draw cell i this many sheet px to the right (negative: left) so that Kino stands where he stood.",
        f"export const KINO_FIGHT = {{ col: {FIGHT_COL}, row: {FIGHT_ROW}, cols: {FIGHT_COLS}, dx: [{', '.join(map(str, dx))}] }};",
        "// Pigeons, facing right: stand, step, peck, wings up, wings level, wings down.",
        "export const PIGEON = [" + ", ".join(
            f"{{ u0: {(PIGEON_X + i * PIGEON_PX) / W:.6f}, v0: {PIGEON_Y / H:.6f}, u1: {(PIGEON_X + (i + 1) * PIGEON_PX) / W:.6f}, v1: {(PIGEON_Y + PIGEON_PX) / H:.6f} }}"
            for i in range(6)) + "];",
        "// Signs over the heads, in sheet px (tools/ui/moods-sheet.png).",
        "export const MOODS = {",
        *[f"  {n}: {{ x: {x}, y: {y}, w: {MOOD_W}, h: {MOOD_H} }}," for n, (x, y) in zip(MOOD_NAMES, MOOD_CELLS)],
        "};",
        "// open, dented, dentedOpen (motorbike: empty, fallen, kino): the vehicle in another state. width: world width to draw it, as long as",
        "// the vehicle unless it has a length; dx: the picture's centre from the vehicle's, across it (negative: left, facing up). zoom: all of its",
        "// pictures are drawn that much larger.",
        "export const VEHICLES = [",
    ]
    for vid, kind, (l, t, r, b), length, width, weight in rows:
        lines.append(
            f'  {{ id: "{vid}", kind: "{kind}", u0: {l / W:.6f}, v0: {t / H:.6f}, u1: {r / W:.6f}, v1: {b / H:.6f}, '
            f"length: {length:.2f}, width: {width:.2f}, weight: {weight}"
        )
        if vid in ZOOM:
            lines[-1] += f", zoom: {ZOOM[vid]}"
        states = [f"    {name.split()[1]}: {e}," for name, e in entries.items() if name.split()[0] == vid]
        lines[-1] += "," if states else " },"
        lines += [*states, "  },"] if states else []
    lines.append("];")
    for const, note, names in (("EFFECTS", "w, h: world size.", EFFECT_SIZES), ("BUSES", "Trunk buses, noses up; not in VEHICLES, or the traffic would spawn them.", BUS_BOXES)):
        lines += [f"// {note}", f"export const {const} = {{", *[f"  {n}: {entries[n]}," for n in names], "};"]
    lines.append("// Traffic lights: index 0 red, 1 yellow, 2 green (head 32x32 px cell, bar 32x8 px strip); arrowHead/arrowBar: 0 green, 1 yellow left arrow.")
    lines.append("export const LIGHTS = {")
    for name in ("head", "bar", "pole", "arrowHead", "arrowBar"):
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
