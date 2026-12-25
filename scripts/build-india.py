"""Generalized, single-pass, resumable all-India place pipeline.

Uses a single Geofabrik india-latest.osm.pbf (no cross-zone merge logic).
Outputs are namespaced by {state_slug}/{district_slug}. Existing Odisha files
under public/data/odisha/ (and matching popularity/boundaries/output paths) are
treated as preserved and never overwritten unless --include-preserved is passed.

Phases:
  extract   Single Osmium pass over india-latest.osm.pbf -> cache + boundaries + index.json
  wikidata  Resumable SPARQL enrichment (FILTER(?links > 0) + batched VALUES) -> JSON exports
  audit     Generate scripts/output/audit-report.{json,md}
"""

import argparse
import ctypes
import gzip
import json
import math
import os
import pickle
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from ctypes import wintypes
from datetime import datetime, timezone
from difflib import SequenceMatcher
from pathlib import Path

try:
    import osmium
    import shapely
    from shapely.ops import unary_union
except ImportError:
    osmium = None
    shapely = None
    unary_union = None

sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent
PUBLIC_DATA = REPO_ROOT / "public" / "data"
OUTPUT_DIR = HERE / "output"
OVERRIDES_FILE = HERE / "overrides.json"
RUN_STATE_FILE = OUTPUT_DIR / "run-state.json"
INDEX_FILE = PUBLIC_DATA / "index.json"
AUDIT_JSON_FILE = OUTPUT_DIR / "audit-report.json"
AUDIT_MD_FILE = OUTPUT_DIR / "audit-report.md"

DEFAULT_PBF = Path(r"D:\Projects\osm-data\india-latest.osm.pbf")
DEFAULT_CACHE = Path(r"D:\Projects\osm-data\cache\india-extract.pkl.gz")
DEFAULT_USER_AGENT = "NoCrowd-PlaceBuilder/1.0 (https://github.com/kumararyan0902/No-Crowd)"
WIKIDATA_ENDPOINT = "https://query.wikidata.org/sparql"

TOP = 5
BATCH_SIZE = 25
VALUES_CHUNK_SIZE = 200
TYPES = [
    ("attraction", r"caves?|zoo|zoological (?:garden|park)"),
    ("worship", r"temple|shrine|mosque|church|monastery|matha|gurdwara"),
    ("beach", r"beach"),
    ("museum", r"museum"),
    ("market", r"market|bazaar"),
    (
        "attraction",
        r"lake|lagoon|island|fort|monument|archaeological site|tourist attraction|zoo|sanctuary|waterfall|heritage",
    ),
]
BASE_STOP_WORDS = {"shree", "shri", "sri", "temple", "mandir", "the"}


def slugify_segment(value: str) -> str:
    s = unicodedata.normalize("NFKD", str(value or ""))
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower().replace("&", " and ")
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"^(?:nct of|union territory of|state of|district)\s+", "", s)
    s = re.sub(r"\s+district$", "", s)
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def clean_district_display(raw: str) -> str:
    s = re.sub(r"\s+district$", "", str(raw or "").strip(), flags=re.I)
    s = re.sub(r"^district\s+", "", s, flags=re.I)
    return s.strip()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def atomic_write_json(path: Path, data) -> None:
    atomic_write_text(path, json.dumps(data, indent=2, ensure_ascii=False))


def get_process_memory_mb():
    if os.name != "nt":
        return None
    try:
        class PMC_EX(ctypes.Structure):
            _fields_ = [
                ("cb", wintypes.DWORD),
                ("PageFaultCount", wintypes.DWORD),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
                ("PrivateUsage", ctypes.c_size_t),
            ]

        k32 = ctypes.WinDLL("kernel32", use_last_error=True)
        k32.GetCurrentProcess.restype = wintypes.HANDLE
        k32.K32GetProcessMemoryInfo.argtypes = [
            wintypes.HANDLE,
            ctypes.POINTER(PMC_EX),
            wintypes.DWORD,
        ]
        k32.K32GetProcessMemoryInfo.restype = wintypes.BOOL
        p = PMC_EX()
        p.cb = ctypes.sizeof(PMC_EX)
        if not k32.K32GetProcessMemoryInfo(k32.GetCurrentProcess(), ctypes.byref(p), p.cb):
            return None
        return {
            "current_ws_mib": round(p.WorkingSetSize / 1048576, 1),
            "peak_ws_mib": round(p.PeakWorkingSetSize / 1048576, 1),
            "peak_commit_mib": round(p.PeakPagefileUsage / 1048576, 1),
        }
    except Exception:
        return None


def osm_type(tags):
    if tags.get("amenity") == "place_of_worship":
        return "worship"
    if tags.get("natural") == "beach":
        return "beach"
    name = tags.get("name:en") or tags.get("name") or ""
    if (
        tags.get("amenity") == "marketplace"
        or tags.get("shop") == "mall"
        or (
            tags.get("landuse") in ("retail", "commercial")
            and re.search(r"\b(market|bazaa?r|haa?t|hatt)\b", name, re.I)
        )
    ):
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


def extract_polygonal(geom):
    if geom.is_empty:
        return None
    if geom.geom_type in ("Polygon", "MultiPolygon"):
        return geom
    if geom.geom_type == "GeometryCollection":
        polys = [g for g in geom.geoms if g.geom_type in ("Polygon", "MultiPolygon") and not g.is_empty]
        if not polys:
            return None
        merged = unary_union(polys)
        return merged if merged.geom_type in ("Polygon", "MultiPolygon") and not merged.is_empty else None
    return None


def repair_polygon(geom):
    if geom.is_valid:
        return geom, False
    repaired = extract_polygonal(shapely.make_valid(geom))
    if repaired is not None and repaired.is_valid:
        return repaired, True
    buffered = extract_polygonal(geom.buffer(0))
    if buffered is not None and buffered.is_valid:
        return buffered, True
    return None, True


def simplify_boundary(shape):
    for tol, label in ((0.001, "0.001"), (0.0002, "0.0002"), (0.0, "raw")):
        cand = shape if tol == 0.0 else shape.simplify(tol, preserve_topology=True)
        cand = extract_polygonal(cand)
        if cand is not None and cand.area > 0:
            return cand, label
    return None, "failed"


def discover_preserved_keys() -> set[str]:
    """Treat existing Odisha static files as preserved so they are never overwritten."""
    preserved = set()
    odisha_places = PUBLIC_DATA / "odisha"
    if odisha_places.exists():
        for f in odisha_places.glob("*-places.json"):
            d_slug = f.name[: -len("-places.json")]
            preserved.add(f"odisha/{d_slug}")
    return preserved


def load_run_state() -> dict:
    if RUN_STATE_FILE.exists():
        return json.loads(RUN_STATE_FILE.read_text(encoding="utf-8"))
    return {"created_at": now_iso(), "updated_at": now_iso(), "districts": {}}


def save_run_state(state: dict) -> None:
    state["updated_at"] = now_iso()
    atomic_write_json(RUN_STATE_FILE, state)


