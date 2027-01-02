"""Makes src/keauhou.json, the real place the hub world stands on.

    pip install pyarrow shapely pillow
    python tools/build-map.py

Shapes: Overture Maps 2026-12-16 (OpenStreetMap and Microsoft buildings, ODbL).
Heights of the land: Terrain Tiles on AWS (USGS 3DEP in Hawaii).
The result is a derived database, so it is under the ODbL too. See README.md.
"""
import io, json, math, os, urllib.request
from concurrent.futures import ThreadPoolExecutor

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import shapely
from PIL import Image
from shapely.affinity import affine_transform
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box

RELEASE = '2026-12-16.0'
# Middle of the map. The shops lie a little south of it, the cinema to the north.
LAT, LON = 19.5709 + 40 / 110650, -155.9621
HALF = 270
GRID = 6  # meters between heights

PER_LON = math.cos(math.radians(LAT)) * 111320
PER_LAT = 110650
# x east, z south
TO_METERS = [PER_LON, 0, 0, -PER_LAT, -LON * PER_LON, LAT * PER_LAT]
AREA = box(-HALF, -HALF, HALF, HALF)

# GUESS: widths by road class, and heights where the data has none
ROAD_WIDTH = {'primary': 12, 'tertiary': 11, 'residential': 8, 'unclassified': 8, 'service': 6}
PATHS = {'footway', 'path', 'steps', 'pedestrian'}
SHOP_HEIGHT, HOME_HEIGHT = 6.5, 6.5


def fetch(theme, kind):
    ca = os.environ.get('SSL_CERT_FILE')
    s3 = fs.S3FileSystem(
        anonymous=True, region='us-west-2',
        proxy_options=os.environ.get('HTTPS_PROXY'), **({'tls_ca_file_path': ca} if ca else {}))
    d = ds.dataset(f'overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={kind}/',
                   filesystem=s3, format='parquet')
    w, h = HALF / PER_LON, HALF / PER_LAT
    f = lambda k: pc.field('bbox', k)
    rows = d.to_table(filter=(f('xmin') < LON + w) & (f('xmax') > LON - w)
                      & (f('ymin') < LAT + h) & (f('ymax') > LAT - h)).to_pylist()
    for r in rows:
        r['shape'] = affine_transform(shapely.from_wkb(r['geometry']), TO_METERS)
        r['osm'] = r['sources'][0]['dataset'] == 'OpenStreetMap'
    return rows


def polygons(shape):
    shape = shapely.make_valid(shape).intersection(AREA)
    return [p for p in getattr(shape, 'geoms', [shape]) if isinstance(p, Polygon) and p.area > 4]


def lines(shape):
    shape = shape.intersection(AREA.buffer(20))
    return [l for l in getattr(shape, 'geoms', [shape]) if isinstance(l, LineString)]


def flat(points):
    return [round(v, 1) for p in points for v in p[:2]]


