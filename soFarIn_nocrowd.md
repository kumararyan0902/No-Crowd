# `soFarIn_nocrowd.md` — AI Engineering Handoff Document

> **Purpose:** Single-file, zero-ambiguity architectural handoff for **No Crowd (`nocrowd`)**. Paste or upload this document into any AI with zero prior chat history to establish full repository truth before editing code.
>
> **Verification Legend:** Unlabeled or `CONFIRMED` = verified directly in workspace files/Git/command output. `INFERRED` = deduced from code patterns or naming. `UNKNOWN` = referenced externally or in the handoff prompt, but missing or unverifiable from this repository.

---

## 0. Document Metadata & AI Quick-Start Brief

| Field | Value | Status |
| :--- | :--- | :--- |
| **Snapshot Date** | `2026-12-24` (`00:26 +05:30` IST) | `CONFIRMED` |
| **Repository Root** | `d:\Projects\mark6_no_crowd` | `CONFIRMED` |
| **Package Name / Version** | `no-crowd` (`package.json`, `v1.0.0`, `"type": "module"`) | `CONFIRMED` |
| **Git Remote** | `origin` → `https://github.com/kumararyan0902/No-Crowd.git` | `CONFIRMED` |
| **Current Branch** | `feature/district-places` (tracking `origin/feature/district-places`) | `CONFIRMED` |
| **Latest Commit (`HEAD`)** | `94a7cc0` — `Add Khordha app data export` (`2026-12-23`) | `CONFIRMED` |
| **`main` Branch Pointer** | `f03b9cf` — `Merge branch 'fix/a11y-focus-warnings'` (`2026-12-21`) | `CONFIRMED` |
| **Working Tree State** | **DIRTY**: 4 modified tracked files (`public/data/khordha-places.json`, `public/data/popularity/khordha.json`, `scripts/build-places.py`, `scripts/output/places-Khordha-ranked.json`) + 1 untracked file (`implementation.md`) | `CONFIRMED` |
| **Existing Git Tags** | `stage-one-ui` (`c186f10`), `toggle-verified` (`5b6d1e2`), `brutalist-baseline` (`9e1af4e`), `minimal-baseline` (`f697490`) | `CONFIRMED` |
| **Missing Prompt-Referenced Tag/Branch** | Tag `pre-theme-toggle` and branch `feature/unlock-districts` **do not exist** in this repo | `CONFIRMED` |
| **Node Runtime Verified** | `v22.17.1` (ran `npm test` → **45/45 passed**) | `CONFIRMED` |
| **Deployment Target** | GitHub remote confirmed; **no Wrangler config, Cloudflare Worker, or CI workflow exists in this repo** (`npx wrangler deploy` target is outside/absent from repo) | `UNKNOWN` |

### Executive Summary
**No Crowd** (*No Crowd — District Crowd Radar*) is a dark-mode, client-side React 19 + Vite 6 + Tailwind CSS v4 + **MapLibre GL** web app that estimates and visualizes outdoor crowd levels across administrative districts (primarily Indian districts, with Puri and Khordha in Odisha having bundled static place/popularity datasets) for any selected date (`2026-01-01` to `2028-12-31`) and hour (`12 AM`–`11 PM`). Rather than ingesting live cell-tower footfall, it runs a two-stage heuristic scoring model—combining static or Supabase/Overpass POIs, Calendarific + Gemini-tagged holidays, and Open-Meteo + NewsData.io near-term disruption signals into a day score, then multiplying by category-specific hour-of-day curves—to render either a WebGL point heatmap (when `public/data/{slug}-places.json` exists) or a clipped two-canvas Reversed Viridis raster PNG. Both themes (**Brutalist** default and **Minimal** on toggle) are merged into `main` via PR #1 (`e681db0`) plus accessibility fixes (`f03b9cf`), while active unmerged work on `feature/district-places` builds an offline OSM PBF + Wikidata Python pipeline (`scripts/build-places.py`) and exports Khordha data.

### Read This First Before Editing Anything
1. **Stack reality check:** The live map engine is **MapLibre GL** (`maplibre-gl@^6.21.0`), **NOT** Leaflet.js. Weather comes from **Open-Meteo**, **NOT** OpenWeather. There is **no Cloudflare Worker, no `wrangler.toml`, no SQL migration folder, and no audio subsystem** inside this repository. All external API calls execute directly in the browser.
2. **Trust code, not old docs:** Both `ARCHITECTURE.md` (First Commit era: describes OSRM corridors, Montserrat, Plus Jakarta Sans, radial hotspot glows) and `HOW_IT_WORKS.md` (pre-theme-toggle era: describes single dark theme, no Khordha JSON, 30 tests) are **stale**. Always verify against `src/`.
3. **Current phase & dirty tree:** You are on `feature/district-places` (2 commits ahead of `main`, with uncommitted edits to `scripts/build-places.py` and Khordha JSON exports, plus untracked `implementation.md`). Do not discard or overwrite those changes without explicit approval.
4. **Dual-theme contract:** `brutalist` is the default (`DEFAULT_THEME = 'brutalist'`); `minimal` is the secondary theme. Geometry is shared via `src/styles/layout.css` (with `font-size: 90%` root scaling at `>= 768px` for **both** themes), skins are scoped under `[data-theme="minimal"]` and `[data-theme="brutalist"]` in `src/index.css` plus per-component `STYLES[theme]` maps, and `<CrowdMap key={theme} />` **intentionally remounts** on theme switches.
5. **Top risk areas:** (a) Browser-exposed API keys (`VITE_*`) and unthrottled client-side Nominatim/Overpass calls; (b) `khordha-places.json` contains **zero** `station`/`bus_station`/`bus_stop`/`highway` entries, leaving the `Travel` chip empty; (c) `dist/` is stale (`2026-12-21`, missing Khordha JSON); (d) `CrowdMap.jsx` passes `attributionControl: false` while dead CSS/JS still expects OpenFreeMap attribution controls; (e) uncommitted `build-places.py` container-absorption logic dropped `Kanjia lake`, `Kala Bhoomi Odisha Crafts Museum`, and `Tribal Research Institute Museum` from Khordha's ranked top 20.

---

## 1. Current Context Inventory (What You Know Right Now)

### Sources Inspected
- **Configs & manifests:** `package.json`, `vite.config.js`, `index.html`, `.gitignore`, `.env` (**variable names only; values redacted**).
- **Docs & specs in repo:** `ARCHITECTURE.md`, `HOW_IT_WORKS.md`, `implementation.md` (untracked).
- **Frontend source (`src/`):** `main.jsx`, `App.jsx`, `index.css`, `styles/layout.css`, `theme/ThemeContext.jsx`, `theme/themeStorage.js`, all 11 components in `src/components/`, all 5 services in `src/services/`, all 7 utils in `src/utils/`.
- **Scripts & static data:** `scripts/build-places.py`, `scripts/fetch-puri.mjs`, `scripts/overrides.json`, `scripts/output/places-Puri-ranked.json`, `scripts/output/places-Khordha-ranked.json`, `public/data/popularity/puri.json`, `public/data/popularity/khordha.json`, schema/type counts of `public/data/puri-places.json` and `public/data/khordha-places.json`.
- **Visual-cue folder (`setup/`):** Directory listing and file sizes of `setup/district_pageUI/ai_generated_district_page_ui.png` (5.40 MB), `setup/landing_page_ui/ai_generated_landing_page_ui.jpg` (2.30 MB), `setup/landing_page_ui/landing_page_background.avif` (994 KB). Confirmed via grep that **none** are imported by `src/` or `index.html`.
- **Build output (`dist/`):** File listing and modification timestamps (`dist/index.html` = `2026-12-21 23:25:40`, `dist/assets/index-DoAkSFAq.js` = `1,720,900` bytes, `dist/assets/index-kZTRLitA.css` = `122,828` bytes, `dist/assets/maplibre-gl-worker-BIfDCW5g.mjs` = `524,310` bytes, bundled Inter & Space Grotesk font files; contains `puri` data only, **no `khordha` data**).
- **Tests (`tests/`):** Test counts across all 9 `*.test.js` files and live execution of `npm test` (45/45 passing).
- **Git history:** `git status`, `git branch -a -vv`, `git tag -l -n3`, `git remote -v`, `git log --all --graph --decorate`, `git log --stat`, `git log --summary --diff-filter=ADR`, `git diff`, and targeted diffs/shows (`9451a8d`, `c073b86`, `f697490`, `6f9a990`, `4a74ab9`, `9e1af4e`, `c86aaac`, `b43ea2f`, `5b6d1e2`, `c186f10`, `e681db0`, `6cd5f90`, `943f259`, `f03b9cf`, `94a7cc0`).

### Knowledge Classification

#### `CONFIRMED`
- Exact tech stack, dependencies, scripts, file tree, component architecture, CSS tokens, dual-theme switching mechanics, scoring equations, API URLs, caching logic, static dataset counts, merge verification for Puri & Khordha popularity files, unit test results (45/45 pass), and Git history/branches/tags listed above.

#### `INFERRED`
- **Database table schemas (types, PKs, FKs, indexes):** Only column names queried/inserted/updated by `src/services/*.js` are confirmed; SQL types (e.g., `uuid`/`bigint`, `jsonb`, `timestamptz`) and uniqueness constraints are inferred from JS usage.
- **Reason for uncommitted `build-places.py` diff:** The added `# One venue, one dot` container-absorption pass was clearly written to prevent duplicate dots inside large venues (zoos, museums, temple complexes), though its 10 km² area threshold had side effects on Khordha (see Sections 8 & 9).
- **Reason `key={theme}` was placed on `<CrowdMap />`:** `MAP_STYLES[theme]` is read inside `useEffect([], ...)` `style.load` once per mount, so remounting avoids stale closure styles.
- **Remote `.osm.pbf` input file:** `scripts/build-places.py` reads `sys.argv[1]`, implying an external Odisha/India OSM PBF dump (stored outside the repo) is passed manually.

#### `UNKNOWN` / Missing Context
- **Remote Supabase configuration:** Exact DDL/column types, indexes, triggers, views, RPC functions, RLS policies, anon/publishable insert/update grants, project region, and current cached row counts/size.
- **Cloudflare Pages/Workers deployment:** No `wrangler.toml`, `wrangler.jsonc`, `functions/`, `_redirects`, `_headers`, or GitHub Actions workflow exists in this repo. Any live deployment URL, build command, env var setup, or `npx wrangler deploy` script lives outside this repo.
- **External API quotas & key validity:** Actual tier limits, remaining credits, and billing alerts for Calendarific, Gemini (`gemini-3.5-flash-lite` / `gemini-2.5-flash`), NewsData.io, and Supabase.
- **Live browser QA & responsive matrix:** No 190-case QA matrix, Playwright/Cypress artifacts, screenshots, or pass/fail counts across `360×640`, `768×1024`, `1023×768`, `1024×768`, `1440×900` exist in this repo. Live rendering checks for Puri (desktop/mobile) and mobile place names are `UNVERIFIED`.
- **Historical items mentioned in handoff prompt but absent from repo:** `pre-theme-toggle` tag, `feature/unlock-districts` branch, Leaflet.js, OpenWeather API, audio cues/files, `Plus Jakarta Sans` in active code (removed in `c186f10`), and landing page background image wiring (`setup/landing_page_ui/landing_page_background.avif` is unused).
- **Uncommitted `implementation.md` status:** File describes creating `scripts/fetch-places.mjs` (Overpass-based), which was **never created**; the repo instead implemented `scripts/build-places.py` (offline PBF + Wikidata). Whether `implementation.md` is obsolete or awaiting cleanup is `UNKNOWN`.
- **Visual design images in `setup/`:** Binary images were cataloged by path/size only; visual pixel content was not audited.