def seed_run_state_with_preserved(state: dict, preserved_keys: set[str], districts_meta: dict) -> None:
    entries = state.setdefault("districts", {})
    for key in sorted(preserved_keys):
        if key not in entries:
            meta = districts_meta.get(key, {})
            entries[key] = {
                "state_name": meta.get("state_name", "Odisha"),
                "district_name": meta.get("district_name", key.split("/", 1)[1]),
                "wikidata": meta.get("wikidata"),
                "status": "preserved",
                "attempts": 0,
                "updated_at": now_iso(),
            }


def write_data_index(districts_meta: dict | None = None) -> None:
    """Scan public/data/ and write public/data/index.json without any hard-coded lists."""
    entries: dict[str, dict] = {}

    def ensure(state_slug: str, dist_slug: str) -> dict:
        key = f"{state_slug}/{dist_slug}"
        if key not in entries:
            meta = (districts_meta or {}).get(key, {})
            entries[key] = {
                "state": meta.get("state_name") or state_slug.replace("-", " ").title(),
                "district": meta.get("district_name") or dist_slug.replace("-", " ").title(),
                "stateSlug": state_slug,
                "districtSlug": dist_slug,
                "hasPlaces": False,
                "hasPopularity": False,
                "hasBoundary": False,
            }
        return entries[key]

    if PUBLIC_DATA.exists():
        for state_dir in sorted(PUBLIC_DATA.iterdir()):
            if not state_dir.is_dir() or state_dir.name in ("boundaries", "popularity"):
                continue
            for pf in sorted(state_dir.glob("*-places.json")):
                dist_slug = pf.name[: -len("-places.json")]
                ensure(state_dir.name, dist_slug)["hasPlaces"] = True

        pop_root = PUBLIC_DATA / "popularity"
        if pop_root.exists():
            for state_dir in sorted(pop_root.iterdir()):
                if not state_dir.is_dir():
                    continue
                for f in sorted(state_dir.glob("*.json")):
                    ensure(state_dir.name, f.stem)["hasPopularity"] = True

        bnd_root = PUBLIC_DATA / "boundaries"
        if bnd_root.exists():
            for state_dir in sorted(bnd_root.iterdir()):
                if not state_dir.is_dir():
                    continue
                for f in sorted(state_dir.glob("*.json")):
                    ensure(state_dir.name, f.stem)["hasBoundary"] = True

    index_payload = {
        "generatedAt": now_iso(),
        "count": len(entries),
        "districts": dict(sorted(entries.items())),
    }
    atomic_write_json(INDEX_FILE, index_payload)
    print(f"Wrote {INDEX_FILE} ({len(entries)} districts)")


