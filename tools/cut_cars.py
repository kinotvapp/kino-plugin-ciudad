"""Compose game/sprites/sheet.png (Kino's 5x8 grid, his fight cells, the pigeons, the dogs and cats and the vehicles) and game/vehicles.mjs.

Reads tools/kino/kino-sheet.png and kino-fight-sheet.png (cut_kino.py) and tools/cars/vehicles-sheet.png (owner art).
Pigeons: tools/props/pigeon-sheet.png (3x2: stand, step, peck, wings up, level, down; all facing right).
Dogs and cats: tools/props/dog-sheet.png and cat-sheet.png (4x3: stand, step, other step, sit x front, right side, back;
markers: fur yellow, ears and patches red, collar blue; white and black stay). Recoloured per coat.
Signs over the heads: tools/ui/moods-sheet.png (4x2, see MOOD_NAMES).
Usage: python tools/cut_cars.py [--check]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
KINO = ROOT / "tools" / "kino" / "kino-sheet.png"
KINO_FIGHT = ROOT / "tools" / "kino" / "kino-fight-sheet.png"
FIGHT_COL, FIGHT_ROW, FIGHT_COLS = 5, 4, 11  # where the fight cells start, and their row length
PIGEONS = ROOT / "tools" / "props" / "pigeon-sheet.png"
PIGEON_X, PIGEON_Y, PIGEON_PX = 768, 448, 32  # six cells after Kino's fight cells (columns 12-15, row 7)
PIGEON_STAND = 22  # px width of the standing bird; every pose takes its scale, and the three wing cells still fit at 22
MOOD_ART = ROOT / "tools" / "ui" / "moods-sheet.png"
MOOD_NAMES = ["sad", "angry", "scared", "happy", "love", "surprise", "sleepy", "talking"]
MOOD_W, MOOD_H = 32, 38  # three to a row in the free block at the top right, 8 and 6 px apart
MOOD_CELLS = [(900 + i % 3 * 40, 4 + i // 3 * 44) for i in range(len(MOOD_NAMES))]
PET_ART = {"dog": ROOT / "tools" / "props" / "dog-sheet.png", "cat": ROOT / "tools" / "props" / "cat-sheet.png"}
PET_HEIGHT = {"dog": 52, "cat": 40}  # px of the standing front figure in its 64 px cell: 26 u and 20 u
PET_FIGURES = (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10)  # the sitting back view (11) is left out: the side one serves
PET_FEET = 60  # the people's feet line
PET_NEAR = 16  # levels: a coat colour closer than this to one of the palette needs no entry of its own
# coat key (identity-data.mjs) -> fur, patches, collar
PET_COATS = {
    "dog": {"brown": ((196, 132, 72), (120, 72, 36), (200, 40, 40)), "black": ((52, 50, 54), (150, 92, 48), (40, 120, 220)),
            "spotted": ((236, 226, 208), (188, 124, 62), (40, 160, 90)), "golden": ((226, 178, 104), (200, 140, 70), (200, 40, 40)),
            "grey": ((140, 142, 150), (82, 84, 92), (240, 190, 40))},
    "cat": {"grey": ((128, 132, 142), (84, 88, 98), (200, 40, 40)), "orange": ((230, 150, 66), (190, 104, 34), (40, 120, 220)),
            "black": ((50, 48, 54), (84, 80, 88), (200, 40, 40)), "spotted": ((240, 234, 222), (206, 146, 80), (40, 160, 90)),
            "siamese": ((226, 208, 180), (96, 68, 52), (40, 160, 200))},
}
CARS = ROOT / "tools" / "cars" / "vehicles-sheet.png"
SHEET_PNG = ROOT / "game" / "sprites" / "sheet.png"
VEHICLES_MJS = ROOT / "game" / "vehicles.mjs"
W, H, CELL, COLS, ROWS = 1024, 1024, 64, 16, 16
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
    ("motorbike", "moto", 1557, 1717, 261, 559, 2.1, 2),
    ("delivery-truck", "heavy", 1737, 1933, 202, 622, 7, 1),
    ("police", "car", 1959, 2157, 213, 584, 4.5, 1),
]
# Traffic-light cells in the free area (x 320.., y 200..), index 0 red, 1 yellow, 2 green; 4 px pitch gutter.
LIGHT_X, HEAD_Y, BAR_Y, HEAD_PX, BAR_W, BAR_H, PITCH, POLE_PX = 322, 200, 240, 32, 32, 8, 36, 16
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


def pet_figures(path):
    """The twelve figures of a marker sheet, in reading order, hard alpha (drops the glow), cropped."""
    art = Image.open(path).convert("RGBA")
    out = []
    for i in range(12):
        x, y = i % 4, i // 4
        a = np.array(art.crop((x * art.width // 4, y * art.height // 3, (x + 1) * art.width // 4, (y + 1) * art.height // 3)))
        a[a[:, :, 3] < 200] = 0
        a[a[:, :, 3] > 0, 3] = 255
        g = Image.fromarray(a)
        out.append(g.crop(g.getbbox()))
    return out


def markers(rgb):
    """(fur, patches, collar) masks of the marker art, by hue."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    hi = rgb.max(-1)
    paint = (hi - rgb.min(-1)) > 0.4 * np.maximum(hi, 1)
    blue = paint & (b > r)
    red = paint & ~blue & (g < r * 0.45)
    return paint & ~blue & ~red, red, blue


