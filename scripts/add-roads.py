"""Extract and store compact OSM road shapes per district and road level.

Reads the .osm.pbf file ONCE, extracts four road levels (major, primary,
secondary, tertiary, including *_link roads), clips to each district boundary
(handling MultiPolygons and holes), merges connected segments without breaking
junctions, simplifies by ~10 m while anchoring shared junction endpoints, and
writes 5-decimal encoded polylines to:

  public/data/roads/{stateSlug}/{districtSlug}-{level}.json

Without --apply, writes only to scripts/output/roads-staging/ plus report.csv.

CLI:
  --pbf PATH              Path to *.osm.pbf (default: newest in D:\\Projects\\osm-data)
  --districts "A,B"       Comma-separated district names or state/district keys
  --all                   Process all districts in public/data/index.json
  --apply                 Validate and copy staged files into public/data/roads/
"""

from __future__ import annotations

import argparse
import csv
import gzip
import importlib.util
import json
import math
import os
import shutil
import sys
from collections import Counter
from pathlib import Path
from typing import Any

try:
    import osmium
except ImportError:
    osmium = None

try:
    import shapely
    from shapely.geometry import LineString, MultiLineString
    from shapely.ops import linemerge
    from shapely.strtree import STRtree
except ImportError:
    shapely = None
    LineString = None
    MultiLineString = None
    linemerge = None
    STRtree = None

# Reuse add-places.py helpers without changing its behaviour.
_ADD_PLACES_PATH = Path(__file__).resolve().parent / "add-places.py"
_spec = importlib.util.spec_from_file_location("add_places_helpers", _ADD_PLACES_PATH)
assert _spec is not None and _spec.loader is not None
_ap = importlib.util.module_from_spec(_spec)
sys.modules["add_places_helpers"] = _ap
_spec.loader.exec_module(_ap)

PUBLIC_DATA = _ap.PUBLIC_DATA
INDEX_FILE = _ap.INDEX_FILE
DEFAULT_PBF_DIR = _ap.DEFAULT_PBF_DIR
STAGING_DIR = Path(__file__).resolve().parent / "output" / "roads-staging"
ROADS_PUBLIC_DIR = PUBLIC_DATA / "roads"

LEVELS = ("major", "primary", "secondary", "tertiary")
SIMPLIFY_TOL_DEG = 10.0 / 111_320.0  # ~10 m
POLYLINE_PRECISION = 5
COORD_SCALE = 10**POLYLINE_PRECISION
PROGRESS_EVERY = 50

HIGHWAY_TO_LEVEL = {
    "motorway": "major",
    "motorway_link": "major",
    "trunk": "major",
    "trunk_link": "major",
    "primary": "primary",
    "primary_link": "primary",
    "secondary": "secondary",
    "secondary_link": "secondary",
    "tertiary": "tertiary",
    "tertiary_link": "tertiary",
}

SKIP_HIGHWAY_VALUES = frozenset({"construction", "proposed"})


def map_highway_level(tags: dict[str, str]) -> str | None:
    """Return 'major' | 'primary' | 'secondary' | 'tertiary' or None."""
    hw = (tags.get("highway") or "").strip().lower()
    if hw in SKIP_HIGHWAY_VALUES:
        return None
    if (tags.get("construction") or "").strip().lower() not in ("", "no", "false", "0"):
        return None
    if (tags.get("proposed") or "").strip().lower() not in ("", "no", "false", "0"):
        return None
    return HIGHWAY_TO_LEVEL.get(hw)


def _encode_signed(value: int) -> str:
    v = ~(value << 1) if value < 0 else (value << 1)
    chunks: list[str] = []
    while v >= 0x20:
        chunks.append(chr((0x20 | (v & 0x1F)) + 63))
        v >>= 5
    chunks.append(chr(v + 63))
    return "".join(chunks)


