"""The neighbours in parts (make_citizens.py): the owner's sheets of tools/citizens/parts cut into legs, torsos and heads that
share one scale and one place, so any of one fits any of the others.

A body (BODIES) is a bald figure in every pose, once a garment set, and its heads apart. For each pose the figure is placed in
the 112 px cell by the body of the first set (the base), and every set is laid there:
  torso   the shirt, the arms and both hands, whatever they hang in front of;
  legs    the trousers or shorts, calves, socks and shoes, run up under the hem, so no top leaves a gap at the waist;
  head    a bust of the heads sheet without its shirt, the neck run down under the collar (seen from behind, where the head is
          drawn over the torso, the neck is the torso's and the head stops at the nape).
The pieces come out SS times their size, marked with what of each pixel is dyed; make_citizens recolours and shrinks them."""
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image

SRC = Path(__file__).resolve().parent / "citizens" / "parts"
VIEWS = ("s", "se", "e", "ne", "n")
CELL, FEET, ADULT = 112, 105, 98
SS = 4  # the pieces are cut this many times their size
MARGIN = 24  # px round the cell a piece may reach into
HEAD_WINDOW = 0.34  # of a walking cell: the square each bust of a heads sheet shows
# A body: its sets of garments (the first is the base: it places every pose) and heads; "bald" the head of its sheet that shows
# the face best, "chin" where its chin ends in a bust, "dress" the set of legs drawn again in the top's colour; and what a
# look of the register wears, the sets to share out: legs by outfit, torso by outfit (else all), head by its record's.
BODIES = {
    "man": {"sex": "m", "base": "man", "sets": ("man", "man-jacket-shorts", "man-shirt-trousers", "man-hoodie-sweats"),
            "heads": "man-heads", "head_count": 8, "bald": 2, "chin": 0.55, "dress": None, "caps": (5, 7), "grey": 4,
            "legs": {"shorts": (1,), "pants": (0, 2, 3)}, "torso": {},
            "head": {"short": (0, 2, 3, 6), "curly": (1,), "cap": (5, 7)}},
    "woman": {"sex": "f", "base": "woman", "sets": ("woman", "woman-blouse-skirt", "woman-jacket-trousers", "woman-hoodie-shorts"),
              "heads": "woman-heads", "head_count": 8, "bald": 6, "chin": 0.575, "dress": 1, "caps": (5,), "grey": 4,
              "legs": {"pants": (0, 2, 0, 2, 3), "skirt": (1,), "dress": (4,)}, "torso": {"dress": (1,)},
              "head": {"long": (0, 2, 3, 6, 7), "curly": (1,), "cap": (5,)}},
}
SCALE_OF = "man"  # whose standing height sets the one scale of all the sheets
# Poses of a garment set: d * 8 + step walking; 40 + d standing; 45 + d * 3 + k guard, punch, hurt; 60 down (view e).
POSES = 61


def legs_sets(body):
    return len(body["sets"]) + (body["dress"] is not None)


def view_of(pose):
    return pose // 8 if pose < 40 else pose - 40 if pose < 45 else (pose - 45) // 3 if pose < 60 else 2


def head_under(pose):
    """Is the head drawn under the torso: with the fists up before the face (guard and punch, d 0..2). Else it goes last."""
    return 45 <= pose < 60 and (pose - 45) % 3 != 2 and view_of(pose) < 3


# Every head set has a piece a pose, so each body's head moves as its own figure does: many share one drawing's rect.
HEAD_PIECE = list(range(POSES))
# A head's drawings: upright in the five views, thrown back (hurt) in the five, bowed (down); the pose each is turned to.
DRAWINGS = [5 + view_of(p) if 45 <= p < 60 and (p - 45) % 3 == 2 else 10 if p == 60 else view_of(p) for p in range(POSES)]
REFERENCE = [40, 41, 42, 43, 44, 47, 50, 53, 56, 59, 60]


@lru_cache(None)
def work_size():
    """A walking cell in work px: a standing man of SCALE_OF is ADULT tall."""
    name = BODIES[SCALE_OF]["base"]
    art = Image.open(SRC / f"{name}-poses.png").convert("RGBA")
    tall = []
    for d in range(5):
        a = np.asarray(art.crop((0, round(d * art.height / 5), round(art.width / 5), round((d + 1) * art.height / 5))))
        ys = np.where((a[..., 3] >= 128).sum(axis=1) > 0)[0]
        tall.append((ys[-1] + 1 - ys[0]) / (art.height / 5))
    return round(ADULT / float(np.mean(tall)) * SS)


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


