# No Crowd — Technical Architecture

> **Audit Scope:** Generated strictly from the current source files in the workspace (`package.json`, `index.html`, `vite.config.js`, `src/`, and `tests/`).

---

## 1. Project Overview & Tech Stack

### What No Crowd Does
**No Crowd** (*No Crowd — District Crowd Radar*) is a dark-mode, client-side React + MapLibre GL web application that predicts and visualizes crowd congestion across administrative districts (focused on India, with global Nominatim fallback).

1. **Screen 1 (Landing Page):** Presents a minimalist obsidian search bar where users can auto-detect their district via browser GPS (`Detect`), search any district/city/region manually (`Enter`), or select one of four preset `Popular` quick-select chips (`Puri`, `Khordha`, `Panjim`, `Margao`).
2. **Screen 2 (District Heat Map View):** Resolves the district boundary and POIs through a cache-first Supabase + external API pipeline, frames the district on a custom dark MapLibre GL vector map dimmed by an inverted world mask, renders radial hotspot glow patches (`Red` / `Amber` / `Green`) and OSRM-routed glowing road corridors between nearby congested hotspots, supports live date switching (`2026-01-01` to `2028-12-31`), and displays click-to-inspect glassmorphism cards with dynamic crowd scores (`10–98`) and human-readable causes.

### Installed Packages (`package.json`)

| Package | Version | Category | Status in Current Codebase |
| :--- | :--- | :--- | :--- |
| `react` | `^19.0.0` | Runtime | **Active** — React 19 UI & hooks (`src/main.jsx`, `src/App.jsx`, `src/components/*`). |
| `react-dom` | `^19.0.0` | Runtime | **Active** — `createRoot` mount in `src/main.jsx`. |
| `maplibre-gl` | `^6.21.0` | Runtime | **Active** — WebGL vector map, worker URL setup, and CSS (`src/components/CrowdMap.jsx`). |
| `@supabase/supabase-js` | `^2.49.1` | Runtime | **Active** — Cache-first database client (`src/services/supabaseClient.js`). |
| `lucide-react` | `^0.475.0` | Runtime | **Active** — `LocateFixed`, `CornerDownLeft`, `ArrowLeft` icons (`src/components/CommandPill.jsx`). |
| `framer-motion` | `^12.4.7` | Runtime | **Unused / Leftover** — Not imported or referenced anywhere in `src/` or `tests/`. |
| `vite` | `^6.2.0` | Dev | **Active** — Dev server, production bundler, and `vite.config.js`. |
| `@vitejs/plugin-react` | `^4.3.4` | Dev | **Active** — React JSX transform plugin in `vite.config.js`. |
| `tailwindcss` | `^4.0.9` | Dev | **Active** — Utility styling loaded via `@import "tailwindcss";` in `src/index.css`. |
| `@tailwindcss/vite` | `^4.0.9` | Dev | **Active** — Tailwind CSS v4 Vite integration in `vite.config.js`. |

**NPM Scripts (`package.json`):**
- `dev`: `vite`
- `build`: `vite build`
- `preview`: `vite preview`
- `test`: `node --test tests/*.test.js`

### Environment Variables (`import.meta.env`)
Only environment variable names referenced in client code are listed below:
- `VITE_SUPABASE_URL` (`src/services/supabaseClient.js`)
- `VITE_SUPABASE_PUBLISHABLE_KEY` (`src/services/supabaseClient.js`)
- `VITE_CALENDARIFIC_API_KEY` (`src/services/holidayService.js`)
- `VITE_GEMINI_API_KEY` (`src/services/holidayService.js`)
- `VITE_NEWSDATA_API_KEY` (`src/services/liveAlertsService.js`)

### Workspace Folder & File Tree

```text
mark6_no_crowd/
├── index.html                           # Dark-mode HTML shell loading Montserrat (700) & Plus Jakarta Sans (400/500/600)
├── package.json                         # Dependencies, scripts, and ESM configuration
├── vite.config.js                       # Vite configuration enabling React and Tailwind CSS v4 plugins
├── dist/                                # Pre-built Vite production bundle output (index.html, CSS, JS, MapLibre worker)
├── tests/
│   └── crowdScoring.test.js             # Node native test runner suite covering scoreHotspots and geoHelpers
└── src/
    ├── main.jsx                         # Boots React StrictMode root into #root and imports global styles
    ├── index.css                        # Imports Tailwind CSS v4 and customizes dark MapLibre attribution & date picker UI
    ├── App.jsx                          # Manages top-level screen state, district data pipeline, Escape dismissal, and memoized scoring
    ├── components/
    │   ├── AboutModal.jsx               # Renders the dismissible About Us dialog overlay from the landing footer
    │   ├── CommandPill.jsx              # Renders the centered landing search bar or the docked top-left district control pill
    │   ├── CrowdMap.jsx                 # Manages MapLibre GL lifecycle, vector styling, inverted district mask, OSRM corridors, and hotspot glows
    │   ├── HotspotCard.jsx              # Renders the anchored desktop / bottom-sheet mobile inspection card for a selected hotspot
    │   └── LandingFooter.jsx            # Renders the bottom NO CROWD. wordmark, placeholder links, and About Us trigger on Screen 1
    ├── services/
    │   ├── supabaseClient.js            # Sanitizes VITE_SUPABASE_URL and initializes the nullable Supabase client singleton
    │   ├── districtService.js           # Resolves search queries and GPS coords via Supabase districts cache and Nominatim APIs
    │   ├── hotspotService.js            # Fetches, curates, and caches up to 35 categorized district POIs via Supabase and Overpass API
    │   ├── holidayService.js            # Loads, filters, and caches annual state holidays via Supabase, Calendarific, and Gemini AI
    │   └── liveAlertsService.js         # Fetches and caches 3-hour TTL weather (Open-Meteo) and disruption news (NewsData.io)
    └── utils/
        ├── crowdScoring.js              # Computes deterministic crowd scores (10-98), tiers, human-readable reasons, and alert summary
        └── geoHelpers.js                # Implements GeoJSON bbox extraction, ray-casting point-in-polygon, fallback circles, inverted masks, and Haversine math
```

---

## 2. UI & Frontend Architecture

