"""Build game/sprites/people.png: 60 citizens assembled from parts, seen a bit from above.

Sheet: 32 cols x 19 rows of 64x64, cell i = row * 32 + col; cells 600-607 are empty.
  Look 0..59:  i = look * 10 + d * 2 + step; d = s, se, e, ne, n; step 0 idle, 1 step.
Saved as a 256-colour palette PNG with hard alpha.

Usage: python tools/make_citizens.py          build the sheet
       python tools/make_citizens.py --check  check the built sheet
"""
import io
import random
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tools" / "citizens"
OUT = ROOT / "game" / "sprites" / "people.png"
CELL, COLS, ROWS, FEET = 64, 32, 19, 60
LOOKS, DIRS, STEPS = 60, 5, 2
MAX_BYTES = 900 * 1024

SKIN = ["#FFE0C4", "#F1C27D", "#D9A066", "#B5763F", "#8D5524", "#5C3317"]
HAIR = ["#1F1A17", "#4A2C17", "#8B5A2B", "#D8B25A", "#B5502A", "#9A9A9A"]
TOP = ["#D64541", "#E67E22", "#F4D03F", "#27AE60", "#16A0A0", "#2E86DE", "#8E44AD", "#E86FA0", "#ECECEC"]
BOTTOM = ["#2C3E66", "#3B3B3B", "#7A5C3E", "#B8A678", "#6B2D3A", "#4F6B3A"]
MARKERS = ["#FFD800", "#E00000", "#00C800", "#0050FF"]


def rgb(colour):
    return [int(colour[i:i + 2], 16) for i in (1, 3, 5)]


def cell_box(i):
    x, y = i % COLS * CELL, i // COLS * CELL
    return x, y, x + CELL, y + CELL


