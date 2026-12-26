# How No Crowd Works

**No Crowd** is a client-side React + MapLibre GL web app that estimates how crowded outdoor places in a district are at a specific **date** and **hour**. Instead of tracking live cell-tower or footfall feeds, it combines map data (from OpenStreetMap and Supabase), holiday calendars, live weather/news disruptions, and curated popularity + time-of-day rules to paint a glow heatmap and clickable place recommendations.

---

## 1. What Happens from Opening a District to Seeing a Dot

1. **You start on the Landing Screen (`src/App.jsx`, `src/components/CommandPill.jsx`):**
   - Initially `viewMode` is `'landing'`. Because `<CrowdMap />` is only mounted when `viewMode === 'district'`, zero map tiles or WebGL workers load until you pick a location.
   - You can click one of the preset chips (**Puri**, **Khordha**, **Panjim**, **Margao**), type a district name and press **Enter**, or click **Detect** (browser GPS via `navigator.geolocation.getCurrentPosition`).

2. **Finding the District & Its Border (`src/services/districtService.js`):**
   - `resolveDistrict` checks the Supabase `districts` table first using the entered district name (and optional state).
   - If the district is not cached yet, it queries OpenStreetMap **Nominatim** strictly within India (`countrycodes=in` and `address.country_code === 'in'`, with no worldwide fallback), checks Supabase read-only for the canonical name, and otherwise returns a client-local record (`id: "local-<state>--<district>"`) without inserting into Supabase (falling back to a `14 km` circular polygon via `createFallbackPolygon` in `geoHelpers.js` if Nominatim omits polygon geometry).
   - If you clicked **Detect**, `resolveDistrictByCoords` reverse-geocodes your GPS `(lat, lng)` with Nominatim, rejects coordinates outside India, and passes the resulting Indian district name into `resolveDistrict`.

3. **Switching Immediately to Map View & Loading Data (`loadDistrictPipeline` in `src/App.jsx`):**
   - As soon as the district record exists, React switches `viewMode` to `'district'`, mounts `<CrowdMap />`, frames the map around the district bounding box, and kicks off independent hydration:
     1. `getStateHolidays(state_name, year)` — via the `holidays` Supabase Edge Function (`service_role` reads/writes `holidays`).
     2. `getLiveAlerts(district)` — via the `live-alerts` Supabase Edge Function (`service_role` reads `districts` and reads/upserts `live_alerts` with a 3-hour TTL).
     3. `loadDistrictStaticData(state_name, district_name, indexEntry)` — loads bundled `public/data/{stateSlug}/{districtSlug}-places.json` (OSM + Wikidata) and `public/data/popularity/{stateSlug}/{districtSlug}.json`, cached in memory (`districtStaticCache`).
     4. `getDistrictHotspots(district)` — **skipped when rich place data exists**; only called for districts without bundled places (read-only Supabase `hotspots` lookup -> **Overpass API** -> client-local `temp-spot-*` fallback; zero browser inserts).

4. **Cleaning, Filtering & Grouping Places (`prepareDistrictPlaces` in `src/utils/timeProfiles.js`):**
   - If `public/data/{slug}-places.json` exists (for example, `puri-places.json` has 600 OSM places), the app uses it instead of `rawHotspots`. Otherwise (for example, **Khordha**), it uses the smaller `rawHotspots` list from Supabase/Overpass.
   - Every place goes through `mapSourceTypeToCategory`:
     - Kept & grouped under **Sights**: `temple` (`place_of_worship`, `temple`), `beach` (`beach`, plus any `attraction`/`museum`/`park` with `"Beach"` in its name), `sight` (`attraction`, `museum`, `park`, `sight`).
     - Kept & grouped under **Markets**: `market` (`market`, `marketplace`, `mall`, `clothes`, `electronics`, `bakery`, `confectionery`, `shopping_street`).
     - Kept & grouped under **Travel**: `transit` / `highway` (`station`, `halt`, `bus_station`, `bus_stop`, `transit`, `transport`, `rail`, `bus`, `ferry`, `airport`, `highway`).
     - Hidden completely: hotels, ATMs, restaurants, hospitals, schools, fuel pumps, etc. (`return null`).
   - Unnamed POIs get fallback names like `"Unnamed temple"` or `"Bus stop"` so they still show as dots on the map (`isNamed: false`, `isListed: false`), while never appearing in the side panel or as calmer alternatives.
   - If `public/data/popularity/{slug}.json` exists, it matches entries by **exact original name + original OSM type**, renames matches using `label` if provided, overrides `base_crowd_score`, and appends any inline entries that have coordinates (`Puri Beach`, `Swargadwar Market`, `Grand Road` in `puri.json`).

