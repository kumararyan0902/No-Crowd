import argparse
import json
import math
import re
import sys
import time
import urllib.parse
import urllib.request
from difflib import SequenceMatcher
from pathlib import Path

import osmium
import shapely

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

parser = argparse.ArgumentParser()
parser.add_argument("pbf")
parser.add_argument("district", nargs="?", default="Puri")
parser.add_argument("--out-dir", type=Path, default=None)
args = parser.parse_args()
pbf = args.pbf
district = args.district
out_dir = args.out_dir
here = Path(__file__).parent
TOP = 5
STOP_WORDS = {"shree", "shri", "sri", "temple", "mandir", "the", district.lower()}
TYPES = [
    ("attraction", r"caves?|zoo|zoological (?:garden|park)"),
    ("worship", r"temple|shrine|mosque|church|monastery|matha|gurdwara"),
    ("beach", r"beach"),
    ("museum", r"museum"),
    ("market", r"market|bazaar"),
    ("attraction", r"lake|lagoon|island|fort|monument|archaeological site|tourist attraction|zoo|sanctuary|waterfall|heritage"),
]
wkb = osmium.geom.WKBFactory()
overrides_file = here / "overrides.json"
overrides = json.loads(overrides_file.read_text(encoding="utf-8")).get(district, {}) if overrides_file.exists() else {}
wanted = {a["osm"] for a in overrides.get("add", []) if a.get("osm")}


def find_boundary():
    found = []
    for o in osmium.FileProcessor(pbf).with_areas().with_filter(osmium.filter.KeyFilter("boundary")):
        t = o.tags
        if not o.is_area() or t.get("boundary") != "administrative" or t.get("admin_level") != "5":
            continue
        names = [(n or "").lower().replace(" district", "") for n in (t.get("name:en"), t.get("name"))]
        if district.lower() in names:
            found.append((shapely.from_wkb(wkb.create_multipolygon(o)), t.get("wikidata")))
    if len(found) != 1 or not found[0][1]:
        sys.exit(f"Need exactly 1 boundary with a wikidata id for {district}, got {[q for _, q in found]}")
    shapely.prepare(found[0][0])
    return found[0]


def osm_type(tags):
    if tags.get("amenity") == "place_of_worship":
        return "worship"
    if tags.get("natural") == "beach":
        return "beach"
    name = tags.get("name:en") or tags.get("name") or ""
    if (tags.get("amenity") == "marketplace" or tags.get("shop") == "mall"
            or (tags.get("landuse") in ("retail", "commercial")
                and re.search(r"\b(market|bazaa?r|haa?t|hatt)\b", name, re.I))):
        return "market"
    if tags.get("aeroway") == "aerodrome":
        return "airport"
    if tags.get("railway") in ("station", "halt"):
        return "station"
    if tags.get("amenity") == "bus_station":
        return "bus_station"
    if tags.get("tourism") == "museum":
        return "museum"
    if tags.get("tourism") in ("attraction", "zoo", "viewpoint", "theme_park"):
        return "attraction"
    return None


containers = []
def read_osm(boundary):
    places, by_id = [], {}
    reader = osmium.FileProcessor(pbf).with_areas().with_filter(osmium.filter.KeyFilter("tourism", "natural", "amenity", "place", "shop", "landuse", "railway", "aeroway", "highway", "junction"))
    for o in reader:
        if o.is_node():
            key = f"node/{o.id}"
        elif o.is_area():
            key = f"{'way' if o.from_way() else 'relation'}/{o.orig_id()}"
        elif o.is_way() and (not o.is_closed() or f"way/{o.id}" in wanted):
            key = f"way/{o.id}"
        else:
            continue
        kind = None if (o.is_way() and o.is_closed()) else osm_type(o.tags)
        name = o.tags.get("name:en") or o.tags.get("name")
        if key not in wanted and not (kind and name):
            continue
        try:
            if o.is_node():
                point = shapely.Point(o.location.lon, o.location.lat)
            elif o.is_area():
                point = shapely.from_wkb(wkb.create_multipolygon(o)).representative_point()
            else:
                point = shapely.MultiPoint([(n.lon, n.lat) for n in o.nodes if n.location.valid()]).centroid
        except RuntimeError:
            continue
        if point.is_empty or not boundary.covers(point):
            continue
        if key in wanted and (o.is_area() or key not in by_id):
            by_id[key] = (point.y, point.x)
        if kind and name:
            places.append({"name": name, "type": kind, "lat": point.y, "lon": point.x,
                           "wikidata": o.tags.get("wikidata"), "sitelinks": 0,
                           "source": "osm", "detail": len(o.tags)})
            if o.is_area() and (o.tags.get("tourism") in ("zoo", "theme_park", "attraction", "museum") or o.tags.get("amenity") == "place_of_worship"):
                containers.append((places[-1], shapely.from_wkb(wkb.create_multipolygon(o))))
    return places, by_id


