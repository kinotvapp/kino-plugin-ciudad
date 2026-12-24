"""The last block of tools/sheets/ground.png: marks laid over the ground, see-through where there is nothing.

Paint, kerbs, stains, covers of manholes: drawn here out of noise, 3.5 px a map unit as the ground, light from above and a little
from the left. MARKS says where each lies in the block; game/ground.mjs has the same table.
"""
import numpy as np

SIDE = 512
PX = 3.5
# name: x, y, w, h in the block. 8 px or more between two, so that mipmaps do not mix them.
MARKS = {
    "zebra": (4, 4, 224, 112), "patch0": (236, 4, 104, 72), "patch1": (348, 4, 104, 72), "drain": (460, 4, 44, 24),
    "dash0": (236, 84, 56, 11), "dash1": (300, 84, 56, 11), "line0": (236, 103, 224, 7),
    "kerbLit": (4, 124, 224, 16), "kerbShade": (236, 124, 224, 16),
    "edge": (4, 148, 224, 11), "line1": (236, 148, 224, 7),
    "foot": (4, 167, 224, 24), "tyres": (236, 163, 224, 44),
    "crack0": (4, 199, 224, 40), "crack1": (236, 215, 224, 40),
    "oil0": (4, 263, 64, 64), "oil1": (76, 263, 64, 64), "oil2": (148, 263, 64, 64), "manhole0": (220, 263, 64, 64), "manhole1": (292, 263, 64, 64),
    "damp0": (364, 263, 64, 64), "damp1": (436, 263, 64, 64),
    "worn0": (4, 335, 112, 80), "worn1": (124, 335, 112, 80), "leaves0": (244, 335, 112, 112), "leaves1": (364, 335, 112, 112),
    "crumbs": (4, 423, 112, 80), "seam": (124, 423, 112, 11),
    "ripple0": (124, 442, 112, 14), "ripple1": (124, 464, 112, 14), "shore": (244, 456, 256, 16), "pebbles": (244, 480, 56, 30),
}
# the water's bed by how far in from its edge (map units, negative on land): colour and how much it covers. game/banks.mjs has
# the same ends.
SHORE = [(-14, (104, 114, 70), 0), (-10, (110, 114, 72), 0.6), (-7, (170, 154, 112), 1), (-3.5, (164, 146, 106), 1), (-2, (122, 108, 78), 1),
         (-0.5, (112, 112, 88), 1), (1, (100, 134, 116), 1), (8, (86, 124, 120), 1), (18, (66, 108, 122), 1), (28, (54, 97, 121), 1), (40, (46, 89, 117), 1)]
WRAPS = {"foot", "kerbLit", "kerbShade", "edge", "line0", "line1", "seam"}  # end to end: their gutters go on with the other end
KERB_TOP, KERB_FACE, KERB_GUTTER = 9, 2, 5  # px, from the pavement to the road


def noise(rng, h, w, sigma, sigma_x=None):
    """Smooth noise that wraps, mean 0 and spread 1."""
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.fftfreq(w)[None, :]
    g = np.exp(-2 * np.pi ** 2 * ((sigma * fy) ** 2 + ((sigma_x or sigma) * fx) ** 2))
    n = np.fft.ifft2(np.fft.fft2(rng.standard_normal((h, w))) * g).real
    return (n - n.mean()) / n.std()


