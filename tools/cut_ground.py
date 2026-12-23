"""Compose game/sprites/ground.png: the textures of the asphalt, the slabs and the grass, their relief baked in.

Reads tools/ground/{asphalt,slabs,grass}.jpg and their -normal.jpg (owner art, 1024x1024, 4x4 map cells each).
One 256 px block each (the fourth is empty), of 4x4 cells of 64 px: 56 px of art and a 4 px gutter that goes on with
the neighbouring art, round the edges of the texture too, so cells join and mipmaps do not bleed.
Usage: python tools/cut_ground.py [--check]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from cut_cars import png_bytes

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "tools" / "ground"
GROUND_PNG = ROOT / "game" / "sprites" / "ground.png"
CELL, GUT = 64, 4
INNER = CELL - 2 * GUT
SIDE = 4 * INNER  # the whole texture, shrunk
SUN = np.array([-1.0, 1.0, 1.4]) / np.linalg.norm([-1.0, 1.0, 1.4])  # x right, y up: from the upper left
LUMA = np.array([0.299, 0.587, 0.114])
# name: relief (most it lights or darkens), sigma of the unevenness taken out, mean colour, contrast, soft limit of
# the bright and dark spots, seamless by blending, source px the sample is shifted
TEXTURES = [
    # the photo is greenish: grey, a little cool, nearly the painted #3a3d42
    ("asphalt", 0.07, 48, (60, 62, 66), 1.2, 14, True, 0.0),
    # the joint's walls are thinner than a pixel of the result: 0.3 here is about +-12 % of light there
    # its joints are on the wrap already, centred: shifted half a target pixel each falls on one pixel, not on two
    ("slabs", 0.3, 96, (169, 167, 160), 0.9, 80, False, -1024 / SIDE / 2),
    ("grass", 0.07, 14, (77, 118, 62), 0.75, 16, True, 0.0),
]


def relief(name, strength):
    """The brightness a normal map gives under SUN, against flat ground."""
    n = np.asarray(Image.open(ART / f"{name}-normal.jpg").convert("RGB"), float) / 127.5 - 1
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


def texture(name, strength, sigma, colour, contrast, limit, blend, shift):
    """SIDE x SIDE x 3, tiling."""
    a = np.asarray(Image.open(ART / f"{name}.jpg").convert("RGB"), float) * relief(name, strength)[..., None]
    lum = a @ LUMA
    a -= (low(lum, sigma) - lum.mean())[..., None]  # no patch brighter than another: it would show every 4 cells
    if blend:  # the grain ones: nor may the grain be coarser in one part than in another
        mean = a.mean((0, 1))
        spread = np.sqrt(low((a @ LUMA - mean @ LUMA) ** 2, sigma))
        a = seamless(mean + (a - mean) * (spread.mean() / spread)[..., None])
    pad = 64
    wide = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), "wrap").astype(np.float32)
    box = (pad + shift, pad + shift, pad + shift + a.shape[1], pad + shift + a.shape[0])
    small = np.stack([np.asarray(Image.fromarray(wide[..., i]).resize((SIDE, SIDE), Image.BOX, box=box), float) for i in range(3)], 2)
    d = small - small.mean((0, 1))
    if name == "asphalt":
        d = (d @ LUMA)[..., None] * np.ones(3)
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
    return png_bytes(out)


def main():
    data = build()
    if "--check" in sys.argv[1:]:
        if not GROUND_PNG.exists() or GROUND_PNG.read_bytes() != data:
            sys.exit(f"{GROUND_PNG.name} is stale: run python tools/cut_ground.py")
        print("ground.png up to date")
        return
    GROUND_PNG.write_bytes(data)
    print(f"wrote {GROUND_PNG} ({len(data)} bytes)")


if __name__ == "__main__":
    main()