### Global Typography & Palette (`index.html`, `src/index.css`)
- **Fonts:**
  - `'Plus Jakarta Sans', sans-serif` (weights `400`, `500`, `600`) — global body & UI font (`html, body, #root`).
  - `'Montserrat', sans-serif` (weight `700`) — `.font-montserrat` utility & `NO CROWD.` brand wordmark.
- **Root CSS Tokens (`src/index.css`):**
  - `color-scheme: dark`
  - `--bg-void: #111113` (Landing background)
  - `--bg-map: #14161B` (District map canvas & MapLibre background)
  - Primary foreground text: `#F4F4F5`
  - `.tabular-nums`: `font-variant-numeric: tabular-nums` (used on date picker & score counters)

---

### Screen 1: Landing Page (`viewMode === 'landing'`)
Implemented across `src/App.jsx`, `src/components/CommandPill.jsx`, `src/components/LandingFooter.jsx`, and `src/components/AboutModal.jsx`.

1. **Lazy Map Isolation:** `<CrowdMap />` is strictly gated by `{viewMode === 'district' && <CrowdMap ... />}` in `src/App.jsx`. No MapLibre instance, worker, or tile request runs on Screen 1.
2. **Centered Search Pill (`CommandPill.jsx` with `isDistrictView={false}`):**
   - Full-viewport centered flex wrapper (`fixed inset-0 z-20 pointer-events-none`) with inner container offset by `marginTop: -24px`.
   - **Pill `<form>`:** `width: min(92vw, 620px)`, `height: 52px`, `rounded-full`, `bg-[#18181B]`, `border-[#27272A]`, `p-[6px]`.
   - **`Detect` Button:** `h-[38px]`, `bg-[#202024]`, `border-[#2E2E32]`, text `#D4D4D8` (hover border `#3F3F46`, text `#FFFFFF`), `LocateFixed` icon (`14px`) + `"Detect"`. Triggers `handleDetectGps` in `App.jsx` (`navigator.geolocation.getCurrentPosition` with `{ enableHighAccuracy: false, timeout: 10000 }`).
   - **Divider:** `1px × 22px`, `#27272A`.
   - **Search Input:** Transparent text input with placeholder `"Search district, city or region (e.g., Puri, Khordha, Panjim)..."`, text `#F4F4F5`, placeholder `#71717A`.
   - **`Enter` Button:** `type="submit"`, `h-[38px]`, `bg-[#202024]`, `border-[#2E2E32]`, `CornerDownLeft` icon (`13px`) + `"Enter"`. Calls `handleSubmitSearch(query.trim())`.
   - **`Popular` Chips Row:** `"Popular"` label (`#6E6E77`) followed by `POPULAR_DISTRICTS = ['Puri', 'Khordha', 'Panjim', 'Margao']` separated by `•` (`#3F3F46`). Chips use `bg-[#161619]`, `border-[#252529]`, text `#8E8E93` (hover border `#3F3F46`, text `#E4E4E7`). Clicking any chip calls `handleQuickSelect(cityName)`.
   - **Error Banner:** Rendered conditionally below chips (`text-red-400`, `bg-[#18181B]`, `border-[#27272A]`, `rounded-full`).
3. **Landing Footer (`LandingFooter.jsx`):**
   - Fixed bottom-center (`bottom: 36px`, `left: 50%`, `transform: translateX(-50%)`, `z-20`).
   - **Wordmark (`<h1>`):** `"NO CROWD."` in `Montserrat` `700`, `20px`, `letter-spacing: 0.24em`, `paddingLeft: 0.24em`, color `#F4F4F5`.
   - **Links (`<nav>`):** `Portfolio` (`#6E6E77`, hover `#D4D4D8`), LinkedIn SVG (`#A1A1AA`, hover `#F4F4F5`), WhatsApp SVG (`#8E8E93`, hover `#F4F4F5`), and `About Us` button (`#6E6E77`, hover `#D4D4D8`, triggers `setAboutOpen(true)`). `Portfolio`, `LinkedIn`, and `WhatsApp` currently use `href="#"` with `e.preventDefault()`.
4. **About Modal (`AboutModal.jsx`):**
   - Full-screen backdrop `bg-black/60` (`z-50`). Clicking the backdrop, the top-right `×` button (`#8E8E93`), or pressing `Escape` dismisses the modal.
   - Dialog box (`max-w-sm`): `bg-[#18181B]`, `border-[#27272A]`, `rounded-[12px]`, `padding: 20px 24px`, title `"About Us"` (`#F4F4F5`), body `"blahhh.. blah blah blah"` (`#A1A1AA`).

#### Screen 1 -> Screen 2 State Handoff (`src/App.jsx`)
When a user submits a search (`handleSubmitSearch`), clicks a `Popular` chip (`handleQuickSelect`), or resolves GPS (`handleDetectGps`):
1. `App.jsx` sets `errorMessage` to `''` and `isLoading` to `true`, then awaits `resolveDistrict(searchText)` or `resolveDistrictByCoords(lat, lng)`.
2. Upon obtaining `resolvedDistrict`, `loadDistrictPipeline(resolvedDistrict, selectedDate)` runs:
   - Sets `district` state to `resolvedDistrict`.
   - Formats `query` as `"${district_name}, ${state_name}"` (or `district_name` alone if `state_name` is empty).
   - Clears `activeHotspot` (`null`) and immediately sets `viewMode` to `'district'` (mounting `<CrowdMap>` and switching `<CommandPill>` into top-left mode).
   - While `Promise.all([getDistrictHotspots(...), getStateHolidays(...), getLiveAlerts(...)])` executes, `isLoading` stays `true`, rendering a non-blocking centered pill (`z-30`) reading `"Loading district map..."`.
   - Once resolved, populates `rawHotspots`, `holidays`, and `liveAlerts`, and clears `isLoading`.

---

### Screen 2: District Heat Map View (`viewMode === 'district'`)

