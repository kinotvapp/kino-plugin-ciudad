"""Compose game/sprites/ground.png (asphalt, slabs, grass, the plaza's setts) and game/sprites/roofs.png.

Reads tools/ground/{asphalt,slabs,grass,plaza}.jpg, the first three with their -normal.jpg (relief, baked in; the setts and the cobbles have theirs worked out from the photo), and
{teja,cobble,court,concrete,zinc,gravel,felt}.jpg (owner art, 1024x1024; the ground's cover 4x4 map cells each).
ground.png: one 256 px block each, of 4x4 cells of 64 px: 56 px of art and a 4 px gutter that goes on with
the neighbouring art, round the edges of the texture too, so cells join and mipmaps do not bleed.
roofs.png: one tiling piece per painted atlas cell, at the size city-art.mjs copies it (PHOTOS there): the roofs and
covers, then the walls, one floor by one cell each, from tools/ground/facades.jpg (4 x 3 modules). Their glass has alpha
204 (the rest 255), for lit windows later: the shader only cuts below 128.
Usage: python tools/cut_ground.py [--check]
"""
import sys
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
from cut_cars import png_bytes

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "tools" / "ground"
GROUND_PNG = ROOT / "game" / "sprites" / "ground.png"
ROOFS_PNG = ROOT / "game" / "sprites" / "roofs.png"
CELL, GUT = 64, 4
INNER = CELL - 2 * GUT
SIDE = 4 * INNER  # the whole texture, shrunk
SUN = np.array([-0.4, 1.0, 1.2]) / np.linalg.norm([-0.4, 1.0, 1.2])  # x right, y up: from above, a little to the left: it suits the whole day (game/sun.mjs)
LUMA = np.array([0.299, 0.587, 0.114])
# name: relief (most it lights or darkens), sigma of the unevenness taken out, mean colour, contrast, soft limit of
# the bright and dark spots, seamless by blending, source px the sample is shifted, how much of the colour variation stays
TEXTURES = [
    # the photo is greenish: grey, a little cool, nearly the painted #3a3d42
    ("asphalt", 0.07, 48, (60, 62, 66), 1.2, 14, True, 0.0, 0.0),
    # the joint's walls are thinner than a pixel of the result: 0.3 here is about +-12 % of light there
    # its joints are on the wrap already, centred: shifted half a target pixel each falls on one pixel, not on two
    ("slabs", 0.3, 96, (169, 167, 160), 0.9, 80, False, -1024 / SIDE / 2, 1.0),
    ("grass", 0.07, 14, (77, 118, 62), 0.75, 16, True, 0.0, 1.0),
    # grey-green and purple in the photo: a light warm stone, lighter than the pavements; 12 courses, 3 a cell
    ("plaza", 0.3, 96, (191, 184, 168), 0.6, 80, False, 0.0, 0.35),
]
# The pieces of roofs.png, left to right (the order of PHOTOS in city-art.mjs): photo, the (x, y, w, h) taken from it,
# side in the atlas, mean colour, contrast, sigma (crop px) of the unevenness taken out, cross-faded to wrap.
TEJA = ("teja", (84, 98, 511, 512))  # 8 columns and 6 courses; this crop wraps as it is
COBBLE = ("cobble", (114, 22, 512, 512))  # about 6 stones across; wraps as it is
TURF = ("court", (320, 300, 384, 384))
CONCRETE = ("concrete", (0, 440, 512, 512))  # large stains: taken out hard, or they would show cell after cell
ZINC = ("zinc", (285, 530, 202, 202))  # 8 ridges, between two sheets' joints; wraps as it is
PIECES = [
    (*TEJA, 120, (182, 88, 66), 0.75, 96, False),  # the barrio's roofs: red, brown, ochre
    (*TEJA, 120, (146, 100, 72), 0.75, 96, False),
    (*TEJA, 120, (192, 142, 82), 0.75, 96, False),
    # lightened and quiet: it repeats every cell, and La Candelaria's streets stay apart from asphalt
    (*COBBLE, 120, (172, 162, 144), 0.5, 96, False),
    (*TEJA, 56, (170, 100, 70), 0.75, 96, False),  # the colonial roofs
    (*TURF, 56, (58, 128, 98), 0.4, 16, True),  # the court: bluer and more even than the park's grass
    (*CONCRETE, 120, (179, 176, 168), 0.8, 24, True),  # cement paving
    (*CONCRETE, 120, (143, 140, 133), 0.8, 24, True),  # the bare slab of an unfinished floor
    (*CONCRETE, 56, (232, 234, 230), 0.5, 24, True),  # the public buildings' white roof
    (*ZINC, 120, (158, 168, 174), 0.6, 48, False),  # the barrio's zinc
    (*ZINC, 120, (126, 132, 122), 0.6, 48, False),  # the metal sheet roof, greener
    # the flat roofs: gravel very quiet, or it shimmers as the camera moves; felt, 4 whole strips, wraps as it is
    ("gravel", (0, 0, 512, 512), 120, (138, 143, 150), 0.25, 24, True),
    ("felt", (0, 0, 512, 512), 120, (89, 86, 88), 0.8, 96, False),
]