class Land:
    """Height above the sea, read from 256 pixel tiles."""
    Z = 15

    def __init__(self):
        self.tiles = {}

    def pixel(self, px, py):
        key = (px // 256, py // 256)
        if key not in self.tiles:
            url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{self.Z}/{key[0]}/{key[1]}.png'
            self.tiles[key] = Image.open(io.BytesIO(urllib.request.urlopen(url).read())).convert('RGB').load()
        r, g, b = self.tiles[key][px % 256, py % 256]
        return r * 256 + g + b / 256 - 32768

    def at(self, x, z):
        size = 256 * 2 ** self.Z
        lat = math.radians(LAT - z / PER_LAT)
        fx = (LON + x / PER_LON + 180) / 360 * size - 0.5
        fy = (1 - math.asinh(math.tan(lat)) / math.pi) / 2 * size - 0.5
        ix, iy = math.floor(fx), math.floor(fy)
        u, v = fx - ix, fy - iy
        p = self.pixel
        return ((p(ix, iy) * (1 - u) + p(ix + 1, iy) * u) * (1 - v)
                + (p(ix, iy + 1) * (1 - u) + p(ix + 1, iy + 1) * u) * v)


def main():
    with ThreadPoolExecutor() as pool:
        get = lambda *a: pool.submit(fetch, *a)
        jobs = [get('buildings', 'building'), get('transportation', 'segment'), get('base', 'land_use'),
                get('base', 'infrastructure'), get('base', 'land'), get('base', 'water')]
        found, segments, uses, infra, land, water = [j.result() for j in jobs]

    areas = []
    for r in uses + infra + water:
        kind = {'golf': 'golf', 'transit': 'lot', 'recreation': 'green', 'residential': 'homes'}.get(r['subtype'])
        if r['class'] == 'retail': kind = 'shops'
        if r['class'] in ('bunker', 'rough'): kind = None
        if r['class'] == 'swimming_pool': kind = 'pool'
        if r['subtype'] == 'transit' and r['class'] != 'parking': kind = None
        if kind and r['osm']:
            areas += [(kind, p) for p in polygons(r['shape'])]
    shops = shapely.union_all([p for k, p in areas if k == 'shops'])

    buildings = []
    for r in found:
        for p in polygons(r['shape']):
            p = p.simplify(0.3)
            kind = ('canopy' if r['class'] == 'roof'
                    else 'shop' if p.centroid.within(shops) else 'home')
            height = r['height'] or (SHOP_HEIGHT if kind == 'shop' else HOME_HEIGHT)
            buildings.append({'kind': kind, 'shape': p, 'height': max(4.0, height), 'known': bool(r['height'])})

    # Buildings stand on level ground, and the small shops share one plaza (GUESS)
    elevation = Land()
    plaza = box(-45, 0, 80, 120)
    solid = [b for b in buildings if b['kind'] != 'canopy']
    groups = [[b for b in solid if b['kind'] == 'shop' and b['shape'].within(plaza)]]
    groups += [[b] for b in solid if b not in groups[0]]
    pads = []
    for group in groups:
        ground = shapely.union_all([b['shape'] for b in group])
        west, north, east, south = ground.bounds
        inside = sorted(elevation.at(x, z) for x in range(int(west), int(east) + 1, 4)
                        for z in range(int(north), int(south) + 1, 4) if ground.distance(Point(x, z)) < 3)
        # The lots lie on the downhill side, so cut into the hill more than fill
        level = inside[len(inside) // 4]
        pads.append((ground.convex_hull if len(group) > 1 else ground, level))
        for b in group: b['level'] = level

    n = HALF * 2 // GRID + 1
    heights = []
    for row in range(n):
        for col in range(n):
            x, z = col * GRID - HALF, row * GRID - HALF
            h = elevation.at(x, z)
            near = [(max(0, min(1, 1 - (shape.distance(Point(x, z)) - GRID * 1.5) / 16)), level)
                    for shape, level in pads]
            near = [(w, level) for w, level in near if w > 0]
            if near:
                top = max(w for w, _ in near)
                h += (sum(w * w * l for w, l in near) / sum(w * w for w, _ in near) - h) * top
            heights.append(round(h, 2))

    roads = []
    for r in segments:
        kind = 'path' if r['class'] in PATHS else 'aisle' if r['class'] == 'service' else 'road'
        if not r['osm'] or (kind != 'path' and r['class'] not in ROAD_WIDTH): continue
        width = 2 if kind == 'path' else ROAD_WIDTH[r['class']]
        name = ((r.get('names') or {}).get('primary'))
        roads += [{'kind': kind, 'width': width, 'points': flat(l.coords), **({'name': name} if name else {})}
                  for l in lines(r['shape'])]

    out = {
        'credit': '© OpenStreetMap contributors, Microsoft, Overture Maps Foundation (ODbL). Land heights: USGS.',
        'half': HALF,
        'grid': GRID,
        'heights': heights,
        'buildings': [{'kind': b['kind'], 'height': round(b['height'], 1), 'known': b['known'],
                       'level': round(b.get('level', elevation.at(b['shape'].centroid.x, b['shape'].centroid.y)), 2),
                       'points': flat(b['shape'].exterior.coords[:-1])} for b in buildings],
        'areas': [{'kind': k, 'points': flat(p.exterior.coords[:-1])} for k, p in areas],
        'roads': roads,
        'trees': [flat([r['shape'].coords[0]]) for r in land
                  if r['class'] == 'tree' and r['osm'] and r['shape'].within(AREA)],
    }
    path = os.path.join(os.path.dirname(__file__), '..', 'src', 'keauhou.json')
    with open(path, 'w') as f:
        f.write('{\n' + ',\n'.join(f'{json.dumps(k)}: {json.dumps(v, ensure_ascii=False, separators=(",", ":"))}'
                                   for k, v in out.items()) + '\n}\n')
    print({k: len(v) for k, v in out.items() if isinstance(v, list)}, os.path.getsize(path))


main()
