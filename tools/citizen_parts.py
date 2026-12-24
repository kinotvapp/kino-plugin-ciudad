"""The neighbours in parts (make_citizens.py): the owner's sheets of tools/citizens/alto, seen from a high camera, cut into
legs, torsos and heads that share one scale and one place, so any of one fits any of the others.

A body (BODIES) is a bald figure walking, running (8 steps x 5 views), fighting (8 moments x 5 views) and posing (6
columns x 5 views, of which standing and down are used), once a set of clothes, and its heads apart. Each pose's figure is placed in the 112 px cell by the first set's (the base), every set is
laid there:
  torso   the shirt, the arms and both hands, whatever they hang in front of;
  legs    the trousers or shorts, calves, socks and shoes, run up under the hem, so no top leaves a gap at the waist;
  head    a bust of the heads sheet without its shirt, laid over the bald head (by the window it was drawn in: HEAD_WINDOW).
The pieces come out SS times their size, marked with what of each pixel is dyed; make_citizens recolours and shrinks them."""
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image


import cut_kino  # the fight sheets share Kino's poses: where his feet are in each, his reach

SRC = Path(__file__).resolve().parent / "citizens" / "alto"
VIEWS = ("s", "se", "e", "ne", "n")
KINDS = {"walk": 8, "run": 8, "fight": 8, "poses": 6}  # columns of a sheet, five rows each
CELL, FEET = 112, 105
SS = 4  # the pieces are cut this many times their size
MARGIN = 24  # px round the cell a piece may reach into
# A bust of a heads sheet shows this much of a walking figure, in px of a walking sheet times "across" (across, down), its top
# HEAD_ABOVE above the head's top, centred on the head, as step REFERENCE of each view of the first walk sheet has it.
HEAD_WINDOW, HEAD_ABOVE, REFERENCE = (82, 90), 19.3, 2
SPILL = 0.15  # of a cell: how far a figure may reach past its own
CHIN = 0.58  # of a bust's height: under it only hair stays
NECK = 0.13  # of a figure's height: under the head's top by this the torso keeps the face and neck the head is laid over
# Poses of a set: d * 8 + step walking; 40 + d standing; 45 + d * 4 + k guard, punch, kick, hurt; 65 + d down;
# 70 + d * 8 + step running; 110 + d * 3 + j the fist drawn back, the fist half way, the knee up. parts.mjs says the same.
POSES = 125
MORE = 110
# The moments of a blow (fighting(pose)) and the column of a fight sheet that draws each; column 4, coming back, is not used.
GUARD, PUNCH, KICK, HURT, COCKED, HALF, KNEE = range(7)
COLUMN = {GUARD: 0, COCKED: 1, HALF: 2, PUNCH: 3, KNEE: 5, KICK: 6, HURT: 7}
# A fight figure's body is drawn longer under its head than the walking one: under NECK_FIGHT of its height from the top it is
# drawn in until on guard it stands RISE times as high as standing (a view each: the stance spreads the feet towards the camera).
NECK_FIGHT, RISE = 0.17, (1.0, 1.0, 1.03, 1.06, 1.08)
# How far right of the middle of the cell the fist and the foot get at most, px: Kino's (cut_kino.REACH), a man's px for his.
REACH = {p: cut_kino.REACH[k] * 97 / (cut_kino.STAND * cut_kino.ZOOM) for p, k in ((PUNCH, cut_kino.PUNCH), (KICK, cut_kino.KICK))}
RUN = [tuple(range(1, 9))] * 5  # the run sheets were drawn over Kino's cells as they are played (cut_kino.RUN is already in them)
# The px of the cell a px of a sheet takes, times "across": the poses' cells are larger and their bodies squatter, so theirs
# take fewer across (their heads as wide as walking) and, down, what makes each view stand "height" tall. The walking and
# running drawings keep their shape ("fit", a body each).
POSES_ACROSS = 0.8
# A body: its sets of clothes (the first is the base: it places every pose) and heads; how tall a man or woman of it stands
# (px of the cell, hair apart) and "across", the px of the cell the sheets' scales are times: broad as Kino; "fit", that of
# the walking, running and fight sheets, as tall walking as standing and their heads as wide (the woman's running ones are drawn a
# little larger); "walk" the sheet's cells that make the walking cycle, a view each; "dress" the set of legs drawn again in
# the top's colour; and what a look of the register wears, the sets to share out: legs by outfit, torso by outfit (else all), head by its record's.
BODIES = {
    "man": {"sex": "m", "sets": ("man-tee", "man-jacket-shorts"), "heads": "man-heads", "head_count": 8, "height": 97, "across": 0.585,
            "fit": {"walk": 1.13, "run": 1.13, "fight": 1.33}, "walk": (tuple(range(8)),) * 5,
            "dress": None, "caps": (5, 7), "grey": 4,
            "legs": {"pants": (0,), "shorts": (1,)}, "torso": {},
            "head": {"short": (0, 2, 3, 6), "curly": (1,), "cap": (5, 7)}},
    "woman": {"sex": "f", "sets": ("woman-tee", "woman-blouse-skirt"), "heads": "woman-heads", "head_count": 8, "height": 92, "across": 0.555,
              "fit": {"walk": 1.12, "run": 1.08, "fight": 1.32}, "walk": (tuple(range(8)),) * 5,
              "dress": 1, "caps": (5,), "grey": 4,
              "legs": {"pants": (0,), "skirt": (1,), "dress": (2,)}, "torso": {"dress": (1,)},
              "head": {"long": (0, 2, 3, 6, 7), "curly": (1,), "cap": (5,)}},
}


def legs_sets(body):
    return len(body["sets"]) + (body["dress"] is not None)


def kind_of(pose):
    return "walk" if pose < 40 else "fight" if fighting(pose) is not None else "run" if 70 <= pose < MORE else "poses"


def view_of(pose):
    if pose >= MORE:
        return (pose - MORE) // 3
    return pose // 8 if pose < 40 else pose - 40 if pose < 45 else (pose - 45) // 4 if pose < 65 else pose - 65 if pose < 70 else (pose - 70) // 8