---

## 2. Project Overview & Product Scope

### Core Problem & Target Users
- **Problem:** Travelers, pilgrims, and locals visiting busy Indian districts lack a fast, free way to anticipate *when* and *where* outdoor crowds peak (temples, beaches, markets, transit hubs) without relying on paid/restricted live location telemetry.
- **Target Users:** Day-trippers, pilgrims, tourists, and local commuters checking expected congestion before leaving—especially mobile users checking quickly while out.
- **Conceptual Model:** Every district displays an interactive dark vector map dimmed outside its administrative boundary. Places in the selected category (`Sights`, `Markets`, or `Travel`) receive a **day score** (`10–98`, driven by base popularity + weekend + festival ±1d + near-term weather/news) multiplied by a **category-specific hour factor** (`0.05–1.00`) to produce a **time score** (`0–100`), classified as `Busy` (`>= 60`), `Moderate` (`35–59`), or `Calm` (`< 35`).

### Core Features
| Feature | Details | Status |
| :--- | :--- | :--- |
| **District Discovery** | Free-text search (`Enter`), browser GPS (`Detect`), 4 preset chips (`Puri`, `Khordha`, `Panjim`, `Margao`) | `CONFIRMED` |
| **Date Selector** | Monday-start calendar bounded to `2026-01-01` – `2028-12-31`, holiday indicator dots (`>=40` bright silver, `<40` muted grey) | `CONFIRMED` |
| **Hour Selector** | 12-hour infinite-wrap drum (`1`–`12`, physics spring + wheel + drag + flick momentum + keyboard arrows) + stacked `AM`/`PM` toggle, draft-to-`Apply` commit | `CONFIRMED` |
| **Category Filters** | Single-select `Sights`, `Markets`, `Travel` (desktop floating chips; `< 1024px` dropdown in top bar row 2) | `CONFIRMED` |
| **Crowd Heatmaps** | WebGL heatmap layers when `public/data/{slug}-places.json` exists; two-canvas Gaussian Reversed Viridis raster PNG otherwise | `CONFIRMED` |
| **Popular Places Summary** | Desktop top-right card / `< 1024px` 3-state animated bottom sheet (`expanded`, `collapsed`, `hidden`): top 3 `Busy`/`Moderate` + top 2 popular `Calm` | `CONFIRMED` |
| **Place Inspection Card** | Hover (desktop fine-pointer, `90ms`/`150ms`/`400ms` delays) or click/tap (`22px` mobile radius) opens card with status badge, `Best time`, `Alternative`, Google Maps `Directions` link, SVG leader line | `CONFIRMED` |
| **Calmer Alternatives** | Suggests same-`profileType`, listed, named, non-`Busy`, `>= 15` pts calmer spot within `40 km` | `CONFIRMED` |
| **Dual Theme Mode** | `ThemeSlider` switch toggling **Brutalist** (default) ↔ **Minimal**, persisted in `localStorage['nocrowd-theme']` | `CONFIRMED` |

### Geographic Scope & Gating
- **Preset chips (`CommandPill.jsx`):** `['Puri', 'Khordha', 'Panjim', 'Margao']`.
- **Static rich datasets (`public/data/`):** Only **Puri** (`puri-places.json`: 600 POIs + `popularity/puri.json`: 13 entries) and **Khordha** (`khordha-places.json`: 244 POIs working tree / 258 at `HEAD` + `popularity/khordha.json`: 20 entries).
- **All other districts (including Panjim & Margao):** **Not hard-gated**—they resolve dynamically via Supabase `districts` → Nominatim (`countrycodes=in`, then global fallback), load POIs via Supabase `hotspots` → Overpass API (or 5 synthetic fallback spots), and render the clipped Viridis raster PNG heatmap instead of the WebGL point heatmap. Without a `popularity/{slug}.json` file, `PlacesPanel` displays `"Popularity data not added yet"` and `findCalmerOption` reports `"Calmer option: not available yet"`.

### Operational Constraints
- **Zero-cost / free-tier public APIs:** OpenFreeMap vector tiles, OSM Nominatim, Overpass API, Open-Meteo, Calendarific free tier, NewsData.io free tier, Google Gemini free/low-cost flash tier.
- **Caching discipline:** First open caches district boundary, hotspots, annual state holidays, and 3-hour live alerts in Supabase. Switching chips, hours, dates within the same year, or opening cards triggers **zero network requests**.
- **Performance:** `<CrowdMap />` is unmounted on Screen 1 (zero map/WebGL/tile cost on landing). `districtStaticCache` memoizes static JSON fetches per session.
- **Mobile-first ergonomics:** Explicit `< 1024px` tablet/phone architecture, `44px` minimum touch targets on mobile controls, `@media (hover: hover)` guards preventing sticky tap hover states, safe-area insets (`env(safe-area-inset-*)`), and `< 500px` landscape adaptations.

---

## 3. Annotated Repository Map

> **Absent directories/subsystems (`CONFIRMED`):** No Cloudflare Worker (`worker/`, `functions/`, `wrangler.toml`), no SQL migrations (`supabase/`, `migrations/`), no audio files (`*.mp3`, `*.wav`, `*.ogg`, `*.m4a`), no CI workflows (`.github/`), no E2E/visual QA test reports.

```text
mark6_no_crowd/
├── .env                                    # Local Vite secrets (5 VITE_* keys — gitignored; values NOT read/logged)
├── .gitignore                              # Ignores node_modules/, dist/, .env, .env.*, API_Keys.txt
├── index.html                              # HTML shell, no-flash data-theme script, Google Fonts (Brutalist + Inter)
├── package.json                            # Deps & scripts (dev, build, preview, test); NOTE: framer-motion is UNUSED
├── package-lock.json                       # npm lockfile (v2/v3)
├── vite.config.js                          # Minimal Vite 6 config (@vitejs/plugin-react + @tailwindcss/vite)
├── ARCHITECTURE.md                         # [STALE] Audit from initial commit (describes OSRM corridors & old fonts)
├── HOW_IT_WORKS.md                         # [STALE] Audit from minimal-baseline era (pre-theme-toggle, pre-Khordha)
├── implementation.md                       # [UNTRACKED / SUPERSEDED] Prompt plan for unbuilt scripts/fetch-places.mjs
│
├── dist/                                   # [GITIGNORED / STALE 2026-12-21] Built bundle (missing khordha JSONs)
│   ├── index.html                          # Compiled HTML entry
│   ├── assets/                             # 1.72 MB JS, 123 KB CSS, 524 KB maplibre worker, Inter + Space Grotesk fonts
│   └── data/                               # Copy of puri-places.json & popularity/puri.json only
│
├── public/
│   └── data/
│       ├── puri-places.json                # 600 OSM POIs (incl. hotels/ATMs/fuel filtered at runtime; 78.8 KB)
│       ├── khordha-places.json             # [MODIFIED] 244 POIs (HEAD: 258); NO transit/highway types! (35.9 KB)
│       └── popularity/
│           ├── puri.json                   # 13 entries (10 exact matches + 3 inline lat/lng overrides)
│           └── khordha.json                # [MODIFIED] 20 entries (all exact matches to khordha-places.json)
│
├── scripts/
│   ├── build-places.py                     # [MODIFIED] Offline OSM PBF + Wikidata SPARQL ranker & non-overwriting exporter
│   ├── fetch-puri.mjs                      # [LEGACY / ONE-OFF] Nominatim + Overpass fetcher that created puri-places.json
│   ├── overrides.json                      # Manual add/hide/rename rules for Puri and Khordha
│   └── output/
│       ├── places-Puri-ranked.json         # Ranked top-N inspection output for Puri (22 entries)
│       └── places-Khordha-ranked.json      # [MODIFIED] Ranked top-N output for Khordha (20 entries)
│
├── setup/                                  # [UNUSED AT RUNTIME] AI design reference images (not imported anywhere)
│   ├── district_pageUI/
│   │   └── ai_generated_district_page_ui.png  # 5.40 MB district UI visual cue
│   └── landing_page_ui/
│       ├── ai_generated_landing_page_ui.jpg   # 2.30 MB landing UI visual cue
│       └── landing_page_background.avif       # 994 KB landing background image (NOT wired into app!)
│
├── src/
│   ├── main.jsx                            # React 19 createRoot entry; imports @fontsource Inter/Space Grotesk & ThemeProvider
│   ├── App.jsx                             # Root state, district loading pipeline, 2-stage scoring memos, dock clearance sync
│   ├── index.css                           # Shared theme-slider/switch-morph CSS + [data-theme="minimal"] & [data-theme="brutalist"] skins
│   ├── styles/
│   │   └── layout.css                      # Theme-independent layout tokens, 90% desktop scale (>=768px), 5 breakpoints, mobile sheet CSS
│   ├── theme/
│   │   ├── themeStorage.js                 # THEMES, DEFAULT_THEME ('brutalist'), localStorage helpers ('nocrowd-theme')
│   │   └── ThemeContext.jsx                # React context syncing data-theme attribute & localStorage
│   ├── components/
│   │   ├── AboutModal.jsx                  # [DEAD / UNTHEMED PLACEHOLDER] Still has "blahhh.. blah blah blah"; unreachable
│   │   ├── CategoryChips.jsx               # Desktop-only (>=1024px) Sights / Markets / Travel pill tablist + --chips-bottom sync
│   │   ├── CommandPill.jsx                 # 1,649-line dual-theme landing search bar & district top bar (desktop + mobile 2-row + cat dropdown)
│   │   ├── CrowdLegend.jsx                 # Calm → Busy legend bar + hosts inline mobile ThemeSlider (<768px)
│   │   ├── CrowdMap.jsx                    # 1,791-line MapLibre GL engine, style overrides, dual heatmap, labels, hover/tap, selection ring
│   │   ├── DateTimePicker.jsx              # 1,432-line 2026–2028 calendar + rAF physics hour drum + AM/PM + draft Apply (popover / sheet)
│   │   ├── DistrictShadow.jsx              # Brutalist-only SVG hard offset shadow clipped outside district polygon via evenodd clipPath
│   │   ├── HotspotCard.jsx                 # 819-line anchored place card (desktop elbow leader; mobile expandable accordion + auto-pan)
│   │   ├── LandingFooter.jsx               # Renders "NO CROWD." wordmark only; [DEAD] unused nav styles, preventNav, onOpenAbout prop
│   │   ├── PlacesPanel.jsx                 # Desktop top-right summary card & <1024px 3-state animated bottom sheet
│   │   └── ThemeSlider.jsx                 # Brutalist ↔ Minimal switch + one-shot data-theme-switching animation trigger
│   ├── services/
│   │   ├── supabaseClient.js               # Sanitizes trailing /rest/v1, exports nullable Supabase JS client singleton
│   │   ├── districtService.js              # Cache-first district search & GPS reverse geocode (Supabase districts → Nominatim)
│   │   ├── hotspotService.js               # Cache-first fallback POIs (Supabase hotspots → Overpass → 5 synthetic spots)
│   │   ├── holidayService.js               # Cache-first annual holidays (Supabase holidays → Calendarific → Gemini → regex fallback)
│   │   └── liveAlertsService.js            # 3-hour TTL weather + news (Supabase live_alerts → Open-Meteo + NewsData.io)
│   └── utils/
│       ├── crowdScoring.js                 # Stage A dayScore (10–98), weekend/festival/weather/news rules; legacy getCrowdTier (75/45)
│       ├── dateTimeHelpers.js              # Slugify, 12h/24h formats, 2026–2028 calendar grid, shared matchesDistrict, holiday dot map
│       ├── geoHelpers.js                   # Bbox, ray-casting point-in-polygon, fallback circle, inverted mask + duplicate alias, Haversine
│       ├── hoverTarget.js                  # Pure target picker (HIT=14px, TAP=22px, CLUSTER=8px, delays 90/150/400ms)
│       ├── placeCardLayout.js              # Pure desktop mirroring/elbow math + mobile compact card & minimal easeTo pan math
│       ├── timeProfiles.js                 # Rule C mapping, popularity merger, TIME_MULTIPLIERS, timeScore, Best time, Calmer option, panel builder
│       └── viridisHeatmap.js               # Dual-theme 256-stop LUTs, 320px Gaussian field, 1024px evenodd polygon-clipped PNG generator
│
└── tests/                                  # Node native test runner (node --test tests/*.test.js) — 9 files, 45 tests
    ├── crowdScoring.test.js                # 5 tests: scoring boosts, sight weekend, empty district, geoHelpers
    ├── dateTimeHelpers.test.js             # 5 tests: hour/time conversion, formatters, calendar bounds, holiday dots
    ├── holidayService.test.js              # 1 test: Gemini prompt & fallback include sight category
    ├── hotspotService.test.js              # 2 tests: attraction → sight/beach classification & curateHotspots
    ├── hoverTarget.test.js                 # 3 tests: constants, 14px radius, 8px cluster listed/popularity priority
    ├── placeCardLayout.test.js             # 5 tests: desktop mirroring/clamping & mobile placement/pan math
    ├── themeStorage.test.js                # 7 tests: normalizeTheme, DEFAULT_THEME='brutalist', storage fallbacks
    ├── timeProfiles.test.js                # 9 tests: Rule C, multipliers, real puri merge, Best time, Calmer option, panel, intensity
    └── viridisHeatmap.test.js              # 8 tests: Brutalist & Minimal LUTs, score styles, field ramps, evenodd clip
```

