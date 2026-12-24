"""The relief of the roofs: how far each px of a roof's piece stands out, by what it is made of, and its light: barrel tiles in
courses over one another, corrugated zinc, strips of felt, gravel. cut_ground.py bakes it in, with the shadows it throws."""
import numpy as np
from facade_relief import blur, normal, shadow

LUMA = np.array([0.299, 0.587, 0.114])
STRENGTH = {"teja": 0.34, "zinc": 0.3, "felt": 0.3, "gravel": 0.5}


def height(name, a):
    """Of the crop a of the photo (rows x columns x 3), px."""
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(float)
    if name == "teja":  # 8 tiles across, the first crown at 12; 6 courses, each over the next one down, their rims bowed
        half = w / 16
        off = (x - 12.2 + half) % (2 * half) - half
        round_ = np.sqrt(np.clip(1 - (off / (0.84 * half)) ** 2, 0, 1))
        course = h / 6
        return 15 * round_ + 7 * ((y - 72 - 6 * round_) / course % 1) * (round_ > 0)
    if name == "zinc":
        return 5 * np.cos(2 * np.pi * 7 * x / w - 0.25)
    if name == "felt":  # each strip lies over the next one down
        return 5 * (y / (h / 4) % 1)
    lum = a @ LUMA
    return np.clip((blur(lum, 1) - blur(lum, 9)) / 14, -2, 2.5)


def lit(name, a, sun):
    """What the light under sun makes of each px, 1 on average."""
    z = blur(height(name, a), 0.8)
    d = normal(z) @ sun / sun[2] - 1
    d = np.where(d > 0, d / np.percentile(d[d > 0], 97), d / np.percentile(-d[d < 0], 97))
    out = (1 + STRENGTH[name] * np.clip(d, -1, 1)) * (shadow(z, sun) if name != "zinc" else 1)
    return out / out.mean()
