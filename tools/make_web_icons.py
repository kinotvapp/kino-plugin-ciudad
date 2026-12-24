"""The web page's icons: Kino's head and shoulders, as he stands facing us (cell 0, 0 of kino.webp), on the menu's blue.
Run: python tools/make_web_icons.py"""
from pathlib import Path

from PIL import Image

GAME = Path(__file__).resolve().parent.parent / "game"
BLUE = (0x2F, 0x7D, 0xE1, 255)  # kit/ui.mjs focusColor
SIDE = 44  # px of the cell taken, a square from the top of his hair to under his shoulders
FILL = 0.88  # of the icon: what a launcher that cuts it round still shows

cell = Image.open(GAME / "sprites" / "kino.webp").convert("RGBA").crop((0, 0, 128, 128))
left, top, right, _ = cell.getbbox()
x = (left + right - SIDE) // 2
bust = cell.crop((x, top, x + SIDE, top + SIDE))
for size in (192, 512):
    side = round(size * FILL)
    icon = Image.new("RGBA", (size, size), BLUE)
    icon.alpha_composite(bust.resize((side, side), Image.LANCZOS), ((size - side) // 2, size - side))  # his shoulders reach the bottom
    icon.convert("RGB").save(GAME / f"icon-{size}.png", optimize=True)
