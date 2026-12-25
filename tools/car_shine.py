"""The shine of the vehicles: tools/sheets/sheet-shine.png, half the size of sheet.png and of its layout. R and G: the normal of each
pixel of a vehicle's drawing, across it (to its right) and along it (to its rear), 128 flat; B: how much it shines. 0 outside the
vehicles. Worked out from what is known of a car seen from above (bonnet, windscreen, roof, rear window, boot, rounded towards the
sides), its silhouette and, lightly, the photo's relief; where it is dented the relief is strong, so that the reflection breaks.
The renderer (kit/topdown-gl.mjs) turns it with the car and lights it by the sun of the hour.

Run it after cut_cars.py. Usage: python tools/car_shine.py [--check]
"""
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from cut_cars import SHEET_PNG, VEHICLES_MJS, W, H, png_bytes

OUT = SHEET_PNG.with_name("sheet-shine.png")
LUMA = np.array([0.299, 0.587, 0.114])
# How much each shines: the higher, the brighter and the sharper the reflection.
GLASS, PAINT, LAMP_GLASS, METAL, BOX, PLASTIC, RUBBER, INSIDE = 1.0, 0.66, 0.8, 0.4, 0.26, 0.14, 0.08, 0.04
RELIEF, DENT = 0.5, 4.0  # how much of the photo's relief tilts the normals; times more where it is dented
# Along the drawing, 0 its front and 1 its rear: how far each place tilts the normal to the rear (under 0: to the front), and
# where its glass is: the windscreen and the rear window, and the side windows (along; across from, 0 the middle and 1 the side).
SEDAN = dict(tilt=[(0, -0.75), (0.05, -0.4), (0.1, -0.16), (0.2, -0.08), (0.24, -0.48), (0.35, -0.4), (0.39, -0.12), (0.53, 0), (0.66, 0.12), (0.71, 0.4), (0.82, 0.45), (0.86, 0.08), (0.92, 0.15), (1, 0.75)],
             screens=[(0.2, 0.37), (0.68, 0.84)], sides=(0.3, 0.76, 0.6))
SUV = dict(tilt=[(0, -0.75), (0.05, -0.4), (0.1, -0.16), (0.2, -0.08), (0.25, -0.48), (0.34, -0.4), (0.38, -0.12), (0.57, 0), (0.77, 0.12), (0.81, 0.45), (0.9, 0.55), (1, 0.8)],
           screens=[(0.21, 0.37), (0.78, 0.91)], sides=(0.3, 0.8, 0.6))
HATCH = dict(tilt=[(0, -0.75), (0.05, -0.4), (0.12, -0.14), (0.17, -0.48), (0.33, -0.4), (0.38, -0.08), (0.6, 0), (0.8, 0.12), (0.86, 0.5), (0.95, 0.6), (1, 0.8)],
             screens=[(0.18, 0.41), (0.83, 0.92)], sides=(0.3, 0.82, 0.62))
PICKUP = dict(tilt=[(0, -0.75), (0.06, -0.3), (0.18, -0.1), (0.23, -0.46), (0.32, -0.38), (0.37, -0.05), (0.62, 0), (0.66, 0.2), (0.7, 0), (0.95, 0.05), (1, 0.6)],
              screens=[(0.21, 0.34)], sides=(0.26, 0.6, 0.62))
SPORT = dict(tilt=[(0, -0.7), (0.1, -0.35), (0.26, -0.15), (0.31, -0.5), (0.42, -0.4), (0.48, -0.05), (0.6, 0.02), (0.68, 0.3), (0.85, 0.35), (0.9, 0.1), (1, 0.7)],
             screens=[(0.28, 0.45), (0.66, 0.86)], sides=(0.34, 0.7, 0.62))
JEEP = dict(tilt=[(0, -0.6), (0.06, -0.15), (0.27, -0.1), (0.31, -0.4), (0.36, -0.3), (0.39, 0), (0.88, 0), (0.93, 0.4), (1, 0.7)],
            screens=[(0.29, 0.37)], sides=(0.35, 0.86, 0.68))