5. **Two-Step Scoring (`scoreHotspots` -> `applyTimeProfile`):**
   - **Step A — Day Score (`10–98`):** `scoreHotspots` (`crowdScoring.js`) starts with `base_crowd_score` and adds weekend, festival, weather, and news points for the selected calendar date.
   - **Step B — Hour Score (`0–100`):** `applyTimeProfile` (`timeProfiles.js`) multiplies `dayScore` by an hour-of-day factor for that place type (`TIME_MULTIPLIERS`), rounds it, clamps it to `0–100`, and labels it **Busy**, **Moderate**, or **Calm**.
   - **Chip Filter (`src/App.jsx`):** Filters the scored spots to whichever chip (`Sights`, `Markets`, or `Travel`) is active. Switching chips or hours happens completely in React memory with **zero network calls**.

6. **Drawing the Map, Glow, Dots & Selection Ring (`src/components/CrowdMap.jsx`):**
   - Loads OpenFreeMap Dark vector tiles, recolors land (`#0E0E10`), ocean (`#0A0A0C`), inland lakes/ponds (`#1F1F23`), waterways (`#19191C`), and roads (`#3D3D42` / `#2C2C30` / `#212124`), hides 3D/2D building footprints so black polygons never cover the glow, dims everything outside the district border (`#050506` at 50% opacity), and restricts map city/town labels to inside the district (`['within', boundary]`).
   - Renders the heatmap:
     - When `{slug}-places.json` exists (`Puri`): feeds the chip-filtered GeoJSON points into 3 MapLibre layers (`point-base-tint`, `point-soft-glow-heatmap`, `point-hotspot-heatmap`) using `timeScore` as weight and dimming intensity late at night via `computeHeatmapIntensityScale`.
     - When no `{slug}-places.json` exists (`Khordha`): runs an offscreen HTML5 Canvas Gaussian field (`src/utils/viridisHeatmap.js`), clips it strictly to the district polygon with `evenodd`, and drapes the PNG onto the map.
   - Draws a crisp **`4px` translucent white circle** (`hotspots-faint-dots`, 55% opacity) for every spot in the active chip above the heatmap so dots stay visible and clickable even when crowded glows fade at `1 AM`.
   - Draws **`hotspots-selection-glow`** and **`hotspots-selection-ring`** on the same GeoJSON source, filtered to whichever place card is open, so panning and zooming keep the glowing white ring locked to its dot with zero lag.

---

## 2. Where Every Score & Number Comes From

All predictions follow this formula pipeline:

```text
base_crowd_score  ──(+ day boosts, clamped 10..98)──▶  dayScore  ──(× hour multiplier, rounded, clamped 0..100)──▶  timeScore
```

### A. Popularity Tiers (`base_crowd_score`)
Implemented in `popularityToBaseScore` (`src/utils/timeProfiles.js`) before `scoreHotspots` runs:
- **District HAS `popularity/{slug}.json`** (e.g., `puri.json`):
  - `popularity: 3` -> **`70`** (e.g., Jagannath Temple, Puri Beach, Konark Sun Temple)
  - `popularity: 2` -> **`40`** (e.g., Swargadwar Market, Grand Road, Sakhigopal Temple, Loknath Temple, Satpada, Puri Railway Station, Puri Bus Stand)
  - `popularity: 1` or unlisted -> **`18`** (e.g., Gundicha Temple, Chandrabhaga Beach, Model Beach, and all other OSM POIs)
- **District has NO `popularity/{slug}.json`** (e.g., `Khordha`):
  - Every POI receives **`40`** so fallback districts still produce balanced colors and scores instead of flat zeroes.