def coat(figure, colours):
    """The figure in one coat, the shading kept."""
    a = np.array(figure).astype(float)
    hi = a[..., :3].max(-1)
    out = a.copy()
    for mask, colour, ref in zip(markers(a[..., :3]), colours, (255, 220, 255)):
        out[mask, :3] = np.array(colour) * np.clip(hi[mask] / ref, 0, 1)[:, None]
    return Image.fromarray(np.round(out).astype(np.uint8))


def pet_cells(kind):
    """{coat: eleven 64 px cells}. One scale a kind; feet on one line; the frames of a view keep the collar in one place,
    so the body does not shake as the legs move."""
    art = pet_figures(PET_ART[kind])
    k = PET_HEIGHT[kind] / art[0].height
    collar = [np.nonzero(markers(np.array(f)[..., :3].astype(float))[2])[1].mean() for f in art]
    at = {}
    for view in (PET_FIGURES[0:4], PET_FIGURES[4:8], PET_FIGURES[8:]):
        rel = [-collar[i] * k for i in view]  # left edge of each frame, seen from the collar
        anchor = (CELL - max(r + art[i].width * k for r, i in zip(rel, view)) - min(rel)) / 2
        at.update({i: min(max(round(anchor + r), 1), CELL - 1 - round(art[i].width * k)) for r, i in zip(rel, view)})
    out = {}
    for name, colours in PET_COATS[kind].items():
        cells = []
        for i in PET_FIGURES:
            g = coat(art[i], colours)
            g = g.resize((round(g.width * k), round(g.height * k)), Image.LANCZOS)
            assert g.width <= CELL - 2 and g.height <= PET_FEET - 1, f"{kind} figure {i} does not fit: {g.size}"
            cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            cell.alpha_composite(g, (at[i], PET_FEET - g.height))
            a = np.array(cell)
            a[a[:, :, 3] < 128] = 0
            a[a[:, :, 3] > 0, 3] = 255
            cells.append(Image.fromarray(a))
        out[name] = cells
    return out


