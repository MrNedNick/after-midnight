"""Extract a compact model around the Vltava. Run from the repository root."""
import sys, random, json, re
from math import hypot
import osmium as osm
import numpy as np
from shapely import wkb
from shapely.ops import transform
from shapely.geometry import box
from mapbox_earcut import triangulate_float64

def xy(lon,lat):
    return round((lon-14.4200)*71445),round((50.0793-lat)*-111230)

random.seed(22)
data = dict(blocks=[],roads=[],water=[],green=[])
factory = osm.geom.WKBFactory()
extent = box(-12500,-10500,12500,10500)

def surface(poly,store):
    if poly.geom_type != 'Polygon':
        for part in getattr(poly,'geoms',[]): surface(part, store)
        return
    if store is data['green'] and (poly.area < 6000 or poly.distance(box(-4500,-4500,4500,4500)) > 0): return
    points,ends=[],[]
    for ring in [poly.exterior,*poly.interiors]:
        points.extend(list(ring.coords)[:-1])
        ends.append(len(points))
    if len(points)<3: return
    idx=triangulate_float64(np.array(points,dtype=float),np.array(ends,dtype=np.uint32))
    store.append([[round(n) for p in points for n in p],idx.tolist()])

class City(osm.SimpleHandler):
    def area(self,a):
        t=a.tags
        water=t.get('natural')=='water' or t.get('waterway')=='riverbank'
        green=t.get('leisure') in ('park','garden') or t.get('landuse') in ('forest','grass') or t.get('natural')=='wood'
        if not (water or green):return
        try: poly=wkb.loads(factory.create_multipolygon(a),hex=True)
        except RuntimeError: return
        if not poly.intersects(box(14.24,49.97,14.61,50.18)):return
        surface(transform(xy,poly).buffer(0).intersection(extent).simplify(3 if water else 8),data['water' if water else 'green'])

    def way(self,w):
        t=w.tags
        road=t.get('highway')
        building='building' in t and w.is_closed() and t.get('building') not in ('shed','garage','garages','roof','no')
        major=road in ('trunk','motorway','primary','secondary','tertiary')
        bridge=road and t.get('bridge') in ('yes','viaduct')
        if not (building or major or bridge or road in ('residential','living_street','unclassified','pedestrian')):return
        if len(w.nodes)<2 or not w.nodes[0].location.valid():return
        x,y=xy(w.nodes[0].lon,w.nodes[0].lat)
        r=hypot(x,y)
        if r>(3050 if building else 14200 if major or bridge else 4800):return
        pts=[]
        for n in w.nodes:
            if not n.location.valid():return
            p=xy(n.lon,n.lat)
            if not pts or pts[-1]!=p:pts.append(p)
        if len(pts)<2:return
        if building:
            from shapely.geometry import Polygon
            if len(pts)<4:return
            poly=Polygon(pts).simplify(1.15 if r<1700 else 2.8)
            if poly.area < (48 if r<1700 else 130) or not poly.is_valid:return
            pts=list(poly.exterior.coords)[:-1]
            raw=re.match(r'[0-9.]+',t.get('height',''))
            levels=re.match(r'[0-9.]+',t.get('building:levels',''))
            h=random.randint(12,24)
            try:
                if raw:h=float(raw.group())
                elif levels:h=float(levels.group())*3.4+3
            except ValueError:pass
            idx=triangulate_float64(np.array(pts,dtype=float),np.array([len(pts)],dtype=np.uint32))
            data['blocks'].append([max(3,min(92,round(h))),[round(n) for p in pts for n in p],idx.tolist()])
        else:
            data['roads'].append([3 if bridge else 2 if major else 1,[n for p in pts for n in p]])

City().apply_file(sys.argv[1],locations=True,idx='flex_mem')
print({k:len(v) for k,v in data.items()})
with open('public/data/prague.json','w') as f:json.dump(data,f,separators=(',',':'))
