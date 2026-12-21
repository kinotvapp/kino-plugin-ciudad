"""OpenStreetMap -> mapa de Kino Ciudad (Tiled .tmj + .tsj) segun docs/osm-map-requirements.md.

Genera junto a --out: <name>.tmj (capas ground y buildings, base64+zlib), <name>.tsj (tileset externo de 40 tiles),
<name>_tiles.png (imagen de edicion), <name>_preview.png (desde la grilla final) y <name>_vectors.json
(nombres de calles y arboles en coordenadas de tile ya rotadas).

Uso:
  python osm2tiled.py --center 4.6093453,-74.0909911 --size 300 --rotate auto --fill-blocks --out mapa.tmj
  python osm2tiled.py --input zona.json ...   (usa una respuesta de Overpass guardada)
Solo stdlib.
"""
import argparse, base64, json, math, struct, time, urllib.error, urllib.parse, urllib.request, zlib
from collections import deque
from pathlib import Path

OVERPASS = ["https://overpass-api.de/api/interpreter",
            "https://overpass.private.coffee/api/interpreter"]

# ids del tileset: 0-7 ground, 8-39 edificios (id = 8 + style*8 + floors-1). gid = id + 1.
ASPHALT, SIDEWALK, GRASS, CROSSWALK, WATER, PLAZA, TREES, LOT = range(8)
GROUND_NAMES = ["asfalto", "anden", "pasto", "cebra", "agua", "plaza", "arboles", "lote"]
GROUND_COLORS = [(110, 110, 115), (190, 190, 180), (150, 200, 110), (235, 235, 235), (80, 150, 220),
                 (215, 195, 150), (60, 130, 60), (200, 180, 140)]
STYLE_COLORS = [(205, 120, 95), (215, 175, 75), (115, 135, 195), (160, 160, 160)]
NTILES = 40
NOT_BLOCK = (ASPHALT, CROSSWALK, PLAZA, WATER)  # lo que no cuenta como manzana

ROAD_WIDTH_M = {"motorway": 14, "trunk": 12, "primary": 12, "secondary": 10, "tertiary": 8,
                "residential": 6, "unclassified": 6, "living_street": 5, "service": 4}
FOOT = {"footway", "path", "cycleway", "steps", "pedestrian", "track", "bridleway", "corridor"}
WATERWAY_WIDTH_M = {"river": 12, "canal": 8, "stream": 3, "ditch": 2, "drain": 2}
GREEN = {("landuse", "grass"), ("landuse", "meadow"), ("landuse", "recreation_ground"),
         ("landuse", "village_green"), ("leisure", "park"), ("leisure", "garden"),
         ("leisure", "pitch"), ("leisure", "playground"), ("natural", "grassland"), ("natural", "scrub")}
FOREST = {("landuse", "forest"), ("natural", "wood")}
# edificio -> (pisos por defecto, estilo)
B_DEFAULT = {}
for _k in ("house", "detached", "semidetached_house", "bungalow", "terrace", "hut", "cabin"):
    B_DEFAULT[_k] = (2, 0)
for _k in ("residential", "apartments", "dormitory", "yes"):  # shortcut: "yes" (genérico) se trata como residencial
    B_DEFAULT[_k] = (4 if _k != "yes" else 3, 0)
for _k in ("commercial", "retail", "supermarket", "kiosk", "hotel", "shop"):
    B_DEFAULT[_k] = (3, 1)
for _k in ("office",):
    B_DEFAULT[_k] = (6, 2)
for _k in ("church", "cathedral", "chapel"):
    B_DEFAULT[_k] = (4, 2)
for _k in ("school", "hospital", "university", "civic", "government", "public", "college"):
    B_DEFAULT[_k] = (3, 2)
for _k in ("industrial", "warehouse", "garage", "garages", "service"):
    B_DEFAULT[_k] = (2, 3)


def bbox_from_center(lat, lon, size_m):
    dlat = size_m / 2 / 110540
    dlon = size_m / 2 / (111320 * math.cos(math.radians(lat)))
    return lat - dlat, lon - dlon, lat + dlat, lon + dlon