#### Map Engine & Initialization (`src/components/CrowdMap.jsx`)
- **Engine:** `maplibre-gl` (`^6.21.0`) with Vite-bundled Web Worker (`maplibre-gl/dist/maplibre-gl-worker.mjs?url` passed to `maplibregl.setWorkerUrl(...)`).
- **Tile Style URL:** `'https://tiles.openfreemap.org/styles/dark'`.
- **Map Options:**
  - `center`: `[Number(district.center_lng) || 85.8245, Number(district.center_lat) || 20.2961]` (`INITIAL_CENTER = [85.8245, 20.2961]`)
  - `zoom`: `INITIAL_ZOOM = 11.5`
  - `attributionControl: { compact: true, customAttribution: 'MapLibre · © OpenStreetMap contributors · Wikidata' }` (with links; expanded by default on `>= 1024px` desktop, collapsed on `< 1024px` and offset above the inline theme slider on `<= 767px` phones; styled dark in `src/index.css`)
  - Rotation and pitch disabled: `pitchWithRotate: false`, `dragRotate: false`, `touchPitch: false`, `map.touchZoomRotate.disableRotation()`.

#### Vector Clutter Removal & Style Overrides (`map.on('style.load')`)
Every layer from the OpenFreeMap Dark style is iterated and filtered or restyled:

| Style Layer Selector | Visibility | Exact Paint / Width Overrides |
| :--- | :--- | :--- |
| `layer.type === 'symbol'` | `none` | All text labels, road shields, and POI icons hidden |
| `layer.type === 'fill-extrusion'` | `none` | All 3D building extrusions hidden |
| `layer.type === 'background'` | `visible` | `'background-color': '#14161B'` |
| `layer.type === 'fill'` where `source-layer === 'water'` or `id` includes `'water'` | `visible` | `'fill-color': '#262B35'`, `'fill-opacity': 1` (moved above mask) |
| All other `layer.type === 'fill'` | `none` | Landuse, parks, and flat building footprints hidden |
| `layer.type === 'line'` where `source-layer === 'waterway'` | `visible` | `'line-color': '#222731'`, `'line-opacity': 0.9` |
| `layer.type === 'line'` (`transportation` + `id` includes `'casing'`) | `none` | Road casings hidden |
| `layer.type === 'line'` (`transportation`, non-casing, excluding `rail`/`ferry`/`aerial`): `motorway` / `trunk` / `primary` | `visible` | `'line-color': '#485060'`, `'line-opacity': 0.95`, `'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.0, 11, 1.6, 14, 2.8]` |
| `layer.type === 'line'` (`transportation`, non-casing, excluding `rail`/`ferry`/`aerial`): `secondary` / `tertiary` | `visible` | `'line-color': '#343A47'`, `'line-opacity': 0.88`, `'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.6, 11, 1.1, 14, 2.0]` |
| `layer.type === 'line'` (`transportation`, non-casing, excluding `rail`/`ferry`/`aerial`): other local roads | `visible` | `'line-color': '#282D38'`, `'line-opacity': 0.78`, `'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.4, 13, 0.8, 16, 1.4]` |
| All other `layer.type === 'line'` (rail, ferry, aerial, boundaries, etc.) | `none` | Hidden |

#### Inverted District Mask & Camera Framing (`CrowdMap.jsx` + `geoHelpers.js`)
- `buildInvertedMask(district.boundary_geojson)` constructs a world-spanning exterior ring (`[-180, -85]` to `[180, 85]`) and inserts the district `Polygon` outer ring (`coordinates[0]`) or each `MultiPolygon` outer ring (`poly[0]`) as GeoJSON cutout holes.
- Source `'district-mask-source'` feeds `'district-mask-fill'` (`fill-color: '#060709'`, `fill-opacity: 0.44`), dimming everything outside the active district.
- Source `'district-border-source'` feeds `'district-border-line'` (`line-color: 'rgba(255, 255, 255, 0.30)'`, interpolated `line-width`: `1.1` at z8, `1.5` at z12, `1.8` at z15).
- Camera framing calls `map.fitBounds([[west, south], [east, north]], { padding: 56, duration: 0, maxZoom: 13 })` via `getBoundingBox`; if no valid polygon exists, sources are cleared and `map.jumpTo({ center: [center_lng, center_lat], zoom: 11.5 })` runs instead.

#### Exact Bottom-to-Top WebGL Layer Z-Order
Because `CrowdMap.jsx` adds custom layers and then calls `map.moveLayer(id, 'district-border-line')` first on `waterFillLayerIds` and second on `bridgeLineLayerIds`, the rendered WebGL stack from bottom to top is:

1. **OpenFreeMap Base Layers:** `background` (`#14161B`), `waterway` lines (`#222731`), and non-bridge `transportation` road lines (`#282D38` / `#343A47` / `#485060`).
2. **`district-mask-fill`:** Inverted outer-world shadow fill (`#060709` at `0.44` opacity).
3. **Re-ordered OpenFreeMap `water` Fill Layers:** Ocean, rivers, and lakes (`#262B35`, `1.0` opacity) kept bright above the dimming mask.
4. **Re-ordered OpenFreeMap `bridge` Line Layers:** Bridges (`transportation` layers whose ID includes `'bridge'`) lifted above water fills.
5. **`district-border-line`:** District boundary stroke (`rgba(255, 255, 255, 0.30)`).
6. **`roads-glow-outer`:** OSRM corridor outer bloom (`line-blur: 10`, `line-opacity: 0.55`, width `8`/`18`/`26` at z9/13/16).
7. **`roads-glow-core`:** OSRM corridor inner core (`line-blur: 1`, `line-opacity: 0.95`, width `2`/`4`/`6` at z9/13/16).
8. **`hotspots-outer-glow`:** Radial outer halo (`circle-blur: 1.15`, `circle-opacity: 0.45`, radius `24`/`42`/`64` at z9/12/15).
9. **`hotspots-mid-glow`:** Radial mid bloom (`circle-blur: 0.65`, `circle-opacity: 0.72`, radius `11`/`20`/`30` at z9/12/15).
10. **`hotspots-core`:** Bright center dot (`circle-blur: 0.15`, `circle-opacity: 0.98`, radius `3.5`/`5.5`/`7.5` at z9/12/15).
11. **`hotspots-hit-area`:** Invisible interactive circle (`circle-radius: 18`, `circle-opacity: 0`).

---

### Overlays & Interactions

#### 1. Hotspot Radial Glow & OSRM Road Glow Layers (`CrowdMap.jsx`)
- **Hotspots (`hotspots-source`):** Point features encode `color` and `coreColor` per spot via `getHotspotVisualProps(spot)`:
  - Score `>= 75` (*Heavy Crowd*): `color: '#FF1E42'`, `coreColor: '#FF5C77'`
  - Score `45–74` (*Moderate Crowd*): `color: '#FF9F1C'`, `coreColor: '#FFB84D'`
  - Score `< 45` (*Clear*): `color: '#10B981'`, `coreColor: '#34D399'`
