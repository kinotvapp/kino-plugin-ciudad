"""Build game/sprites/people.png: 60 citizens assembled from parts, seen a bit from above, and their dogs and cats; and
game/looks.mjs: what each one wears and where the pets are.

Sheet: 32 cols x (42 + the police's) rows of 64x64, cell i = row * 32 + col; cells 600-607 and 1208-1215 are empty.
  Look 0..59:  i = look * 10 + d * 2 + step; d = s, se, e, ne, n; step 0 idle, 1 step.
  Fighting:    i = 608 + look * 10 + side * 3 + pose; side = s, e, n; pose 0 guard, 1 punch, 2 hurt.
               i = 608 + look * 10 + 9: down (the hurt figure facing e, on its back).
  Dogs and cats: from 1216, eleven cells a coat (PETS in looks.mjs). Art: tools/props/dog-sheet.png and cat-sheet.png
  (4x3: stand, step, other step, sit x front, right side, back; markers: fur yellow, ears and patches red, collar blue;
  white and black stay). The sitting back view is left out.
  Police on duty: from 1344, the uniforms the officers of homes.json need (POLICE, UNIFORMS in looks.mjs), each drawing
  once. Art: tools/citizens/police-body.png (5x3: standing, step, stop) and police-heads.png (5x4: man, woman, both angry).
A missing fight-N.png or heads-hurt.png / heads-angry.png falls back to the art there is.
Saved as a 256-colour palette PNG with hard alpha.

Usage: python tools/make_citizens.py          build both
       python tools/make_citizens.py --check  check both
"""
import io
import json
import random
import sys
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tools" / "citizens"
OUT = ROOT / "game" / "sprites" / "people.png"
LOOKS_OUT = ROOT / "game" / "looks.mjs"
CELL, COLS, FEET = 64, 32, 60
LOOKS, DIRS, STEPS = 60, 5, 2
FIGHT0, FIGHT_PER_LOOK, SIDES = 608, 10, (0, 2, 4)  # sides are the source columns s, e, n
MAX_BYTES = 2_000_000
MAX_SIDE = 4096  # the sheet is past 2048 high since the pets; this is what Android GPUs take

SKIN = ["#FFE0C4", "#F1C27D", "#D9A066", "#B5763F", "#8D5524", "#5C3317"]
HAIR = ["#1F1A17", "#4A2C17", "#8B5A2B", "#D8B25A", "#B5502A", "#9A9A9A"]
TOP = ["#D64541", "#E67E22", "#F4D03F", "#27AE60", "#16A0A0", "#2E86DE", "#8E44AD", "#E86FA0", "#ECECEC"]
BOTTOM = ["#2C3E66", "#3B3B3B", "#7A5C3E", "#B8A678", "#6B2D3A", "#4F6B3A"]
NAMES = dict(zip(SKIN + HAIR + TOP + BOTTOM, [
    "very light", "light", "tan", "brown", "dark brown", "black",
    "black", "dark brown", "brown", "blond", "red", "grey",
    "red", "orange", "yellow", "green", "teal", "blue", "purple", "pink", "white",
    "navy", "charcoal", "brown", "khaki", "wine", "olive"], strict=True))