---

## 4. Architecture & End-to-End Pipeline

### ASCII Architecture Diagram

```text
+---------------------------------------------------------------------------------+
|                              USER BROWSER (Client)                              |
|  index.html (inline no-flash data-theme) -> main.jsx (ThemeProvider + Fonts)    |
+---------------------------------------------------------------------------------+
                                        |
                                        v
+---------------------------------------------------------------------------------+
|                         src/App.jsx (No URL Router)                             |
|  viewMode: 'landing' (NO map mounted)  --->  'district' (mounts CrowdMap)       |
|  State: query, selectedDate, selectedTime, activeChip, activeHotspot, sheetPref |
+---------------------------------------------------------------------------------+
         |                     |                         |                    |
         | Search/Chip/GPS     | loadDistrictPipeline    | Memos (0 network)  | UI Render
         v                     | (Promise.all x 4)       v                    v
+-------------------+          |              +--------------------+  +-----------------------+
| districtService   |          |              | timeProfiles.js    |  | CommandPill           |
| 1. Supabase       |          |              |  prepareDistrict   |  | DateTimePicker        |
|    `districts`    |          |              |  Places            |  | CategoryChips (>1023) |
| 2. Nominatim      |          |              |        |           |  | PlacesPanel / Sheet   |
|    /search or     |          |              |        v           |  | CrowdLegend           |
|    /reverse       |          |              | crowdScoring.js    |  | ThemeSlider           |
+-------------------+          |              |  scoreHotspots     |  | HotspotCard + SVG     |
                               |              |  (dayScore 10-98)  |  | DistrictShadow (Brut) |
         +---------------------+              |        |           |  +-----------------------+
         |           |           |         |  |        v           |              |
         v           v           v         v  | timeProfiles.js    |              v
  +------------+ +----------+ +----------+ +--+  applyTimeProfile  |  +-----------------------+
  | hotspotSvc | |holidaySvc| |liveAlerts| |St|  (timeScore 0-100) |  | CrowdMap (MapLibre GL)|
  |            | |          | |          | |at|  filter activeChip |  | key={theme}           |
  | Supabase   | | Supabase | | Supabase | |ic|                    |  | OpenFreeMap Dark      |
  | `hotspots` | |`holidays`| |`live_    | |JS|                    |  | Dual Heatmap:         |
  |     |      | |    |     | | alerts`  | |ON|                    |  | - richPlaces: WebGL   |
  |     v      | |    v     | | (3h TTL) | |  |                    |  |   point heatmap       |
  | Overpass   | |Calenda-  | |    |     | |pu|                    |  | - fallback: 2-canvas  |
  | API POST   | |rific v2  | |    v     | |bl|                    |  |   Viridis PNG raster  |
  |     |      | |    |     | |Open-Meteo| |ic|                    |  | Faint 4px dots + ring |
  |     v      | |    v     | |+ NewsData| |/d|                    |  | ['within'] labels     |
  | 5 fallback | |Gemini AI | |.io       | |at|                    |  +-----------------------+
  | synth POIs | |(fallback | |          | |a/|                    |
  |            | |regex)    | |          | |  |                    |
  +------------+ +----------+ +----------+ +--+                    |
                                              +--------------------+
  Offline Build Pipeline (manual CLI, Python):
  [Local .osm.pbf] + [Wikidata SPARQL] + [scripts/overrides.json]
         --> scripts/build-places.py
         --> scripts/output/places-{District}-ranked.json
         --> public/data/{district}-places.json + public/data/popularity/{district}.json
             (non-overwriting export; committed manually)
```

### Step-by-Step Pipeline Trace

#### 1. User Interaction
- **Landing (`viewMode === 'landing'`):** Text search (`Enter`), `Detect` (browser `navigator.geolocation.getCurrentPosition`, `{ enableHighAccuracy: false, timeout: 10000 }`), or `Popular` quick-select chips (`Puri`, `Khordha`, `Panjim`, `Margao`).
- **District (`viewMode === 'district'`):** Back button resets to landing; location input re-searches; GPS button re-detects; Date/Time button(s) open `DateTimePicker` (commits draft on `Apply`); `Sights`/`Markets`/`Travel` switches `activeChip` (clears active place card); `ThemeSlider` toggles `brutalist` ↔ `minimal` (synchronously updates DOM `data-theme`, `data-state`, triggers 900ms `data-theme-switching` class, calls `setTheme`, remounts `<CrowdMap key={theme} />`); map pan/zoom/hover/tap opens or closes `HotspotCard`.

#### 2. Frontend State, Routing & MapLibre GL Rendering Pipeline
- **No client router:** Single `viewMode` state (`'landing' | 'district'`) in `src/App.jsx`. No URL query params or deep linking exist.
- **MapLibre GL init (`src/components/CrowdMap.jsx`):**
  - Uses Vite-bundled worker (`maplibre-gl/dist/maplibre-gl-worker.mjs?url` → `maplibregl.setWorkerUrl`).
  - Style URL: `https://tiles.openfreemap.org/styles/dark`.
  - Options: `attributionControl: false` (**changed from `{ compact: true }` in `c186f10`**), `pitchWithRotate: false`, `dragRotate: false`, `touchPitch: false`, `map.touchZoomRotate.disableRotation()`.
  - Camera framing: `fitBounds` on district bbox with padding `{ top: 90, right: 300, bottom: 70, left: 40 }` (`>= 1024px`) or `{ top: 170, right: 16, bottom: 120, left: 16 }` (`< 1024px`), `duration: 0`, `maxZoom: 13`, minus `0.15` zoom when `theme === 'brutalist' && innerWidth >= 768`.
- **Style overrides (`style.load`):**
  - Hides all `building` / `fill-extrusion` layers and all non-place `symbol` layers.
  - Background recolored (`#0B0C0F` Minimal / `#0E0E10` Brutalist).
  - Splits `water` fill layers into: (a) ocean (`class == 'ocean'`, `#0A0A0C`) placed **above** the heatmap so ocean stays sharp; and (b) inland water (`class != 'ocean'`, `#1F1F23`, e.g., Chilika Lake) added as `${layer.id}-inland-underlay` **underneath** the heatmap so ponds never punch holes in glows.
  - Roads recolored: motorway/trunk/primary `#3D3D42`, secondary/tertiary `#2C2C30`, minor `#212124` (casings hidden; rail/ferry/aerial hidden; bridges moved above ocean).
  - Place labels (`place_village`, `place_town`, `place_city`, `place_city_large`) filtered by `['within', boundary]`, English `coalesce` (`name:en`, `name_en`, `name:latin`, `name`), uppercase. Brutalist uses `Noto Sans Bold` + `#F0E6D2` + `3px` halo `#121214` + `variable-anchor` (`bottom-right`, `bottom`, `right`); Minimal uses `Noto Sans Regular` + `#ECEDEF` + `13px` + `1.5px` halo `#0B0C0F`.
- **Inverted mask & border:** `buildInvertedMask` creates a world polygon `[-180..180, -85..85]` with district outer rings as holes (`fill-color: '#050506'`, opacity `0.50` Minimal / `0.30` Brutalist). In Brutalist mode, `DistrictShadow.jsx` renders an SVG `#F0E6D2` offset shadow (`max 5.4px` desktop, `2.7px` tablet, `3px` phone) clipped outside the district polygon with `clip-rule="evenodd"`.
- **Dual heatmap mode:**
  - **Rich static places (`hasRichPlaces === true` — Puri, Khordha):** 3 MapLibre layers (`point-base-tint` `#86EFAC` fill; `point-soft-glow-heatmap`; `point-hotspot-heatmap` `#F5D0FE` → `#E879F9` → `#FFFFFF`). `heatmap-weight` interpolates `timeScore` (`0→0.1, 20→0.5, 50→1, 100→1.6`). Intensity scales by `computeHeatmapIntensityScale` = `clamp(maxListedTimeScore / 85, 0.1, 1)` (dims late at night).
  - **Fallback districts (`hasRichPlaces === false` — e.g., Panjim, Margao):** `generateDistrictViridisHeatmap` computes a scalar Gaussian field (`MAX_FIELD_DIM = 320`, `sigmaBaseKm = clamp(bboxDiagKm * 0.055, 1.2, 5.0)`, `authority = 0.2 + 2.8 * s²`, `W_BASE = 0.15`, `V_BASE = 0.04`), maps through theme-specific 256-stop LUT, clips to Mercator polygon (`MAX_CLIP_DIM = 1024`, `evenodd`), exports PNG data URL onto MapLibre `image` source `'district-viridis-heatmap-source'`.
