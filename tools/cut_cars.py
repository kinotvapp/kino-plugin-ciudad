"""Compose game/sprites/sheet.png (Kino's 5x8 grid, his fight cells, the pigeons and the vehicles) and game/vehicles.mjs.

Reads tools/kino/kino-sheet.png and kino-fight-sheet.png (cut_kino.py) and tools/cars/vehicles-sheet.png (owner art).
Pigeons: tools/props/pigeon-sheet.png (3x2: stand, step, peck, wings up, level, down; all facing right).
Signs over the heads: tools/ui/moods-sheet.png (4x2, see MOOD_NAMES).
Lower half: open and dented vehicles, effects, Kino on the motorbike and the trunk buses (see lower_half).
Usage: python tools/cut_cars.py [--check]
"""
import struct
import sys
import zlib
from math import ceil, cos, sin
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
KINO = ROOT / "tools" / "kino" / "kino-sheet.png"
KINO_FIGHT = ROOT / "tools" / "kino" / "kino-fight-sheet.png"
# Kino's walking cells as first published. Only their colours: the upper half's palette is made with them, so redrawing Kino
# never shifts a colour of anybody else.
KINO_PALETTE = ROOT / "tools" / "kino" / "kino-palette.png"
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
HALF = 512  # the upper half, a 256-colour picture of its own
X0, SLOT_W, SLOT_H, FIT_W, FIT_H = 320, 64, 192, 60, 184
UNIT, MAX_W = 32 / 3, 30  # world units per metre (32 per 3 m tile), widest allowed
# id, kind, x0, x1, y0, y1 (source box on the owner sheet), length m, spawn weight
TABLE = [
    ("taxi", "car", 21, 221, 210, 581, 4.5, 4),
    ("sedan-red", "car", 234, 432, 211, 581, 4.5, 3),
    ("sedan-blue", "car", 445, 643, 211, 580, 4.5, 3),
    ("sedan-silver", "car", 654, 850, 212, 581, 4.5, 3),
    ("suv-black", "car", 858, 1085, 196, 599, 4.8, 2),
    ("buseta", "heavy", 1110, 1315, 109, 662, 8, 1),
    ("motorbike", "moto", 1557, 1717, 261, 559, 2.625, 2),  # drawn larger than its body: ZOOM
    ("delivery-truck", "heavy", 1737, 1933, 202, 622, 7, 1),
    ("police", "car", 1959, 2157, 213, 584, 4.5, 1),
]
ZOOM = {"motorbike": 1.2}  # Kino on it is as big as on foot (people are drawn large beside the cars); its body for the walls stays smaller
# Traffic-light cells in the free area (x 320.., y 200..), index 0 red, 1 yellow, 2 green; 4 px pitch gutter.
LIGHT_X, HEAD_Y, BAR_Y, HEAD_PX, BAR_W, BAR_H, PITCH, POLE_PX = 322, 200, 240, 32, 32, 8, 36, 16
DAMAGE = ROOT / "tools" / "cars" / "damage-sheet.png"
EFFECT_ART = ROOT / "tools" / "cars" / "effects-sheet.png"
RIDER_ART = ROOT / "tools" / "ui" / "drive-sheet.png"
BUS_ART = ROOT / "tools" / "cars" / "trunk-buses-sheet.png"
GAP = 4
# Centre of the body in its cell and size against vehicles-sheet.png, fitted on the silhouettes without the mirrors.
DAMAGED = ["taxi", "sedan-red", "sedan-blue", "sedan-silver", "suv-black", "police"]
CAR_FIT, TRUCK_FIT = (151.5, 171.3, 0.7637), (200, 255.3, 1.055)
STATES = ["open", "dented", "dentedOpen"]
FALLEN_TILT = 0.465  # radians the lying bike's wheels rise to the right
EFFECT_SIZES = {"smoke": (0, 10, 40), "smokeBig": (1, 26, 72), "glass": (2, 16, 48), "star": (3, 20, 64)}  # column, world width, px width
BUS_W, BUS_PX = 28, 60
BUS_BOXES = {"front": (242, 42, 168, 574), "rear": (834, 46, 172, 572), "bellows": (200, 852, 242, 186), "feeder": (832, 692, 176, 512)}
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
    """The six birds of the owner's 3x2 sheet, hard alpha (drops the glow around them), cropped."""
    art = Image.open(PIGEONS).convert("RGBA")
    birds = []
    for i in range(6):
        x, y = i % 3, i // 3
        a = np.array(art.crop((x * art.width // 3, y * art.height // 2, (x + 1) * art.width // 3, (y + 1) * art.height // 2)))
        a[a[:, :, 3] < 200] = 0
        a[a[:, :, 3] > 0, 3] = 255
        g = Image.fromarray(a)
        birds.append(g.crop(g.getbbox()))
    return birds


def orange(g, rows=None):
    """Centre (x, y) of the orange pixels, the feet and the beak; in the bottom `rows` share of the bird only, if given."""
    a = np.asarray(g).astype(int)
    m = (a[:, :, 3] >= 128) & (a[:, :, 0] > 180) & (a[:, :, 1] > 70) & (a[:, :, 1] < 200) & (a[:, :, 2] < 90)
    if rows:
        m[:int(a.shape[0] * (1 - rows))] = False
    ys, xs = np.nonzero(m)
    return xs.mean(), ys.mean()


def pigeon_cells():
    """The six 32 px cells in a row, one scale. On the ground (stand, step, peck) the feet stay on one line and in one
    place; in the air the beak, which moves with the body and not with the wings, stays in one place."""
    art = pigeon_art()
    k = PIGEON_STAND / art[0].width
    birds = [g.resize((max(1, round(g.width * k)), max(1, round(g.height * k))), Image.LANCZOS) for g in art]
    feet = [orange(g, 0.2)[0] * k for g in art[:3]]
    x0 = (PIGEON_PX - birds[0].width) // 2 + feet[0]
    at = [(round(x0 - f), PIGEON_PX - 2 - g.height) for g, f in zip(birds[:3], feet)]
    beak = [tuple(v * k for v in orange(g)) for g in art[3:]]
    rel = [(-bx, -by) for bx, by in beak]  # top left of each wing cell's bird, seen from its beak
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


def add_cells(base, cells, x, y, what):
    """Paste RGBA cells into the quantized sheet with its own palette, so nothing already there can shift."""
    cells = np.asarray(cells.convert("RGBA"))
    h, w = cells.shape[:2]
    assert not np.asarray(base.convert("RGBA"))[y:y + h, x:x + w, 3].any(), f"{what}: the area is not free"
    palette = np.array(base.getpalette("RGBA"), np.int32).reshape(-1, 4)
    colours, inverse = np.unique(cells.reshape(-1, 4), axis=0, return_inverse=True)
    nearest = ((colours[:, None, :].astype(np.int32) - palette[None]) ** 2).sum(axis=2).argmin(axis=1)
    opaque = colours[:, 3] >= 128
    print(f"{what}: colours on the sheet palette: largest difference {np.abs(colours[opaque].astype(int) - palette[nearest[opaque]]).max()}")
    base.paste(Image.fromarray(nearest[inverse.ravel()].reshape(h, w).astype(np.uint8), "P"), (x, y))


def solid(path, box):
    """A box of an owner sheet with hard alpha (drops the glow)."""
    a = np.array(Image.open(path).convert("RGBA").crop(box))
    a[a[:, :, 3] < 200] = 0
    a[a[:, :, 3] > 0, 3] = 255
    return Image.fromarray(a)


def cell(path, cols, rows, col, row):
    w, h = Image.open(path).size
    return solid(path, (round(col * w / cols), round(row * h / rows), round((col + 1) * w / cols), round((row + 1) * h / rows)))


def hard(g):
    a = np.array(g)
    a[:, :, 3] = np.where(a[:, :, 3] >= 128, 255, 0)
    a[a[:, :, 3] == 0] = 0
    return Image.fromarray(a)


def body_fit(art, fit, vehicle):
    """A vehicle in another state at the size of its everyday picture, body on body: the same rows and the same right
    side, and on the left as many columns more as the door needs. Returns the picture and its width and dx in the world."""
    (cx, cy, scale), (_, _, x0, x1, y0, y1, *_), (_, _, (l, t, r, b), _, width, _) = fit, *vehicle
    k = (r - l) / ((x1 - x0) * scale)
    right, half_h = (r - l) / 2, (y1 - y0) * scale / 2
    door = ceil((cx - art.getbbox()[0]) * k - right)
    left = right + (door if door > 2 else 0)  # up to 2 px is the ragged edge of a dent
    g = art.resize((round(left + right), b - t), Image.LANCZOS, box=(cx - left / k, cy - half_h, cx + right / k, cy + half_h))
    unit = width / (r - l)
    return hard(g), (left + right) * unit, (right - left) / 2 * unit


def whole(art, px_w):
    """The drawing alone, px_w wide."""
    art = art.crop(art.getbbox())
    return hard(art.resize((round(px_w), round(px_w * art.height / art.width)), Image.LANCZOS)), art.height / art.width


def lower_half(rows):
    """Pictures of the lower half, {name: (image, fields for vehicles.mjs)}. rows: the everyday vehicles, as placed."""
    old = {t[0]: (t, r) for t, r in zip(TABLE, rows)}
    out = {}
    for col, vid in enumerate(DAMAGED):
        for row, state in enumerate(STATES):
            g, w, dx = body_fit(cell(DAMAGE, 6, 3, col, row), CAR_FIT, old[vid])
            out[f"{vid} {state}"] = g, {"width": w, "dx": dx}
    for col, state in ((2, "open"), (3, "dented")):
        g, w, dx = body_fit(cell(EFFECT_ART, 4, 2, col, 0), TRUCK_FIT, old["delivery-truck"])
        out[f"delivery-truck {state}"] = g, {"width": w, "dx": dx}
    _, _, (_, t, _, b), length, _, _ = old["motorbike"][1]
    for state, art in (("empty", cell(EFFECT_ART, 4, 2, 0, 0)), ("kino", cell(RIDER_ART, 2, 2, 1, 1))):  # both as long as the everyday one
        x0, y0, x1, y1 = art.getbbox()
        g, _ = whole(art, (b - t) * (x1 - x0) / (y1 - y0))
        out[f"motorbike {state}"] = g, {"width": length * (x1 - x0) / (y1 - y0), "dx": 0}
    art = cell(EFFECT_ART, 4, 2, 1, 0)
    ys, xs = np.nonzero(np.asarray(art)[:, :, 3])
    k = length / np.ptp(xs * cos(FALLEN_TILT) - ys * sin(FALLEN_TILT))  # as long from wheel to wheel as the standing one
    w = np.ptp(xs) + 1
    g, ratio = whole(art, w * k * (b - t) / length)
    out["motorbike fallen"] = g, {"length": w * k * ratio, "width": w * k}
    for name, (col, w, px) in EFFECT_SIZES.items():
        g, ratio = whole(cell(EFFECT_ART, 4, 2, col, 1), px)
        out[name] = g, {"w": w, "h": w * ratio}
    for name, (x, y, w, h) in BUS_BOXES.items():
        g, ratio = whole(solid(BUS_ART, (x, y, x + w, y + h)), BUS_PX)
        out[name] = g, {"length": BUS_W * ratio, "width": BUS_W}
    return out


def shelve(sheet, pieces):
    """Paste the pieces on their shelves; returns {name: "{ u0.. }" for vehicles.mjs}."""
    entries, y = {}, HALF + GAP
    for shelf in SHELVES:
        x = GAP
        for name in shelf:
            g, fields = pieces[name]
            assert x + g.width + GAP <= W and y + g.height + GAP <= H, f"{name} does not fit"
            sheet.paste(g, (x, y))
            uv = f"u0: {x / W:.6f}, v0: {y / H:.6f}, u1: {(x + g.width) / W:.6f}, v1: {(y + g.height) / H:.6f}"
            entries[name] = f"{{ {uv}, {', '.join(f'{k}: {v:.2f}' if v else f'{k}: 0' for k, v in fields.items())} }}"
            x += g.width + GAP
        print(f"shelf at y {y}: free from x {x}")
        y += max(pieces[n][0].height for n in shelf) + GAP
    print(f"free from y {y}")
    return entries


def png_bytes(a):
    """Truecolour PNG with unfiltered rows: flat art deflates 40 % smaller than with PIL's adaptive filters, which it cannot turn off."""
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    head = struct.pack(">IIBBBBB", a.shape[1], a.shape[0], 8, 6, 0, 0, 0)
    rows = b"".join(b"\0" + row.tobytes() for row in a)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b"")


def build():
    cars = Image.open(CARS).convert("RGBA")
    sheet = Image.new("RGBA", (W, HALF), (0, 0, 0, 0))
    sheet.alpha_composite(Image.open(KINO_PALETTE).convert("RGBA"), (0, 0))
    rows = []
    for i, (vid, kind, x0, x1, y0, y1, metres, weight) in enumerate(TABLE):
        src = cars.crop((x0, y0, x1, y1))
        k = min(FIT_W / src.width, FIT_H / src.height)
        w, h = max(1, round(src.width * k)), max(1, round(src.height * k))
        g = src.resize((w, h), Image.LANCZOS)
        sx = X0 + i * SLOT_W
        px, py = sx + (SLOT_W - w) // 2, (SLOT_H - h) // 2
        sheet.alpha_composite(g, (px, py))
        a = np.asarray(g)[:, :, 3] > 0  # tight box around opaque pixels
        xs, ys = np.where(a.any(axis=0))[0], np.where(a.any(axis=1))[0]
        rect = (px + xs[0], py + ys[0], px + xs[-1] + 1, py + ys[-1] + 1)
        length = metres * UNIT
        width = min(MAX_W, length * (x1 - x0) / (y1 - y0))
        rows.append((vid, kind, rect, length, width, weight))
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
    # 256-colour palette: ~5x smaller, same look; alpha stays in the palette (alpha-tested at 0.5 in the shader)
    base = sheet.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    kino = Image.open(KINO)
    base.paste(base.getpixel((W - 1, HALF - 1)), (0, 0, *kino.size))  # that corner is empty
    add_cells(base, kino, 0, 0, "Kino's walking cells")
    fight = Image.open(KINO_FIGHT)
    dx = [int(v) for v in fight.text["dx"].split(",")]  # see cut_kino.py
    add_cells(base, fight, FIGHT_COL * CELL, FIGHT_ROW * CELL, "Kino's fight cells")
    add_cells(base, pigeon_cells(), PIGEON_X, PIGEON_Y, "pigeons")
    for name, cell, (x, y) in zip(MOOD_NAMES, mood_cells(), MOOD_CELLS):
        add_cells(base, cell, x, y, f"sign {name}")
    full = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    entries = shelve(full, lower_half(rows))
    full = np.array(full)
    # The upper half's palette has no lime, no glass blue: the new art gets 96 of its own, so the file is truecolour.
    drawn = full[:, :, 3] > 0
    q = Image.fromarray(full[drawn][None, :, :3]).quantize(colors=96, method=Image.Quantize.MEDIANCUT, kmeans=4, dither=Image.Dither.NONE)
    full[drawn, :3] = np.asarray(q.convert("RGB"))[0]
    full[:HALF] = np.asarray(base.convert("RGBA"))
    SHEET_PNG.write_bytes(png_bytes(full))
    lines = [
        "// GENERATED by tools/cut_cars.py from tools/cars/*.png. Do not edit.",
        "// Regenerate: python tools/cut_cars.py   (uv normalised to the 1024x1024 shared sheet; sizes in world units)",
        f"export const SHEET = {{ w: {W}, h: {H}, cols: {COLS}, rows: {ROWS} }};",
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
