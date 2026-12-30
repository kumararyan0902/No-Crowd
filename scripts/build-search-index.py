"""Build lazy-loaded static search index files under public/data/search/.

Reads:
  - D:\\Projects\\osm-data\\india-latest.osm.pbf   (place=city/town nodes + city areas)
  - D:\\Projects\\osm-data\\cache\\india-extract.pkl.gz (original unsimplified district polygons)
  - public/data/index.json
  - public/data/{stateSlug}/{districtSlug}-places.json
  - public/data/popularity/{stateSlug}/{districtSlug}.json

Writes (all district identifiers use composite "{stateSlug}/{districtSlug}" keys):
  - public/data/search/districts.json
  - public/data/search/cities.json
  - public/data/search/places-{letter}.json   (a-z and other)
  - public/data/search/metros.json

Usage:
  D:\\Projects\\osm-data\\venv\\Scripts\\python.exe scripts\\build-search-index.py
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import os
import pickle
import re
import sys
import time
import unicodedata
from collections import defaultdict
from pathlib import Path

import osmium
import shapely
from shapely import STRtree, make_valid, wkb
from shapely.geometry import Point

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent
PUBLIC_DATA = REPO_ROOT / "public" / "data"
SEARCH_DIR = PUBLIC_DATA / "search"
INDEX_FILE = PUBLIC_DATA / "index.json"
DEFAULT_PBF = Path(r"D:\Projects\osm-data\india-latest.osm.pbf")
DEFAULT_CACHE = Path(r"D:\Projects\osm-data\cache\india-extract.pkl.gz")

# Mirrors src/data/districtAliases.js HIDDEN_DISTRICT_KEYS.
HIDDEN_DISTRICT_KEYS: frozenset[str] = frozenset(
    {
        "kerala/alamkode-grama-panchayath-malappuram",
        "uttar-pradesh/security-men-path-way",
    }
)

# Verified additional place alternative names keyed by (districtKey, placeKey).
# Places are bucketed by the first letter of their primary name AND each altName.
PLACE_ALT_NAMES: dict[tuple[str, str], list[str]] = {
    ("maharashtra/mumbai-suburban", "19.15820,72.89036"): [
        "Film City",
        "Film City Mumbai",
    ],
}

# Verified Kolkata metropolitan area districts (survives index rebuilds even though
# OSM's Kolkata place=city polygon covers only the central district).
KOLKATA_METRO_DISTRICTS: list[str] = [
    "west-bengal/kolkata",
    "west-bengal/howrah",
    "west-bengal/north-24-parganas",
    "west-bengal/south-24-parganas",
]

# Verified alternative spellings keyed by "{stateSlug}/{districtSlug}".
# Includes all entries from src/data/districtAliases.js plus common former/English spellings.
DISTRICT_ALT_NAMES: dict[str, list[str]] = {
    "odisha/khordha": ["Bhubaneswar", "BBSR", "Khurda"],
    "karnataka/bengaluru-urban": ["Bangalore", "Bengaluru", "Bangalore Urban"],
    "goa/north-goa": ["Panjim", "Panaji"],
    "assam/kamrup-metropolitan": ["Guwahati", "Gauhati"],
    "maharashtra/mumbai-city": ["Bombay", "Mumbai"],
    "maharashtra/mumbai-suburban": ["Bombay", "Mumbai"],
    "odisha/subarnapur": ["Sonepur"],
    "odisha/debagarh": ["Deogarh"],
    "west-bengal/kolkata": ["Calcutta"],
    "tamil-nadu/chennai": ["Madras"],
    "kerala/thiruvananthapuram": ["Trivandrum"],
    "kerala/ernakulam": ["Cochin", "Kochi"],
    "uttar-pradesh/varanasi": ["Banaras", "Benares", "Kashi"],
    "uttar-pradesh/prayagraj": ["Allahabad"],
    "gujarat/vadodara": ["Baroda"],
    "maharashtra/pune": ["Poona"],
    "andhra-pradesh/visakhapatnam": ["Vizag", "Waltair"],
    "karnataka/mysuru": ["Mysore"],
    "karnataka/dakshina-kannada": ["Mangalore", "Mangaluru"],
    "karnataka/kodagu": ["Coorg"],
    "himachal-pradesh/shimla": ["Simla"],
    "haryana/gurugram": ["Gurgaon"],
    "tamil-nadu/nilgiris": ["Ooty", "Udhagamandalam"],
    "west-bengal/paschim-bardhaman": ["West Bardhaman", "Burdwan", "Paschim Burdwan"],
    "west-bengal/purba-bardhaman": ["East Bardhaman", "Burdwan", "Purba Burdwan"],
    "uttar-pradesh/kanpur-nagar": ["Cawnpore", "Kanpur"],
    "tamil-nadu/thoothukudi": ["Tuticorin"],
    "maharashtra/chhatrapati-sambhajinagar": ["Aurangabad"],
    "maharashtra/ahilyanagar": ["Ahmednagar"],
    "karnataka/belagavi": ["Belgaum"],
    "karnataka/kalaburagi": ["Gulbarga"],
    "karnataka/shivamogga": ["Shimoga"],
    "karnataka/ballari": ["Bellary"],
    "karnataka/tumakuru": ["Tumkur"],
    "karnataka/vijayapura": ["Bijapur"],
    "karnataka/hubballi-dharwad": ["Hubli"],
    "odisha/baleshwar": ["Balasore"],
    "odisha/balangir": ["Bolangir"],
    "odisha/kendujhar": ["Keonjhar"],
    "odisha/nabarangpur": ["Nowrangpur"],
    "odisha/jagatsinghapur": ["Jagatsinghpur"],
    "west-bengal/cooch-behar": ["Koch Bihar"],
    "west-bengal/hooghly": ["Hugli"],
    "west-bengal/howrah": ["Haora"],
    "west-bengal/maldah": ["Malda"],
    "west-bengal/purulia": ["Puruliya"],
    "maharashtra/nashik": ["Nasik"],
    "gujarat/kachchh": ["Kutch"],
    "tamil-nadu/tiruchirappalli": ["Trichy", "Trichinopoly"],
    "kerala/kozhikode": ["Calicut"],
    "kerala/thrissur": ["Trichur"],
    "kerala/alappuzha": ["Alleppey"],
    "kerala/kollam": ["Quilon"],
    "kerala/kannur": ["Cannanore"],
    "kerala/palakkad": ["Palghat"],
    "uttar-pradesh/ayodhya": ["Faizabad"],
    "karnataka/bengaluru-north": ["Bengaluru Rural", "Bangalore Rural"],
    "karnataka/bengaluru-south": ["Ramanagara", "Bangalore South"],
    "telangana/hyderabad": ["Secunderabad"],
    "rajasthan/udaipur": ["Mewar"],
    "madhya-pradesh/narmadapuram": ["Hoshangabad"],
    "madhya-pradesh/indore": [],
    "punjab/s-a-s-nagar": ["Mohali", "Sahibzada Ajit Singh Nagar"],
    "punjab/sahibzada-ajit-singh-nagar": ["Mohali", "SAS Nagar"],
}


def atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def normalize_text(value: str) -> str:
    s = unicodedata.normalize("NFKD", str(value or ""))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower()
    s = re.sub(r"\s+", " ", s).strip()
    return s


def dedup_alt_names(primary: str, candidates: list[str]) -> list[str]:
    seen = {normalize_text(primary)}
    out: list[str] = []
    for raw in candidates:
        text = str(raw or "").strip()
        if not text:
            continue
        norm = normalize_text(text)
        if not norm or norm in seen:
            continue
        seen.add(norm)
        out.append(text)
    return out


def parse_population(raw: str | None) -> int:
    if not raw:
        return 0
    cleaned = re.sub(r"[^0-9]", "", str(raw).split(";")[0])
    if not cleaned:
        return 0
    try:
        return int(cleaned)
    except ValueError:
        return 0


def city_popularity_score(kind: str, population: int) -> int:
    if population >= 5_000_000:
        return 98
    if population >= 1_000_000:
        return 92
    if population >= 500_000:
        return 84
    if population >= 100_000:
        return 74
    if kind == "city":
        return 62
    if population >= 50_000:
        return 50
    if population >= 20_000:
        return 40
    return 32


def place_bucket(name: str) -> str:
    norm = normalize_text(name)
    if norm and "a" <= norm[0] <= "z":
        return norm[0]
    return "other"


def format_place_key(lat: float, lng: float) -> str:
    return f"{float(lat):.5f},{float(lng):.5f}"


def split_tag_names(tags) -> tuple[str, list[str]]:
    name_en = (tags.get("name:en") or "").strip()
    name_raw = (tags.get("name") or "").strip()
    primary = name_en or name_raw
    alts: list[str] = []
    if name_raw:
        alts.append(name_raw)
    if name_en:
        alts.append(name_en)
    for k in ("alt_name", "old_name", "short_name", "official_name"):
        val = tags.get(k)
        if val:
            for part in str(val).split(";"):
                if part.strip():
                    alts.append(part.strip())
    return primary, dedup_alt_names(primary, alts)


def extract_polygonal(geom):
    if geom is None or geom.is_empty:
        return None
    if not geom.is_valid:
        geom = make_valid(geom)
    if geom.geom_type in ("Polygon", "MultiPolygon"):
        return geom
    return None


class CityAndMetroHandler(osmium.SimpleHandler):
    def __init__(self) -> None:
        super().__init__()
        self.cities: list[dict] = []
        self.city_areas: list[dict] = []
        self._wkb_factory = osmium.geom.WKBFactory()

    def node(self, n) -> None:
        place = n.tags.get("place")
        if place not in ("city", "town"):
            return
        if not n.location.valid():
            return
        primary, alts = split_tag_names(n.tags)
        if not primary:
            return
        pop = parse_population(n.tags.get("population"))
        self.cities.append(
            {
                "name": primary,
                "altNames": alts,
                "lat": round(float(n.location.lat), 5),
                "lng": round(float(n.location.lon), 5),
                "kind": place,
                "population": pop,
            }
        )

    def area(self, a) -> None:
        if a.from_way():
            return
        place = a.tags.get("place")
        if place != "city":
            return
        primary, alts = split_tag_names(a.tags)
        if not primary:
            return
        try:
            raw_wkb = self._wkb_factory.create_multipolygon(a)
        except Exception:
            return
        self.city_areas.append(
            {
                "name": primary,
                "altNames": alts,
                "admin_level": a.tags.get("admin_level") or "",
                "population": parse_population(a.tags.get("population")),
                "wkb": raw_wkb,
            }
        )


def build_places_index(districts: dict[str, dict]) -> tuple[dict[str, list[dict]], int]:
    buckets: dict[str, list[dict]] = defaultdict(list)
    total = 0

    for key in sorted(districts.keys()):
        if key in HIDDEN_DISTRICT_KEYS:
            continue
        entry = districts[key]
        s_slug = entry["stateSlug"]
        d_slug = entry["districtSlug"]
        pop_path = PUBLIC_DATA / "popularity" / s_slug / f"{d_slug}.json"
        places_path = PUBLIC_DATA / s_slug / f"{d_slug}-places.json"
        if not pop_path.exists():
            continue
        pop_entries = json.loads(pop_path.read_text(encoding="utf-8"))
        if not isinstance(pop_entries, list) or not pop_entries:
            continue

        raw_places = []
        if places_path.exists():
            loaded = json.loads(places_path.read_text(encoding="utf-8"))
            if isinstance(loaded, list):
                raw_places = loaded

        # Index places by (type, exact trimmed name) matching prepareDistrictPlaces().
        place_lookup: dict[tuple[str, str], list[dict]] = defaultdict(list)
        for p in raw_places:
            if not isinstance(p, dict):
                continue
            p_type = str(p.get("type") or p.get("category") or "").strip()
            for field in ("name", "name_en", "place_name"):
                val = p.get(field)
                if isinstance(val, str) and val.strip():
                    place_lookup[(p_type, val.strip())].append(p)

        seen_in_district: set[tuple[str, str]] = set()
        for item in pop_entries:
            if not isinstance(item, dict):
                continue
            raw_name = str(item.get("name") or "").strip()
            raw_type = str(item.get("type") or "").strip()
            display_name = str(item.get("label") or raw_name).strip()
            if not display_name:
                continue

            lat = item.get("lat")
            lng = item.get("lng")
            alt_candidates: list[str] = [raw_name]

            matches = place_lookup.get((raw_type, raw_name), [])
            if matches:
                for m in matches:
                    for field in ("name", "name_en", "place_name"):
                        val = m.get(field)
                        if isinstance(val, str) and val.strip():
                            alt_candidates.append(val.strip())

            if lat is None or lng is None:
                valid_match = next(
                    (m for m in matches if m.get("lat") is not None and m.get("lng") is not None),
                    None,
                )
                if not valid_match:
                    continue
                lat = valid_match["lat"]
                lng = valid_match["lng"]

            try:
                lat_f = float(lat)
                lng_f = float(lng)
            except (TypeError, ValueError):
                continue
            if not (math.isfinite(lat_f) and math.isfinite(lng_f)):
                continue

            place_key = format_place_key(lat_f, lng_f)
            dedup_id = (normalize_text(display_name), place_key)
            if dedup_id in seen_in_district:
                continue
            seen_in_district.add(dedup_id)

            pop_val = int(item.get("popularity") or 1)
            alt_candidates.extend(PLACE_ALT_NAMES.get((key, place_key), []))
            alt_names = dedup_alt_names(display_name, alt_candidates)

            rec = {
                "name": display_name,
                "altNames": alt_names,
                "districtKey": key,
                "district": entry["district"],
                "state": entry["state"],
                "lat": round(lat_f, 6),
                "lng": round(lng_f, 6),
                "popularity": pop_val,
                "placeKey": place_key,
            }
            target_buckets = {place_bucket(display_name)}
            for alt in alt_names:
                target_buckets.add(place_bucket(alt))
            for bucket in target_buckets:
                buckets[bucket].append(rec)
            total += 1

    # Sort each bucket deterministically: higher popularity first, then name.
    for letter in buckets:
        buckets[letter].sort(
            key=lambda r: (-r["popularity"], normalize_text(r["name"]), r["districtKey"])
        )
    return buckets, total


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pbf", type=Path, default=DEFAULT_PBF)
    parser.add_argument("--cache", type=Path, default=DEFAULT_CACHE)
    args = parser.parse_args()

    t0 = time.perf_counter()
    if not args.pbf.exists():
        raise SystemExit(f"Missing PBF: {args.pbf}")
    if not args.cache.exists():
        raise SystemExit(f"Missing cache: {args.cache}")

    index_json = json.loads(INDEX_FILE.read_text(encoding="utf-8"))
    districts: dict[str, dict] = index_json["districts"]

    print(f"Loading district polygons from {args.cache} ...")
    with gzip.open(args.cache, "rb") as fh:
        pkl_districts = pickle.load(fh)["districts"]

    active_keys = [k for k in sorted(districts.keys()) if k not in HIDDEN_DISTRICT_KEYS]
    active_geoms = []
    for k in active_keys:
        g = extract_polygonal(wkb.loads(pkl_districts[k]["boundary_wkb"]))
        active_geoms.append(g)
    tree = STRtree(active_geoms)

    print(f"Scanning cities/towns and city areas from {args.pbf} ...")
    handler = CityAndMetroHandler()
    handler.apply_file(str(args.pbf), locations=True, idx="flex_mem")
    print(
        f"OSM scan done in {time.perf_counter() - t0:.1f}s: "
        f"{len(handler.cities)} city/town nodes, {len(handler.city_areas)} city areas"
    )

    # 1. Districts search index
    district_rows = []
    for k in active_keys:
        entry = districts[k]
        alts = dedup_alt_names(entry["district"], DISTRICT_ALT_NAMES.get(k, []))
        district_rows.append(
            {
                "districtKey": k,
                "name": entry["district"],
                "state": entry["state"],
                "stateSlug": entry["stateSlug"],
                "districtSlug": entry["districtSlug"],
                "altNames": alts,
                "popularity": 80 if k in (
                    "maharashtra/mumbai-city",
                    "maharashtra/mumbai-suburban",
                    "west-bengal/kolkata",
                    "karnataka/bengaluru-urban",
                    "tamil-nadu/chennai",
                    "telangana/hyderabad",
                    "maharashtra/pune",
                    "gujarat/ahmedabad",
                    "delhi/new-delhi",
                    "odisha/khordha",
                    "odisha/puri",
                ) else 50,
            }
        )
    district_rows.sort(key=lambda r: (normalize_text(r["name"]), r["state"]))

    # 2. Cities/towns assigned by point-in-polygon
    best_cities: dict[tuple[str, str], dict] = {}
    unassigned_cities = 0
    for c in handler.cities:
        pt = Point(c["lng"], c["lat"])
        cands = tree.query(pt)
        matched_key = None
        for idx_raw in cands:
            idx = int(idx_raw)
            geom = active_geoms[idx]
            if geom is not None and geom.covers(pt):
                matched_key = active_keys[idx]
                break
        if matched_key is None:
            unassigned_cities += 1
            continue

        entry = districts[matched_key]
        pop_score = city_popularity_score(c["kind"], c["population"])
        dedup_key = (normalize_text(c["name"]), matched_key)
        prev = best_cities.get(dedup_key)
        if prev is not None:
            prev_rank = (1 if prev["kind"] == "city" else 0, prev["population"], prev["popularity"])
            cur_rank = (1 if c["kind"] == "city" else 0, c["population"], pop_score)
            if cur_rank <= prev_rank:
                prev["altNames"] = dedup_alt_names(prev["name"], prev["altNames"] + c["altNames"])
                continue
            c["altNames"] = dedup_alt_names(c["name"], c["altNames"] + prev["altNames"])

        best_cities[dedup_key] = {
            "name": c["name"],
            "altNames": c["altNames"],
            "districtKey": matched_key,
            "district": entry["district"],
            "state": entry["state"],
            "lat": c["lat"],
            "lng": c["lng"],
            "kind": c["kind"],
            "population": c["population"],
            "popularity": pop_score,
        }

    city_rows = sorted(
        (
            {k: v for k, v in row.items() if k != "population"}
            for row in best_cities.values()
        ),
        key=lambda r: (-r["popularity"], normalize_text(r["name"]), r["districtKey"]),
    )

    # 3. Inspect OSM city boundary areas crossing multiple districts for metros.json
    detected_metros: dict[str, dict] = {}
    print("\n=== MULTI-DISTRICT CITY AREAS IN OSM ===")
    for area_item in handler.city_areas:
        geom = extract_polygonal(wkb.loads(area_item["wkb"]))
        if geom is None or geom.area <= 0:
            continue
        cands = tree.query(geom)
        overlapping: list[tuple[str, float, float]] = []
        for idx_raw in cands:
            idx = int(idx_raw)
            d_geom = active_geoms[idx]
            if d_geom is None or not geom.intersects(d_geom):
                continue
            inter_area = geom.intersection(d_geom).area
            share_of_city = inter_area / geom.area
            share_of_dist = inter_area / d_geom.area if d_geom.area > 0 else 0.0
            if share_of_city >= 0.03 or share_of_dist >= 0.05:
                overlapping.append((active_keys[idx], share_of_city, share_of_dist))
        if len(overlapping) >= 2:
            overlapping.sort(key=lambda x: -x[1])
            print(
                f"  {area_item['name']} (admin={area_item['admin_level']}): "
                + ", ".join(f"{k} (city:{sc*100:.1f}%, dist:{sd*100:.1f}%)" for k, sc, sd in overlapping)
            )
            norm = normalize_text(area_item["name"])
            if norm not in detected_metros:
                detected_metros[norm] = {
                    "name": area_item["name"],
                    "altNames": area_item["altNames"],
                    "districts": sorted(k for k, _, _ in overlapping),
                }

    # Ensure mandatory metros from the plan exist and every key is verified against index.json.
    delhi_keys = sorted(k for k in active_keys if k.startswith("delhi/"))
    metros_by_name: dict[str, dict] = {
        "mumbai": {
            "name": "Mumbai",
            "altNames": ["Bombay"],
            "districts": ["maharashtra/mumbai-city", "maharashtra/mumbai-suburban"],
            "state": "Maharashtra",
            "popularity": 100,
        },
        "delhi": {
            "name": "Delhi",
            "altNames": ["Dilli", "NCT of Delhi"],
            "districts": delhi_keys,
            "state": "Delhi",
            "popularity": 100,
        },
        "kolkata": {
            "name": "Kolkata",
            "altNames": ["Calcutta"],
            "districts": sorted(
                set(
                    KOLKATA_METRO_DISTRICTS
                    + detected_metros.get("kolkata", {}).get("districts", [])
                )
            ),
            "state": "West Bengal",
            "popularity": 99,
        },
    }

    for norm, meta in detected_metros.items():
        if norm in metros_by_name or norm in ("new delhi", "greater mumbai", "brihanmumbai"):
            continue
        # Only add genuine cities crossing multiple district outlines.
        states = sorted({districts[k]["state"] for k in meta["districts"] if k in districts})
        metros_by_name[norm] = {
            "name": meta["name"],
            "altNames": meta["altNames"],
            "districts": meta["districts"],
            "state": ", ".join(states),
            "popularity": 90,
        }

    # Verify every district key against index.json.
    metro_rows = []
    for meta in metros_by_name.values():
        verified = [k for k in meta["districts"] if k in districts and k not in HIDDEN_DISTRICT_KEYS]
        if len(verified) != len(meta["districts"]):
            missing = set(meta["districts"]) - set(verified)
            raise SystemExit(f"Metro {meta['name']} references invalid district keys: {missing}")
        meta["districts"] = sorted(verified)
        meta["altNames"] = dedup_alt_names(meta["name"], meta.get("altNames", []))
        metro_rows.append(meta)
    metro_rows.sort(key=lambda r: (-r["popularity"], normalize_text(r["name"])))

    # 4. Popular places split by first letter
    place_buckets, total_places = build_places_index(districts)

    # Clear old search output files before writing fresh buckets.
    if SEARCH_DIR.exists():
        for old_file in SEARCH_DIR.glob("*.json"):
            old_file.unlink()
    SEARCH_DIR.mkdir(parents=True, exist_ok=True)

    atomic_write_text(
        SEARCH_DIR / "districts.json",
        json.dumps(district_rows, separators=(",", ":"), ensure_ascii=False),
    )
    atomic_write_text(
        SEARCH_DIR / "cities.json",
        json.dumps(city_rows, separators=(",", ":"), ensure_ascii=False),
    )
    atomic_write_text(
        SEARCH_DIR / "metros.json",
        json.dumps(metro_rows, separators=(",", ":"), ensure_ascii=False),
    )
    for letter, rows in sorted(place_buckets.items()):
        atomic_write_text(
            SEARCH_DIR / f"places-{letter}.json",
            json.dumps(rows, separators=(",", ":"), ensure_ascii=False),
        )

    print("\n=== SEARCH INDEX SUMMARY ===")
    print(f"Districts: {len(district_rows)} ({(SEARCH_DIR / 'districts.json').stat().st_size:,} B)")
    print(
        f"Cities/towns: {len(city_rows)} (unassigned skipped: {unassigned_cities}) "
        f"({(SEARCH_DIR / 'cities.json').stat().st_size:,} B)"
    )
    print(
        f"Places: {total_places} across {len(place_buckets)} buckets "
        f"({sum((SEARCH_DIR / f'places-{l}.json').stat().st_size for l in place_buckets):,} B total)"
    )
    print(f"Metros ({len(metro_rows)}):")
    for m in metro_rows:
        print(f"  - {m['name']}: {len(m['districts'])} districts -> {m['districts']}")

    print("\n=== KEY TERM CHECKS ===")
    for name_q in ("durgapur", "asansol", "bengaluru", "kolkata"):
        hits = [c for c in city_rows if normalize_text(c["name"]) == name_q]
        print(f"  city '{name_q}': {[(h['name'], h['districtKey'], h['lat'], h['lng']) for h in hits]}")
    for letter, needle in (("j", "jagannath temple"), ("d", "film city")):
        hits = [p for p in place_buckets.get(letter, []) if needle in normalize_text(p["name"])]
        print(f"  place '{needle}' in '{letter}': {[(h['name'], h['districtKey'], h['popularity']) for h in hits[:5]]}")


if __name__ == "__main__":
    main()
