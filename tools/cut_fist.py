"""Cut the owner's fist button (tools/ui/fist-sheet.png: normal left, pressed right) into game/sprites/fist.png,
two 192x192 cells.
And the rob sheet (tools/ui/rob-sheet.png, 2x2: button, pressed, bundle of notes, coin) into game/sprites/rob.png, four
cells; the fourth holds Kino's face for the corner of the screen instead of the coin (health-hud.mjs): the head and shoulders
of his large drawing, as make_web_icons.py, in its marker colours. And the wheel and the way out (tools/ui/drive-sheet.png, 2x2: wheel, pressed, way out, Kino on the bike) into
game/sprites/wheel.png and getout.png, two cells each. Everything outside each circle (loose specks, ragged rim) is dropped under a clean round mask.
Of the buttons only the white drawing is kept (and the green notes): the game draws the disc under it (ui-look.mjs orb).

Usage: python tools/cut_fist.py [--check]   (--check compares in memory and never writes)
"""
import io
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tools" / "ui" / "fist-sheet.png"
OUT = ROOT / "game" / "sprites" / "fist.png"
ROB_SRC = ROOT / "tools" / "ui" / "rob-sheet.png"
ROB_OUT = ROOT / "game" / "sprites" / "rob.png"
DRIVE_SRC = ROOT / "tools" / "ui" / "drive-sheet.png"
WHEEL_OUT, GETOUT_OUT = ROOT / "game" / "sprites" / "wheel.png", ROOT / "game" / "sprites" / "getout.png"
CELL, SS = 192, 4  # cell size, supersample of the mask edge
FACE_SRC, FACE_BOX = ROOT / "tools" / "kino" / "alto" / "kino-stand.png", (128, 52, 272, 196)  # FACE_BOX: as make_web_icons.py


