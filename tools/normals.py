"""The normal maps that go with the sheets, so the game lights them live: tools/sheets/{ground,roofs,props}-normal.png, each with its
sheet's exact layout. R = n.x, G = n.y along the picture's own x and y (y down; 128 flat, 127 a unit), B = gloss, opaque.
They go through the same crop, shrink, seam-blend and gutter steps as the albedo, as slopes, encoded last. Run it after
cut_ground.py and cut_props.py.
Usage: python tools/normals.py [--check]
"""
import re
import sys
from functools import lru_cache
from io import BytesIO
from pathlib import Path
import numpy as np
from PIL import Image
from facade_relief import blur, height as facade_height, height2 as facade_height2
from metal_relief import across, outward
import roof_relief

ROOT = Path(__file__).resolve().parent.parent
SHEETS = ROOT / "tools" / "sheets"
OUT = {k: SHEETS / f"{k}-normal.png" for k in ("ground", "roofs", "props")}
LUMA = np.array([0.299, 0.587, 0.114])
STEEPEST = 1.6  # slope: n.xy 0.85


def cavity(deep):
    """What of the light a pixel keeps whatever the sun: down to 3/4 in the deepest joints. deep: how far in each lies."""
    return 1 - 0.25 * np.clip(deep / max(np.percentile(deep, 98), 1e-6), 0, 1)


def delit(a, s, keep=None):
    """a without the light its own photo caught on the relief s: what of its luminance goes with where the normals face."""
    n = s[..., :2] / np.sqrt(1 + (s[..., :2] ** 2).sum(-1))[..., None]
    x = (n - n.mean((0, 1))).reshape(-1, 2)
    lum = a @ LUMA
    k = np.linalg.lstsq(x, (lum - lum.mean()).ravel(), rcond=None)[0]
    a = a * np.clip(1 - (x @ k).reshape(lum.shape) / np.maximum(lum, 16), 0.5, 1.5)[..., None]
    # what a straight line misses on the steep sides, along the sun's diagonal: up-left against down-right
    lean, lum = n[..., 0] + n[..., 1], a @ LUMA
    seen = np.ones(lum.shape, bool) if keep is None else keep
    up, down = seen & (lean < -0.1), seen & (lean > 0.1)
    if up.sum() > 50 and down.sum() > 50:
        c = (lum[down].mean() - lum[up].mean()) / (lum[down].mean() + lum[up].mean())
        a = a * (1 - np.clip(c, -0.15, 0.15) * np.clip(lean / 0.1, -1, 1))[..., None]
    return a


def slopes(h):
    """rows x columns x 3: (slope x, slope y, gloss 0) of a height map that wraps; x right, y down."""
    d = lambda axis: (np.roll(h, -1, axis) - np.roll(h, 1, axis)) / 2
    return np.dstack([-d(1), -d(0), np.zeros(h.shape)])


def fine(lum, small=0.8, large=5):
    """Slopes of a photograph's own fine grain: what is lighter than its surroundings stands out."""
    return slopes(blur(lum, small) - blur(lum, large))


def scale(s, target, where=None):
    """The factor that makes the mean length of n.xy over `where` the target."""
    at = np.hypot(s[..., 0], s[..., 1])[... if where is None else where]
    k = 1.0
    for _ in range(12):
        t = np.minimum(k * at, STEEPEST)
        k *= target / max((t / np.sqrt(1 + t * t)).mean(), 1e-9)
    return k


def aimed(s, target, gloss, where=None):
    out = s.copy()
    out[..., :2] *= scale(s, target, where)
    out[..., 2] = gloss
    return out


def encode(s):
    """rows x columns x 4 uint8."""
    xy = s[..., :2] * np.minimum(1, STEEPEST / np.maximum(np.hypot(s[..., 0], s[..., 1]), 1e-9))[..., None]
    n = xy / np.sqrt(1 + (xy ** 2).sum(-1))[..., None]
    out = np.full((*s.shape[:2], 4), 255, np.uint8)
    out[..., :2] = np.rint(128 + 127 * n)
    out[..., 2] = np.rint(255 * np.clip(s[..., 2], 0, 1))
    return out


