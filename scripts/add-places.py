"""Add major places and crowd hubs to districts of India from a single OSM PBF pass.

Reads the map file ONCE, extracts crowd hubs and major sights, assigns them to
districts by (stateSlug, districtSlug) using point-in-polygon against
public/data/boundaries, deduplicates against existing places, and writes staged
results to scripts/output/places-staging/ (plus report.csv).

Only when --apply is passed are validated staged files copied into public/data/.

CLI:
  --pbf PATH              Path to *.osm.pbf (default: newest in D:\\Projects\\osm-data)
  --districts "Name,Name" Comma-separated district names or state/district keys
  --all                   Process all districts in public/data/index.json
  --apply                 Validate and copy staged results into public/data/
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import os
import re
import shutil
import sys
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable

try:
    import osmium
except ImportError:
    osmium = None

try:
    import shapely
    from shapely.geometry import LineString, MultiPolygon, Point, Polygon, shape as shapely_shape
    from shapely.ops import unary_union
    from shapely.strtree import STRtree
except ImportError:
    shapely = None
    LineString = None
    MultiPolygon = None
    Point = None
    Polygon = None
    shapely_shape = None
    unary_union = None
    STRtree = None

REPO_ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DATA = REPO_ROOT / "public" / "data"
INDEX_FILE = PUBLIC_DATA / "index.json"
STAGING_DIR = Path(__file__).resolve().parent / "output" / "places-staging"
DEFAULT_PBF_DIR = Path(r"D:\Projects\osm-data")

MAX_NEW_PLACES_PER_DISTRICT = 500
DUP_DISTANCE_M = 500.0
ROAD_PROXIMITY_M = 100.0
PROGRESS_EVERY = 50

# ~1 degree of latitude is ~111,320 meters.
DEG_PER_100M = 100.0 / 111_320.0
DEG_PER_500M = 500.0 / 111_320.0

SKIP_STATUS_VALUES = frozenset({"disused", "abandoned", "construction", "proposed"})
SKIP_STATUS_KEYS = frozenset({"disused", "abandoned", "construction", "proposed"})
SKIP_PREFIXES = ("disused:", "abandoned:", "construction:", "proposed:")

JUNCTION_WORDS_RE = re.compile(
    r"\b(?:chowk|chhak|chhaka|square|circle|junction|naka|crossing|more|mod)\b",
    re.IGNORECASE,
)
MARKET_WORDS_RE = re.compile(
    r"\b(?:market|bazaar|bazar|haat|mandi)\b",
    re.IGNORECASE,
)
SQUARE_EQUIV_RE = re.compile(r"\b(?:chowk|chhak|chhaka|square)\b")

ROAD_MAJOR = frozenset({"primary", "trunk"})
ROAD_SECONDARY = frozenset({"secondary"})
ROAD_TERTIARY = frozenset({"tertiary"})
ALL_PROXIMITY_ROADS = ROAD_MAJOR | ROAD_SECONDARY | ROAD_TERTIARY

SIGHT_TOURISM_TYPES = frozenset({"attraction", "museum", "zoo", "theme_park", "viewpoint", "aquarium"})
VENUE_AREA_TYPES = frozenset({"station", "bus_station", "airport", "mall", "marketplace", "market", "attraction", "museum", "park"})

TYPE_TO_CATEGORY = {
    "highway": "Travel",
    "station": "Travel",
    "bus_station": "Travel",
    "airport": "Travel",
    "market": "Markets",
    "marketplace": "Markets",
    "mall": "Markets",
    "attraction": "Sights",
    "museum": "Sights",
    "beach": "Sights",
    "park": "Sights",
    "place_of_worship": "Sights",
}


@dataclass(frozen=True)
class Candidate:
    name: str
    norm_name: str
    place_type: str
    category: str  # "Travel" | "Markets" | "Sights"
    group: str  # "A" (crowd hub) | "B" (sight)
    lat: float
    lng: float
    score: int
    is_area: bool = False
    is_venue: bool = False
    polygon: Any = None


@dataclass
class DistrictInfo:
    key: str  # "{stateSlug}/{districtSlug}"
    state: str
    district: str
    state_slug: str
    district_slug: str
    geometry: Any
    has_places: bool = True
    has_popularity: bool = True


def slugify_segment(value: str) -> str:
    s = unicodedata.normalize("NFKD", str(value or ""))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("&", " and ")
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"^(?:nct of|union territory of|state of|district)\s+", "", s)
    s = re.sub(r"\s+district$", "", s)
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def normalize_name(name: str) -> str:
    """Lowercase, strip punctuation and extra spaces; unify chowk/chhak/chhaka/square."""
    s = unicodedata.normalize("NFKD", str(name or ""))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower()
    s = re.sub(r"[^\w\s]", " ", s)
    s = s.replace("_", " ")
    s = SQUARE_EQUIV_RE.sub("square", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def contains_junction_word(name: str) -> bool:
    return bool(JUNCTION_WORDS_RE.search(str(name or "")))


def contains_market_word(name: str) -> bool:
    return bool(MARKET_WORDS_RE.search(str(name or "")))


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6_371_000.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * r * math.asin(math.sqrt(min(1.0, a)))


def is_inactive_or_planned(tags: dict[str, str]) -> bool:
    """Skip anything tagged disused, abandoned, construction, or proposed."""
    for k, v in tags.items():
        if k in SKIP_STATUS_KEYS and str(v).strip().lower() not in ("", "no", "false", "0"):
            return True
        if any(k.startswith(p) for p in SKIP_PREFIXES):
            return True
        if k in (
            "highway",
            "railway",
            "amenity",
            "tourism",
            "leisure",
            "historic",
            "shop",
            "landuse",
            "aeroway",
            "place",
            "junction",
            "lifecycle",
        ):
            if str(v).strip().lower() in SKIP_STATUS_VALUES:
                return True
    return False


def pick_name(tags: dict[str, str]) -> str:
    return (tags.get("name:en") or tags.get("name") or "").strip()


def has_wiki(tags: dict[str, str]) -> bool:
    return bool((tags.get("wikidata") or "").strip() or (tags.get("wikipedia") or "").strip())


def compute_score(
    tags: dict[str, str],
    place_type: str,
    is_area: bool,
    road_tier: int = 0,
) -> int:
    """Score:
      wikidata +3, wikipedia +2, station/bus_station +3, mall/marketplace +2,
      touches primary/trunk +2, secondary +1, mapped as area +1.
    """
    score = 0
    if (tags.get("wikidata") or "").strip():
        score += 3
    if (tags.get("wikipedia") or "").strip():
        score += 2
    if place_type in ("station", "bus_station"):
        score += 3
    if place_type in ("mall", "marketplace"):
        score += 2
    if road_tier == 2:
        score += 2
    elif road_tier == 1:
        score += 1
    if is_area:
        score += 1
    return score


def classify_tags(
    tags: dict[str, str],
    geom_kind: str,  # "node" | "way" | "area"
    near_major_road: bool = False,
    road_tier: int = 0,
) -> tuple[str, str, str, bool] | None:
    """Classify OSM tags into (place_type, category, group, is_venue) or None."""
    name = pick_name(tags)
    if not name or is_inactive_or_planned(tags):
        return None

    is_area = geom_kind == "area"
    junction = (tags.get("junction") or "").strip().lower()
    place = (tags.get("place") or "").strip().lower()
    highway = (tags.get("highway") or "").strip().lower()
    railway = (tags.get("railway") or "").strip().lower()
    station = (tags.get("station") or "").strip().lower()
    amenity = (tags.get("amenity") or "").strip().lower()
    aeroway = (tags.get("aeroway") or "").strip().lower()
    shop = (tags.get("shop") or "").strip().lower()
    landuse = (tags.get("landuse") or "").strip().lower()
    tourism = (tags.get("tourism") or "").strip().lower()
    natural = (tags.get("natural") or "").strip().lower()
    waterway = (tags.get("waterway") or "").strip().lower()
    leisure = (tags.get("leisure") or "").strip().lower()
    historic = (tags.get("historic") or "").strip().lower()

    # A.2 Transit hubs
    if railway == "station" or station == "subway":
        return ("station", "Travel", "A", True)
    if amenity == "bus_station":
        return ("bus_station", "Travel", "A", True)
    if aeroway == "aerodrome" and (tags.get("iata") or "").strip():
        return ("airport", "Travel", "A", True)

    # A.3 Markets
    if amenity == "marketplace":
        return ("marketplace", "Markets", "A", True)
    if shop == "mall":
        return ("mall", "Markets", "A", True)
    if landuse == "retail":
        return ("market", "Markets", "A", True)
    if (highway or is_area) and contains_market_word(name):
        return ("market", "Markets", "A", is_area)

    # A.1 Named junctions, squares, and chowks
    if (
        (junction and junction != "no")
        or place == "square"
        or highway in ("traffic_signals", "mini_roundabout")
    ):
        return ("highway", "Travel", "A", False)
    if (
        (geom_kind == "node" or place in ("neighbourhood", "locality"))
        and contains_junction_word(name)
        and (near_major_road or road_tier > 0)
    ):
        return ("highway", "Travel", "A", False)

    # B. Major sights
    if tourism == "museum":
        return ("museum", "Sights", "B", True)
    if tourism in ("attraction", "zoo", "theme_park", "viewpoint", "aquarium"):
        return ("attraction", "Sights", "B", True)
    if natural == "beach":
        return ("beach", "Sights", "B", is_area)
    if waterway == "waterfall":
        return ("attraction", "Sights", "B", False)
    if leisure == "stadium":
        return ("attraction", "Sights", "B", True)
    if leisure == "park" and has_wiki(tags):
        return ("park", "Sights", "B", True)
    if historic and historic != "no" and has_wiki(tags):
        return ("attraction", "Sights", "B", is_area)
    if amenity == "place_of_worship" and has_wiki(tags):
        return ("place_of_worship", "Sights", "B", is_area)

    return None


def find_newest_pbf(directory: Path = DEFAULT_PBF_DIR) -> Path | None:
    if not directory.exists():
        return None
    pbfs = list(directory.glob("*.osm.pbf"))
    if not pbfs:
        return None
    return max(pbfs, key=lambda p: p.stat().st_mtime)


def atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def atomic_write_json(path: Path, data: Any) -> None:
    atomic_write_text(path, json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def load_district_boundary(path: Path) -> Any:
    raw = json.loads(path.read_text(encoding="utf-8"))
    geoms = []
    if isinstance(raw, list):
        for item in raw:
            if isinstance(item, dict) and item.get("type") in ("Polygon", "MultiPolygon"):
                geoms.append(shapely_shape(item))
    elif isinstance(raw, dict):
        if raw.get("type") in ("Polygon", "MultiPolygon"):
            geoms.append(shapely_shape(raw))
        elif raw.get("type") == "FeatureCollection":
            for feat in raw.get("features", []):
                g = feat.get("geometry")
                if isinstance(g, dict) and g.get("type") in ("Polygon", "MultiPolygon"):
                    geoms.append(shapely_shape(g))
    if not geoms:
        return None
    merged = unary_union(geoms) if len(geoms) > 1 else geoms[0]
    if not merged.is_valid:
        merged = shapely.make_valid(merged)
    return merged


def load_districts_from_index(
    index_path: Path = INDEX_FILE,
    public_data: Path = PUBLIC_DATA,
    filter_districts: list[str] | None = None,
) -> list[DistrictInfo]:
    index_data = json.loads(index_path.read_text(encoding="utf-8"))
    raw_districts: dict[str, dict[str, Any]] = index_data.get("districts", {})

    filter_keys: set[str] = set()
    filter_names: set[str] = set()
    if filter_districts:
        for item in filter_districts:
            token = item.strip()
            if not token:
                continue
            if "/" in token:
                s, d = token.split("/", 1)
                filter_keys.add(f"{slugify_segment(s)}/{slugify_segment(d)}")
            else:
                filter_names.add(slugify_segment(token))

    result: list[DistrictInfo] = []
    for key in sorted(raw_districts.keys()):
        meta = raw_districts[key]
        state_slug = meta.get("stateSlug") or key.split("/", 1)[0]
        dist_slug = meta.get("districtSlug") or key.split("/", 1)[1]
        full_key = f"{state_slug}/{dist_slug}"
        if filter_districts:
            if full_key not in filter_keys and dist_slug not in filter_names:
                continue

        bnd_path = public_data / "boundaries" / state_slug / f"{dist_slug}.json"
        if not bnd_path.exists():
            continue
        geom = load_district_boundary(bnd_path)
        if geom is None or geom.is_empty:
            continue

        result.append(
            DistrictInfo(
                key=full_key,
                state=str(meta.get("state") or state_slug),
                district=str(meta.get("district") or dist_slug),
                state_slug=state_slug,
                district_slug=dist_slug,
                geometry=geom,
                has_places=bool(meta.get("hasPlaces", False)),
                has_popularity=bool(meta.get("hasPopularity", False)),
            )
        )
    return result


def deduplicate_and_rank_district(
    candidates: list[Candidate],
    existing_places: list[dict[str, Any]],
    limit: int = MAX_NEW_PLACES_PER_DISTRICT,
) -> list[Candidate]:
    """Deduplicate candidates, collapse internal venue points, drop matches to existing places,
    fill crowd hubs (group A) first up to (limit - 150) when limit > 150, then sights (group B)
    by score up to limit.
    """
    existing_norm: list[tuple[str, float, float]] = []
    for p in existing_places:
        name = (p.get("name_en") or p.get("name") or "").strip()
        lat = p.get("lat")
        lng = p.get("lng")
        if name and lat is not None and lng is not None:
            existing_norm.append((normalize_name(name), float(lat), float(lng)))

    # Venue polygons for collapsing internal points
    venue_polys: list[tuple[int, Any, str]] = []
    for idx, c in enumerate(candidates):
        if c.is_venue and c.polygon is not None and not c.polygon.is_empty:
            venue_polys.append((idx, c.polygon, c.place_type))

    # Deterministic sort: group A before B, then score desc, then name/coords asc
    ordered = sorted(
        enumerate(candidates),
        key=lambda ic: (
            0 if ic[1].group == "A" else 1,
            -ic[1].score,
            0 if ic[1].is_area else 1,
            ic[1].norm_name,
            ic[1].lat,
            ic[1].lng,
        ),
    )

    max_group_a = (limit - 150) if limit > 150 else limit
    kept: list[Candidate] = []
    kept_group_a = 0
    kept_by_norm: dict[str, list[Candidate]] = {}

    for orig_idx, cand in ordered:
        if len(kept) >= limit:
            break

        if cand.group == "A" and kept_group_a >= max_group_a:
            continue

        # 1. Collapse internal points inside a venue polygon (do not collapse the venue itself)
        if not cand.is_venue or not cand.is_area:
            pt = Point(cand.lng, cand.lat) if Point is not None else None
            inside_venue = False
            if pt is not None and venue_polys:
                for v_idx, v_poly, _v_type in venue_polys:
                    if v_idx != orig_idx and v_poly.contains(pt):
                        inside_venue = True
                        break
            if inside_venue:
                continue

        # 2. Drop if matching any EXISTING place (same normalised name within 500 m)
        matches_existing = False
        for ex_norm, ex_lat, ex_lng in existing_norm:
            if ex_norm == cand.norm_name and haversine_m(ex_lat, ex_lng, cand.lat, cand.lng) <= DUP_DISTANCE_M:
                matches_existing = True
                break
        if matches_existing:
            continue

        # 3. Drop if duplicate of an already-kept new candidate (same norm name within 500 m)
        prior = kept_by_norm.get(cand.norm_name, [])
        if any(haversine_m(k.lat, k.lng, cand.lat, cand.lng) <= DUP_DISTANCE_M for k in prior):
            continue

        kept.append(cand)
        if cand.group == "A":
            kept_group_a += 1
        kept_by_norm.setdefault(cand.norm_name, []).append(cand)

    return kept


def assign_popularity(candidates: list[Candidate]) -> list[int]:
    """Top 10% by score = 3, next 30% = 2, rest = 1."""
    n = len(candidates)
    if n == 0:
        return []
    order = sorted(
        range(n),
        key=lambda i: (-candidates[i].score, candidates[i].norm_name, candidates[i].lat, candidates[i].lng),
    )
    top_10 = max(1, math.ceil(n * 0.10)) if n >= 1 else 0
    top_40 = max(top_10, math.ceil(n * 0.40)) if n >= 1 else 0
    pops = [1] * n
    for rank, idx in enumerate(order):
        if rank < top_10:
            pops[idx] = 3
        elif rank < top_40:
            pops[idx] = 2
        else:
            pops[idx] = 1
    return pops


def build_district_outputs(
    existing_places: list[dict[str, Any]],
    existing_popularity: list[dict[str, Any]],
    new_candidates: list[Candidate],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, int]]:
    """Merge new candidates onto existing places & popularity without modifying existing entries."""
    out_places = list(existing_places)
    out_pop = list(existing_popularity)
    pops = assign_popularity(new_candidates)

    counts = {"Travel": 0, "Markets": 0, "Sights": 0}
    for cand, pop in zip(new_candidates, pops):
        out_places.append(
            {
                "lat": round(cand.lat, 7),
                "lng": round(cand.lng, 7),
                "type": cand.place_type,
                "name": cand.name,
                "name_en": None,
            }
        )
        out_pop.append(
            {
                "name": cand.name,
                "type": cand.place_type,
                "lat": round(cand.lat, 7),
                "lng": round(cand.lng, 7),
                "popularity": pop,
            }
        )
        counts[cand.category] = counts.get(cand.category, 0) + 1

    return out_places, out_pop, counts


def assign_features_to_districts(
    raw_features: Iterable[tuple[dict[str, str], str, float, float, Any]],
    districts: list[DistrictInfo],
    roads: list[tuple[Any, int]] | None = None,
) -> dict[str, list[Candidate]]:
    """Assign raw (tags, geom_kind, lat, lng, poly_or_None) features to districts via STRtree."""
    dist_geoms = [d.geometry for d in districts]
    tree = STRtree(dist_geoms)

    road_tree = None
    road_tiers: list[int] = []
    if roads:
        road_geoms = [r[0] for r in roads]
        road_tiers = [r[1] for r in roads]
        road_tree = STRtree(road_geoms)

    by_district: dict[str, list[Candidate]] = {d.key: [] for d in districts}

    for tags, geom_kind, lat, lng, poly in raw_features:
        if not pick_name(tags) or is_inactive_or_planned(tags):
            continue

        pt = Point(lng, lat)
        # Find containing district(s) via STRtree
        hit_indices = tree.query(pt)
        target_key = None
        for idx in hit_indices:
            d = districts[int(idx)]
            if d.geometry.contains(pt) or d.geometry.covers(pt):
                target_key = d.key
                break
        if target_key is None:
            continue

        near_major_road = False
        road_tier = 0
        if road_tree is not None:
            buf = pt.buffer(DEG_PER_100M)
            for r_idx in road_tree.query(buf):
                r_tier = road_tiers[int(r_idx)]
                if r_tier >= 0:
                    near_major_road = True
                if r_tier > road_tier:
                    road_tier = r_tier

        classified = classify_tags(tags, geom_kind, near_major_road=near_major_road, road_tier=road_tier)
        if classified is None:
            continue

        place_type, category, group, is_venue = classified
        name = pick_name(tags)
        is_area = geom_kind == "area"
        score = compute_score(tags, place_type, is_area=is_area, road_tier=road_tier)

        by_district[target_key].append(
            Candidate(
                name=name,
                norm_name=normalize_name(name),
                place_type=place_type,
                category=category,
                group=group,
                lat=lat,
                lng=lng,
                score=score,
                is_area=is_area,
                is_venue=is_venue,
                polygon=poly,
            )
        )

    return by_district


def read_pbf_single_pass(
    pbf_path: Path,
) -> tuple[list[tuple[dict[str, str], str, float, float, Any]], list[tuple[Any, int]]]:
    """Read the .osm.pbf file ONCE using osmium.FileProcessor."""
    if osmium is None or shapely is None:
        sys.exit("osmium and shapely are required. Run with D:\\Projects\\osm-data\\venv\\Scripts\\python.exe")

    wkb = osmium.geom.WKBFactory()
    raw_features: list[tuple[dict[str, str], str, float, float, Any]] = []
    roads: list[tuple[Any, int]] = []

    reader = (
        osmium.FileProcessor(str(pbf_path))
        .with_areas()
        .with_filter(
            osmium.filter.KeyFilter(
                "highway",
                "junction",
                "place",
                "railway",
                "station",
                "amenity",
                "aeroway",
                "shop",
                "landuse",
                "tourism",
                "natural",
                "waterway",
                "leisure",
                "historic",
            )
        )
    )

    for o in reader:
        tags = {k: v for k, v in o.tags}
        if is_inactive_or_planned(tags):
            continue

        if o.is_node():
            if not pick_name(tags):
                continue
            raw_features.append((tags, "node", float(o.location.lat), float(o.location.lon), None))
        elif o.is_way():
            hw = (tags.get("highway") or "").strip().lower()
            if hw in ALL_PROXIMITY_ROADS:
                try:
                    line = shapely.from_wkb(wkb.create_linestring(o))
                    if not line.is_empty:
                        tier = 2 if hw in ROAD_MAJOR else (1 if hw in ROAD_SECONDARY else 0)
                        roads.append((line, tier))
                except RuntimeError:
                    pass
            if pick_name(tags):
                try:
                    line = shapely.from_wkb(wkb.create_linestring(o))
                    if not line.is_empty:
                        c = line.centroid
                        raw_features.append((tags, "way", float(c.y), float(c.x), None))
                except RuntimeError:
                    pass
        elif o.is_area():
            if not pick_name(tags):
                continue
            try:
                poly = shapely.from_wkb(wkb.create_multipolygon(o))
                if not poly.is_empty:
                    c = poly.centroid
                    raw_features.append((tags, "area", float(c.y), float(c.x), poly))
            except RuntimeError:
                pass

    return raw_features, roads


def stage_districts(
    districts: list[DistrictInfo],
    candidates_by_district: dict[str, list[Candidate]],
    public_data: Path = PUBLIC_DATA,
    staging_dir: Path = STAGING_DIR,
) -> tuple[list[dict[str, Any]], list[tuple[str, str]]]:
    """Write staged places/popularity JSONs and report.csv without touching public/data."""
    report_rows: list[dict[str, Any]] = []
    failures: list[tuple[str, str]] = []

    for i, d in enumerate(districts, 1):
        try:
            places_path = public_data / d.state_slug / f"{d.district_slug}-places.json"
            pop_path = public_data / "popularity" / d.state_slug / f"{d.district_slug}.json"
            existing_places = json.loads(places_path.read_text(encoding="utf-8")) if places_path.exists() else []
            existing_pop = json.loads(pop_path.read_text(encoding="utf-8")) if pop_path.exists() else []

            new_cands = deduplicate_and_rank_district(
                candidates_by_district.get(d.key, []),
                existing_places,
                limit=MAX_NEW_PLACES_PER_DISTRICT,
            )
            out_places, out_pop, counts = build_district_outputs(existing_places, existing_pop, new_cands)

            stage_places_path = staging_dir / d.state_slug / f"{d.district_slug}-places.json"
            stage_pop_path = staging_dir / "popularity" / d.state_slug / f"{d.district_slug}.json"
            atomic_write_json(stage_places_path, out_places)
            atomic_write_json(stage_pop_path, out_pop)

            total = len(out_places)
            report_rows.append(
                {
                    "state": d.state,
                    "district": d.district,
                    "state_slug": d.state_slug,
                    "district_slug": d.district_slug,
                    "existing_count": len(existing_places),
                    "new_travel": counts["Travel"],
                    "new_markets": counts["Markets"],
                    "new_sights": counts["Sights"],
                    "total": total,
                    "few_places_flag": "LOW" if total < 5 else "",
                }
            )
        except Exception as exc:
            failures.append((d.key, str(exc)))

        if i % PROGRESS_EVERY == 0 or i == len(districts):
            print(f"Progress: {i}/{len(districts)} districts staged", flush=True)

    staging_dir.mkdir(parents=True, exist_ok=True)
    report_path = staging_dir / "report.csv"
    with report_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=[
                "state",
                "district",
                "existing_count",
                "new_travel",
                "new_markets",
                "new_sights",
                "total",
                "few_places_flag",
            ],
        )
        writer.writeheader()
        for row in report_rows:
            writer.writerow({k: row[k] for k in writer.fieldnames})

    return report_rows, failures


def apply_staged(
    staging_dir: Path = STAGING_DIR,
    public_data: Path = PUBLIC_DATA,
    index_path: Path = INDEX_FILE,
) -> tuple[int, list[tuple[str, str]]]:
    """Validate every staged JSON parses, then copy into public/data and update index.json if needed."""
    if not staging_dir.exists():
        raise FileNotFoundError(f"Staging directory not found: {staging_dir}")

    to_copy: list[tuple[Path, Path, str, str]] = []
    failures: list[tuple[str, str]] = []

    for state_dir in sorted(staging_dir.iterdir()):
        if not state_dir.is_dir() or state_dir.name == "popularity":
            continue
        state_slug = state_dir.name
        for places_file in sorted(state_dir.glob("*-places.json")):
            dist_slug = places_file.name[: -len("-places.json")]
            pop_file = staging_dir / "popularity" / state_slug / f"{dist_slug}.json"
            try:
                json.loads(places_file.read_text(encoding="utf-8"))
                if pop_file.exists():
                    json.loads(pop_file.read_text(encoding="utf-8"))
            except Exception as exc:
                failures.append((f"{state_slug}/{dist_slug}", f"validation failed: {exc}"))
                continue

            to_copy.append(
                (places_file, public_data / state_slug / places_file.name, "places", f"{state_slug}/{dist_slug}")
            )
            if pop_file.exists():
                to_copy.append(
                    (pop_file, public_data / "popularity" / state_slug / pop_file.name, "popularity", f"{state_slug}/{dist_slug}")
                )

    index_data = json.loads(index_path.read_text(encoding="utf-8")) if index_path.exists() else {"districts": {}}
    index_changed = False
    applied_keys: set[str] = set()

    for src, dst, kind, key in to_copy:
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        applied_keys.add(key)
        entry = index_data.get("districts", {}).get(key)
        if entry is not None:
            if kind == "places" and not entry.get("hasPlaces"):
                entry["hasPlaces"] = True
                index_changed = True
            if kind == "popularity" and not entry.get("hasPopularity"):
                entry["hasPopularity"] = True
                index_changed = True

    if index_changed:
        atomic_write_json(index_path, index_data)

    return len(applied_keys), failures


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Add major places and crowd hubs to districts of India.")
    parser.add_argument("--pbf", type=Path, default=None, help="Path to *.osm.pbf (default: newest in D:\\Projects\\osm-data)")
    parser.add_argument("--districts", type=str, default=None, help='Comma-separated district names or state/district keys')
    parser.add_argument("--all", action="store_true", help="Process all districts in public/data/index.json")
    parser.add_argument("--apply", action="store_true", help="Validate and copy staged results into public/data/")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)

    if not args.all and not args.districts and not args.apply:
        print("Specify --districts \"Name,Name\" or --all (and optionally --apply).", file=sys.stderr)
        return 2

    if args.all or args.districts:
        pbf_path = args.pbf or find_newest_pbf(DEFAULT_PBF_DIR)
        if pbf_path is None or not pbf_path.exists():
            print(f"PBF file not found: {pbf_path}", file=sys.stderr)
            return 1

        filter_list = [x.strip() for x in args.districts.split(",")] if args.districts else None
        districts = load_districts_from_index(INDEX_FILE, PUBLIC_DATA, filter_districts=filter_list)
        if not districts:
            print("No matching districts found.", file=sys.stderr)
            return 1

        print(f"Loaded {len(districts)} districts. Reading {pbf_path} once...", flush=True)
        raw_features, roads = read_pbf_single_pass(pbf_path)
        print(f"Extracted {len(raw_features)} named features and {len(roads)} major/secondary/tertiary roads.", flush=True)

        candidates_by_district = assign_features_to_districts(raw_features, districts, roads=roads)
        report_rows, failures = stage_districts(districts, candidates_by_district)
        print(f"Staged {len(report_rows)} districts to {STAGING_DIR}", flush=True)
        if failures:
            print(f"Failures ({len(failures)}):", file=sys.stderr)
            for key, err in failures:
                print(f"  - {key}: {err}", file=sys.stderr)

    if args.apply:
        count, failures = apply_staged(STAGING_DIR, PUBLIC_DATA, INDEX_FILE)
        print(f"Applied {count} staged districts to {PUBLIC_DATA}", flush=True)
        if failures:
            print(f"Apply failures ({len(failures)}):", file=sys.stderr)
            for key, err in failures:
                print(f"  - {key}: {err}", file=sys.stderr)
            return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