CONVERTIBLE = dict(tilt=[(0, -0.75), (0.05, -0.4), (0.12, -0.15), (0.26, -0.1), (0.3, -0.48), (0.4, -0.38), (0.43, 0), (0.7, 0), (0.76, 0.1), (0.9, 0.2), (1, 0.75)],
                   screens=[(0.29, 0.42)], sides=(0.42, 0.75, 0.66))
BUSETA = dict(tilt=[(0, -0.7), (0.05, -0.45), (0.17, -0.35), (0.22, -0.05), (0.5, 0), (0.93, 0.05), (1, 0.6)], screens=[(0.05, 0.2)], sides=(0.2, 0.95, 0.86))
BUS = {
    "front": dict(tilt=[(0, -0.7), (0.05, -0.45), (0.16, -0.3), (0.2, -0.03), (1, 0)], screens=[(0.04, 0.18)], sides=(0.18, 0.99, 0.86)),
    "rear": dict(tilt=[(0, 0), (0.92, 0.03), (1, 0.6)], screens=[], sides=(0.01, 0.9, 0.86)),
    "feeder": dict(tilt=[(0, -0.7), (0.06, -0.45), (0.19, -0.3), (0.23, -0.03), (0.93, 0.03), (1, 0.6)], screens=[(0.05, 0.21)], sides=(0.2, 0.95, 0.86)),
}
# The cab of the truck and its box, which is flat.
TRUCK = dict(tilt=[(0, -0.7), (0.05, -0.35), (0.11, -0.12), (0.14, -0.45), (0.22, -0.35), (0.24, -0.05), (0.3, 0), (0.31, -0.25), (0.33, 0), (0.77, 0), (0.8, 0.25), (1, 0.5)],
             screens=[(0.11, 0.24)], sides=(0.14, 0.29, 0.72))
BOX_FROM = 0.3  # of the truck


def blur(a, sigma):
    """Gaussian, the edges held."""
    pad = int(sigma * 3) + 1
    b = np.pad(a, pad, mode="edge")
    y, x = np.fft.fftfreq(b.shape[0]), np.fft.fftfreq(b.shape[1])
    b = np.fft.ifft2(np.fft.fft2(b) * np.exp(-2 * (np.pi * sigma) ** 2 * (y[:, None] ** 2 + x[None, :] ** 2))).real
    return b[pad:-pad, pad:-pad]


def rects():
    """{(vehicle, state): (x0, y0, x1, y1)} of every drawing, in sheet px, from vehicles.mjs; state "" is the everyday one.
    And the vehicles that are painted."""
    out, vid, part, painted = {}, None, None, set()
    for line in VEHICLES_MJS.read_text(encoding="utf-8").splitlines():
        block = re.match(r"export const (\w+)", line)
        if block:
            part = block[1]
        if part not in ("VEHICLES", "BUSES", "AMBULANCE", "PATROL"):
            continue
        at = re.search(r"u0: ([\d.]+), v0: ([\d.]+), u1: ([\d.]+), v1: ([\d.]+)", line)
        if not at:
            continue
        box = tuple(round(float(v) * n) for v, n in zip(at.groups(), (W, H, W, H)))
        named = re.search(r'id: "([\w-]+)"', line)
        if named:
            vid = named[1]
            if "paint: true" in line:
                painted.add(vid)
            out[vid, ""] = box
        else:
            name = re.match(r"\s*(\w+):", line)[1]
            out[(name, "") if part == "BUSES" else (vid, name)] = box
    return out, painted


def body_of(mask):
    """The middle column and half the width of the body of an everyday drawing: what its rear half spans, mirrors left out."""
    rows = [np.nonzero(r)[0] for r in mask[int(len(mask) * 0.4):int(len(mask) * 0.9)]]
    left, right = np.median([r[0] for r in rows if len(r)]), np.median([r[-1] + 1 for r in rows if len(r)])
    return (left + right) / 2, (right - left) / 2


