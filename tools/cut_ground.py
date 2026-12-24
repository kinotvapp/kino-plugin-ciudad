"""Compose tools/sheets/ground.png (what is under people's feet) and tools/sheets/roofs.png.

Reads tools/ground/{asphalt,slabs,grass,plaza}.jpg and
{teja,cobble,court,concrete,zinc,gravel,felt}.jpg (owner art, 1024x1024; the ground's cover 4x4 map cells each).
No light is baked in, only the joints a little darker: the relief is in the normal maps (normals.py).
ground.png: 4 x 2 blocks of 512 px: asphalt, slabs, grass, the plaza's setts; cobbles, the buses' lane, a block of
smaller surfaces (SMALL) and the marks laid over the ground (ground_marks.py). A block has 4x4 cells of 128 px: 112 px of art
and an 8 px gutter that goes on with the neighbouring art, round the edges of the texture too, so cells join and mipmaps
do not bleed.
roofs.png: one tiling piece per painted atlas cell, at the size city-art.mjs copies it (PHOTOS there): the roofs and
covers, the things of tools/ground/parts.png (PARTS), then the walls, one floor by one cell each, from tools/ground/facades.jpg (4 x 3 modules). Their glass has alpha
204 (the rest 255), for lit windows later: the shader only cuts below 128. Last, the ground floors and the other windows, from
facades-2.jpg: the city's (CITY2, one floor by one cell) and the barrio's (HOUSE2 in each of its eight colours), half as tall as wide,
two to a column, as a wall's height is what the camera sees least of. At the very end, the signs the owner drew (tools/signs, SIGNS), as they are.
Usage: python tools/cut_ground.py [--check]
"""
import sys
from functools import lru_cache
from io import BytesIO
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
from cut_cars import png_bytes
from facade_relief import blur, height, height2
import normals
from normals import cavity, delit
from ground_marks import marks, noise, step
import roof_relief

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "tools" / "ground"
GROUND_PNG = ROOT / "tools" / "sheets" / "ground.png"
ROOFS_PNG = ROOT / "tools" / "sheets" / "roofs.png"
CELL, GUT = 128, 8
INNER = CELL - 2 * GUT
SIDE = 4 * INNER  # the whole texture, shrunk
LUMA = np.array([0.299, 0.587, 0.114])
# name: joints darkened (1) or not (0), sigma of the unevenness taken out, mean colour, contrast, soft limit of
# the bright and dark spots, seamless by blending, how much of the colour variation stays
TEXTURES = [
    # the photo is greenish: grey, a little cool, nearly the painted #3a3d42
    ("asphalt", 0, 48, (62, 64, 68), 1.2, 20, True, 0.0),
    ("slabs", 1, 96, (168, 166, 159), 0.95, 90, False, 1.0),
    ("grass", 0, 14, (77, 115, 62), 0.8, 22, True, 1.0),
    # grey-green and purple in the photo: a light warm stone, lighter than the pavements; 12 courses, 3 a cell
    ("plaza", 1, 96, (188, 181, 165), 0.62, 80, False, 0.35),
]
SLAB_TONES = 0.035  # how far a slab's tone goes from the next one's
LANE = (127, 49, 45)  # the paint of the buses' lane
# The block of small surfaces: where each starts, in cells, and how many it has a side before it repeats.
SMALL = {"court": (0, 0, 2), "cement": (2, 0, 2), "earth": (0, 2, 2), "red": (2, 2, 1), "yellow": (3, 2, 1), "flags0": (2, 3, 1), "flags1": (3, 3, 1)}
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

# The owner's photographs of things, after PIECES: the (x, y, w, h) taken from parts.png (clear of its magenta lines) and
# what is done to it: nothing, joined edge to edge, the same turned, or only the canvas's folds as shade, and those turned.
PARTS = [
    ((148, 15, 233, 486), "asis"),  # the door with its frame
    ((515, 9, 506, 493), "asis"),  # the garage's roller gate
    ((1070, 141, 391, 162), "tile"),  # the yard walls' brick: 4 bricks by 5 courses
    ((45, 546, 420, 276), "tile"),  # jetty boards: 6 whole ones, short of the nails at their ends
    ((45, 546, 420, 276), "turned"),
    ((540, 616, 460, 301), "tile"),  # three whole steps
    ((1030, 516, 500, 504), "shade"),  # the awnings' canvas
    ((1030, 516, 500, 504), "shade-turned"),
]
FOLD = 2.2  # how much deeper the canvas's folds are than in the photo
INNER_WALL, HALF_WALL = 120, 56  # a wall cell's art in the atlas, and the height of the barrio's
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