def circle(a):
    """(cx, cy, rx, ry) of the white ring's outer edge in one half of the sheet (RGBA array). Rays go out from the
    middle of the opaque area through the plain disc into the ring; where each leaves the ring is a point of the edge."""
    opaque = a[:, :, 3] > 128
    white = opaque & (a[:, :, :3].min(axis=2) > 220)
    xs = np.where(opaque.sum(axis=0) > a.shape[0] // 4)[0]  # specks never fill a quarter of a column
    ys = np.where(opaque.sum(axis=1) > a.shape[1] // 4)[0]
    cx, cy = (xs[0] + xs[-1]) / 2, (ys[0] + ys[-1]) / 2
    r = (ys[-1] - ys[0]) / 2
    pts = []
    for t in np.linspace(0, 2 * np.pi, 720, endpoint=False):
        d = np.arange(0.85 * r, 1.2 * r)  # starts outside the glove, inside the ring
        x = np.clip(np.rint(cx + d * np.cos(t)).astype(int), 0, a.shape[1] - 1)
        y = np.clip(np.rint(cy + d * np.sin(t)).astype(int), 0, a.shape[0] - 1)
        ring = np.argmax(white[y, x])
        out = ring + np.argmin(white[y, x][ring:])
        pts.append((x[out], y[out]))
    x, y = np.array(pts, float).T
    keep = np.ones(len(x), bool)
    for _ in range(3):  # axis-aligned ellipse by least squares, dropping the rays a ragged bit pushed out
        A = np.c_[y * y, x, y, np.ones_like(x)]
        b, c, d, e = np.linalg.lstsq(A[keep], -(x * x)[keep], rcond=None)[0]
        ex, ey = -c / 2, -d / (2 * b)
        k = ex * ex + b * ey * ey - e
        rx, ry = np.sqrt(k), np.sqrt(k / b)
        err = np.hypot((x - ex) / rx, (y - ey) / ry) - 1
        keep = np.abs(err) < 0.01
    return ex, ey, rx, ry


def cell(half):
    cx, cy, rx, ry = circle(np.asarray(half))
    inx, iny = rx - 3, ry - 3  # just inside the ring's edge
    flat = Image.alpha_composite(Image.new("RGBA", half.size, (255, 255, 255, 255)), half)  # no pinholes
    g = flat.resize((CELL, CELL), Image.LANCZOS, box=(cx - inx, cy - iny, cx + inx, cy + iny))
    mask = Image.new("L", (CELL * SS, CELL * SS), 0)
    ImageDraw.Draw(mask).ellipse((SS // 2, SS // 2, CELL * SS - SS // 2 - 1, CELL * SS - SS // 2 - 1), fill=255)
    g.putalpha(mask.resize((CELL, CELL), Image.LANCZOS))
    return g


def bare(g):
    """A button without its disc, its black lines and its ring."""
    a = np.array(g).astype(float)
    y, x = np.mgrid[0:CELL, 0:CELL] + 0.5 - CELL / 2
    inside = np.clip(CELL * 0.45 - np.hypot(x, y), 0, 1)  # the ring is beyond
    a[:, :, 3] *= np.clip((a[:, :, :3].max(axis=2) - 60) / 100, 0, 1) * inside
    a[a[:, :, 3] == 0] = 0
    return Image.fromarray(a.astype(np.uint8))


def build():
    """The PNG file's bytes."""
    src = Image.open(SRC).convert("RGBA")
    w = src.width // 2
    out = Image.new("RGBA", (CELL * 2, CELL), (0, 0, 0, 0))
    for i in range(2):
        out.paste(bare(cell(src.crop((i * w, 0, (i + 1) * w, src.height)))), (i * CELL, 0))
    png = io.BytesIO()
    out.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(png, "PNG", optimize=True)
    return png.getvalue()


def thing(quarter):
    """The bundle or the coin: the glow cut off, cropped, centred in a cell of its own."""
    a = np.array(quarter)
    a[a[:, :, 3] < 200] = 0
    a[a[:, :, 3] > 0, 3] = 255
    g = Image.fromarray(a)
    g = g.crop(g.getbbox())
    k = (CELL - 4) / max(g.size)
    g = g.resize((round(g.width * k), round(g.height * k)), Image.LANCZOS)  # smooth edges again
    out = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    out.paste(g, ((CELL - g.width) // 2, (CELL - g.height) // 2))
    return out


def build_rob():
    """rob.png's bytes."""
    src = Image.open(ROB_SRC).convert("RGBA")
    w, h = src.width // 2, src.height // 2
    quarters = [src.crop((x * w, y * h, (x + 1) * w, (y + 1) * h)) for y in range(2) for x in range(2)]
    out = Image.new("RGBA", (CELL * 4, CELL), (0, 0, 0, 0))
    for i, q in enumerate(quarters):
        if i < 2:  # a button: the glow cut off before its ring is looked for
            a = np.array(q)
            a[a[:, :, 3] < 200] = 0
            q = Image.fromarray(a)
        if i < 3:
            out.paste(bare(cell(q)) if i < 2 else thing(q), (i * CELL, 0))
    out.paste(Image.open(FACE_SRC).convert("RGBA").crop(FACE_BOX), (3 * CELL, 0))  # as large as it is drawn: 144 px
    png = io.BytesIO()
    out.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(png, "PNG", optimize=True)
    return png.getvalue()


def pressed(g):
    """The way out has no pressed drawing: its dark disc turns red like the wheel's, the lines stay black."""
    a = np.array(g).astype(float)
    grey = a[:, :, :3].mean(axis=2)
    for c, red in enumerate((231, 48, 48)):
        a[:, :, c] = np.interp(grey, [0, 14, 40, 255], [0, 0, red, 255])
    return Image.fromarray(a.astype(np.uint8))


def build_drive():
    """The bytes of wheel.png and getout.png."""
    src = Image.open(DRIVE_SRC).convert("RGBA")
    w, h, cells = src.width // 2, src.height // 2, []
    for x, y in ((0, 0), (1, 0), (0, 1)):
        a = np.array(src.crop((x * w, y * h, (x + 1) * w, (y + 1) * h)))
        a[a[:, :, 3] < 200] = 0  # the glow
        cells.append(cell(Image.fromarray(a)))
    pngs = []
    for pair in (cells[:2], (cells[2], pressed(cells[2]))):
        out = Image.new("RGBA", (CELL * 2, CELL), (0, 0, 0, 0))
        for i, c in enumerate(pair):
            out.paste(bare(c), (i * CELL, 0))
        png = io.BytesIO()
        out.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(png, "PNG", optimize=True)
        pngs.append(png.getvalue())
    return pngs


def rgba(data):
    return np.asarray(Image.open(io.BytesIO(data)).convert("RGBA"))


if __name__ == "__main__":
    if "--check" in sys.argv:
        assert np.array_equal(rgba(OUT.read_bytes()), rgba(build())), "game/sprites/fist.png is stale"
        assert np.array_equal(rgba(ROB_OUT.read_bytes()), rgba(build_rob())), "game/sprites/rob.png is stale"
        for path, data in zip((WHEEL_OUT, GETOUT_OUT), build_drive()):
            assert np.array_equal(rgba(path.read_bytes()), rgba(data)), f"{path.name} is stale"
        print("check ok")
    else:
        OUT.write_bytes(build())
        print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")
        ROB_OUT.write_bytes(build_rob())
        print(f"wrote {ROB_OUT} ({ROB_OUT.stat().st_size} bytes)")
        for path, data in zip((WHEEL_OUT, GETOUT_OUT), build_drive()):
            path.write_bytes(data)
            print(f"wrote {path} ({len(data)} bytes)")
