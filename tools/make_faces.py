"""Build game/sprites/faces.webp and faces-dye.webp: the 16 heads facing us, head and shoulders, 256 px a cell, women 1-8 in the
first row and men 1-8 in the second, for the card and the talk (game/faces.mjs). A pixel on screen is
  faces.webp + 1.6 * (dye.r * skin + dye.g * hair or cap + dye.b * top), as people-dye does; lips, eyes, glasses and beards are
in faces.webp with their own colours.

Usage: python tools/make_faces.py [women.jpeg men.jpeg]      two portrait sheets, 4 x 2 on pure blue, hair red, top green
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

from citizen_parts import grown, labels

ROOT = Path(__file__).resolve().parent.parent
HEADS = ROOT / "tools" / "citizens" / "alto"
SOURCE = (HEADS / "woman-portraits.jpeg", HEADS / "man-portraits.jpeg")  # the owner's
OUT, DYE_OUT = ROOT / "game" / "sprites" / "faces.webp", ROOT / "game" / "sprites" / "faces-dye.webp"
PX, UNIT = 256, 1.6  # a dye byte of 255: the pixel shows this much of the colour (make_citizens.DYE_UNIT)
FINE = 2  # skin, hair and top are told apart at this many times the size: a pixel of two of them then has its share of each
BIG, Q = PX * FINE, PX * FINE / 192  # Q: the sizes below are in 192ths of the side


def ramp(x, lo, hi):
    return np.clip((x - lo) / (hi - lo), 0, 1)


def cells(path):
    """The eight portraits of a sheet, RGBA on nothing."""
    art = Image.open(path).convert("RGB")
    w, h = art.size
    for n in range(8):
        col, row, inset = n % 4, n // 4, 8  # the lines between cells
        c = np.asarray(art.crop((round(col * w / 4) + inset, round(row * h / 2) + inset,
                                 round((col + 1) * w / 4) - inset, round((row + 1) * h / 2) - inset))).astype(float)
        # nothing in a portrait has more blue than green, and the top far less: what there is of it is the sheet, also between the curls
        cloth = ramp(c[..., 1] / np.maximum(c[..., 0], 8), 1.2, 1.6)
        blue = np.clip((c[..., 2] - c[..., 1] * (1 - 0.7 * cloth) - 12) / 215, 0, 1)
        part = np.maximum(1 - blue, 0.05)[..., None]
        c = np.clip((c - (1 - part) * [0, 0, 255]) / part, 0, 255)
        c[..., 2] = np.where(blue > 0, np.minimum(c[..., 2], c[..., 1]), c[..., 2])
        alpha = np.where(blue > 0.95, 0, 1 - blue)
        lab, _ = labels(alpha > 0.1)
        sizes = np.bincount(lab.ravel())
        sizes[0] = 0
        alpha[lab != sizes.argmax()] = 0  # crumbs
        yield np.dstack([c * (alpha > 0)[..., None], alpha * 255]).round().astype(np.uint8)


def framed(c):
    """Head and shoulders of a figure, BIG a side."""
    ys, xs = np.where(c[..., 3] >= 128)
    y0, tall = ys.min(), ys.max() - ys.min()
    side = 0.86 * tall
    mid = np.median(xs[ys < y0 + 0.5 * tall])
    box = (mid - side / 2, y0 - 0.05 * side, mid + side / 2, y0 + 0.95 * side)
    pad = int(side)
    art = Image.new("RGBA", (c.shape[1] + 2 * pad, c.shape[0] + 2 * pad))
    art.paste(Image.fromarray(c), (pad, pad))
    # premultiplied, or the clear pixels' black comes into the rim
    return np.asarray(art.convert("RGBa").resize((BIG, BIG), Image.LANCZOS, box=tuple(v + pad for v in box)).convert("RGBA")).astype(float)


def smooth(share, alpha):
    """A share of the pixels without the steps that the jpeg leaves on its edge."""
    def soft(x):
        return np.asarray(Image.fromarray(x.round().astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.9 * Q))).astype(float)
    return ramp(soft(share * alpha) / np.maximum(soft(alpha), 1), 0.3, 0.7)


def dyed(a, beards):
    """(what is not dyed, how much of skin, hair and top each pixel shows) of a face."""
    c, alpha = a[..., :3], a[..., 3]
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    v, lo = c.max(-1), c.min(-1)
    d = np.maximum(v - lo, 1e-6)
    s = (v - lo) / np.maximum(v, 1)
    hue = 60 * np.where(v == r, (g - b) / d, np.where(v == g, 2 + (b - r) / d, 4 + (r - g) / d))
    seen = (alpha > 0) * ramp(v, 18, 35)
    top = seen * ramp(s, 0.18, 0.3) * ((hue >= 62) & (hue <= 180))
    # an edge pixel half skin, half cloth: a yellowish one beside the cloth is the cloth's
    top = np.maximum(top, seen * ramp(s, 0.15, 0.25) * ((hue > 40) & (hue < 62)) * grown(top > 0.5, round(2 * Q)))
    # hair and caps: a red with far more red than green; lips are such a red too, but where a mouth is
    yy, xx = np.mgrid[0:BIG, 0:BIG] / BIG
    lip = (np.abs(xx - 0.5) < 0.11) & ((yy > 0.55) & (yy < 0.66) if beards else (yy > 0.48) & (yy < 0.585))
    sure = (alpha > 60) & (v > 30) & (s > 0.62) & (hue > -20) & (hue < 14) & (r > 1.8 * np.maximum(g, b))
    lab, _ = labels(sure)
    sizes = np.bincount(lab.ravel())
    sizes[0] = 0
    lips = np.bincount(lab.ravel(), weights=((np.abs(xx - 0.5) < 0.11) & (yy > 0.4) & (yy < 0.7)).ravel(), minlength=len(sizes)) > 0.6 * sizes
    sure = ((sizes >= 40 * Q * Q) & ~lips)[lab]
    red = seen * ramp(s, 0.45, 0.6) * ((hue > -25) & (hue < 20)) * grown(sure, round(3 * Q))
    red = np.maximum(red, sure * 1.0)
    skin = (alpha > 0) * ramp(s, 0.12, 0.22) * ((hue > -20) & (hue < 50)) * (1 - red) * (1 - top)
    # red hair over a green top passes through the colours of skin: a thread of skin between the two is theirs
    thread = (skin > 0) & grown(red > 0.5, round(3 * Q)) & grown(top > 0.5, round(3 * Q)) & ~grown(~grown(skin < 0.5, round(2 * Q)), round(3 * Q))
    red = np.where(thread & (hue < 30), 1 - top, red)
    top = np.where(thread & (hue >= 30), 1 - red, top)
    skin = np.where(thread, 0, skin)
    both = red + skin
    red = np.minimum(both, smooth(red, alpha))
    skin = both - red
    y = c @ np.array([0.299, 0.587, 0.114])
    sk = (skin > 0.9) & (alpha >= 128) & (r > b * 1.15)
    mid = np.median(y[sk])
    redness = (r - g) / np.maximum(v, 1)
    skin = skin * (1 - 0.65 * ramp(redness - np.median(redness[sk]), 0.09, 0.17) * lip)  # lips
    skin = skin * ramp(y / mid, *((0.28, 0.55) if beards else (0.08, 0.2)))  # beards; brows and eyes only when very dark
    w = np.zeros(c.shape)
    k = np.clip((y / mid) ** 0.95, 0.4, 1.3)
    w[..., 0] = skin * np.where(k > 1.1, 1.1 + (k - 1.1) * 0.5, k)
    for i, m in ((1, red), (2, top)):
        ref = np.percentile(v[m > 0.9], 80) if (m > 0.9).any() else 1
        w[..., i] = m * np.clip(v / ref, 0, 1.15)
    detail = c * (1 - np.clip(skin + red + top, 0, 1))[..., None]
    # to PX a side: what covers a pixel counts, what is clear does not
    def small(x):
        return x.reshape(PX, FINE, PX, FINE, -1).mean((1, 3))
    part = small(alpha)
    shown = np.maximum(part, 1e-6)
    detail, w = small(detail * alpha[..., None]) / shown, small(w * alpha[..., None]) / shown
    out = np.dstack([np.clip(np.round(detail), 0, 255), np.round(part)])
    return out.astype(np.uint8), np.clip(np.round(w * 255 / UNIT), 0, 255).astype(np.uint8)


def main(sources):
    sheet, mask = np.zeros((2 * PX, 8 * PX, 4), np.uint8), np.zeros((2 * PX, 8 * PX, 3), np.uint8)
    for row, path in enumerate(sources):
        for n, c in enumerate(cells(path)):
            at = np.s_[row * PX:(row + 1) * PX, n * PX:(n + 1) * PX]
            sheet[at], mask[at] = dyed(framed(c), row == 1)
    mask[sheet[..., 3] == 0] = 0
    # lossy, the fringes of one sheet against the other show as bright rims: lossless, and in steps to stay small
    sheet[..., :3] = sheet[..., :3] // 4 * 4 + 2
    mask = np.minimum((mask + 4) // 8 * 8, 255).astype(np.uint8)
    Image.fromarray(sheet).save(OUT, lossless=True, method=6)
    Image.fromarray(mask).save(DYE_OUT, lossless=True, method=6)
    print(f"{OUT.name} {OUT.stat().st_size} B, {DYE_OUT.name} {DYE_OUT.stat().st_size} B")


if __name__ == "__main__":
    main([Path(p) for p in sys.argv[1:3]] if len(sys.argv) > 2 else SOURCE)