def jpeg_slopes(name):
    """tools/ground/*-normal.jpg are y up."""
    n = np.asarray(Image.open(ROOT / "tools" / "ground" / f"{name}-normal.jpg").convert("RGB"), float) / 127.5 - 1
    n[..., :2] -= n[..., :2].mean((0, 1))  # they lean to one side as a whole
    s = n / np.maximum(n[..., 2:], 0.2)
    s[..., 1] *= -1
    s[..., 2] = 0
    return s


def groove_slopes(g, name):
    n = g.grooves(name)  # y up, z 1
    return np.dstack([n[..., 0], -n[..., 1], np.zeros(n.shape[:2])])


def lum_of(name):
    return np.asarray(Image.open(ROOT / "tools" / "ground" / f"{name}.jpg").convert("RGB"), float) @ LUMA


def jointed(g, face, name, gloss):
    """Flags with their joints: faces 0.12, joints 0.45."""
    mask = np.clip(g.depth(name) / np.percentile(g.depth(name), 95) * 2 - 0.7, 0, 1)
    face, joint, mask = (g.shrink(a, g.SIDE) for a in (face, groove_slopes(g, name), np.dstack([mask] * 3)))
    m = mask[..., :1]
    out = face * scale(face, 0.12, m[..., 0] < 0.2) * (1 - m) + joint * scale(joint, 0.45, m[..., 0] > 0.5) * m
    out[..., 2] = gloss
    return out


def surface_normals(albedo, target, gloss):
    """Out of a made surface's own albedo: its joints are its dark lines."""
    return aimed(fine(albedo @ LUMA, 0.7, 4), target, gloss)


# gloss of each mark laid over the ground (ground_marks.py); the ones not here are 0
MARK_GLOSS = {"zebra": 0.3, "dash": 0.3, "line": 0.3, "edge": 0.3, "kerbLit": 0.05, "kerbShade": 0.05, "patch": 0.35, "drain": 0.45,
              "manhole": 0.45, "seam": 0.45, "crack": 0.35, "tyres": 0.35, "oil": 0.6, "leaves": 0.05, "crumbs": 0.05, "pebbles": 0.05,
              "ripple": 1.0}


def mark_normals():
    """The marks' block: flat; only the gloss tells them apart."""
    import ground_marks as gm
    s = np.zeros((gm.SIDE, gm.SIDE, 3))
    art = gm.marks()
    for name, (x, y, w, h) in gm.MARKS.items():
        at = (slice(y - 4, y + h + 4), slice(max(x - 4, 0), x + w + 4))
        kind = name.rstrip("01")
        if kind == "damp":  # a puddle: a mirror inside, fading at its rim
            s[at][..., 2] = 0.92 * np.clip(art[at][..., 3] / (255 * gm.PUDDLE), 0, 1)
        elif name == "shore":  # 1 where it is water
            u = np.clip((np.arange(x - 4, x + w + 4) - x + 0.5) / w, 0, 1)
            s[at][..., 2] = gm.step(gm.SHORE[0][0] + u * (gm.SHORE[-1][0] - gm.SHORE[0][0]), -1.5, 0.5)
        else:
            s[at][..., 2] = MARK_GLOSS.get(name, MARK_GLOSS.get(kind, 0))
    return encode(s)


def grain_slopes(g, name):
    """The final slopes of the asphalt or the grass, tiling."""
    return aimed(g.shrink(g.seamless(jpeg_slopes(name)), g.SIDE), *((0.10, 0.35) if name == "asphalt" else (0.18, 0)))