def fetch_overpass(s, w, n, e):
    b = f"{s},{w},{n},{e}"
    q = f"""[out:json][timeout:170];
(
  way["highway"]({b});
  way["building"]({b});
  way["natural"~"^(water|wood|grassland|scrub)$"]({b});
  way["waterway"]({b});
  way["landuse"~"^(grass|meadow|forest|recreation_ground|village_green|reservoir|basin)$"]({b});
  way["leisure"~"^(park|garden|pitch|playground)$"]({b});
  relation["type"="multipolygon"]["natural"~"^(water|wood)$"]({b});
  relation["type"="multipolygon"]["landuse"~"^(forest|grass|reservoir)$"]({b});
  relation["type"="multipolygon"]["leisure"="park"]({b});
  relation["type"="multipolygon"]["building"]({b});
  node["natural"="tree"]({b});
);
out geom;"""
    err = None
    for attempt in range(4):  # los servidores públicos se saturan a menudo (502/429/504): reintentar con espera
        for url in OVERPASS:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(),
                                         headers={"User-Agent": "osm2tiled/0.2"})
            try:
                with urllib.request.urlopen(req, timeout=180) as r:
                    data = json.load(r)
                if "remark" in data:  # Overpass avisa así de timeouts o límites: los datos vendrían incompletos
                    raise ValueError(data["remark"])
                return data
            except (urllib.error.URLError, TimeoutError, ValueError) as e:
                print(f"  {url} falló: {str(e)[:120]}")
                err = e
        time.sleep(10 * (attempt + 1))
    raise SystemExit(f"Ningún servidor Overpass respondió ({err}). Reintenta en un rato.")


def fetch_chunked(s, w, n, e, size_m, chunk_m=1000):
    """Descarga por bloques de ~1 km (zonas grandes tumban a Overpass) y une sin duplicados."""
    k = max(1, math.ceil(size_m / chunk_m))
    seen, elements = set(), []
    for a in range(k):
        for b in range(k):
            print(f"  bloque {a * k + b + 1}/{k * k}")
            part = fetch_overpass(s + (n - s) * a / k, w + (e - w) * b / k,
                                  s + (n - s) * (a + 1) / k, w + (e - w) * (b + 1) / k)
            for el in part.get("elements", []):
                if (el["type"], el["id"]) not in seen:
                    seen.add((el["type"], el["id"]))
                    elements.append(el)
    return {"elements": elements}


def classify(tags):
    """-> (categoria, es_area, ancho_m) o None."""
    if "building" in tags:
        return "edificio", True, 0
    hw = tags.get("highway")
    if hw:
        if hw in ("proposed", "construction") or tags.get("footway") == "sidewalk" \
                or tags.get("tunnel") in ("yes", "culvert", "building_passage"):
            return None  # el andén se genera solo; túneles no se ven en superficie
        if tags.get("area") == "yes":
            return ("peatonal" if hw in FOOT else "calle"), True, 0
        if hw in FOOT:
            return "peatonal", False, 2
        try:
            w = float((str(tags.get("width", "")).split() or [""])[0])
        except ValueError:
            w = ROAD_WIDTH_M.get(hw, 5)
        return "calle", False, w
    ww = tags.get("waterway")
    if ww in WATERWAY_WIDTH_M:
        return "agua", False, WATERWAY_WIDTH_M[ww]
    if tags.get("natural") == "water" or tags.get("landuse") in ("reservoir", "basin"):
        return "agua", True, 0
    kv = set(tags.items())
    if kv & FOREST:
        return "bosque", True, 0
    if kv & GREEN:
        return "pasto", True, 0
    return None


def shapes(osm):
    """-> ([(cat, es_area, ancho, [(lat,lon)...], tags, id)], [(lat,lon) arboles]), ordenado por (type,id)."""
    out, trees = [], []
    for el in sorted(osm.get("elements", []), key=lambda e: (e["type"], e.get("id", 0))):
        tags = el.get("tags", {})
        if el["type"] == "node":
            if tags.get("natural") == "tree":
                trees.append((el["lat"], el["lon"]))
            continue
        c = classify(tags)
        if not c:
            continue
        if el["type"] == "way" and "geometry" in el:
            out.append((*c, [(p["lat"], p["lon"]) for p in el["geometry"]], tags, el.get("id", 0)))
        elif el["type"] == "relation":
            # shortcut: solo anillos "outer" que ya vienen cerrados, sin huecos "inner"; unir trozos si hace falta.
            for m in el.get("members", []):
                g = m.get("geometry")
                if m.get("role") == "outer" and g and len(g) > 3 and g[0] == g[-1]:
                    out.append((c[0], True, 0, [(p["lat"], p["lon"]) for p in g], tags, el.get("id", 0)))
    return out, trees