COBBLE_RELIEF = 0.45
WALL_RELIEF = 0.08
MODULE_X, MODULE_Y = (0, 362, 724, 1086, 1448), (0, 362, 723, 1086)  # facades.jpg's modules, a thin line between them
INSET = 5
# White plaster's window frames and sills, which paint does not reach: (x0, y0, x1, y1) in facades.jpg.
BARRED = ((101, 450, 263, 632), (93, 630, 270, 645))
PAIR = ((411, 470, 514, 602), (573, 470, 676, 602), (404, 600, 520, 615), (566, 600, 682, 615))
THREE = ((394, 831, 473, 976), (504, 831, 581, 976), (613, 831, 691, 976), (387, 974, 479, 988), (497, 974, 588, 988), (606, 974, 699, 988))
# The wall pieces, after PIECES and in the order of PHOTOS: (column, row) of the module, side in the atlas, the paint and
# what it leaves alone, and rows the module is moved down (the top fifth of a wall is what a gable's end shows: plain).
WALLS = [((c, 0), 120, None, (), 0) for c in range(4)]  # the city's: beige, brick, concrete offices, cream flats
WALLS += [(m, 120, paint, keep, 0) for paint, (m, keep) in zip(
    ((242, 193, 78), (79, 157, 214), (232, 121, 143), (124, 191, 107), (238, 139, 69), (69, 184, 172), (238, 227, 200), (201, 87, 74)),
    (((0, 1), BARRED), ((1, 1), PAIR)) * 4)]  # the barrio's eight colours, on the two white walls in turn
WALLS += [
    ((2, 1), 120, None, (), 0),  # bare clay block
    ((3, 1), 120, None, (), 0),  # raw cement
    ((2, 2), 120, None, (), 0),  # the towers' glass
    ((1, 2), 120, (178, 92, 68), THREE, 0),  # the school, brick red
    ((0, 2), 56, None, (), 10),  # colonial whitewash
    ((1, 2), 56, None, (), 0),  # police and hospital: their bands are painted over it
    ((1, 2), 56, None, (), 0),
]


def grooves(name):
    """A normal map out of the photo: what is narrow and dark, the joints, lies low; a stone's own tone does not count."""
    pad, size = 64, 25
    lum = np.pad(np.asarray(Image.open(ART / f"{name}.jpg").convert("RGB"), float) @ LUMA, pad, "wrap")
    im = Image.fromarray(np.rint(lum).astype(np.uint8))
    closed = np.asarray(im.filter(ImageFilter.MaxFilter(size)).filter(ImageFilter.MinFilter(size)), float)
    deep = (closed - lum)[pad:-pad, pad:-pad]
    h = -(low(deep, 3) + 2 * low(deep, 9))  # the wide one rounds the stones' edges
    dx, dy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, 1, 0) - np.roll(h, -1, 0)  # y up
    k = 1 / np.percentile(np.hypot(dx, dy), 95)
    return np.dstack([-k * dx, -k * dy, np.ones_like(h)])


