"""Build simplified district outlines and extend public/data/index.json with geo metadata.

Reads original unsimplified district polygons (`boundary_wkb`) from the cached OSM
extract (`D:\\Projects\\osm-data\\cache\\india-extract.pkl.gz`) and reuses the existing
state-nested structure under `public/data/`:
  - public/data/boundaries/{stateSlug}/{districtSlug}.json  (array with 1 GeoJSON geometry)
  - public/data/index.json  (adds bbox, centroid, labelPoint, neighbours per district)

Conventions (matching src/utils/geoHelpers.js):
  - bbox:       [south, west, north, east]
  - centroid:   [lat, lng]
  - labelPoint: [lat, lng] (guaranteed inside the district polygon)
  - neighbours: sorted list of "{stateSlug}/{districtSlug}" keys (original outlines
                touching or within 500 m; malformed HIDDEN_DISTRICT_KEYS excluded)

Usage:
  D:\\Projects\\osm-data\\venv\\Scripts\\python.exe scripts\\build-district-geo.py
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import os
import pickle
import sys
from pathlib import Path

import shapely
from shapely import make_valid, STRtree, wkb
from shapely.geometry import Point, Polygon
from shapely.ops import transform, unary_union

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent
PUBLIC_DATA = REPO_ROOT / "public" / "data"
BOUNDARIES_DIR = PUBLIC_DATA / "boundaries"
INDEX_FILE = PUBLIC_DATA / "index.json"
DEFAULT_CACHE = Path(r"D:\Projects\osm-data\cache\india-extract.pkl.gz")

EARTH_RADIUS_M = 6_371_000.0
SIMPLIFY_TOLERANCE_M = 100.0
SIMPLIFY_FALLBACK_TOLERANCE_M = 20.0
NEIGHBOUR_DISTANCE_M = 500.0
# Generous degree bbox expansion for STRtree candidate lookup (>1.2 km at 37 N)
CANDIDATE_BUFFER_DEG = 0.015

# Alias table mapping index.json keys -> pickle keys if names ever diverge.
# Never guess outlines; add verified mappings here instead.
DISTRICT_GEO_ALIASES: dict[str, str] = {}

# Mirrors src/data/districtAliases.js HIDDEN_DISTRICT_KEYS (malformed OSM entries).
HIDDEN_DISTRICT_KEYS: frozenset[str] = frozenset(
    {
        "kerala/alamkode-grama-panchayath-malappuram",
        "uttar-pradesh/security-men-path-way",
    }
)


def atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def extract_polygonal(geom):
    if geom is None or geom.is_empty:
        return None
    if not geom.is_valid:
        geom = make_valid(geom)
    if geom.geom_type in ("Polygon", "MultiPolygon"):
        return geom
    if geom.geom_type == "GeometryCollection":
        polys = [
            g for g in geom.geoms if g.geom_type in ("Polygon", "MultiPolygon") and not g.is_empty
        ]
        if not polys:
            return None
        merged = unary_union(polys)
        return merged if merged.geom_type in ("Polygon", "MultiPolygon") and not merged.is_empty else None
    return None


def make_local_projection(lon0: float, lat0: float):
    m_per_deg_lat = math.radians(1.0) * EARTH_RADIUS_M
    m_per_deg_lon = m_per_deg_lat * max(0.1, math.cos(math.radians(lat0)))

    def to_meters(x, y, z=None):
        return (x - lon0) * m_per_deg_lon, (y - lat0) * m_per_deg_lat

    def to_lonlat(x, y, z=None):
        return x / m_per_deg_lon + lon0, y / m_per_deg_lat + lat0

    return to_meters, to_lonlat


def round_coords(obj, decimals: int = 5):
    if isinstance(obj, list):
        if len(obj) == 2 and isinstance(obj[0], (int, float)) and isinstance(obj[1], (int, float)):
            return [round(obj[0], decimals), round(obj[1], decimals)]
        return [round_coords(item, decimals) for item in obj]
    return obj


def simplify_metric_100m(raw_geom):
    """Simplify polygon in local metric coordinates (~100 m), keeping valid polygonal geometry."""
    c = raw_geom.centroid
    to_m, to_ll = make_local_projection(c.x, c.y)
    geom_m = transform(to_m, raw_geom)

    for tol_m, label in (
        (SIMPLIFY_TOLERANCE_M, "100m"),
        (SIMPLIFY_FALLBACK_TOLERANCE_M, "20m"),
        (0.0, "raw"),
    ):
        cand_m = geom_m if tol_m == 0.0 else geom_m.simplify(tol_m, preserve_topology=True)
        cand_m = extract_polygonal(cand_m)
        if cand_m is None or cand_m.area <= 0:
            continue
        cand_ll = extract_polygonal(transform(to_ll, cand_m))
        if cand_ll is None or cand_ll.area <= 0:
            continue
        geo_dict = json.loads(shapely.to_geojson(cand_ll))
        geo_dict["coordinates"] = round_coords(geo_dict["coordinates"], 5)
        rounded_geom = extract_polygonal(shapely.from_geojson(json.dumps(geo_dict)))
        if rounded_geom is not None and rounded_geom.area > 0:
            return rounded_geom, geo_dict, label

    return None, None, "failed"


def count_vertices(geo_dict: dict) -> int:
    total = 0
    if geo_dict["type"] == "Polygon":
        for ring in geo_dict["coordinates"]:
            total += len(ring)
    elif geo_dict["type"] == "MultiPolygon":
        for poly in geo_dict["coordinates"]:
            for ring in poly:
                total += len(ring)
    return total


def largest_polygon(geom) -> Polygon:
    if geom.geom_type == "Polygon":
        return geom
    return max(geom.geoms, key=lambda g: g.area)


def compute_label_point(simplified_geom, raw_geom) -> list[float]:
    """Return [lat, lng] guaranteed strictly inside the district polygon (and visually centred)."""
    poly = largest_polygon(simplified_geom)
    candidates: list[Point] = []

    # Try pole of inaccessibility (maximum inscribed circle center) in local meters first.
    try:
        c = poly.centroid
        to_m, to_ll = make_local_projection(c.x, c.y)
        poly_m = transform(to_m, poly)
        mic_tol = max(10.0, math.sqrt(max(poly_m.area, 1.0)) * 0.01)
        mic_line = shapely.maximum_inscribed_circle(poly_m, tolerance=mic_tol)
        if mic_line is not None and not mic_line.is_empty:
            pt_m = Point(mic_line.coords[0])
            candidates.append(transform(to_ll, pt_m))
    except Exception:
        pass

    candidates.append(poly.representative_point())
    candidates.append(simplified_geom.representative_point())
    candidates.append(raw_geom.representative_point())

    # Prefer 5-decimal rounded coords that stay strictly inside both simplified and raw geometries.
    for pt in candidates:
        rlon = round(float(pt.x), 5)
        rlat = round(float(pt.y), 5)
        rpt = Point(rlon, rlat)
        if simplified_geom.contains(rpt) and raw_geom.contains(rpt):
            return [rlat, rlon]

    # Fallback: strictly inside simplified polygon at 5 or 7 decimals.
    for decimals in (5, 7):
        for pt in candidates:
            rlon = round(float(pt.x), decimals)
            rlat = round(float(pt.y), decimals)
            rpt = Point(rlon, rlat)
            if simplified_geom.contains(rpt):
                return [rlat, rlon]

    pt = simplified_geom.representative_point()
    return [float(pt.y), float(pt.x)]


def pair_distance_meters(geom_a, geom_b) -> float:
    """Distance in meters between two original unsimplified polygons using local midpoint plane."""
    if geom_a.intersects(geom_b):
        return 0.0
    minx = min(geom_a.bounds[0], geom_b.bounds[0])
    miny = min(geom_a.bounds[1], geom_b.bounds[1])
    maxx = max(geom_a.bounds[2], geom_b.bounds[2])
    maxy = max(geom_a.bounds[3], geom_b.bounds[3])
    lon0 = (minx + maxx) / 2.0
    lat0 = (miny + maxy) / 2.0
    to_m, _ = make_local_projection(lon0, lat0)
    return float(transform(to_m, geom_a).distance(transform(to_m, geom_b)))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=DEFAULT_CACHE)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    if not args.cache.exists():
        raise SystemExit(f"Missing OSM extract cache: {args.cache}")
    if not INDEX_FILE.exists():
        raise SystemExit(f"Missing index file: {INDEX_FILE}")

    index_payload = json.loads(INDEX_FILE.read_text(encoding="utf-8"))
    districts_index: dict[str, dict] = index_payload["districts"]

    print(f"Loading extract cache: {args.cache}")
    with gzip.open(args.cache, "rb") as fh:
        cache = pickle.load(fh)
    pkl_districts: dict[str, dict] = cache["districts"]

    keys = sorted(districts_index.keys())
    raw_geoms: dict[str, object] = {}
    simplified_geoms: dict[str, object] = {}
    no_outline: list[str] = []
    simplify_fallbacks: list[tuple[str, str]] = []
    boundaries_written = 0

    for key in keys:
        entry = districts_index[key]
        pkl_key = DISTRICT_GEO_ALIASES.get(key, key)
        record = pkl_districts.get(pkl_key)
        raw_wkb = record.get("boundary_wkb") if record else None
        if not raw_wkb:
            no_outline.append(key)
            continue

        raw_geom = extract_polygonal(wkb.loads(raw_wkb))
        if raw_geom is None or raw_geom.area <= 0:
            no_outline.append(key)
            continue

        simp_geom, geo_dict, label = simplify_metric_100m(raw_geom)
        if simp_geom is None or geo_dict is None:
            no_outline.append(key)
            continue

        if label != "100m":
            simplify_fallbacks.append((key, label))

        raw_geoms[key] = raw_geom
        simplified_geoms[key] = (simp_geom, geo_dict)

        out_path = BOUNDARIES_DIR / entry["stateSlug"] / f"{entry['districtSlug']}.json"
        if not args.dry_run:
            atomic_write_text(
                out_path,
                json.dumps([geo_dict], separators=(",", ":"), ensure_ascii=False),
            )
            boundaries_written += 1

    # Compute neighbours from ORIGINAL unsimplified outlines (touching or <= 500 m).
    # Exclude malformed HIDDEN_DISTRICT_KEYS from neighbour graphs.
    active_keys = [k for k in keys if k in raw_geoms and k not in HIDDEN_DISTRICT_KEYS]
    active_geoms = [raw_geoms[k] for k in active_keys]
    tree = STRtree(active_geoms)
    neighbours: dict[str, set[str]] = {k: set() for k in active_keys}

    print(f"Computing neighbours (<= {NEIGHBOUR_DISTANCE_M:.0f} m) for {len(active_keys)} districts...")
    checked_pairs = 0
    for i, key_a in enumerate(active_keys):
        geom_a = active_geoms[i]
        candidates = tree.query(geom_a.envelope.buffer(CANDIDATE_BUFFER_DEG))
        for j_raw in candidates:
            j = int(j_raw)
            if j <= i:
                continue
            key_b = active_keys[j]
            geom_b = active_geoms[j]
            checked_pairs += 1
            if pair_distance_meters(geom_a, geom_b) <= NEIGHBOUR_DISTANCE_M:
                neighbours[key_a].add(key_b)
                neighbours[key_b].add(key_a)

    # Extend public/data/index.json entries in place.
    updated_districts: dict[str, dict] = {}
    no_neighbours: list[str] = []
    hidden_present: list[str] = []
    outside_label_points: list[str] = []

    for key in keys:
        entry = dict(districts_index[key])
        if key in raw_geoms and key in simplified_geoms:
            raw_geom = raw_geoms[key]
            simp_geom, _ = simplified_geoms[key]
            west, south, east, north = raw_geom.bounds
            c = raw_geom.centroid
            label_lat, label_lng = compute_label_point(simp_geom, raw_geom)
            if not simp_geom.contains(Point(label_lng, label_lat)):
                outside_label_points.append(key)

            entry["hasBoundary"] = True
            entry["bbox"] = [round(south, 5), round(west, 5), round(north, 5), round(east, 5)]
            entry["centroid"] = [round(float(c.y), 5), round(float(c.x), 5)]
            entry["labelPoint"] = [label_lat, label_lng]
            if key in HIDDEN_DISTRICT_KEYS:
                hidden_present.append(key)
                entry["neighbours"] = []
            else:
                nb = sorted(neighbours.get(key, set()))
                entry["neighbours"] = nb
                if not nb:
                    no_neighbours.append(key)
        else:
            entry["hasBoundary"] = False
            entry["neighbours"] = []
            no_neighbours.append(key)
        updated_districts[key] = entry

    new_index = {
        **index_payload,
        "count": len(updated_districts),
        "districts": updated_districts,
    }

    if not args.dry_run:
        # Compact JSON keeps index.json fast to download and parse.
        atomic_write_text(
            INDEX_FILE,
            json.dumps(new_index, separators=(",", ":"), ensure_ascii=False),
        )

    total_edges = sum(len(v) for v in neighbours.values()) // 2
    print(f"\n=== SUMMARY ({'DRY RUN' if args.dry_run else 'WRITTEN'}) ===")
    print(f"Districts in index: {len(keys)}")
    print(f"Boundaries written: {boundaries_written}")
    print(f"Candidate pairs checked: {checked_pairs} | Neighbour edges (<=500 m): {total_edges}")
    print(f"Simplify fallbacks ({len(simplify_fallbacks)}): {simplify_fallbacks}")
    print(f"Label points outside simplified polygon ({len(outside_label_points)}): {outside_label_points}")
    print(f"Districts with NO outline ({len(no_outline)}): {no_outline}")
    print(f"Hidden malformed OSM entries excluded from neighbours ({len(hidden_present)}): {hidden_present}")
    print(f"Active districts with NO neighbours ({len(no_neighbours)}): {no_neighbours}")
    if not args.dry_run:
        print(f"index.json size: {INDEX_FILE.stat().st_size:,} bytes")

    spot_checks = [
        "odisha/puri",
        "odisha/khordha",
        "karnataka/bengaluru-urban",
        "maharashtra/mumbai-suburban",
        "west-bengal/kolkata",
        "west-bengal/paschim-bardhaman",
    ]
    print("\n=== SPOT CHECKS ===")
    for k in spot_checks:
        entry = updated_districts[k]
        simp_geom, geo_dict = simplified_geoms[k]
        raw_geom = raw_geoms[k]
        fp = BOUNDARIES_DIR / entry["stateSlug"] / f"{entry['districtSlug']}.json"
        area_ratio = simp_geom.area / raw_geom.area if raw_geom.area > 0 else 0.0
        lp = entry["labelPoint"]
        print(
            f"  {k}: {geo_dict['type']} verts={count_vertices(geo_dict)} "
            f"bytes={fp.stat().st_size:,} area_ratio={area_ratio:.4f} "
            f"label_inside={simp_geom.contains(Point(lp[1], lp[0]))} "
            f"neighbours({len(entry['neighbours'])})={entry['neighbours']}"
        )


if __name__ == "__main__":
    main()
