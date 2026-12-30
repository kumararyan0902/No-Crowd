# No Crowd

No Crowd shows expected crowd levels for places across 784 Indian districts for any chosen date and hour.

**Live site:** https://nocrowd.aaryankumar.workers.dev

> **Important:** Crowd levels are **estimates**, not live footfall counts. Check official advisories before travelling to large events.

## Features

- Search by district name (with state/district autocomplete and aliases) or use GPS **Detect** (India-only).
- Interactive dark map with two switchable themes: **Brutalist** (default) and **Minimal**.
- Date (`2026`–`2028`) and hour picker, category chips (**All**, **Sights**, **Markets**, **Travel**), in-district place search, and a panel of **Calm** places (or **Go later** suggestions).
- Place cards with status, best time, calmer alternative, Google Maps directions link, and anonymous nearby crowd reports (`Calm` / `Moderate` / `Busy`).
- Opening hours for Khordha, Cuttack, and Puri (lazy-loaded, evaluated in `Asia/Kolkata`).
- Mega-event overrides (`src/data/mega-events.json`, including `Super Packed` status).
- Plain-text NDMA SACHET weather/hazard warning banners (shown without changing crowd scores).

## Tech stack

- **Frontend:** React 19, Vite 6, Tailwind CSS v4, MapLibre GL, `lucide-react`, `opening_hours` (lazy-loaded), `@fontsource-variable/inter`, `@fontsource/space-grotesk`
- **Backend:** Supabase Postgres (Row Level Security enabled) and 4 Deno Edge Functions: `holidays`, `live-alerts`, `submit-report`, `sachet-alerts`
- **Tests:** Node built-in test runner (`node --test`)
- **Offline data pipeline:** Python (`scripts/build-india.py`) using Osmium and Wikidata to generate static JSON under `public/data/`

## Local setup

Requires Node.js (developed with Node 22) and npm.

```bash
npm install
npm run dev      # Start local Vite dev server
npm test         # Run unit tests (node --test tests/*.test.js)
npm run build    # Build production bundle into dist/
npm run preview  # Preview the built dist/ bundle locally
```

Without a `.env` file, the app still runs using static place data under `public/data/` (Supabase-backed features such as crowd reports, holidays, live alerts, and SACHET banners require configuration).

## Environment variable names

Never commit secret values or `.env` files.

### Client (`.env`, exposed to the browser)

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

### Supabase Edge Functions (server secrets)

- `ALLOWED_ORIGINS` — comma-separated allowlisted browser origins (no wildcards)
- `CALENDARIFIC_API_KEY` — used by `holidays`
- `GEMINI_API_KEY` — used by `holidays`
- `NEWSDATA_API_KEY` — used by `live-alerts`
- `REPORT_SALT` — salts hashed device IDs in `submit-report`
- `SITE_URL` — deployed site origin used by `submit-report` to validate place files
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS` — Supabase platform configuration
- Optional tuning: `GEMINI_DAILY_LIMIT`, `NEWSDATA_DAILY_LIMIT`, `LIVE_ALERTS_TTL_HOURS`

SQL setup, seeding, RLS lockdown, rollback (`*_undo.sql`), and read-only accuracy reporting scripts live in `supabase/sql/`.

## How scoring works (brief)

Scoring runs in the browser in two stages so date and hour changes update instantly:

1. **Day score (10–98):** Combines a place's popularity tier (or default base) with weekend boosts, Indian holiday/festival matches, near-term disruption headlines, hourly rain-by-type multipliers (`Outdoor`, `Open market`, `Worship`, `Indoor`, `Transport`; skipped for mega-event places), and mega-event venue/route-hub/return-day rules.
2. **Hour-adjusted `timeScore` (0–100):** Multiplies the day score by a category time-of-day profile. Displayed levels are **Calm** (`< 35`), **Moderate** (`35–59`), **Busy** (`≥ 60`), and **Super Packed** (`100`, active mega-event venues). Places known to be closed at the selected `Asia/Kolkata` date/hour are hidden from suggestions and glows. SACHET advisories do not modify scores.

## Credits and data sources

- **Map data:** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (Open Database License, ODbL) — static places, district outlines, and Overpass API fallback
- **Map tiles:** OpenFreeMap © OpenMapTiles
- **Place ranking enrichment:** Wikidata (offline build pipeline)
- **Geocoding & GPS reverse lookup:** Nominatim (OpenStreetMap, India-only)
- **Weather forecasts:** Open-Meteo
- **Holiday calendar data:** Calendarific
- **Holiday categorization:** Google Gemini
- **Local disruption headlines:** NewsData.io
- **Official hazard advisories:** NDMA SACHET (CAP v1.2)
- **Directions links:** Google Maps
- **Map rendering & backend:** MapLibre GL, Supabase