def fighting(pose):
    """guard, punch, kick, hurt, drawn back, half way, knee up (0..6); else None."""
    if pose >= MORE:
        return COCKED + (pose - MORE) % 3
    return (pose - 45) % 4 if 45 <= pose < 65 else None


def sheet_cell(pose, body):
    """(kind of sheet, column, row) of a pose; a run's column counts from 1, negative: mirrored (RUN)."""
    d = view_of(pose)
    if pose < 40:
        return "walk", body["walk"][d][pose % 8], d
    if fighting(pose) is not None:
        return "fight", COLUMN[fighting(pose)], d
    if pose >= 70:
        return "run", RUN[d][(pose - 70) % 8], d
    return "poses", 0 if pose < 45 else 5, d


# Every head set has a piece a pose, so each body's head moves as its own figure does: many share one drawing's rect.
HEAD_PIECE = list(range(POSES))
# A head's drawings: upright in the five views, thrown back (hurt) in the five, bowed (down) in the five.
DRAWINGS = [5 + view_of(p) if fighting(p) == HURT else 10 + view_of(p) if 65 <= p < 70 else view_of(p) for p in range(POSES)]


def ramp(x, lo, hi):
    return np.clip((x - lo) / (hi - lo), 0, 1)


def grown(mask, n):
    """mask, n px wider (a square)."""
    out = mask.copy()
    for axis in (0, 1):
        m = out.copy()
        for k in range(1, n + 1):
            a = [slice(None), slice(None)]
            b = [slice(None), slice(None)]
            a[axis], b[axis] = slice(k, None), slice(None, -k)
            m[tuple(a)] |= out[tuple(b)]
            m[tuple(b)] |= out[tuple(a)]
        out = m
    return out


def shrunk_mask(mask, n):
    return ~grown(~mask, n)


def labels(mask):
    """The connected regions of a mask: (label array, 0 outside; how many)."""
    parent = [0]

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    out = np.zeros(mask.shape, np.int32)
    last = []
    for y in range(mask.shape[0]):
        edges = np.flatnonzero(np.diff(np.concatenate(([0], mask[y].view(np.int8), [0]))))
        row = []
        for x0, x1 in zip(edges[::2], edges[1::2]):
            here = 0
            for a0, a1, i in last:
                if a0 <= x1 and x0 <= a1:
                    j = find(i)
                    if not here:
                        here = j
                    elif j != here:
                        parent[j] = here
            if not here:
                here = len(parent)
                parent.append(here)
            row.append((x0, x1, here))
            out[y, x0:x1] = here
        last = row
    roots = np.array([find(i) for i in range(len(parent))])
    ids, numbers = np.unique(roots, return_inverse=True)
    return numbers[out], len(ids) - 1


def reached(seed, within):
    """The regions of `within` that hold any of `seed`."""
    lab, n = labels(within)
    keep = np.zeros(n + 1, bool)
    keep[np.unique(lab[seed & within])] = True
    keep[0] = False
    return keep[lab]


def sheet_file(name, kind):
    return f"{name}-{kind}.png"


