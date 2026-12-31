# Road Gaps Diagnosis Report

Date: 2026-12-31
Branch: `diag/road-gaps` (branched from `main` at `7c4854ca56e2fd575fb702d990bd11fb749d4003`)

## 1. Pipeline Map

- **Browser tile source** (`src/components/CrowdMap.jsx:2905-2913`):
  - Source ID: `traffic-flow-source` (`src/utils/trafficLayer.js:7`)
  - URL template: `nocrowd-traffic://district/{districtKey}/{rev}/{z}/{x}/{y}` (`src/utils/trafficProtocol.js:31-35`)
  - `minzoom: 9`, `maxzoom: 14` (`src/utils/trafficLayer.js:4-5`), `bounds: normalizedTrafficBoundary.bbox`, MapLibre default `tileSize: 512`.
- **Browser custom protocol & cache** (`src/utils/trafficProtocol.js:91-215`):
  - Fetches `{VITE_SUPABASE_URL}/functions/v1/traffic-tiles/{z}/{x}/{y}` with `apikey` header.
  - In-memory `Map` cache (`MAX_CACHE_ENTRIES = 150`, `MAX_CACHE_TTL_MS = 60 min`).
  - TTL parsed from `Cache-Control: max-age=...`. Empty `204` responses are cached if `max-age > 0`; errors are not cached.
- **District clipping** (`src/utils/trafficClip.js:420-483`):
  - Tiles strictly inside the district polygon (with `FAST_ACCEPT_BUFFER_PX = 512`) pass through unchanged.
  - Boundary tiles decode the `Traffic flow` layer, clip every `LineString`/`MultiLineString` to the district `MultiPolygon`, and re-encode via `@maplibre/vt-pbf`. Fails closed (`Uint8Array(0)`) on error.
- **Edge Function** (`supabase/functions/traffic-tiles/index.ts` & `supabase/functions/_shared/trafficLogic.ts`):
  - Validates `apikey`, `Origin`, integer tile coords (`9 <= z <= 14`), and India bbox overlap (`6.5..36.0, 68.0..97.6`).
  - Enforces cooldown (`traffic:tomtom`), per-hashed-IP rate limit (`120/min`), daily (`6,000`) and UTC monthly (`190,000`) quota via Supabase RPCs.
  - **Upstream TomTom URL** (`supabase/functions/_shared/trafficLogic.ts:17-18,110-112`):
    `https://api.tomtom.com/maps/orbis/traffic/flow/vector/tile/{z}/{x}/{y}?apiVersion=2&attributes=tags(road_category,relative_speed,road_closure),roadCategories(motorway,motorway_link,trunk,trunk_link,primary,primary_link)`
  - Forwards TomTom's `Cache-Control` (or `no-store`). Never stores tiles server-side.
  - Returns `204` (`Cache-Control: no-store`) on cooldown, quota exceeded, or upstream error.
- **Map layers & filters** (`src/components/CrowdMap.jsx:2892-3025`, `src/utils/trafficLayer.js:18-48`):
  - `traffic-flow-casing` (brutalist only, `#0A0A0A`, visible on non-closure features with `relative_speed`).
  - `traffic-flow-line-calm` (`>= 0.75`), `slow` (`[0.5, 0.75)`), `heavy` (`[0.25, 0.5)`), `jammed` (`< 0.25`) — all require `["!", roadClosureExpr]` and `["has", "relative_speed"]`.
  - `traffic-flow-closure` (`road_closure` in `[true, "true", 1]`).
  - All layers have `minzoom: 9` and no `maxzoom` (MapLibre overzooms z14 tiles above zoom 14).
- **Base map road ordering** (`src/components/CrowdMap.jsx:788-818`):
  - OpenFreeMap `roadIds` are drawn **below** `point-base-tint`, `HEATMAP_LAYER_IDS`, and `district-mask-fill`, so base map roads are obscured inside the active district under the heatmap.

## 2. Causes Evaluated

| Spot | Cause | Status | Proof |
|---|---|---|---|
| All districts (Puri, Khordha, Hyderabad) | **B. `roadCategories` filter** | **Confirmed** | `supabase/functions/_shared/trafficLogic.ts:17-18` explicitly requests only `motorway,motorway_link,trunk,trunk_link,primary,primary_link`, dropping `secondary`, `secondary_link`, `tertiary`, `tertiary_link`, and `street` segments where roads change class. |
| All districts | **A. Zoom too low** | Not verified | Raw tile decoding across z14/z16 against live TomTom was not run in this session (requires live `TOMTOM_KEY` or deployed function accepting z16). |
| All districts | **C. Style filter or paint** | Ruled out (for present categories) | `trafficLayer.js:18-41` covers the full `relative_speed` range `(-inf, +inf)` plus `road_closure`. Only features lacking both `relative_speed` and `road_closure` are hidden. |
| All districts | **D. District clipping** | Ruled out (for interior gaps) | `trafficClip.js:420-483` fast-accepts interior tiles with a 512 px buffer and clips only against district polygon edges. |
| All districts | **E. Failed, empty or stale tile** | Not verified | Live HTTP status inspection against deployed `traffic-tiles` not run. |
| All districts | **F. Live differs from code** | Not verified | Live bundle / deployed function comparison not run. |
| All districts | **G. TomTom has no data** | Not verified | Depends on live TomTom z14/z16 raw tile inspection without `roadCategories` filter. |

## 3. Feature Counts per Tile and Zoom

Not verified (live tile fetch not performed in this session).

## 4. Smallest General Fixes

1. **Include connecting road categories in TomTom request** (`supabase/functions/_shared/trafficLogic.ts:17-18`, `tests/traffic.test.js:84`):
   - Expand `roadCategories(...)` to include `secondary,secondary_link,tertiary,tertiary_link` (same tile count — **0 extra tile requests** per district view).
   - **Note:** Deploying the updated `traffic-tiles` Supabase Edge Function is required for the live site to serve these categories.
2. **Draw OpenFreeMap major & connecting roads in neutral grey under traffic lines inside the active district** (`src/components/CrowdMap.jsx`):
   - Add a dedicated underlay layer group (`base-roads-underlay`) using the existing OpenFreeMap `transportation` source-layer, filtered to major & connecting roads (`motorway`, `trunk`, `primary`, `secondary`, `tertiary` and `*_link`), styled in neutral grey for both `minimal` and `brutalist` themes.
   - Place it **above** `HEATMAP_LAYER_IDS` and **below** `district-mask-fill` and all `TRAFFIC_*` layers so it appears only inside the active district and sits cleanly underneath the coloured traffic lines.
   - **0 extra tile requests** (reuses already-loaded OpenFreeMap vector tiles).

## 5. Not Verified

- Live TomTom raw tile decoding at z14 and z16 (Causes A, E, G).
- Exact coordinates / road names for the two open streets in Hyderabad, Jagannath Temple streets in Puri, and KIIT Square in Khordha.
- Live deployed `traffic-tiles` Edge Function code vs repo version (Cause F).
