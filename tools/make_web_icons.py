"""The web page's icons: Kino's head and shoulders, from his large drawing (tools/kino/alto), on the menu's blue. Its hair and shirt
are in the colours that cut_kino.py dyes: they are given his own here.
Run: python tools/make_web_icons.py"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
BLUE = (0x2F, 0x7D, 0xE1, 255)  # kit/ui.mjs focusColor
BOX = (128, 52, 272, 196)  # of the sheet: him facing us, a square from over his hair to his chest
FILL = 1  # of the icon, his shoulders cut by its sides
HAIR, SHIRT = (58, 42, 34), (92, 96, 106)  # at full light

out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "game"
bust = np.asarray(Image.open(ROOT / "tools/kino/alto/kino-stand.png").convert("RGBA").crop(BOX)).astype(float)
r, g, b, a = (bust[..., i] for i in range(4))
for mask, light, colour in ((3 * (g - np.maximum(r, b)), g / 190, SHIRT), (3 * (0.55 * r - np.maximum(g, b)), r / 235, HAIR)):  # skin and lips have twice the green of such a red
    k = np.clip(mask / 40, 0, 1)[..., None]
    bust[..., :3] = bust[..., :3] * (1 - k) + np.clip(light[..., None] * np.array(colour), 0, 255) * k
bust = Image.fromarray(np.clip(bust, 0, 255).astype(np.uint8), "RGBA")
for size in (192, 512):
    side = round(size * FILL)
    icon = Image.new("RGBA", (size, size), BLUE)
    icon.alpha_composite(bust.resize((side, side), Image.LANCZOS), ((size - side) // 2, size - side))  # his chest reaches the bottom
    icon.convert("RGB").save(out / f"icon-{size}.png", optimize=True)
