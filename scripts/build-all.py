import subprocess
import sys
import time
from pathlib import Path

import osmium
import shapely

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
pbf = sys.argv[1]
state_name = sys.argv[2] if len(sys.argv) > 2 else "Odisha"
here = Path(__file__).parent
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
    sys.exit(f"Expected 1 state boundary for {state_name}, found {len(states)}")
names = sorted(n for n, s in districts if states[0].covers(s.representative_point()))
print(f"{len(names)} districts: {', '.join(names)}", flush=True)

failed = []
for number, district in enumerate(names, 1):
    print(f"\n=== {number}/{len(names)} {district} ===", flush=True)
    run = subprocess.run([sys.executable, str(here / "build-places.py"), pbf, district],
                         capture_output=True, encoding="utf-8", errors="replace")
    lines = run.stdout.splitlines()
    print("\n".join(l for l in lines if l.startswith(("Candidates", "App ", "Wikidata"))))
    if run.returncode != 0:
        failed.append(district)
        print("FAILED:", (run.stderr.strip() or run.stdout.strip())[-600:])
    time.sleep(10)

print(f"\nDone. {len(names) - len(failed)} succeeded, {len(failed)} failed: {', '.join(failed) or 'none'}")