# The second sheet. A module is (column, row) of its 4 x 3; the wall each is toned to, a module of the first sheet.
MODULE2, INSET2 = 512, 5
BEIGE, BRICKS, CONCRETES, CREAM = 0, 1, 2, 3  # columns of facades.jpg's first row
CITY2 = (  # the order of PHOTOS in city-art.mjs
    ((0, 0), BEIGE), ((0, 0), CREAM), ((1, 0), BRICKS), ((2, 0), CONCRETES), ((3, 0), BEIGE), ((3, 0), CREAM), ((3, 0), CONCRETES),
    ((0, 2), BEIGE), ((0, 2), CREAM), ((1, 2), BRICKS), ((3, 2), CREAM),
)
HOUSE2 = ((0, 1), (1, 1), (2, 1), (3, 1), (2, 2), (3, 2))  # B1 to B4, C3, C4: on white plaster, painted
HOUSE_PAINTS = ((242, 193, 78), (79, 157, 214), (232, 121, 143), (124, 191, 107), (238, 139, 69), (69, 184, 172), (238, 227, 200), (201, 87, 74))
# What is white in the white modules and is not plaster: (x0, y0, x1, y1) in facades-2.jpg.
NOT_PLASTER = (
    (276, 646, 459, 867),  # B1's window
    (1078, 658, 1482, 1019),  # the garage door
    (1589, 658, 1848, 867), (1852, 660, 1996, 1024), (1569, 867, 1854, 891),  # the shop: window, door, counter
    (1128, 1461, 1432, 1493),  # the balcony's slab
    (1712, 1170, 1750, 1350),  # curtain
)
# Flowers and clothes: there, what is darker than the plaster stays as it is.
CLOTHES = (
    (1160, 1365, 1230, 1462), (1340, 1380, 1400, 1462),  # flowers
    (1617, 1372, 1678, 1474), (1674, 1376, 1712, 1506), (1698, 1376, 1746, 1502), (1868, 1388, 1904, 1442),  # clothes
)


@lru_cache(maxsize=None)
def depth(name):
    """How deep each pixel of the photo lies: what is narrow and dark, the joints, is low."""
    pad, size = 64, 25
    lum = np.pad(np.asarray(Image.open(ART / f"{name}.jpg").convert("RGB"), float) @ LUMA, pad, "wrap")
    im = Image.fromarray(np.rint(lum).astype(np.uint8))
    closed = np.asarray(im.filter(ImageFilter.MaxFilter(size)).filter(ImageFilter.MinFilter(size)), float)
    return (closed - lum)[pad:-pad, pad:-pad]


def grooves(name):
    """A normal map out of the photo's joints; a stone's own tone does not count."""
    deep = depth(name)
    h = -(low(deep, 3) + 2 * low(deep, 9))  # the wide one rounds the stones' edges
    dx, dy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, 1, 0) - np.roll(h, -1, 0)  # y up
    k = 1 / np.percentile(np.hypot(dx, dy), 95)
    return np.dstack([-k * dx, -k * dy, np.ones_like(h)])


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


def shrink(a, side, box=None):
    """The (x, y, w, h) of a (all of it by default), which wraps, at side x side."""
    pad = 64
    wide = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), "wrap").astype(np.float32)
    x, y, w, h = box or (0, 0, a.shape[1], a.shape[0])
    x, y = x + pad, y + pad
    return np.stack([np.asarray(Image.fromarray(wide[..., i]).resize((side, side), Image.BOX, box=(x, y, x + w, y + h)), float) for i in range(3)], 2)