def encode_polyline(coords: list[tuple[float, float]], precision: int = POLYLINE_PRECISION) -> str:
    """Encode [(lng, lat), ...] into a standard 5-decimal Google polyline string."""
    scale = 10**precision
    out: list[str] = []
    prev_lat = 0
    prev_lng = 0
    for lng, lat in coords:
        lat_i = int(round(lat * scale))
        lng_i = int(round(lng * scale))
        out.append(_encode_signed(lat_i - prev_lat))
        out.append(_encode_signed(lng_i - prev_lng))
        prev_lat = lat_i
        prev_lng = lng_i
    return "".join(out)


def decode_polyline(encoded: str, precision: int = POLYLINE_PRECISION) -> list[tuple[float, float]]:
    """Decode a polyline string back into [(lng, lat), ...]."""
    scale = 10**precision
    coords: list[tuple[float, float]] = []
    idx = 0
    length = len(encoded)
    lat = 0
    lng = 0
    while idx < length:
        for is_lng in (False, True):
            shift = 0
            result = 0
            while True:
                if idx >= length:
                    break
                b = ord(encoded[idx]) - 63
                idx += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if (result & 1) else (result >> 1)
            if is_lng:
                lng += delta
            else:
                lat += delta
        coords.append((lng / scale, lat / scale))
    return coords


def extract_linestrings(geom: Any) -> list[Any]:
    """Extract all non-empty LineStrings from any shapely geometry."""
    if geom is None or geom.is_empty:
        return []
    gtype = geom.geom_type
    if gtype == "LineString":
        return [geom] if len(geom.coords) >= 2 else []
    if gtype == "MultiLineString":
        return [g for g in geom.geoms if len(g.coords) >= 2]
    if gtype == "GeometryCollection":
        out: list[Any] = []
        for g in geom.geoms:
            out.extend(extract_linestrings(g))
        return out
    return []


def approx_length_km(line: Any) -> float:
    """Approximate length in km of a WGS84 LineString."""
    coords = list(line.coords)
    total = 0.0
    for i in range(len(coords) - 1):
        lng1, lat1 = coords[i][0], coords[i][1]
        lng2, lat2 = coords[i + 1][0], coords[i + 1][1]
        total += _ap.haversine_m(lat1, lng1, lat2, lng2)
    return total / 1000.0


def merge_and_simplify_roads(
    segments: list[tuple[str, str, Any]],
    tolerance_deg: float = SIMPLIFY_TOL_DEG,
) -> list[tuple[str, str, Any]]:
    """Merge connected segments of the same (name, road_class) and simplify by ~10 m,
    anchoring exact endpoints so shared junction points remain connected.
    """
    if not segments:
        return []

    grouped: dict[tuple[str, str], list[Any]] = {}
    for name, road_class, line in segments:
        grouped.setdefault((name, road_class), []).append(line)

    merged_all: list[tuple[str, str, Any]] = []
    for (name, road_class), lines in sorted(grouped.items()):
        if len(lines) == 1:
            merged_lines = lines
        else:
            merged = linemerge(lines)
            merged_lines = extract_linestrings(merged)
        for ml in merged_lines:
            merged_all.append((name, road_class, ml))

    # Count quantized endpoints to identify shared junction points.
    def qpt(pt: tuple[float, float]) -> tuple[int, int]:
        return (int(round(pt[0] * COORD_SCALE)), int(round(pt[1] * COORD_SCALE)))

    ep_counts: Counter[tuple[int, int]] = Counter()
    for _, _, ml in merged_all:
        coords = list(ml.coords)
        ep_counts[qpt((coords[0][0], coords[0][1]))] += 1
        ep_counts[qpt((coords[-1][0], coords[-1][1]))] += 1

    simplified_out: list[tuple[str, str, Any]] = []
    for name, road_class, ml in merged_all:
        orig_coords = [(float(c[0]), float(c[1])) for c in ml.coords]
        start_pt = orig_coords[0]
        end_pt = orig_coords[-1]
        simp = ml.simplify(tolerance_deg, preserve_topology=True)
        simp_coords = [(float(c[0]), float(c[1])) for c in simp.coords]
        if len(simp_coords) < 2:
            simp_coords = [start_pt, end_pt]
        else:
            # Always keep exact start/end so shared junctions never open gaps.
            simp_coords[0] = start_pt
            simp_coords[-1] = end_pt
        simplified_out.append((name, road_class, LineString(simp_coords)))

    # Deterministic sort by name, road_class, start coords.
    simplified_out.sort(
        key=lambda item: (
            item[0],
            item[1],
            round(item[2].coords[0][1], POLYLINE_PRECISION),
            round(item[2].coords[0][0], POLYLINE_PRECISION),
        )
    )
    return simplified_out