def pet_at(i):
    """(col, row) of pet cell i: under the first 512 px, from column 4 for four rows (x 0-255, y 512-767 is the buses'), then whole rows."""
    return (4 + i % 12, 8 + i // 12) if i < 48 else ((i - 48) % 16, 12 + (i - 48) // 16)


def make_room(base, colours):
    """Puts `colours` (RGB) in the sheet's full palette: each takes the place of an entry that has a near twin, whose pixels
    move to the twin (a few levels at most, nothing to see). The browns of the pets are nowhere near anything else."""
    palette = np.array(base.getpalette("RGBA"), np.int32).reshape(-1, 4)
    d = ((palette[:, None, :] - palette[None]) ** 2).sum(axis=2).astype(float)
    np.fill_diagonal(d, np.inf)
    to = np.arange(256)
    free, shift = [], 0
    for _ in range(len(colours)):
        i, j = np.unravel_index(np.argmin(d), d.shape)
        shift = max(shift, np.abs(palette[i] - palette[j]).max())
        to[to == i] = j
        d[i, :] = d[:, i] = np.inf  # gone: nobody may move to it
        free.append(i)
    print(f"room for {len(colours)} colours on the palette: nothing already there shifts more than {shift}")
    base.paste(Image.fromarray(to[np.asarray(base)].astype(np.uint8), "P"), (0, 0))
    palette[free] = [[*c, 255] for c in colours]
    base.putpalette(palette.astype(np.uint8).tobytes(), "RGBA")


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


def build():
    cars = Image.open(CARS).convert("RGBA")
    sheet = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sheet.alpha_composite(Image.open(KINO).convert("RGBA"), (0, 0))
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
    fight = Image.open(KINO_FIGHT)
    dx = [int(v) for v in fight.text["dx"].split(",")]  # see cut_kino.py
    add_cells(base, fight, FIGHT_COL * CELL, FIGHT_ROW * CELL, "Kino's fight cells")
    add_cells(base, pigeon_cells(), PIGEON_X, PIGEON_Y, "pigeons")
    for name, cell, (x, y) in zip(MOOD_NAMES, mood_cells(), MOOD_CELLS):
        add_cells(base, cell, x, y, f"sign {name}")
    drawn = {kind: pet_cells(kind) for kind in PET_ART}
    # The coats' own fur and patches, those the palette has nothing near (the art is flat: these are what is seen).
    palette = np.array(base.getpalette("RGBA"), np.int32).reshape(-1, 4)
    opaque = palette[palette[:, 3] >= 250, :3]
    wanted = sorted({c for coats in PET_COATS.values() for colours in coats.values() for c in colours[:2]})
    make_room(base, [c for c in wanted if np.abs(opaque - c).max(axis=1).min() > PET_NEAR])
    pets, n = {}, 0
    for kind, coats in drawn.items():
        pets[kind] = {}
        for name, cells in coats.items():
            pets[kind][name] = n
            for i, cell in enumerate(cells):
                col, r = pet_at(n + i)
                add_cells(base, cell, col * CELL, r * CELL, f"{kind} {name} {i}")
            n += len(cells)
    base.save(SHEET_PNG, optimize=True)
    lines = [
        "// GENERATED by tools/cut_cars.py from tools/cars/vehicles-sheet.png. Do not edit.",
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
        "// Dogs and cats, facing right in the side view: the first of the eleven cells of each coat (front stand, step, other",
        "// step, sit; side the same; back stand, step, other step), and where pet cell i is in the sheet.",
        "export const PETS = {",
        *[f"  {kind}: {{ " + ", ".join(f"{name}: {first}" for name, first in coats.items()) + " }," for kind, coats in pets.items()],
        "};",
        "export const petCol = (i) => (i < 48 ? 4 + (i % 12) : (i - 48) % 16);",
        "export const petRow = (i) => (i < 48 ? 8 + Math.floor(i / 12) : 12 + Math.floor((i - 48) / 16));",
        "export const VEHICLES = [",
    ]
    for vid, kind, (l, t, r, b), length, width, weight in rows:
        lines.append(
            f'  {{ id: "{vid}", kind: "{kind}", u0: {l / W:.6f}, v0: {t / H:.6f}, u1: {r / W:.6f}, v1: {b / H:.6f}, '
            f"length: {length:.2f}, width: {width:.2f}, weight: {weight} }},"
        )
    lines.append("];")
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