- **Congested Road Corridors (`corridors-source`):** `LineString` features from OSRM carry `color` and `coreColor` based on `avgScore = Math.round((scoreA + scoreB) / 2)` via `getCorridorColors(avgScore)`:
  - `avgScore >= 75`: `color: '#FF1E42'`, `coreColor: '#FF6B81'`
  - `avgScore < 75`: `color: '#FF9F1C'`, `coreColor: '#FFD166'`

#### 2. Top-Left Command Pill (`CommandPill.jsx` with `isDistrictView={true}`)
- Docked at `fixed top-[20px] left-[20px] z-20`, glassmorphism styling (`height: 44px`, `padding: 0 14px`, `background: rgba(18, 19, 24, 0.88)`, `backdrop-filter: blur(12px)`, `border: 1px solid rgba(255, 255, 255, 0.12)`, `border-radius: 9999px`).
- **Controls (left to right):**
  1. **Back Button (`ArrowLeft`, `16px`):** Calls `handleResetToLanding` (returns to `'landing'`, resets `district`, `rawHotspots`, `activeHotspot`, `errorMessage`, `query`, `isLoading`).
  2. **GPS Detect Button (`LocateFixed`, `15px`):** Re-runs `handleDetectGps` without leaving Screen 2.
  3. **District Search Input (`w-[125px] sm:w-[170px]`):** Pressing `Enter` inside the form submits a new district search (`handleSubmitSearch`).
  4. **Divider:** `1px × 18px` (`rgba(255, 255, 255, 0.12)`).
  5. **Date Picker (`<input type="date">`):** Range `min="2026-01-01"` to `max="2028-12-31"`, `tabular-nums`, `colorScheme: 'dark'`. Calls `handleDateChange`: updates `selectedDate` immediately (triggering instant memoized re-scoring) and only re-queries `getStateHolidays` if `nextDate.slice(0, 4) !== selectedDate.slice(0, 4)`.
- Displays a floating red error pill beneath the bar if `errorMessage` is set.

#### 3. Click-to-Inspect Hotspot Card (`CrowdMap.jsx`, `HotspotCard.jsx`, `App.jsx`)
- **Selection & Screen Projection:**
  - Hovering `'hotspots-hit-area'` sets canvas cursor to `'pointer'`.
  - Clicking `'hotspots-hit-area'` matches the feature against `scoredHotspotsRef.current` (by `id` or `place_name`), projects `[lng, lat]` to screen pixel coordinates via `map.project(...)`, updates `hotspotScreenPoint`, and calls `handleSelectHotspot`.
  - `map.on('move', syncActivePoint)` and a `useEffect` on `activeHotspot` continuously update `hotspotScreenPoint` so the card follows pan/zoom changes.
  - `activeScoredHotspot` in `App.jsx` re-links `activeHotspot` to the updated `scoredHotspots` array whenever `selectedDate` changes, updating the open card's score and reason live.
- **Layout & Styling (`HotspotCard.jsx`):**
  - Glassmorphic card (`z-30`, `rgba(20, 21, 27, 0.90)`, `backdrop-filter: blur(14px)`, `border: 1px solid rgba(255, 255, 255, 0.14)`, `border-radius: 12px`, `box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55)`).
  - **Mobile (`window.innerWidth < 640`):** Docked bottom card (`bottom-[68px] left-[16px] right-[16px]`).
  - **Desktop (`window.innerWidth >= 640`):** `280px` wide card positioned near the marker with viewport clamping: `left = clamp(16, screenPoint.x + 18, innerWidth - 296)` and `top = clamp(76, screenPoint.y - 24, innerHeight - 132)`.
  - **Content:** `place_name`, `{score}/100 • {statusLabel}` (using `#FF4D6A` for `>=75`, `#FFB347` for `45–74`, `#34D399` for `<45`), and `reason` (`line-clamp-2`).
- **Dismiss Triggers:**
  1. Clicking the card's `×` close button (`onClose`).
  2. Clicking the same hotspot glow again (toggled off in `handleSelectHotspot`).
  3. Clicking anywhere on the map outside `'hotspots-hit-area'` (`map.on('click')` checks `queryRenderedFeatures` and calls `onMapBackgroundClick` if empty).
  4. Pressing the `Escape` key (global `keydown` handler in `App.jsx` dismisses `aboutOpen` first, otherwise `activeHotspot`).
  5. Loading a new district (`loadDistrictPipeline`) or returning to Landing (`handleResetToLanding`).

---

## 3. Database Schema & Cache-First Data Pipeline

### Supabase Client Initialization (`src/services/supabaseClient.js`)
```js
const rawUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseUrl = rawUrl.replace(/\/rest\/v1\/?$/, '');
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
export const supabase =
  supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
```
- **URL Sanitization:** Strips a trailing `/rest/v1` or `/rest/v1/` suffix if provided in `VITE_SUPABASE_URL`.
- **Null-Client Fallback:** If either `VITE_SUPABASE_URL` or `VITE_SUPABASE_PUBLISHABLE_KEY` is missing, `supabase` is `null`. All service modules skip DB reads/writes, call external APIs directly, and return synthetic client-side records (`id: "local-..."` for districts, `id: "temp-spot-..."` for hotspots).

### Supabase Tables, Queries, Writes & Cache Lifetimes

