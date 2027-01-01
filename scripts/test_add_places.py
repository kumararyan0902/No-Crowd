"""Fixture-based tests for scripts/add-places.py (no real .osm.pbf required)."""

from __future__ import annotations

import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

MODULE_PATH = Path(__file__).resolve().parent / "add-places.py"
spec = importlib.util.spec_from_file_location("add_places", MODULE_PATH)
assert spec is not None and spec.loader is not None
add_places = importlib.util.module_from_spec(spec)
sys.modules["add_places"] = add_places
spec.loader.exec_module(add_places)


class TestAddPlaces(unittest.TestCase):
    def test_name_normalization(self) -> None:
        self.assertEqual(add_places.normalize_name("  Rajendra  Chowk! "), "rajendra square")
        self.assertEqual(add_places.normalize_name("Rajendra Chhak"), "rajendra square")
        self.assertEqual(add_places.normalize_name("Rajendra Chhaka"), "rajendra square")
        self.assertEqual(add_places.normalize_name("Rajendra-Square"), "rajendra square")
        self.assertEqual(add_places.normalize_name("KIIT   Square."), "kiit square")

    def test_whole_word_matching(self) -> None:
        self.assertTrue(add_places.contains_junction_word("Shyam More"))
        self.assertTrue(add_places.contains_junction_word("Kalpana Square"))
        self.assertTrue(add_places.contains_junction_word("Master Canteen Chhak"))
        self.assertTrue(add_places.contains_junction_word("Station Road Crossing"))
        self.assertFalse(add_places.contains_junction_word("Baltimore"))
        self.assertFalse(add_places.contains_junction_word("Modulation Lab"))
        self.assertFalse(add_places.contains_junction_word("Encircle Park"))

        self.assertTrue(add_places.contains_market_word("Main Market"))
        self.assertTrue(add_places.contains_market_word("Bapu Bazaar"))
        self.assertTrue(add_places.contains_market_word("Choti Bazar"))
        self.assertTrue(add_places.contains_market_word("Ekamra Haat"))
        self.assertTrue(add_places.contains_market_word("Sabzi Mandi"))
        self.assertFalse(add_places.contains_market_word("Supermarket"))
        self.assertFalse(add_places.contains_market_word("Marketing Office"))

    def test_duplicate_removal_within_500m_and_beyond(self) -> None:
        c1 = add_places.Candidate(
            name="Jaydev Chowk",
            norm_name=add_places.normalize_name("Jaydev Chowk"),
            place_type="highway",
            category="Travel",
            group="A",
            lat=20.2950,
            lng=85.8250,
            score=4,
        )
        # Same normalised name ("jaydev square"), ~100m away -> dropped
        c2 = add_places.Candidate(
            name="Jaydev Square",
            norm_name=add_places.normalize_name("Jaydev Square"),
            place_type="highway",
            category="Travel",
            group="A",
            lat=20.2958,
            lng=85.8250,
            score=2,
        )
        # Same normalised name, >1 km away -> kept
        c3 = add_places.Candidate(
            name="Jaydev Chhak",
            norm_name=add_places.normalize_name("Jaydev Chhak"),
            place_type="highway",
            category="Travel",
            group="A",
            lat=20.3100,
            lng=85.8250,
            score=3,
        )
        kept = add_places.deduplicate_and_rank_district([c2, c3, c1], [])
        self.assertEqual([c.name for c in kept], ["Jaydev Chowk", "Jaydev Chhak"])

    def test_existing_places_preserved_and_matching_candidate_dropped(self) -> None:
        existing_places = [
            {
                "lat": 20.2953,
                "lng": 85.8248,
                "type": "highway",
                "name": "Jaydev Vihar Square",
                "name_en": None,
            }
        ]
        existing_pop = [
            {
                "name": "Jaydev Vihar Square",
                "type": "highway",
                "lat": 20.2953,
                "lng": 85.8248,
                "popularity": 3,
            }
        ]
        dup_cand = add_places.Candidate(
            name="Jaydev Vihar Chowk",
            norm_name=add_places.normalize_name("Jaydev Vihar Chowk"),
            place_type="highway",
            category="Travel",
            group="A",
            lat=20.2955,
            lng=85.8249,
            score=5,
        )
        new_cand = add_places.Candidate(
            name="Central Mall",
            norm_name=add_places.normalize_name("Central Mall"),
            place_type="mall",
            category="Markets",
            group="A",
            lat=20.3050,
            lng=85.8350,
            score=3,
        )
        kept = add_places.deduplicate_and_rank_district([dup_cand, new_cand], existing_places)
        self.assertEqual([c.name for c in kept], ["Central Mall"])

        out_places, out_pop, counts = add_places.build_district_outputs(existing_places, existing_pop, kept)
        self.assertEqual(out_places[0], existing_places[0])
        self.assertEqual(out_pop[0], existing_pop[0])
        self.assertEqual(len(out_places), 2)
        self.assertEqual(len(out_pop), 2)
        self.assertEqual(counts, {"Travel": 0, "Markets": 1, "Sights": 0})
        self.assertIn(out_pop[1]["popularity"], (1, 2, 3))

    def test_sights_survive_when_hubs_exceed_350(self) -> None:
        hubs = [
            add_places.Candidate(
                name=f"Hub {i}",
                norm_name=f"hub {i}",
                place_type="highway",
                category="Travel",
                group="A",
                lat=20.0 + i * 0.01,
                lng=85.0,
                score=100 + i,
            )
            for i in range(600)
        ]
        sights = [
            add_places.Candidate(
                name=f"Sight {i}",
                norm_name=f"sight {i}",
                place_type="attraction",
                category="Sights",
                group="B",
                lat=21.0 + i * 0.01,
                lng=85.0,
                score=1 + i,
            )
            for i in range(200)
        ]
        kept = add_places.deduplicate_and_rank_district(hubs + sights, [], limit=500)
        self.assertEqual(len(kept), 500)
        kept_hubs = [c for c in kept if c.group == "A"]
        kept_sights = [c for c in kept if c.group == "B"]
        self.assertEqual(len(kept_hubs), 350)
        self.assertEqual(len(kept_sights), 150)
        self.assertEqual(kept_hubs[0].name, "Hub 599")
        self.assertEqual(kept_sights[0].name, "Sight 199")

    def test_500_limit_with_small_custom_limit(self) -> None:
        hubs = [
            add_places.Candidate(
                name=f"SmallHub {i}",
                norm_name=f"smallhub {i}",
                place_type="highway",
                category="Travel",
                group="A",
                lat=20.0 + i * 0.01,
                lng=85.0,
                score=10,
            )
            for i in range(10)
        ]
        kept = add_places.deduplicate_and_rank_district(hubs, [], limit=5)
        self.assertEqual(len(kept), 5)

    def test_500_limit_with_hubs_first(self) -> None:
        hubs = [
            add_places.Candidate(
                name=f"Hub {i}",
                norm_name=f"hub {i}",
                place_type="highway",
                category="Travel",
                group="A",
                lat=20.0 + i * 0.01,
                lng=85.0,
                score=1,
            )
            for i in range(300)
        ]
        sights = [
            add_places.Candidate(
                name=f"Sight {i}",
                norm_name=f"sight {i}",
                place_type="attraction",
                category="Sights",
                group="B",
                lat=21.0 + i * 0.01,
                lng=85.0,
                score=100 + i,
            )
            for i in range(300)
        ]
        kept = add_places.deduplicate_and_rank_district(sights + hubs, [], limit=500)
        self.assertEqual(len(kept), 500)
        kept_hubs = [c for c in kept if c.group == "A"]
        kept_sights = [c for c in kept if c.group == "B"]
        self.assertEqual(len(kept_hubs), 300)
        self.assertEqual(len(kept_sights), 200)
        # Highest-scoring sights should be picked first
        self.assertEqual(kept_sights[0].name, "Sight 299")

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
                            "bihar/aurangabad": {
                                "state": "Bihar",
                                "district": "Aurangabad",
                                "stateSlug": "bihar",
                                "districtSlug": "aurangabad",
                                "hasPlaces": True,
                                "hasPopularity": True,
                            },
                            "maharashtra/aurangabad": {
                                "state": "Maharashtra",
                                "district": "Aurangabad",
                                "stateSlug": "maharashtra",
                                "districtSlug": "aurangabad",
                                "hasPlaces": True,
                                "hasPopularity": True,
                            },
                        }
                    }
                ),
                encoding="utf-8",
            )

            # Filtering by state/district picks only one
            only_mh = add_places.load_districts_from_index(
                index_path, pub, filter_districts=["maharashtra/aurangabad"]
            )
            self.assertEqual([d.key for d in only_mh], ["maharashtra/aurangabad"])

            # Filtering by bare name returns both distinct keys
            both = add_places.load_districts_from_index(
                index_path, pub, filter_districts=["Aurangabad"]
            )
            self.assertEqual([d.key for d in both], ["bihar/aurangabad", "maharashtra/aurangabad"])

    def test_classify_skips_inactive_and_unwikied_park(self) -> None:
        self.assertIsNone(
            add_places.classify_tags({"name": "Old Station", "railway": "station", "disused": "yes"}, "node")
        )
        self.assertIsNone(
            add_places.classify_tags({"name": "Local Park", "leisure": "park"}, "area")
        )
        self.assertEqual(
            add_places.classify_tags(
                {"name": "Famous Park", "leisure": "park", "wikidata": "Q12345"}, "area"
            ),
            ("park", "Sights", "B", True),
        )
        self.assertEqual(
            add_places.classify_tags(
                {"name": "City Airport", "aeroway": "aerodrome", "iata": "BBI"}, "area"
            ),
            ("airport", "Travel", "A", True),
        )
        self.assertIsNone(
            add_places.classify_tags({"name": "Private Airstrip", "aeroway": "aerodrome"}, "area")
        )


if __name__ == "__main__":
    unittest.main()