def clip_roads_to_districts(
    roads: list[tuple[str, str, str, Any]],
    districts: list[Any],
) -> dict[str, dict[str, list[tuple[str, str, Any]]]]:
    """Clip (level, name, road_class, LineString) to district boundaries via STRtree."""
    dist_geoms = [d.geometry for d in districts]
    tree = STRtree(dist_geoms)

    out: dict[str, dict[str, list[tuple[str, str, Any]]]] = {
        d.key: {lvl: [] for lvl in LEVELS} for d in districts
    }

    for level, name, road_class, line in roads:
        if line is None or line.is_empty:
            continue
        hit_indices = tree.query(line)
        for idx in hit_indices:
            d = districts[int(idx)]
            if not d.geometry.intersects(line):
                continue
            clipped = d.geometry.intersection(line)
            for seg in extract_linestrings(clipped):
                out[d.key][level].append((name, road_class, seg))

    return out


def read_roads_pbf_single_pass(pbf_path: Path) -> list[tuple[str, str, str, Any]]:
    """Read the .osm.pbf file ONCE for all highway ways at the 4 target levels."""
    if osmium is None or shapely is None:
        sys.exit("osmium and shapely are required. Run with D:\\Projects\\osm-data\\venv\\Scripts\\python.exe")

    wkb = osmium.geom.WKBFactory()
    roads: list[tuple[str, str, str, Any]] = []

    reader = (
        osmium.FileProcessor(str(pbf_path))
        .with_locations()
        .with_filter(osmium.filter.KeyFilter("highway"))
    )

    for o in reader:
        if not o.is_way():
            continue
        tags = {k: v for k, v in o.tags}
        level = map_highway_level(tags)
        if level is None:
            continue
        name = (tags.get("name:en") or tags.get("name") or "").strip()
        road_class = (tags.get("highway") or "").strip().lower()
        try:
            line = shapely.from_wkb(wkb.create_linestring(o))
        except RuntimeError:
            continue
        if line.is_empty or len(line.coords) < 2:
            continue
        roads.append((level, name, road_class, line))

    return roads


def stage_roads(
    districts: list[Any],
    clipped_by_district: dict[str, dict[str, list[tuple[str, str, Any]]]],
    staging_dir: Path = STAGING_DIR,
) -> tuple[list[dict[str, Any]], list[tuple[str, str]]]:
    """Write staged road JSON files and report.csv without touching public/data."""
    report_rows: list[dict[str, Any]] = []
    failures: list[tuple[str, str]] = []

    for i, d in enumerate(districts, 1):
        try:
            row: dict[str, Any] = {"district": d.key}
            any_roads = False
            for lvl in LEVELS:
                segs = clipped_by_district.get(d.key, {}).get(lvl, [])
                merged = merge_and_simplify_roads(segs)
                km = sum(approx_length_km(line) for _, _, line in merged)
                payload = {
                    "level": lvl,
                    "roads": [
                        {
                            "n": name,
                            "c": road_class,
                            "p": encode_polyline([(float(c[0]), float(c[1])) for c in line.coords]),
                        }
                        for name, road_class, line in merged
                    ],
                }
                if merged:
                    any_roads = True
                text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
                raw_bytes = text.encode("utf-8")
                gz_bytes = len(gzip.compress(raw_bytes, compresslevel=6))

                out_path = staging_dir / d.state_slug / f"{d.district_slug}-{lvl}.json"
                _ap.atomic_write_text(out_path, text)

                row[f"{lvl}_km"] = round(km, 2)
                row[f"{lvl}_bytes"] = len(raw_bytes)
                row[f"{lvl}_gz"] = gz_bytes

            row["empty_flag"] = "" if any_roads else "EMPTY"
            report_rows.append(row)
        except Exception as exc:
            failures.append((d.key, str(exc)))

        if i % PROGRESS_EVERY == 0 or i == len(districts):
            print(f"Progress: {i}/{len(districts)} districts staged", flush=True)

    staging_dir.mkdir(parents=True, exist_ok=True)
    report_path = staging_dir / "report.csv"
    fieldnames = [
        "district",
        "major_km",
        "major_bytes",
        "major_gz",
        "primary_km",
        "primary_bytes",
        "primary_gz",
        "secondary_km",
        "secondary_bytes",
        "secondary_gz",
        "tertiary_km",
        "tertiary_bytes",
        "tertiary_gz",
        "empty_flag",
    ]
    with report_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for row in report_rows:
            writer.writerow(row)

    return report_rows, failures