def phase_extract(args) -> None:
    if osmium is None or shapely is None:
        sys.exit("osmium and shapely are required. Run with D:\\Projects\\osm-data\\venv\\Scripts\\python.exe")

    pbf = Path(args.pbf)
    cache_path = Path(args.cache)
    if not pbf.exists():
        sys.exit(f"PBF not found: {pbf}")

    stat = pbf.stat()
    preserved_keys = discover_preserved_keys()
    print(f"Scanning {pbf} ({stat.st_size / 1048576:.2f} MiB) in a single pass...", flush=True)

    wkb = osmium.geom.WKBFactory()
    t0 = time.perf_counter()

    india_polys = []
    admin4_raw = []
    admin4_rels = {}  # state_slug -> {"name", "iso", "wikidata", "subareas"}
    admin5_raw = []
    admin5_rels_seen = {}  # rel_id -> {"name", "wikidata"}
    pois = []  # (osm_id, name, kind, lon, lat, wikidata, detail, container_idx_or_None)
    containers_wkb = []

    diagnostics = {
        "unnamed_admin4_skipped": 0,
        "unnamed_admin5_skipped": 0,
        "invalid_admin4_dropped": [],
        "invalid_admin5_dropped": [],
        "repaired_admin4": [],
        "repaired_admin5": [],
        "broken_admin4_relations": [],
        "missing_subarea_district_outlines": [],
        "non_india_admin4_dropped": [],
        "duplicate_admin4_slugs": [],
        "unmatched_admin5": [],
        "duplicate_district_slugs": [],
        "admin4_single_district_fallbacks": [],
        "admin5_matched_via_subarea": 0,
        "missing_wikidata": [],
        "simplify_fallbacks": [],
        "outside_all_districts_poi_count": 0,
        "geometry_runtime_errors": 0,
    }

    reader = (
        osmium.FileProcessor(str(pbf))
        .with_areas()
        .with_filter(
            osmium.filter.KeyFilter(
                "boundary",
                "tourism",
                "natural",
                "amenity",
                "shop",
                "landuse",
                "railway",
                "aeroway",
            )
        )
    )

    for o in reader:
        t = o.tags
        if o.is_relation() and t.get("boundary") == "administrative":
            lvl = t.get("admin_level")
            name = (t.get("name:en") or t.get("name") or "").strip()
            if lvl == "4" and (t.get("ISO3166-2") or "").startswith("IN-") and name:
                s_slug = slugify_segment(name)
                subareas = [m.ref for m in o.members if m.type == "r" and m.role == "subarea"]
                admin4_rels[s_slug] = {
                    "rel_id": o.id,
                    "name": name,
                    "state_slug": s_slug,
                    "iso": t.get("ISO3166-2") or "",
                    "wikidata": t.get("wikidata") or "",
                    "subareas": subareas,
                }
            elif lvl == "5" and name:
                admin5_rels_seen[o.id] = {
                    "name": name,
                    "wikidata": t.get("wikidata") or "",
                }
            continue

        if o.is_area() and t.get("boundary") == "administrative":
            lvl = t.get("admin_level")
            if lvl in ("2", "4", "5"):
                try:
                    raw_shape = extract_polygonal(shapely.from_wkb(wkb.create_multipolygon(o)))
                except RuntimeError:
                    diagnostics["geometry_runtime_errors"] += 1
                    continue
                if raw_shape is None:
                    continue

                if lvl == "2":
                    if t.get("ISO3166-1") == "IN" or t.get("wikidata") == "Q668":
                        fixed, _ = repair_polygon(raw_shape)
                        if fixed is not None:
                            india_polys.append(fixed)
                    continue

                name = (t.get("name:en") or t.get("name") or "").strip()
                if lvl == "4":
                    if not name:
                        diagnostics["unnamed_admin4_skipped"] += 1
                        continue
                    fixed, was_repaired = repair_polygon(raw_shape)
                    if fixed is None:
                        diagnostics["invalid_admin4_dropped"].append(name)
                        continue
                    if was_repaired:
                        diagnostics["repaired_admin4"].append(name)
                    admin4_raw.append(
                        {
                            "name": name,
                            "state_slug": slugify_segment(name),
                            "iso": t.get("ISO3166-2") or "",
                            "wikidata": t.get("wikidata") or "",
                            "shape": fixed,
                        }
                    )
                    continue

                if lvl == "5":
                    if not name:
                        diagnostics["unnamed_admin5_skipped"] += 1
                        continue
                    fixed, was_repaired = repair_polygon(raw_shape)
                    if fixed is None:
                        diagnostics["invalid_admin5_dropped"].append(name)
                        continue
                    if was_repaired:
                        diagnostics["repaired_admin5"].append(name)
                    admin5_raw.append(
                        {
                            "rel_id": None if o.from_way() else o.orig_id(),
                            "osm_name": name,
                            "district_name": clean_district_display(name),
                            "wikidata": t.get("wikidata") or "",
                            "shape": fixed,
                        }
                    )
                    continue

        if o.is_way() and o.is_closed():
            continue
        kind = osm_type(t)
        name = (t.get("name:en") or t.get("name") or "").strip()
        if not (kind and name):
            continue

        container_idx = None
        try:
            if o.is_node():
                osm_id = f"node/{o.id}"
                lon, lat = o.location.lon, o.location.lat
            elif o.is_area():
                osm_id = f"{'way' if o.from_way() else 'relation'}/{o.orig_id()}"
                raw_wkb = wkb.create_multipolygon(o)
                shape = shapely.from_wkb(raw_wkb)
                if shape.is_empty:
                    continue
                rp = shape.representative_point()
                lon, lat = rp.x, rp.y
                if (
                    t.get("tourism") in ("zoo", "theme_park", "attraction", "museum")
                    or t.get("amenity") == "place_of_worship"
                ):
                    container_idx = len(containers_wkb)
                    containers_wkb.append(raw_wkb)
            elif o.is_way():
                osm_id = f"way/{o.id}"
                coords = [(n.lon, n.lat) for n in o.nodes if n.location.valid()]
                if not coords:
                    continue
                rp = shapely.MultiPoint(coords).centroid
                if rp.is_empty:
                    continue
                lon, lat = rp.x, rp.y
            else:
                continue
        except RuntimeError:
            diagnostics["geometry_runtime_errors"] += 1
            continue

        pois.append((osm_id, name, kind, lon, lat, t.get("wikidata") or None, len(t), container_idx))

    t1 = time.perf_counter()
    print(
        f"Single pass complete in {t1 - t0:.2f}s: "
        f"admin2_IN={len(india_polys)}, admin4={len(admin4_raw)}, admin5={len(admin5_raw)}, "
        f"pois={len(pois)}, containers={len(containers_wkb)}",
        flush=True,
    )

    # Filter admin_level=4 to India only (ISO3166-2 starts with IN- OR inside India admin_level=2)
    india_union = unary_union(india_polys) if india_polys else None
    if india_union is not None:
        shapely.prepare(india_union)

    states_by_slug = {}
    for st in admin4_raw:
        iso = st["iso"]
        is_india = iso.startswith("IN-")
        if not is_india and india_union is not None:
            is_india = bool(india_union.covers(st["shape"].representative_point()))
        if not is_india:
            diagnostics["non_india_admin4_dropped"].append(
                {"name": st["name"], "iso": iso, "wikidata": st["wikidata"], "area": round(st["shape"].area, 4)}
            )
            continue
        slug = st["state_slug"]
        if not slug:
            continue
        prev = states_by_slug.get(slug)
        if prev is not None:
            diagnostics["duplicate_admin4_slugs"].append(
                {
                    "state_slug": slug,
                    "kept": prev["name"] if prev["shape"].area >= st["shape"].area else st["name"],
                    "kept_area": round(max(prev["shape"].area, st["shape"].area), 4),
                    "dropped_area": round(min(prev["shape"].area, st["shape"].area), 4),
                }
            )
            if st["shape"].area > prev["shape"].area:
                states_by_slug[slug] = st
        else:
            states_by_slug[slug] = st

    states_list = sorted(states_by_slug.values(), key=lambda s: s["state_slug"])
    state_shapes = [s["shape"] for s in states_list]
    state_tree = shapely.STRtree(state_shapes)
    for s in state_shapes:
        shapely.prepare(s)

    # Generic fallback map for IN-* admin_level=4 relations whose outer polygon failed to close
    subarea_to_state = {}
    for s_slug, meta in admin4_rels.items():
        if s_slug not in states_by_slug:
            diagnostics["broken_admin4_relations"].append(
                {
                    "state_slug": s_slug,
                    "name": meta["name"],
                    "iso": meta["iso"],
                    "wikidata": meta["wikidata"],
                    "subarea_count": len(meta["subareas"]),
                }
            )
        for rid in meta["subareas"]:
            subarea_to_state[rid] = meta

    print(
        f"Indian states/UTs with valid polygons: {len(states_list)} "
        f"(+{len(diagnostics['broken_admin4_relations'])} via relation/subarea metadata)",
        flush=True,
    )

    # Assign admin_level=5 districts to Indian states/UTs (spatial first, then IN-* subarea fallback)
    districts_by_key = {}
    state_child_counts = {s["state_slug"]: 0 for s in states_list}
    for s_slug in admin4_rels:
        state_child_counts.setdefault(s_slug, 0)
    built_admin5_rel_ids = set()

    for d in admin5_raw:
        if d["rel_id"] is not None:
            built_admin5_rel_ids.add(d["rel_id"])
        rp = d["shape"].representative_point()
        cand_idxs = state_tree.query(rp, predicate="intersects")
        matched_state = None
        for idx in sorted(cand_idxs, key=lambda i: state_shapes[int(i)].area):
            if state_shapes[int(idx)].covers(rp):
                matched_state = states_list[int(idx)]
                break
        if matched_state is None and d["rel_id"] in subarea_to_state:
            matched_state = subarea_to_state[d["rel_id"]]
            diagnostics["admin5_matched_via_subarea"] += 1
        if matched_state is None:
            diagnostics["unmatched_admin5"].append(
                {"rel_id": d["rel_id"], "name": d["osm_name"], "wikidata": d["wikidata"], "area": round(d["shape"].area, 4)}
            )
            continue

        state_slug = matched_state["state_slug"]
        dist_slug = slugify_segment(d["district_name"])
        if not dist_slug:
            continue
        state_child_counts[state_slug] += 1
        key = f"{state_slug}/{dist_slug}"
        entry = {
            "state_name": matched_state["name"],
            "district_name": d["district_name"],
            "osm_name": d["osm_name"],
            "state_slug": state_slug,
            "district_slug": dist_slug,
            "wikidata": d["wikidata"] or None,
            "admin_level": "5",
            "flags": [],
            "area_sqdeg": d["shape"].area,
            "shape": d["shape"],
            "osm_pois": [],
            "containers_wkb": {},
        }
        prev = districts_by_key.get(key)
        if prev is not None:
            bigger, smaller = (entry, prev) if entry["area_sqdeg"] > prev["area_sqdeg"] else (prev, entry)
            diagnostics["duplicate_district_slugs"].append(
                {
                    "key": key,
                    "kept_osm_name": bigger["osm_name"],
                    "kept_wikidata": bigger["wikidata"],
                    "kept_area": round(bigger["area_sqdeg"], 4),
                    "dropped_osm_name": smaller["osm_name"],
                    "dropped_wikidata": smaller["wikidata"],
                    "dropped_area": round(smaller["area_sqdeg"], 4),
                }
            )
            districts_by_key[key] = bigger
        else:
            districts_by_key[key] = entry

    # Generic rule: treat any Indian admin_level=4 state/UT with 0 admin_level=5 children as 1 district
    for st in states_list:
        s_slug = st["state_slug"]
        if state_child_counts[s_slug] == 0:
            d_slug = s_slug
            key = f"{s_slug}/{d_slug}"
            districts_by_key[key] = {
                "state_name": st["name"],
                "district_name": st["name"],
                "osm_name": st["name"],
                "state_slug": s_slug,
                "district_slug": d_slug,
                "wikidata": st["wikidata"] or None,
                "admin_level": "4",
                "flags": ["admin4_single_district_fallback"],
                "area_sqdeg": st["shape"].area,
                "shape": st["shape"],
                "osm_pois": [],
                "containers_wkb": {},
            }
            diagnostics["admin4_single_district_fallbacks"].append(
                {"key": key, "state_name": st["name"], "iso": st["iso"], "wikidata": st["wikidata"]}
            )

    # Report any IN-* admin_level=4 subarea relation whose district polygon failed to assemble
    for s_slug, meta in sorted(admin4_rels.items()):
        for rid in meta["subareas"]:
            if rid not in built_admin5_rel_ids and rid in admin5_rels_seen:
                info = admin5_rels_seen[rid]
                diagnostics["missing_subarea_district_outlines"].append(
                    {
                        "state_slug": s_slug,
                        "state_name": meta["name"],
                        "rel_id": rid,
                        "name": info["name"],
                        "wikidata": info["wikidata"],
                    }
                )

    # Sort smallest-area first so enclave districts claim interior points before larger neighbors
    district_keys = sorted(districts_by_key.keys(), key=lambda k: (districts_by_key[k]["area_sqdeg"], k))
    district_shapes = [districts_by_key[k]["shape"] for k in district_keys]
    for s in district_shapes:
        shapely.prepare(s)
    district_tree = shapely.STRtree(district_shapes)

    # Vectorized spatial assignment of POIs to districts
    pts = [shapely.Point(p[3], p[4]) for p in pois]
    src_idxs, dst_idxs = district_tree.query(pts, predicate="intersects")
    assigned = {}
    for si, di in zip(src_idxs, dst_idxs):
        si_int = int(si)
        di_int = int(di)
        prev_di = assigned.get(si_int)
        if prev_di is not None and prev_di <= di_int:
            continue
        if district_shapes[di_int].covers(pts[si_int]):
            assigned[si_int] = di_int

    for si_int, di_int in assigned.items():
        osm_id, name, kind, lon, lat, wd, detail, c_idx = pois[si_int]
        d_entry = districts_by_key[district_keys[di_int]]
        local_idx = len(d_entry["osm_pois"])
        d_entry["osm_pois"].append((osm_id, name, kind, lon, lat, wd, detail))
        if c_idx is not None:
            d_entry["containers_wkb"][local_idx] = containers_wkb[c_idx]

    diagnostics["outside_all_districts_poi_count"] = len(pois) - len(assigned)

    # Record missing wikidata and export simplified boundaries for non-preserved districts
    bnd_exported = 0
    bnd_preserved = 0
    serialized_districts = {}
    for key in sorted(districts_by_key.keys()):
        d = districts_by_key[key]
        if not d["wikidata"] or not re.fullmatch(r"Q\d+", d["wikidata"]):
            d["flags"].append("missing_wikidata")
            diagnostics["missing_wikidata"].append(
                {"key": key, "state_name": d["state_name"], "district_name": d["district_name"], "wikidata": d["wikidata"]}
            )

        shape = d.pop("shape")
        d["boundary_wkb"] = shapely.to_wkb(shape)

        bnd_path = PUBLIC_DATA / "boundaries" / d["state_slug"] / f"{d['district_slug']}.json"
        if key in preserved_keys and bnd_path.exists():
            bnd_preserved += 1
        elif key not in preserved_keys or args.include_preserved:
            simplified, label = simplify_boundary(shape)
            if simplified is None:
                d["flags"].append("simplify_failed")
                diagnostics["simplify_fallbacks"].append({"key": key, "used": "failed"})
            else:
                if label != "0.001":
                    d["flags"].append(f"simplify_{label}")
                    diagnostics["simplify_fallbacks"].append({"key": key, "used": label})
                geom_json = json.loads(shapely.to_geojson(simplified))
                atomic_write_text(bnd_path, json.dumps([geom_json]))
                bnd_exported += 1
        serialized_districts[key] = d

    t2 = time.perf_counter()
    mem = get_process_memory_mb()
    all_states_meta = []
    seen_state_slugs = set()
    for s in states_list:
        seen_state_slugs.add(s["state_slug"])
        all_states_meta.append(
            {
                "name": s["name"],
                "state_slug": s["state_slug"],
                "iso": s["iso"],
                "wikidata": s["wikidata"],
                "admin5_count": state_child_counts[s["state_slug"]],
                "polygon_ok": True,
            }
        )
    for s_slug, s in sorted(admin4_rels.items()):
        if s_slug not in seen_state_slugs:
            all_states_meta.append(
                {
                    "name": s["name"],
                    "state_slug": s_slug,
                    "iso": s["iso"],
                    "wikidata": s["wikidata"],
                    "admin5_count": state_child_counts.get(s_slug, 0),
                    "polygon_ok": False,
                }
            )
    all_states_meta.sort(key=lambda s: s["state_slug"])

    meta = {
        "pbf_path": str(pbf),
        "pbf_size": stat.st_size,
        "pbf_mtime": stat.st_mtime,
        "extracted_at": now_iso(),
        "scan_seconds": round(t1 - t0, 2),
        "assign_and_export_seconds": round(t2 - t1, 2),
        "total_seconds": round(t2 - t0, 2),
        "memory": mem,
        "state_count": len(all_states_meta),
        "district_count": len(serialized_districts),
        "poi_count_total": len(pois),
        "poi_count_assigned": len(assigned),
        "boundaries_exported": bnd_exported,
        "boundaries_preserved": bnd_preserved,
    }

    payload = {
        "meta": meta,
        "states": all_states_meta,
        "districts": serialized_districts,
        "diagnostics": diagnostics,
    }

    cache_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_cache = cache_path.with_suffix(cache_path.suffix + ".tmp")
    with gzip.open(tmp_cache, "wb", compresslevel=3) as fh:
        pickle.dump(payload, fh, protocol=pickle.HIGHEST_PROTOCOL)
    os.replace(tmp_cache, cache_path)

    run_state = load_run_state()
    seed_run_state_with_preserved(run_state, preserved_keys, serialized_districts)
    for key, d in serialized_districts.items():
        if key not in run_state["districts"]:
            run_state["districts"][key] = {
                "state_name": d["state_name"],
                "district_name": d["district_name"],
                "wikidata": d["wikidata"],
                "status": "pending",
                "attempts": 0,
                "updated_at": now_iso(),
            }
    save_run_state(run_state)
    write_data_index(serialized_districts)

    print(f"\n=== EXTRACT SUMMARY ===")
    print(f"Total time: {meta['total_seconds']}s (scan {meta['scan_seconds']}s + assign/export {meta['assign_and_export_seconds']}s)")
    if mem:
        print(f"Memory: current={mem['current_ws_mib']} MiB, peak_ws={mem['peak_ws_mib']} MiB, peak_commit={mem['peak_commit_mib']} MiB")
    print(f"States/UTs: {meta['state_count']} | Districts (incl. admin4 fallbacks): {meta['district_count']}")
    print(f"POIs assigned: {meta['poi_count_assigned']} / {meta['poi_count_total']} (outside all districts: {diagnostics['outside_all_districts_poi_count']})")
    print(f"Boundaries exported: {bnd_exported}, preserved: {bnd_preserved}")
    print(f"Cache saved: {cache_path} ({cache_path.stat().st_size / 1048576:.2f} MiB)")
    print(f"Admin4 fallbacks ({len(diagnostics['admin4_single_district_fallbacks'])}): {[x['key'] for x in diagnostics['admin4_single_district_fallbacks']]}")
    print(f"Missing Wikidata ({len(diagnostics['missing_wikidata'])}): {[x['key'] for x in diagnostics['missing_wikidata'][:20]]}")
    print(f"Duplicate district slugs ({len(diagnostics['duplicate_district_slugs'])}): {[x['key'] for x in diagnostics['duplicate_district_slugs'][:20]]}")
    print(f"Non-India admin4 dropped ({len(diagnostics['non_india_admin4_dropped'])}): {[x['name'] for x in diagnostics['non_india_admin4_dropped'][:20]]}")
    print(f"Broken admin4 relations ({len(diagnostics['broken_admin4_relations'])}): {[x['state_slug'] for x in diagnostics['broken_admin4_relations']]}")
    print(f"Matched via subarea fallback: {diagnostics['admin5_matched_via_subarea']}")
    print(f"Missing subarea district outlines ({len(diagnostics['missing_subarea_district_outlines'])}): {[x['name'] for x in diagnostics['missing_subarea_district_outlines']]}")
    print(f"Unmatched admin5 ({len(diagnostics['unmatched_admin5'])}) | Simplify fallbacks ({len(diagnostics['simplify_fallbacks'])})")