- **Interactive layers:** `hotspots-faint-dots` (`4px` white @ `0.55` opacity, scaled `0.9x` Brutalist desktop), `hotspots-selection-glow` (`7px` blurred white halo), `hotspots-selection-ring` (`2px` white ring animated `10px → 16px` desktop / `18px` mobile over `140ms`), and transparent hit-area layers (`point-places-hit-area`, `hotspots-hit-area`).
- **Deterministic bottom-to-top Z-order (`enforceLayerOrder`):** Base background → inland water underlay → waterways → roads → `point-base-tint` → `point-soft-glow-heatmap` → `point-hotspot-heatmap` → `district-mask-fill` → `district-viridis-heatmap-layer` → (`district-border-line` BEFORE ocean/bridges in Brutalist, AFTER ocean/bridges in Minimal) → ocean water fills → bridge lines → `hotspots-faint-dots` → `hotspots-selection-glow` → `hotspots-selection-ring` → place labels → `hotspots-hit-area` → `point-places-hit-area`.

#### 3. Worker / API Endpoints
- **None in repository (`CONFIRMED`).** There is no backend API, BFF, or Cloudflare Worker in this repo.

#### 4. Supabase Caching Layer
- Initialized in `src/services/supabaseClient.js`; strips trailing `/rest/v1` from `VITE_SUPABASE_URL`. If either Supabase env var is absent, `supabase === null` and every service bypasses DB reads/writes cleanly, returning synthetic IDs (`local-<slug>`, `temp-spot-<idx>`).
- Read/write pattern: plain `.select('*')`, `.insert(...)`, `.update(...)` (never `.upsert()`). See Section 5 for table details.

#### 5. External Public APIs & Crowd Scoring Logic

| Service | Exact Endpoint & Method | Query / Body Details | Throttling / Timeout | Failure / Fallback |
| :--- | :--- | :--- | :--- | :--- |
| **Nominatim Search** (`districtService.js`) | `GET https://nominatim.openstreetmap.org/search` | `format=json&polygon_geojson=1&addressdetails=1&limit=6&q=...` (+ `countrycodes=in` pass 1; global pass 2) | None (no debounce/throttle; cannot set `User-Agent` in browser `fetch`) | Throws error shown in `ErrorBanner`; missing polygon → 14 km 36-step circle (`createFallbackPolygon`) |
| **Nominatim Reverse** (`districtService.js`) | `GET https://nominatim.openstreetmap.org/reverse` | `format=json&lat=...&lon=...&zoom=10&addressdetails=1` | None | Throws on non-OK; empty district name defaults to `'Khordha'` |
| **Overpass API** (`hotspotService.js`) | `POST https://overpass-api.de/api/interpreter` | `application/x-www-form-urlencoded`, `[out:json][timeout:20]`, bbox clamped `±0.55°` (`±0.35°` fallback), `out center 120`, 10 tag selectors | Single POST per cache miss (no retry) | `console.warn` → `buildFallbackHotspots(district)` (5 synthetic spots offset `±0.004°..0.016°`) |
| **Calendarific v2** (`holidayService.js`) | `GET https://calendarific.com/api/v2/holidays` | `api_key=...&country=IN&year=<Y>` | None; skipped if key missing | Returns `[]` on error or missing key; filters out `season` entries |
| **Google Gemini** (`holidayService.js`) | `POST https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=...` | Models: `gemini-3.5-flash-lite`, fallback `gemini-2.5-flash` on HTTP `404`; JSON array output (`temperature: 0.2`), max 85 holidays, boosts clamped `25..55` | None | Missing key, HTTP error, or bad JSON → `deterministicHolidayFallback` (regex, max 45 rows, boost `45`/`30`) |
| **Open-Meteo** (`liveAlertsService.js`) | `GET https://api.open-meteo.com/v1/forecast` | `latitude&longitude&current=weather_code,precipitation&daily=weather_code,precipitation_sum&timezone=auto` | Cached 3h in Supabase | `console.warn` → `{ severity: 'normal', summary: 'Clear Weather' }` |
| **NewsData.io** (`liveAlertsService.js`) | `GET https://newsdata.io/api/1/news` | `apikey=...&q="<district>" (traffic OR festival OR roadblock OR protest)&country=in` (top 5 kept) | Cached 3h in Supabase | Missing key or error → `[]` |
| **OpenFreeMap** (`CrowdMap.jsx`) | `https://tiles.openfreemap.org/styles/dark` | Vector style + tiles via MapLibre GL | Browser HTTP cache | Map tiles fail to render (`UNVERIFIED` offline behavior) |
| **Google Maps Dir.** (`HotspotCard.jsx`) | `https://www.google.com/maps/dir/?api=1&destination={lat},{lng}` | External `<a target="_blank" rel="noopener noreferrer">` | Only on click | `'#'` if lat/lng non-finite |
| **Wikidata SPARQL** (`scripts/build-places.py` CLI only) | `GET/POST https://query.wikidata.org/sparql` | `wdt:P131+ wd:{qid}` + extra sitelinks batch POST; `User-Agent: NoCrowd-student-project/0.1` | 3 retries, `30s * attempt` backoff, `90s` timeout | `sys.exit(...)` |

##### Two-Stage Crowd Score Formula
1. **Static preparation & popularity (`prepareDistrictPlaces` in `src/utils/timeProfiles.js`):**
   - Rule C category mapping keeps `place_of_worship`/`temple` → `temple`, `beach` (or attraction/museum/park containing `"beach"`) → `beach`, `attraction`/`museum`/`park`/`sight` → `sight`, `marketplace`/`market`/`mall`/`clothes`/`electronics`/`bakery`/`confectionery`/`shopping_street` → `market`, `station`/`halt`/`bus_station`/`bus_stop`/`transit`/`transport`/`rail`/`bus`/`ferry`/`airport` → `transit`, `highway` → `highway`. Everything else (hotels, ATMs, fuel, banks, restaurants, schools, hospitals, etc.) returns `null` and is hidden.
   - Chip grouping: `Sights` (`temple`, `beach`, `sight`), `Markets` (`market`), `Travel` (`transit`, `highway`).
   - Base score (`popularityToBaseScore`): With `popularity/{slug}.json`, `3 → 70`, `2 → 40`, `1/unlisted → 18`. Without a popularity file, **all spots → `40`**.
   - Popularity merge matches exact `sourceType === entry.type` AND exact `rawNames` string equality; unmatched entries with finite `lat`/`lng` are appended inline.
2. **Stage A — Day Score (`scoreHotspots` in `src/utils/crowdScoring.js`):**
   $$\text{dayScore} = \operatorname{clamp}\bigl(\operatorname{round}(\text{base\_crowd\_score} + \Delta_{\text{weekend}} + \Delta_{\text{festival}} + \Delta_{\text{weather}} + \Delta_{\text{news}}),\, 10,\, 98\bigr)$$
   - `base_crowd_score`: defaults to `35` if falsy.
   - `Δ_weekend`: `+15` if Fri/Sat/Sun (`getDay()` in `{5,6,0}`) AND category in `{market, beach, temple, highway, sight}`.
   - `Δ_festival`: first matching holiday within `±1` day (`|diffInDays| <= 1`) where `matchesDistrict` passes and `affected_categories` is empty or includes `category`; adds `crowd_boost` (default `35`, Gemini `25..55`, fallback `45`/`30`).
   - `Δ_weather`: only if `0 <= selectedDate - todayStr <= 1` AND category in `{highway, transit}`; `severe → +35`, `moderate → +20`.
   - `Δ_news`: only if `0 <= selectedDate - todayStr <= 1` AND category in `{highway, transit, market}` AND any top-5 headline matches disruption regex; adds `+20`.
3. **Stage B — Hour Score (`applyTimeProfile` in `src/utils/timeProfiles.js`):**
   $$\text{timeScore} = \operatorname{clamp}\bigl(\operatorname{round}(\text{dayScore} \times \text{TIME\_MULTIPLIERS}[\text{profileType}][\text{band}]),\, 0,\, 100\bigr)$$
   (`highway` and `transit` both map to `transport`.)

| Hour Band | `temple` | `beach` | `market` | `transport` | `sight` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `00–04` | `0.10` | `0.10` | `0.05` | `0.25` | `0.05` |
| `05–07` | `0.80` | `0.50` | `0.20` | `0.70` | `0.30` |
| `08–10` | `1.00` | `0.45` | `0.75` | `1.00` | `0.75` |
| `11–15` | `0.70` | `0.35` | `0.65` | `0.70` | `1.00` |
| `16–19` | `1.00` | `1.00` | `1.00` | `0.95` | `0.85` |
| `20–21` | `0.70` | `0.75` | `0.80` | `0.65` | `0.35` |
| `22–23` | `0.20` | `0.25` | `0.15` | `0.40` | `0.10` |

- **UI Crowd Levels (`getCrowdLevel`):** `Busy` (`>= 60`), `Moderate` (`35–59`), `Calm` (`< 35`).

#### 6. Calmer-Alternative & Best-Time Logic (`src/utils/timeProfiles.js`)
- **`findCalmerOption(targetSpot, allTimeScoredPlaces, hasPopularityData)`:**
  - Returns `"Calmer option: not available yet"` if `!hasPopularityData`.
  - Returns `"Already a calm choice"` if `targetSpot.level === 'Calm'`.
  - Filters `allTimeScoredPlaces` to: different `id`, `isListed && isNamed`, **same exact `profileType`** (beaches → beaches, temples → temples), `timeScore < 60` (not `Busy`), `timeScore <= targetSpot.timeScore - 15`, and `haversineKm <= 40`.
  - Picks lowest `timeScore`; ties break by shortest `distKm`. Empty → `"Calmer option: none nearby"`. (Note: `HotspotCard` suppresses `"not available yet"` and `"none nearby"`, hiding the Alternative box entirely.)
- **`computeBestTime`:** Evaluates hours `6..21` (`max(6, currentLocalHour)..21` if today; `visit tomorrow` after 9 PM). Marks hours `<= minScore + 10`, selects longest continuous run (earliest on tie), formats `any time`, `now until {h}`, `before {h}`, `after {h}`, or `{h1} – {h2}`. When `level === 'Calm'`, `HotspotCard` always prints `"Best time: any time"`.

#### 7. Client-Side Optimizations
- Lazy `<CrowdMap />` mount (gated on `viewMode === 'district'`).
- Module-level `districtStaticCache` `Map` (avoids re-fetching `public/data/*.json`).
- Pure `useMemo` chains for `preparedPlaces`, `dayScoredHotspots`, `timeScoredHotspots`, `scoredHotspots`, and `shadowGeometry`.
- Projected screen-point cache (`projectedPointsRef` invalidated on `move`/`dragend`/`moveend`/`zoomend`/`resize`) for O(N) pointer hit-testing without `queryRenderedFeatures` per mousemove.
- `requestAnimationFrame` throttling on `DateTimePicker` drum spring (`0.82 ** (dt / 16.67)`), `DistrictShadow` SVG projection (`1.5px` vertex decimation), `CrowdMap` selection ring (`140ms` ease-out cubic), and `CategoryChips` `--chips-bottom` sync.
- Self-hosted variable `Inter` (`@fontsource-variable/inter`) and `Space Grotesk` `700` (`@fontsource/space-grotesk`) fonts bundled in `dist/assets/`.
- Overpass bbox clamping (`±0.55°`) and `curateHotspots` 330m deduplication (`< 0.003°`) + category caps.

