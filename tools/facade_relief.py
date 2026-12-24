"""The relief of the walls: tools/ground/facades-normal.jpg, a normal map of facades.jpg worked out from what is known of it (its glass
is sunk, frames and sills stand out, bricks between their joints), and the shadows those throw, which cut_ground.py bakes in with it.

Usage: python tools/facade_relief.py [--check]
"""
import sys
from io import BytesIO
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ART = Path(__file__).resolve().parent / "ground"
OUT = ART / "facades-normal.jpg"
LUMA = np.array([0.299, 0.587, 0.114])
SUNK, FRAME, SILL, GRAIN = -13, 3, 12, 2.2  # px of the photo, over the wall; GRAIN: from the deepest joint to the face of a brick
# Sills, a lintel and the balcony's slab: (x0, y0, x1, y1).
SILLS = ((43, 247, 157, 259), (210, 247, 317, 259), (403, 246, 515, 267), (571, 246, 682, 267), (1113, 307, 1421, 332),
         (93, 630, 270, 645), (404, 600, 520, 615), (566, 600, 682, 615), (847, 596, 961, 611), (1209, 596, 1324, 609),
         (99, 794, 267, 809), (101, 1016, 262, 1031), (387, 974, 479, 988), (497, 974, 588, 988), (606, 974, 699, 988))
SHADE = 0.5  # what is left of the light in a shadow


def blur(a, sigma):
    """Gaussian, wrapping round."""
    y, x = np.fft.fftfreq(a.shape[0]), np.fft.fftfreq(a.shape[1])
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * sigma) ** 2 * (y[:, None] ** 2 + x[None, :] ** 2))).real


def photo():
    return np.asarray(Image.open(ART / "facades.jpg").convert("RGB"), float)


def height():
    """How far each pixel stands out of its wall."""
    a = photo()
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    glass = (b > r + 15) & (b > g) & (a @ LUMA < 90)
    im = lambda m: Image.fromarray((m * 255).astype(np.uint8))
    opening = np.asarray(im(glass).filter(ImageFilter.MaxFilter(17)).filter(ImageFilter.MinFilter(17))) > 0
    frame = np.asarray(im(opening).filter(ImageFilter.MaxFilter(15))) > 0
    lum = a @ LUMA
    fine = np.clip((lum - blur(lum, 9)) / 40, -1, 0.35) * GRAIN
    h = np.where(frame, FRAME, fine)
    h = np.where(opening, 1.0, h)  # bars and mullions, in front of the glass
    h = np.where(glass, SUNK, h)
    for x0, y0, x1, y1 in SILLS:
        h[y0:y1, x0:x1] = SILL
    return blur(h, 0.8)


def normal(h):
    dx, dy = np.gradient(h, axis=1), -np.gradient(h, axis=0)  # y up
    n = np.dstack([-dx, -dy, np.full_like(h, 1.6)])
    return n / np.linalg.norm(n, axis=2, keepdims=True)


def shadow(h, sun):
    """SHADE where something between it and the sun stands higher, 1 elsewhere, soft at the edge."""
    flat = np.hypot(sun[0], sun[1])
    ux, uy, rise = sun[0] / flat, -sun[1] / flat, sun[2] / flat  # towards the sun; rows go down
    dark = np.zeros(h.shape, bool)
    for t in range(2, 26):
        dx, dy = round(ux * t), round(uy * t)
        dark |= np.roll(h, (-dy, -dx), (0, 1)) > h + rise * t + 0.8
    return 1 - (1 - SHADE) * blur(dark.astype(float), 1.2)


def jpeg():
    out = BytesIO()
    Image.fromarray(np.rint((normal(height()) + 1) * 127.5).clip(0, 255).astype(np.uint8)).save(out, "JPEG", quality=95, subsampling=0)
    return out.getvalue()


if __name__ == "__main__":
    if "--check" in sys.argv:
        assert OUT.read_bytes() == jpeg(), "facades-normal.jpg is stale"
        print("check ok")
    else:
        OUT.write_bytes(jpeg())
        print(f"wrote {OUT}")