| Table | Service / Function | Columns Queried / Written | Query Filters | Write Behavior | Cache Lifetime |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `districts` | `districtService.js` (browser `SELECT` only) / `live-alerts` (`service_role` `SELECT`) | `select('*')` (browser); `select('id, district_name, center_lat, center_lng')` (Edge Function) | 1) `.ilike('district_name', '%<primary>%')` (+ optional `.ilike('state_name', ...)`) `.limit(10/20)`<br>2) Canonical re-check: `.ilike('district_name', canonical.district_name).ilike('state_name', canonical.state_name).limit(1)` | **No browser writes** (RLS read-only). Seeded via `supabase/sql/002_seed_india_districts.sql` (782 Indian districts, no `boundary_geojson`). Cache miss returns `{ id: 'local-<state>--<district>', ...canonical }`. | Seeded / static |
| `hotspots` | `hotspotService.js` (browser `SELECT` only; skipped when rich place data exists) | `select('*')` | `.eq('district_id', district.id)` (skipped if `!supabase` or `district.id` starts with `'local-'`) | **No browser writes** (RLS read-only). Cache miss falls back to Overpass / 5 synthetic spots with `id: 'temp-spot-<idx>'`. | Read-only cache |
| `holidays` | `supabase/functions/holidays` (`service_role` only; browser uses `holidayService.js` → `functions.invoke('holidays')`) | `select('*')`; writes `state_name`, `year`, `holiday_date`, `holiday_name`, `affected_districts`, `affected_categories`, `crowd_boost` | `.eq('state_name', canonicalState).eq('year', year)` | Server-side `.insert(tagged.rows).select('*')` for Gemini-tagged rows only. Browser has zero table access. | **1-year state-scoped** (keyed by `state_name` + `year`) |
| `live_alerts` | `supabase/functions/live-alerts` (`service_role` only; browser uses `liveAlertsService.js` → `functions.invoke('live-alerts')`) | `select('*')`; writes `district_id`, `fetched_at`, `weather_severity`, `weather_summary`, `news_headlines` | Fresh hit: `.eq('district_id', district.id).gt('fetched_at', cutoffIso).order('fetched_at', { ascending: false }).limit(1)` | Server-side `.upsert(record, { onConflict: 'district_id' }).select('*').single()`. Browser has zero table access. | **3-hour TTL** (`LIVE_ALERTS_TTL_HOURS`, default `3`) |

### External Services & Exact API Contracts

1. **Nominatim Search (`districtService.js` — `fetchNominatimCandidates`)**
   - **Endpoint:** `GET https://nominatim.openstreetmap.org/search`
   - **Parameters:** `format=json`, `polygon_geojson=1`, `addressdetails=1`, `limit=6`, `q=<query>`, and **always** `countrycodes=in` (responses are also filtered to `address.country_code === 'in'`; no worldwide fallback).
   - **Headers:** `Accept: application/json`
   - **Parsing:** `pickBestCandidate` scores results (`+50` for `Polygon`/`MultiPolygon`, `+30` for `class === 'boundary' && type === 'administrative'`, `+25` for `addresstype` `state_district`/`county`, `+15` for `city`/`town`, `+ importance * 10`). `extractCanonicalLocation` strips leading `"district "` / trailing `" district"`, resolves `state_name` (default `'India'`), and replaces missing/non-polygon geometries with `createFallbackPolygon(lat, lng, 14, 36)` (14 km radius, 36-step polygon).

2. **Nominatim Reverse Geocoding (`districtService.js` — `resolveDistrictByCoords`)**
   - **Endpoint:** `GET https://nominatim.openstreetmap.org/reverse`
   - **Parameters:** `format=json`, `lat`, `lon`, `zoom=10`, `addressdetails=1`.
   - **Headers:** `Accept: application/json`
   - **Parsing:** Rejects any response whose `address.country_code` is not `'in'` (throws `'Could not detect a district in India from GPS coordinates.'`). Otherwise extracts `address.state_district || county || city || town || village` (cleaned, defaulting to `'Khordha'`) and `address.state || ''`, then passes both into `resolveDistrict(districtName, stateName)`.

3. **Overpass API (`hotspotService.js` — `getDistrictHotspots`)**
   - **Endpoint:** `POST https://overpass-api.de/api/interpreter`
   - **Headers:** `Content-Type: application/x-www-form-urlencoded;charset=UTF-8`
   - **Body (`data=<Overpass QL>`):** Uses `[out:json][timeout:20]` and `out center 120` over `getSafeSearchBbox(district)` (district bbox clamped to `±0.55°` from center, or `±0.35°` if bbox is missing) querying:
     - `temple`: `nwr["amenity"="place_of_worship"]["name"]`
     - `beach`: `nwr["natural"="beach"]["name"]`, `nwr["tourism"="attraction"]["name"]`
     - `market`: `nwr["amenity"="marketplace"]["name"]`, `nwr["shop"="mall"]["name"]`
     - `transit`: `nwr["railway"="station"]["name"]`, `nwr["amenity"="bus_station"]["name"]`
     - `highway`: `nwr["highway"="toll_booth"]`, `nwr["highway"="motorway_junction"]["name"]`, `way["bridge"="yes"]["highway"~"primary|trunk|motorway"]["name"]`
   - **Parsing (`curateHotspots`):** Requires `tags.name || tags['name:en']` and finite `lat`/`lon` (or `center.lat`/`center.lon`); enforces `isPointInGeoJson` inside district polygon; drops duplicates within `< 0.003°` lat & lng (~330 m); enforces per-category caps (`temple: 8`, `beach: 8`, `market: 7`, `transit: 6`, `highway: 6`) and overall max `35` hotspots.

4. **Calendarific API (`holidayService.js` — `getStateHolidays`)**
   - **Endpoint:** `GET https://calendarific.com/api/v2/holidays`
   - **Parameters:** `api_key=<VITE_CALENDARIFIC_API_KEY>`, `country=IN`, `year=<numericYear>`. (Returns `[]` immediately if key missing).
   - **Parsing (`filterHolidaysForState`):** Keeps entries where `states` is falsy, `'All'`, or includes `stateName` (substring match); drops entries where `type` matches `/season/i`; validates `YYYY-MM-DD` `date.iso` and `name`; deduplicates by `date::lowercase(name)`.

5. **Google Gemini API (`holidayService.js` — `callGeminiTagging` & `tagHolidaysWithGemini`)**
   - **Endpoint:** `POST https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=<VITE_GEMINI_API_KEY>`
   - **Model Fallback Order:** `'gemini-3.5-flash-lite'`, then `'gemini-2.5-flash'` if the first returns HTTP `404`.
   - **Request Body:** Sends up to `85` condensed `{ date, name, type }` holidays with `generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }`.
   - **Parsing:** Parses `candidates[0].content.parts[0].text` as JSON array of `{ holiday_date, holiday_name, affected_districts, affected_categories, crowd_boost }`, clamping `crowd_boost` to `[25, 55]` (default `35`), defaulting `affected_districts` to `['ALL']` and `affected_categories` to `['temple', 'market', 'transit']`, and deduplicating rows.