def load_cache(cache_path: Path) -> dict:
    if not cache_path.exists():
        sys.exit(f"Cache not found: {cache_path}. Run --phase extract first.")
    with gzip.open(cache_path, "rb") as fh:
        return pickle.load(fh)


def sparql_request(query: str, user_agent: str, use_post: bool = False, timeout: int = 75) -> tuple[list, float]:
    encoded = urllib.parse.urlencode({"query": query, "format": "json"})
    if use_post:
        req = urllib.request.Request(
            WIKIDATA_ENDPOINT,
            data=encoded.encode("utf-8"),
            headers={
                "User-Agent": user_agent,
                "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                "Accept": "application/sparql-results+json",
            },
        )
    else:
        req = urllib.request.Request(
            f"{WIKIDATA_ENDPOINT}?{encoded}",
            headers={"User-Agent": user_agent, "Accept": "application/sparql-results+json"},
        )

    last_err = None
    for attempt in (1, 2, 3):
        t0 = time.perf_counter()
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = json.load(resp)["results"]["bindings"]
                return data, time.perf_counter() - t0
        except urllib.error.HTTPError as err:
            last_err = err
            retry_after = err.headers.get("Retry-After") if err.headers else None
            if retry_after and retry_after.isdigit():
                wait = max(5, min(180, int(retry_after)))
            elif err.code in (429, 503):
                wait = 30 * attempt
            else:
                wait = 15 * attempt
            print(f"  Wikidata HTTP {err.code} (attempt {attempt}/3), waiting {wait}s...", flush=True)
            time.sleep(wait)
        except Exception as err:
            last_err = err
            wait = 20 * attempt
            print(f"  Wikidata error ({err}, attempt {attempt}/3), waiting {wait}s...", flush=True)
            time.sleep(wait)
    raise RuntimeError(f"Wikidata failed after 3 attempts: {last_err}")


