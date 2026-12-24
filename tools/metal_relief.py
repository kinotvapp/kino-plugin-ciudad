"""The relief of the metal things that stand in the street, baked into their art (cut_props.py): they never turn, so it costs
the phone nothing. For each, what of its cell is metal and what shape it has (PARTS); from that the normals, and from those
the light: a narrow bright line along the side towards the sun, a darker far side, and on the far edge a faint light off
the ground, as brushed or painted steel has. Only colours change: never the alpha, the size nor the place.
cut_props.py writes the normals beside the art (tools/props/metal-normal.png) and checks them with --check."""
import numpy as np
from PIL import Image, ImageFilter

LUMA = np.array([0.299, 0.587, 0.114])
unit = lambda *v: np.array(v) / np.linalg.norm(v)
# cut_ground.py's SUN (x right, y up), swung further to its side: on a tube a few px wide a sun from above would not show
SUN = unit(-1.0, 1.0, 1.2)
LINE, LINE_HALF = 0.45, 0.24  # the bright line: where the surface turns this much towards the sun, and how narrow
FLAT = SUN[2]
# How much it shines: galvanized or bright steel, painted steel, black iron
STEEL, PAINT, IRON = 0.8, 0.62, 0.46
DIFFUSE_UP, DIFFUSE_DOWN = 0.22, 0.62  # most it lightens and darkens
BOUNCE, BOUNCE_RGB = 0.26, np.array([0.80, 0.74, 0.64])
RIM = 0.26  # how far a plate's edge turns: less than a tube, its paint keeps its colour
SHINE_RGB = np.array([0.93, 0.96, 1.0])

# id: size of its cell, shine, parts. A part: (kind, (x0, y0, x1, y1) px of the cell[, its own number]), later over earlier.
#   tube: round across its width (posts, and what was turned: collars, shades, cans)    bar: round across its height
#   dome: round from its own outline (lamp heads, bases, curved arms), the number is how many px it rounds over
#   rim: a flat plate's raised edge, that many px wide; the face stays as it was
#   bolt: a bolt head at (x, y)    shade: in the shadow of what is over it
_LANTERN = ((35, 56), IRON, [("bar", (3, 7, 32, 10)), ("tube", (15, 4, 20, 50)), ("tube", (2, 11, 11, 17)), ("tube", (25, 11, 34, 17)),
                             ("tube", (13, 42, 23, 56))])
PARTS = {
    "streetlamp": ((73, 120), STEEL, [("dome", (4, 4, 46, 23), 5), ("bar", (38, 4, 56, 12)), ("dome", (45, 107, 70, 120), 3),
                                      ("tube", (52, 0, 63, 115)), ("shade", (54, 84, 62, 87)), ("bolt", (49, 111)), ("bolt", (67, 112))]),
    "streetlantern": _LANTERN, "lantern": _LANTERN,
    "lamp": ((73, 120), IRON, [("dome", (21, 0, 54, 22), 2), ("tube", (49, 11, 55, 33)), ("tube", (9, 18, 41, 39)), ("tube", (54, 0, 63, 82)),
                               ("tube", (46, 82, 70, 120))]),
    # the shaft and the crossarm are wood: only the arm, its lamp and the transformer are metal
    "pole": ((53, 120), PAINT, [("dome", (27, 14, 40, 24), 1), ("dome", (39, 11, 53, 21), 3), ("tube", (27, 28, 35, 41))]),
    "flag": ((120, 118), STEEL, [("tube", (56, 0, 62, 110)), ("dome", (54, 109, 62, 118), 3)]),  # x to 62: what both drawings of the flag share
    "stop-sign": ((32, 56), STEEL, [("rim", (0, 0, 32, 31), 2), ("tube", (13, 31, 20, 50)), ("shade", (13, 31, 20, 34)),
                                    ("dome", (7, 49, 25, 56), 2), ("bolt", (11, 51)), ("bolt", (21, 51))]),
    "taxi-sign": ((32, 56), STEEL, [("rim", (0, 0, 32, 31), 2), ("tube", (13, 31, 20, 50)), ("shade", (13, 31, 20, 34)),
                                    ("dome", (7, 49, 25, 56), 2), ("bolt", (11, 51)), ("bolt", (21, 51))]),
    "sign": ((36, 120), PAINT, [("rim", (0, 0, 36, 114), 4), ("dome", (0, 113, 36, 120), 2), ("bolt", (2, 117)), ("bolt", (33, 117))]),
    "route-map": ((56, 55), STEEL, [("rim", (0, 0, 56, 38), 3), ("tube", (6, 38, 13, 50)), ("tube", (44, 38, 51, 50)),
                                    ("shade", (6, 38, 13, 41)), ("shade", (44, 38, 51, 41)), ("dome", (2, 50, 16, 55), 2),
                                    ("dome", (40, 50, 54, 55), 2)]),
    "shelter": ((120, 66), PAINT, [("tube", (18, 20, 23, 50)), ("tube", (97, 20, 102, 50)), ("tube", (7, 20, 12, 61)),
                                   ("tube", (108, 20, 113, 61)), ("bar", (1, 16, 119, 20)), ("shade", (7, 20, 12, 24)),
                                   ("shade", (108, 20, 113, 24)), ("tube", (5, 60, 15, 66)), ("tube", (105, 60, 115, 66))]),
}


