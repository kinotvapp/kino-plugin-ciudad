"""Paint the whole city from above into game/sprites/map.webp, 6 px a cell, with no text and no marks: the minimap and the map draw
those over it. From game/assets/city.tmj, in the night tones of the owner's mockup; each kind of cell is one smooth shape (enlarged,
blurred, cut at half), so that its corners are round. tools/map-picture.sha256 says which city it was painted from.

Usage: python tools/make_map.py [--check]   (--check only compares that hash and never writes)
"""
import hashlib
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
CITY = ROOT / "game" / "assets" / "city.tmj"
OUT = ROOT / "game" / "sprites" / "map.webp"
HASH = ROOT / "tools" / "map-picture.sha256"
S = 6  # px a cell
LAND, BLOCK, GRASS, PARK, PLAZA, WATER, ALLEY = "#101a2e", "#1d2a47", "#163629", "#1c4a3a", "#4b4a5e", "#1f69b3", "#33456f"
BUILD, EDGE, ROAD, AVENUE, BUS = "#2f4069", "#3d5080", "#5d709b", "#8697bf", "#e0474c"


def read():
    """The city's layers by name, and the hash of what the picture is painted from."""
    layers = {l["name"]: l for l in json.loads(CITY.read_text(encoding="utf-8"))["layers"]}
    n = lambda v: int(v) if v == int(v) else v  # as JSON.stringify writes it
    rects = lambda name, kind: [[n(o[k]) for k in ("x", "y", "width", "height")] for o in layers[name]["objects"] if o["type"] == kind]
    of = [layers["ground"]["data"], layers["buildings"]["data"], rects("streets", "avenida"), rects("transit", "busway"), rects("transit", "portal")]
    return layers, hashlib.sha256(json.dumps(of, separators=(",", ":")).encode()).hexdigest()


def shape(cells, grow=0.5, soft=0.42):
    """The alpha of a class of cells (rows x columns of bool) as one smooth shape."""
    big = Image.fromarray(np.kron(cells, np.full((S, S), 255)).astype(np.uint8))
    a = np.asarray(big.filter(ImageFilter.GaussianBlur(soft * S)), float)
    return Image.fromarray(np.clip((a - 255 * grow) * 6 + 128, 0, 255).astype(np.uint8))


def paint(layers):
    ground = layers["ground"]
    size = ground["height"], ground["width"]
    g = (np.array(ground["data"], np.int64).reshape(size) & 0x1FFFFFFF) - 1
    b = np.array(layers["buildings"]["data"]).reshape(size) != 0
    b[[0, -1]] = b[:, [0, -1]] = False  # the wall round the map is no house
    out = Image.new("RGB", (size[1] * S, size[0] * S), LAND)

    def lay(colour, mask, dx=0, dy=0):
        if dx or dy:
            mask = mask.transform(mask.size, Image.Transform.AFFINE, (1, 0, -dx, 0, 1, -dy), Image.Resampling.BILINEAR)
        out.paste(colour, mask=mask)

    def cells(name, kind):
        """The cells under the rects of a kind of an object layer."""
        m = np.zeros(size, bool)
        for o in layers[name]["objects"]:
            if o["type"] == kind:
                x, y, w, h = (o[k] / 32 for k in ("x", "y", "width", "height"))
                m[int(y):int(np.ceil(y + h)), int(x):int(np.ceil(x + w))] = True
        return m

    # the lawn beside a street is a garden of the block; far from all it is countryside
    used = np.zeros(size, bool)
    used[5:-4, 4:-4] = ((g != 6) | b)[5:-4, 4:-4]
    near = np.asarray(Image.fromarray(used).convert("L").filter(ImageFilter.MaxFilter(7))) > 0
    lay(BLOCK, shape(near, 0.5, 1.2))
    lay(GRASS, shape(near & (g == 6) & ~b, 0.5, 0.5))
    lay(PARK, shape(g == 2, 0.5, 0.6))
    lay(PLAZA, shape(g == 5, 0.5, 0.4))
    lay(WATER, shape(g == 4, 0.5, 0.7))
    lay(ALLEY, shape(g == 7, 0.42, 0.45))
    house = shape(b, 0.5, 0.18)
    lay("#000000", house.point(lambda v: round(v * 0.35)), S * 0.3, S * 0.35)
    lay(EDGE, house)
    lay(BUILD, house, S * 0.14, S * 0.18)
    road = (g == 0) | (g == 3)
    lay(ROAD, shape(road, 0.46, 0.4))
    lay(AVENUE, shape(cells("streets", "avenida") & road, 0.46, 0.4))

    def red(x0, x1, row):
        """A stripe 0.6 of a cell wide along the middle of a row (in cells), from column x0 to x1."""
        y = np.arange(out.height)
        mid = (row + 0.5) * S
        cover = np.clip(np.minimum(y + 1, mid + 0.3 * S) - np.maximum(y, mid - 0.3 * S), 0, 1)
        mask = np.zeros((out.height, out.width), np.uint8)
        mask[:, round(x0 * S):round(x1 * S)] = np.rint(cover * 0.85 * 255)[:, None]
        lay(BUS, Image.fromarray(mask))

    transit = layers["transit"]["objects"]
    for o in transit:
        if o["type"] == "busway":
            red(o["x"] / 32, (o["x"] + o["width"]) / 32, (o["y"] + o["height"] / 2) / 32 - 0.5)
    # line K: its portals' halls go over both its busways, the lanes beside the median
    k = [o for o in transit if o["type"] == "portal" and any(p["name"] == "lines" and p["value"] == "K" for p in o["properties"])]
    x0, x1 = min(o["x"] for o in k) / 32, max(o["x"] + o["width"] for o in k) / 32
    for row in (k[0]["y"] / 32, (k[0]["y"] + k[0]["height"]) / 32 - 1):
        red(x0, x1, row)
    return out


if __name__ == "__main__":
    layers, digest = read()
    if "--check" in sys.argv:
        assert HASH.read_text().strip() == digest, "the city changed: run python tools/make_map.py"
        print("check ok")
    else:
        paint(layers).save(OUT, "WEBP", quality=90, method=6)
        HASH.write_bytes((digest + "\n").encode())
        print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")