def piece(name, box, side, colour, contrast, sigma, blend):
    """side x side x 4: the photo's own variation, quieter by the contrast, around the colour."""
    x, y, w, h = box
    a = np.asarray(Image.open(ART / f"{name}.jpg").convert("RGB"), float)
    if name == "cobble":
        a = a * cavity(depth(name))[..., None]
    a = a[y:y + h, x:x + w]
    if name in roof_relief.MADE:
        z = blur(roof_relief.height(name, a), 0.8)
        a = a * cavity(blur(z, 6) - z)[..., None]
    if blend:
        a = seamless(a, min(w, h) // 6)
    lum = a @ LUMA
    a = a - (low(lum, sigma) - lum.mean())[..., None]  # it repeats every cell: no patch brighter than another
    small = delit(shrink(a, side), normals.piece_slopes(sys.modules[__name__], name, box, side, blend))
    mean = small.mean((0, 1))
    out = np.full((side, side, 4), 255, np.uint8)
    out[..., :3] = np.clip(np.rint(np.array(colour) * (1 + contrast * (small / mean - 1))), 0, 255)
    return out


def part(box, how, relief, side=120):
    """side x side x 4 out of parts.png. A "shade" piece is black, as opaque as the canvas is dark there, so that laid over
    a stripe it multiplies it."""
    x, y, w, h = box
    a = np.asarray(Image.open(ART / "parts.png").convert("RGB"), float)[y:y + h, x:x + w]
    if how != "asis":
        a = wrapped(a)
    a = shrink(a, side)
    out = np.full((side, side, 4), 255, np.uint8)
    if how.startswith("shade"):
        lum = a @ LUMA
        ref = np.percentile(lum, 97)
        out[..., :3] = 0
        out[..., 3] = np.rint(np.clip(FOLD * (ref - lum) / ref, 0, 0.5) * 255)
    else:
        out[..., :3] = a  # the light is taken off below, once turned
    if how.endswith("turned"):
        out, a = out.transpose(1, 0, 2), a.transpose(1, 0, 2)
    if not how.startswith("shade"):
        out[..., :3] = np.clip(np.rint(delit(a, normals.part_slopes(sys.modules[__name__], box, how, *relief, side))), 0, 255)
    return out


@lru_cache(maxsize=1)
def facades():
    """The sheet of walls with its cavities (facade_relief.py's heights), and where its glass is."""
    a = np.asarray(Image.open(ART / "facades.jpg").convert("RGB"), float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    glass = (b > r + 15) & (b > g) & (a @ LUMA < 90)
    h = height()
    return a * np.where(glass, 1, cavity(blur(h, 6) - h))[..., None], glass


def wrapped(a, axes=(0, 1)):
    """a with the step between opposite edges shared out over a tenth at each: cross-fading would leave ghost windows."""
    for axis in axes:
        a = np.moveaxis(a, axis, 0).copy()
        n = max(1, len(a) // 10)
        ramp = np.linspace(1, 0, n)[:, None, None]
        step = (a[0] - a[-1]) / 2
        a[:n] -= ramp * step
        a[-n:] += ramp[::-1] * step
        a = np.moveaxis(a, 0, axis)
    return a


@lru_cache(maxsize=1)
def facades2():
    """As facades(), for the second sheet. The bars of the shop and what is seen through its open door are not glass."""
    a = np.asarray(Image.open(ART / "facades-2.jpg").convert("RGB"), float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    glass = (b > r + 15) & (b > g) & (a @ LUMA < 90)
    glass[658:1024, 1569:1996] = False
    h = height2()
    return a * np.where(glass, 1, cavity(blur(h, 6) - h))[..., None], glass


def box2(module):
    c, r = module
    return slice(r * MODULE2 + INSET2, (r + 1) * MODULE2 - INSET2), slice(c * MODULE2 + INSET2, (c + 1) * MODULE2 - INSET2)


def resized(a, w, h):
    return np.stack([np.asarray(Image.fromarray(a[..., i].astype(np.float32)).resize((w, h), Image.BOX), float) for i in range(a.shape[2])], 2)


def finish(a, mask, w, h, module):
    """h x w x 4 out of a module: it joins its neighbour in the same row; its top and bottom stay, a door on the ground."""
    a = wrapped(a, (1,))
    out = np.empty((h, w, 4), np.uint8)
    glass = resized(mask[..., None].astype(float), w, h)[..., 0]
    s = normals.facade2_slopes(sys.modules[__name__], module, w, h)
    out[..., :3] = np.clip(np.rint(delit(resized(a, w, h), s, glass == 0)), 0, 255)
    out[..., 3] = np.rint(255 - 51 * glass)
    return out


def toned(module, like):
    """A city module, its wall brought to the colour of the first sheet's module (like, 0), so that a building reads as one."""
    sheet, glass = facades2()
    box = box2(module)
    a, mask = sheet[box], glass[box]
    first, first_glass = facades()
    other = (slice(MODULE_Y[0] + INSET, MODULE_Y[1] - INSET), slice(MODULE_X[like] + INSET, MODULE_X[like + 1] - INSET))
    want = np.median(first[other][~first_glass[other]], 0)
    have = np.median(a[~mask], 0)
    if module[0] == 1:  # brick: brick and mortar alike
        new = a * (want / have)
    else:  # plaster and concrete: only what looks like the wall, not the metal and the shadows; in one hue, or a band of another tint would turn peach
        near = np.clip((75 - np.linalg.norm(a - have, axis=2)) / 30, 0, 1)[..., None]
        new = a + near * (want * ((a @ LUMA) / (have @ LUMA))[..., None] - a)
    a = np.where(mask[..., None], a, new)
    return finish(a, mask, INNER_WALL, INNER_WALL, module)


def painted(module, paint):
    """A module on white plaster in a house's colour, as wall() paints one: the doors, pots, frames and clothes stay."""
    sheet, glass = facades2()
    box = box2(module)
    a, mask = sheet[box], glass[box]
    raw = np.asarray(Image.open(ART / "facades-2.jpg").convert("RGB"), float)[box]
    hi, lo = raw.max(2), raw.min(2)
    white = np.clip((raw @ LUMA - 120) / 40, 0, 1) * np.clip((0.14 - (hi - lo) / np.maximum(hi, 1)) / 0.05, 0, 1)
    for x0, y0, x1, y1 in NOT_PLASTER:
        white[max(0, y0 - box[0].start):max(0, y1 - box[0].start), max(0, x0 - box[1].start):max(0, x1 - box[1].start)] = 0
    for x0, y0, x1, y1 in CLOTHES:
        at = (slice(max(0, y0 - box[0].start), max(0, y1 - box[0].start)), slice(max(0, x0 - box[1].start), max(0, x1 - box[1].start)))
        white[at] *= np.clip((raw[at] @ LUMA - 180) / 12, 0, 1)
    white[mask] = 0
    lum = a @ LUMA
    shade = 1 + 1.3 * (lum / np.median(lum[white > 0.9]) - 1)
    colour = np.array(paint, float)
    colour = colour @ LUMA + 0.85 * (colour - colour @ LUMA)
    a = a + white[..., None] * (colour * shade[..., None] - a)
    return finish(a, mask, INNER_WALL, HALF_WALL, module)


def facade_pieces():
    """CITY2, then HOUSE2 by module and then colour, two to a column."""
    city = [toned(*spec) for spec in CITY2]
    house = [painted(m, p) for m in HOUSE2 for p in HOUSE_PAINTS]
    columns = []
    for i in range(0, len(house), 2):
        column = np.zeros((INNER_WALL, INNER_WALL, 4), np.uint8)
        column[:HALF_WALL], column[HALF_WALL:2 * HALF_WALL] = house[i], house[i + 1]
        columns.append(column)
    return city + columns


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
    out[..., :3] = np.clip(np.rint(delit(shrink(a, side), normals.wall_slopes(sys.modules[__name__], module, side, down), shrink(np.dstack([mask.astype(float)] * 3), side)[..., 0] == 0)), 0, 255)
    out[..., 3] = np.rint(255 - 51 * shrink(np.dstack([mask.astype(float)] * 3), side)[..., 0])
    return out


def texture(name, joined, sigma, colour, contrast, limit, blend, hues):
    """SIDE x SIDE x 3, tiling."""
    a = np.asarray(Image.open(ART / f"{name}.jpg").convert("RGB"), float)
    if joined:
        a = a * cavity(depth(name))[..., None]
    lum = a @ LUMA
    a -= (low(lum, sigma) - lum.mean())[..., None]  # no patch brighter than another: it would show every 4 cells
    if blend:  # the grain ones: nor may the grain be coarser in one part than in another
        mean = a.mean((0, 1))
        spread = np.sqrt(low((a @ LUMA - mean @ LUMA) ** 2, sigma))
        a = seamless(mean + (a - mean) * (spread.mean() / spread)[..., None])
    small = shrink(a, SIDE)
    if not joined:
        small = delit(small, normals.grain_slopes(sys.modules[__name__], name))
    d = small - small.mean((0, 1))
    grey = (d @ LUMA)[..., None]
    d = grey + hues * (d - grey)
    dl = d @ LUMA
    d += (limit * np.tanh(dl / limit) - dl)[..., None]  # dry spots, holes, stray stones
    out = np.array(colour) + contrast * d
    if name == "slabs":  # game/city-art.mjs lays its cells in any order, so no tone comes back in step
        half = INNER // 2
        out *= np.kron(slab_tones(), np.ones((half, half)))[..., None]
    return out


def slab_tones():
    """8 x 8, evenly spread, so that none stands out."""
    rng = np.random.RandomState(5)
    return 1 + SLAB_TONES * (rng.permutation(64).reshape(8, 8) / 31.5 - 1)


def bent(a):
    """The cobbles' photo (1024 px square) as the sheet lays it: 4 cells of it, bent so that it takes them all to come back."""
    n, k = 512, 2  # source px a cell, worked at half of that
    full = 4 * n // k
    rng = np.random.RandomState(3)
    y, x = np.mgrid[0:full, 0:full]
    bend = [18 * noise(rng, full, full, 110) for _ in range(2)]
    sy, sx = (y * k + bend[0]) % 1024, (x * k + bend[1]) % 1024
    y0, x0 = np.floor(sy).astype(int), np.floor(sx).astype(int)
    fy, fx = (sy - y0)[..., None], (sx - x0)[..., None]
    at = lambda j, i: a[(y0 + j) % 1024, (x0 + i) % 1024]
    return (at(0, 0) * (1 - fx) + at(0, 1) * fx) * (1 - fy) + (at(1, 0) * (1 - fx) + at(1, 1) * fx) * fy


def cobbles():
    """SIDE x SIDE x 3: the photo has half a side of its own before it repeats, a cell's worth; bent and each stone in its own tone
    it takes 4 cells to come back."""
    a = np.asarray(Image.open(ART / "cobble.jpg").convert("RGB"), float)
    deep = depth("cobble")
    a = a * cavity(deep)[..., None]
    lum = a @ LUMA
    a -= (low(lum, 96) - lum.mean())[..., None]
    b = bent(a)
    full = len(b)
    rng = np.random.RandomState(3)
    for _ in range(2):  # past what bent() draws, so the tones stay as they were
        noise(rng, full, full, 110)
    stone = bent(low(deep, 3)[..., None])[..., 0] < 9
    label = np.where(stone, np.arange(full * full).reshape(full, full) + 1, 0)
    while True:  # each stone takes the highest number in it
        new = label
        for axis in (0, 1):
            for d in (1, -1):
                new = np.maximum(new, np.roll(new, d, axis))
        new = np.where(stone, new, 0)
        if (new == label).all():
            break
        label = new
    tone = 1 + 0.17 * (rng.uniform(-1, 1, full * full + 1)[label])
    warm = rng.uniform(-1, 1, full * full + 1)[label] * 0.05
    tone[label == 0], warm[label == 0] = 1, 0
    b = b * np.dstack([low(tone * (1 + s * warm), 1.2) for s in (1, 0.1, -1)])
    small = shrink(b, SIDE)
    colour, mean = np.array((168, 159, 142)), small.mean((0, 1))
    return colour * (1 + 0.54 * (small / mean - 1))


def bus_lane(asphalt):
    """The same asphalt under worn red paint: the grain comes through, the high stones are bare."""
    rng = np.random.RandomState(8)
    grain = (asphalt - asphalt.mean((0, 1))) @ LUMA
    grain /= grain.std()
    worn = 0.3 * noise(rng, SIDE, SIDE, 11) + 0.45 * noise(rng, SIDE, SIDE, 2) + 0.85 * grain  # no large spot, or it would show every 4 cells
    bare = 0.5 * step(worn, 1.1, 2.6)
    red = np.array(LANE) * (1 + 0.075 * grain + 0.02 * noise(rng, SIDE, SIDE, 7))[..., None]
    return red * (1 - bare[..., None]) + asphalt * bare[..., None]


def surface(name, sigma, colour, contrast, blend, side):
    """side cells a side of a whole photograph, quiet as piece() makes it."""
    return piece(name, (0, 0, 1024, 1024), side * INNER, colour, contrast, sigma, blend)[..., :3].astype(float)


def joints(a):
    """A dark groove round every cell."""
    a = a.copy()
    for k in range(0, len(a), INNER):
        for axis in (0, 1):
            b = np.moveaxis(a, axis, 0)
            b[k - 1] *= 0.8
            b[k + 1] *= 0.8
            b[k] *= 0.62
    return a


def flags(n):
    """Reddish sidewalk flags over a cell, in three courses: one of two cells that go beside each other in any order."""
    a = piece("concrete", (512 * n, 90, 512, 512), INNER, (176, 119, 98), 0.8, 30, True)[..., :3].astype(float)
    rows = [(0, 38), (38, 75), (75, INNER)]
    cuts = [[(0, 50, INNER), (0, 26, 78, INNER), (0, 62, INNER)], [(0, 30, 72, INNER), (0, 58, INNER), (0, 40, 84, INNER)]][n]
    tones = np.random.RandomState(30 + n).permutation(8) / 7 * 0.13 - 0.065
    k = 0
    for (y0, y1), xs in zip(rows, cuts):
        for x0, x1 in zip(xs, xs[1:]):
            flag = a[y0:y1, x0:x1]
            flag *= 1 + tones[k]
            flag[0] *= 0.62  # the joint
            flag[:, 0] *= 0.68
            k += 1
    return a


def fold():
    """INNER: how high a painted sheet stands across a cell, 4 folds."""
    t = ((np.arange(INNER) + 0.5) % (INNER / 4)) / (INNER / 4)
    return 3 * np.exp(-((t - 0.5) / 0.12) ** 2)


def metal(colour):
    """A painted sheet over a cell: 4 folds, and dust."""
    rng = np.random.RandomState(21)
    t = ((np.arange(INNER) + 0.5) % (INNER / 4)) / (INNER / 4)
    groove = 0.1 * (np.exp(-((t - 0.33) / 0.06) ** 2) + np.exp(-((t - 0.67) / 0.06) ** 2))  # where the folds start
    dust = 0.02 * noise(rng, INNER, INNER, 16) + 0.02 * noise(rng, INNER, INNER, 9, 1.2) + 0.02 * noise(rng, INNER, INNER, 0.7)
    shade = 1 + dust - groove
    grey = np.clip(0.07 + 0.05 * noise(rng, INNER, INNER, 12), 0, 0.2)[..., None]  # the sun has paled it
    return (np.array(colour) * (1 - grey) + 150 * grey) * shade[..., None]


def lay(out, x, y, a):
    """Cells of a, which tiles, with their gutters, from (x, y)."""
    side = len(a)
    for j in range(side // INNER):
        for i in range(side // INNER):
            rows, cols = (np.arange(k * INNER - GUT, (k + 1) * INNER + GUT) % side for k in (j, i))
            cell = out[y + j * CELL:y + (j + 1) * CELL, x + i * CELL:x + (i + 1) * CELL]
            cell[..., :3] = np.clip(np.rint(a[np.ix_(rows, cols)]), 0, 255)
            cell[..., 3] = 255


def ground():
    block = 4 * CELL
    out = np.zeros((2 * block, 4 * block, 4), np.uint8)
    arts = [texture(*spec) for spec in TEXTURES]
    for i, a in enumerate(arts + [cobbles(), bus_lane(arts[0])]):
        lay(out, i % 4 * block, i // 4 * block, a)
    soil = 1 + 0.015 * noise(np.random.RandomState(9), 2 * INNER, 2 * INNER, 16) + 0.03 * noise(np.random.RandomState(10), 2 * INNER, 2 * INNER, 4)
    earth = surface("gravel", 9, (160, 126, 87), 0.5, True, 2) * soil[..., None]
    small = {
        "court": surface("court", 16, (58, 126, 97), 0.4, True, 2),
        "cement": joints(surface("concrete", 40, (177, 174, 166), 0.85, True, 2)),
        "earth": earth, "red": metal((186, 38, 34)), "yellow": metal((226, 178, 40)),
        "flags0": flags(0), "flags1": flags(1),
    }
    for name, (i, j, _) in SMALL.items():
        lay(out, 2 * block + i * CELL, block + j * CELL, small[name])
    out[block:, 3 * block:] = marks()
    return out


def filtered_png(a):
    """With PIL's filters: a photograph takes a third less with them than with cut_cars.png_bytes."""
    f = BytesIO()
    Image.fromarray(a).save(f, "PNG", optimize=True)
    return f.getvalue()


SIGNS = ("super", "iglesia")


def sign(name):
    return np.asarray(Image.open(ROOT / "tools" / "signs" / f"{name}.png").convert("RGBA").resize((INNER_WALL, INNER_WALL), Image.LANCZOS))


def build():
    pieces = [piece(*spec) for spec in PIECES] + [part(*spec, relief) for spec, relief in zip(PARTS, normals.PART_RELIEF, strict=True)] + [wall(*spec) for spec in WALLS] + facade_pieces() + [sign(name) for name in SIGNS]
    roofs = np.zeros((max(len(p) for p in pieces), sum(len(p) for p in pieces), 4), np.uint8)
    x = 0
    for p in pieces:
        roofs[:len(p), x:x + len(p)] = p
        x += len(p)
    return {GROUND_PNG: filtered_png(ground()), ROOFS_PNG: png_bytes(roofs)}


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
