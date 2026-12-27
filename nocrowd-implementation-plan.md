# No Crowd: implementation plan

## Project context

- Web app showing expected crowd by district and place in India. Live at `https://nocrowd.aaryankumar.workers.dev`.
- React, Vite, Tailwind, MapLibre GL, Supabase. Cloudflare auto-deploys `main`.
- Two themes: Brutalist (default) and Minimal. Phone and desktop layouts.
- Place data: `public/data/{state-slug}/{district-slug}-places.json` and `public/data/popularity/{state-slug}/{district-slug}.json` (plus `public/data/boundaries/{state-slug}/{district-slug}.json` and `public/data/index.json`), built by offline Python scripts in `scripts/` from a downloaded OpenStreetMap file.
- Existing `*-places.json` records have `{ lat, lng, type, name, name_en }` with no `id` or `osm` field.
- Scoring has two stages: day score (`10–98`, internal labels `Clear Flow` / `Moderate` / `Heavy Crowd`) and displayed time-adjusted `timeScore` (`0–100`, labels `Calm` / `Moderate` / `Busy`).
- Categories: Sights, Markets, Travel. Junctions, bus stands and railway stations belong to Travel.
- Services in use: Supabase, Calendarific, NewsData.io, Gemini, Open-Meteo, Nominatim, Overpass, OpenFreeMap. Directions link to Google Maps (no OSRM in code).
- API keys are server secrets used by Edge Functions. Row Level Security blocks browser writes.
- Date/time helpers in the existing UI use browser local time (`new Date()`). Phase 2 crowd reports compute their submitted prediction explicitly in `Asia/Kolkata`.
- The owner provides the current state of the app. Where it differs from this file, stop and ask.

## Rules for every phase

1. Do one phase at a time, report, then stop for approval.
2. One branch per phase. Do not push or merge without approval.
3. Change only what the phase lists. No redesign. New elements work in both themes and both layouts.
4. No secrets in `VITE_` variables, git or logs. Do not edit `.env`.
5. Do not run SQL. Save it in `supabase/sql/` with an undo file for the owner to run.
6. All database writes go through Edge Functions.
7. All dates and times for new features are Asia/Kolkata.
8. Never invent places, events, dates or coordinates.
9. Existing tests and build pass, and new logic has tests.

**Report format:** files changed, what was done, test and build results, steps for the owner, open questions.

## Phase 1: Audit (no changes)

Completed and approved.

Report with file paths:

1. Score calculation: inputs, constants, order of operations, score range, status names and thresholds.
2. Holiday and festival effect, weather effect, news effect, Gemini's role.
3. Place data fields, types and ID field. Slug rule.
4. Effect of the date and time picker.
5. Edge Functions, tables, secrets names and tests.
6. Crowd hubs already present for Khordha, Cuttack and Puri.

## Phase 2: Crowd reports (`feat/crowd-reports`)

### Owner decisions applied
- Record `timeScore` (`0–100`) and its level (`Calm` / `Moderate` / `Busy`).
- Report buttons are `Calm`, `Moderate`, `Busy`, stored as `0`, `1`, `2`.
- Reuse `_shared/guard.ts` (`apikey` + `ALLOWED_ORIGINS`).
- Client sends `district_id` (UUID), not a client slug. The Edge Function looks up `state_name` and `district_name` in `public.districts` and resolves the static JSON path using the app's exact slug rules and aliases.
- Validate places against both `public/data/{state-slug}/{district-slug}-places.json` and `public/data/popularity/{state-slug}/{district-slug}.json` entries that have their own coordinates.
- Compute the reported prediction for the current `Asia/Kolkata` date and hour, independent of the picker, including day score inputs (current IST year holidays and live alerts). No other UI time changes.
- Hide report buttons for `local-` district IDs and synthetic fallback spots (`temp-spot-*`).
- Send `rain_mm` and `temp_c` as `null`.

### Interface
- Place card: heading "How crowded is it right now?" with buttons `Calm`, `Moderate`, `Busy`.
- Note: "Anonymous. Location is only used to check you are nearby."
- Request location only after a button is tapped. Disable buttons while sending.
- Hide buttons when Supabase is unconfigured, `district.id` is missing or starts with `local-`, or spot ID starts with `temp-spot-`.

| Case | Message |
|---|---|
| Saved | "Thanks! Report saved." |
| Location denied or unavailable | "Allow location to report." |
| Too far | "You need to be near this place to report." |
| Limit reached | "You have already reported. Try again later." |
| Other error | "Could not save. Please try again." |

### Table `crowd_reports`

| Column | Type and rule |
|---|---|
| id | uuid, primary key, generated |
| created_at | timestamptz, default now() |
| district_id | uuid, references districts.id |
| place_key | text, not null |
| reported_level | smallint, 0, 1 or 2 |
| predicted_score | numeric, 0 to 100 |
| predicted_level | text (`Calm`, `Moderate`, or `Busy`) |
| rules_version | text, starts `v1` |
| rain_mm, temp_c | numeric, nullable |
| holiday_name, event_id | text, nullable |
| device_hash | text, not null |

- RLS enabled, no policies, all access revoked from `anon` and `authenticated`.
- `service_role` gets least-privilege `SELECT, INSERT` and `EXECUTE` on RPC `insert_crowd_report`.
- `place_key`: existing genuine stable ID; otherwise `{lat},{lng}` to 5 decimals (synthetic runtime IDs `place-*`, `popularity-place-*`, `temp-spot-*` are ignored).