OUTFITS, HEADS = ["pants", "dress", "skirt", "shorts"], ["short", "long", "curly", "cap"]  # body-N.png, the rows of heads-1.png
PET_ART = {"dog": ROOT / "tools" / "props" / "dog-sheet.png", "cat": ROOT / "tools" / "props" / "cat-sheet.png"}
PET_HEIGHT = {"dog": 52, "cat": 40}  # px of the standing front figure in its 64 px cell: 26 u and 20 u
PET_FIGURES = (0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10)  # the sitting back view (11) is left out: the side one serves
PET_FEET = 60  # the people's feet line
# coat key (identity-data.mjs) -> fur, patches, collar
PET_COATS = {
    "dog": {"brown": ((196, 132, 72), (120, 72, 36), (200, 40, 40)), "black": ((52, 50, 54), (150, 92, 48), (40, 120, 220)),
            "spotted": ((236, 226, 208), (188, 124, 62), (40, 160, 90)), "golden": ((226, 178, 104), (200, 140, 70), (200, 40, 40)),
            "grey": ((140, 142, 150), (82, 84, 92), (240, 190, 40))},
    "cat": {"grey": ((128, 132, 142), (84, 88, 98), (200, 40, 40)), "orange": ((230, 150, 66), (190, 104, 34), (40, 120, 220)),
            "black": ((50, 48, 54), (84, 80, 88), (200, 40, 40)), "spotted": ((240, 234, 222), (206, 146, 80), (40, 160, 90)),
            "siamese": ((226, 208, 180), (96, 68, 52), (40, 160, 200))},
}
# Coat colours with palette entries of their own (they speckle on the citizens' nearest): into entries no citizen uses.
PET_OWN = [PET_COATS["dog"]["golden"][0], PET_COATS["dog"]["golden"][1], PET_COATS["cat"]["orange"][0], PET_COATS["cat"]["orange"][1],
           PET_COATS["cat"]["grey"][0]]
PET0 = 1216  # the first pet cell: the row after the last fight cell
MARKERS = ["#FFD800", "#E00000", "#00C800", "#0050FF"]
# The police on duty: of no real force. Shirt, trousers and cap dark olive; a bright yellow-green vest, its stripes white.
OLIVE, VEST = "#3B502C", "#C8F000"  # the olive is one the citizens' palette holds: it does not speckle
OFFICER_OWN = [VEST]  # the one entry left for them: no colour of the citizens is near it
POLICE0 = 1344  # the first police cell: the row after the last pet cell
SEED = 1  # createCitizens' default: the look of person `id` is hash(SEED, id, 10) % LOOKS
HOMES = ROOT / "game" / "assets" / "homes.json"
DUTY_DIRS, DUTY_POSES, MOODS2 = 5, 3, 2  # s, se, e, ne, n; standing, step, stop; calm, angry


def hash32(seed, i, salt):
    """citizens.mjs hash()."""
    m = 0xFFFFFFFF
    h = ((seed ^ 0x9e3779b9) * 0x85ebca6b) & m
    h = ((h ^ i ^ (h >> 13)) * 0xc2b2ae35) & m
    h = ((h ^ salt ^ (h >> 16)) * 0x27d4eb2f) & m
    return h ^ (h >> 15)


def rgb(colour):
    return [int(colour[i:i + 2], 16) for i in (1, 3, 5)]


def cell_box(i):
    x, y = i % COLS * CELL, i // COLS * CELL
    return x, y, x + CELL, y + CELL