def fetch_wikidata(qid):
    query = f"""
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?item ?name ?coord ?links ?typeName WHERE {{
  ?item wdt:P131+ wd:{qid} ; wdt:P625 ?coord ; wikibase:sitelinks ?links ; wdt:P31 ?type .
  ?item rdfs:label ?name . FILTER(LANG(?name) = "en")
  ?type rdfs:label ?typeName . FILTER(LANG(?typeName) = "en")
}}"""
    url = "https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": query, "format": "json"})
    request = urllib.request.Request(url, headers={"User-Agent": "NoCrowd-student-project/0.1 (district places script)"})
    for attempt in (1, 2, 3):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                return json.load(response)["results"]["bindings"]
        except Exception as error:
            print(f"Wikidata attempt {attempt} failed: {error}")
            time.sleep(30 * attempt)
    sys.exit("Wikidata could not be reached")


def wikidata_places(rows, boundary):
    items = {}
    for row in rows:
        qid = row["item"]["value"].rsplit("/", 1)[-1]
        lon, lat = map(float, re.findall(r"-?\d+(?:\.\d+)?", row["coord"]["value"])[:2])
        item = items.setdefault(qid, {"name": row["name"]["value"], "lat": lat, "lon": lon, "wikidata": qid,
                                      "sitelinks": int(row["links"]["value"]), "types": set()})
        item["types"].add(row["typeName"]["value"].lower())
    result = []
    for item in items.values():
        text = " | ".join(item.pop("types"))
        item["type"] = next((k for k, p in TYPES if re.search(rf"\b({p})\b", text)), None)
        if boundary.covers(shapely.Point(item["lon"], item["lat"])):
            result.append(item)
    return result


def clean(name):
    words = re.findall(r"\w+", name.lower())
    return " ".join(w for w in words if w not in STOP_WORDS) or " ".join(words)


def similar(a, b):
    return SequenceMatcher(None, clean(a), clean(b)).ratio()


def metres(a, b):
    x = (a["lon"] - b["lon"]) * math.cos(math.radians(a["lat"]))
    return math.hypot(x, a["lat"] - b["lat"]) * 111_320


def same_place(a, b, radius, score):
    return metres(a, b) <= radius and similar(a["name"], b["name"]) >= score


boundary, qid = find_boundary()
print(f"Boundary found for {district} ({qid})")
osm, by_id = read_osm(boundary)
wiki = wikidata_places(fetch_wikidata(qid), boundary)
print(f"Candidates: {len(osm)} from map, {len(wiki)} from Wikidata")

matched = 0
for item in sorted(wiki, key=lambda i: -i["sitelinks"]):
    options = [p for p in osm if p["wikidata"] == item["wikidata"]] or [p for p in osm if same_place(p, item, 1000, 0.8)]
    if options:
        best = max(options, key=lambda p: (similar(p["name"], item["name"]), -metres(p, item)))
        best["sitelinks"] = max(best["sitelinks"], item["sitelinks"])
        best["wikidata"] = item["wikidata"]
        best["source"] = "osm+wikidata"
        matched += 1
    elif item["type"]:
        osm.append({**item, "source": "wikidata", "detail": 0})
print(f"Matched {matched} Wikidata items to map places")

known = {i["wikidata"] for i in wiki}
missing = sorted({p["wikidata"] for p in osm if p["wikidata"] not in known and re.fullmatch(r"Q\d+", p["wikidata"] or "")})
if missing:
    values = " ".join(f"<http://www.wikidata.org/entity/{q}>" for q in missing)
    query = f"SELECT ?item ?links WHERE {{ VALUES ?item {{ {values} }} ?item <http://wikiba.se/ontology#sitelinks> ?links . }}"
    request = urllib.request.Request("https://query.wikidata.org/sparql",
                                     data=urllib.parse.urlencode({"query": query, "format": "json"}).encode(),
                                     headers={"User-Agent": "NoCrowd-student-project/0.1 (district places script)"})
    with urllib.request.urlopen(request, timeout=90) as response:
        links = {r["item"]["value"].rsplit("/", 1)[-1]: int(r["links"]["value"]) for r in json.load(response)["results"]["bindings"]}
    for p in osm:
        if p["wikidata"] in links:
            p["sitelinks"], p["source"] = links[p["wikidata"]], "osm+wikidata"
    print(f"Looked up {len(missing)} extra map items, found {len(links)}")

