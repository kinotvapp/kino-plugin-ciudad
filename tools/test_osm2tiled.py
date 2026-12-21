"""python tools/test_osm2tiled.py  — zona de 96 m centrada en (0,0), tiles de 3 m => grilla 32x32."""
import json, math
from osm2tiled import build_map, self_check, ASPHALT, SIDEWALK, GRASS, CROSSWALK, TREES, PLAZA


def ll(x, y):  # metros desde el centro (x derecha, y abajo) -> geometría OSM con centro (0,0)
    return {"lat": -y / 110540, "lon": x / 111320}


def way(i, tags, *pts):
    return {"type": "way", "id": i, "tags": tags, "geometry": [ll(*p) for p in pts]}


def rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]


def run(elements, **kw):
    kw.setdefault("rotate", 0)
    r = build_map({"elements": elements}, 0, 0, 96, 3, name="t", **kw)
    self_check(r["tmj"], r["tsj"])
    return r


at = lambda r, c, j: (r["G"][j * r["n"] + c], r["B"][j * r["n"] + c])
floors = lambda t: (t - 8) % 8 + 1

# --- escena base
els = [
    way(1, {"highway": "residential", "name": "Calle 1"}, (-60, 15), (60, 15)),
    way(5, {"building": "yes"}, *rect(-30, -10, -18, 2)),
    way(6, {"building": "yes", "building:levels": "12"}, *rect(6, -10, 18, 2)),
    way(7, {"building": "yes"}, *rect(20, 4, 32, 14)),  # pisa el andén de la calle
    way(8, {"leisure": "park"}, *rect(-40, 25, -20, 45)),
    {"type": "node", "id": 9, "lat": -30 / 110540, "lon": 30 / 111320, "tags": {"natural": "tree"}},
    way(10, {"highway": "footway", "footway": "sidewalk"}, (-60, -30), (60, -30)),
]
r = run(els)
n = r["n"]
assert n == 32 and r["tmj"]["width"] == 32 and r["tmj"]["tilewidth"] == 32
assert at(r, 5, 20)[0] == ASPHALT and at(r, 5, 21)[0] == ASPHALT  # y=15 m -> filas 20-21 (mínimo 2 tiles)
assert at(r, 5, 19)[0] == SIDEWALK and at(r, 5, 22)[0] == SIDEWALK and at(r, 5, 18)[0] != SIDEWALK
assert at(r, 24, 19) == (SIDEWALK, 0) and at(r, 24, 18)[1] > 0  # edificio borrado en el andén, el resto queda
assert all(at(r, 5, j)[0] != PLAZA for j in range(n))  # footway=sidewalk ignorado
assert at(r, 5, 27)[0] == GRASS and at(r, 26, 26)[0] == TREES
assert floors(at(r, 19, 14)[1]) == 8  # building:levels=12 -> 8 (sin jitter)
assert 1 <= floors(at(r, 7, 14)[1]) <= 8
assert all(r["B"][i] and r["B"][(n - 1) * n + i] and r["B"][i * n] and r["B"][i * n + n - 1] for i in range(n))
sc, sr = r["spawn"]
assert at(r, sc, sr)[0] in (ASPHALT, PLAZA) and not at(r, sc, sr)[1]
assert [s["name"] for s in r["vectors"]["streets"]] == ["Calle 1"] and len(r["vectors"]["trees"]) == 1
assert r["filled"] == 0
props = {p["name"]: p["value"] for p in r["tmj"]["properties"]}
assert props["rotationDeg"] == 0 and props["spawnCol"] == sc and props["filledBlocks"] == 0
assert json.dumps(run(els)["tmj"]) == json.dumps(r["tmj"]) and run(els)["tsj"] == r["tsj"]  # determinista

# --- rotación automática: cuadrícula a 30 grados
a = math.radians(30)
g30 = lambda u, v: (u * math.cos(a) - v * math.sin(a), u * math.sin(a) + v * math.cos(a))
grid = []
for k, d in enumerate(range(-60, 61, 30)):
    grid.append(way(100 + k, {"highway": "residential"}, g30(-90, d), g30(90, d)))
    grid.append(way(200 + k, {"highway": "residential"}, g30(d, -90), g30(d, 90)))
r = run(grid, rotate="auto")
assert abs(r["rotation"] - 30) <= 1, r["rotation"]
assert sum(1 for v in r["G"] if v == ASPHALT) > 100

# --- cebras: pocas y solo cerca de cruces
x = [way(300 + k, {"highway": "residential"}, (-60, d), (60, d)) for k, d in enumerate((-24, 24))] + \
    [way(310 + k, {"highway": "residential"}, (d, -60), (d, 60)) for k, d in enumerate((-24, 24))]
r0 = run(x)
roads, zebra = r0["G"].count(ASPHALT), r0["G"].count(CROSSWALK)
assert 0 < zebra < roads // 2 and r0["G"][7 * 32 + 15] == ASPHALT, (zebra, roads)  # media cuadra sin cebra

# --- fill-blocks: rellena la manzana central cerrada, no las que tocan el borde
r1 = run(x, fill=True)
cnt = lambda rr: sum(1 for j in range(11, 21) for i in range(11, 21) if rr["B"][j * 32 + i])
assert r1["filled"] == 1 and cnt(r1) > 20 and cnt(r0) == 0, (r1["filled"], cnt(r1))
assert not any(r1["B"][j * 32 + i] for j in range(1, 6) for i in range(1, 6))  # esquina toca el borde
print("ok")