def fetch_district_wikidata(qid: str, user_agent: str) -> tuple[list, float]:
    query = f"""
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?item ?name ?coord ?links ?typeName WHERE {{
  ?item wdt:P131+ wd:{qid} ; wdt:P625 ?coord ; wikibase:sitelinks ?links ; wdt:P31 ?type .
  FILTER(?links > 0)
  ?item rdfs:label ?name . FILTER(LANG(?name) = "en")
  ?type rdfs:label ?typeName . FILTER(LANG(?typeName) = "en")
}}"""
    return sparql_request(query, user_agent=user_agent, use_post=False)


def fetch_values_sitelinks(qids: list[str], user_agent: str, sleep_sec: float) -> dict[str, int]:
    unique_qids = sorted({q for q in qids if re.fullmatch(r"Q\d+", q or "")})
    links: dict[str, int] = {}
    for start in range(0, len(unique_qids), VALUES_CHUNK_SIZE):
        chunk = unique_qids[start : start + VALUES_CHUNK_SIZE]
        values = " ".join(f"<http://www.wikidata.org/entity/{q}>" for q in chunk)
        query = (
            f"SELECT ?item ?links WHERE {{ VALUES ?item {{ {values} }} "
            f"?item <http://wikiba.se/ontology#sitelinks> ?links . }}"
        )
        rows, dt = sparql_request(query, user_agent=user_agent, use_post=True)
        for r in rows:
            qid = r["item"]["value"].rsplit("/", 1)[-1]
            links[qid] = int(r["links"]["value"])
        print(f"  Batched VALUES lookup: {len(chunk)} QIDs -> {len(rows)} found ({dt:.2f}s)", flush=True)
        if start + VALUES_CHUNK_SIZE < len(unique_qids):
            time.sleep(sleep_sec)
    return links


def wikidata_rows_to_places(rows: list, boundary) -> list[dict]:
    items = {}
    for row in rows:
        qid = row["item"]["value"].rsplit("/", 1)[-1]
        nums = re.findall(r"-?\d+(?:\.\d+)?", row["coord"]["value"])
        if len(nums) < 2:
            continue
        lon, lat = float(nums[0]), float(nums[1])
        item = items.setdefault(
            qid,
            {
                "name": row["name"]["value"],
                "lat": lat,
                "lon": lon,
                "wikidata": qid,
                "sitelinks": int(row["links"]["value"]),
                "types": set(),
            },
        )
        item["types"].add(row["typeName"]["value"].lower())
    result = []
    for item in items.values():
        text = " | ".join(item.pop("types"))
        item["type"] = next((k for k, p in TYPES if re.search(rf"\b({p})\b", text)), None)
        if boundary.covers(shapely.Point(item["lon"], item["lat"])):
            result.append(item)
    return result


def clean_name(name: str, stop_words: set[str]) -> str:
    words = re.findall(r"\w+", name.lower())
    return " ".join(w for w in words if w not in stop_words) or " ".join(words)


def similar(a: str, b: str, stop_words: set[str]) -> float:
    return SequenceMatcher(None, clean_name(a, stop_words), clean_name(b, stop_words)).ratio()


def metres(a: dict, b: dict) -> float:
    x = (a["lon"] - b["lon"]) * math.cos(math.radians(a["lat"]))
    return math.hypot(x, a["lat"] - b["lat"]) * 111_320


def same_place(a: dict, b: dict, radius: float, score: float, stop_words: set[str]) -> bool:
    return metres(a, b) <= radius and similar(a["name"], b["name"], stop_words) >= score