### B. Day Boosts (`dayScore`, in `src/utils/crowdScoring.js`)
Starting from `base_crowd_score` (`default 35` if falsy):
- **Weekend Boost (`+15`):** Added when the selected date falls on **Friday, Saturday, or Sunday** (`dayOfWeek` is `5`, `6`, or `0`) and category is one of `'market'`, `'beach'`, `'temple'`, `'highway'`, or `'sight'`.
- **Festival Boost (`+25` to `+55`, default `+35`):** Checks cached holidays within **`±1 day`** (`Math.abs(delta) <= 1`) whose `affected_districts` matches `['ALL']` or the district name, and whose `affected_categories` matches the spot category (or is empty). Adds the **first matching** holiday's `crowd_boost`.
  - In `DateTimePicker.jsx`, holidays matching the active district render tiny dots under calendar numbers (`>= 40` bright silver `#E4E4E7`, `< 40` muted grey `#71717A`).
- **Near-Term Weather Boost (`+20` or `+35`):** Applied **only if `selectedDate` is today or tomorrow** (`0 <= daysFromToday <= 1`) AND category is `'highway'` or `'transit'`:
  - `weather_severity === 'moderate'` (light rain, wet roads, fog) -> **`+20`**
  - `weather_severity === 'severe'` (heavy rain / storm) -> **`+35`**
- **Near-Term Local News Boost (`+20`):** Applied **only for today or tomorrow** AND category is `'highway'`, `'transit'`, or `'market'`, if any top-5 headline matches disruption words (`traffic`, `jam`, `congestion`, `protest`, `bandh`, `roadblock`, `closure`, `diversion`, `rally`, `crowd`, `festival`, `procession`, `yatra`, `flood`, `waterlogging`).
- **Clamp:** `dayScore` is rounded and clamped between **`10` and `98`**.

### C. Hour Multipliers (`TIME_MULTIPLIERS` in `src/utils/timeProfiles.js`)
`highway` and `transit` both use the `transport` column. Formula: `timeScore = clamp(round(dayScore * multiplier), 0, 100)`.

| Selected Hour Band | `temple` | `beach` | `market` | `transport` | `sight` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **`00–04`** (12 AM–4 AM) | `0.10` | `0.10` | `0.05` | `0.25` | `0.05` |
| **`05–07`** (5 AM–7 AM) | `0.80` | `0.50` | `0.20` | `0.70` | `0.30` |
| **`08–10`** (8 AM–10 AM) | `1.00` | `0.45` | `0.75` | `1.00` | `0.75` |
| **`11–15`** (11 AM–3 PM) | `0.70` | `0.35` | `0.65` | `0.70` | `1.00` |
| **`16–19`** (4 PM–7 PM) | `1.00` | `1.00` | `1.00` | `0.95` | `0.85` |
| **`20–21`** (8 PM–9 PM) | `0.70` | `0.75` | `0.80` | `0.65` | `0.35` |
| **`22–23`** (10 PM–11 PM) | `0.20` | `0.25` | `0.15` | `0.40` | `0.10` |

### D. Crowd Level Thresholds, Best Time & Calmer Option (`src/utils/timeProfiles.js`)
- **Level Thresholds (`getCrowdLevel`):**
  - **`Busy`**: `timeScore >= 60` (`#E879F9` magenta pill)
  - **`Moderate`**: `timeScore` `35` to `59` (`#2DD4BF` teal pill)
  - **`Calm`**: `timeScore < 35` (`#86EFAC` mint green pill)
  *(Note: an unused legacy helper `getCrowdTier` in `crowdScoring.js` still uses `75` / `45` for unit tests and legacy property fields, while all UI cards, panels, and pills use `60` / `35`.)*
- **`Best time` (`computeBestTime`):**
  - Evaluates hours **`6` (`6 AM`) to `21` (`9 PM`)** (if selected date is **today**, starts at `max(6, currentLocalHour)`; after `9 PM`, prints `Best time today: visit tomorrow`).
  - Finds the minimum `timeScore` across candidate hours and marks every hour `<= minScore + 10` as a "good hour".
  - Picks the longest continuous run of good hours (earliest run on a tie) and formats it as `any time`, `now until {h}`, `before {h}`, `after {h}`, or `{h1} – {h2}`.
- **`Calmer option` (`findCalmerOption`):**
  - If the district has no popularity file -> `"Calmer option: not available yet"`.
  - If the spot itself is `Calm` -> `"Already a calm choice"`.
  - Otherwise looks for another place that is: listed (`isListed`), named (`isNamed`), same exact `profileType` (so beaches only suggest beaches, temples only suggest temples), **not `Busy`** (`timeScore < 60`), at least **`15` points lower** (`timeScore <= target.timeScore - 15`), and within **`40 km`** straight-line distance (`haversineKm`). Picks the lowest `timeScore` (closest distance on tie), or `"Calmer option: none nearby"`.