6. **Open-Meteo API (`liveAlertsService.js` — `fetchOpenMeteo`)**
   - **Endpoint:** `GET https://api.open-meteo.com/v1/forecast`
   - **Parameters:** `latitude`, `longitude`, `current=weather_code,precipitation`, `daily=weather_code,precipitation_sum`, `timezone=auto`.
   - **Parsing (`classifyWeather`):** Evaluates `code = current.weather_code ?? daily.weather_code[0] ?? 0` and `rain = daily.precipitation_sum[0] ?? current.precipitation ?? 0`:
     - `code >= 95 || (65 <= code <= 82) || rain >= 25` -> `severe` (`"Heavy Rain / Storm Advisory"`)
     - `(51 <= code <= 64) || (80 <= code <= 81) || rain >= 5` -> `moderate` (`"Light Rain / Wet Roads"`)
     - `45 <= code <= 48` -> `moderate` (`"Fog / Reduced Visibility"`)
     - `1 <= code <= 3` -> `normal` (`"Partly Cloudy • Clear Roads"`)
     - Otherwise -> `normal` (`"Clear Weather"`)

7. **NewsData.io API (`liveAlertsService.js` — `fetchLocalNews`)**
   - **Endpoint:** `GET https://newsdata.io/api/1/news`
   - **Parameters:** `apikey=<VITE_NEWSDATA_API_KEY>`, `q="<districtName>" (traffic OR festival OR roadblock OR protest)`, `country=in`.
   - **Parsing:** Slices top `5` items from `data.results` into `{ title, link, source: item.source_id || 'Local News', pubDate }`.

8. **OSRM Public Router (`CrowdMap.jsx` — `fetchOsrmRoute`)**
   - **Endpoint:** `GET https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`
   - **Parsing:** Validates `routes[0].geometry.type === 'LineString'` and `Array.isArray(geometry.coordinates)` within a `4000 ms` `AbortController` timeout.

9. **OpenFreeMap (`CrowdMap.jsx`)**
   - **Style URL:** `https://tiles.openfreemap.org/styles/dark` consumed directly by `new maplibregl.Map(...)`.

### Cache Hit vs. Cache Miss vs. Date Change Flow

```mermaid
flowchart TD
    Start["User Action: Search / Popular Chip / GPS Detect"] --> IsGPS{"GPS Detect?"}
    IsGPS -- "Yes" --> RevGeo["Nominatim /reverse -> districtName + stateName"]
    IsGPS -- "No" --> ResDist["resolveDistrict"]
    RevGeo --> ResDist

    ResDist --> DistCheck{"Supabase districts cache hit?"}
    DistCheck -- "Hit" --> DistReady["Resolved District"]
    DistCheck -- "Miss" --> NomSearch["Nominatim /search (countrycodes=in, fallback global)"]
    NomSearch --> DistInsert["Insert into Supabase districts (or local-* fallback)"]
    DistInsert --> DistReady

    DistReady --> Pipeline["loadDistrictPipeline: Parallel Promise.all"]

    Pipeline --> HotCheck{"hotspots cache hit for district_id?"}
    HotCheck -- "Hit" --> HotReady["rawHotspots"]
    HotCheck -- "Miss" --> Overpass["Overpass POST (bbox clamped +/-0.55 deg)"]
    Overpass --> OverpassEmpty{"0 valid POIs?"}
    OverpassEmpty -- "Yes" --> SynthSpots["buildFallbackHotspots (5 synthetic POIs)"]
    OverpassEmpty -- "No" --> Curate["curateHotspots (max 35, caps & 330m dedupe)"]
    SynthSpots --> HotInsert["Insert into Supabase hotspots"]
    Curate --> HotInsert
    HotInsert --> HotReady

    Pipeline --> HolCheck{"holidays cache hit for (state_name, year)?"}
    HolCheck -- "Hit" --> HolReady["holidays"]
    HolCheck -- "Miss" --> CalAPI["Calendarific GET country=IN&year=Y"]
    CalAPI --> GemAPI["Gemini JSON Tagging (3.5-flash-lite -> 2.5-flash)"]
    GemAPI --> GemFail{"API/JSON failed?"}
    GemFail -- "Yes" --> RegexHol["deterministicHolidayFallback"]
    GemFail -- "No" --> HolInsert["Insert into Supabase holidays"]
    RegexHol --> HolInsert
    HolInsert --> HolReady

    Pipeline --> AlertCheck{"live_alerts hit with fetched_at > now - 3h?"}
    AlertCheck -- "Hit" --> AlertReady["liveAlerts"]
    AlertCheck -- "Miss" --> LiveFetch["Open-Meteo Forecast + NewsData.io News"]
    LiveFetch --> AlertUpsert["Update existing or Insert new live_alerts row"]
    AlertUpsert --> AlertReady

    HotReady --> Score["useMemo: scoreHotspots (in-memory)"]
    HolReady --> Score
    AlertReady --> Score

    DateChange["User Changes Date in CommandPill"] --> YearDiff{"nextYear != prevYear?"}
    YearDiff -- "Yes" --> HolCheck
    YearDiff -- "No" --> Score

    Score --> RenderMap["Update MapLibre hotspots-source + selectCongestedPairs"]
    RenderMap --> RouteCache{"Pair in osrmRouteCache?"}
    RouteCache -- "Hit (instant)" --> DrawCorridors["Update corridors-source colors & geometry"]
    RouteCache -- "Miss" --> FetchOSRM["OSRM Driving API (concurrency 2, 4s timeout)"]
    FetchOSRM --> DrawCorridors
```

---

## 4. Core Business Logic & Crowd Scoring Engine

### Hotspot Base Score & Curation (`src/services/hotspotService.js`)
Each Overpass POI is assigned to one of five categories (`classifyOverpassElement`) with a category baseline and deterministic name-length jitter in `[-4..+4]`, clamped to `[25, 45]`:

| Category | OSM Tags Matched | Base Score | Category Cap | Fallback POI Base |
| :--- | :--- | :---: | :---: | :---: |
| `temple` | `amenity=place_of_worship` | `42` | `8` | `40` |
| `beach` | `natural=beach`, `tourism=attraction` | `38` | `8` | `26` |
| `market` | `amenity=marketplace`, `shop=mall` | `40` | `7` | `42` |
| `transit` | `railway=station`, `amenity=bus_station` | `36` | `6` | `38` |
| `highway` | `highway=toll_booth`, `highway=motorway_junction`, `way[bridge=yes][highway~primary\|trunk\|motorway]` | `32` | `6` | `32` |