def car(rgb, mask, shape, cx, half, paint):
    """The large shape and the gloss of a car, a bus or the truck: (nx, ny, gloss). paint: where its paint is, any colour."""
    h, w = mask.shape
    x = np.arange(w)[None, :] + 0.5
    t = (np.arange(h) + 0.5) / h
    # each row's own half width: the nose and the tail are rounder than the middle
    wide = np.full(h, half)
    for y in range(h):
        on = np.nonzero(mask[y])[0]
        on = on[(on + 0.5 > cx - half - 1) & (on + 0.5 < cx + half + 1)]
        wide[y] = min(half, max(abs(on[0] - cx), abs(on[-1] + 1 - cx))) if len(on) else half
    s = (x - cx) / blur(wide[:, None], 2)
    edge = np.clip(np.abs(s), 0, 1)
    nx = np.sign(s) * (0.14 * edge + 0.66 * edge ** 5)
    along, tilt = zip(*shape["tilt"])
    ny = blur(np.interp(t, along, tilt)[:, None], 1.0) * np.ones((1, w))
    t = t[:, None]
    lum = rgb @ LUMA
    chroma = rgb.max(axis=2) - rgb.min(axis=2)
    dark, grey = lum < 70, chroma < 40
    gloss = np.full((h, w), PAINT)
    gloss[dark & grey] = PLASTIC
    gloss[grey & (chroma < 25) & (lum > 90) & (lum < 175)] = METAL  # grilles, vents, rails
    screen = np.zeros((h, w), bool)
    for a, b in shape["screens"]:
        screen |= (t >= a) & (t <= b) & (np.abs(s) < 0.86)
    glassy = (lum < 135) & (chroma < 60)
    gloss[screen & glassy] = GLASS
    a, b, out_from = shape["sides"]
    gloss[(t >= a) & (t <= b) & (np.abs(s) > out_from) & (lum < 90) & grey] = GLASS * 0.8
    red = (rgb[..., 0] > 110) & (rgb[..., 0] > 2 * rgb[..., 1]) & (np.abs(s) > 0.45)
    gloss[red & ((t > 0.9) | (t < 0.08))] = LAMP_GLASS
    gloss[paint] = PAINT
    gloss[np.abs(s) > 1.04] = PLASTIC  # mirrors, and what sticks out
    return nx, ny, gloss


def blob(rgb, mask, rider, paint):
    """The motorbike, standing, lying or ridden: rounded where it is wide; its paint and the helmet shine, the rest hardly."""
    soft = blur(mask.astype(float), 3.0)
    dy, dx = np.gradient(soft)
    nx, ny = np.clip(-dx * 6, -0.8, 0.8), np.clip(-dy * 6, -0.8, 0.8)
    lum = rgb @ LUMA
    chroma = rgb.max(axis=2) - rgb.min(axis=2)
    gloss = np.full(mask.shape, RUBBER)
    gloss[(chroma < 30) & (lum > 120)] = PAINT * (0.6 if rider else 1.0)  # chrome, the helmet's stripe
    gloss[(chroma > 70) & (rgb[..., 0] == rgb.max(axis=2))] = PAINT
    gloss[paint] = PAINT
    return nx, ny, gloss


def decoded(rgb):
    """A painted drawing (car_paint.py) as a mid grey car, so that its relief and its glass read as a photo's; and where the paint is."""
    w = np.maximum(rgb[..., 1] - np.maximum(rgb[..., 0], rgb[..., 2]), 0)
    out = rgb + 1.2 * w[..., None]
    out[..., 1] -= w
    return np.minimum(out, 255), w > 20


def rubber(rgb, mask):
    """The folds between the two halves of the articulated bus."""
    return np.zeros(mask.shape), np.zeros(mask.shape), np.full(mask.shape, RUBBER)