- **Heatmap Night Dimming & Weight (`CrowdMap.jsx` + `timeProfiles.js`):**
  - Each POI's `heatmap-weight` smoothly interpolates `timeScore`: `0 -> 0.1`, `20 -> 0.5`, `50 -> 1`, `100 -> 1.6`.
  - Layer intensity multiplies by `clamp(maxListedTimeScore / 85, 0.1, 1)` (`1` if no listed spots), so `1 AM` fades down smoothly without blinding white spots while `7 PM` stays full brightness.

---

## 3. Which Files Do What

### Core Entry & Styling
- `index.html`: HTML page shell loading Google Fonts (`Plus Jakarta Sans` 400/500/600/700 and `Montserrat` 700) and locking dark scheme.
- `vite.config.js`: Vite build configuration with `@vitejs/plugin-react` and `@tailwindcss/vite`.
- `src/main.jsx`: Mounts React (`App.jsx`) into `#root`.
- `src/index.css`: Tailwind v4 entry plus custom CSS for the picker buttons/drum, `@media (hover: hover)` guards (preventing sticky tap styles on phones), animated `< 1024px` bottom sheet transitions (`260ms`), attribution pill positioning, Landscape `< 500px` layout tweaks, and `prefers-reduced-motion` overrides.
- `src/App.jsx`: Owns global state (`viewMode`, `selectedDate`, `selectedTime`, `activeChip`, `activeHotspot`, `isHotspotPinned`, `sheetPref`), district loading pipeline, static JSON memo cache, two-stage score memoization, and global `Escape` handling.

### UI Components (`src/components/`)
- `CommandPill.jsx`: Renders both the centered Screen 1 search bar (GPS **Detect**, input, **Enter**, **Popular** pills) and the Screen 2 top bar (`1024px+` single pill vs `< 1024px` two-row pill with Back, district search, GPS, separate Date button, and Time button).
- `DateTimePicker.jsx`: Renders the desktop `460px` two-column popover / `< 1024px` bottom sheet (`2026–2028` Monday-start calendar with holiday dots, `requestAnimationFrame` physics-smoothed `Hour` drum with non-passive wheel & touch locks, `1:1` pointer drag + `80ms` momentum, `ArrowUp`/`ArrowDown`, stacked `AM`/`PM`, and Draft-to-Apply button).
- `CategoryChips.jsx`: Renders the single-select `Sights`, `Markets`, `Travel` filter pills (`34px` desktop, `44px` horizontal scroll row below `1024px`).
- `PlacesPanel.jsx`: Desktop top-right `264px` summary card AND `< 1024px` three-state animated bottom sheet (`expanded` `"Popular places"`, `collapsed` `"Busiest ...: {name} · {level}"`, or `hidden` when a card is open). Displays up to 3 `Busy`/`Moderate` spots, up to 2 popular `Calm` spots (or `10 PM–4:59 AM` quiet notice / `"Popularity data not added yet"`), and flies to any clicked/tapped spot.
- `CrowdLegend.jsx`: Renders the floating `Calm -> Busy` color key (`#86EFAC` to `#E879F9`); hidden below `500px` viewport height on mobile/tablet so the map stays unobstructed.
- `CrowdMap.jsx`: Manages the MapLibre GL instance, OpenFreeMap Dark recoloring (ocean vs inland water vs buildings vs mask), point-heatmap & Viridis raster layers, clickable faint dots, selection ring + soft glow (`16px` desktop / `18px` mobile, `140ms`), desktop hover timer machine, and mobile tap selection.
- `HotspotCard.jsx`: Renders the place detail card (`name`, `day, hour · level`, `Best time`, `Calmer option`, Google Maps `Directions` button) plus SVG leader line (`elbow` on desktop, direct line + expandable `220ms` CSS grid accordion on `< 1024px`).
- `LandingFooter.jsx` & `AboutModal.jsx`: Bottom `NO CROWD.` branding footer and modal on Screen 1 (`LandingFooter` links `Portfolio`, `LinkedIn`, `WhatsApp` currently call `preventDefault()`).