`jitter = ((name.length * 7) % 9) - 4`, `base_crowd_score = Math.max(25, Math.min(45, base + jitter))`. During scoring, missing `base_crowd_score` defaults to `35`.

### Mathematical Scoring Formula (`scoreHotspots` in `src/utils/crowdScoring.js`)
For each hotspot (`category = (spot.category || 'market').toLowerCase()`), starting from `score = Number(spot.base_crowd_score) || 35`:

$$\text{rawScore} = \text{base\_crowd\_score} + \Delta_{\text{weekend}} + \Delta_{\text{festival}} + \Delta_{\text{weather}} + \Delta_{\text{news}}$$

$$\text{crowd\_score} = \operatorname{clamp}\bigl(\operatorname{round}(\text{rawScore}),\, 10,\, 98\bigr)$$

Exact rule definitions and additive terms:

1. **Weekend Multiplier (`+15`):**
   - Active when `parseLocalDate(selectedDate).getDay()` is `5` (Friday), `6` (Saturday), or `0` (Sunday) AND `category` is in `WEEKEND_CATEGORIES = Set(['market', 'beach', 'temple', 'highway'])` (`transit` excluded).
   - Adds `+15`; pushes `{ priority: 2, text: 'Weekend Evening Rush' }`.
2. **Festival Matching (`+crowd_boost`, range `25–55`, fallback `35`):**
   - Filters `holidays` to `activeHolidays` where `Math.abs(diffInDays(selectedDate, holiday_date)) <= 1` (`±1` day window) AND `matchesDistrict(holiday.affected_districts, districtName)` is `true` (matches if empty, `'ALL'`, exact match, or bidirectional substring match).
   - Applies the **first** matching holiday in `activeHolidays` whose `affected_categories` is empty or includes `category` (`break` after first match).
   - Adds `Number(holiday.crowd_boost) || 35` (Gemini constrains to `[25, 55]`; `deterministicHolidayFallback` assigns `45` if `majorKeyword` regex matches, else `30`).
   - Pushes `{ priority: 4, text: 'Festival Surge: <holiday_name>' }`.
3. **Weather Severity Boost (`+35` or `+20`):**
   - Active only when `isNearTerm` (`0 <= diffInDays(selectedDate, todayStr) <= 1`, i.e., today or tomorrow) AND `weatherSeverity !== 'normal'` AND `category` is in `WEATHER_CATEGORIES = Set(['highway', 'transit'])`.
   - Adds `+35` if `weather_severity === 'severe'`, or `+20` if `'moderate'`.
   - Pushes `{ priority: 3, text: 'Weather Bottleneck Alert' }`.
4. **News Keyword Trigger (`+20`):**
   - Active only when `isNearTerm` (`0 <= daysFromToday <= 1`) AND `category` is in `NEWS_CATEGORIES = Set(['highway', 'transit', 'market'])`.
   - Finds the first headline in `liveAlerts.news_headlines` whose `title` matches:
     `/\b(traffic|jam|congestion|protest|bandh|roadblock|closure|diversion|rally|crowd|festival|procession|yatra|flood|waterlogging)\b/i`
   - Adds `+20`; truncates `title` to `52` chars (`...` appended if `length === 52`) and pushes `{ priority: 3, text: cleanTitle }`.
5. **Clamping & Ordering:**
   - Final score is rounded and clamped to `[10, 98]`.
   - `scoredHotspots` is sorted descending by `crowd_score`.

### Color Thresholds & Status Labels
Thresholds (`>= 75`, `>= 45`, `< 45`) are consistent across scoring, map rendering, and UI cards, though exact hex codes and labels vary slightly per module:

| Score Range | Tier | `crowdScoring.js` (`getCrowdTier`) | `CrowdMap.jsx` (`getHotspotVisualProps` / `getCorridorColors`) | `HotspotCard.jsx` |
| :--- | :--- | :--- | :--- | :--- |
| **`75 – 98`** | Red | `Heavy Crowd` (`Avoid`), `#EF4444` | `Heavy Crowd`, Halo `#FF1E42`, Core `#FF5C77` (Corridor `#FF1E42` / `#FF6B81`) | `Heavy Crowd`, `#FF4D6A` |
| **`45 – 74`** | Amber | `Moderate`, `#F59E0B` | `Moderate Crowd`, Halo `#FF9F1C`, Core `#FFB84D` (Corridor `#FF9F1C` / `#FFD166`) | `Moderate Crowd`, `#FFB347` |
| **`10 – 44`** | Green | `Clear Flow` (`Clear`), `#10B981` | `Clear`, Halo `#10B981`, Core `#34D399` | `Clear`, `#34D399` |

### Reason String Construction (`src/utils/crowdScoring.js`)
- **When `reasons.length > 0`:** Sorts triggered reasons descending by `priority` (`4` Festival > `3` Weather / News > `2` Weekend). If two or more reasons exist and `reasons[1].priority >= 2` with distinct text, joins the top two as `"<top> + <second>"`; otherwise uses `reasons[0].text`.
- **When `reasons.length === 0` (`getDefaultReason`):**
  - If `score < 45`: `beach` -> `"Low-Density Coastal Escape Zone"`, `temple` -> `"Calm Off-Peak Heritage Access"`, `market` -> `"Light Local Footfall Expected"`, `transit` -> `"Smooth Transit Corridor Flow"`, `highway` -> `"Free-Flowing Arterial Route"`, fallback -> `"Clear Movement Corridor"`.
  - If `score >= 45`: `temple` -> `"Steady Devotee Footfall"`, `beach` -> `"Moderate Visitor Activity"`, `market` -> `"Active Commercial Footfall"`, `transit` -> `"Peak Commuter Interchange Window"`, `highway` -> `"Moderate Junction Bottleneck"`, fallback -> `"Moderate Local Activity"`.