osm = [p for p in osm if p["name"] not in set(overrides.get("hide", []))]
# One venue, one dot: swallow sights that sit inside a bigger venue's outline
absorbed = []
for parent, shape in sorted(containers, key=lambda c: -c[1].area):
    km2 = shape.area * 111.32 ** 2 * math.cos(math.radians(parent["lat"]))
    if km2 > 10 or not any(parent is p for p in osm):
        continue
    shapely.prepare(shape)
    inside = [p for p in osm if p is not parent and p["type"] not in ("market", "station", "bus_station", "airport")
              and p["sitelinks"] <= parent["sitelinks"]
              and not (p["type"] == parent["type"] == "museum" and p["sitelinks"] > 0)
              and shape.covers(shapely.Point(p["lon"], p["lat"]))]
    if inside:
        print(f"Merged into {parent['name']}: {', '.join(p['name'] for p in inside)}")
        absorbed += inside
        osm = [p for p in osm if not any(p is a for a in inside)]

ranked = sorted(osm, key=lambda p: (-p["sitelinks"], -p["detail"], p["name"]))
unique = []
for place in ranked:
    if not any(u["type"] == place["type"] and same_place(u, place, 300, 0.8) for u in unique):
        unique.append(place)

hidden = set(overrides.get("hide", []))
final, counts = [], {}
for place in unique:
    if place["name"] in hidden or counts.get(place["type"], 0) >= TOP:
        continue
    counts[place["type"]] = counts.get(place["type"], 0) + 1
    final.append(place)

for extra in overrides.get("add", []):
    if extra.get("lat") is not None and extra.get("lng") is not None:
        lat, lon = float(extra["lat"]), float(extra["lng"])
        if not boundary.covers(shapely.Point(lon, lat)):
            print(f"Warning: override outside {district} boundary: {extra['name']} ({lat}, {lon})")
    elif extra.get("osm") in by_id:
        lat, lon = by_id[extra["osm"]]
    else:
        print(f"Override skipped, id not found in district: {extra['name']} ({extra.get('osm')})")
        continue
    place = {"name": extra["name"], "type": extra["type"], "lat": lat, "lon": lon,
             "wikidata": None, "sitelinks": 0, "source": "override"}
    if "popularity" in extra:
        place["popularity"] = int(extra["popularity"])
    if extra.get("note"):
        place["note"] = extra["note"]
    final = [p for p in final if not same_place(p, place, 300, 0.8)] + [place]

renames = overrides.get("rename", {})
for place in final:
    place.pop("detail", None)
    place["name"] = renames.get(place["name"], place["name"])
    place["lat"], place["lon"] = round(place["lat"], 7), round(place["lon"], 7)
final.sort(key=lambda p: (p["type"], -p["sitelinks"], p["name"]))

for p in final:
    print(f"{p['type']:11} {p['sitelinks']:3} {p['source']:13} {p['name']}")
print(f"{len(final)} places")
out = (out_dir / "output" if out_dir else here / "output") / f"places-{district}-ranked.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(final, indent=2, ensure_ascii=False), encoding="utf-8")
print(f"Saved {out}")

# App export: never overwrites existing district files
public = out_dir / "data" if out_dir else here.parent / "public" / "data"
places_file = public / f"{district.lower()}-places.json"
popularity_file = public / "popularity" / f"{district.lower()}.json"
if places_file.exists() or popularity_file.exists():
    print(f"App files for {district} already exist, left untouched")
else:
    def app_type(p):
        return "place_of_worship" if p["type"] == "worship" else p["type"]

    def popularity(p):
        if "popularity" in p:
            return p["popularity"]
        if p["sitelinks"] >= 10:
            return 3
        if p["type"] in ("station", "bus_station", "airport"):
            return 2
        return 2 if p["sitelinks"] > 0 or p["source"] == "override" else 1

    extras = [p for p in final if p["source"] == "override"]
    listed = {(p["name"], p["type"]) for p in final}
    rest = [p for p in unique if (p["name"], p["type"]) not in listed and p["name"] not in hidden
            and not any(same_place(p, e, 300, 0.8) for e in extras)]
    places = [{"lat": round(p["lat"], 7), "lng": round(p["lon"], 7), "type": app_type(p),
               "name": p["name"], "name_en": None} for p in final + rest]
    entries = [{"name": p["name"], "type": app_type(p), "lat": p["lat"], "lng": p["lon"],
                "popularity": popularity(p)} for p in final]
    popularity_file.parent.mkdir(parents=True, exist_ok=True)
    places_file.write_text(json.dumps(places, indent=2, ensure_ascii=False), encoding="utf-8")
    popularity_file.write_text(json.dumps(entries, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"App export: {len(places)} places, {len(entries)} with popularity")