def app_type(place: dict) -> str:
    return "place_of_worship" if place["type"] == "worship" else place["type"]


def popularity_tier(place: dict) -> int:
    if "popularity" in place:
        return place["popularity"]
    if place["sitelinks"] >= 10:
        return 3
    if place["type"] in ("station", "bus_station", "airport"):
        return 2
    return 2 if place["sitelinks"] > 0 or place["source"] == "override" else 1


def build_and_write_district(d: dict, wiki_items: list[dict], extra_links: dict[str, int], overrides: dict) -> dict:
    key = f"{d['state_slug']}/{d['district_slug']}"
    stop_words = BASE_STOP_WORDS | {d["district_name"].lower()}
    boundary = shapely.from_wkb(d["boundary_wkb"])
    shapely.prepare(boundary)

    osm = []
    containers = []
    by_id = {}
    for local_idx, (_osm_id, name, kind, lon, lat, wd, detail) in enumerate(d["osm_pois"]):
        place = {
            "name": name,
            "type": kind,
            "lat": lat,
            "lon": lon,
            "wikidata": wd,
            "sitelinks": 0,
            "source": "osm",
            "detail": detail,
        }
        osm.append(place)
        by_id[_osm_id] = (lat, lon)
        if local_idx in d["containers_wkb"]:
            containers.append((place, shapely.from_wkb(d["containers_wkb"][local_idx])))

    matched = 0
    for item in sorted(wiki_items, key=lambda i: -i["sitelinks"]):
        options = [p for p in osm if p["wikidata"] == item["wikidata"]]
        if not options and item["type"] is not None:
            options = [p for p in osm if same_place(p, item, 1000, 0.8, stop_words)]
        if options:
            best = max(options, key=lambda p: (similar(p["name"], item["name"], stop_words), -metres(p, item)))
            best["sitelinks"] = max(best["sitelinks"], item["sitelinks"])
            best["wikidata"] = item["wikidata"]
            best["source"] = "osm+wikidata"
            matched += 1
        elif item["type"]:
            osm.append({**item, "source": "wikidata", "detail": 0})

    for p in osm:
        if p["wikidata"] in extra_links and p["source"] == "osm":
            p["sitelinks"] = extra_links[p["wikidata"]]
            p["source"] = "osm+wikidata"

    hidden = set(overrides.get("hide", []))
    osm = [p for p in osm if p["name"] not in hidden]

    # One venue, one dot (per-district containers)
    absorbed = 0
    for parent, shape in sorted(containers, key=lambda c: -c[1].area):
        km2 = shape.area * 111.32 ** 2 * math.cos(math.radians(parent["lat"]))
        if km2 > 10 or not any(parent is p for p in osm):
            continue
        shapely.prepare(shape)
        inside = [
            p
            for p in osm
            if p is not parent
            and p["type"] not in ("market", "station", "bus_station", "airport")
            and p["sitelinks"] <= parent["sitelinks"]
            and not (p["type"] == parent["type"] == "museum" and p["sitelinks"] > 0)
            and shape.covers(shapely.Point(p["lon"], p["lat"]))
        ]
        if inside:
            absorbed += len(inside)
            osm = [p for p in osm if not any(p is a for a in inside)]

    ranked = sorted(osm, key=lambda p: (-p["sitelinks"], -p["detail"], p["name"]))
    unique = []
    for place in ranked:
        if not any(u["type"] == place["type"] and same_place(u, place, 300, 0.8, stop_words) for u in unique):
            unique.append(place)

    final, counts = [], {}
    for place in unique:
        if place["name"] in hidden or counts.get(place["type"], 0) >= TOP:
            continue
        counts[place["type"]] = counts.get(place["type"], 0) + 1
        final.append(place)

    for extra in overrides.get("add", []):
        if extra.get("lat") is not None and extra.get("lng") is not None:
            lat, lon = float(extra["lat"]), float(extra["lng"])
        elif extra.get("osm") in by_id:
            lat, lon = by_id[extra["osm"]]
        else:
            continue
        place = {
            "name": extra["name"],
            "type": extra["type"],
            "lat": lat,
            "lon": lon,
            "wikidata": None,
            "sitelinks": 0,
            "source": "override",
        }
        if "popularity" in extra:
            place["popularity"] = int(extra["popularity"])
        if extra.get("note"):
            place["note"] = extra["note"]
        final = [p for p in final if not same_place(p, place, 300, 0.8, stop_words)] + [place]

    renames = overrides.get("rename", {})
    for place in final:
        place.pop("detail", None)
        place["name"] = renames.get(place["name"], place["name"])
        place["lat"], place["lon"] = round(place["lat"], 7), round(place["lon"], 7)
    final.sort(key=lambda p: (p["type"], -p["sitelinks"], p["name"]))

    extras = [p for p in final if p["source"] == "override"]
    listed = {(p["name"], p["type"]) for p in final}
    rest = [
        p
        for p in unique
        if (p["name"], p["type"]) not in listed
        and p["name"] not in hidden
        and not any(same_place(p, e, 300, 0.8, stop_words) for e in extras)
    ]

    places_export = [
        {"lat": round(p["lat"], 7), "lng": round(p["lon"], 7), "type": app_type(p), "name": p["name"], "name_en": None}
        for p in final + rest
    ]
    popularity_export = [
        {"name": p["name"], "type": app_type(p), "lat": p["lat"], "lng": p["lon"], "popularity": popularity_tier(p)}
        for p in final
    ]

    ranked_path = OUTPUT_DIR / d["state_slug"] / f"places-{d['district_slug']}-ranked.json"
    places_path = PUBLIC_DATA / d["state_slug"] / f"{d['district_slug']}-places.json"
    pop_path = PUBLIC_DATA / "popularity" / d["state_slug"] / f"{d['district_slug']}.json"

    atomic_write_json(ranked_path, final)
    atomic_write_json(places_path, places_export)
    atomic_write_json(pop_path, popularity_export)

    return {
        "key": key,
        "osm_candidates": len(d["osm_pois"]),
        "wiki_items": len(wiki_items),
        "matched": matched,
        "absorbed": absorbed,
        "ranked_count": len(final),
        "total_places": len(places_export),
        "popularity_count": len(popularity_export),
    }


