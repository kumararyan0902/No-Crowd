"""Fixture-based tests for scripts/add-roads.py (no real .osm.pbf required)."""

from __future__ import annotations

import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

from shapely.geometry import LineString, Polygon

MODULE_PATH = Path(__file__).resolve().parent / "add-roads.py"
spec = importlib.util.spec_from_file_location("add_roads", MODULE_PATH)
assert spec is not None and spec.loader is not None
add_roads = importlib.util.module_from_spec(spec)
sys.modules["add_roads"] = add_roads
spec.loader.exec_module(add_roads)


class TestAddRoads(unittest.TestCase):
    def test_level_mapping(self) -> None:
        self.assertEqual(add_roads.map_highway_level({"highway": "motorway"}), "major")
        self.assertEqual(add_roads.map_highway_level({"highway": "motorway_link"}), "major")
        self.assertEqual(add_roads.map_highway_level({"highway": "trunk"}), "major")
        self.assertEqual(add_roads.map_highway_level({"highway": "trunk_link"}), "major")
        self.assertEqual(add_roads.map_highway_level({"highway": "primary"}), "primary")
        self.assertEqual(add_roads.map_highway_level({"highway": "primary_link"}), "primary")
        self.assertEqual(add_roads.map_highway_level({"highway": "secondary"}), "secondary")
        self.assertEqual(add_roads.map_highway_level({"highway": "secondary_link"}), "secondary")
        self.assertEqual(add_roads.map_highway_level({"highway": "tertiary"}), "tertiary")
        self.assertEqual(add_roads.map_highway_level({"highway": "tertiary_link"}), "tertiary")
        self.assertIsNone(add_roads.map_highway_level({"highway": "residential"}))
        self.assertIsNone(add_roads.map_highway_level({"highway": "construction"}))
        self.assertIsNone(add_roads.map_highway_level({"highway": "proposed"}))
        self.assertIsNone(add_roads.map_highway_level({"highway": "primary", "construction": "yes"}))

    def test_polyline_round_trip(self) -> None:
        coords = [(85.82451, 20.29606), (85.83123, 20.30125), (85.84000, 20.31555)]
        encoded = add_roads.encode_polyline(coords, precision=5)
        decoded = add_roads.decode_polyline(encoded, precision=5)
        self.assertEqual(len(decoded), len(coords))
        for (lng1, lat1), (lng2, lat2) in zip(coords, decoded):
            self.assertAlmostEqual(lng1, lng2, places=5)
            self.assertAlmostEqual(lat1, lat2, places=5)

    def test_border_clipping_and_hole(self) -> None:
        outer = [(0.0, 0.0), (10.0, 0.0), (10.0, 10.0), (0.0, 10.0), (0.0, 0.0)]
        hole = [(4.0, 4.0), (6.0, 4.0), (6.0, 6.0), (4.0, 6.0), (4.0, 4.0)]
        poly = Polygon(outer, [hole])
        district = add_roads._ap.DistrictInfo(
            key="test-state/test-dist",
            state="Test State",
            district="Test Dist",
            state_slug="test-state",
            district_slug="test-dist",
            geometry=poly,
        )
        # Road crosses outer border AND passes through the hole
        road = ("primary", "NH Test", "primary", LineString([(-2.0, 5.0), (12.0, 5.0)]))
        clipped = add_roads.clip_roads_to_districts([road], [district])
        segs = clipped["test-state/test-dist"]["primary"]
        self.assertEqual(len(segs), 2)
        lengths = sorted(round(s[2].length, 3) for s in segs)
        self.assertEqual(lengths, [4.0, 4.0])

    def test_junction_connectivity_after_simplifying(self) -> None:
        junction = (1.0, 1.0)
        # Two roads with slightly wobbly interiors meeting at the exact same junction
        road_a = (
            "Main Rd",
            "primary",
            LineString([(0.0, 0.0), (0.5, 0.50001), junction]),
        )
        road_b = (
            "Cross Rd",
            "primary",
            LineString([junction, (1.5, 1.00001), (2.0, 1.0)]),
        )
        out = add_roads.merge_and_simplify_roads([road_a, road_b], tolerance_deg=add_roads.SIMPLIFY_TOL_DEG)
        self.assertEqual(len(out), 2)
        ends_a = {tuple(out[0][2].coords[0]), tuple(out[0][2].coords[-1])}
        ends_b = {tuple(out[1][2].coords[0]), tuple(out[1][2].coords[-1])}
        self.assertIn(junction, ends_a)
        self.assertIn(junction, ends_b)

    def test_same_named_districts_in_two_states(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            pub = root / "public" / "data"
            for state_slug, dist_slug, coords in (
                (
                    "bihar",
                    "aurangabad",
                    [[[84.0, 24.0], [85.0, 24.0], [85.0, 25.0], [84.0, 25.0], [84.0, 24.0]]],
                ),
                (
                    "maharashtra",
                    "aurangabad",
                    [[[75.0, 19.0], [76.0, 19.0], [76.0, 20.0], [75.0, 20.0], [75.0, 19.0]]],
                ),
            ):
                bdir = pub / "boundaries" / state_slug
                bdir.mkdir(parents=True, exist_ok=True)
                (bdir / f"{dist_slug}.json").write_text(
                    json.dumps([{"type": "Polygon", "coordinates": coords}]),
                    encoding="utf-8",
                )
            index_path = pub / "index.json"
            index_path.write_text(
                json.dumps(
                    {
                        "districts": {
                            "bihar/aurangabad": {"state": "Bihar", "district": "Aurangabad", "stateSlug": "bihar", "districtSlug": "aurangabad"},
                            "maharashtra/aurangabad": {"state": "Maharashtra", "district": "Aurangabad", "stateSlug": "maharashtra", "districtSlug": "aurangabad"},
                        }
                    }
                ),
                encoding="utf-8",
            )
            districts = add_roads._ap.load_districts_from_index(index_path, pub)
            roads = [
                ("major", "Bihar Hwy", "trunk", LineString([(84.2, 24.5), (84.8, 24.5)])),
                ("major", "MH Hwy", "trunk", LineString([(75.2, 19.5), (75.8, 19.5)])),
            ]
            clipped = add_roads.clip_roads_to_districts(roads, districts)
            self.assertEqual(clipped["bihar/aurangabad"]["major"][0][0], "Bihar Hwy")
            self.assertEqual(clipped["maharashtra/aurangabad"]["major"][0][0], "MH Hwy")


if __name__ == "__main__":
    unittest.main()