### OSRM Corridor Pairing, Caching & Failure Handling (`src/components/CrowdMap.jsx`)
1. **Candidate Selection (`selectCongestedPairs`):**
   - Filters `scoredHotspots` to spots with `crowd_score >= 55` and finite `lat`/`lng`, sorts descending by `crowd_score`, and keeps at most the top `10` spots.
   - Performs greedy 1-to-1 nearest-neighbor pairing (each hotspot can belong to at most one pair; loop stops at `pairs.length < 6`, effectively capped at `5` pairs from `10` candidates).
   - Pairs `spotA` with the nearest unpaired `spotB` whose Haversine distance (`haversineKm` in `src/utils/geoHelpers.js`) is between **`0.3 km` and `8.0 km`** inclusive.
2. **Route Geometry Cache (`osrmRouteCache`):**
   - Module-scoped `Map` persists across date changes and Screen 1 <-> Screen 2 switches.
   - Symmetric key via `getSortedPairKey(a, b)`: formats `${lng.toFixed(4)},${lat.toFixed(4)}` and orders lexicographically (`p1|p2`) so direction does not duplicate requests.
   - On date changes, cached routes are applied to `corridors-source` synchronously with recalculated `avgScore` colors before any uncached pairs are queried.
   - Uncached pairs are fetched through an async worker pool with max concurrency `2`.
3. **API Fallbacks & Error Handling:**
   - **OSRM:** Uses a `4000 ms` `AbortController` timeout chained to React effect cleanup. Non-2xx responses, aborts, network errors, or invalid geometries return `null` silently (pair skipped, not cached).
   - **Nominatim:** Throws user-facing errors surfaced in `CommandPill` when search yields zero candidates or HTTP fails; GPS reverse geocode defaults empty district names to `'Khordha'` and maps browser geolocation `code === 1` to a permission-denied message.
   - **Overpass:** Catches errors with `console.warn` and falls back to `buildFallbackHotspots(district)` (5 synthetic spots offset around `center_lat`/`center_lng`).
   - **Calendarific / Gemini:** Missing Calendarific key or fetch failure returns `[]`; missing Gemini key, 404 across both models, HTTP errors, or malformed JSON trigger `deterministicHolidayFallback`.
   - **Open-Meteo / NewsData.io:** Network/HTTP errors log `console.warn` and gracefully degrade to `{ severity: 'normal', summary: 'Clear Weather' }` and `[]` headlines.

---

## 5. Current Limitations, Placeholders & Cleanup Audit

### UI Placeholders
- **`src/components/AboutModal.jsx` (line 39):** Modal body still contains placeholder copy (`"blahhh.. blah blah blah"`).
- **`src/components/LandingFooter.jsx` (lines 39, 51, 71):** `Portfolio`, `LinkedIn`, and `WhatsApp` links all point to `href="#"` and cancel clicks with `e.preventDefault()`.

### Dead / Unused Packages & Code
- **Unused Dependency (`package.json`):** `framer-motion` (`^12.4.7`) is installed but never imported in any source or test file.
- **Unused Scoring Outputs (`src/utils/crowdScoring.js` & `src/App.jsx`):**
  - `scoreHotspots` computes and returns `activeHolidays` and `alertStatus` (`{ level, label, weatherSummary, weatherSeverity, headlines }` labeled `"Build top-right status alert summary"`), but `App.jsx` only destructures `{ scoredHotspots }` and displays no district alert banner or news feed UI.
  - `getCrowdTier` populates `spot.tier` (`shortLabel`, `badgeBg`, `badgeBorder`, `textColor`, `color`), which is unused by `CrowdMap.jsx` and `HotspotCard.jsx` (each implements separate inline color/label mappings).
- **Duplicate Mask Export (`src/utils/geoHelpers.js`):** Exports both `buildInvertedMaskGeoJson` (used by `tests/crowdScoring.test.js`) and `buildInvertedMask` (a thin alias used by `CrowdMap.jsx`).
- **Build Artifacts:** `dist/` is a gitignored Vite build output directory (generated by `npm run build`). *(Design reference folder `setup/` was removed on `chore/cleanup`.)*

### Known Browser & Implementation Edge Cases
- **Client-Side API Keys & Direct DB Writes:** Because `VITE_CALENDARIFIC_API_KEY`, `VITE_GEMINI_API_KEY`, `VITE_NEWSDATA_API_KEY`, and `VITE_SUPABASE_PUBLISHABLE_KEY` are read in browser code via `import.meta.env`, Vite embeds them in the public client bundle. Caching directly from the browser also requires permissive client `INSERT`/`UPDATE` policies on Supabase tables.
- **Nominatim Browser Limitations:** `districtService.js` calls public `nominatim.openstreetmap.org` directly from client browsers, where `User-Agent` headers cannot be customized in `fetch` and no client-side throttling exists beyond user input — risking rate limiting (`429`) or Referer/policy blocks under heavy usage.
- **Public Unauthenticated Community Endpoints:** Overpass (`overpass-api.de`) and OSRM (`router.project-osrm.org`) have strict shared rate limits; failed OSRM calls are neither cached negatively nor retried until the next state trigger.
- **Gemini Primary Model 404 Round-Trip:** `holidayService.js` always attempts `gemini-3.5-flash-lite` before falling back on `404` to `gemini-2.5-flash`, adding latency on uncached state-year holiday lookups whenever the primary model ID is unavailable.
- **In-Flight Search Race Condition (`src/App.jsx`):** `loadDistrictPipeline` does not track a request sequence ID or abort stale `Promise.all` calls if a user triggers a second district search before the first completes.
- **Multi-Polygon Enclaves (`src/utils/geoHelpers.js`):** `buildInvertedMaskGeoJson` takes only `coordinates[0]` (exterior ring) per polygon, omitting interior hole rings (enclaves) from the inverted mask cutout.
- **Overpass Unnamed Toll Booth Filtering (`src/services/hotspotService.js`):** The Overpass query fetches `nwr["highway"="toll_booth"]` without requiring a `name` tag, yet `curateHotspots` drops any element missing `tags.name || tags['name:en']`.
- **Responsive Card & Midnight Date Edge Cases:**
  - `HotspotCard.jsx` evaluates `window.innerWidth >= 640` only during render without a `resize` listener, and `CrowdMap.jsx` does not re-project `hotspotScreenPoint` on map container resize.
  - `todayStr` in `App.jsx` is memoized once at mount (`useMemo(() => getTodayDateString(), [])`), so `isNearTerm` weather/news scoring will not shift if a tab remains open past midnight.