### Data Services (`src/services/`)
- `supabaseClient.js`: Initializes Supabase JS client if `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` exist in `.env`.
- `districtService.js`: Resolves Indian district search strings and GPS coordinates via read-only Supabase `districts` lookup + India-only Nominatim (`local-*` fallback; no browser inserts).
- `hotspotService.js`: Fetches fallback POIs only when rich static places are absent via read-only Supabase `hotspots` lookup -> Overpass API -> 5 synthetic `temp-spot-*` fallbacks (no browser inserts).
- `holidayService.js`: Invokes the `holidays` Supabase Edge Function (no direct browser access to `holidays`).
- `liveAlertsService.js`: Invokes the `live-alerts` Supabase Edge Function (no direct browser access to `live_alerts`).

### Pure Utilities (`src/utils/`), Static Data (`public/data/`, `scripts/`), & Tests (`tests/`)
- `timeProfiles.js`: Type mapping (`Rule C`), popularity override merger, hourly multipliers, `timeScore`, crowd levels, `Best time`, `Calmer option`, panel section builder, and night intensity scale.
- `crowdScoring.js`: Date normalization, weekend/festival/near-term weather+news scoring (`dayScore`), district matching rule, and legacy `getCrowdTier`.
- `dateTimeHelpers.js`: District slugification, `12h <-> 24h` conversion, top-bar formatters, `2026–2028` calendar grid generation, and district holiday dot map.
- `geoHelpers.js`: Bounding box calculation, ray-casting point-in-polygon check, circular fallback boundary, inverted world mask generator, and `haversineKm`.
- `hoverTarget.js`: Pure target picker (`HIT_RADIUS = 14px`, `TAP_RADIUS = 22px`, `CLUSTER_RADIUS = 8px` listed/popularity preference) and delay constants (`90ms`, `150ms`, `400ms`).
- `placeCardLayout.js`: Pure screen math for desktop edge/panel mirroring and mobile compact card placement + minimal `easeTo` pan calculation.
- `viridisHeatmap.js`: Continuous Gaussian density grid (`max 320px`), 256-entry Reversed Viridis LUT, polygon clip PNG generator (`max 1024px`), and score-to-color mapper (used when a district lacks `{slug}-places.json`).
- `public/data/puri-places.json` & `public/data/popularity/puri.json`: 600 pre-fetched OSM places for Puri + 13 curated popularity rules (`10` exact `(name, type)` matches + `3` inline coordinate POIs).
- `scripts/build-india.py`: Offline Osmium + Wikidata pipeline that generates district place, popularity, boundary, and index JSONs under `public/data/`. *(Earlier one-off script `scripts/fetch-puri.mjs` was removed on `chore/cleanup`.)*
- `scripts/generate-district-seed.mjs`: Deterministically regenerates `supabase/sql/002_seed_india_districts.sql` (782 clean Indian districts, no `boundary_geojson`, no keys).
- `supabase/sql/002_seed_india_districts.sql`, `003_lock_down_rls.sql`, `003_lock_down_rls_undo.sql`: Idempotent district seed, least-privilege RLS lockdown (`districts`/`hotspots` public read-only; `holidays`/`live_alerts` Edge Functions only), and exact PG17 rollback template filled from the Step 0 snapshot.
- `tests/*.test.js`: Node native test suites (`npm test`) covering scoring, helpers, UI math, search, Edge Functions, post-RLS SQL invariants, India-only lookup, and read-only browser services.

---

## 4. Which APIs Are Called & When