class Cut:
    """The pieces of one body. classes and bleed are make_citizens'."""

    def __init__(self, body, classes, bleed):
        self.body, self.classes, self.bleed = body, classes, bleed
        self.canvas = (CELL + 2 * MARGIN) * SS
        self.arts, self.cut_up, self.usuals, self.feet, self.squeezes = {}, {}, {}, {}, {}
        self.size = self.work_size()
        self.place()

    def art(self, name):
        if name not in self.arts:
            assert (SRC / name).exists(), f"missing sheet: {SRC / name}"
            self.arts[name] = Image.open(SRC / name).convert("RGBA")
        return self.arts[name]

    def box(self, name, cols, col, row):
        w, h = self.art(name).size
        return col * w / cols, row * h / 5, (col + 1) * w / cols, (row + 1) * h / 5

    def work_size(self):
        """[view]: {kind: work px (across, down) of one px of that sheet}."""
        name = f'{self.body["sets"][0]}-poses.png'
        across, out = SS * self.body["across"], []
        for d in range(5):
            box = self.box(name, 6, 0, d)
            a = np.asarray(self.art(name).crop(tuple(map(round, box))))
            ys = np.where((a[..., 3] >= 128).any(axis=1))[0]
            fit = {kind: (across * self.body["fit"][kind],) * 2 for kind in ("walk", "run")}
            fit["fight"] = (across * self.body["fit"]["fight"],) * 2
            fit["poses"] = across * POSES_ACROSS, SS * self.body["height"] / float(ys[-1] + 1 - ys[0])
            out.append(fit)
        return out

    def cell(self, art, box, size):
        """A cell of a sheet at `size` (w, h), its pale cut-out rim given the colour from inside."""
        a = np.array(art.resize(size, Image.LANCZOS, box=box))
        # a faint haze some drawings have all over goes; the soft rim of the figure, beside its solid, stays
        a[(a[..., 3] < 16) | ((a[..., 3] < 128) & ~grown(a[..., 3] >= 128, 4))] = 0
        ys, xs = np.where(a[..., 3] > 0)
        y0, y1, x0, x1 = max(ys.min() - 2, 0), ys.max() + 3, max(xs.min() - 2, 0), xs.max() + 3
        part = a[y0:y1, x0:x1].astype(np.float32)
        # only beside the outside: a drawing's hair may be a little clear all over, and keeps its colours
        rim = grown(part[..., 3] < 16, 5)
        core = (part[..., 3] >= 160) & ~grown(part[..., 3] < 16, 4)
        c = np.where(rim[..., None] & ~core[..., None], self.bleed(part[..., :3], core, 7), part[..., :3])
        part[..., :3] = np.where(c.any(axis=-1, keepdims=True), c, part[..., :3])
        a[y0:y1, x0:x1] = np.clip(np.round(part), 0, 255).astype(np.uint8)
        return a

    def raw(self, name, kind, col, row):
        """A cell of a sheet in work px, with SPILL of a cell round it: a few figures reach past their cell, and each is
        taken whole, without whatever of its neighbours is in the way."""
        file, cols = sheet_file(name, kind), KINDS[kind]
        mirror = kind == "run" and col < 0
        if kind == "run":
            col = abs(col) - 1
        art, lab, owner = self.figures(file, cols)
        x0, y0, x1, y1 = self.box(file, cols, col, row)
        w, h = x1 - x0, y1 - y0
        pad = int(np.ceil(SPILL * max(w, h)))
        x0, y0, x1, y1 = x0 + pad - SPILL * w, y0 + pad - SPILL * h, x1 + pad + SPILL * w, y1 + pad + SPILL * h
        ox, oy = int(x0) - 1, int(y0) - 1
        part, ids = (a[max(oy, 0):int(y1) + 2, max(ox, 0):int(x1) + 2].copy() for a in (art, lab))
        own = owner[ids] == row * cols + col
        others = (ids > 0) & ~own
        part[others | (grown(others, 4) & ~grown(own, 4))] = 0
        kx, ky = self.size[row][kind]
        bx0, by0, bx1, by1 = self.box(sheet_file(self.body["sets"][0], kind), cols, col, row)
        w, h = bx1 - bx0, by1 - by0  # of the first set's cell, so that every set's is the same size to the px
        size = (round(w * (1 + 2 * SPILL) * kx), round(h * (1 + 2 * SPILL) * ky))
        out = self.cell(Image.fromarray(part), (x0 - max(ox, 0), y0 - max(oy, 0), x1 - max(ox, 0), y1 - max(oy, 0)), size)
        if kind != "poses":
            out = self.evened(out, name, kind)
        if kind == "fight":
            out = self.drawn_in(out, name, col, row)
        return out[:, ::-1].copy() if mirror else out

    def squeeze(self, d):
        """What the fight figures of view d are drawn in by, under the neck: from the base set on guard."""
        if d not in self.squeezes:
            file = sheet_file(self.body["sets"][0], "fight")
            a = np.asarray(self.art(file).crop(tuple(map(round, self.box(file, 8, COLUMN[GUARD], d)))))
            ys = np.where((a[..., 3] >= 128).any(axis=1))[0]
            tall = (ys[-1] + 1 - ys[0]) * self.size[d]["fight"][1]
            high = SS * self.body["height"]
            self.squeezes[d] = float(np.clip((RISE[d] - NECK_FIGHT) * high / (tall - NECK_FIGHT * high), 0.7, 1))
        return self.squeezes[d]

    def drawn_in(self, a, name, col, row):
        """A fight cell with what is under its neck drawn in; where its feet are on it goes into self.feet: where Kino's are
        in his drawing of the same pose (cut_kino.GROUND), as much of the figure's box from its middle and above its lowest
        px."""
        solid = a[..., 3] >= 128
        ys, xs = np.where(solid.any(axis=1))[0], np.where(solid.any(axis=0))[0]
        kino = cut_kino.figures(f"kino-fight-{VIEWS[row]}.png", 4, 2)[col][..., 3] >= 128
        ky, kx = np.where(kino.any(axis=1))[0], np.where(kino.any(axis=0))[0]
        tall = (ys[-1] + 1 - ys[0]) / (ky[-1] + 1 - ky[0])
        fx, fy = cut_kino.GROUND[row][col]
        x = (xs[0] + xs[-1] + 1) / 2 + (fx - (kx[0] + kx[-1] + 1) / 2) * tall
        y = ys[-1] + 1 - (ky[-1] + 1 - fy) * tall
        neck = int(ys[0] + round(NECK_FIGHT * SS * self.body["height"]))
        by = self.squeeze(row)
        low = Image.fromarray(a[neck:])
        low = np.array(low.resize((low.width, max(round(low.height * by), 1)), Image.LANCZOS))
        self.feet[name, col, row] = float(x), float(y if y <= neck else neck + (y - neck) * by)
        out = np.zeros_like(a)  # of the same size still: every set's cell is
        out[:neck] = a[:neck]
        out[neck:neck + len(low)] = low
        return out

    def usual(self, name, kind):
        """[the value of its shirt, that of its trousers, the colour of its skin]: the middle of each over a sheet."""
        if (name, kind) not in self.usuals:
            a = np.asarray(self.art(sheet_file(name, kind))).astype(np.float32)
            a = a[a[..., 3] >= 250]
            top, bottom, _, skin, v = self.classes(a[None, :, :3], a[None, :, 3])
            self.usuals[name, kind] = [float(np.median(v[top > 0.95])), float(np.median(v[bottom > 0.95])),
                                       np.median(a[skin[0] > 0.95][:, :3], axis=0)]
        return self.usuals[name, kind]

    def evened(self, a, name, kind):
        """A cell of a walking or running sheet in the light of its set's poses, each part of the figure times one number: the
        sheets came lighter and darker, and a neighbour changed as he stopped."""
        want, have = self.usual(name, "poses"), self.usual(name, kind)
        c = a[..., :3].astype(np.float32)
        top, bottom, _, skin, _ = self.classes(c, a[..., 3].astype(np.float32))
        gain = 1 + sum(m[..., None] * (np.clip(np.atleast_1d(w / h), 0.5, 2.5) - 1) for m, w, h in zip((top, bottom, skin), want, have))
        out = a.copy()
        lit = c * gain
        lit *= np.minimum(1, 255 / np.maximum(lit.max(axis=-1, keepdims=True), 1))  # a light too strong keeps its hue
        out[..., :3] = np.round(lit).astype(np.uint8)
        return out

    def figures(self, file, cols):
        """(the sheet padded all round, its solid regions, the cell each region belongs to: where its middle is)."""
        if (file, cols) not in self.cut_up:
            a = np.asarray(self.art(file))
            pad = int(np.ceil(SPILL * max(a.shape[1] / cols, a.shape[0] / 5)))
            a = np.pad(a, ((pad, pad), (pad, pad), (0, 0)))
            lab, n = labels(a[..., 3] >= 128)
            flat = lab.ravel()
            count = np.maximum(np.bincount(flat, minlength=n + 1), 1)
            ys, xs = np.divmod(np.arange(flat.size), lab.shape[1])
            y = np.bincount(flat, weights=ys, minlength=n + 1) / count - pad
            x = np.bincount(flat, weights=xs, minlength=n + 1) / count - pad
            h, w = (a.shape[0] - 2 * pad) / 5, (a.shape[1] - 2 * pad) / cols
            owner = np.clip(y // h, 0, 4).astype(int) * cols + np.clip(x // w, 0, cols - 1).astype(int)
            owner[0] = -1
            tall = np.zeros(n + 1)
            for i in np.flatnonzero(count > 400):
                rows_ = np.where((lab == i).any(axis=1))[0]
                tall[i] = rows_[-1] - rows_[0]
            assert tall[1:].max() < 1.2 * h, f"{file}: two figures touch"
            self.cut_up[file, cols] = a, lab, owner
        return self.cut_up[file, cols]

    def measures(self, a):
        """Of a figure: its lowest row + 1, the head (x of its middle, top row), the x its head and chest stand on, that of
        the chest alone and that of the whole."""
        solid = a[..., 3] >= 128
        ys = np.where(solid.any(axis=1))[0]
        top, bottom = ys[0], ys[-1] + 1
        # the head: the biggest piece of the figure's top (a raised elbow or fist is smaller)
        band = solid[top:top + round((bottom - top) * 0.1)]
        lab, _ = labels(band)
        sizes = np.bincount(lab.ravel())
        sizes[0] = 0
        crown = lab == sizes.argmax()
        head = float(np.where(crown)[1].mean())
        head_top = int(top + np.where(crown)[0][0])
        r, g, b = (a[..., i].astype(int) for i in range(3))
        green = solid & (g > r * 1.25) & (g > b * 1.25)
        chest = np.where(green[top + round((bottom - top) * 0.15):top + round((bottom - top) * 0.55)])[1]
        chest = float(np.median(chest)) if len(chest) else head
        cols = np.where(solid.any(axis=0))[0]
        return {"bottom": bottom, "x": head, "top": head_top, "chest": chest, "anchor": (head + chest) / 2 + 0.5,
                "middle": (cols[0] + cols[-1] + 1) / 2}

    def place(self):
        """Every set's figures laid on the canvas. The base's: standing, the head and chest in the middle and the feet on the
        line; walking and running, the head where the standing one's is in every step, so that nothing trembles and nobody
        changes height on stopping (a step towards the camera reaches lower); fighting, by their feet (fight()); down, in the
        middle, on the line. The other sets: each pose's constant offset from the base's."""
        mid, feet = (MARGIN + CELL / 2) * SS, (MARGIN + FEET) * SS
        name = self.body["sets"][0]
        raw, at = [None] * POSES, [None] * POSES
        cols = {"walk": [range(8)] * 5, "run": RUN, "fight": [tuple(COLUMN.values())] * 5, "poses": [(0, 5)] * 5}  # of each view
        sheet = {(kind, col, d): self.raw(name, kind, col, d) for kind in KINDS for d in range(5) for col in set(cols[kind][d])}
        seen = {key: self.measures(a) for key, a in sheet.items()}
        for d in range(5):
            stand = seen["poses", 0, d]
            x, y = round(mid - stand["anchor"]), round(feet - stand["bottom"])
            top = y + stand["top"]  # where the head's top is, standing
            for kind in ("walk", "run"):
                self.steady([seen[kind, col, d] for col in cols[kind][d]], [sheet[kind, col, d] for col in cols[kind][d]],
                            stand["bottom"] - stand["top"])
            walked = [seen["walk", col, d] for col in range(8)]
            walk_top = np.median([m["top"] for m in walked])
            moving = {}
            for kind in ("walk", "run"):
                frames = [seen[kind, col, d] for col in cols[kind][d]]
                over = float(np.median([m["x"] - m["anchor"] for m in frames]))
                down = float(np.median([m["top"] for m in frames]) - walk_top)  # running they lean: the head comes down
                moving[kind] = (over, down)
            blows = self.fight(name, d, {col: seen["fight", col, d] for col in COLUMN.values()},
                               {col: sheet["fight", col, d] for col in COLUMN.values()}, y + self.shoes(sheet["poses", 0, d]), mid)
            for p in range(POSES):
                if view_of(p) != d:
                    continue
                kind, col, _ = sheet_cell(p, self.body)
                raw[p], me = sheet[kind, col, d], seen[kind, col, d]
                if kind == "fight":
                    at[p] = blows[col]
                elif kind != "poses":
                    over, down = moving[kind]
                    at[p] = (round(mid + over - me["x"]), round(top + down - me["top"]))
                elif p < 45:
                    at[p] = (x, y)
                else:
                    at[p] = (round(mid - me["middle"]), round(feet - me["bottom"]))
        self.at = at
        self.tall = [seen["poses", 0, d]["bottom"] - seen["poses", 0, d]["top"] for d in range(5)]
        self.head_at = [(seen[sheet_cell(p, self.body)[0], sheet_cell(p, self.body)[1], view_of(p)]["x"] + at[p][0],
                         seen[sheet_cell(p, self.body)[0], sheet_cell(p, self.body)[1], view_of(p)]["top"] + at[p][1]) for p in range(POSES)]
        # the bald heads the heads sheets are laid by
        self.ref = []
        for d in range(5):
            stand, me = seen["poses", 0, d], seen["walk", REFERENCE, d]
            over = float(np.median([seen["walk", c, d]["x"] - seen["walk", c, d]["anchor"] for c in range(8)]))
            dx = round(mid + over - me["x"])
            dy = round(feet - stand["bottom"] + stand["top"] - me["top"])
            self.ref.append((self.lay(sheet["walk", REFERENCE, d], dx, dy), me["x"] + dx, me["top"] + dy))
        base = raw
        tall = float(np.mean(self.tall))

        def features(a, pose):
            """What every dress of a body shares: its skin above the knees and the outline of its head and shoulders."""
            solid = a[..., 3] >= 128
            rows_ = np.where(solid.sum(axis=1) > 2)[0]
            _, _, _, skin, _ = self.classes(a[..., :3].astype(float), a[..., 3].astype(float))
            yy = np.arange(a.shape[0])[:, None]
            low = 65 <= pose < 70  # sitting on the ground: all of it
            upper = yy < (a.shape[0] if low else rows_[0] + 0.62 * tall)
            return ((skin > 0.5) & solid & upper), solid & (yy < (a.shape[0] if low else rows_[0] + 0.22 * tall))

        def offset(want, have):
            """The px `have` is moved by to lie on `want`."""
            def apart(dx, dy, k):
                return sum(int((w[::k, ::k] ^ np.roll(h, (dy, dx), (0, 1))[::k, ::k]).sum()) for w, h in zip(want, have))

            near = min((apart(dx, dy, 4), abs(dx) + abs(dy), dx, dy) for dy in range(-24, 25, 4) for dx in range(-24, 25, 4))
            fine = min((apart(dx, dy, 2), abs(dx) + abs(dy), dx, dy)
                       for dy in range(near[3] - 3, near[3] + 4) for dx in range(near[2] - 3, near[2] + 4))
            return fine[2], fine[3]

        wanted = [features(a, p) for p, a in enumerate(base)]
        self.sets = [[self.lay(a, *at[p]) for p, a in enumerate(base)]]
        self.offsets = [[(0, 0)] * POSES]
        for s in range(1, len(self.body["sets"])):
            row, offsets = [], []
            for p, a in enumerate(base):
                kind, col, d = sheet_cell(p, self.body)
                a = self.raw(self.body["sets"][s], kind, col, d)
                dx, dy = offset(wanted[p], features(a, p))
                offsets.append((dx, dy))
                row.append(self.lay(a, at[p][0] + dx, at[p][1] + dy))
            self.sets.append(row)
            self.offsets.append(offsets)

    def shoes(self, a):
        """The row of a standing figure half way between its two shoes."""
        r, g, b = (a[..., i].astype(int) for i in range(3))
        lo, hi = np.minimum(np.minimum(r, g), b), np.maximum(np.maximum(r, g), b)
        lab, n = labels((a[..., 3] >= 128) & (lo > 125) & (hi - lo < 50))
        two = np.argsort(np.bincount(lab.ravel(), minlength=n + 1)[1:])[::-1][:2] + 1
        return float(np.mean([np.where(lab == i)[0].mean() + 0.5 for i in two]))

    def fight(self, name, d, seen, cells, row, mid):
        """{column of the fight sheet: where its cell goes}, as cut_kino.blows() lays Kino's: on guard the trunk in the middle
        and the feet on `row`, where they are standing; the fist drawn back, half way and out and the hurt one keep their feet
        where guard has them; the knee up keeps the trunk in the middle, and the kick the foot stood on where the knee up has
        it. A punch or a kick that would reach past REACH is moved back, all its moments alike."""
        feet = {col: self.feet[name, col, d] for col in seen}
        trunk = lambda col: (seen[col]["x"] + seen[col]["chest"]) / 2 + 0.5
        guard, knee, kick = COLUMN[GUARD], COLUMN[KNEE], COLUMN[KICK]
        stood = feet[guard][0] + mid - trunk(guard), row
        at = {col: (stood[0] - feet[col][0], stood[1] - feet[col][1]) for col in (COLUMN[k] for k in (GUARD, COCKED, HALF, PUNCH, HURT))}
        at[knee] = mid - trunk(knee), row - feet[knee][1]
        at[kick] = feet[knee][0] + at[knee][0] - feet[kick][0], row - feet[kick][1]
        for reach, group in ((PUNCH, (COCKED, HALF, PUNCH)), (KICK, (KNEE, KICK))):
            solid = np.where((cells[COLUMN[reach]][..., 3] >= 128).any(axis=0))[0]
            over = max(at[COLUMN[reach]][0] + solid[-1] + 1 - (mid + REACH[reach] * SS), 0)
            for k in group:
                at[COLUMN[k]] = at[COLUMN[k]][0] - over, at[COLUMN[k]][1]
        return {col: (round(x), round(y)) for col, (x, y) in at.items()}

    def steady(self, frames, cells, tall):
        """The head of each step of a view, where a raised elbow or fist was taken for it: it is near the others'."""
        x = float(np.median([m["x"] for m in frames]))
        for m, a in zip(frames, cells):
            if abs(m["x"] - x) <= 0.05 * tall:
                continue
            x0 = round(x - 0.08 * tall)
            column = a[:, x0:round(x + 0.08 * tall), 3] >= 128
            top = int(np.where(column.sum(axis=1) > 2 * SS)[0][0])
            m["x"], m["top"] = x0 + float(np.where(column[top:top + round(0.1 * tall)])[1].mean()), top
            m["anchor"] = (m["x"] + m["chest"]) / 2 + 0.5

    def lay(self, a, x, y):
        """a on an empty canvas, its left top at x, y."""
        out = np.zeros((self.canvas, self.canvas, 4), np.uint8)
        h, w = a.shape[:2]
        x0, y0 = max(x, 0), max(y, 0)
        x1, y1 = min(x + w, self.canvas), min(y + h, self.canvas)
        lost = a[..., 3] >= 128
        lost[y0 - y:y1 - y, x0 - x:x1 - x] = False
        assert not lost.any(), "a figure does not fit the canvas"
        out[y0:y1, x0:x1] = a[y0 - y:y1 - y, x0 - x:x1 - x]
        return out

    # ---- heads -----------------------------------------------------------------------------------------------------------

    def busts(self):
        """[head][view]: the busts without their shirts, the ends of long hair rounded off where the window cut them."""
        name, n = self.body["heads"] + ".png", self.body["head_count"]
        across = SS * self.body["across"]
        windows = [tuple(round(px * across) for px in HEAD_WINDOW)] * 5
        self.above = [HEAD_ABOVE * across] * 5
        self.windows = windows
        out = []
        for head in range(n):
            row = []
            for d in range(5):
                hsx, hsy = windows[d]
                yy, xx = np.mgrid[0:hsy, 0:hsx]
                a = self.cell(self.art(name), self.box(name, n, head, d), windows[d])
                r, g, b = (a[..., i].astype(int) for i in range(3))
                shirt = (a[..., 3] > 0) & (g > r * 1.08) & (g > b * 1.15) & (g > 40)
                shirt = grown(shirt, 2) & (a[..., 3] > 0) & (g >= r * 0.92)
                # under the chin only hair stays: red, or the dark brown of a beard or of the hair under a cap. No neck
                # covers a collar, and no bare chest of the tee a jacket
                low = yy > hsy * CHIN
                hair = (r > 1.6 * g) | ((r > 1.08 * g) & (np.maximum(r, g) < 120))
                hair = reached(hair & (yy < hsy * CHIN), hair & ~shirt)
                a[shirt | (low & ~hair)] = 0
                skin = self.skinlike(a)
                value = a[..., :3].max(axis=-1)
                own = np.median(value[skin & (yy < hsy * 0.5)]) if (skin & (yy < hsy * 0.5)).any() else 150
                a[skin & low & (value > own * 0.45)] = 0
                # nor the lit top of the shoulders beside the chin
                face = skin & (yy > hsy * 0.33) & (yy < hsy * 0.47)
                if face.any():
                    beside = np.abs(xx - np.median(xx[face])) > hsx * 0.11
                    a[skin & beside & (yy > hsy * 0.5)] = 0
                lab, count = labels(a[..., 3] > 0)
                if count:
                    sizes = np.bincount(lab.ravel())
                    sizes[0] = 0
                    a[sizes[lab] < sizes.max() * 0.03] = 0  # crumbs of the shirt's rim
                # the window's bottom edge: each lock that reaches it ends round
                alpha = a[..., 3].astype(float)
                ends = (a[..., 3] > 0) & (yy > hsy * 0.78)
                lab, count = labels(ends)
                floor = np.where((a[..., 3] >= 128).any(axis=1))[0][-1]
                if floor > hsy * 0.93:
                    for i in range(1, count + 1):
                        ys, xs = np.where(lab == i)
                        if ys.max() < floor - 2 * SS:
                            continue
                        foot = xs[ys >= floor - 2 * SS]
                        mid, half = (foot.min() + foot.max()) / 2, max((foot.max() - foot.min()) / 2, SS)
                        limit = floor - min(half, 5 * SS) * ((xx - mid) / half) ** 2
                        fade = np.clip((limit - yy) / (2.5 * SS) + 0.15, 0, 1)
                        alpha = np.where(lab == i, alpha * fade, alpha)
                a[..., 3] = np.round(alpha).astype(np.uint8)
                a[a[..., 3] == 0] = 0
                row.append(a)
            out.append(row)
        return out

    def skinlike(self, a):
        _, _, red, skin, _ = self.classes(a[..., :3].astype(float), a[..., 3].astype(float))
        r, g = a[..., 0].astype(float), np.maximum(a[..., 1].astype(float), 1)
        return (skin > 0.3) & (a[..., 3] > 0) & (red < 0.5) & (r < 1.8 * g)

    def posed(self, bust, angle, x, y):
        """A bust turned `angle` degrees about the foot of its neck and laid with its corner at x, y."""
        hsy, hsx = bust.shape[:2]
        im = Image.fromarray(bust)
        if angle:
            im = im.rotate(angle, Image.BICUBIC, center=(hsx / 2, hsy * CHIN))
        return self.lay(np.array(im), x, y)

    def bald(self, d):
        """The bald head of view d in its bust's window: (the window's pixels, its corner in the canvas)."""
        art, hx, top = self.ref[d]
        hsx, hsy = self.windows[d]
        x0, y0 = round(hx - hsx / 2), round(top - self.above[d])
        a = art[y0:y0 + hsy, x0:x0 + hsx].copy()
        yy, xx = np.mgrid[0:hsy, 0:hsx]
        r, g = a[..., 0].astype(float), a[..., 1].astype(float)
        head = (yy < self.above[d] + 0.2 * self.tall[d]) & (np.abs(xx - hsx / 2) < 0.11 * self.tall[d])
        a[~head | (g > r * 1.1)] = 0
        return a, x0, y0

    def match(self, face, want, angles):
        """(angle, x, y): the bald head `face` turned and moved to lie on the figure `want` of the canvas."""
        hsy, hsx = face.shape[:2]

        def pixels(turned, k):
            ys, xs = np.where(turned[::k, ::k, 3] >= 128)
            return ys, xs, turned[::k, ::k, :3][ys, xs].astype(np.int16)

        coarse = want[::SS, ::SS].astype(np.int16)
        far = np.where(coarse[..., 3:] >= 128, coarse[..., :3], 4000)  # clear: far from any colour
        rows_, cols = coarse.shape[0] - hsy // SS - 1, coarse.shape[1] - hsx // SS - 1
        best = []
        for angle in angles:
            im = Image.fromarray(face)
            turned = np.array(im.rotate(angle, Image.BICUBIC, center=(hsx / 2, hsy * CHIN))) if angle else face
            ys, xs, t = pixels(turned, SS)
            total = np.zeros((rows_, cols))
            for y, x, c in zip(ys, xs, t):
                total += np.minimum(np.abs(far[y:y + rows_, x:x + cols] - c).sum(axis=-1) / 3, 160)
            y, x = np.unravel_index(total.argmin(), total.shape)
            best.append((total[y, x] / len(ys), angle, int(x) * SS, int(y) * SS, turned))
        out = []
        for _, angle, x, y, turned in sorted(best, key=lambda b: b[0])[:3]:
            ys, xs, t = pixels(turned, 2)
            ys, xs = ys * 2, xs * 2
            for dy in range(-SS, SS + 1, 2):
                for dx in range(-SS, SS + 1, 2):
                    if not (0 <= y + dy <= want.shape[0] - hsy and 0 <= x + dx <= want.shape[1] - hsx):
                        continue
                    under = want[ys + y + dy, xs + x + dx]
                    apart = np.where(under[:, 3] >= 128, np.abs(under[:, :3].astype(np.int16) - t).mean(axis=1), 160)
                    out.append((float(apart.mean()), angle, x + dx, y + dy))
        return min(out)[1:]

    def heads(self):
        """([head][drawing] figures, [head][pose] (drawing, how far it moves in px), the head mask of each pose)."""
        busts = self.busts()
        faces = [self.bald(d) for d in range(5)]
        place = {d: (d, 0, faces[d][1], faces[d][2]) for d in range(5)}  # drawing -> (view, angle, x, y)
        steps, spots = [], []  # of each pose: its move from the drawing's place in cell px; (view, angle, x, y) of its head
        for p in range(POSES):
            d, n, (face, x0, y0) = view_of(p), DRAWINGS[p], faces[view_of(p)]
            if kind_of(p) in ("walk", "run") or 40 <= p < 45:  # standing too: the head top where walking has it
                _, hx, top = self.ref[d]
                move = (self.head_at[p][0] - hx, self.head_at[p][1] - top)
            else:
                turned = n >= 5
                angle, x, y = self.match(face, self.sets[0][p], range(-44, 45, 4) if turned else (0,))
                if turned:
                    place[n] = (d, angle, x, y)
                    move = (0, 0)
                else:
                    move = (x - x0, y - y0)
            step = tuple(round(v / SS) for v in move)  # whole px of the cell, so a drawing cut once serves every pose
            steps.append((n, step))
            spots.append((d, place[n][1], place[n][2] + step[0] * SS, place[n][3] + step[1] * SS))
        drawings = []
        for head in range(self.body["head_count"]):
            row = []
            for n in range(15):
                d, angle, x, y = place[n]
                row.append(self.posed(busts[head][d], angle, x, y))
            drawings.append(row)
        pieces = [steps for _ in range(self.body["head_count"])]
        # what of each pose's figure is the bald head, to be left out of the garments: down to the mouth, so that no gap opens
        # under the chin (no fist of the drawings comes before a face: the head goes last, over everything)
        masks = []
        for p, (d, angle, x, y) in enumerate(spots):
            face = faces[d][0].copy()
            face[int(self.above[d] + NECK * self.tall[d]):] = 0
            masks.append(self.posed(face, angle, x, y)[..., 3] >= 64)
        return drawings, pieces, masks

    # ---- garments --------------------------------------------------------------------------------------------------------

    def split(self, a, pose, head):
        """(torso mask, legs mask, the hands and arms of this sheet) of a set's figure in a pose."""
        solid = a[..., 3] > 0
        c = a[..., :3].astype(float)
        top, bottom, _, skin, _ = self.classes(c, a[..., 3].astype(float))
        green, blue = top > 0.5, bottom > 0.5
        head = grown(head, 2 * SS) & ~green & ~blue
        flesh = (skin > 0.4) & solid & ~head
        ys = np.where(solid.any(axis=1))[0]
        low = ys[0] + 0.66 * (ys[-1] - ys[0])
        lab, n = labels(flesh)
        flat = lab.ravel()
        size = np.bincount(flat, minlength=n + 1)
        g = np.bincount(lab[grown(green, 3)], minlength=n + 1)
        b = np.bincount(lab[grown(blue, 3)], minlength=n + 1)
        row = np.bincount(flat, weights=np.repeat(np.arange(lab.shape[0]), lab.shape[1]), minlength=n + 1) / np.maximum(size, 1)
        seen = (size >= SS * SS) & (np.arange(n + 1) > 0)
        # a leg raised to kick is high: it is one that barely touches the shirt
        raised = fighting(pose) in (KICK, KNEE)
        shin = (((65 <= pose < 70) | (row > low)) & (b >= g)) | (raised & (b > 2 * g))
        upper = (seen & ~shin & (g > 0))[lab]
        calves = (seen & (shin | ((g == 0) & (b > 0))))[lab]
        blue_rows = np.where(blue.sum(axis=1) > SS)[0]
        waist = blue_rows[0] if len(blue_rows) and not raised else ys[0]  # a foot kicked up is above the trousers
        below = np.arange(a.shape[0])[:, None] >= waist
        # the legs are the cloth, the calves, the rim of both and the white socks and shoes under them: nothing else, or the
        # shade of a sleeve would come along
        cloth = blue | calves
        pale = (c.min(axis=-1) > 0.72 * c.max(axis=-1)) & (c.max(axis=-1) > 110)
        shoes = grown(reached(grown(cloth, 3 * SS) & pale, pale & below & ~green & ~upper), 2 * SS)
        legs = reached(blue, solid & ~green & ~upper & ~head & below & (grown(cloth, 2 * SS) | shoes))
        torso = reached(green | upper, solid & ~blue & ~legs & ~head)
        legs |= solid & shoes & ~torso & ~head & ~upper & ~green
        # the soft rim round each
        rim = solid & ~torso & ~legs & ~head
        torso |= rim & grown(torso, 3) & ~blue & ~(grown(legs, 2) & below)
        legs |= rim & grown(legs, 3) & ~green & ~torso & below & ~grown(upper, 2)
        return torso, legs, upper

    def figure(self, a, mask, kind):
        """A layer's pixels and what of each is dyed: the marker's colours whole, the cast it leaves taken out."""
        part = a.copy()
        part[~mask] = 0
        c, alpha = part[..., :3].astype(np.float32), part[..., 3].astype(np.float32)
        r, g, b = c[..., 0], c[..., 1], c[..., 2]
        top, bottom, red, skin, v = self.classes(c, alpha)
        zero = np.zeros(v.shape)
        lo = c.min(axis=-1)
        sat = (v - lo) / np.maximum(v, 1)
        marker = (alpha > 0) * ramp(sat, 0.12, 0.28) * ramp(v, 12, 30) * (((g > r * 1.04) & (g >= b * 0.8)) | ((b > r * 1.15) & (b > g * 0.9)))
        if kind == "torso":
            cloth = np.maximum.reduce([top, bottom, marker])
            top, bottom, red = cloth, zero, zero
            skin = skin * (1 - cloth)
        elif kind == "legs":
            cloth = np.maximum.reduce([top, bottom, marker])
            bottom, top, red = cloth, zero, zero
            flesh = skin * (1 - cloth) > 0.3
            # the calves reach the cloth; a tan sole or a lace's shadow does not
            keep = reached(flesh & grown(cloth > 0.5, 2 * SS), flesh)
            skin = skin * (1 - cloth) * grown(keep, 1)
        else:
            # the hair's lighter locks are less red than the marker: red all that touches the sure red and is near it
            certain = red > 0.6
            near = certain | ((alpha > 0) & (r > 1.75 * g) & (r > 1.5 * b) & (r > 50))
            red = np.maximum(red, reached(certain, near) * ramp(r / np.maximum(g, 1), 1.75, 2.1))
            skin = skin * (1 - red)
            solid_skin = (skin > 0.8) & (alpha >= 200)
            own = np.median(v[solid_skin]) if solid_skin.any() else 150
            skin = skin * ramp(v, 0.42 * own, 0.62 * own)  # beards and brows stay
            top, bottom = zero, zero
        dyed = np.clip(top + bottom + red + skin, 0, 1)
        g2 = np.where((dyed < 0.5) & (g > np.maximum(r, b)), np.maximum(r, b), g)
        b2 = np.where((dyed < 0.5) & (b > r + 14) & (b > g2), np.maximum(r + 14, g2), b)
        c = np.stack([r, g2, b2], axis=-1).astype(np.float64)
        return {"c": c, "alpha": alpha.astype(np.float64), "top": top, "bottom": bottom, "red": red, "skin": skin,
                "v": c.max(axis=-1)}

    def under_hem(self, fig, hands, allowed, covered):
        """The legs run up where some top may leave them bare, and behind the hand this sheet's man hung before them."""
        alpha, cloth = fig["alpha"], fig["bottom"] > 0.5
        solid = (alpha >= 200) & cloth
        behind_hand = shrunk_mask(grown(cloth, 4 * SS), 4 * SS) & grown(hands, 2) & (alpha < 200)
        if behind_hand.any():
            ys, xs = np.where(behind_hand)
            box = (slice(max(ys.min() - 8 * SS, 0), ys.max() + 8 * SS), slice(max(xs.min() - 8 * SS, 0), xs.max() + 8 * SS))
            c = np.zeros_like(fig["c"])
            c[box] = self.bleed(fig["c"][box], solid[box], 8 * SS)
            new = behind_hand & c.any(axis=-1)
            fig["c"][new] = c[new]
            fig["alpha"][new] = 255
            fig["bottom"][new] = 1
            fig["skin"][new] = 0
            solid |= new
        # the cloth a little way down from its top, clear of the shade of the hem that lay on it, averaged across
        first = np.where(solid.any(axis=0), solid.argmax(axis=0), alpha.shape[0])
        yy = np.arange(alpha.shape[0])[:, None]
        sample = solid & (yy >= first + 3 * SS) & (yy < first + 7 * SS)
        sample |= solid & (yy >= first) & ~sample.any(axis=0)
        total = np.where(sample[..., None], fig["c"], 0).sum(axis=0)
        count = sample.sum(axis=0).astype(float)
        wide = np.ones(8 * SS + 1)
        total = np.stack([np.convolve(total[:, k], wide, "same") for k in range(3)], axis=-1)
        count = np.convolve(count, wide, "same")
        for x in np.where(solid.any(axis=0))[0]:
            y = first[x]
            lo = max(y - 11 * SS, 0)
            fill = np.zeros(alpha.shape[0], bool)
            if covered[lo:y + SS, x].any():  # not beside the tops, where it would show as a corner over the hips
                fill[lo:y + 3 * SS] = allowed[lo:y + 3 * SS, x]
            fill[y:y + 3 * SS] &= solid[y:y + 3 * SS, x]  # the shade itself, painted over
            fill[lo:y] &= ~solid[lo:y, x]
            fig["c"][fill, x] = total[x] / count[x]
            fig["alpha"][fill, x] = 255
            fig["bottom"][fill, x] = 1
            fig["skin"][fill, x] = 0
        fig["v"] = fig["c"].max(axis=-1)

    def pieces(self):
        """{"legs": [set][pose], "torso": [set][pose] of figures, "head": [head][drawing] of
        figures, "moves": [head][pose] (drawing, how far it moves in px)}, each figure cut to its own box (which starts and
        ends on a multiple of SS; "at": its corner in the cell's px). With a dress, the last set of legs is that set's, in
        the top's colour."""
        drawings, moves, masks = self.heads()
        dress = self.body["dress"]
        out = {"legs": [[] for _ in range(legs_sets(self.body))], "torso": [[] for _ in self.sets], "head": [], "moves": moves}
        for pose in range(POSES):
            # only the part of the canvas the pose is in
            seen = np.logical_or.reduce([s[pose][..., 3] > 0 for s in self.sets])
            ys, xs = np.where(seen)
            y0, x0 = max(ys.min() // SS - 4, 0) * SS, max(xs.min() // SS - 4, 0) * SS
            crop = (slice(y0, min((ys.max() // SS + 5) * SS, self.canvas)), slice(x0, min((xs.max() // SS + 5) * SS, self.canvas)))
            arts = [s[pose][crop] for s in self.sets]
            split = [self.split(a, pose, masks[pose][crop]) for a in arts]
            torsos = [self.figure(a, m[0], "torso") for a, m in zip(arts, split)]
            legs = [self.figure(a, m[1], "legs") for a, m in zip(arts, split)]
            bare = np.logical_or.reduce([f["bottom"] > 0.5 for f in legs])
            covered = np.logical_and.reduce([shrunk_mask(f["alpha"] >= 200, SS) for f in torsos])
            allowed = grown(bare, SS) | covered
            for s, (torso, leg, (_, _, hands)) in enumerate(zip(torsos, legs, split)):
                self.under_hem(leg, hands, allowed, covered)
                out["torso"][s].append(self.boxed(torso, x0, y0))
                out["legs"][s].append(self.boxed(leg, x0, y0))
                if s == dress:
                    out["legs"][-1].append(self.boxed(dict(leg, top=leg["bottom"], bottom=leg["top"]), x0, y0))
        for row in drawings:
            out["head"].append([self.boxed(self.figure(a, a[..., 3] > 0, "head")) for a in row])
        return out

    def boxed(self, fig, left=0, top=0):
        """A figure cut to its box; left, top: where its own arrays lie in the canvas."""
        ys, xs = np.where(fig["alpha"] > 0)
        assert len(ys), "an empty piece"
        y0, y1 = ys.min() // SS * SS, (ys.max() // SS + 1) * SS
        x0, x1 = xs.min() // SS * SS, (xs.max() // SS + 1) * SS
        out = {k: v[y0:y1, x0:x1].astype(np.float32) for k, v in fig.items()}
        out["at"] = ((left + x0) // SS - MARGIN, (top + y0) // SS - MARGIN)
        return out


def cut_body(name):
    """Cut(body).pieces(), for a process of its own."""
    import make_citizens
    return Cut(BODIES[name], make_citizens.classes, make_citizens.bleed).pieces()
