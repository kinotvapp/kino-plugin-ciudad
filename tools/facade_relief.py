"""The relief of the walls: tools/ground/facades-normal.jpg, a normal map of facades.jpg worked out from what is known of it (its glass
is sunk, frames and sills stand out, bricks between their joints), and the shadows those throw, which cut_ground.py bakes in with it.
The same for the second sheet, facades-2.jpg (facades-2-normal.jpg): its openings, doors, sills and pots are boxes told by hand (PARTS2).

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


# facades-2.jpg, 4 x 3 modules of 512 px: (x0, y0, x1, y1, height) in the sheet. A later box goes over an earlier one; glass, found
# by its colour, lies deeper still, so that mullions and bars stand a little in front of it.
RECESS, DOOR, DARK, LEDGE, POT = -8, -6, -13, 12, 9
PARTS2 = (
    (72, 146, 437, 503, RECESS),  # A1: the portal
    (575, 146, 960, 425, RECESS), (832, 212, 958, 504, RECESS), (568, 428, 830, 452, LEDGE),  # A2
    (1094, 152, 1466, 503, RECESS),  # A3
    (1597, 142, 1986, 506, DOOR),  # A4: the shutter
    (64, 664, 209, 1016, DOOR), (276, 646, 459, 867, RECESS),  # B1
    (687, 662, 850, 1015, DOOR), (567, 966, 643, 1022, POT), (890, 958, 973, 1022, POT),  # B2
    (1083, 663, 1477, 1015, DOOR),  # B3
    (1589, 662, 1845, 866, RECESS), (1854, 662, 1993, 1018, DARK), (1570, 868, 1853, 888, LEDGE),  # B4
    (54, 1160, 226, 1372, RECESS), (286, 1160, 458, 1372, RECESS), (50, 1376, 231, 1390, LEDGE), (281, 1376, 462, 1390, LEDGE),  # C1
    (582, 1178, 722, 1374, RECESS), (814, 1178, 957, 1374, RECESS), (575, 1379, 724, 1402, LEDGE), (813, 1379, 962, 1402, LEDGE),  # C2
    (1194, 1166, 1366, 1462, RECESS), (1130, 1463, 1430, 1490, LEDGE),  # C3: the balcony's slab
    (1160, 1420, 1202, 1460, POT), (1222, 1430, 1256, 1460, POT), (1358, 1422, 1398, 1460, POT),
    (1712, 1160, 1874, 1362, RECESS),  # C4
)


def blur(a, sigma):
    """Gaussian, wrapping round."""
    y, x = np.fft.fftfreq(a.shape[0]), np.fft.fftfreq(a.shape[1])
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * sigma) ** 2 * (y[:, None] ** 2 + x[None, :] ** 2))).real


def photo(name="facades"):
    return np.asarray(Image.open(ART / f"{name}.jpg").convert("RGB"), float)


def glass_of(a):
    """The glass: dark blue."""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    return (b > r + 15) & (b > g) & (a @ LUMA < 90)


def grain(a):
    lum = a @ LUMA
    return np.clip((lum - blur(lum, 9)) / 40, -1, 0.35) * GRAIN


def height2():
    """As height(), for facades-2.jpg."""
    a = photo("facades-2")
    h = grain(a)
    for x0, y0, x1, y1, z in PARTS2:
        h[y0:y1, x0:x1] = z + h[y0:y1, x0:x1]
    return blur(np.where(glass_of(a), float(SUNK), h), 0.8)


def height():
    """How far each pixel stands out of its wall."""
    a = photo()
    glass = glass_of(a)
    im = lambda m: Image.fromarray((m * 255).astype(np.uint8))
    opening = np.asarray(im(glass).filter(ImageFilter.MaxFilter(17)).filter(ImageFilter.MinFilter(17))) > 0
    frame = np.asarray(im(opening).filter(ImageFilter.MaxFilter(15))) > 0
    h = np.where(frame, FRAME, grain(a))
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


def jpeg(h):
    out = BytesIO()
    Image.fromarray(np.rint((normal(h) + 1) * 127.5).clip(0, 255).astype(np.uint8)).save(out, "JPEG", quality=95, subsampling=0)
    return out.getvalue()


if __name__ == "__main__":
    for out, h in ((OUT, height), (ART / "facades-2-normal.jpg", height2)):
        if "--check" in sys.argv:
            assert out.read_bytes() == jpeg(h()), f"{out.name} is stale"
            print(f"{out.name} up to date")
        else:
            out.write_bytes(jpeg(h()))
            print(f"wrote {out}")