def ground():
    import cut_ground as g
    block, side = 4 * g.CELL, g.SIDE
    out = np.zeros((2 * block, 4 * block, 4), np.uint8)
    asphalt = grain_slopes(g, "asphalt")
    slabs = jointed(g, jpeg_slopes("slabs"), "slabs", 0.2)
    grass = grain_slopes(g, "grass")
    plaza = jointed(g, fine(lum_of("plaza")), "plaza", 0.2)
    stones = groove_slopes(g, "cobble") + 0.02 * fine(lum_of("cobble"))
    cobble = aimed(g.shrink(g.bent(stones), side), 0.35, 0.2)
    lane = asphalt.copy()
    lane[..., 2] = 0.3
    for i, s in enumerate([asphalt, slabs, grass, plaza, cobble, lane]):
        g.lay(out, i % 4 * block, i // 4 * block, encode(s)[..., :3])
    fold = slopes(np.tile(g.fold(), (g.INNER, 1)))
    small = {
        "court": surface_normals(g.surface("court", 16, (58, 126, 97), 0.4, True, 2), 0.06, 0.05),
        "cement": surface_normals(g.joints(g.surface("concrete", 40, (177, 174, 166), 0.85, True, 2)), 0.12, 0.2),
        "earth": surface_normals(g.surface("gravel", 9, (160, 126, 87), 0.5, True, 2), 0.2, 0),
        "red": aimed(fold, 0.2, 0.45), "yellow": aimed(fold, 0.2, 0.45),
        "flags0": surface_normals(g.flags(0), 0.14, 0.2), "flags1": surface_normals(g.flags(1), 0.14, 0.2),
    }
    for name, (i, j, _) in g.SMALL.items():
        g.lay(out, 2 * block + i * g.CELL, block + j * g.CELL, encode(small[name])[..., :3])
    out[block:, 3 * block:] = mark_normals()
    return out


# of PIECES, by photo: mean tilt, gloss
PIECE_RELIEF = {"teja": (0.45, 0.15), "cobble": (0.35, 0.2), "court": (0.06, 0.05), "concrete": (0.08, 0.2), "zinc": (0.40, 0.45),
                "gravel": (0.2, 0.05), "felt": (0.15, 0.05)}
# of PARTS, in their order: mean tilt, gloss
PART_RELIEF = [(0.2, 0.05), (0.3, 0.45), (0.3, 0.05), (0.25, 0.05), (0.25, 0.05), (0.3, 0.2), (0.12, 0.05), (0.12, 0.05)]


def piece_slopes(g, name, box, side, blend):
    """The final slopes of one of PIECES; cut_ground.py takes the photo's own light off along them."""
    x, y, w, h = box
    a = np.asarray(Image.open(g.ART / f"{name}.jpg").convert("RGB"), float)
    if name == "cobble":
        s = groove_slopes(g, name)[y:y + h, x:x + w]
    else:
        a = a[y:y + h, x:x + w]
        s = slopes(blur(roof_relief.height(name, a), 0.8)) if name in roof_relief.MADE else fine(a @ LUMA)
    if blend:
        s = g.seamless(s, min(w, h) // 6)
    target, gloss = PIECE_RELIEF[name]
    if name == "concrete" and side < g.INNER:
        gloss = 0.05  # the white roof, not paving
    return aimed(g.shrink(s, side), target, gloss)


def part_slopes(g, box, how, target, gloss, side=120):
    x, y, w, h = box
    lum = np.asarray(Image.open(g.ART / "parts.png").convert("RGB"), float)[y:y + h, x:x + w] @ LUMA
    s = fine(lum, 1.5, 12)
    if how != "asis":
        s = g.wrapped(s)
    s = aimed(g.shrink(s, side), target, gloss)
    return s.transpose(1, 0, 2)[..., (1, 0, 2)] if how.endswith("turned") else s


@lru_cache(maxsize=1)
def facade_slopes():
    return slopes(facade_height())


def wall_slopes(g, module, side, down):
    """The final slopes of one of WALLS, the gloss of its glass."""
    walls, glass = facade_slopes(), g.facades()[1]
    c, r = module
    if module == (2, 2):
        box = (slice(835, 961), slice(755, 1056))
        s, mask = np.tile(walls[box], (2, 1, 1)), np.tile(glass[box], (2, 1))
    else:
        box = (slice(g.MODULE_Y[r] + g.INSET, g.MODULE_Y[r + 1] - g.INSET), slice(g.MODULE_X[c] + g.INSET, g.MODULE_X[c + 1] - g.INSET))
        s, mask = g.wrapped(walls[box]), glass[box]
    s, mask = np.roll(s, down, 0), np.roll(mask, down, 0)
    edge = np.roll(steep(walls[box]), down, 0)
    if module == (2, 2):
        edge = np.tile(edge, (2, 1))
    s, mask, edge = g.shrink(s, side), g.shrink(flat3(mask), side)[..., 0], g.shrink(flat3(edge), side)[..., 0]
    return wall_aimed(s, mask, edge)


def steep(s):
    """Where the reveals, frames and sills are."""
    return np.hypot(s[..., 0], s[..., 1]) > 1


def flat3(a):
    return np.dstack([a.astype(float)] * 3)


def wall_aimed(s, glass, edge):
    """A wall's final slopes: 0.5 at its reveals and sills, 0.07 on its face; its glass mirrors."""
    k_edge = scale(s, 0.5, edge > 0.5) if (edge > 0.5).any() else 0
    k_face = scale(s, 0.07, edge < 0.05) if (edge < 0.05).any() else k_edge
    t = np.clip(edge * 2, 0, 1)[..., None]
    s = s * (k_face * (1 - t) + k_edge * t)
    s[..., 2] = 0.05 + 0.75 * glass
    return s


@lru_cache(maxsize=1)
def facade2_sheet():
    return slopes(facade_height2())


@lru_cache(maxsize=None)
def facade2_slopes(g, module, w, h):
    """The final slopes of a module of facades-2.jpg at w x h; it joins its neighbour in the same row, as cut_ground.finish."""
    box = g.box2(module)
    a, glass = facade2_sheet()[box], g.facades2()[1][box]
    s = g.resized(g.wrapped(a, (1,)), w, h)
    return wall_aimed(s, g.resized(flat3(glass), w, h)[..., 0], g.resized(flat3(steep(a)), w, h)[..., 0])


def facade_normals(g):
    """As cut_ground.facade_pieces(): CITY2, then HOUSE2 by module and then colour, two to a column."""
    city = [encode(facade2_slopes(g, module, g.INNER_WALL, g.INNER_WALL)) for module, _ in g.CITY2]
    house = [encode(facade2_slopes(g, m, g.INNER_WALL, g.HALF_WALL)) for m in g.HOUSE2 for _ in g.HOUSE_PAINTS]
    columns = []
    for i in range(0, len(house), 2):
        column = encode(np.zeros((g.INNER_WALL, g.INNER_WALL, 3)))
        column[:g.HALF_WALL], column[g.HALF_WALL:2 * g.HALF_WALL] = house[i], house[i + 1]
        columns.append(column)
    return city + columns


def roofs():
    import cut_ground as g
    pieces = [encode(piece_slopes(g, name, box, side, blend)) for name, box, side, _, _, _, blend in g.PIECES]
    pieces += [encode(part_slopes(g, *spec, *relief)) for spec, relief in zip(g.PARTS, PART_RELIEF, strict=True)]
    pieces += [encode(wall_slopes(g, module, side, down)) for module, side, _, _, down in g.WALLS]
    pieces += facade_normals(g)
    pieces += [encode(np.zeros((g.INNER_WALL, g.INNER_WALL, 3))) for _ in g.SIGNS]  # flat
    out = np.zeros((max(len(p) for p in pieces), sum(len(p) for p in pieces), 4), np.uint8)
    out[...] = (128, 128, 0, 255)
    x = 0
    for p in pieces:
        out[:len(p), x:x + len(p)] = p
        x += len(p)
    return out


CROWNS = {"tree", "tree-small", "bush", "pine", "palm"}
POSTS = {"lamp", "streetlamp", "lantern", "streetlantern", "pole", "sign", "flag", "stop-sign", "taxi-sign"}
LAMP_GLOSS = {"lamp": 0.3, "streetlamp": 0.45, "lantern": 0.3, "streetlantern": 0.3}
PAINTED_METAL = {"car", "patrol", "patrol-moto", "moto", "airliner", "airliner-mid", "light-plane", "fire-engine", "luggage", "stairs", "bike"}
WATER = {"pool", "fountain", "fountain-stone"}


def prop_cells():
    """(id, u0, v0, u1, v1) of every cell, from the generated game/props.mjs."""
    out, pid = [], None
    for line in (ROOT / "game" / "props.mjs").read_text("utf-8").splitlines():
        head = re.match(r'  "?([\w-]+)"?: \{', line)
        pid = head[1] if head else pid
        cell = re.match(r"    \{ u0: (\d+), v0: (\d+), u1: (\d+), v1: (\d+) \}", line)
        if cell:
            out.append((pid, *map(int, cell.groups())))
    return out


def prop(pid, rgba, metal):
    """The normals of one cell: round from its silhouette, the photo's fine relief over it; metal as metal_relief.py drew it."""
    pad = 6
    rgba, metal = np.pad(rgba, ((pad, pad), (pad, pad), (0, 0))), np.pad(metal, ((pad, pad), (pad, pad), (0, 0)))
    mask, rgb = rgba[..., 3] > 127, rgba[..., :3].astype(float)
    lum = rgb @ LUMA
    lum = np.where(mask, lum, lum[mask].mean())
    round_ = outward(mask, max(2.0, min(mask.sum(0).max(), mask.sum(1).max()) / 9))
    round_[..., 1] *= -1  # it is y up
    round_ /= np.sqrt(1 - np.minimum((0.8 * round_ ** 2).sum(-1), 0.8))[..., None]
    crown = pid in CROWNS
    grain = fine(lum, 1.6, 6) if crown else fine(lum, 0.7, 3)  # clumps of leaves, or just the grain
    s = np.zeros((*mask.shape, 3))
    s[..., :2] = (0.5 if crown else 0.8) * round_ + grain[..., :2] * scale(grain, 0.3 if crown else 0.12, mask)
    s[..., :2] *= scale(s, 0.35, mask)
    s[..., 2] = 0.45 if pid in PAINTED_METAL else 0.05
    if pid in POSTS:  # their thin parts are cylinders
        t = across(mask)
        thin = mask & (across_width(mask) <= 14 * max(1, (mask.shape[0] - 2 * pad) / 120))  # the lamps' cells are taller
        s[thin, 0], s[thin, 1] = (0.9 * t / np.sqrt(1 - 0.81 * t * t))[thin], 0
    of = metal[..., :3] / 127.5 - 1
    is_metal = mask & (np.hypot(of[..., 0], of[..., 1]) > 0.05)
    of = of * 0.75  # 0.6 and a little over at the sides of the posts
    of /= np.sqrt(np.maximum(1 - (of[..., :2] ** 2).sum(-1), 0.16))[..., None]
    s[is_metal, 0], s[is_metal, 1] = of[is_metal, 0], -of[is_metal, 1]
    s[is_metal, 2] = 0.45
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    if pid in LAMP_GLOSS:  # painted iron or galvanised steel; the glass and the bulb shine more
        h, w = mask.shape[0] - 2 * pad, mask.shape[1] - 2 * pad
        ys, xs = np.mgrid[:mask.shape[0], :mask.shape[1]]
        u, v = (xs - pad + 0.5) / w, (ys - pad + 0.5) / h
        if pid == "streetlamp" and u[mask & (v < 0.03)].mean() > 0.5:
            u = 1 - u  # the mirrored one
        glass = lum > 130
        if pid == "streetlamp":  # its steel is as light: only the lens under its head
            glass &= (v < 0.03) & (u < 0.25)
        s[..., 2] = np.where(glass, 0.5, LAMP_GLOSS[pid])
    if pid in WATER:
        water = (b > r + 30) & (g > r + 10)
        s[water, 2] = 0.92
        s[water, :2] *= 0.15
    if pid == "skylight":
        s[(b > r + 20), 2] = 0.8
    s[~mask] = 0
    return encode(s)[pad:-pad, pad:-pad]


def across_width(mask):
    """How long the run of its row is that each pixel lies in."""
    w = np.zeros(mask.shape, int)
    for y, row in enumerate(mask):
        edges = np.flatnonzero(np.diff(np.concatenate(([0], row.astype(np.int8), [0]))))
        for x0, x1 in zip(edges[::2], edges[1::2]):
            w[y, x0:x1] = x1 - x0
    return w


def props():
    sheet = np.asarray(Image.open(SHEETS / "props.png").convert("RGBA"))
    metal = np.asarray(Image.open(ROOT / "tools" / "props" / "metal-normal.png").convert("RGB"))
    out = np.zeros_like(sheet)
    out[...] = (128, 128, 0, 255)
    for pid, u0, v0, u1, v1 in prop_cells():
        at = (slice(v0, v1), slice(u0, u1))
        out[at] = prop(pid, sheet[at], metal[at])
    return out


def build():
    out = {}
    for name, make in (("ground", ground), ("roofs", roofs), ("props", props)):
        f = BytesIO()
        Image.fromarray(make()).save(f, "PNG", optimize=True)
        out[OUT[name]] = f.getvalue()
    return out


def main():
    for path, data in build().items():
        if "--check" in sys.argv[1:]:
            if not path.exists() or path.read_bytes() != data:
                sys.exit(f"{path.name} is stale: run python tools/normals.py")
            print(f"{path.name} up to date")
        else:
            path.write_bytes(data)
            print(f"wrote {path} ({len(data)} bytes)")


if __name__ == "__main__":
    main()