#### Key Edge Cases & Failure Modes
- **Empty / failing Overpass:** Falls back silently to 5 synthetic spots around district center (`Central Junction`, `Main Bazaar`, `Heritage Precinct`, `Arterial Highway Toll`, `Scenic Park & Promenade`).
- **Missing `VITE_CALENDARIFIC_API_KEY`:** Returns `[]` silently (no holiday dots or surges).
- **Gemini `404` on `gemini-3.5-flash-lite`:** Extra round-trip before falling back to `gemini-2.5-flash`, then regex fallback.
- **Unreachable Supabase / missing env vars:** `supabase === null`; app runs purely client-side with `local-*` and `temp-spot-*` IDs.
- **Slow / racing searches:** `loadDistrictPipeline` has no request ID / `AbortController` — an older slow response can overwrite a newer district's hotspots/holidays/alerts.
- **Late-night quiet state (`22:00–04:59`):** `buildPanelSections` suppresses `Calm` rows and shows `"Most places are closed or quiet now"`.
- **No GPS / denied permission:** Maps `geoErr.code === 1` to explicit message; otherwise generic GPS error.
- **Overlapping dots:** `pickHoverTarget` prefers `isListed` then higher `popularity` among dots within `CLUSTER_RADIUS = 8px` of nearest hit (`HIT_RADIUS = 14px` desktop, `TAP_RADIUS = 22px` mobile).

---

## 5. Database, Caching & Environment Configuration

> **Warning:** No SQL migration files or schema definitions exist in this repo. Column names and write semantics below are `CONFIRMED` from `src/services/*.js`; column data types, primary keys, foreign keys, indexes, views, RPCs, and RLS policies are **`UNKNOWN`**.

### Supabase Tables (Client-Side Access Contract)

| Table | Service File | Columns Referenced | Lookup Filter | Write Behavior | Cache TTL |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `districts` | `districtService.js` | `id` (expected), `district_name`, `state_name`, `center_lat`, `center_lng`, `boundary_geojson` | `.ilike('district_name', '%<primary>%').limit(5)`; pre-insert `.ilike` on name + state | `.insert(canonical).select('*').single()`; retries select on error; fallback `local-<slug>` | **Permanent** (no TTL) |
| `hotspots` | `hotspotService.js` | `id` (expected), `district_id`, `place_name`, `category`, `lat`, `lng`, `base_crowd_score` | `.eq('district_id', district.id)` (skipped for `local-*`) | Batch `.insert(curated).select('*')`; fallback `temp-spot-<idx>` | **Permanent** per `district_id` |
| `holidays` | `holidayService.js` | `state_name`, `year`, `holiday_date`, `holiday_name`, `affected_districts`, `affected_categories`, `crowd_boost` | `.eq('state_name', cleanState).eq('year', numericYear)` | Batch `.insert(taggedRows).select('*')`; returns in-memory rows on error | **Annual** per `(state_name, year)` |
| `live_alerts` | `liveAlertsService.js` | `id` (expected), `district_id`, `fetched_at`, `weather_severity`, `weather_summary`, `news_headlines` | `.eq('district_id', id).gt('fetched_at', now-3h).order('fetched_at', desc).limit(1)` | Check `.select('id').eq('district_id', id).limit(1)` → `.update(record).eq('id', ...)` or `.insert(record)` | **3 hours** (`10,800,000 ms`) |

- **Views / RPCs / Triggers:** None referenced in client code (`UNKNOWN` if any exist remotely).
- **RLS / Permissions (`UNKNOWN`):** Because the browser directly performs `SELECT`, `INSERT`, and `UPDATE` using `VITE_SUPABASE_PUBLISHABLE_KEY`, remote RLS must either be disabled or grant anon/publishable read + write policies—which exposes those tables to public spam writes unless locked down behind a backend proxy.
- **Staleness / Outage behavior:** `districts`, `hotspots`, and `holidays` never auto-expire (stale OSM/holiday edits require manual DB deletion). `live_alerts` refreshes lazily on read after 3h. If Supabase fails/times out, notice `districtService.js` checks `!cacheErr` and falls through to Nominatim, whereas an uncaught network rejection inside `loadDistrictPipeline`'s `Promise.all` is only caught by `handleSubmitSearch`'s `try/catch` (which shows an error banner while `viewMode` has **already switched** to `'district'`).

### Environment Variables & Bindings (Zero Secret Values)

| Variable Name | Layer | Purpose | Required / Optional | Default / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Client (Vite bundle) | Supabase project base URL (`supabaseClient.js` strips trailing `/rest/v1`) | Optional (graceful fallback) | `''` → disables Supabase (`supabase = null`) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Client (Vite bundle) | Supabase public/anon/publishable API key | Optional (graceful fallback) | `''` → disables Supabase (`supabase = null`) |
| `VITE_CALENDARIFIC_API_KEY` | Client (Vite bundle) | Fetches Indian annual holidays (`holidayService.js`) | Optional | `''` → returns `[]` on holidays cache miss |
| `VITE_GEMINI_API_KEY` | Client (Vite bundle) | Tags Calendarific holidays with district/category/boost via Gemini (`holidayService.js`) | Optional | `''` → falls back to `deterministicHolidayFallback` |
| `VITE_NEWSDATA_API_KEY` | Client (Vite bundle) | Fetches top 5 local disruption headlines (`liveAlertsService.js`) | Optional | `''` → returns `[]` news headlines |
| `import.meta.env.BASE_URL` | Build / Client | Prefix for fetching `public/data/*.json` (`App.jsx`) | Built-in (Vite) | `'/'` |

> **Security Note:** All 5 `VITE_*` variables are present in local `.env` (gitignored). Because Vite statically inlines `import.meta.env.VITE_*` into the public JS bundle, **do not put privileged service-role keys here**, and plan to move `CALENDARIFIC`, `GEMINI`, and `NEWSDATA` behind a server-side proxy before wide public launch.

---

## 6. UI, Design System, Motion & Audio

### Dual-Theme Architecture
- **Default Theme:** `brutalist` (`DEFAULT_THEME = 'brutalist'` in `src/theme/themeStorage.js` and inline `<script>` in `index.html`).
- **Secondary Theme:** `minimal`.
- **Persistence:** `window.localStorage.getItem('nocrowd-theme')` / `setItem`. Inline `<head>` script sets `<html data-theme="...">` **before** React mounts to eliminate theme flash. Wrapped in `try/catch` for restricted storage contexts.
- **Control:** `src/components/ThemeSlider.jsx` (`role="switch"`, `aria-checked={isBrutalist}`). Rendered in 3 placements:
  - `placement="home"` — fixed top-right on Landing screen.
  - `placement="district"` — fixed top-right on `>= 768px` (hidden on `< 768px`; tablet `768–1023.98px` shifts `.nc-mobile-topbar-wrap` right to leave room).
  - `placement="district-inline"` — inside `CrowdLegend.jsx`'s `.mobile-bottom-controls` bar on `< 768px`.

### Shared Layout & Breakpoints (`src/styles/layout.css`)
- **Theme-independent geometry:** Brutalist is the source of truth; both themes share CSS custom properties (`--edge`, `--row-h`, `--pill-gap`, `--chip-h`, `--card-w`, `--toggle-w`, `--place-card-w`, `--bar-text`, etc.) and `box-sizing: border-box` so `1px` Minimal borders vs `2px` Brutalist borders do not shift layout (`--min-border-comp` compensates `1px` on `< 768px`).
- **Global 90% desktop scale:** `:root { font-size: 90%; }` at `@media (min-width: 768px)` (`1rem = 14.4px`), `100%` (`16px`) below `768px`.
- **5 Media-Query Breakpoints:** `>= 1280px`, `1024–1279.98px`, `768–1023.98px`, `481–767.98px`, `<= 480px`.
- **Structural JS breakpoint:** `1024px` switches desktop floating bar + `CategoryChips` + top-right `PlacesPanel` + elbow leader card ↔ mobile 2-row top bar + category dropdown + 3-state bottom sheet + compact expandable card.

### Color Tokens & Typography (`src/index.css`, `index.html`, `src/main.jsx`)

| Token / Role | Brutalist (Default) | Minimal |
| :--- | :--- | :--- |
| **Page / Landing BG** | `--page: #121214` (`--bg-void: #111113`) | `--min-page: #0B0C0F` (radial `#101116` → `#0B0C0F`) |
| **Map Background** | `--bg-map: #0E0E10` | `--bg-map: #0B0C0F` |
| **Surface / Hover** | `--surface: #1a1a1e`, `--surface-hover: #26262b` | `--min-surface: #121317`, `--min-surface-2: #1A1B21` |
| **Primary Ink / Accent** | `--cream: #f0e6d2`, `--cream-hover: #fff8e8`, `--dark-text: #121214` | `--min-text: #F2F3F5`, `--min-text-2: #A3A7B0`, `--min-text-3: #6B6F78` |
| **Border / Line / Shadow** | `2px solid #f0e6d2`, `--line: #5c584f`, hard offset `0.25rem`/`0.375rem` (`--shadow`, `--lift-shadow`) | `1px solid rgba(255,255,255,0.09)` (strong `0.16`), soft shadow `0 1.5rem 3.75rem rgba(0,0,0,0.5)` |
| **Corner Radius** | `0` (`4px` on `ThemeSlider` track, `2px` thumb) | `1rem` panels/cards, pill bars/chips, `0.375rem` tags |
| **Crowd Levels (Busy / Mod / Calm)** | `--busy: #e879f9`, `--moderate: #a5b4fc`, `--calm: #86efac` (dark ink on solid pills; `12%` tint + `2px` border on card tag) | Busy `#FF6B86` (`rgba(244,63,94,0.15)`), Mod `#EAB93A` (`rgba(234,179,8,0.15)`), Calm `#5EDDA8` (`rgba(52,211,153,0.15)`) |
| **Danger / Error** | `--danger: #f87171` | Tailwind `text-red-400` |
| **Fonts** | Display: `Bowlby One` (Google) · Body: `Inter` · Buttons: `Oswald` · Mono: `JetBrains Mono` · Footnote: `Instrument Serif` (italic) | UI: `'Inter Variable', 'Inter'` (`@fontsource-variable/inter`) · Wordmark: `'Space Grotesk'` `700` (`@fontsource/space-grotesk`) |

> **Note:** `Montserrat` and `Plus Jakarta Sans` are **no longer loaded or used** (dropped in `c186f10`), though `.font-montserrat` utility class aliases remain in `src/index.css`.

### Landing Page & Visual-Cue Folder (`setup/`)
- **Live Landing Page:** Centered search form + 4 `Popular` chips (`Puri`, `Khordha`, `Panjim`, `Margao`) + fixed bottom `NO CROWD.` wordmark (`LandingFooter.jsx`) + top-right `ThemeSlider`. Pure solid/radial dark background — **no background image**.
- **`setup/` folder:** Contains `setup/district_pageUI/ai_generated_district_page_ui.png`, `setup/landing_page_ui/ai_generated_landing_page_ui.jpg`, and `setup/landing_page_ui/landing_page_background.avif`. **Zero references exist in `src/` or `index.html`**; they are static design-reference mockups only.