def detect_rotation(segs, size_m):
    """segs: [(x1,y1,x2,y2)] en metros desde el centro. Histograma ponderado por longitud, plegado a [0,90)."""
    w, sa = [0.0] * 90, [0.0] * 90
    for x1, y1, x2, y2 in segs:
        if math.hypot((x1 + x2) / 2, (y1 + y2) / 2) > size_m * 0.75:
            continue
        L = math.hypot(x2 - x1, y2 - y1)
        a = math.degrees(math.atan2(y2 - y1, x2 - x1)) % 90
        b = int(a) % 90
        w[b] += L
        sa[b] += L * a
    sm = [w[i - 1] + w[i] + w[(i + 1) % 90] for i in range(90)]
    if max(sm) == 0:
        return 0.0
    i = sm.index(max(sm))
    tw = ta = 0.0
    for d in (-1, 0, 1):  # media de los ángulos reales de los 3 bins (con wrap) para no quedarse en el centro del bin
        b = (i + d) % 90
        off = -90 if i + d < 0 else 90 if i + d > 89 else 0
        tw += w[b]
        ta += sa[b] + off * w[b]
    return round(ta / tw, 2)


def rasterize_polygon(grid, n, pts, tile_m, value):
    """Rellena celdas cuyo centro cae dentro del polígono (scanline, par-impar)."""
    ys = [y for _, y in pts]
    j0, j1 = max(0, int(min(ys) / tile_m)), min(n - 1, int(max(ys) / tile_m))
    for j in range(j0, j1 + 1):
        yc = (j + 0.5) * tile_m
        xs = []
        for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
            if (y1 <= yc) != (y2 <= yc):
                xs.append(x1 + (yc - y1) * (x2 - x1) / (y2 - y1))
        xs.sort()
        for a, b in zip(xs[::2], xs[1::2]):
            for i in range(max(0, math.ceil(a / tile_m - 0.5)), min(n - 1, math.floor(b / tile_m - 0.5)) + 1):
                grid[j * n + i] = value


def rasterize_line(grid, n, pts, tile_m, r, value):
    """Marca celdas cuyo centro está a menos de r metros de la polilínea."""
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        dx, dy = x2 - x1, y2 - y1
        L2 = dx * dx + dy * dy or 1e-9
        for j in range(max(0, int((min(y1, y2) - r) / tile_m)), min(n - 1, int((max(y1, y2) + r) / tile_m)) + 1):
            for i in range(max(0, int((min(x1, x2) - r) / tile_m)), min(n - 1, int((max(x1, x2) + r) / tile_m)) + 1):
                px, py = (i + 0.5) * tile_m, (j + 0.5) * tile_m
                t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / L2))
                if math.hypot(px - x1 - t * dx, py - y1 - t * dy) <= r:
                    grid[j * n + i] = value


def nbrs(idx, n):
    i, j = idx % n, idx // n
    if i > 0: yield idx - 1
    if i < n - 1: yield idx + 1
    if j > 0: yield idx - n
    if j < n - 1: yield idx + n


def building_tile(tags, bid):
    """-> id de tile de edificio: 8 + style*8 + floors-1."""
    base, style = B_DEFAULT.get(tags.get("building"), (3, 3))
    floors = None
    try:
        floors = int(float(str(tags["building:levels"]).strip()))
    except (KeyError, ValueError):
        pass
    if floors is None:
        floors = base + (bid % 3 - 1)  # jitter determinista, solo sin building:levels
    return 8 + style * 8 + max(1, min(8, floors)) - 1


def sidewalks(G, B, n):
    """Andén en toda celda no calle/peatonal/agua 4-vecina de una calle; gana al edificio."""
    for idx in [k for k, v in enumerate(G) if v == ASPHALT]:
        for nb in nbrs(idx, n):
            if G[nb] not in (ASPHALT, CROSSWALK, PLAZA, WATER):
                G[nb] = SIDEWALK
                B[nb] = 0


