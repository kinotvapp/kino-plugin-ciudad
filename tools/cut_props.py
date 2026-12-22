"""Compose game/sprites/props.png (yard and street props with their colour variants) and game/props.mjs.

Reads tools/props/yard-sheet.png and tools/props/street-sheet.png (owner art).
Usage: python tools/cut_props.py [--check]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PROPS_PNG = ROOT / "game" / "sprites" / "props.png"
PROPS_MJS = ROOT / "game" / "props.mjs"
W, CELL, ART, COLS = 1024, 128, 120, 8
SHEETS = {"yard": (ROOT / "tools" / "props" / "yard-sheet.png", 4, 2), "street": (ROOT / "tools" / "props" / "street-sheet.png", 3, 2)}

# A recolour is a list of rules (hue from, hue to, new hue, saturation factor, value factor). Only saturated, lit pixels
# match, so outlines, whites and greys survive; scaling S and V keeps the painted shading.
MIN_S, MIN_V = 0.30, 0.15
LEAF = (65, 170)
PINK = (310, 355)
RED = (340, 15)  # wraps through 0; stops before the browns of trunks, posts and wood
BLUE = (185, 250)
# white plastic is the one thing with no hue: rule selected by low saturation instead
WHITE_TO_RED = "white-to-red"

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
        else:
            lo, hi, to, ks, kv = rule
            m = ((h >= lo) & (h < hi)) if lo < hi else ((h >= lo) | (h < hi))
            m &= (s >= MIN_S) & (v >= MIN_V)
            new = rgb_of(np.full(h.shape, float(to)), np.clip(s * ks, 0, 1), np.clip(v * kv, 0, 1))
        out[m] = new[m]
    return np.dstack([out, art[..., 3]])


def cut(sheet, col, row):
    """One sheet cell as float RGBA, alpha binary (drops the glow of the street sheet), cropped to the art."""
    path, cols, rows = SHEETS[sheet]
    im = Image.open(path).convert("RGBA")
    box = (col * im.width // cols, row * im.height // rows, (col + 1) * im.width // cols, (row + 1) * im.height // rows)
    a = np.asarray(im.crop(box), dtype=np.float64) / 255
    a[..., 3] = a[..., 3] >= 200 / 255
    ys, xs = np.nonzero(a[..., 3])
    return a[ys.min(): ys.max() + 1, xs.min(): xs.max() + 1]


def shrink(art):
    """Fit the longest side in ART px: premultiplied so hidden pixels cannot bleed, then a steep alpha for a clean edge."""
    k = ART / max(art.shape[:2])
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


def compose():
    count = sum(len(t[7]) for t in TABLE)
    height = CELL * ((count + COLS - 1) // COLS)
    sheet = Image.new("RGBA", (W, height), (0, 0, 0, 0))
    lines = [
        "// GENERATED by tools/cut_props.py from tools/props/*.png. Do not edit.",
        "// Regenerate: python tools/cut_props.py",
        "// w, h: world size of the art box (centred on the prop). solid: footprint, {dx, dy} = its top-left relative to that",
        "// centre. cells: one per variant, px of props.png, tight to the art.",
        "export const PROPS = {",
    ]
    n = 0
    for pid, src, col, row, size, axis, solid, variants in TABLE:
        art = cut(src, col, row)
        cells = []
        for rules in variants:
            g = shrink(recolour(art, rules))
            l, t, r, b = g.getbbox(alpha_only=True)
            g = g.crop((l, t, r, b))
            x = n % COLS * CELL + (CELL - g.width) // 2
            y = n // COLS * CELL + (CELL - g.height) // 2
            sheet.paste(g, (x, y))
            cells.append(f"{{ u0: {x}, v0: {y}, u1: {x + g.width}, v1: {y + g.height} }}")
            n += 1
        # every variant shares one silhouette, so the last crop stands for all
        w = size if axis == "w" else size * g.width / g.height
        h = size if axis == "h" else size * g.height / g.width
        # even hundredths: half sizes stay exact, so a full footprint never rounds outside the art box
        w, h = round(w / 2, 2) * 2, round(h / 2, 2) * 2
        key = f'"{pid}"' if "-" in pid else pid
        lines.append(f"  {key}: {{ w: {num(w)}, h: {num(h)}, solid: {solid_box(solid, w, h)}, cells: [")
        lines += [f"    {c}," for c in cells]
        lines.append("  ] },")
    lines.append("};")
    return sheet, "\n".join(lines) + "\n"


def build():
    sheet, mjs = compose()
    PROPS_PNG.parent.mkdir(parents=True, exist_ok=True)
    sheet.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(PROPS_PNG, optimize=True)
    PROPS_MJS.write_bytes(mjs.encode("utf-8"))
    print(f"wrote {PROPS_PNG} ({PROPS_PNG.stat().st_size // 1024} KB) and {PROPS_MJS}")


def check():
    before = (PROPS_PNG.read_bytes(), PROPS_MJS.read_bytes())
    build()
    assert before == (PROPS_PNG.read_bytes(), PROPS_MJS.read_bytes()), "outputs were stale"
    print("check ok")


if __name__ == "__main__":
    check() if "--check" in sys.argv else build()