### Motion, Interaction States, Audio & Mobile Behavior
- **Animations & Transitions:**
  - Theme switch morph: `ThemeSlider` sets `:root[data-theme-switching]` for `900ms`, triggering `0.42s` property transitions + staggered `surface-lift` keyframe (`0 → -5px → 0`, `calc(var(--i, 0) * 28ms)`).
  - `ThemeSlider`: `300ms var(--ease)` thumb slide, radius, and border morph.
  - Brutalist press feedback: `.nc-press` (`80ms` translate into shadow, `box-shadow: none`).
  - Mobile category dropdown: `160ms ease-out` `clip-path` wipe (`175ms` unmount timer).
  - Mobile `DateTimePicker` sheet: `220ms ease-out` backdrop fade + `clip-path` reveal (`235ms` unmount timer).
  - Mobile `PlacesPanel` sheet: `260ms cubic-bezier(0.2, 0.8, 0.2, 1)` transform (synced with legend/controls `--mobile-dock-clearance`).
  - Mobile `HotspotCard` accordion: `220ms cubic-bezier(0.2, 0.8, 0.2, 1)` `grid-template-rows: 0fr ↔ 1fr` + chevron rotation + `250ms` `easeTo` minimal pan when expanding near edges.
  - `CrowdMap` selection ring: `140ms` ease-out cubic (`10px → 16px` desktop / `18px` mobile).
  - `prefers-reduced-motion: reduce`: disables transitions/animations across CSS and JS (`rAF` drum jumps straight to target, `flyTo`/`easeTo` duration `0`).
- **Audio Cues:** **NONE.** No Web Audio API, `<audio>` tags, sound libraries, or audio asset files exist anywhere in the repo.
- **Mobile Specifics (`< 1024px`):**
  - 2-row top bar: Row 1 (`Back` | district input with blur/unfocused `scrollLeft = 0` reset | `GPS`); Row 2 (`Date · Time` | `Category` listbox dropdown).
  - Place-name labels on MapLibre stay active inside `['within', boundary]` (same `place_village`/`town`/`city`/`city_large` layers as desktop, English `coalesce` field).
  - `< 500px` landscape height: hides `CrowdLegend`, caps sheet at `40dvh`, tightens top bar offset to `0.375rem` and card padding.
  - `<= 767px`: moves `ThemeSlider` inline beside legend (`mobile-bottom-controls`), hides `.maplibregl-ctrl-attrib` via CSS (`visibility: hidden !important`).
  - All `:hover` rules guarded inside `@media (hover: hover)` so mobile taps never leave sticky hover states.

---

## 7. Progress So Far (Completed & Verified Work)

| Domain / Milestone | Status | Key Files | Branch / Commit | Verification Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Core Map, Dual Heatmap & Inverted Mask** | Done | `src/components/CrowdMap.jsx`, `src/utils/viridisHeatmap.js`, `src/utils/geoHelpers.js` | `main` (`9451a8d` → `c186f10`) | Code verified; unit tests pass (8/8 Viridis, geoHelpers in `crowdScoring.test.js`). Live browser check `UNVERIFIED`. |
| **Cache-First Supabase + External API Pipeline** | Done | `src/services/*.js` | `main` (`9451a8d`, `4a74ab9`) | Code verified; unit tests cover `holidayService` (1/1) & `hotspotService` (2/2). Live API/Supabase checks `UNVERIFIED`. |
| **Two-Stage Scoring, Best Time & Calmer Option** | Done | `src/utils/crowdScoring.js`, `src/utils/timeProfiles.js` | `main` (`9451a8d`, `c073b86`, `4a74ab9`) | `crowdScoring.test.js` (5/5), `timeProfiles.test.js` (9/9) passing. |
| **Time Drum, Calendar & Responsive Controls** | Done | `src/components/DateTimePicker.jsx`, `CommandPill.jsx`, `CategoryChips.jsx`, `PlacesPanel.jsx`, `HotspotCard.jsx` | `main` (`173321b`, `c073b86`, `f697490`, `5b6d1e2`) | Unit tests for `dateTimeHelpers` (5/5), `hoverTarget` (3/3), `placeCardLayout` (5/5) passing. |
| **Dual-Theme Toggle (`feature/theme-toggle`)** | **Merged to `main`** | `src/theme/*`, `src/styles/layout.css`, `src/index.css`, `ThemeSlider.jsx`, `DistrictShadow.jsx`, all UI components | PR #1 merge `e681db0` (`2026-12-21`), tip `c186f10` (tag `stage-one-ui`) | **Merged cleanly into `main`.** `themeStorage.test.js` (7/7) passing. `toggle-verified` tag at `5b6d1e2`. |
| **A11y Focus Warnings Fix (`fix/a11y-focus-warnings`)** | **Merged to `main`** | `src/components/CommandPill.jsx`, `src/components/PlacesPanel.jsx` | Merge `f03b9cf` (`6cd5f90`, `943f259`) | Replaced `aria-hidden` with `inert` on hidden sheet/dropdown + restored trigger focus on selection. |
| **Puri Static Dataset & Popularity** | Done | `public/data/puri-places.json`, `public/data/popularity/puri.json`, `scripts/fetch-puri.mjs` | `main` (`9451a8d`) | 600 POIs + 13 popularity entries (10 matched, 3 inline). Verified by `timeProfiles.test.js`. |
| **Offline District Places Pipeline (`feature/district-places`)** | **In Progress (Unmerged + Dirty)** | `scripts/build-places.py`, `scripts/overrides.json`, `scripts/output/*`, `public/data/khordha-places.json`, `public/data/popularity/khordha.json` | `feature/district-places` (`8ac2273`, `94a7cc0` + uncommitted diff) | Khordha popularity merge check: 0 missing, 0 duplicates (20/20 match). **0 transit/highway POIs exported.** |
| **Unit Test Suite (`npm test`)** | **Verified Passing** | `tests/*.test.js` (9 files) | `HEAD` working tree (`2026-12-24`) | Executed `npm test`: **45/45 pass, 0 fail, 0 skipped, ~492ms**. |
| **Build / Deploy Pipeline** | **Stale / `UNKNOWN`** | `dist/` (gitignored), `package.json` | Built `2026-12-21 23:25:40` (pre-`943f259`, pre-Khordha) | No `wrangler.toml` / CI / Pages config in repo; `npx wrangler deploy` status is `UNKNOWN`. |
| **Live Checks (Puri Heatmap, Mobile Place Names)** | **`UNVERIFIED`** | N/A | N/A | No logs, screenshots, or browser test reports stored in repo. |
| **190-Case Responsive QA Matrix (`360×640`, `768×1024`, `1023×768`, `1024×768`, `1440×900`)** | **`UNVERIFIED` / `PENDING`** | N/A | N/A | **No test matrix file or pass/fail counts exist in this repo.** Do not claim any viewport counts passed until re-verified. |

---

## 8. Past Overwrites, Refactors & Abandoned Approaches

| Date / Commit / Tag | Area | Previous Approach | What Replaced It | Why It Changed | Leftover Artifacts? |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `2026-12-13` / `9451a8d` (vs `ARCHITECTURE.md`) | Map overlays & routing | Radial hotspot glows (Red/Amber/Green) + OSRM driving-route glowing corridors | Score-weighted MapLibre point heatmap + 2-canvas Reversed Viridis raster PNG + 4px faint dots + selection ring | Shifted to continuous area heatmaps and hour-by-hour time profiling without OSRM latency/rate limits | **`ARCHITECTURE.md`** still documents OSRM corridors & old colors; unused `getCrowdTier` (75/45) + `alertStatus` remain in `crowdScoring.js` |
| `2026-12-14` / `c073b86` | Water & dot visibility | Ocean & inland water rendered identically above heatmap | Split ocean (`#0A0A0C`) above heatmap vs inland water (`#1F1F23`) underlay below heatmap + faint dots | Prevented inland tanks/ponds from masking heatmap glows and kept low-score dots clickable at night | None |
| `2026-12-16` / `f697490` (`minimal-baseline`) | Hover & mobile cards | Simple click-to-inspect glass card (`280px`) | `hoverTarget.js` (`14px`/`22px`/`8px` cluster priority) + `placeCardLayout.js` (desktop elbow + mobile expandable accordion) | Prevented accidental switches, supported overlapping POIs, improved mobile ergonomics | None |
| `2026-12-18` / `6f9a990` → `2026-12-19` / `9e1af4e` (`brutalist-baseline`) | Visual design | Single Minimal dark theme (`Montserrat` + `Plus Jakarta Sans`, glassmorphism) | Neo-brutalist theme (`#f0e6d2` cream, `2px` borders, hard shadows, `Bowlby One`/`Oswald`/`JetBrains Mono`/`Instrument Serif`, `DistrictShadow.jsx`, stepped `#86EFAC`→`#A5B4FC`→`#E879F9` heatmap) | Design pivot to Brutalist as primary visual identity | `src/index.css` still defines unused `.font-montserrat` aliases |
| `2026-12-19` / `4a74ab9` | Scoring & categories | `tourism=attraction` mapped to `beach`; `matchesDistrict` private in `crowdScoring.js` | `tourism=attraction` → `sight` (unless `"beach"` in name); `matchesDistrict` shared from `dateTimeHelpers.js`; `tagHolidaysWithGemini` & `curateHotspots` exported for tests | Decoupled non-beach sights (museums/monuments) from beach time curves and enabled unit testing | `CATEGORY_CAPS` & `CATEGORY_BASE_SCORES` in `hotspotService.js` lack explicit `sight` key |
| `2026-12-19` / `c86aaac`–`a4d2f4c` | Dual-theme system | Brutalist-only overwritten styles | `data-theme`-scoped CSS, `ThemeContext`, `themeStorage` (`DEFAULT_THEME = 'brutalist'`), inline no-flash script, dual `STYLES[theme]` in every component | Preserved both themes simultaneously with instant toggle and zero flash | `AboutModal.jsx` was never themed |
| `2026-12-19` / `b43ea2f` → `2026-12-21` / `c186f10` (`stage-one-ui`) | Theme toggle UI | `ThemeToggle.jsx` (two pill/chip buttons labeled `Minimal`/`Brutalist`) | Deleted `ThemeToggle.jsx`; replaced with `ThemeSlider.jsx` (`role="switch"` animated slider + `data-theme-switching` surface morph) | Cleaner single control with inline `< 768px` placement next to legend | None (file deleted cleanly) |
| `2026-12-21` / `c186f10` (`stage-one-ui`) | Fonts & Minimal restyle | Google Fonts `Montserrat` + `Plus Jakarta Sans`; old Minimal `#111113` / `#19191D` glass styling | Bundled `@fontsource-variable/inter` + `@fontsource/space-grotesk`; removed `Montserrat` & `Plus Jakarta Sans` from `index.html`; introduced `src/styles/layout.css` shared `90%` desktop scale; restyled Minimal to `#0B0C0F`/`#121317` | Eliminated font flicker, unified layout geometry across themes, matched Brutalist sizing | `ARCHITECTURE.md` & `HOW_IT_WORKS.md` still cite removed fonts |
| `2026-12-21` / `c186f10` | Landing footer | `<nav>` with `Portfolio`, `LinkedIn`, `WhatsApp`, `About Us` (`Minimal` only) | Stripped `<nav>` completely; renders `"NO CROWD."` `<h1>` only | Simplified landing chrome | **`LandingFooter.jsx`** retains dead `preventNav`, `onOpenAbout`, and unused nav styles; **`AboutModal.jsx`** unreachable |
| `2026-12-21` / `c186f10` | MapLibre attribution | `attributionControl: { compact: true }` | Switched to `attributionControl: false` | Likely decluttering mobile bottom corner (`INFERRED`) | Dead `.maplibregl-ctrl-attrib` JS cleanup in `CrowdMap.jsx`, CSS in `index.css`/`layout.css`, obstacle query in `HotspotCard.jsx` |
| `2026-12-21` / `6cd5f90`–`943f259` | Accessibility | `aria-hidden` on hidden mobile sheet & category dropdown | `inert` attribute + `categoryTriggerRef.current?.focus()` on selection + dropped redundant `aria-hidden` on scroll area | Fixed browser console warnings for focused descendants inside `aria-hidden` | None |
| `2026-12-22`–`23` / `8ac2273`, `94a7cc0` (vs `implementation.md`) | District place fetching | `scripts/fetch-puri.mjs` (live Overpass) & planned `scripts/fetch-places.mjs` (`implementation.md`) | `scripts/build-places.py` (offline OSM `.osm.pbf` + Wikidata SPARQL sitelinks ranking + `overrides.json`) | Live Overpass timed out / lacked popularity ranking signals (`INFERRED`) | Untracked **`implementation.md`**; legacy `scripts/fetch-puri.mjs` |
| `2026-12-23` / **Uncommitted diff** | Venue deduplication | Raw OSM + Wikidata merge kept nested POIs | Added `tourism=theme_park` + `# One venue, one dot` container absorption (`<= 10 km²`, `type != market`, `sitelinks <= parent`) | Prevented duplicate dots inside zoos/temples/parks | **Side effect:** Khordha dropped 14 POIs (`258→244`), losing `Kanjia lake`, `Kala Bhoomi Odisha Crafts Museum`, and `Tribal Research Institute Museum` from ranked top 20 (replaced by `Golabai` & `Regional Science Center`) |