def crosswalks(G, n):
    """Franjas de cebra: racha de calle (<=6 tiles) que une dos andenes en una fila/columna y está a <=2 celdas de un cruce.
    Cruce = celda de calle cuyas rachas horizontal y vertical miden ambas >6 (calles de <=6 de ancho no llegan a eso)."""
    def runs(horiz):
        out, hl = [], [0] * (n * n)
        for line in range(n):
            k = 0
            while k < n:
                if G[line * n + k if horiz else k * n + line] != ASPHALT:
                    k += 1
                    continue
                a = k
                while k < n and G[line * n + k if horiz else k * n + line] == ASPHALT:
                    k += 1
                out.append((line, a, k - 1))
                for q in range(a, k):
                    hl[line * n + q if horiz else q * n + line] = k - a
        return out, hl
    hr, hl = runs(True)
    vr, vl = runs(False)
    inter = [hl[k] > 6 and vl[k] > 6 for k in range(n * n)]
    todo = []
    for horiz, rr in ((True, hr), (False, vr)):
        at = (lambda line, k: line * n + k) if horiz else (lambda line, k: k * n + line)
        for line, a, b in rr:
            if b - a + 1 > 6 or a == 0 or b == n - 1 or G[at(line, a - 1)] != SIDEWALK or G[at(line, b + 1)] != SIDEWALK:
                continue
            for d in (-2, -1, 1, 2):  # filas/columnas vecinas (a lo largo de la calle que cruza) con un cruce
                l2 = line + d
                if 0 <= l2 < n and any(inter[at(l2, k)] for k in range(a, b + 1)):
                    todo.extend(at(line, k) for k in range(a, b + 1))
                    break
    for idx in todo:
        G[idx] = CROSSWALK


def fill_blocks(G, B, n):
    """Rellena manzanas (comp. 4-conexas de no calle/cebra/plaza/agua) que no tocan el borde y tienen >60% sin edificio."""
    seen = bytearray(n * n)
    count = 0
    for s in range(n * n):
        if seen[s] or G[s] in NOT_BLOCK:
            continue
        comp, seen[s], touch = [s], 1, False
        q = 0
        while q < len(comp):
            idx = comp[q]; q += 1
            i, j = idx % n, idx // n
            touch = touch or i in (0, n - 1) or j in (0, n - 1)
            for nb in nbrs(idx, n):
                if not seen[nb] and G[nb] not in NOT_BLOCK:
                    seen[nb] = 1
                    comp.append(nb)
        if touch:
            continue
        unbuilt = sum(1 for c in comp if not B[c])
        green = sum(1 for c in comp if G[c] in (GRASS, TREES))
        if unbuilt * 10 <= len(comp) * 6 or green * 2 > len(comp):  # shortcut: parques no se rellenan
            continue
        for c in comp:
            if G[c] != LOT or B[c]:
                continue
            if any(G[nb] in NOT_BLOCK for nb in nbrs(c, n)):
                G[c] = SIDEWALK  # anillo de 1 tile junto al borde de la manzana
                continue
            i, j = c % n, c // n
            h = (i * 73856093 ^ j * 19349663) & 0xFFFFFFFF
            h ^= h >> 13
            h = (h * 0x5BD1E995) & 0xFFFFFFFF
            h ^= h >> 15
            if h % 6:  # ~1 de cada 6 queda como lote
                B[c] = 8 + (h >> 8) % 3  # style 0, 1-3 pisos
        count += 1
    return count


def find_spawn(G, B, n):
    solid = lambda k: B[k] > 0 or G[k] == WATER
    best = None
    for idx in range(n * n):
        if G[idx] not in (ASPHALT, PLAZA) or solid(idx):
            continue
        i, j = idx % n, idx // n
        if i == 0 or j == 0 or i == n - 1 or j == n - 1 or any(solid(k) for k in nbrs(idx, n)):
            continue
        key = ((i + 0.5 - n / 2) ** 2 + (j + 0.5 - n / 2) ** 2, j, i)
        if best is None or key < best:
            best = key
    if best is None:
        raise ValueError("no hay celda de calle/plaza libre para el spawn")
    return best[2], best[1]


