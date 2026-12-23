import json
import re
import sys
from pathlib import Path

import osmium
import shapely

pbf = sys.argv[1]
state_name = "Odisha"
out = Path(__file__).parent.parent / "public" / "data" / "boundaries"
wkb = osmium.geom.WKBFactory()

states, districts = [], []
for o in osmium.FileProcessor(pbf).with_areas().with_filter(osmium.filter.KeyFilter("boundary")):
    t = o.tags
    if not o.is_area() or t.get("boundary") != "administrative" or t.get("admin_level") not in ("4", "5"):
        continue
    name = t.get("name:en") or t.get("name") or ""
    shape = shapely.from_wkb(wkb.create_multipolygon(o))
    if t.get("admin_level") == "4" and name == state_name:
        states.append(shape)
    elif t.get("admin_level") == "5":
        districts.append((name.replace(" District", "").replace(" district", ""), shape))

if len(states) != 1:
    sys.exit(f"Expected 1 state boundary, found {len(states)}")
out.mkdir(parents=True, exist_ok=True)
count = 0
for name, shape in districts:
    if not states[0].covers(shape.representative_point()):
        continue
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    geometry = json.loads(shapely.to_geojson(shape.simplify(0.001)))
    (out / f"{slug}.json").write_text(json.dumps([geometry]), encoding="utf-8")
    count += 1
print(f"Saved {count} boundaries to {out}")