def step(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def grid(h, w):
    return np.mgrid[0:h, 0:w] + 0.5


def rgba(colour, shade, alpha):
    """The colour, lit by shade (1 is as it is), under alpha."""
    out = np.empty(alpha.shape + (4,))
    out[..., :3] = np.array(colour, float) * np.broadcast_to(shade, alpha.shape)[..., None]
    out[..., 3] = 255 * alpha
    return out


def paint(rng, h, w, colour, worn, soft=0.8, wraps=False):
    """Road paint: grain through it, chipped edges, rubbed off in places."""
    y, x = grid(h, w)
    edge = np.minimum(y, h - y) if wraps else np.minimum(np.minimum(y, h - y), np.minimum(x, w - x))
    edge = edge + 0.24 * noise(rng, h, w, 1.5)
    grain, rub = noise(rng, h, w, 0.6), noise(rng, h, w, 7)
    alpha = step(edge, 0.1, soft + 0.6) * (0.9 - 0.1 * step(rub, 0.2, 1.8)) * (1 - 0.6 * step(grain + 0.8 * rub, worn, worn + 0.8))
    return rgba(colour, 1 + 0.045 * grain + 0.03 * rub, np.clip(alpha, 0, 1))


def zebra(rng, h, w):
    out = np.zeros((h, w, 4))
    for i in range(5):  # a stripe of 11 px each 22.4, two cells long
        y = round(5.7 + i * 22.4)
        out[y:y + 11, 4:w - 4] = paint(rng, 11, w - 8, (218, 217, 209), 1.35)
    return out


def kerb(rng, h, w, lit):
    y, x = grid(h, w)
    grain, tone = noise(rng, h, w, 0.7), noise(rng, h, w, 5, 14)
    joint = np.minimum(x % 56, 56 - x % 56)  # a stone is 16 units long
    stone = np.floor(x / 56) % 4
    top = 1 + 0.035 * grain + 0.03 * tone + np.array([0.02, -0.035, 0.03, -0.02])[stone.astype(int)] - 0.3 * step(1.3 - joint, 0, 1)
    top = top + (0.1 * step(2 - y, 0, 1.5) if not lit else 0.08 * step(y - KERB_TOP + 2, 0, 1.5))
    shade = np.where(y < KERB_TOP, top, np.where(y < KERB_TOP + KERB_FACE, (1.12 if lit else 0.55) * top, 0.2))
    colour = np.where((y < KERB_TOP + KERB_FACE)[..., None], np.array([203, 201, 194.0]), np.array([110, 108, 104.0]))
    far = (y - KERB_TOP - KERB_FACE) / KERB_GUTTER
    gutter = (0.66 if lit else 0.78) * (1 - step(far, 0.1, 1)) + 0.05 * grain * (far < 0.8)
    alpha = np.where(far <= 0, 1, np.clip(gutter, 0, 1))
    alpha = alpha * np.where(y < 1, 0.55, 1)  # the joint with the slabs
    shade = np.where(y < 1, 0.38, shade)
    out = rgba((1, 1, 1), shade, alpha)
    out[..., :3] *= colour
    return out


def foot(rng, h, w):
    """Dirt and damp at the foot of a wall, which is at y = 0."""
    y, _ = grid(h, w)
    reach = h * (0.62 + 0.16 * noise(rng, h, w, 40, 14) + 0.06 * noise(rng, h, w, 2))
    alpha = 0.46 * (1 - step(y / np.maximum(reach, 5), 0, 1)) ** 1.3 + 0.2 * (1 - step(y, 0, 5))
    return rgba((52, 47, 40), 1, np.clip(alpha * (1 + 0.12 * noise(rng, h, w, 0.8)), 0, 1) * step(h - y, 0, 3))


def tyres(rng, h, w):
    """Two dark tracks along x, thickest at the stop line (the right end)."""
    y, x = grid(h, w)
    across = sum(np.exp(-((y - c + 0.7 * noise(rng, h, w, 30, 30)) / 4.2) ** 2) for c in (h * 0.27, h * 0.73))
    streaks = 1 + 0.22 * noise(rng, h, w, 0.8, 16) + 0.1 * noise(rng, h, w, 0.7)
    alpha = 0.4 * across * streaks * step(x, 0, w * 0.75) * step(w - x, 0, 9)
    return rgba((16, 16, 18), 1, np.clip(alpha, 0, 1) * step(np.minimum(y, h - y), 0, 4))


def crack(rng, h, w, wide):
    """A line that wanders along x, some branches; its lower side catches the light."""
    dark, light = np.zeros((h, w)), np.zeros((h, w))
    yy = np.arange(h) + 0.5

    def run(x0, y0, x1, slope, thick):
        y = y0
        for i, x in enumerate(range(x0, x1)):
            slope += rng.uniform(-0.38, 0.38) - 0.13 * slope
            y = np.clip(y + slope, 5, h - 6)
            taper = min(1, i / 14, (x1 - x) / 22) if x1 - x0 > 30 else (x1 - x) / (x1 - x0)
            half = thick * taper * rng.uniform(0.6, 1.1)
            dark[:, x] = np.maximum(dark[:, x], np.clip(half + 0.5 - abs(yy - y), 0, 1))
            light[:, x] = np.maximum(light[:, x], np.clip(1 - abs(yy - y - half - 0.9), 0, 1) * min(1, 2 * taper))
            if thick > 0.7 and rng.uniform() < 0.028:
                run(x, y, min(w - 4, x + int(rng.randint(14, 42))), rng.choice([-1.0, 1.0]), thick * 0.65)

    run(4, h / 2, w - 4, 0, wide)
    alpha = np.maximum(0.78 * dark, 0.22 * light * (1 - dark))
    return rgba((1, 1, 1), np.where(dark > 0.25, 24, 150), alpha)


def blot(rng, h, w, rough=0.22, fine=0.07):
    """1 in the middle of a ragged spot, 0 at the border."""
    y, x = grid(h, w)
    d = np.hypot((y - h / 2) / (h / 2), (x - w / 2) / (w / 2))
    return 1 - (d + rough * noise(rng, h, w, min(h, w) / 9) + fine * noise(rng, h, w, 1.6)), step(0.97 - d, 0, 0.14)


def oil(rng, h, w):
    s, rim = blot(rng, h, w, 0.16)
    alpha = 0.36 * step(s, 0.2, 0.66) + 0.14 * step(s, 0.5, 0.8)
    y, x = grid(h, w)
    for _ in range(7):  # drops round it
        a, d, r = rng.uniform(0, 6.28), rng.uniform(0.5, 0.86) * h / 2, rng.uniform(0.9, 2.3)
        alpha = np.maximum(alpha, 0.42 * step(r + 0.7 - np.hypot(y - h / 2 - d * np.sin(a), x - w / 2 - d * np.cos(a)), 0, 1.2))
    return rgba((17, 16, 18), 1, alpha * rim)


PUDDLE = 0.55  # how much a puddle covers


def damp(rng, h, w):
    """A puddle: dark, roundish and uneven, fading at its rim; the normal map makes it a mirror. Its noise is broad: a fine
    one grows spikes, and one of those looked like a pan's handle."""
    y, x = grid(h, w)
    d = np.hypot((y - h / 2) / (h / 2), (x - w / 2) / (w / 2)) + 0.11 * noise(rng, h, w, 10) + 0.02 * noise(rng, h, w, 3)
    return rgba((30, 30, 32), 1, PUDDLE * step(0.86 - d, 0, 0.2))


def patch(rng, h, w):
    """Newer asphalt: darker, its own grain, sealed round with tar."""
    y, x = grid(h, w)
    e = np.minimum(np.minimum(y, h - y), np.minimum(x, w - x)) + 0.8 * noise(rng, h, w, 5) + 0.35 * noise(rng, h, w, 1.2)
    grain = noise(rng, h, w, 0.75)
    seal = step(e, 1.2, 2.2) * (1 - step(e, 4.4, 5.8))
    out = rgba((47, 48, 52), 1 + 0.12 * grain + 0.03 * noise(rng, h, w, 9), 0.88 * step(e, 1.2, 2.4))
    out[..., :3] *= (1 - 0.42 * seal)[..., None]
    return out


def relit(h):
    """The light on a height map, against flat ground."""
    dy, dx = np.gradient(h)
    n = np.dstack([-dx, dy, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    sun = np.array([-0.4, 1.0, 1.2]) / np.linalg.norm([-0.4, 1.0, 1.2])
    return n @ sun / sun[2]


def manhole(rng, h, w, kind):
    y, x = grid(h, w)
    cy, cx = y - h / 2, x - w / 2
    d = np.hypot(cy, cx)
    if kind == 0:  # rings and spokes
        a = np.arctan2(cy, cx)
        high = 0.9 * (np.cos(d * 2 * np.pi / 6.5) > 0.1) * (abs(np.sin(4 * a)) * d > 1.6)
    else:  # a chequered plate
        high = 0.9 * ((np.floor(cx / 5) + np.floor(cy / 5)) % 2 == 0)
    high = np.where(d < 21, high, 0) + 1.3 * step(24.5 - d, 0, 1.5) * step(d - 20.5, 0, 1.5)
    light = np.clip(relit(high), 0.45, 1.5)
    out = rgba((86, 83, 80), light * (1 + 0.06 * noise(rng, h, w, 0.8) + 0.05 * noise(rng, h, w, 6)), step(29.5 - d, 0, 1.6))
    ring = step(d - 23.6, 0, 1) * (1 - step(d, 25.2, 26.2))
    out[..., :3] *= (1 - 0.68 * ring)[..., None]
    collar = step(d, 25.4, 26.6)  # concrete round it
    out[..., :3] = out[..., :3] * (1 - collar[..., None]) + collar[..., None] * (np.array([93, 92, 90]) * (1 + 0.07 * noise(rng, h, w, 0.8))[..., None])
    return out


def drain(rng, h, w):
    y, x = grid(h, w)
    e = np.minimum(np.minimum(y, h - y), np.minimum(x, w - x))
    slot = (np.minimum(y, h - y) > 5) & (e > 4) & ((x - 6) % 5 < 2.6)
    light = 1 + 0.06 * noise(rng, h, w, 0.8) + 0.25 * step(3 - y, 0, 1) - 0.2 * step(y - h + 3, 0, 1)
    out = rgba((98, 96, 92), light, step(e, 0.2, 1.2))
    out[slot, :3] = (20, 20, 21)
    return out


def worn(rng, h, w):
    """Trodden grass: the earth shows, blades left in it."""
    s, rim = blot(rng, h, w, 0.24, 0.12)
    blades = noise(rng, h, w, 1.1, 0.6)
    alpha = 0.56 * step(s + 0.09 * blades, 0.16, 0.72) * rim
    return rgba((122, 112, 74), 1 + 0.08 * noise(rng, h, w, 0.8) + 0.05 * noise(rng, h, w, 5), alpha)


def scatter(rng, h, w, count, tones, sizes, thin, shadow):
    """Leaves or crumbs: small ellipses at any angle, each with its shadow."""
    y, x = grid(h, w)
    out = np.zeros((h, w, 4))

    def over(colour, a):
        keep = out[..., 3:] / 255 * (1 - a[..., None])
        total = a[..., None] + keep
        out[..., :3] = np.where(total > 0, (np.array(colour) * a[..., None] + out[..., :3] * keep) / np.maximum(total, 1e-6), out[..., :3])
        out[..., 3:] = 255 * total

    for _ in range(count):
        r, t, turn, size = np.sqrt(rng.uniform(0, 1)) * 0.86, rng.uniform(0, 6.28), rng.uniform(0, 3.14), rng.uniform(*sizes)
        cy, cx = h / 2 + r * h / 2 * np.sin(t), w / 2 + r * w / 2 * np.cos(t)
        tone = np.array(tones[int(rng.randint(len(tones)))]) * rng.uniform(0.85, 1.12)

        def leaf(oy, ox):
            u, v = (x - cx - ox) * np.cos(turn) + (y - cy - oy) * np.sin(turn), (y - cy - oy) * np.cos(turn) - (x - cx - ox) * np.sin(turn)
            return np.clip((1 - np.hypot(u / size, v / (size * thin))) * size * thin + 0.5, 0, 1)

        over((25, 28, 18), shadow * leaf(1.1, 0.5))
        over(tone, leaf(0, 0))
    return out


def seam(rng, h, w):
    """Where two sheets of a painted roof meet, along x: a fold in the shade, and bolts."""
    y, x = grid(h, w)
    fold = np.exp(-((y - 4.6) / 0.95) ** 2)
    alpha, tone = 0.6 * fold, np.full((h, w), 30.0)
    crest = 0.35 * np.exp(-((y - 6.6) / 0.9) ** 2)
    tone, alpha = np.where(crest > alpha, 255, tone), np.maximum(alpha, crest)
    d = np.hypot((x % 28) - 14, y - 8.4)
    bolt = step(2.3 - d, 0, 0.9)
    head = 150 + 70 * step(8.6 - y, 0, 1.5)
    return rgba((1, 1, 1), tone * (1 - bolt) + head * bolt, np.maximum(alpha, 0.85 * bolt))


def shore(h, w):
    at = np.linspace(SHORE[0][0], SHORE[-1][0], w)
    stops = [s[0] for s in SHORE]
    out = np.zeros((h, w, 4))
    for k in range(3):
        out[..., k] = np.interp(at, stops, [s[1][k] for s in SHORE])
    out[..., 3] = 255 * np.interp(at, stops, [s[2] for s in SHORE])
    return out


def ripple(rng, h, w, kind):
    """A soft glint of bowed water: a broad one, or two short ones; faded to nothing at the ends."""
    y, x = grid(h, w)
    alpha = np.zeros((h, w))
    for cx, cy, half, bow, strong in ([(56, 8, 48, 4, 0.34)] if kind == 0 else [(34, 6, 28, 2, 0.3), (78, 9, 24, 3, 0.24)]):
        k = 1 - ((x - cx) / half) ** 2
        alpha += strong * np.clip(k, 0, 1) * np.exp(-(((y - cy + bow * k * 0.7) / 1.5) ** 2))
    return rgba((150, 184, 196), 1, np.clip(alpha, 0, 1))


def draw(name, h, w):
    rng = np.random.RandomState(list(MARKS).index(name) + 11)
    kind, n = name.rstrip("01234"), int(name[-1]) if name[-1].isdigit() else 0
    if kind == "zebra":
        return zebra(rng, h, w)
    if kind == "dash":
        return paint(rng, h, w, (216, 168, 44), 1.2)
    if kind == "edge":
        return paint(rng, h, w, (216, 168, 44), 1.4, wraps=True)
    if kind == "line":
        return paint(rng, h, w, (222, 222, 214), 1.4, wraps=True)
    if kind in ("kerbLit", "kerbShade"):
        return kerb(rng, h, w, kind == "kerbLit")
    if kind == "crack":
        return crack(rng, h, w, 1.15 if n == 0 else 0.95)
    if kind == "manhole":
        return manhole(rng, h, w, n)
    if kind == "leaves":
        return scatter(rng, h, w, 26 if n == 0 else 17, [(120, 96, 40), (150, 112, 42), (98, 74, 38), (110, 122, 48), (134, 84, 40)], (3.2, 5.2), 0.5, 0.4)
    if kind == "ripple":
        return ripple(rng, h, w, n)
    if kind == "shore":
        return shore(h, w)
    if kind == "pebbles":
        return scatter(rng, h, w, 9, [(168, 146, 114), (182, 164, 134), (150, 126, 94), (194, 178, 150)], (1.6, 3.4), 0.72, 0.18)
    if kind == "crumbs":
        return scatter(rng, h, w, 15, [(74, 72, 68), (120, 116, 108), (58, 54, 50)], (0.9, 1.9), 0.8, 0.25)
    return {"patch": patch, "drain": drain, "foot": foot, "tyres": tyres, "oil": oil, "damp": damp, "worn": worn, "seam": seam}[kind](rng, h, w)


def marks():
    """The block, SIDE x SIDE x 4."""
    out = np.zeros((SIDE, SIDE, 4), np.uint8)
    for name, (x, y, w, h) in MARKS.items():
        a = np.clip(np.rint(draw(name, h, w)), 0, 255).astype(np.uint8)
        out[y:y + h, x:x + w] = a
        if name == "shore":  # its ends go on
            out[y:y + h, x - 4:x], out[y:y + h, x + w:x + w + 4] = a[:, :1], a[:, -1:]
        if name in WRAPS:
            out[y:y + h, x - 4:x], out[y:y + h, x + w:x + w + 4] = a[:, -4:], a[:, :4]
    out[out[..., 3] == 0] = 0
    return out