def apply_staged_roads(
    staging_dir: Path = STAGING_DIR,
    dest_dir: Path = ROADS_PUBLIC_DIR,
) -> tuple[int, list[tuple[str, str]]]:
    """Validate staged road JSON files and copy them into public/data/roads/."""
    if not staging_dir.exists():
        raise FileNotFoundError(f"Staging directory not found: {staging_dir}")

    copied = 0
    failures: list[tuple[str, str]] = []
    for state_dir in sorted(staging_dir.iterdir()):
        if not state_dir.is_dir():
            continue
        for json_file in sorted(state_dir.glob("*.json")):
            try:
                json.loads(json_file.read_text(encoding="utf-8"))
            except Exception as exc:
                failures.append((f"{state_dir.name}/{json_file.name}", str(exc)))
                continue
            target = dest_dir / state_dir.name / json_file.name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(json_file, target)
            copied += 1

    return copied, failures


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Extract compact OSM road shapes per district.")
    parser.add_argument("--pbf", type=Path, default=None, help="Path to *.osm.pbf (default: newest in D:\\Projects\\osm-data)")
    parser.add_argument("--districts", type=str, default=None, help="Comma-separated district names or state/district keys")
    parser.add_argument("--all", action="store_true", help="Process all districts in public/data/index.json")
    parser.add_argument("--apply", action="store_true", help="Validate and copy staged files into public/data/roads/")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if not args.all and not args.districts and not args.apply:
        print("Specify --districts \"A,B\" or --all (and optionally --apply).", file=sys.stderr)
        return 2

    if args.all or args.districts:
        pbf_path = args.pbf or _ap.find_newest_pbf(DEFAULT_PBF_DIR)
        if pbf_path is None or not pbf_path.exists():
            print(f"PBF file not found: {pbf_path}", file=sys.stderr)
            return 1

        filter_list = [x.strip() for x in args.districts.split(",")] if args.districts else None
        districts = _ap.load_districts_from_index(INDEX_FILE, PUBLIC_DATA, filter_districts=filter_list)
        if not districts:
            print("No matching districts found.", file=sys.stderr)
            return 1

        print(f"Loaded {len(districts)} districts. Reading {pbf_path} once...", flush=True)
        roads = read_roads_pbf_single_pass(pbf_path)
        print(f"Extracted {len(roads)} highway ways across 4 levels.", flush=True)

        clipped = clip_roads_to_districts(roads, districts)
        report_rows, failures = stage_roads(districts, clipped)
        print(f"Staged {len(report_rows)} districts to {STAGING_DIR}", flush=True)
        if failures:
            print(f"Failures ({len(failures)}):", file=sys.stderr)
            for key, err in failures:
                print(f"  - {key}: {err}", file=sys.stderr)

    if args.apply:
        count, failures = apply_staged_roads(STAGING_DIR, ROADS_PUBLIC_DIR)
        print(f"Applied {count} staged road files to {ROADS_PUBLIC_DIR}", flush=True)
        if failures:
            print(f"Apply failures ({len(failures)}):", file=sys.stderr)
            for key, err in failures:
                print(f"  - {key}: {err}", file=sys.stderr)
            return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