def parts(name, cols, rows):
    """Cut a source sheet by equal grid into [row][col] RGBA arrays with hard alpha."""
    a = np.array(Image.open(SRC / f"{name}.png").convert("RGBA"))
    a[a[:, :, 3] < 200] = 0  # drops the glow around the figures
    a[a[:, :, 3] > 0, 3] = 255
    h, w = a.shape[:2]
    out = []
    for r in range(rows):
        row = []
        for c in range(cols):
            sub = a[r * h // rows:(r + 1) * h // rows, c * w // cols:(c + 1) * w // cols]
            ys = np.where((sub[:, :, 3] > 0).sum(axis=1) > 3)[0]
            xs = np.where((sub[:, :, 3] > 0).sum(axis=0) > 3)[0]
            row.append(sub[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1])
        out.append(row)
    return out


def recolour(part, skin, hair, top, bottom):
    """Replace the four marker colours, keeping their shading."""
    c = part[:, :, :3].astype(float)
    r, g, b = c[:, :, 0], c[:, :, 1], c[:, :, 2]
    hi, lo = c.max(axis=2), c.min(axis=2)
    paint = (hi > 25) & (hi - lo > 0.45 * hi)
    out = part.copy()
    for mask, colour, ref in (
        ((r > 1.8 * b) & (g > 0.5 * r) & (r > 0.8 * g), skin, 255),
        ((r > 2 * g) & (r > 2 * b), hair, 224),
        ((g > 1.5 * r) & (g > 1.5 * b), top, 185),
        ((b > 1.5 * r) & (b > 1.3 * g), bottom, 255),
    ):
        m = mask & paint
        out[:, :, :3][m] = np.clip(np.outer(hi[m] / ref, rgb(colour)), 0, 255).round()
    return out


def assemble(body, head):
    """Foreshorten the body and draw a larger head over it. Returns the figure and the neck x inside it."""
    xs = np.where(body[8, :, 3] > 0)[0]
    neck = (xs[0] + xs[-1] + 1) // 2
    body = Image.fromarray(body)
    body = body.resize((body.width, round(body.height * 0.74)), Image.LANCZOS)
    head = Image.fromarray(head)
    head = head.resize((round(head.width * 1.05), round(head.height * 1.05)), Image.LANCZOS)
    hx, hy = neck - head.width // 2, 62 - head.height  # relative to the body's top left
    left, top = min(0, hx), min(0, hy)
    size = (max(body.width, hx + head.width) - left, max(body.height, hy + head.height) - top)
    fig = Image.new("RGBA", size, (0, 0, 0, 0))
    fig.alpha_composite(body, (-left, -top))
    fig.alpha_composite(head, (hx - left, hy - top))
    box = fig.getbbox()
    return fig.crop(box), neck - left - box[0]


def art(name, cols, rows, fallback, what):
    """parts(), or the fallback (and say so) while that drawing does not exist."""
    if (SRC / f"{name}.png").exists():
        return parts(name, cols, rows)
    print(f"fallback: no {name}.png, {what}")
    return fallback


def pet_figures(path):
    """The twelve figures of a marker sheet, in reading order, hard alpha (drops the glow), cropped."""
    art = Image.open(path).convert("RGBA")
    out = []
    for i in range(12):
        x, y = i % 4, i // 4
        a = np.array(art.crop((x * art.width // 4, y * art.height // 3, (x + 1) * art.width // 4, (y + 1) * art.height // 3)))
        a[a[:, :, 3] < 200] = 0
        a[a[:, :, 3] > 0, 3] = 255
        g = Image.fromarray(a)
        out.append(g.crop(g.getbbox()))
    return out


def markers(rgb):
    """(fur, patches, collar) masks of the marker art, by hue."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    hi = rgb.max(-1)
    paint = (hi - rgb.min(-1)) > 0.4 * np.maximum(hi, 1)
    blue = paint & (b > r)
    red = paint & ~blue & (g < r * 0.45)
    return paint & ~blue & ~red, red, blue


def coat(figure, colours):
    """The figure in one coat, the shading kept."""
    a = np.array(figure).astype(float)
    hi = a[..., :3].max(-1)
    out = a.copy()
    for mask, colour, ref in zip(markers(a[..., :3]), colours, (255, 220, 255)):
        out[mask, :3] = np.array(colour) * np.clip(hi[mask] / ref, 0, 1)[:, None]
    return Image.fromarray(np.round(out).astype(np.uint8))


def pet_cells(kind):
    """{coat: eleven 64 px cells}. One scale a kind; feet on one line; the frames of a view keep the collar in one place,
    so the body does not shake as the legs move."""
    art = pet_figures(PET_ART[kind])
    k = PET_HEIGHT[kind] / art[0].height
    collar = [np.nonzero(markers(np.array(f)[..., :3].astype(float))[2])[1].mean() for f in art]
    at = {}
    for view in (PET_FIGURES[0:4], PET_FIGURES[4:8], PET_FIGURES[8:]):
        rel = [-collar[i] * k for i in view]  # left edge of each frame, seen from the collar
        anchor = (CELL - max(r + art[i].width * k for r, i in zip(rel, view)) - min(rel)) / 2
        at.update({i: min(max(round(anchor + r), 1), CELL - 1 - round(art[i].width * k)) for r, i in zip(rel, view)})
    out = {}
    for name, colours in PET_COATS[kind].items():
        cells = []
        for i in PET_FIGURES:
            g = coat(art[i], colours)
            g = g.resize((round(g.width * k), round(g.height * k)), Image.LANCZOS)
            assert g.width <= CELL - 2 and g.height <= PET_FEET - 1, f"{kind} figure {i} does not fit: {g.size}"
            cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            cell.alpha_composite(g, (at[i], PET_FEET - g.height))
            a = np.array(cell)
            a[a[:, :, 3] < 128] = 0
            a[a[:, :, 3] > 0, 3] = 255
            cells.append(Image.fromarray(a))
        out[name] = cells
    return out


def pet_first():
    """{kind: {coat: its first cell}}."""
    out, n = {}, PET0
    for kind, coats in PET_COATS.items():
        out[kind] = {}
        for name in coats:
            out[kind][name] = n
            n += len(PET_FIGURES)
    return out


def choices(hairs=None):
    """(skin, hair or cap, top, bottom) of every look: the one draw behind the sheet and looks.mjs. hairs: a list to take
    every look's own hair, a capped one's too (on duty the police cap replaces theirs)."""
    rng, out = random.Random(7), []
    for look in range(LOOKS):
        skin, hair, top, bottom = (rng.choice(p) for p in (SKIN, HAIR, TOP, BOTTOM))
        if hairs is not None:
            hairs.append(hair)
        if HEADS[(look // 4) % 4] == "cap":  # the cap is dyed like a top
            hair = rng.choice(TOP)
        out.append((skin, hair, top, bottom))
    return out


def sex_of(look):
    return "f" if OUTFITS[look % 4] in ("dress", "skirt") or HEADS[(look // 4) % 4] == "long" else "m"


@lru_cache(None)
def officers():
    """({look: uniform}, uniforms as (sex, skin, hair)): only what the officers of homes.json wear."""
    ids = json.loads(HOMES.read_text(encoding="utf-8"))["officers"]
    looks = sorted({hash32(SEED, int(i), 10) % LOOKS for i in ids})
    hairs = []
    colours = choices(hairs)
    of = {look: (sex_of(look), colours[look][0], hairs[look]) for look in looks}
    uniforms = sorted(set(of.values()))
    return {look: uniforms.index(u) for look, u in of.items()}, uniforms


def police_art():
    body = parts("police-body", DIRS, 3)
    heads = parts("police-heads", DIRS, 4)  # man, woman, man angry, woman angry
    return body, heads


def police_figures():
    """(duty, fight): the figures (image, neck) of every uniform, duty[u][mood * 15 + pose * 5 + d], and of every (sex, skin)
    in them, fight[(sex, skin)][ten]: guard, punch, hurt from s, e, n, then down. There is no uniform art for blows or
    for lying: the walking people's fight bodies (body 1), dyed, under the police heads."""
    body, heads = police_art()
    fights = parts("fight-1", DIRS, 3)
    _, uniforms = officers()
    duty, fight = [], {}
    for sex, skin, hair in uniforms:
        row = 0 if sex == "m" else 1
        head = [[recolour(heads[row + 2 * mood][d], skin, hair, OLIVE, OLIVE) for d in range(DIRS)] for mood in range(MOODS2)]
        duty.append([assemble(recolour(body[pose][d], skin, VEST, OLIVE, OLIVE), head[mood if d < 3 else 0][d])
                     for mood in range(MOODS2) for pose in range(DUTY_POSES) for d in range(DIRS)])  # from behind no face shows
        if (sex, skin) not in fight:
            ten = [assemble(recolour(fights[pose][d], skin, hair, OLIVE, OLIVE), head[1][d]) for d in SIDES for pose in range(3)]
            f = ten[1 * 3 + 2][0].transpose(Image.ROTATE_90)  # hurt facing e, turned onto its back
            fight[(sex, skin)] = [*ten, (f, f.width / 2)]
    return duty, fight


@lru_cache(None)
def police_cells(k):
    """(cells, table): the police cells in order, each drawing once, and table[u] = {"duty": [30], "fight": [10]} of cell numbers."""
    duty, fight = police_figures()
    _, uniforms = officers()
    cells, seen = [], {}
    top = min(k, FEET / max(f.height for u in duty for f, _ in u))  # one scale for all on duty: the caps stand taller than hair

    def put(figure):
        f, neck = figure
        cell, _ = place(f, neck, min(top, FEET / f.height, (CELL - 2) / f.width))
        key = cell.tobytes()
        if key not in seen:
            seen[key] = POLICE0 + len(cells)
            cells.append(cell)
        return seen[key]

    table = [{"duty": [put(f) for f in duty[u]], "fight": [put(f) for f in fight[(sex, skin)]]}
             for u, (sex, skin, _) in enumerate(uniforms)]
    return cells, table


def place(f, neck, k):
    """The figure scaled by k in a cell of its own, the neck in the middle and the feet on the line."""
    w, h = max(1, round(f.width * k)), max(1, round(f.height * k))
    g = f.resize((w, h), Image.LANCZOS)
    x = min(max(CELL // 2 - round(neck * k), 1), CELL - 1 - w)
    bottom = max(FEET, h + 1)  # a 60 px figure sits one lower to stay off the top border
    cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    cell.alpha_composite(g, (x, bottom - h))
    return cell, h


@lru_cache(None)
def scale():
    """The one scale of the walking cells, which every other figure takes too unless it does not fit."""
    bodies = [parts(f"body-{n}", DIRS, 3) for n in range(1, 5)]
    heads = parts("heads-1", DIRS, 4)
    figures = [assemble(recolour(bodies[look % 4][step][d], skin, hair, top, bottom),
                        recolour(heads[(look // 4) % 4][d], skin, hair, top, bottom))
               for look, (skin, hair, top, bottom) in enumerate(choices()) for d in range(DIRS) for step in range(STEPS)]
    return min(FEET / max(f.height for f, _ in figures), (CELL - 2) / max(f.width for f, _ in figures))


def rows():
    """The sheet's rows of cells: as many as the police need."""
    return (POLICE0 + len(police_cells(scale())[0]) + COLS - 1) // COLS


def looks_module():
    lines = ["// Written by tools/make_citizens.py: what each look of sprites/people.png wears. A dress is all of the colour `top`."]
    lines.append("export const LOOKS = [")
    for look, colours in enumerate(choices()):
        outfit, head = OUTFITS[look % 4], HEADS[(look // 4) % 4]
        skin, hair, top, bottom = (NAMES[c] for c in colours)
        sex = sex_of(look)
        lines.append(f'  {{ sex: "{sex}", outfit: "{outfit}", head: "{head}", skin: "{skin}", {"cap" if head == "cap" else "hair"}: "{hair}", '
                     f'top: "{top}", bottom: "{bottom}" }},')
    lines += ["];", "// Dogs and cats, facing right in the side view: the first of each coat's eleven cells (front stand, step, other step,",
              "// sit; side the same; back stand, step, other step).", "export const PETS = {"]
    lines += [f"  {kind}: {{ " + ", ".join(f"{name}: {first}" for name, first in coats.items()) + " }," for kind, coats in pet_first().items()]
    of, uniforms = officers()
    _, table = police_cells(scale())
    lines += ["};", "// The police on duty (only what the officers of homes.json wear): a look's uniform, and each uniform's cells.",
              "// duty[mood * 15 + pose * 5 + d]: mood 0 calm, 1 angry; pose 0 standing, 1 step, 2 stop; d = s, se, e, ne, n.",
              "// fight[side * 3 + pose] with side s, e, n and pose guard, punch, hurt; fight[9] down.",
              f"export const PEOPLE_ROWS = {rows()};", "export const POLICE = {" + ", ".join(f"{look}: {u}" for look, u in of.items()) + "};",
              "export const UNIFORMS = ["]
    lines += [f"  {{ duty: {t['duty']}, fight: {t['fight']} }}," for t in table]
    return "\n".join([*lines, "];", ""]).encode()


def render():
    """The sheet as PNG bytes, and the scale used."""
    bodies = [parts(f"body-{n}", DIRS, 3) for n in range(1, 5)]
    heads = parts("heads-1", DIRS, 4)
    fights = [art(f"fight-{n}", DIRS, 3, [b[0], b[1], b[1]], f"body {n} fights with its walking body")  # guard, punch, hurt
              for n, b in enumerate(bodies, 1)]
    angry = art("heads-angry", DIRS, 4, heads, "angry heads are the calm ones")
    hurt = art("heads-hurt", DIRS, 4, angry, "hurt heads are the angry ones")
    figures, fighting = [], []  # in cell order
    for look, (skin, hair, top, bottom) in enumerate(choices()):
        body, head = bodies[look % 4], (look // 4) % 4
        for d in range(DIRS):
            for step in range(STEPS):
                figures.append(assemble(recolour(body[step][d], skin, hair, top, bottom),
                                        recolour(heads[head][d], skin, hair, top, bottom)))
        for d in SIDES:
            for body_art, face in zip(fights[look % 4], (angry, angry, hurt)):
                fighting.append(assemble(recolour(body_art[d], skin, hair, top, bottom),
                                         recolour(face[head][d], skin, hair, top, bottom)))
        f = fighting[-4][0].transpose(Image.ROTATE_90)  # hurt facing e, turned onto its back
        fighting.append((f, f.width / 2))
    k = min(FEET / max(f.height for f, _ in figures), (CELL - 2) / max(f.width for f, _ in figures))

    police, _ = police_cells(k)
    sheet = Image.new("RGBA", (COLS * CELL, rows() * CELL), (0, 0, 0, 0))
    shrunk = []
    placed = [*enumerate(figures), *enumerate(fighting, FIGHT0)]  # the scale comes from the walking cells alone
    for i, (f, neck) in placed:
        kf = k if i < FIGHT0 else min(k, FEET / f.height, (CELL - 2) / f.width)  # a taller or wider fight pose must still fit
        if kf < k:
            shrunk.append(kf / k)
        sheet.alpha_composite(place(f, neck, kf)[0], cell_box(i)[:2])
    if shrunk:
        print(f"{len(shrunk)} fight cells shrunk to fit, the most to {min(shrunk):.3f}")
    for kind, coats in pet_first().items():
        for name, cells in pet_cells(kind).items():
            for i, cell in enumerate(cells, coats[name]):
                sheet.alpha_composite(cell, cell_box(i)[:2])
    for i, cell in enumerate(police, POLICE0):
        sheet.alpha_composite(cell, cell_box(i)[:2])
    a = np.array(sheet)
    solid = a[:, :, 3] >= 128  # hard alpha
    # Only the opaque pixels are quantized; index 0 is transparent. An RGBA octree speckles the flat colours.
    # The palette comes from the walking cells alone, so the fight and pet cells cannot shift their colours.
    walk = solid.copy()
    walk[FIGHT0 // COLS * CELL:] = False
    q = Image.fromarray(a[walk][None, :, :3]).quantize(colors=255, method=Image.Quantize.MEDIANCUT, kmeans=3,
                                                       dither=Image.Dither.NONE)
    fight = solid & ~walk
    index = np.zeros(solid.shape, np.uint8)
    index[walk] = np.asarray(q)[0] + 1
    index[fight] = np.asarray(Image.fromarray(a[fight][None, :, :3]).quantize(palette=q, dither=Image.Dither.NONE))[0] + 1
    # The pets last, with their own colours where the citizens left an entry unused: no citizen pixel changes for them.
    pets = fight.copy()
    pets[:PET0 // COLS * CELL] = False
    pets[POLICE0 // COLS * CELL:] = False
    police_mask = fight.copy()
    police_mask[:POLICE0 // COLS * CELL] = False
    index[pets | police_mask] = 0
    colours = q.getpalette()[:255 * 3]
    free = [i for i in range(255) if not (index == i + 1).any()]
    for i, colour in zip(free, PET_OWN):
        colours[3 * i:3 * i + 3] = colour
    own = Image.new("P", (1, 1))
    own.putpalette(colours + colours[:3])  # a 256th entry PIL cannot pick wrongly: it is the first again
    mapped = np.array(Image.fromarray(a[pets][None, :, :3]).quantize(palette=own, dither=Image.Dither.NONE))[0]
    mapped[mapped == 255] = 0
    index[pets] = mapped + 1
    print(f"{min(len(free), len(PET_OWN))} pet colours in unused palette entries")
    # The police: the vest takes the entry left unused; every other pixel the nearest colour there is, found exactly (PIL's
    # palette mapping rounds and speckles the flat cloth).
    # A colour held twice leaves an entry: the pixels of the second move to the first, the same colour.
    first = {}
    for i in range(255):
        keep = first.setdefault(tuple(colours[3 * i:3 * i + 3]), i)
        if keep != i:
            index[index == i + 1] = keep + 1
    free = [i for i in range(255) if not (index == i + 1).any()]
    assert len(free) >= len(OFFICER_OWN), "no palette entry left for the police vest"
    for i, colour in zip(free, OFFICER_OWN):
        colours[3 * i:3 * i + 3] = rgb(colour)
    uniques, back = np.unique(a[police_mask][:, :3], axis=0, return_inverse=True)
    near = ((uniques[:, None].astype(int) - np.array(colours).reshape(-1, 3)[None]) ** 2).sum(axis=2).argmin(axis=1)
    index[police_mask] = near[back.ravel()] + 1
    png = Image.fromarray(index, "P")
    png.putpalette([0, 0, 0] + colours)
    out = io.BytesIO()
    png.save(out, "PNG", optimize=True, transparency=0)
    return out.getvalue(), k


def build():
    data, k = render()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_bytes(data)
    LOOKS_OUT.write_bytes(looks_module())
    print(f"wrote {OUT} scale={k:.4f} {len(data)} bytes")


def check():
    assert OUT.exists(), f"missing {OUT}"
    data = OUT.read_bytes()
    assert len(data) < MAX_BYTES, f"{len(data)} bytes"
    im = Image.open(OUT)
    assert im.mode == "P", im.mode
    im = im.convert("RGBA")
    assert im.size == (COLS * CELL, rows() * CELL), im.size
    assert max(im.size) <= MAX_SIDE, im.size
    assert set(np.unique(np.asarray(im)[:, :, 3])) == {0, 255}, "soft alpha"
    cells = [np.asarray(im.crop(cell_box(i))) for i in range(COLS * rows())]
    police = len(police_cells(scale())[0])
    markers = np.array([rgb(m) for m in MARKERS])
    tallest = 0
    PETS_CELLS = sum(len(c) for c in PET_COATS.values()) * len(PET_FIGURES)
    for i, cell in enumerate(cells):
        a = cell[:, :, 3]
        walking = i < LOOKS * DIRS * STEPS
        if not walking and not FIGHT0 <= i < FIGHT0 + LOOKS * FIGHT_PER_LOOK and not PET0 <= i < PET0 + PETS_CELLS and not POLICE0 <= i < POLICE0 + police:
            assert not a.any(), f"cell {i} should be empty"
            continue
        assert a.any(), f"empty cell {i}"
        used = np.where(a.any(axis=1))[0]
        if walking:
            tallest = max(tallest, used[-1] + 1 - used[0])
        bottom = used[-1] + 1
        assert abs(bottom - FEET) <= 1, f"cell {i} feet {bottom}"
        assert not (a[0].any() or a[-1].any() or a[:, 0].any() or a[:, -1].any()), f"cell {i} touches a border"
        opaque = cell[a >= 200][:, :3].astype(int)
        left = (np.abs(opaque[:, None, :] - markers[None]) <= 12).all(axis=2).any()
        assert not left, f"cell {i} has a marker colour"
    assert tallest == FEET, f"tallest figure {tallest}"
    idle = {cells[look * DIRS * STEPS].tobytes() for look in range(LOOKS)}
    assert len(idle) == LOOKS, f"only {len(idle)} different looks"
    assert LOOKS_OUT.read_bytes() == looks_module(), "looks.mjs is stale"
    assert data == render()[0], "people.png is stale"
    print("check ok")


if __name__ == "__main__":
    check() if "--check" in sys.argv else build()