class Cut:
    """The pieces of one body. classes and bleed are make_citizens'."""

    def __init__(self, body, classes, bleed):
        self.body, self.classes, self.bleed = body, classes, bleed
        self.size = work_size()
        self.canvas = (CELL + 2 * MARGIN) * SS
        self.sets = [self.garment(name) for name in body["sets"]]
        self.place()

    def cells(self, name, cols, rows_):
        w, h = Image.open(SRC / name).size
        return [[(c * w / cols, r * h / rows_, (c + 1) * w / cols, (r + 1) * h / rows_) for c in range(cols)] for r in range(rows_)]

    def boxes(self, name):
        """(file, box) of each of the 61 poses of a set."""
        out = []
        if (SRC / f"{name}-s.png").exists():  # a sheet of 4x2 steps a view
            for v in VIEWS:
                out += [(f"{name}-{v}.png", b) for row in self.cells(f"{name}-{v}.png", 4, 2) for b in row]
        else:  # one of 8x5, steps by views
            out += [(f"{name}.png", b) for row in self.cells(f"{name}.png", 8, 5) for b in row]
        poses = self.cells(f"{name}-poses.png", 5, 5)
        out += [(f"{name}-poses.png", poses[d][0]) for d in range(5)]
        out += [(f"{name}-poses.png", poses[d][k]) for d in range(5) for k in (1, 2, 3)]
        out.append((f"{name}-poses.png", poses[2][4]))
        return out

    def cell(self, art, box, size):
        """A cell of a sheet at `size`, its pale cut-out rim given the colour from inside."""
        a = np.array(art.resize((size, size), Image.LANCZOS, box=box))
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

    def garment(self, name):
        arts, out = {}, []
        for file, box in self.boxes(name):
            art = arts.setdefault(file, Image.open(SRC / file).convert("RGBA"))
            out.append(self.cell(art, box, self.size))
        return out

    def place(self):
        """Where each pose's cell goes in the canvas (make_citizens' walking, fighting and lying, by the base body), each
        other set's constant offset from the base, and every set laid there."""
        base = self.sets[0]

        def measures(a):
            solid = a[..., 3] >= 128
            ys = np.where(solid.any(axis=1))[0]
            top, bottom = ys[0], ys[-1] + 1
            xs = np.where(solid[bottom - max(2, (bottom - top) // 10):bottom].any(axis=0))[0]
            head = np.where(solid[top:top + round((bottom - top) * 0.13)])[1].mean()
            r, g, b = (a[..., i].astype(int) for i in range(3))
            green = solid & (g > r * 1.25) & (g > b * 1.25)
            chest = np.where(green[top + round((bottom - top) * 0.2):top + round((bottom - top) * 0.5)])[1]
            anchor = (head + np.median(chest)) / 2 + 0.5 if len(chest) else head
            cols = np.where(solid.any(axis=0))[0]
            return {"bottom": bottom, "feet": (xs[0] + xs[-1] + 1) / 2, "anchor": anchor, "middle": (cols[0] + cols[-1] + 1) / 2}

        m = [measures(a) for a in base]
        mid, feet = (MARGIN + CELL / 2) * SS, (MARGIN + FEET) * SS
        at = []
        for p, me in enumerate(m):
            if p < 45:
                x = mid - me["anchor"]
            elif p < 60:
                stand = m[40 + view_of(p)]
                x = mid - stand["anchor"] + stand["feet"] - me["feet"]
            else:
                x = mid - me["middle"]
            at.append((round(x), round(feet - me["bottom"])))
        self.at = at

        ys = np.where((base[40][..., 3] >= 128).any(axis=1))[0]
        tall = ys[-1] + 1 - ys[0]

        def features(a, pose):
            """What every dress of a body shares: its skin above the knees and the outline of its head and shoulders."""
            solid = a[..., 3] >= 128
            rows_ = np.where(solid.sum(axis=1) > 2)[0]
            _, _, _, skin, _ = self.classes(a[..., :3].astype(float), a[..., 3].astype(float))
            yy = np.arange(a.shape[0])[:, None]
            upper = yy < (rows_[0] + 0.62 * tall if pose < 60 else a.shape[0])
            return ((skin > 0.5) & solid & upper), solid & (yy < rows_[0] + (0.22 * tall if pose < 60 else a.shape[0]))

        def offset(want, have):
            """The px `have` is moved by to lie on `want`."""
            def apart(dx, dy, k):
                return sum(int((w[::k, ::k] ^ np.roll(h, (dy, dx), (0, 1))[::k, ::k]).sum()) for w, h in zip(want, have))

            near = min((apart(dx, dy, 4), abs(dx) + abs(dy), dx, dy) for dy in range(-24, 25, 4) for dx in range(-24, 25, 4))
            fine = min((apart(dx, dy, 2), abs(dx) + abs(dy), dx, dy)
                       for dy in range(near[3] - 3, near[3] + 4) for dx in range(near[2] - 3, near[2] + 4))
            return fine[2], fine[3]

        wanted = [features(a, p) for p, a in enumerate(base)]
        self.offsets = [[(0, 0)] * POSES]
        for s in range(1, len(self.sets)):
            self.offsets.append([offset(wanted[p], features(a, p)) for p, a in enumerate(self.sets[s])])
        laid = []
        for s, cells in enumerate(self.sets):
            row = []
            for p, a in enumerate(cells):
                dx, dy = self.offsets[s][p]
                row.append(self.lay(a, at[p][0] + dx, at[p][1] + dy))
            laid.append(row)
        self.sets = laid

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
        name, n = self.body["heads"], self.body["head_count"]
        art = Image.open(SRC / f"{name}.png").convert("RGBA")
        hs = self.hs = round(HEAD_WINDOW * self.size)
        boxes = self.cells(f"{name}.png", n, 5)
        yy, xx = np.mgrid[0:hs, 0:hs]
        out = []
        for head in range(n):
            row = []
            for d in range(5):
                a = self.cell(art, boxes[d][head], hs)
                r, g, b = (a[..., i].astype(int) for i in range(3))
                shirt = (a[..., 3] > 0) & (g > r * 1.08) & (g > b * 1.15) & (g > 40)
                shirt = grown(shirt, 2) & (a[..., 3] > 0) & (g >= r * 0.92)
                # under the chin only hair stays: red, or the dark brown of a beard or of the hair under a cap
                low = yy > hs * 0.66
                hair = (r > 1.6 * g) | ((r > 1.08 * g) & (np.maximum(r, g) < 120))
                hair = reached(hair & (yy < hs * 0.62), hair & ~shirt)
                a[shirt | (low & ~hair)] = 0
                lab, count = labels(a[..., 3] > 0)
                if count:
                    sizes = np.bincount(lab.ravel())
                    sizes[0] = 0
                    a[sizes[lab] < sizes.max() * 0.03] = 0  # crumbs of the shirt's rim
                # the window's bottom edge: each lock that reaches it ends round
                alpha = a[..., 3].astype(float)
                ends = (a[..., 3] > 0) & (yy > hs * 0.78)
                lab, count = labels(ends)
                floor = np.where((a[..., 3] >= 128).any(axis=1))[0][-1]
                if floor > hs * 0.93:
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
        hs = self.hs
        im = Image.fromarray(bust)
        if angle:
            im = im.rotate(angle, Image.BICUBIC, center=(hs / 2, hs * 0.58))
        return self.lay(np.array(im), x, y)

    def heads(self):
        """([head][pose] (drawing, figure on the canvas), the head mask of each pose)."""
        busts = self.busts()
        hs, face = self.hs, busts[self.body["bald"]]
        base = self.sets[0]
        chin = int(hs * self.body["chin"])

        def head_at(a):
            solid = a[..., 3] >= 128
            y = np.where(solid.sum(axis=1) > 2)[0][0]
            return float(np.where(solid[y:y + 6 * SS])[1].mean()), int(y)

        found = [head_at(a) for a in base]

        def match(pose, d, angles):
            """(score, angle, x, y): the face of view d turned and moved to lie on the pose's own head."""
            want = base[pose].astype(np.float32)
            hx, hy = found[pose]
            out = []
            for angle in angles:
                im = Image.fromarray(face[d])
                turned = np.array(im.rotate(angle, Image.BICUBIC, center=(hs / 2, hs * 0.58))) if angle else face[d]
                r, g = turned[..., 0].astype(float), turned[..., 1].astype(float)
                solid = (turned[..., 3] >= 128) & ~((r > 2 * g) & (r > 60))  # the face, not the hair
                solid[chin:] = False
                ys, xs = np.where(solid)
                t = turned[ys, xs, :3].astype(np.float32)
                x0 = round(hx - hs / 2)
                y0 = round(hy - 0.07 * self.size)
                for dy in range(-14, 15, 2):
                    for dx in range(-16, 17, 2):
                        under = want[ys + y0 + dy, xs + x0 + dx]
                        apart = np.where(under[:, 3] >= 128, np.abs(under[:, :3] - t).mean(axis=1), 160)
                        out.append((float(apart.mean()), angle, x0 + dx, y0 + dy))
            return min(out)

        place = {}  # drawing -> (bust view, angle, x, y)
        for n in range(10):
            _, angle, x, y = match(REFERENCE[n], n % 5, range(-44, 45, 4) if n >= 5 else (0,))
            place[n] = (n % 5, angle, x, y)
        _, d, angle, x, y = min((s, d, a, x, y) for d in (0, 1, 2) for s, a, x, y in [match(60, d, range(-44, 45, 4))])
        place[10] = (d, angle, x, y)
        # each pose moves its drawing as its own head lies from the one the drawing was turned to
        move = [tuple(found[p][i] - found[REFERENCE[DRAWINGS[p]]][i] for i in (0, 1)) for p in range(POSES)]

        yy = np.mgrid[0:hs, 0:hs][0]
        cut = []
        for head in range(self.body["head_count"]):
            row = []
            for n in range(len(REFERENCE)):
                d, angle, x, y = place[n]
                a = busts[head][d].copy()
                skin = self.skinlike(a)
                value = a[..., :3].max(axis=-1)
                upper = skin & (yy < hs * 0.5)
                own = np.median(value[upper]) if upper.any() else 150
                a[skin & (yy > chin) & (value > own * 0.45)] = 0  # the neck is the torso's: no neck covers a collar
                row.append(a)
            cut.append(row)

        def moved(a, n, p):
            d, angle, x, y = place[n]
            return self.posed(a, angle, round(x + move[p][0]), round(y + move[p][1]))

        @lru_cache(None)
        def figure(head, n, fx, fy):
            d, angle, x, y = place[n]
            return self.posed(cut[head][n], angle, x + fx, y + fy)

        # whole px of the cell, so that a drawing cut once serves every pose that moves it
        steps = [tuple(round(v / SS) for v in m) for m in move]
        pieces = [[(DRAWINGS[p], steps[p]) for p in range(POSES)] for _ in range(self.body["head_count"])]
        drawings = [[figure(head, n, 0, 0) for n in range(len(REFERENCE))] for head in range(self.body["head_count"])]

        # what of each pose's figure is the bald head, to be left out of the garments
        masks = []
        for p in range(POSES):
            n = DRAWINGS[p]
            d = place[n][0]
            head = face[d].copy()
            head[yy > chin - 4 * SS] = 0
            masks.append(moved(head, n, p)[..., 3] >= 64)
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
        shin = ((pose == 60) | (row > low)) & (b >= g)
        upper = (seen & ~shin & (g > 0))[lab]
        calves = (seen & (shin | ((g == 0) & (b > 0))))[lab]
        blue_rows = np.where(blue.sum(axis=1) > SS)[0]
        waist = blue_rows[0] if len(blue_rows) else ys[0]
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
                "v": c.max(axis=-1), "vest": None}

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
        """{"legs": [set][pose], "torso": [set][pose] of figures, "head": [head][drawing] of figures, "at": [head][pose]
        (drawing, how far it moves in px)}, each figure cut to its own box (which starts and ends on a multiple of SS; "at":
        its corner in the cell's px). With a dress, the last set of legs is that set's, in the top's colour."""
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
                    worn = dict(leg, top=leg["bottom"], bottom=leg["top"])
                    out["legs"][-1].append(self.boxed(worn, x0, y0))
        for row in drawings:
            out["head"].append([self.boxed(self.figure(a, a[..., 3] > 0, "head")) for a in row])
        return out

    def boxed(self, fig, left=0, top=0):
        """A figure cut to its box; left, top: where its own arrays lie in the canvas."""
        ys, xs = np.where(fig["alpha"] > 0)
        assert len(ys), "an empty piece"
        y0, y1 = ys.min() // SS * SS, (ys.max() // SS + 1) * SS
        x0, x1 = xs.min() // SS * SS, (xs.max() // SS + 1) * SS
        out = {k: (None if v is None else v[y0:y1, x0:x1].astype(np.float32)) for k, v in fig.items()}
        out["at"] = ((left + x0) // SS - MARGIN, (top + y0) // SS - MARGIN)
        return out