| Service / Endpoint | File | When It Is Called | Cached Where? |
| :--- | :--- | :--- | :--- |
| **Static JSON** (`/data/{slug}-places.json`, `/data/popularity/{slug}.json`) | `App.jsx` | Once per district open (if file exists locally) | In-memory `districtStaticCache` `Map` |
| **Supabase** (`districts`, `hotspots` read-only) | `districtService.js`, `hotspotService.js` | Browser `SELECT` only (no browser `INSERT`/`UPDATE`/`DELETE`). `hotspotService.js` is skipped when bundled rich place data exists. | Seeded via `supabase/sql/002_seed_india_districts.sql` |
| **Supabase Edge Functions** (`holidays`, `live-alerts`) | `holidayService.js`, `liveAlertsService.js` | `holidays` on district open / year switch; `live-alerts` on district open for persisted UUIDs. | Edge Functions use `service_role` (`holidays`, `live_alerts`, 3-hour TTL) |
| **OSM Nominatim** (`/search`, `/reverse`) | `districtService.js` | Only on cache miss (India-only `countrycodes=in` + `country_code === 'in'`), or on **Detect** (rejects non-India GPS). | Not written by browser (`local-*` fallback) |
| **Overpass API** (`/api/interpreter`) | `hotspotService.js` | Only when bundled rich place data is absent and Supabase `hotspots` misses. | Not written by browser (`temp-spot-*` fallback) |
| **Calendarific API v2** (`/holidays`) | `supabase/functions/holidays` | Server-side only on cache miss for `(state_name, year)` (`CALENDARIFIC_API_KEY` secret). | Supabase `calendarific_raw_cache` & `holidays` |
| **Google Gemini API** (`gemini-3.5-flash-lite`, fallback `gemini-2.5-flash`) | `supabase/functions/holidays` | Server-side only to tag Calendarific holidays (`GEMINI_API_KEY` secret, quota-capped). | Supabase `holidays` |
| **Open-Meteo Forecast API** | `supabase/functions/live-alerts` | Server-side only when `live_alerts` has no row newer than 3 hours. | Supabase `live_alerts` (3-hour TTL) |
| **NewsData.io API** | `supabase/functions/live-alerts` | Server-side only alongside Open-Meteo (`NEWSDATA_API_KEY` secret, quota-capped). | Supabase `live_alerts` (3-hour TTL) |
| **OpenFreeMap Vector Tiles** (`tiles.openfreemap.org/styles/dark`) | `CrowdMap.jsx` | When Screen 2 mounts (`<CrowdMap />`), plus tile panning/zooming | Browser HTTP/tile cache |
| **Google Fonts** (`fonts.googleapis.com`) | `index.html` | Once at initial page load (`Montserrat`, `Plus Jakarta Sans`) | Browser cache |
| **Google Maps Directions** (`google.com/maps/dir/?api=1&destination=...`) | `HotspotCard.jsx` | Only when you click the **Directions** link on a place card (`target="_blank"`) | External browser tab |

**Important Zero-Network Guarantee:** Switching the **hour** (`7 AM`, `1 PM`, `7 PM`, `1 AM`), switching **chips** (`Sights`, `Markets`, `Travel`), opening/closing cards, or picking another **date within the same year** makes **0 external API calls**. Changing into a **different year** triggers `getStateHolidays(state, nextYear)` once for that new year.

---

## 5. Every Guess, Estimate, or Hardcoded Value (with File Names)

Because No Crowd does not connect to live crowd sensors or historical footfall counts, almost all scoring and visual weights are explicit engineering estimates:

### Scoring Multipliers & Base Estimates
- **Popularity tier base scores (`70`, `40`, `18`, and missing-file `40`):** Hardcoded in `popularityToBaseScore` in `src/utils/timeProfiles.js`, using hand-picked tiers (`3`, `2`, `1`) in `public/data/popularity/puri.json` (plus inline coordinates for `Puri Beach`, `Swargadwar Market`, `Grand Road` because OSM omitted/differently typed them).
- **24-hour band multipliers (`TIME_MULTIPLIERS`):** All 35 fractions (`0.05` to `1.00`) in `src/utils/timeProfiles.js` are educated guesses per place type (e.g., temples busy `8–10 AM` & `4–7 PM`, beaches peaking `4–7 PM`, markets dead `00–04 AM`).
- **Crowd level cutoffs (`>= 60` Busy, `35–59` Moderate, `< 35` Calm):** Hardcoded in `getCrowdLevel` (`src/utils/timeProfiles.js`). Legacy `getCrowdTier` in `src/utils/crowdScoring.js` hardcodes `>= 75` / `>= 45`.
- **Day score boosts & clamp (`[10, 98]`):** Weekend boost (`+15` Fri–Sun for `'market'`, `'beach'`, `'temple'`, `'highway'`, `'sight'`), default base score (`35`), holiday window (`±1` day), default holiday boost (`+35`), moderate/severe weather boosts (`+20` / `+35`), disruption news boost (`+20`), and keyword list (`NEWS_KEYWORDS`) are all hardcoded in `src/utils/crowdScoring.js`.
- **Best time & Calmer option tuning:** `6 AM–9 PM` (`6..21`) candidate window, `+10`-point "good hour" tolerance (`minScore + 10`), `>= 15`-point drop, and `40 km` max distance are hardcoded in `computeBestTime` and `findCalmerOption` (`src/utils/timeProfiles.js`).