---

## 9. Open TODOs, Known Bugs & Tech Debt

> Grep scan for `TODO|FIXME|HACK|XXX|@ts-ignore|eslint-disable|skip(` returned **0 hits**; only `AboutModal.jsx:39` (`blahhh.. blah blah blah`) and `LandingFooter.jsx:65` (`preventNav`) matched placeholder/dead-code checks. Items below were identified by direct code inspection.

### P0 — Blockers / Broken Behavior
1. **Khordha `Travel` chip is completely empty (`public/data/khordha-places.json`):**
   - *Symptom:* Dataset has `attraction: 13`, `market: 10`, `museum: 4`, `place_of_worship: 217` — **zero** `station`, `halt`, `bus_station`, `bus_stop`, or `highway` entries. Selecting `Travel` on Khordha shows 0 dots and `"No places in this group yet"`.
   - *Fix:* Extend `osm_type()` in `scripts/build-places.py` to also capture `railway in ("station","halt")`, `amenity="bus_station"`, `highway="bus_stop"` (plus optionally `highway="toll_booth"` / junctions) into the exported `{district}-places.json` (and decide whether transit should rank separately from `TOP = 5`).
2. **Uncommitted `build-places.py` container-absorption over-merges distinct museums/lakes (`scripts/build-places.py:189-202`):**
   - *Symptom:* Working-tree diff swallows `Kanjia lake`, `Kala Bhoomi Odisha Crafts Museum`, and `Tribal Research Institute Museum` whenever they fall inside an OSM area polygon `<= 10 km²` with `>=` sitelinks (even when a separate attraction/museum is a major venue). `khordha-places.json` shrinks `258 → 244`.
   - *Fix:* Before committing, inspect which `parent` container absorbed each of those 3 venues (run script locally with logging), and restrict absorption to same-category or low-sitelink sub-features (e.g., `sitelinks == 0` or `parent.type == p.type`).
3. **Client-side API keys exposed in public Vite bundle (`src/services/holidayService.js:3-4`, `liveAlertsService.js:3`, `supabaseClient.js:3-5`):**
   - *Symptom:* `VITE_CALENDARIFIC_API_KEY`, `VITE_GEMINI_API_KEY`, and `VITE_NEWSDATA_API_KEY` are baked into client JS (`dist/assets/index-*.js`), and browser writes directly to Supabase tables.
   - *Fix:* Before scaling/public promotion, move Calendarific, Gemini, NewsData, and Nominatim/Overpass cache-miss writes behind a server-side endpoint (e.g., Cloudflare Worker or Supabase Edge Function) and revoke/rotate client-exposed keys.

### P1 — Must Fix Before Next Feature Branch
4. **Dirty working tree & untracked `implementation.md`:** Resolve uncommitted edits on `feature/district-places` and remove or archive `implementation.md` before merging or branching.
5. **Stale `dist/` build:** `dist/` was built `2026-12-21 23:25:40` (missing `943f259`, `khordha-places.json`, and `popularity/khordha.json`). Run `npm run build` before any manual deploy/preview.
6. **Disabled OpenFreeMap attribution vs dead attribution code (`CrowdMap.jsx:403, 888-896`, `index.css:235-256`, `layout.css:296-326`, `HotspotCard.jsx:337-349`):**
   - *Symptom:* `new maplibregl.Map({ attributionControl: false })` disables tile attribution entirely (potential OpenFreeMap/OSM attribution license violation!) while leaving dead DOM queries, CSS rules, and obstacle math.
   - *Fix:* Either re-enable compact attribution (`attributionControl: { compact: true }`) consistent with tile license requirements and verify mobile clearance, or delete dead attribution code and provide an alternative legal OSM/OpenFreeMap credit inside the UI.
7. **Stale technical docs (`ARCHITECTURE.md`, `HOW_IT_WORKS.md`):** Both describe superseded behavior and will mislead incoming contributors/AIs. Add deprecation headers pointing to `soFarIn_nocrowd.md` or regenerate/remove them.
8. **Race condition in `loadDistrictPipeline` (`src/App.jsx:169-197`):**
   - *Symptom:* Triggering a second district search while the first `Promise.all` is still in flight allows the stale response to overwrite `rawHotspots`, `holidays`, `liveAlerts`, `richPlaces`, and `popularityEntries`. Also, `viewMode` flips to `'district'` before `Promise.all` settles, and rejections aren't caught inside `loadDistrictPipeline`.
   - *Fix:* Guard state setters with a monotonically increasing `requestIdRef.current` check (and handle errors cleanly with fallback UI).
9. **Wasted Supabase/Overpass fetch for static-JSON districts (`src/App.jsx:184-189`):**
   - *Symptom:* `getDistrictHotspots(resolvedDistrict)` runs in parallel with `loadDistrictStaticData` even for `Puri` and `Khordha`, whose `rawHotspots` are immediately discarded when `hasRichPlaces === true`.
   - *Fix:* Check `loadDistrictStaticData` first; call `getDistrictHotspots` only when `richPlaces` is `null` or empty.

