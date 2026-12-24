"""Pack the sheets of tools/sheets (PNG, what the other tools write and the tests read) into game/sprites/*.webp, what the phone
downloads: a third of the bytes. Run it after any tool that writes a sheet. --check: they are the sheets', close enough."""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SHEETS, OUT = ROOT / "tools" / "sheets", ROOT / "game" / "sprites"
# 0: without loss. The shine's channels are normals and amounts. The dye's channels are weights, not colours; the hero and the signs are seen large.
QUALITY = {"people-dye": 0, "kino": 0, "kino-dye": 0, "kino-moto-dye": 0, "sheet": 0, "sheet-shine": 0, "props": 95, "people": 92, "ground": 90, "roofs": 92,
           "ground-normal": 0, "props-normal": 0, "roofs-normal": 0}  # lossy WebP halves R and G's resolution: far off


def rgba(f):
    return np.asarray(Image.open(f).convert("RGBA")).astype(int)


def pack(name):
    q = QUALITY[name]
    # exact: the colour under clear pixels is kept, which mipmaps mix into the edges. Alpha never loses anything.
    Image.open(SHEETS / f"{name}.png").convert("RGBA").save(
        OUT / f"{name}.webp", "WEBP", lossless=q == 0, quality=q or 100, method=6, alpha_quality=100, exact=True)


def check(name):
    a, b = rgba(SHEETS / f"{name}.png"), rgba(OUT / f"{name}.webp")
    assert a.shape == b.shape and np.array_equal(a[..., 3], b[..., 3]), f"{name}.webp is stale"
    off = np.abs(a - b)[..., :3][a[..., 3] > 127].mean()
    assert off <= (4 if QUALITY[name] else 0), f"{name}.webp is stale: {off:.2f} off"
    return off


if __name__ == "__main__":
    assert {f.stem for f in SHEETS.glob("*.png")} == set(QUALITY), "a sheet without a quality"
    with ThreadPoolExecutor(4) as pool:
        if "--check" not in sys.argv:
            list(pool.map(pack, QUALITY))
        for name, off in zip(QUALITY, pool.map(check, QUALITY)):
            print(f"{name}.webp {(OUT / f'{name}.webp').stat().st_size // 1024} KB, {off:.2f} off")