def phase_wikidata(args) -> None:
    if shapely is None:
        sys.exit("shapely is required. Run with D:\\Projects\\osm-data\\venv\\Scripts\\python.exe")

    cache = load_cache(Path(args.cache))
    districts = cache["districts"]
    preserved_keys = discover_preserved_keys()
    overrides_all = json.loads(OVERRIDES_FILE.read_text(encoding="utf-8")) if OVERRIDES_FILE.exists() else {}

    run_state = load_run_state()
    seed_run_state_with_preserved(run_state, preserved_keys, districts)

    if args.only:
        targets = []
        for raw_key in args.only:
            k = raw_key.strip().lower()
            if k not in districts:
                sys.exit(f"District key not found in cache: {raw_key}")
            if k in preserved_keys and not args.include_preserved:
                print(f"Skipping preserved district: {k}")
                continue
            targets.append(k)
    else:
        targets = []
        for key in sorted(districts.keys()):
            if key in preserved_keys and not args.include_preserved:
                continue
            st = run_state["districts"].get(key, {}).get("status", "pending")
            if args.overwrite or st == "pending" or (args.retry_failed and st == "failed"):
                targets.append(key)

    if args.limit is not None:
        targets = targets[: args.limit]

    print(f"Processing {len(targets)} district(s) (batch_size={args.batch_size}, sleep={args.sleep}s)...", flush=True)
    if not targets:
        write_data_index(districts)
        return

    ok_count = 0
    no_wd_count = 0
    fail_count = 0
    t_all = time.perf_counter()

    for b_start in range(0, len(targets), args.batch_size):
        batch_keys = targets[b_start : b_start + args.batch_size]
        batch_data = {}
        all_missing_qids = set()

        for offset, key in enumerate(batch_keys, 1):
            idx = b_start + offset
            d = districts[key]
            qid = d.get("wikidata")
            entry = run_state["districts"].setdefault(
                key,
                {
                    "state_name": d["state_name"],
                    "district_name": d["district_name"],
                    "wikidata": qid,
                    "status": "pending",
                    "attempts": 0,
                },
            )
            entry["attempts"] = int(entry.get("attempts", 0)) + 1

            if not qid or not re.fullmatch(r"Q\d+", qid):
                batch_data[key] = ("no_wikidata", [], set())
                all_missing_qids.update(
                    p[5] for p in d["osm_pois"] if p[5] and re.fullmatch(r"Q\d+", p[5])
                )
                print(f"[{idx}/{len(targets)}] {key}: no Wikidata QID (OSM-only)", flush=True)
                continue

            print(f"[{idx}/{len(targets)}] {key} ({qid})...", flush=True)
            try:
                rows, dt = fetch_district_wikidata(qid, args.user_agent)
                boundary = shapely.from_wkb(d["boundary_wkb"])
                shapely.prepare(boundary)
                wiki_items = wikidata_rows_to_places(rows, boundary)
                known = {i["wikidata"] for i in wiki_items}
                missing = {
                    p[5] for p in d["osm_pois"] if p[5] not in known and re.fullmatch(r"Q\d+", p[5] or "")
                }
                all_missing_qids.update(missing)
                batch_data[key] = ("done", wiki_items, known)
                print(f"  {len(rows)} rows -> {len(wiki_items)} in-boundary items ({dt:.2f}s), {len(missing)} extra OSM QIDs", flush=True)
            except Exception as err:
                entry["status"] = "failed"
                entry["error"] = str(err)
                entry["updated_at"] = now_iso()
                fail_count += 1
                print(f"  FAILED: {err}", flush=True)
            if offset < len(batch_keys) or b_start + args.batch_size < len(targets):
                time.sleep(args.sleep)

        extra_links = {}
        if all_missing_qids:
            try:
                extra_links = fetch_values_sitelinks(sorted(all_missing_qids), args.user_agent, args.sleep)
            except Exception as err:
                print(f"  WARNING: batched VALUES lookup failed ({err}); continuing without extra sitelinks", flush=True)

        for key, (status, wiki_items, _known) in batch_data.items():
            d = districts[key]
            stats = build_and_write_district(d, wiki_items, extra_links, overrides_all.get(key, {}))
            entry = run_state["districts"][key]
            entry["status"] = status
            entry["error"] = None
            entry["stats"] = stats
            entry["updated_at"] = now_iso()
            if status == "done":
                ok_count += 1
            else:
                no_wd_count += 1
            print(
                f"  Saved {key}: osm={stats['osm_candidates']}, wiki={stats['wiki_items']}, "
                f"matched={stats['matched']}, ranked={stats['ranked_count']}, total={stats['total_places']}",
                flush=True,
            )

        save_run_state(run_state)

    write_data_index(districts)
    elapsed = time.perf_counter() - t_all
    print(f"\nBatch finished in {elapsed:.1f}s: done={ok_count}, no_wikidata={no_wd_count}, failed={fail_count}")


def dist_to_boundary_m(shape, pt) -> float:
    deg = shape.boundary.distance(pt)
    return deg * 111_320 * math.cos(math.radians(pt.y))