def tile_color(t):
    if t < 8:
        return GROUND_COLORS[t]
    f = 1 - 0.09 * ((t - 8) % 8)  # más pisos = más oscuro
    return tuple(int(c * f) for c in STYLE_COLORS[(t - 8) // 8])


def write_png(path, width, height, rows):
    """PNG RGB mínimo y determinista; rows = lista de bytes (3*width por fila)."""
    raw = b"".join(b"\x00" + r for r in rows)

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    Path(path).write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
                           + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def tiles_png(path):
    rows = []
    for y in range(160):
        rows.append(b"".join(bytes(tile_color((y // 32) * 8 + c)) * 32 for c in range(8)))
    write_png(path, 256, 160, rows)


def preview_png(path, G, B, n, px=2):
    pal = [bytes(tile_color(t)) * px for t in range(NTILES)]
    rows = []
    for j in range(n):
        r = b"".join(pal[B[j * n + i] or G[j * n + i]] for i in range(n))
        rows.extend([r] * px)
    write_png(path, n * px, n * px, rows)


def encode_layer(vals):
    return base64.b64encode(zlib.compress(struct.pack(f"<{len(vals)}I", *vals), 9)).decode()


def decode_layer(data, count):
    return list(struct.unpack(f"<{count}I", zlib.decompress(base64.b64decode(data))))


def build_map(osm, lat0, lon0, size_m, tile_m=3.0, rotate="auto", fill=False, name="map"):
    n = -(-math.ceil(size_m / tile_m) // 16) * 16
    half = n * tile_m / 2
    k = math.cos(math.radians(lat0))
    items, trees = shapes(osm)

    def raw(lat, lon):  # metros desde el centro, y hacia abajo
        return (lon - lon0) * k * 111320, (lat0 - lat) * 110540

    if rotate == "auto":
        segs = [(*raw(*a), *raw(*b)) for cat, area, _, ll, tags, _ in items
                if cat == "calle" and not area for a, b in zip(ll, ll[1:])]
        rot = detect_rotation(segs, size_m)
    else:
        rot = float(rotate)
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))

    def proj(lat, lon):  # rotar por -rot alrededor del centro; origen en la esquina superior izquierda
        x, y = raw(lat, lon)
        return x * c + y * s + half, -x * s + y * c + half

    G, B = [LOT] * (n * n), [0] * (n * n)
    paint = {"pasto": GRASS, "bosque": TREES, "agua": WATER, "peatonal": PLAZA, "calle": ASPHALT}
    prio = {"pasto": 0, "bosque": 1, "agua": 2, "peatonal": 3, "calle": 4}
    for cat, area, width, ll, tags, _ in sorted((i for i in items if i[0] != "edificio"), key=lambda i: prio[i[0]]):
        pts = [proj(*p) for p in ll]
        if area and len(pts) > 2:
            rasterize_polygon(G, n, pts, tile_m, paint[cat])
        elif len(pts) > 1:
            rasterize_line(G, n, pts, tile_m, max(width / 2, tile_m if cat == "calle" else tile_m / 2), paint[cat])
    for lat, lon in trees:
        x, y = proj(lat, lon)
        i, j = int(x / tile_m), int(y / tile_m)
        if 0 <= i < n and 0 <= j < n and G[j * n + i] in (LOT, GRASS):
            G[j * n + i] = TREES
    for cat, area, _, ll, tags, bid in items:
        if cat == "edificio" and len(ll) > 2:
            rasterize_polygon(B, n, [proj(*p) for p in ll], tile_m, building_tile(tags, bid))
    for idx in range(n * n):  # calle, plaza y agua ganan al edificio
        if B[idx] and G[idx] in (ASPHALT, PLAZA, WATER):
            B[idx] = 0
    sidewalks(G, B, n)
    crosswalks(G, n)
    filled = fill_blocks(G, B, n) if fill else 0
    for i in range(n):  # anillo exterior: edificios de 2 pisos, style 3
        for idx in (i, (n - 1) * n + i, i * n, i * n + n - 1):
            B[idx] = 8 + 3 * 8 + 1
    sc, sr = find_spawn(G, B, n)

    tpix = lambda x: x / tile_m
    vec_streets = []
    for cat, area, _, ll, tags, _ in items:
        if cat in ("calle", "peatonal") and not area and tags.get("name"):
            pts = [proj(*p) for p in ll]
            xs, ys = [q[0] for q in pts], [q[1] for q in pts]
            if max(xs) >= 0 and min(xs) < n * tile_m and max(ys) >= 0 and min(ys) < n * tile_m:  # bbox toca el mapa
                vec_streets.append({"name": tags["name"], "highway": tags.get("highway"),
                                    "pts": [[round(tpix(x), 2), round(tpix(y), 2)] for x, y in pts]})
    vec_trees = []
    for lat, lon in trees:
        x, y = proj(lat, lon)
        if 0 <= x < n * tile_m and 0 <= y < n * tile_m:
            vec_trees.append([round(tpix(x), 2), round(tpix(y), 2)])

    layer = lambda lid, nm, vals: {"id": lid, "name": nm, "type": "tilelayer", "x": 0, "y": 0, "width": n, "height": n,
                                   "opacity": 1, "visible": True, "encoding": "base64", "compression": "zlib",
                                   "data": encode_layer(vals)}
    tmj = {
        "type": "map", "version": "1.10", "tiledversion": "1.10.2", "orientation": "orthogonal",
        "renderorder": "right-down", "infinite": False, "width": n, "height": n, "tilewidth": 32, "tileheight": 32,
        "nextlayerid": 3, "nextobjectid": 1,
        "properties": [
            {"name": "fuente", "type": "string", "value": "© OpenStreetMap contributors (ODbL)"},
            {"name": "centro", "type": "string", "value": f"{lat0},{lon0}"},
            {"name": "metros_por_tile", "type": "float", "value": tile_m},
            {"name": "rotationDeg", "type": "float", "value": rot},
            {"name": "spawnCol", "type": "int", "value": sc}, {"name": "spawnRow", "type": "int", "value": sr},
            {"name": "filledBlocks", "type": "int", "value": filled}],
        "tilesets": [{"firstgid": 1, "source": f"{name}.tsj"}],
        "layers": [layer(1, "ground", [v + 1 for v in G]), layer(2, "buildings", [v + 1 if v else 0 for v in B])],
    }
    P = lambda nm, ty, v: {"name": nm, "type": ty, "value": v}
    tiles = [{"id": WATER, "properties": [P("solid", "bool", True)]}]
    for t in range(8, NTILES):
        tiles.append({"id": t, "properties": [P("floors", "int", (t - 8) % 8 + 1), P("style", "int", (t - 8) // 8),
                                              P("solid", "bool", True)]})
    tsj = {"type": "tileset", "version": "1.10", "tiledversion": "1.10.2", "name": name, "image": f"{name}_tiles.png",
           "imagewidth": 256, "imageheight": 160, "tilewidth": 32, "tileheight": 32, "columns": 8,
           "tilecount": NTILES, "margin": 0, "spacing": 0, "tiles": tiles}
    return {"tmj": tmj, "tsj": tsj, "G": G, "B": B, "n": n, "rotation": rot, "spawn": (sc, sr), "filled": filled,
            "vectors": {"streets": vec_streets, "trees": vec_trees}}


def self_check(tmj, tsj):
    """Sección 10 de la spec, sobre lo que realmente se escribirá (decodificando las capas)."""
    def fail(msg):
        raise ValueError("self-check falló: " + msg)
    n = tmj["width"]
    if n != tmj["height"] or n % 16 or tmj["tilewidth"] != 32 or tmj["tileheight"] != 32:
        fail("tamaño no múltiplo de 16 o tile distinto de 32")
    if [l["name"] for l in tmj["layers"]] != ["ground", "buildings"]:
        fail("las capas deben ser ground y buildings")
    g, b = (decode_layer(l["data"], n * n) for l in tmj["layers"])
    if any(not 1 <= v <= 8 for v in g):
        fail("ground con celdas vacías o gid fuera de rango")
    if any(v and not 9 <= v <= NTILES for v in b):
        fail("buildings con gid fuera de rango")
    for i in range(n):
        for c, r in ((i, 0), (i, n - 1), (0, i), (n - 1, i)):
            if not b[r * n + c]:
                fail(f"anillo exterior sin edificio en {c},{r}")
    tp = {t["id"]: {p["name"]: p["value"] for p in t["properties"]} for t in tsj["tiles"]}
    for t in range(8, NTILES):
        p = tp.get(t, {})
        if not (1 <= p.get("floors", 0) <= 8 and 0 <= p.get("style", -1) <= 3 and p.get("solid") is True):
            fail(f"tile {t} sin floors 1-8, style 0-3 y solid true")
    if tp.get(WATER, {}).get("solid") is not True:
        fail("agua sin solid true")
    props = {p["name"]: p["value"] for p in tmj["properties"]}
    sc, sr = props["spawnCol"], props["spawnRow"]
    for dc, dr in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
        k = (sr + dr) * n + sc + dc
        if b[k] or g[k] == WATER + 1:
            fail(f"spawn o vecino sólido en {sc + dc},{sr + dr}")
    if g[sr * n + sc] not in (ASPHALT + 1, PLAZA + 1):
        fail("el spawn no está en calle ni plaza")
    return g, b


def report(res, tmj_bytes):
    n, G, B = res["n"], res["G"], res["B"]
    print(f"Tamaño: {n}x{n} tiles (rotación {res['rotation']}°, manzanas rellenadas {res['filled']})")
    print("Ground: " + ", ".join(f"{nm} {100 * G.count(i) / len(G):.1f}%" for i, nm in enumerate(GROUND_NAMES)))
    print(f"Celdas de edificio: {sum(1 for v in B if v)}")
    hist = {}
    for v in B:
        if v:
            hist[(v - 8) % 8 + 1] = hist.get((v - 8) % 8 + 1, 0) + 1
    print("Pisos: " + ", ".join(f"{f}:{hist[f]}" for f in sorted(hist)))
    print(f"Spawn: {res['spawn']}  .tmj: {tmj_bytes} bytes")


def dumps(o):
    return json.dumps(o, separators=(",", ":"), ensure_ascii=False)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--center", required=True, help="lat,lon del centro")
    ap.add_argument("--size", type=float, default=300, help="lado de la zona en metros (default 300)")
    ap.add_argument("--tile-m", type=float, default=3, help="metros por tile (default 3)")
    ap.add_argument("--rotate", default="auto", help="auto o grados (default auto)")
    ap.add_argument("--fill-blocks", action="store_true", help="rellenar manzanas casi vacías con edificios bajos")
    ap.add_argument("--input", help="JSON de Overpass ya descargado (si no, se descarga)")
    ap.add_argument("--save-osm", help="guardar la respuesta de Overpass aquí")
    ap.add_argument("--out", default="mapa.tmj")
    a = ap.parse_args()

    lat0, lon0 = (float(v) for v in a.center.split(","))
    if not (-90 <= lat0 <= 90 and -180 <= lon0 <= 180) or a.size <= 0 or a.tile_m <= 0:
        ap.error("centro, tamaño o escala inválidos")
    if a.rotate != "auto":
        try:
            float(a.rotate)
        except ValueError:
            ap.error("--rotate debe ser auto o un número de grados")
    if a.input:
        osm = json.loads(Path(a.input).read_text(encoding="utf-8"))
    else:
        print("Descargando de Overpass…")
        side = math.ceil(a.size * math.sqrt(2))  # el mapa rotado necesita datos en las esquinas
        osm = fetch_chunked(*bbox_from_center(lat0, lon0, side), side)
        if a.save_osm:
            Path(a.save_osm).write_text(json.dumps(osm), encoding="utf-8")

    out = Path(a.out)
    res = build_map(osm, lat0, lon0, a.size, a.tile_m, a.rotate, a.fill_blocks, out.stem)
    self_check(res["tmj"], res["tsj"])
    data = dumps(res["tmj"]).encode("utf-8")
    out.write_bytes(data)
    out.with_suffix(".tsj").write_text(dumps(res["tsj"]), encoding="utf-8")
    out.with_name(out.stem + "_vectors.json").write_text(dumps(res["vectors"]), encoding="utf-8")
    tiles_png(out.with_name(out.stem + "_tiles.png"))
    preview_png(out.with_name(out.stem + "_preview.png"), res["G"], res["B"], res["n"])
    report(res, len(data))
    print(f"OK {out}")


if __name__ == "__main__":
    main()