def parts(name, cols, rows):
    """Cut a source sheet by equal grid into [row][col] RGBA arrays with hard alpha."""
    a = np.array(Image.open(SRC / f"{name}.png").convert("RGBA"))
    a[a[:, :, 3] < 200] = 0  # drops the glow around the figures
    a[a[:, :, 3] > 0, 3] = 255
    h, w = a.shape[:2]
    out = []
    for r in range(rows):
        row = []
        for c in range(cols):
            sub = a[r * h // rows:(r + 1) * h // rows, c * w // cols:(c + 1) * w // cols]
            ys = np.where((sub[:, :, 3] > 0).sum(axis=1) > 3)[0]
            xs = np.where((sub[:, :, 3] > 0).sum(axis=0) > 3)[0]
            row.append(sub[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1])
        out.append(row)
    return out


def recolour(part, skin, hair, top, bottom):
    """Replace the four marker colours, keeping their shading."""
    c = part[:, :, :3].astype(float)
    r, g, b = c[:, :, 0], c[:, :, 1], c[:, :, 2]
    hi, lo = c.max(axis=2), c.min(axis=2)
    paint = (hi > 25) & (hi - lo > 0.45 * hi)
    out = part.copy()
    for mask, colour, ref in (
        ((r > 1.8 * b) & (g > 0.5 * r) & (r > 0.8 * g), skin, 255),
        ((r > 2 * g) & (r > 2 * b), hair, 224),
        ((g > 1.5 * r) & (g > 1.5 * b), top, 185),
        ((b > 1.5 * r) & (b > 1.3 * g), bottom, 255),
    ):
        m = mask & paint
        out[:, :, :3][m] = np.clip(np.outer(hi[m] / ref, rgb(colour)), 0, 255).round()
    return out


def assemble(body, head):
    """Foreshorten the body and draw a larger head over it. Returns the figure and the neck x inside it."""
    xs = np.where(body[8, :, 3] > 0)[0]
    neck = (xs[0] + xs[-1] + 1) // 2
    body = Image.fromarray(body)
    body = body.resize((body.width, round(body.height * 0.74)), Image.LANCZOS)
    head = Image.fromarray(head)
    head = head.resize((round(head.width * 1.05), round(head.height * 1.05)), Image.LANCZOS)
    hx, hy = neck - head.width // 2, 62 - head.height  # relative to the body's top left
    left, top = min(0, hx), min(0, hy)
    size = (max(body.width, hx + head.width) - left, max(body.height, hy + head.height) - top)
    fig = Image.new("RGBA", size, (0, 0, 0, 0))
    fig.alpha_composite(body, (-left, -top))
    fig.alpha_composite(head, (hx - left, hy - top))
    box = fig.getbbox()
    return fig.crop(box), neck - left - box[0]


def render():
    """The sheet as PNG bytes, and the scale used."""
    bodies = [parts(f"body-{n}", DIRS, 3) for n in range(1, 5)]
    heads = parts("heads-1", DIRS, 4)
    rng = random.Random(7)
    figures = []  # in cell order
    for look in range(LOOKS):
        body, head = bodies[look % 4], (look // 4) % 4
        skin, hair, top, bottom = (rng.choice(p) for p in (SKIN, HAIR, TOP, BOTTOM))
        if head == 3:  # the cap is dyed like a top
            hair = rng.choice(TOP)
        for d in range(DIRS):
            for step in range(STEPS):
                figures.append(assemble(recolour(body[step][d], skin, hair, top, bottom),
                                        recolour(heads[head][d], skin, hair, top, bottom)))
    k = min(FEET / max(f.height for f, _ in figures), (CELL - 2) / max(f.width for f, _ in figures))

    sheet = Image.new("RGBA", (COLS * CELL, ROWS * CELL), (0, 0, 0, 0))
    for i, (f, neck) in enumerate(figures):
        w, h = max(1, round(f.width * k)), max(1, round(f.height * k))
        g = f.resize((w, h), Image.LANCZOS)
        x = min(max(CELL // 2 - round(neck * k), 1), CELL - 1 - w)
        bottom = max(FEET, h + 1)  # a 60 px figure sits one lower to stay off the top border
        cx, cy = cell_box(i)[:2]
        sheet.alpha_composite(g, (cx + x, cy + bottom - h))
    a = np.array(sheet)
    solid = a[:, :, 3] >= 128  # hard alpha
    # Only the opaque pixels are quantized; index 0 is transparent. An RGBA octree speckles the flat colours.
    q = Image.fromarray(a[solid][None, :, :3]).quantize(colors=255, method=Image.Quantize.MEDIANCUT, kmeans=3,
                                                        dither=Image.Dither.NONE)
    index = np.zeros(solid.shape, np.uint8)
    index[solid] = np.asarray(q)[0] + 1
    png = Image.fromarray(index, "P")
    png.putpalette([0, 0, 0] + q.getpalette())
    out = io.BytesIO()
    png.save(out, "PNG", optimize=True, transparency=0)
    return out.getvalue(), k


def build():
    data, k = render()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(data)
    print(f"wrote {OUT} scale={k:.4f} {len(data)} bytes")


def check():
    assert OUT.exists(), f"missing {OUT}"
    data = OUT.read_bytes()
    assert len(data) < MAX_BYTES, f"{len(data)} bytes"
    im = Image.open(OUT)
    assert im.mode == "P", im.mode
    im = im.convert("RGBA")
    assert im.size == (COLS * CELL, ROWS * CELL), im.size
    assert set(np.unique(np.asarray(im)[:, :, 3])) == {0, 255}, "soft alpha"
    cells = [np.asarray(im.crop(cell_box(i))) for i in range(COLS * ROWS)]
    markers = np.array([rgb(m) for m in MARKERS])
    tallest = 0
    for i, cell in enumerate(cells):
        a = cell[:, :, 3]
        if i >= LOOKS * DIRS * STEPS:
            assert not a.any(), f"cell {i} should be empty"
            continue
        assert a.any(), f"empty cell {i}"
        rows = np.where(a.any(axis=1))[0]
        tallest = max(tallest, rows[-1] + 1 - rows[0])
        bottom = rows[-1] + 1
        assert abs(bottom - FEET) <= 1, f"cell {i} feet {bottom}"
        assert not (a[0].any() or a[-1].any() or a[:, 0].any() or a[:, -1].any()), f"cell {i} touches a border"
        opaque = cell[a >= 200][:, :3].astype(int)
        left = (np.abs(opaque[:, None, :] - markers[None]) <= 12).all(axis=2).any()
        assert not left, f"cell {i} has a marker colour"
    assert tallest == FEET, f"tallest figure {tallest}"
    idle = {cells[look * DIRS * STEPS].tobytes() for look in range(LOOKS)}
    assert len(idle) == LOOKS, f"only {len(idle)} different looks"
    assert data == render()[0], "people.png is stale"
    print("check ok")


if __name__ == "__main__":
    check() if "--check" in sys.argv else build()