def phase_audit(args) -> None:
    if shapely is None:
        sys.exit("shapely is required. Run with D:\\Projects\\osm-data\\venv\\Scripts\\python.exe")

    cache = load_cache(Path(args.cache))
    districts = cache["districts"]
    diagnostics = cache["diagnostics"]
    run_state = load_run_state()

    status_counts: dict[str, int] = {}
    for k in districts:
        st = run_state.get("districts", {}).get(k, {}).get("status", "pending")
        status_counts[st] = status_counts.get(st, 0) + 1

    zero_places = []
    few_ranked_1_5 = []
    few_total_lt_10 = []
    empty_chips = []
    outside_outline = []
    missing_boundary_files = []
    low_osm_in_cache = []

    chip_map = {
        "place_of_worship": "Sights",
        "temple": "Sights",
        "beach": "Sights",
        "attraction": "Sights",
        "museum": "Sights",
        "park": "Sights",
        "sight": "Sights",
        "market": "Markets",
        "marketplace": "Markets",
        "mall": "Markets",
        "station": "Travel",
        "halt": "Travel",
        "bus_station": "Travel",
        "bus_stop": "Travel",
        "airport": "Travel",
        "highway": "Travel",
    }

    for key in sorted(districts.keys()):
        d = districts[key]
        if len(d["osm_pois"]) <= 5:
            low_osm_in_cache.append({"key": key, "osm_pois": len(d["osm_pois"])})

        s_slug, d_slug = d["state_slug"], d["district_slug"]
        bnd_path = PUBLIC_DATA / "boundaries" / s_slug / f"{d_slug}.json"
        places_path = PUBLIC_DATA / s_slug / f"{d_slug}-places.json"
        pop_path = PUBLIC_DATA / "popularity" / s_slug / f"{d_slug}.json"

        bnd_shape = None
        if not bnd_path.exists():
            missing_boundary_files.append(key)
        else:
            raw_bnd = json.loads(bnd_path.read_text(encoding="utf-8"))
            if not raw_bnd:
                missing_boundary_files.append(key)
            else:
                bnd_shape = shapely.geometry.shape(raw_bnd[0])
                shapely.prepare(bnd_shape)

        if not places_path.exists():
            continue

        places = json.loads(places_path.read_text(encoding="utf-8"))
        pops = json.loads(pop_path.read_text(encoding="utf-8")) if pop_path.exists() else []
        chips = {"Sights": 0, "Markets": 0, "Travel": 0}
        for p in places:
            cg = chip_map.get(str(p.get("type") or "").lower())
            if cg:
                chips[cg] += 1
        missing_c = [c for c, n in chips.items() if n == 0]

        if len(places) == 0:
            zero_places.append({"key": key, "ranked": len(pops)})
        elif len(pops) <= 5:
            few_ranked_1_5.append({"key": key, "ranked": len(pops), "total": len(places), "chips": chips})
        if 0 < len(places) < 10:
            few_total_lt_10.append({"key": key, "ranked": len(pops), "total": len(places)})
        if missing_c:
            empty_chips.append({"key": key, "empty": missing_c, "total": len(places)})

        if bnd_shape is not None:
            for src_label, arr in (("places", places), ("popularity", pops)):
                for p in arr:
                    if p.get("lng") is None or p.get("lat") is None:
                        continue
                    lng, lat = float(p["lng"]), float(p["lat"])
                    pt = shapely.Point(lng, lat)
                    if not bnd_shape.covers(pt):
                        outside_outline.append(
                            {
                                "key": key,
                                "file": src_label,
                                "name": p.get("name"),
                                "type": p.get("type"),
                                "lat": lat,
                                "lng": lng,
                                "distance_m": round(dist_to_boundary_m(bnd_shape, pt), 1),
                            }
                        )

    report = {
        "generated_at": now_iso(),
        "meta": cache["meta"],
        "status_counts": dict(sorted(status_counts.items())),
        "state_summary": cache["states"],
        "missing_outlines_and_metadata": {
            "missing_boundary_files": missing_boundary_files,
            "missing_wikidata": diagnostics["missing_wikidata"],
            "admin4_single_district_fallbacks": diagnostics["admin4_single_district_fallbacks"],
            "broken_admin4_relations": diagnostics.get("broken_admin4_relations", []),
            "missing_subarea_district_outlines": diagnostics.get("missing_subarea_district_outlines", []),
            "duplicate_district_slugs": diagnostics["duplicate_district_slugs"],
            "duplicate_admin4_slugs": diagnostics["duplicate_admin4_slugs"],
            "unmatched_admin5": diagnostics["unmatched_admin5"],
            "non_india_admin4_dropped": diagnostics["non_india_admin4_dropped"],
            "simplify_fallbacks": diagnostics["simplify_fallbacks"],
        },
        "few_or_no_places": {
            "zero_places": zero_places,
            "ranked_1_to_5": few_ranked_1_5,
            "total_lt_10": few_total_lt_10,
            "empty_chips": empty_chips,
            "low_osm_in_cache_le_5": sorted(low_osm_in_cache, key=lambda x: (x["osm_pois"], x["key"])),
        },
        "places_outside_outline": outside_outline,
    }
    atomic_write_json(AUDIT_JSON_FILE, report)

    lines = [
        "# All-India Pipeline Audit Report",
        "",
        f"Generated: `{report['generated_at']}`",
        "",
        "## Summary",
        f"- Indian states/UTs found: **{cache['meta']['state_count']}**",
        f"- Districts (including `admin_level=4` fallbacks): **{cache['meta']['district_count']}**",
        f"- Status counts: `{json.dumps(report['status_counts'])}`",
        f"- POIs assigned: **{cache['meta']['poi_count_assigned']} / {cache['meta']['poi_count_total']}** (outside all districts: **{diagnostics['outside_all_districts_poi_count']}**)",
        "",
        "## Missing Outlines & Metadata",
        f"- Missing boundary files: **{len(missing_boundary_files)}**",
        f"- Missing Wikidata QID: **{len(diagnostics['missing_wikidata'])}**",
        f"- `admin_level=4` broken outer polygons (clipped border): **{len(diagnostics.get('broken_admin4_relations', []))}**",
        f"- Subarea district outlines missing/unclosed: **{len(diagnostics.get('missing_subarea_district_outlines', []))}**",
        f"- `admin_level=4` single-district UT fallbacks: **{len(diagnostics['admin4_single_district_fallbacks'])}**",
        f"- Duplicate district slugs inside PBF: **{len(diagnostics['duplicate_district_slugs'])}**",
        f"- Unmatched `admin_level=5` areas: **{len(diagnostics['unmatched_admin5'])}**",
        f"- Non-India `admin_level=4` dropped: **{len(diagnostics['non_india_admin4_dropped'])}**",
        f"- Boundary simplify fallbacks: **{len(diagnostics['simplify_fallbacks'])}**",
        "",
        "## Districts With Few or No Places (Exported So Far)",
        f"- Zero places: **{len(zero_places)}**",
        f"- Ranked 1–5 places: **{len(few_ranked_1_5)}**",
        f"- Total < 10 places: **{len(few_total_lt_10)}**",
        f"- Districts with ≥1 empty chip: **{len(empty_chips)}**",
        f"- Districts with ≤5 OSM POIs in full India cache: **{len(low_osm_in_cache)}**",
        "",
        "## Places Outside Simplified Outline",
        f"- Total flagged points: **{len(outside_outline)}**",
        "",
    ]
    if diagnostics["admin4_single_district_fallbacks"]:
        lines += ["### `admin_level=4` Single-District Fallbacks"]
        for x in diagnostics["admin4_single_district_fallbacks"]:
            lines.append(f"- `{x['key']}` (`{x['state_name']}`, iso=`{x['iso']}`, wikidata=`{x['wikidata']}`)")
        lines.append("")
    if outside_outline:
        lines += ["### Outside-Outline Samples (first 50)"]
        for x in outside_outline[:50]:
            lines.append(
                f"- `{x['key']}` [{x['file']}] {x['name']} ({x['type']}) — {x['distance_m']} m outside"
            )
        lines.append("")

    atomic_write_text(AUDIT_MD_FILE, "\n".join(lines))
    print(f"Audit written to {AUDIT_JSON_FILE} and {AUDIT_MD_FILE}")
    print(f"  Status: {report['status_counts']}")
    print(f"  Exported checks: zero={len(zero_places)}, ranked<=5={len(few_ranked_1_5)}, total<10={len(few_total_lt_10)}, empty_chips={len(empty_chips)}, outside_outline={len(outside_outline)}")


def main():
    parser = argparse.ArgumentParser(description="Single-pass, resumable all-India place builder")
    sub = parser.add_subparsers(dest="phase", required=True)

    p_ext = sub.add_parser("extract", help="Single Osmium pass over india-latest.osm.pbf")
    p_ext.add_argument("--pbf", default=str(DEFAULT_PBF))
    p_ext.add_argument("--cache", default=str(DEFAULT_CACHE))
    p_ext.add_argument("--include-preserved", action="store_true")

    p_wd = sub.add_parser("wikidata", help="Resumable Wikidata enrichment and JSON export")
    p_wd.add_argument("--cache", default=str(DEFAULT_CACHE))
    p_wd.add_argument("--only", nargs="+", default=None, help="Specific state_slug/district_slug keys")
    p_wd.add_argument("--limit", type=int, default=None)
    p_wd.add_argument("--batch-size", type=int, default=BATCH_SIZE)
    p_wd.add_argument("--sleep", type=float, default=1.5)
    p_wd.add_argument("--user-agent", default=DEFAULT_USER_AGENT)
    p_wd.add_argument("--retry-failed", action="store_true")
    p_wd.add_argument("--overwrite", action="store_true")
    p_wd.add_argument("--include-preserved", action="store_true")

    p_aud = sub.add_parser("audit", help="Generate audit report")
    p_aud.add_argument("--cache", default=str(DEFAULT_CACHE))

    args = parser.parse_args()
    if args.phase == "extract":
        phase_extract(args)
    elif args.phase == "wikidata":
        phase_wikidata(args)
    elif args.phase == "audit":
        phase_audit(args)


if __name__ == "__main__":
    main()