def relief(name, strength):
    """The brightness a normal map gives under SUN, against flat ground."""
    path = ART / f"{name}-normal.jpg"
    n = np.asarray(Image.open(path).convert("RGB"), float) / 127.5 - 1 if path.exists() else grooves(name)
    n[..., :2] -= n[..., :2].mean((0, 1))  # the JPEGs lean to one side as a whole
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    d = n @ SUN / SUN[2] - 1
    # each side by its own reach: a JPEG's walls toward the sun are flatter than those away, and would not show
    d = np.where(d > 0, d / np.percentile(d[d > 0], 99), d / np.percentile(-d[d < 0], 99))
    return 1 + strength * np.clip(d, -1, 1)


def low(a, sigma):
    """Gaussian blur that wraps round."""
    f = [np.fft.fftfreq(n) for n in a.shape]
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (f[0][:, None] ** 2 + f[1][None, :] ** 2))
    return np.fft.ifft2(np.fft.fft2(a) * g).real


def seamless(a, band=160):
    """Cross-fades the edges into the same texture moved half way, one axis after the other. The weights keep the
    grain's contrast: a plain average would leave a soft band."""
    for axis in (1, 0):
        n = a.shape[axis]
        t = np.clip(np.minimum(np.arange(n), np.arange(n)[::-1]) / band, 0, 1)
        w = (t * t * (3 - 2 * t)).reshape([n if i == axis else 1 for i in range(3)])
        mean = a.mean((0, 1))
        a = mean + (w * (a - mean) + (1 - w) * (np.roll(a, n // 2, axis) - mean)) / np.sqrt(w * w + (1 - w) ** 2)
    return a


def shrink(a, side, box=None, shift=0.0):
    """The (x, y, w, h) of a (all of it by default), which wraps, at side x side."""
    pad = 64
    wide = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), "wrap").astype(np.float32)
    x, y, w, h = box or (0, 0, a.shape[1], a.shape[0])
    x, y = x + pad + shift, y + pad + shift
    return np.stack([np.asarray(Image.fromarray(wide[..., i]).resize((side, side), Image.BOX, box=(x, y, x + w, y + h)), float) for i in range(3)], 2)


def piece(name, box, side, colour, contrast, sigma, blend):
    """side x side x 4: the photo's own variation, quieter by the contrast, around the colour."""
    x, y, w, h = box
    a = np.asarray(Image.open(ART / f"{name}.jpg").convert("RGB"), float)
    if name == "cobble":
        a = a * relief(name, COBBLE_RELIEF)[..., None]
    a = a[y:y + h, x:x + w]
    if blend:
        a = seamless(a, min(w, h) // 6)
    lum = a @ LUMA
    a = a - (low(lum, sigma) - lum.mean())[..., None]  # it repeats every cell: no patch brighter than another
    small = shrink(a, side)
    mean = small.mean((0, 1))
    out = np.full((side, side, 4), 255, np.uint8)
    out[..., :3] = np.clip(np.rint(np.array(colour) * (1 + contrast * (small / mean - 1))), 0, 255)
    return out


@lru_cache(maxsize=1)
def facades():
    """The sheet of walls with its relief, and where its glass is (which takes none)."""
    a = np.asarray(Image.open(ART / "facades.jpg").convert("RGB"), float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    glass = (b > r + 15) & (b > g) & (a @ LUMA < 90)
    return np.where(glass[..., None], a, a * relief("facades", WALL_RELIEF)[..., None]), glass


def wrapped(a):
    """a with the step between opposite edges shared out over a tenth at each: cross-fading would leave ghost windows."""
    for axis in (0, 1):
        a = np.moveaxis(a, axis, 0).copy()
        n = max(1, len(a) // 10)
        ramp = np.linspace(1, 0, n)[:, None, None]
        step = (a[0] - a[-1]) / 2
        a[:n] -= ramp * step
        a[-n:] += ramp[::-1] * step
        a = np.moveaxis(a, 0, axis)
    return a


def wall(module, side, paint, keep, down):
    """side x side x 4: one floor of one cell."""
    sheet, glass = facades()
    c, r = module
    if module == (2, 2):  # the curtain wall: three panes by one between mullions, stacked twice, so it wraps on them
        box = (slice(835, 961), slice(755, 1056))
        a, mask = np.tile(sheet[box], (2, 1, 1)), np.tile(glass[box], (2, 1))
    else:
        box = (slice(MODULE_Y[r] + INSET, MODULE_Y[r + 1] - INSET), slice(MODULE_X[c] + INSET, MODULE_X[c + 1] - INSET))
        a, mask = sheet[box], glass[box]
    if paint:  # the plaster's grain and shadows stay, a little stronger; the paint a little duller than the pure colour
        lum = a @ LUMA
        shade = 1 + 1.3 * (lum / np.median(lum) - 1)
        colour = np.array(paint, float)
        colour = colour @ LUMA + 0.85 * (colour - colour @ LUMA)
        free = ~mask
        for x0, y0, x1, y1 in keep:
            free[max(0, y0 - box[0].start):max(0, y1 - box[0].start), max(0, x0 - box[1].start):max(0, x1 - box[1].start)] = False
        a = np.where(free[..., None], colour * shade[..., None], a)
    if module != (2, 2):
        a = wrapped(a)
    a, mask = np.roll(a, down, 0), np.roll(mask, down, 0)
    out = np.empty((side, side, 4), np.uint8)
    out[..., :3] = np.clip(np.rint(shrink(a, side)), 0, 255)
    out[..., 3] = np.rint(255 - 51 * shrink(np.dstack([mask.astype(float)] * 3), side)[..., 0])
    return out


def texture(name, strength, sigma, colour, contrast, limit, blend, shift, hues):
    """SIDE x SIDE x 3, tiling."""
    a = np.asarray(Image.open(ART / f"{name}.jpg").convert("RGB"), float)
    if strength:
        a *= relief(name, strength)[..., None]
    lum = a @ LUMA
    a -= (low(lum, sigma) - lum.mean())[..., None]  # no patch brighter than another: it would show every 4 cells
    if blend:  # the grain ones: nor may the grain be coarser in one part than in another
        mean = a.mean((0, 1))
        spread = np.sqrt(low((a @ LUMA - mean @ LUMA) ** 2, sigma))
        a = seamless(mean + (a - mean) * (spread.mean() / spread)[..., None])
    small = shrink(a, SIDE, shift=shift)
    d = small - small.mean((0, 1))
    grey = (d @ LUMA)[..., None]
    d = grey + hues * (d - grey)
    dl = d @ LUMA
    d += (limit * np.tanh(dl / limit) - dl)[..., None]  # dry spots, holes, stray stones
    return np.clip(np.rint(np.array(colour) + contrast * d), 0, 255).astype(np.uint8)


def build():
    out = np.zeros((4 * CELL, 16 * CELL, 4), np.uint8)
    for block, spec in enumerate(TEXTURES):
        a = texture(*spec)
        for j in range(4):
            for i in range(4):
                rows, cols = (np.arange(k * INNER - GUT, (k + 1) * INNER + GUT) % SIDE for k in (j, i))
                x = block * 4 * CELL + i * CELL
                out[j * CELL:(j + 1) * CELL, x:x + CELL, :3] = a[np.ix_(rows, cols)]
                out[j * CELL:(j + 1) * CELL, x:x + CELL, 3] = 255
    pieces = [piece(*spec) for spec in PIECES] + [wall(*spec) for spec in WALLS]
    roofs = np.zeros((max(len(p) for p in pieces), sum(len(p) for p in pieces), 4), np.uint8)
    x = 0
    for p in pieces:
        roofs[:len(p), x:x + len(p)] = p
        x += len(p)
    return {GROUND_PNG: png_bytes(out), ROOFS_PNG: png_bytes(roofs)}


def main():
    for path, data in build().items():
        if "--check" in sys.argv[1:]:
            if not path.exists() or path.read_bytes() != data:
                sys.exit(f"{path.name} is stale: run python tools/cut_ground.py")
            print(f"{path.name} up to date")
        else:
            path.write_bytes(data)
            print(f"wrote {path} ({len(data)} bytes)")


if __name__ == "__main__":
    main()
