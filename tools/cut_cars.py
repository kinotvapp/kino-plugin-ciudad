"""Compose game/sprites/sheet.png (Kino's 5x8 grid, his fight cells and the vehicles) and game/vehicles.mjs.

Reads tools/kino/kino-sheet.png and kino-fight-sheet.png (cut_kino.py) and tools/cars/vehicles-sheet.png (owner art).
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
CARS = ROOT / "tools" / "cars" / "vehicles-sheet.png"
SHEET_PNG = ROOT / "game" / "sprites" / "sheet.png"
VEHICLES_MJS = ROOT / "game" / "vehicles.mjs"
W, H, CELL, COLS, ROWS = 1024, 512, 64, 16, 8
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


def add_fight(base):
    """Paste Kino's fight cells into the quantized sheet with its own palette, so nothing already there can shift.
    Returns their dx (see cut_kino.py)."""
    source = Image.open(KINO_FIGHT)
    dx = [int(v) for v in source.text["dx"].split(",")]
    fight = np.asarray(source.convert("RGBA"))
    x, y = FIGHT_COL * CELL, FIGHT_ROW * CELL
    h, w = fight.shape[:2]
    assert not np.asarray(base.convert("RGBA"))[y:y + h, x:x + w, 3].any(), "fight area is not free"
    palette = np.array(base.getpalette("RGBA"), np.int32).reshape(-1, 4)
    colours, inverse = np.unique(fight.reshape(-1, 4), axis=0, return_inverse=True)
    nearest = ((colours[:, None, :].astype(np.int32) - palette[None]) ** 2).sum(axis=2).argmin(axis=1)
    opaque = colours[:, 3] >= 128
    print(f"Kino's fight colours on the sheet palette: largest difference {np.abs(colours[opaque].astype(int) - palette[nearest[opaque]]).max()}")
    base.paste(Image.fromarray(nearest[inverse.ravel()].reshape(h, w).astype(np.uint8), "P"), (x, y))
    return dx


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
    dx = add_fight(base)
    base.save(SHEET_PNG, optimize=True)
    lines = [
        "// GENERATED by tools/cut_cars.py from tools/cars/vehicles-sheet.png. Do not edit.",
        "// Regenerate: python tools/cut_cars.py   (uv normalised to the 1024x512 shared sheet; sizes in world units)",
        f"export const SHEET = {{ w: {W}, h: {H}, cols: {COLS}, rows: {ROWS} }};",
        "// Kino's fight cells: cell i = dir * 5 + k (guard, punch, kick, hurt, down) at column col + i % cols, row row + i // cols.",
        "// dx[i]: draw cell i this many sheet px to the right (negative: left) so that Kino stands where he stood.",
        f"export const KINO_FIGHT = {{ col: {FIGHT_COL}, row: {FIGHT_ROW}, cols: {FIGHT_COLS}, dx: [{', '.join(map(str, dx))}] }};",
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