def blur(a, sigma):
    r = int(3 * sigma) + 1
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    a = np.pad(a, r)
    for axis in (0, 1):
        a = np.apply_along_axis(np.convolve, axis, a, k, "same")
    return a[r:-r, r:-r]


def across(mask):
    """-1..1 across each run of each row, from its left edge to its right one."""
    t = np.zeros(mask.shape)
    for y, row in enumerate(mask):
        edges = np.flatnonzero(np.diff(np.concatenate(([0], row.astype(np.int8), [0]))))
        for x0, x1 in zip(edges[::2], edges[1::2]):
            t[y, x0:x1] = (np.arange(x1 - x0) + 0.5) / (x1 - x0) * 2 - 1
    return t


def outward(mask, sigma):
    """The direction out of a shape (x right, y up) at each of its px, 0..1 long: 0 deep inside."""
    soft = blur(mask.astype(float), sigma)
    dy, dx = np.gradient(soft)
    out = np.dstack([-dx, dy]) * (sigma * np.sqrt(2 * np.pi))  # 1 on a straight edge
    return out / np.maximum(np.hypot(out[..., 0], out[..., 1]), 1)[..., None]


def normals(alpha, parts):
    """(normals, what of the cell is metal, how much of it is in shadow)."""
    n = np.zeros((*alpha.shape, 3))
    n[..., 2] = 1
    metal, shade = np.zeros(alpha.shape, bool), np.zeros(alpha.shape)

    def put(m, nx, ny):
        nz = np.sqrt(np.clip(1 - nx ** 2 - ny ** 2, 0, 1))
        n[m] = np.dstack([nx, ny, nz])[m]
        metal[m] = True

    ys, xs = np.mgrid[:alpha.shape[0], :alpha.shape[1]]
    zero = np.zeros(alpha.shape)
    for kind, at, *more in parts:
        if kind == "bolt":
            dx, dy = (xs - at[0]) / 1.8, (at[1] - ys) / 1.8
            m = alpha & (dx ** 2 + dy ** 2 <= 1)
            put(m, 0.8 * dx, 0.8 * dy)
            continue
        x0, y0, x1, y1 = at
        box = np.zeros(alpha.shape, bool)
        box[y0:y1, x0:x1] = True
        m = alpha & box
        if kind == "tube":
            put(m, 0.94 * across(m), zero)
        elif kind == "bar":
            put(m, zero, -0.94 * across(m.T).T)
        elif kind == "dome":
            out = outward(m, more[0] / 2)
            put(m, 0.9 * out[..., 0], 0.9 * out[..., 1])
        elif kind == "rim":
            inner = np.asarray(Image.fromarray(np.pad(m, 8).astype(np.uint8) * 255).filter(ImageFilter.MinFilter(2 * more[0] + 1)))[8:-8, 8:-8] > 0
            ring, out = m & ~inner, outward(m, 1.2)
            put(ring, RIM * out[..., 0], RIM * out[..., 1])
        elif kind == "shade":
            shade[m] = 1
    return n, metal, shade


def lit(rgb, n, metal, shade, shine):
    """rgb (0..1) under the sun, where it is metal."""
    d = n @ SUN - FLAT  # against a flat face
    d = np.where(d > 0, DIFFUSE_UP * d / (1 - FLAT), DIFFUSE_DOWN * d / (FLAT + 0.6))
    out = rgb * (1 + np.clip(d, -DIFFUSE_DOWN, DIFFUSE_UP))[..., None]
    out *= (1 - 0.32 * shade)[..., None]
    # the line of the sun: only on what turns, or the flat faces would all pale
    turned = np.clip((1 - n[..., 2]) * 30, 0, 1)
    towards = n[..., :2] @ (-1, 1)  # up and to the left, so that posts and arms each have theirs
    gleam = shine * np.exp(-((towards - LINE) / LINE_HALF) ** 2) * turned * (1 - 0.6 * shade)
    out += gleam[..., None] * (SHINE_RGB - out)
    # off the ground, on the edge that looks away from the sun
    back = BOUNCE * np.clip(np.maximum(n[..., 0], -n[..., 1]), 0, 1) ** 6
    out += back[..., None] * np.clip(BOUNCE_RGB - out, 0, 1)
    return np.where(metal[..., None], np.clip(out, 0, 1), rgb)


def bake(pid, art, mirrored=False):
    """(the art lit, its normal map) for a metal prop; (art, None) for the rest."""
    if pid not in PARTS:
        return art, None
    size, shine, parts = PARTS[pid]
    assert art.size == size, f"{pid}: its cell is {art.size}, the parts were drawn for {size}"
    a = np.asarray(art)
    if mirrored:  # the parts mirrored with the art, the sun where it was
        w = size[0]
        parts = [(k, (w - 1 - at[0], at[1]) if k == "bolt" else (w - at[2], at[1], w - at[0], at[3]), *m) for k, at, *m in parts]
    n, metal, shade = normals(a[..., 3] > 0, parts)
    out = a.copy()
    out[..., :3] = np.rint(lit(a[..., :3] / 255, n, metal, shade, shine) * 255)
    normal = np.rint((n + 1) * 127.5).clip(0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA"), Image.fromarray(normal, "RGB")