def build():
    sheet = np.asarray(Image.open(SHEET_PNG).convert("RGBA"), float)
    boxes, painted = rects()
    normal_x, normal_y, gloss = np.zeros((H, W)), np.zeros((H, W)), np.zeros((H, W))
    cut = lambda b: (sheet[b[1]:b[3], b[0]:b[2], :3], sheet[b[1]:b[3], b[0]:b[2], 3] >= 128)
    for (vid, state), box in boxes.items():
        rgb, mask = cut(box)
        h, w = mask.shape
        everyday_rgb, everyday = cut(boxes[vid, ""])
        paint = np.zeros(mask.shape, bool)
        if vid in painted:
            rgb, paint = decoded(rgb)
            everyday_rgb = decoded(everyday_rgb)[0]
        eh, ew = everyday.shape
        inside = dented = None
        if vid == "motorbike":
            nx, ny, g = blob(rgb, mask, state in ("", "kino"), paint)
        elif vid == "bellows":
            nx, ny, g = rubber(rgb, mask)
        else:
            shape = {"suv": SUV, "buseta": BUSETA, "delivery-truck": TRUCK, "ambulance": TRUCK, "hatchback": HATCH, "pickup": PICKUP, "sport": SPORT,
                     "jeep": JEEP, "minivan": SUV, "crossover": SUV, "convertible": CONVERTIBLE, **BUS}.get(vid, SEDAN)
            cx, half = body_of(everyday)
            more = w - ew  # a drawing with a door open is wider on the left; its body stands on the right
            nx, ny, g = car(rgb, mask, shape, cx + more, half, paint)
            if vid in ("delivery-truck", "ambulance"):
                t = (np.arange(h)[:, None] + 0.5) / h
                g = np.where((t > BOX_FROM) & (g > PLASTIC), BOX, g)
            if "open" in state.lower():  # past the body on the left: the door, its inside to the sky
                inside = np.arange(w)[None, :] + 0.5 < cx + more - half - 1
                g = np.where(inside, INSIDE, g)
            if "dented" in state.lower() and h == eh:
                off = np.abs(rgb[:, w - ew:] - everyday_rgb).mean(axis=2) if more >= 0 else np.zeros((h, w))
                dented = np.zeros((h, w))
                dented[:, w - off.shape[1]:] = np.clip((blur(off, 2.0) - 14) / 30, 0, 1)
        lum = blur(np.where(mask, rgb @ LUMA, (rgb @ LUMA)[mask].mean()), 0.7)
        fine = np.clip((lum - blur(lum, 3.0)) / 80, -1, 1)
        dy, dx = np.gradient(fine)
        much = RELIEF if dented is None else RELIEF * (1 + (DENT - 1) * dented)
        if dented is not None:
            g = g * (1 - 0.3 * dented)
        if inside is not None:
            much = np.where(inside, 0, much)
        nx, ny = nx - dx * much * 2, ny - dy * much * 2
        long = np.maximum(1, np.hypot(nx, ny) / 0.92)  # never past the rim
        x0, y0, x1, y1 = box
        normal_x[y0:y1, x0:x1] = np.where(mask, nx / long, 0)
        normal_y[y0:y1, x0:x1] = np.where(mask, ny / long, 0)
        gloss[y0:y1, x0:x1] = np.where(mask, g, 0)
    # Half the size: the normals are those of the solid pixels of each block, the shine is faded at the rim.
    half = lambda a: a.reshape(H // 2, 2, W // 2, 2).sum(axis=(1, 3))
    solid = np.zeros((H, W))
    for x0, y0, x1, y1 in boxes.values():
        solid[y0:y1, x0:x1] = sheet[y0:y1, x0:x1, 3] >= 128
    n = np.maximum(half(solid), 1)
    out = np.dstack([128 + 127 * half(normal_x) / n, 128 + 127 * half(normal_y) / n, 255 * half(gloss) / 4, np.full((H // 2, W // 2), 255.0)])
    return png_bytes(np.round(out).astype(np.uint8))


if __name__ == "__main__":
    data = build()
    if "--check" in sys.argv:
        assert OUT.read_bytes() == data, "sheet-shine.png is stale"
        print("check ok")
    else:
        OUT.write_bytes(data)
        print(f"wrote {OUT}, {len(data) // 1024} KB")