### P2 — Performance, UX Polish & Refactoring
10. **Main bundle size (`1.72 MB` raw JS in `dist/assets/index-DoAkSFAq.js`):** No `manualChunks` or dynamic `import()` for `CrowdMap` / `maplibre-gl` in `vite.config.js`. Lazy-load `CrowdMap` (`React.lazy` + `Suspense`) so Landing pays zero MapLibre parse/download cost.
11. **Dead `AboutModal.jsx` & orphaned `LandingFooter.jsx` code:** `AboutModal.jsx:39` contains `"blahhh.. blah blah blah"` and hardcoded Minimal colors (`#18181B`, `#27272A`); `LandingFooter.jsx` ignores `onOpenAbout` and retains unused `preventNav` + nav styles (`lines 25-32, 51-56, 65-67`). Either restore a themed `About Us` / attribution trigger (solving #6 too!) or delete `AboutModal.jsx` and unused state/props in `App.jsx`.
12. **Unreachable `weather_code 80..81` moderate branch (`src/services/liveAlertsService.js:10-16`):** Line 10 matches `code >= 65 && code <= 82` as `severe`, shadowing `code >= 80 && code <= 81` (`moderate`) on line 16. Align WMO ranges (`80..81` rain showers vs `82` violent showers).
13. **Missing `sight` keys in `hotspotService.js` (`lines 4-18`):** `CATEGORY_BASE_SCORES` and `CATEGORY_CAPS` omit `sight` (silently falling back to `32` and `6`). Add explicit values. Also `nwr["highway"="toll_booth"]` (line 195) omits `["name"]`, yet `curateHotspots` drops unnamed elements.
14. **Duplicate `enforceLayerOrder` branches (`src/components/CrowdMap.jsx:318-378`):** Both sides of `usePointHeatmap ? [...] : [...]` are identical inside both `ms.borderBeforeWater` branches — collapse to a single array.
15. **Unused scoring outputs & duplicated tier definitions (`src/utils/crowdScoring.js`, `src/App.jsx`):** `scoreHotspots` returns `activeHolidays` and `alertStatus` (never rendered), and legacy `getCrowdTier` uses `75/45` while the UI uses `60/35` (`getCrowdLevel`). Either wire an alert banner or remove dead fields.
16. **Unused dependency (`package.json`):** `framer-motion` (`^12.4.7`) is not imported anywhere in `src/` or `tests/`. Uninstall to shrink `node_modules` and lockfile.
17. **Duplicate/unused minor helpers & state:**
    - `App.jsx:364`: `handleCloseHotspotCard` is never passed to `<HotspotCard />` (desktop card has no `×` close button).
    - `geoHelpers.js:133`: `buildInvertedMask` is a thin alias around `buildInvertedMaskGeoJson`.
    - `CommandPill.jsx:838`: Redundant `{theme === 'brutalist' && (...)}` inside an already-Brutalist ternary branch.
    - `DateTimePicker.jsx:715-716`: Unused `dayBtnSize` and `navBtnSize` locals.
    - `HotspotCard.jsx:576`: Unreachable `: PLACE_CARD_WIDTH` branch inside `if (isDesktop)` (`>= 1024`).
    - `src/index.css:425, 801`: Unused `.font-montserrat` classes.
18. **Midnight staleness & resize re-projection:** `todayStr` (`App.jsx:87`) is memoized once at mount (won't roll over if tab stays open past midnight); `CrowdMap.jsx` does not re-project `hotspotScreenPoint` on window `resize` alone (only on `move`).
19. **Inverted mask enclave holes (`geoHelpers.js:103-128`):** `buildInvertedMaskGeoJson` extracts only `coordinates[0]` (outer ring) per polygon, ignoring interior hole rings (enclaves).
20. **Hardcoded `Khordha` reverse-geocode fallback (`districtService.js:203`):** If Nominatim returns no district/city/village, GPS detection silently resolves `'Khordha'` instead of surfacing an error.
21. **Gemini primary model `404` round-trip (`holidayService.js:90`):** Always calls `gemini-3.5-flash-lite` before falling back to `gemini-2.5-flash` on `404`. Verify which model ID is active and put it first.

### Tech Debt / Fragile Areas
- **Monolithic UI files:** `CommandPill.jsx` (1,649 lines), `CrowdMap.jsx` (1,791 lines), `DateTimePicker.jsx` (1,432 lines), and `HotspotCard.jsx` (819 lines) duplicate large JSX trees per theme. Any layout edit must be mirrored in **both** `theme === 'brutalist'` and `theme === 'minimal'` branches.
- **No automated linter / formatter / typechecker / E2E tests:** No ESLint, Prettier, TypeScript, or Playwright config exists. Responsive checks across the 5 target viewports are purely manual.
- **No duplicate-name/district disambiguation for `public/data/{slug}-places.json`:** `getDistrictSlug(district_name)` uses district name only without state slug — colliding district names across Indian states (if any) would share one JSON file.

---

## 10. Future Roadmap & Expected Direction

> **Note:** No formal roadmap document exists in the repo; items below are derived from active branch state, `scripts/build-places.py`, `implementation.md`, and handoff scope.

1. **Finish & merge `feature/district-places` cleanly into `main`:**
   - Audit & fix the uncommitted `# One venue, one dot` absorption rule in `scripts/build-places.py` (preserve `Kanjia lake`, `Kala Bhoomi`, `Tribal Research Institute Museum` if desired).
   - Export transit/highway POIs so `Travel` works for Khordha and future districts.
   - Commit, verify `npm test` + `npm run build`, merge to `main`, and push.
   - Sync `main` cleanly (`git checkout main && git pull`) before creating the next feature branch (e.g., `feature/unlock-districts`, which does **not** exist yet).
2. **Unlock & validate more districts (beyond Puri & Khordha):**
   - Run `scripts/build-places.py` over additional Odisha districts (e.g., Cuttack, Bhubaneswar/Khordha refinement, Ganjam, Koraput) and preset chips (`Panjim` / North Goa, `Margao` / South Goa).
   - Document reproducible OSM PBF source + `overrides.json` curation conventions.
   - Consider state-qualified slugs (`{state}-{district}`) before expanding nationally.
3. **Architecture hardening before public scaling:**
   - **Backend proxy (e.g., Cloudflare Worker or Supabase Edge Functions):** Move `CALENDARIFIC`, `GEMINI`, `NEWSDATA`, Nominatim (proper `User-Agent` + rate limiting), and Overpass caching off the client; tighten Supabase RLS to read-only for anon.
   - **Code splitting:** Lazy-load `CrowdMap` + `maplibre-gl` to drop Landing bundle well below `200 KB` gzip.
   - **Crowd-score validation:** Calibrate `TIME_MULTIPLIERS`, `popularity` tiers (`1/2/3`), and Wikidata sitelink thresholds (`>= 10` → 3, `> 0` → 2) against real-world peak hours and local feedback.
   - **Attribution & About:** Restore compliant OpenFreeMap/OSM attribution and replace `AboutModal` placeholder copy or remove it.
4. **Expected Scaling Challenges:**
   - Public Nominatim (`1 req/s` policy, browser `User-Agent` restriction) & Overpass (`429`/timeouts) under concurrent cold-district traffic.
   - Supabase free-tier row/storage growth from large `boundary_geojson` polygons and unexpiring `hotspots`.
   - Cold-start latency for uncached `(state_name, year)` Gemini holiday tagging (add timeout + server cron pre-warming).
   - Accessibility (`inert`, keyboard nav across map/dots, screen-reader announcements for score updates, focus trapping in modal/picker sheet).
5. **Definition of Done for Next Milestone (`feature/unlock-districts` / Khordha Ready):**
   - Clean `main` synced with PR/merge of `feature/district-places`; zero untracked scratch plans.
   - Every unlocked district has non-empty `Sights`, `Markets`, and `Travel` groups (or explicit UX empty state verified), `0` ambiguous matches in popularity merge test (add Khordha merge test alongside Puri's in `tests/timeProfiles.test.js`).
   - Compliant map attribution visible/accessible on both themes and mobile.
   - `npm test` (all green) + `npm run build` (`dist/` fresh) + verified responsive QA pass logged across `360×640`, `768×1024`, `1023×768`, `1024×768`, and `1440×900` in **both** Brutalist and Minimal themes.

---

## 11. Local Dev, Git & Deployment Runbook

### Verified NPM & CLI Commands (`package.json`)
```powershell
# 1. Install dependencies (Node 18+ required; verified on v22.17.1)
npm install

# 2. Start Vite dev server (default localhost:5173)
npm run dev

# 3. Run unit tests (Node native test runner — 9 files, 45 tests)
npm test

# 4. Production build (outputs to gitignored dist/)
npm run build

# 5. Preview production build locally
npm run preview
```

### Offline District Data Pipeline (Python — requires `osmium` & `shapely`)
```powershell
# Usage: python scripts/build-places.py <path-to-region.osm.pbf> <DistrictName>
# Writes scripts/output/places-<District>-ranked.json
# Exports public/data/<district>-places.json & public/data/popularity/<district>.json
# ONLY IF those two files do NOT already exist (non-overwriting safeguard).
python scripts/build-places.py C:\path\to\odisha.osm.pbf Khordha
```

### Deployment Status
- **No Wrangler / Cloudflare config exists in this repository.** `npx wrangler deploy` cannot be verified from repo files; if deploying externally to Cloudflare Pages/Workers, verify `wrangler.toml` / Pages dashboard build command (`npm run build`), output directory (`dist`), and the 5 `VITE_*` build-time env vars directly in the Cloudflare dashboard.

### Git Branching, Sync & Rollback Workflow
```powershell
# Check clean status & sync main before starting a new feature branch
git status
git checkout main
git pull origin main
git checkout -b feature/unlock-districts

# Inspect existing rollback tags (NOTE: `pre-theme-toggle` does NOT exist!)
git tag -l -n3
#   stage-one-ui       -> c186f10 (Final UI round before PR #1 merge)
#   toggle-verified    -> 5b6d1e2 (Pre-final UI round; working toggle)
#   brutalist-baseline -> 9e1af4e (Last Brutalist-only commit before theme toggle)
#   minimal-baseline   -> f697490 (Last single Minimal-theme commit before Brutalist)

# Safe rollback inspection (detached HEAD — never force-push main blindly)
git checkout brutalist-baseline

# Create a revert commit on main to undo a merge commit (e.g. PR #1 = e681db0)
git revert -m 1 <merge-commit-hash>
```

### Post-Build / Post-Deploy Smoke Checks
1. **Landing screen:** Zero map tile requests in Network tab; `NO CROWD.` wordmark visible; `ThemeSlider` toggles Brutalist ↔ Minimal and persists across reload without flash.
2. **Puri (rich static + popularity):** `Sights`, `Markets`, `Travel` all populate map dots & heatmap; hour drum change (`7 PM` ↔ `1 AM`) dims heatmap smoothly with **0 API calls**; clicking `Jagannath Temple` opens card with `Best time`, `Alternative`, `Directions`.
3. **Khordha (rich static + popularity):** Confirm Khordha loads from `public/data/khordha-places.json` (verifies `dist/` includes Khordha files); inspect `Travel` chip behavior.
4. **Fallback district (e.g., `Panjim`):** Confirm Nominatim + Viridis clipped PNG raster renders cleanly and `PlacesPanel` shows `"Popularity data not added yet"`.
5. **Mobile check (`360×640`):** 2-row top bar doesn't overflow; category dropdown opens/closes cleanly with keyboard focus restored; bottom sheet expands/collapses/hides cleanly when tapping a dot; no console `aria-hidden` warnings.

---

## 12. Invariants & "Do Not Break" Rules for Any Future AI

1. **Never mount `<CrowdMap />` on the Landing screen.** Keep `{viewMode === 'district' && <CrowdMap ... />}` gated so Landing incurs zero WebGL, worker, or tile overhead.
2. **Never break the zero-network interaction guarantee.** Switching `activeChip`, `selectedTime`, opening/closing `HotspotCard`, or changing `selectedDate` within the **same year** must execute purely in memory via `useMemo`. Only cross-year date changes may re-query `getStateHolidays`.
3. **Preserve `key={theme}` on `<CrowdMap />`** unless you refactor `style.load` and every layer paint/filter/layout override in `CrowdMap.jsx` to react dynamically to `theme` changes without stale closures.
4. **Maintain strict dual-theme parity.** Both `brutalist` (default) and `minimal` must stay functional across every screen and breakpoint. Keep shared geometry tokens in `src/styles/layout.css` (`box-sizing: border-box`, `90%` desktop scale at `>= 768px`), skin overrides scoped under `[data-theme="..."]` in `src/index.css`, and hover styles inside `@media (hover: hover)`.
5. **Preserve the inline no-flash `<script>` in `index.html`** and keep `DEFAULT_THEME = 'brutalist'` and `THEME_STORAGE_KEY = 'nocrowd-theme'` synchronized between `index.html` and `src/theme/themeStorage.js`.
6. **Preserve the null-client Supabase fallback.** Every service in `src/services/` must continue working cleanly when `supabase === null` or when API keys are blank, returning synthetic IDs (`local-*`, `temp-spot-*`) and deterministic fallbacks rather than crashing.
7. **Respect the `1024px` / `768px` responsive split & `inert` accessibility rules.** Do not reintroduce `aria-hidden` on containers holding focusable elements (`PlacesPanel` hidden sheet, `CommandPill` category listbox); keep `inert` and focus restoration intact, and keep `--mobile-dock-clearance` / `--chips-bottom` / `--topbar-bottom` CSS vars updated via `ResizeObserver`.
8. **Respect free-API limits & caching keys.** Do not bypass Supabase caches on repeated opens, do not add polling loops, do not lower `live_alerts` 3-hour TTL unnecessarily, and never add unrequested calls to `overpass-api.de` or `nominatim.openstreetmap.org`.
9. **Respect `scripts/build-places.py`'s non-overwrite safeguard.** Never overwrite hand-curated `public/data/puri-places.json` or `public/data/popularity/puri.json` (which contain 3 inline coordinate overrides and custom labels) blindly.
10. **Keep `popularity/{slug}.json` keys exact.** `prepareDistrictPlaces` joins by exact `name`/`name_en` + `type` (`place_of_worship`, not `worship`). Always verify `0` missing/duplicate matches after editing any dataset.
11. **Protect inland water underlay vs ocean z-order.** Inland water (`class != 'ocean'`) must remain beneath heatmap layers; ocean (`class == 'ocean'`) remains above heatmaps; `building` and `fill-extrusion` stay hidden so dark polygons never occlude glows.
12. **Never commit secrets or edit `.env`.** Only document `VITE_*` variable names; never print or hardcode key values, and never introduce privileged Supabase service-role keys in client code.
13. **Never discard uncommitted work or assume missing infrastructure.** Before modifying `scripts/build-places.py` or Khordha JSONs, check `git diff`. Do not write code assuming Leaflet, OpenWeather, Cloudflare Workers, or a `pre-theme-toggle` tag exist unless the user adds them.

---

### Suggested First Question (Paste Below This File When Starting a New AI Chat)

> *"Before writing any code, summarize in 8 bullets: (1) which map engine, weather API, and hosting config are actually present vs absent in this repo, (2) our current Git branch, dirty files, and existing rollback tags, (3) the exact two-stage scoring pipeline (`dayScore` → `timeScore`) and why switching hours makes 0 API calls, (4) how `hasRichPlaces` changes the heatmap rendering path, (5) the top 3 bugs/gaps blocking Khordha and public launch, and (6) the dual-theme & `key={theme}` invariant. Wait for my confirmation before editing anything."*