### Fallback & External Pipeline Heuristics
- **Holiday tagging & fallback:** Gemini prompt asks for boosts strictly between `25` and `55` (up to `85` holidays per call); if Gemini is unavailable or no key exists, `deterministicHolidayFallback` assigns `45` (major festival regex, max `45` rows) or `30` (other national/religious/local), sets `affected_districts: ['ALL']`, and guesses categories from holiday name regexes (`src/services/holidayService.js`).
- **Weather severity cutoffs & news query:** Weather codes (`>= 95`, `65..82`, `51..64`, `80..81`, `45..48`, `1..3`) and rainfall limits (`>= 25 mm` severe, `>= 5 mm` moderate), news search query (`traffic OR festival OR roadblock OR protest`, top `5` articles), and the `3`-hour Supabase `live_alerts` TTL (`THREE_HOURS_MS`) are hardcoded in `src/services/liveAlertsService.js`.
- **Overpass & offline district fallback POIs:** `CATEGORY_BASE_SCORES` (`temple: 42`, `beach: 38`, `market: 40`, `transit: 36`, `highway: 32`), deterministic name-length jitter (`((name.length * 7) % 9) - 4`), `CATEGORY_CAPS` (`8/8/7/6/6`, max `35` spots), `0.55°` max half-span bounding box clamp, `0.003°` (~330m) dedupe grid, and the 5 fake fallback points (`±0.004°..0.016°` around district center — `"Central Junction"`, `"Main Bazaar"`, `"Heritage Precinct"`, `"Arterial Highway Toll"`, `"Scenic Park & Promenade"`) live in `src/services/hotspotService.js`.
- **Geocoder fallback polygon & default GPS district:** `14 km` radius (`36`-step circle) in `createFallbackPolygon` (`src/utils/geoHelpers.js`); `'Khordha'` fallback string if Nominatim reverse geocode has no city/district (`src/services/districtService.js`); Initial fallback coordinates `[85.8245, 20.2961]` / zoom `11.5` (Bhubaneswar area) in `src/components/CrowdMap.jsx`.

### Visuals, Heatmap & Interaction Constants
- **Viridis raster heatmap math (`src/utils/viridisHeatmap.js`):** 7-stop LUT colors (`#76D452` -> `#7212A6`), background weight `W_BASE = 0.15`, background value `V_BASE = 0.04`, kernel radius bounds (`1.2 km` to `5.0 km`, `5.5%` of bbox diagonal), authority curve (`0.2 + 2.8 * s²`), `MAX_FIELD_DIM = 320`, `MAX_CLIP_DIM = 1024`.
- **Point heatmap & map interaction (`src/components/CrowdMap.jsx` & `src/utils/hoverTarget.js`):** `heatmap-weight` stops (`0→0.1`, `20→0.5`, `50→1`, `100→1.6`), night dimming floor (`clamp(max / 85, 0.1, 1)` in `timeProfiles.js`), zoom-interpolated pixel radii (`40..180px` glow, `10..32px` hot core), `4px` dot (`55%` white), selection ring (`16px` desktop / `18px` mobile, `140ms` from `10px`, `2px` stroke `90%` white + blurred `7px` halo), hit radii (`14px` desktop hover, `22px` phone tap, `8px` cluster preference), and delays (`90ms` open, `150ms` switch rest, `400ms` leave grace).
- **Card geometry, Drum Physics & UI Chrome:** Desktop card (`264px` wide, `x+46, y+8`, elbow `+28, +91`) & mobile card (`min(260px, 100vw - 24px)`, `±36px` offset) in `src/utils/placeCardLayout.js`; Calendar hard bounds (`2026-01-01` to `2028-12-31`) in `src/utils/dateTimeHelpers.js`; Drum spring factor (`0.82 ** (dt / 16.67)`), `120ms` wheel snap, and max `4`-row flick momentum in `src/components/DateTimePicker.jsx`; Landing shortcut list `['Puri', 'Khordha', 'Panjim', 'Margao']` in `src/components/CommandPill.jsx`; About dialog placeholder text (`"blahhh.. blah blah blah"`) in `src/components/AboutModal.jsx`; dummy `#` links (`Portfolio`, `LinkedIn`, `WhatsApp`) in `src/components/LandingFooter.jsx`.