### Edge Function `submit-report`
- Reuses `_shared/guard.ts` (`apikey` + `ALLOWED_ORIGINS`).
- POST input: `district_id`, `place_key`, `reported_level`, `predicted_score`, `predicted_level`, `rules_version`, `rain_mm`, `temp_c`, `holiday_name`, `event_id`, `device_id`, `user_lat`, `user_lng`.
- Device ID: random UUID kept in `localStorage` as `nocrowd_device_id`. Store only its SHA-256 hash salted with secret `REPORT_SALT`.
- Look up `state_name` and `district_name` from `public.districts` by `district_id`, resolve the file path via canonical state/district slugs and state-matched aliases, and validate against deployed places and popularity files (secret `SITE_URL`). Take place coordinates from the deployed file.
- Accept only within 500 m. Never store or log user coordinates or device IDs.
- Limits: 1 report per device per place per 60 minutes; 20 per device per 24 hours. Enforced atomically inside `insert_crowd_report` using a per-device transaction advisory lock so simultaneous requests cannot pass twice.
- CORS: allowlisted origins via `ALLOWED_ORIGINS` (live site + localhost dev/preview origins).
- Responses: `201` saved, `400` invalid, `401` unauthorized, `403` too far, `429` limit, `500` error.
- The predicted values sent are those for the current `Asia/Kolkata` date and hour, not the picker's selection.

**Acceptance:** a valid nearby report creates one row. Invalid, distant and repeated reports create none.

## Phase 3: Crowd hubs (`feat/hubs-khurda-cuttack-puri`)

- Districts: Khordha, Cuttack, Puri.
- List candidate junctions, squares, bus stands and railway stations from the map file that are missing from the app. Include KIIT Square and College Square.
- Output name, type, coordinates and OSM ID. Stop for the owner's selection.
- Add the selected hubs through the existing build scripts and overrides, under Travel, one entry per physical hub.
- Keep all existing places.

**Acceptance:** selected hubs appear on the map and accept reports; no earlier place is lost.

## Phase 4: Opening hours (`feat/opening-hours`)

- Extract the OSM `opening_hours` tag into the places data for Khordha, Cuttack and Puri.
- Report coverage per district.
- Evaluate with the `opening_hours` JavaScript library for the selected date and time.

| Result | Behaviour |
|---|---|
| Open | Normal score |
| Closed | Show "Closed at this time" in place of score and status; muted map dot; no report buttons for a place closed now |
| Missing, unknown or invalid | Normal score |

## Phase 5: Mega events (`feat/mega-events`)

### File `src/data/mega-events.json`
Starts as an empty array. The owner adds entries.

Fields: `id`, `name`, `start_date`, `end_date` (inclusive, YYYY-MM-DD), `venues` and `route_hubs` (arrays of `name`, `lat`, `lng`, `radius_km`), `return_days` (integer), `source_url`.

Validate the file in tests.

### Rules

| Place | Dates | Effect |
|---|---|---|
| Within a venue radius | Event dates | Status `Super Packed`, score = maximum |
| Within a route hub radius | Event dates | Score × 1.4 |
| Within a route hub radius | `return_days` after `end_date` | Score × 1.3 |
| All other places | Any | No change |

- Clamp to the score range.
- A venue match beats a hub match. Of several events, apply the strongest only.
- For affected places, the event replaces the holiday boost.
- `Super Packed` is a new top status with its own colour in both themes and the legend. It counts as the top level (`Busy` under the Phase 2 scale, or updated scale approved by the owner) in reports and accuracy checks.
- Set `rules_version` to `v2`.

## Phase 6: Rain by place type (`feat/weather-types`)

First propose a mapping of every place type to a group, and stop for approval.

| Group | Under 2.5 mm/h | 2.5 to 7.6 mm/h | Over 7.6 mm/h |
|---|---|---|---|
| Outdoor | 0.9 | 0.7 | 0.5 |
| Open market | 0.95 | 0.85 | 0.7 |
| Worship | 1.0 | 0.95 | 0.85 |
| Indoor | 1.0 | 1.05 | 1.1 |
| Transport | 1.0 | 1.05 | 1.1 |

- Zero rain, missing data or unmapped type: 1.0.
- Use Open-Meteo precipitation for the selected hour.
- Replace the existing rain rule.
- Skip for places affected by a mega event.
- Order: base score, holiday, rain, mega event, clamp. Opening hours decides what is displayed.
- Set `rules_version` to `v3`.

## Phase 7: SACHET warnings (`feat/sachet-alerts`)

### Step A: inspect, then stop
- Confirm the RSS URL on the official SACHET feed page. Expected: `https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml`
- Open 5 to 10 CAP XML files linked from it. Report fields, area codes, polygons and a proposed district matching method.

### Step B: after approval
- Edge Function fetches the feed at most every 15 minutes, on demand.
- Use `ETag` and `If-None-Match` for CAP XML.
- Server-only table: identifier (unique), message type, event, severity, area, matched district IDs, headline, instruction, sent, expires, source URL, ETag.
- Apply `Update` and `Cancel`. Hide expired alerts.
- District view: warning banner with headline, expiry, "Source: NDMA SACHET" and link.
- No alert or a failed fetch: no banner, app works normally.
- Alerts do not change the score.

## Phase 8: Accuracy report (`feat/accuracy-report`)

- SQL file for the owner, grouped by `rules_version` and district: report count, exact match percentage, two-level miss percentage (lowest vs. highest level, e.g. `Calm` against `Busy` / `Super Packed`).
- Map `predicted_level` to the report levels (`Calm`, `Moderate`, `Busy` per Phase 2, or an updated mapping approved by the owner).
- No public screen.
