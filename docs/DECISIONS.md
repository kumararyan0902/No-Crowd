# No Crowd — Decision & Learning Log

> This repo is **public**. Never put API keys, passwords, tokens, private URLs, or personal data here.
> **Status:** All 8 batches complete (Chats 1–35 + this log-building chat `953850a8`, through commit `bb43078`).
> **Note:** Git history starts `2026-12-13`, while Chats 1–5 happened `2026-12-05` to `2026-12-12`. Earlier entries are checked against current code (`2026-12-26`) and the first commit.

---

## How the project works

**No Crowd** helps people see how busy places in an Indian district might be for a chosen date and time.

- **Two screens & two themes:** Built with **React** (splits UI into reusable pieces called *components*), **Vite** (dev server and build tool), and **Tailwind CSS** (styling). Screen 1 is a search box (or GPS **Detect**). Screen 2 shows an interactive dark map with a side panel of top **Calm** places (or **Go later** suggestions when nothing is calm), a date/time picker, category chips (**All**, **Sights**, **Markets**, **Travel**), and an in-district place search bar. **Brutalist** (default) and **Minimal** themes share `layout.css` and switch in place using `ThemeSlider` without reloading the map.
- **Map style & attribution:** **MapLibre GL** draws shapes (roads, water, borders) from OpenFreeMap Dark tiles. Every place in the chosen category appears as a status-colored dot; only the ~40 best-known places, crowd hubs, and the selected place get a soft glow (no white blob overlaps). Visible **MapLibre · © OpenStreetMap contributors · Wikidata** attribution is restored (expanded on desktop `>= 1024px`, compact `(i)` button on smaller screens; visual check confirmed by me on 26 Dec).
- **Static district data (784 districts):** `scripts/build-india.py` ran once offline against `india-latest.osm.pbf` (OpenStreetMap) and **Wikidata** to generate `public/data/{state}/{district}-places.json`, popularity rankings, simplified outlines, and `public/data/index.json` (used for autocomplete with `districtAliases.js`). The 30 Odisha districts keep their earlier crowdsourced hubs (`overrides.json`). Lookups are **India-only** and show a yellow warning for confirmed foreign places.
- **Live data & security (Supabase):** **Supabase** hosts the database and two server programs called **Edge Functions** (`holidays` and `live-alerts`). The browser holds only the public Supabase URL and publishable key, reads cached `districts`/`hotspots` (read-only — no browser inserts), and skips hotspot fetches whenever static places exist. Secret keys for **Calendarific**, **Gemini**, and **NewsData** live only on the server, guarded by `guard.ts` (origin check, `apikey` check, 1 KB limit) and `quota.ts` (daily caps and cooldowns). SQL files `001`–`003` cover cache/quota tables, seeding 782 clean districts, and locking down **Row Level Security** (database rules controlling who can read or change rows).
- **Scoring & tests:** `crowdScoring.js` and `timeProfiles.js` calculate 10–98 busyness scores right in the browser, so changing dates or times updates dots instantly. Automated checks live in 13 files under `tests/` (`npm test`: `80/80` passed `2026-12-26`).

---

## Open items

- **Old keys & security setup:** Revoking old **Gemini**, **Calendarific**, and **NewsData** keys, testing, and securing remote services — **Confirmed by me on 26 Dec** *(not independently verified by AI from this repo)*.
- **Placeholder & unused code:** `AboutModal.jsx` still says `"blahhh.. blah blah blah"`; `LandingFooter.jsx` has unused `onOpenAbout`/`preventNav`; `package.json` lists unused `framer-motion` (`0` imports in `src/`).
- **Weather-code bug:** `supabase/functions/live-alerts/index.ts` still has `code >= 65 && code <= 82` swallowing codes `80..81` (kept intentionally for a separate commit).
- **Stale docs:** `ARCHITECTURE.md` and `HOW_IT_WORKS.md` still mention removed `VITE_*` browser keys and deleted `viridisHeatmap.js`.
- **Minor data & branch cleanup:** `KIIT Square` and `College Square` hubs were skipped (no coordinates pasted); 2 odd OpenStreetMap entries (`Alamkode Grama Panchayath`, `Security Men Path Way`) are hidden in search; remote `holidays` snapshot had a stray `Rhineland-Palatinate` (`2026`) row; local branch `chore/post-rls` remains after merging into `main`; minor `districtService.js` punctuation/alias quirks noted in Chat 35.
- **Attribution visual check:** Restored map attribution passed `npm test` (`80/80`) and `npm run build` (`2026-12-26`); **Visual check confirmed by me on 26 Dec**.

---

## Decisions, mistakes, and fixes

### Batch 1 — Chats 1–5 (`2026-12-05` to `2026-12-12`)

#### D-001 — First app: glow, sound, Leaflet *(Replaced: [D-004](#d-004), [D-005](#d-005))*
- **What we did:** Built a dark app with a blurred landing map, glowing dots, pop sounds, and Leaflet (flat image *tiles*).
- **Why:** Match mockups without reloads — *Discussed at the time*.
- **Other option:** MP3s, labels, sidebars, light mode — *Discussed at the time*.
- **What broke:** Add-on needed `window.L`; added a bridge file. Modal placeholder and unused `framer-motion` remain.
- **Lesson:** *Single-page apps* swap screens in memory instead of reloading. *Q:* Why couldn't the add-on find `window.L`?
- **Details:** `2026-12-05` · Chat 1 (`f60791a6`) · Replaced · `leaflet`, `leaflet.heat`, `framer-motion`, `soundEffects.js`.

#### D-002 — DB cache and browser keys *(Partially replaced)*
- **What we did:** Cached data in Supabase. First put secret keys in browser code.
- **Why:** Avoid repeat calls — *Discussed at the time*. Stripped `/rest/v1/` — *Added later by AI*.
- **Other option:** Call APIs every load — *Discussed at the time*.
- **What broke:** Column mismatch; Gemini 404 led to a lite model. Moved `VITE_*` keys to server later *(old keys revoked: Confirmed by me on 26 Dec)*.
- **Lesson:** Keep secrets on a server, not in browser code. *Q:* When is a browser DB key safe?
- **Details:** `2026-12-05` · Chat 1 (`f60791a6`) · Partially replaced · `supabaseClient.js`, `gemini-2.5-flash` → `gemini-3.5-flash-lite`.

#### D-003 — Score crowds in the browser *(Early version)*
- **What we did:** Added a fast function combining weekend, festival, weather, and news boosts (10–98) plus a reason line.
- **Why:** Instant date updates — *Discussed at the time*.
- **Other option:** Server call per date — *Discussed at the time*.
- **What broke:** Nothing (`3/3` tests passed). Expanded later.
- **Lesson:** Keeping math separate from internet calls makes testing easy. *Q:* Why use fake data in tests?
- **Details:** `2026-12-05` · Chat 1 (`f60791a6`) · Early version · `crowdScoring.js`, `crowdScoring.test.js`.

<a id="d-004"></a>
#### D-004 — Flat static landing page *(Partially replaced)*
- **What we did:** Made landing flat charcoal with search, 4 city chips, and footer links. Dropped sound, dots, motion, and landing map.
- **Why:** Match a simpler mockup — *Discussed at the time*.
- **Other option:** Keep motion, sound, or landing map — *Discussed at the time*.
- **What broke:** Leaflet crashed in React **StrictMode** (mounts twice in dev); fixed cleanup. Fonts/footer changed later; `framer-motion` stayed.
- **Lesson:** Clean up outside libraries when closing a screen. *Q:* Why did this crash only after dropping the landing map?
- **Details:** `2026-12-09` · Chat 2 (`f9788061`, t2) · Partially replaced · `CommandPill.jsx`, `LandingFooter.jsx`, `clearRect`.

<a id="d-005"></a>
#### D-005 — Modern map and bright sea *(Active; glows replaced)*
- **What we did:** Tried CSS-darkened map pictures, then moved to **MapLibre GL** (shape-based map), route glows, and dots. Put sea above the dark mask.
- **Why:** Smooth zoom, no street text, real sea color — *Discussed at the time*.
- **Other option:** Darkened pictures or straight lines — *Discussed at the time*.
- **What broke:** Import error and missing helper script; fixed. Routes/dots replaced later.
- **Lesson:** Shape maps stack layers like clear sheets, keeping water bright. *Q:* Why do shape maps beat pictures?
- **Details:** `2026-12-09` · Chat 2 (`f9788061`, t3–5) · Active / glows replaced · `maplibre-gl` `^6.21.0`, `CrowdMap.jsx`, `setWorkerUrl`.

#### D-006 — Code-only architecture snapshot *(Not verified)*
- **What we did:** Wrote `ARCHITECTURE.md` from real code only, listing variable names with no secret values.
- **Why:** Honest snapshot before map changes — *Discussed at the time*.
- **Other option:** Edit code or read `.env` values — *Discussed at the time*.
- **What broke:** Not a git repo yet. Current match is **Not verified**.
- **Lesson:** Docs stay honest only when checked against real code. *Q:* Why skip old prompts when writing docs?
- **Details:** `2026-12-12` · Chat 3 (`e1d533e6`) · Freshness Not verified · `ARCHITECTURE.md`.

#### D-007 — Green-to-violet heat map *(Replaced)*
- **What we did:** Dropped dots and route lines. Built a smooth green-to-violet color overlay using a pre-made color list, cut to the district shape.
- **Why:** One smooth surface instead of scattered dots — *Discussed at the time*.
- **Other option:** Keep dots and route calls — *Discussed at the time*.
- **What broke:** Two Windows search typos fixed. Browser view **Not verified**. Later deleted.
- **Lesson:** Saving colors in a list ahead of time keeps drawing fast. *Q:* Why cut out holes when drawing a district shape?
- **Details:** `2026-12-12` · Chat 4 (`cbf2261f`) · Replaced · deleted `viridisHeatmap.js` (`8/8` tests).

#### D-008 — Real place data for Puri *(Replaced in layout)*
- **What we did:** Saved Puri **district's** outline and **600 OpenStreetMap places** to JSON. Added 3 native heatmaps, hid outside labels, and made places clickable.
- **Why:** Test real data without touching the database — *Discussed at the time*.
- **Other option:** Town-only outline, live queries, or fake places — *Discussed at the time*.
- **What broke:** Sandbox blocked fetch; ran outside. One script typo fixed. Turn 3 clicks **Not verified**.
- **Lesson:** Saving map data ahead of time avoids slow live API calls. *Q:* Why pick district over town?
- **Details:** `2026-12-12` · Chat 5 (`db9400bd`, t2–3) · Replaced in layout · now `public/data/odisha/puri-places.json`.

---

### Batch 2 — Chat 6 (`2026-12-12` to `2026-12-16`, git history starts `2026-12-13`)

#### D-009 — Neutral dark map and hour picker *(Active; restyled)*
- **What we did:** Changed the map to pure dark gray, split Date/Time buttons, and built a `2026–2028` calendar plus scrolling hour wheel (no minutes).
- **Why:** Match the neutral mockup and pick hours fast — *Discussed at the time*.
- **Other option:** Minutes wheel or a ready-made date picker — *Discussed at the time*.
- **What broke:** Nothing major; tested on desktop and phone.
- **Lesson:** Dropping options nobody needs keeps controls fast and simple. *Q:* Why stop the calendar at `2028`?
- **Details:** `2026-12-12–13` · Chat 6 (`cea3991e`) · `173321b` · `DateTimePicker.jsx`, `dateTimeHelpers.js`.

#### D-010 — Popularity tiers and hourly scoring *(Active; moved)*
- **What we did:** Replaced fake name-length scores with a 1–3 popularity file (3=70, 2=40, 1=18), added hourly patterns, and removed hardcoded "Puri" checks.
- **Why:** Word length can't predict crowds — *Discussed at the time*.
- **Other option:** Keep fake scores or invent missing spots — *Discussed at the time*.
- **What broke:** 4 Puri names were missing or spelled oddly; 3 added with real coords, 1 dropped. File moved later.
- **Lesson:** Never fake scores from unrelated clues like name length. *Q:* Why keep hand-added spots out of the raw file?
- **Details:** `2026-12-13` · Chat 6 (`cea3991e`) · `9451a8d`, `c073b86` · `timeProfiles.js`, old `popularity/puri.json`.

#### D-011 — Chips, panel, and night dimming *(Active)*
- **What we did:** Added `Sights`, `Markets`, `Travel` chips, Busiest/Calm panel, legend, and `4px` white dots. Dimmed midnight heatmaps down to `0.1`.
- **Why:** Keep quiet hours dark and spots clickable — *Discussed at the time*.
- **Other option:** Show Calm spots under Busiest or full night glow — *Discussed at the time*.
- **What broke:** Nothing (`22/22` tests; checked `12 AM` vs `7 PM`).
- **Lesson:** Brightness scaling keeps quiet hours from looking busy. *Q:* Why keep dots visible at night?
- **Details:** `2026-12-13–14` · Chat 6 (`cea3991e`) · `c073b86` · `CategoryChips.jsx`, `PlacesPanel.jsx`, `CrowdLegend.jsx`.

#### D-012 — Simple card and lake bug fix *(Active)*
- **What we did:** Replaced the busy card with name, level, best time, calmer option, Google Maps link, and pointer line.
- **Why:** Show what to *do*, not raw scores — *Discussed at the time*.
- **Other option:** Keep `score/100`, badge, reason, and `×` — *Discussed at the time*.
- **What broke:** Missing `haversineKm` broke clicks. Lakes sat above the glow and made black cutouts — moved lakes below.
- **Lesson:** One missing import stops every click; check errors first. *Q:* Why put sea above the mask but lakes under the glow?
- **Details:** `2026-12-14` · Chat 6 (`cea3991e`) · `c073b86` · `HotspotCard.jsx`, `CrowdMap.jsx` (`25/25`).

#### D-013 — Dropped magnet; kept hover and ring *(Active)*
- **What we did:** Built a snapping magnet cursor, then removed it two days later. Kept delayed hover cards and only a ring around the open dot.
- **Why:** Plain cursor feels calmer — *Discussed at the time*.
- **Other option:** Keep snapping ring and hidden mouse — *Discussed at the time*.
- **What broke:** Stuck card switches (**not recorded** — check interrupted). Ring fade briefly sent negative opacity; clamped `0–1`.
- **Lesson:** Effects that hijack the mouse can feel annoying. *Q:* Why wait `150ms` before switching hover cards?
- **Details:** `2026-12-14–16` · Chat 6 (`cea3991e`) · `f697490` · deleted `magnet.js`; added `hoverTarget.js`.

#### D-014 — Phone and tablet layout *(Active)*
- **What we did:** Added tap-only `22px` hits, two-row top bar, scrollable chips, 3-state sliding bottom sheet, and a collapsible card near the dot.
- **Why:** Small screens overlapped and had stuck hover — *Discussed at the time*.
- **Other option:** Keep a bottom card covering the map — *Discussed at the time*.
- **What broke:** Hover stuck after taps; wrapped hover rules in `@media (hover: hover)`. Fixed attribution icon to stay single.
- **Lesson:** Keep touch behavior separate from mouse hover. *Q:* Why hide the legend on short screens?
- **Details:** `2026-12-16` · Chat 6 (`cea3991e`) · `f697490` · `placeCardLayout.js`, `PlacesPanel.jsx`, `HotspotCard.jsx`.

#### D-015 — Full check and plain-English guide *(Freshness Not verified)*
- **What we did:** Checked 4 screen sizes (`1920` to `390px`), confirmed zero network calls on hour changes, and wrote `HOW_IT_WORKS.md`.
- **Why:** Catch bugs and explain every number — *Discussed at the time*.
- **Other option:** Skip full browser checks — *Discussed at the time*.
- **What broke:** Chrome tool once couldn't connect (`DevToolsActivePort`); passed later (`30/30` tests). Doc freshness **Not verified**.
- **Lesson:** Checking real network calls proves updates stay offline. *Q:* Why test a district with no popularity file?
- **Details:** `2026-12-16` · Chat 6 (`cea3991e`) · `f697490` · `HOW_IT_WORKS.md`.

---

### Batch 3 — Chats 7–11 (`2026-12-16` to `2026-12-21`)

#### D-016 — Bold neo-brutalist UI redesign *(Active default)*
- **What we did:** Restyled the app with square boxes, thick borders, offset shadows, bold fonts, phone dropdown picker, and `1023.98px` breakpoint.
- **Why:** Bolder look; fix `1023px` Windows scaling bug — *Discussed at the time*.
- **Other option:** Keep rounded dark glass cards — *Discussed at the time*.
- **What broke:** Tall `48px` phone bars overlapped chips; measured `--topbar-bottom` in code. `AboutModal` disconnected (restored later).
- **Lesson:** Measuring real height beats hardcoded pixel guesses. *Q:* Why use `1023.98px` instead of `1023px`?
- **Details:** `2026-12-16–18` · Chat 7 (`a310c3e3`) · `6f9a990` · `CommandPill.jsx`, `DateTimePicker.jsx`, `index.css`.

#### D-017 — Cream border and district shadow *(Deleted later)*
- **What we did:** Brightened heat colors, made borders cream, uppercased labels, and added a shrinking SVG drop shadow.
- **Why:** Make active districts stand out — *Discussed at the time*.
- **Other option:** Fixed `6px`/`3px` shadow everywhere — *Discussed at the time*.
- **What broke:** Full shadow hid edge labels (`SIPAKUDA`) and swallowed small zoomed-out districts; scaled to `3%` of district size. Later deleted.
- **Lesson:** Effects should shrink with the object they decorate. *Q:* Why test Kachchh (7,115 points)?
- **Details:** `2026-12-18` · Chat 7 (`a310c3e3`) · `9e1af4e` · deleted `DistrictShadow.jsx`, `viridisHeatmap.js`.

#### D-018 — Merged phone bar and heat bands *(Partially replaced)*
- **What we did:** Merged phone Date/Time buttons, put categories in a dropdown, protected status words from cutting off, and added 3 flat heat bands.
- **Why:** Save phone space; clearer crowd zones — *Discussed at the time*.
- **Other option:** Two buttons and smooth heat — *Discussed at the time*.
- **What broke:** `SIPAKUDA` vanished after dropping `'top-left'` label anchor. Band status checked later.
- **Lesson:** When shortening text, protect key words (like `BUSY`). *Q:* Why split the bar into two spans?
- **Details:** `2026-12-19` · Chat 8 (`33bb286c`) · `9e1af4e` · `CommandPill.jsx`, `PlacesPanel.jsx`, `CrowdMap.jsx` (`35/35`).

#### D-019 — Four generic scoring bug fixes *(Active)*
- **What we did:** Mapped `tourism=attraction` to `'sight'` (not `'beach'`), added `'sight'` to holiday tagging, required `length > 0` for popularity data, and merged duplicate `matchesDistrict` with an empty-string guard.
- **Why:** Prepare scoring for any district, not just Puri — *Discussed at the time*.
- **Other option:** Leave Puri-tuned quirks in place — *Discussed at the time*.
- **What broke:** Nothing; Puri scores stayed unchanged (`30→35` tests).
- **Lesson:** Empty arrays and empty strings are sneaky bugs — check them explicitly. *Q:* Why did an empty `matchesDistrict` string break filtering?
- **Details:** `2026-12-19` · Chat 9 (`cc301b26`) · `4a74ab9` · `hotspotService.js`, `holidayService.js`, `timeProfiles.js`, `dateTimeHelpers.js`.

#### D-020 — Dual-theme toggle *(Replaced by ThemeSlider)*
- **What we did:** Built `brutalist` (default) and `minimal` themes in 13 commits, scoped CSS by `data-theme`, saved choice in `localStorage`, and added a no-flash startup script.
- **Why:** Keep both looks safely side by side — *Discussed at the time*.
- **Other option:** Delete Minimal — *Discussed at the time*.
- **What broke:** Stopped once on wrong branch (`main`). Toggle used `aria-pressed` while CSS checked `aria-selected`; fixed selectors.
- **Lesson:** A tiny script before styles prevents wrong-theme flashes. *Q:* Why keep hooks above early `if` returns?
- **Details:** `2026-12-19–20` · Chat 10 (`e15c6471`) · `c86aaac`–`a4d2f4c` · `ThemeContext.jsx`, `themeStorage.js`, `ThemeToggle.jsx` (`45/45`).

#### D-021 — Fixed middle-cut text in mobile search box *(Active)*
- **What we did:** Reset the mobile location input's horizontal scroll (`scrollLeft = 0`) on blur and whenever loading/query updates while unfocused.
- **Why:** Long district names showed from the middle instead of the start — *Discussed at the time*.
- **Other option:** Leave Minimal matching `main` — *Discussed at the time*.
- **What broke:** Disabled inputs don't fire `blur`, so `isLoading` had to be added to the effect dependencies. Verified still present in code.
- **Lesson:** Browsers skip `blur` events when a focused input gets disabled. *Q:* Why did both themes need the fix?
- **Details:** `2026-12-21` · Chat 10 (`e15c6471`) · `5b6d1e2` · `CommandPill.jsx` (`45/45` tests).

---

### Batch 4 — Chats 12–16 (`2026-12-21` to `2026-12-23`)

#### D-022 — Offline Minimal fonts, ThemeSlider, and 90% scale *(Active)*
- **What we did:** Bundled `Inter` and `Space Grotesk` locally, swapped `ThemeToggle` for `ThemeSlider`, and scaled Brutalist to `90%` on `>=768px` screens.
- **Why:** Faster fonts, cleaner switcher, better proportions — *Discussed at the time*.
- **Other option:** Google font CDN — *Discussed at the time*.
- **What broke:** `npm run dev -- --port 5173` failed in PowerShell; ran Vite directly.
- **Lesson:** Bundled fonts work offline without external CDNs. *Q:* Why add `--` before flags on npm commands?
- **Details:** `2026-12-21` · Chat 12 (`253c8239`) · `b0cc390`, `c186f10` · `ThemeSlider.jsx`, `@fontsource*`.

#### D-023 — Shared layout file, smooth slider, no "i" button *(Active)*
- **What we did:** Moved sizes into `layout.css`, fixed the slider snap, matched Minimal's phone bar to Brutalist, and hid MapLibre's `(i)` button.
- **Why:** Keep both themes aligned — *Discussed at the time*.
- **Other option:** Separate layout CSS files — *Discussed at the time*.
- **What broke:** `border-radius: 999px` snapped square; used half-height radii. *(Revisited in Chat 35.)*
- **Lesson:** One shared layout stops themes from drifting apart. *Q:* Why did `999px` make the slider snap?
- **Details:** `2026-12-21` · Chat 13 (`08ac401e`) · `c186f10`, `e681db0` · `layout.css`, `attributionControl: false`.

#### D-024 — Replace `aria-hidden` with `inert` *(Active)*
- **What we did:** Swapped `aria-hidden` for React 19's `inert` on the hidden mobile sheet and menu, restoring focus to the trigger on select.
- **Why:** Stop warnings when hidden panels held focus — *Discussed at the time*.
- **Other option:** Keep `aria-hidden` — *Discussed at the time*.
- **What broke:** Home-indicator phones expose `~32px`, so that area stayed non-`inert` when collapsed.
- **Lesson:** `inert` blocks screen readers, clicks, and focus together. *Q:* Why use `inert` instead of only `aria-hidden`?
- **Details:** `2026-12-21` · Chat 14 (`7bf85e99`) · `6cd5f90`, `943f259`, `f03b9cf` · `PlacesPanel.jsx`, `CommandPill.jsx`.

#### D-025 — Offline map file + Wikidata ranking *(Replaced by [D-035](#d-035))*
- **What we did:** After Overpass failed (`502`/`504`), switched to a local `.osm.pbf` map file, ranked places by **Wikidata** links, and exported Khordha.
- **Why:** Public Overpass servers are overloaded — *Discussed at the time*.
- **Other option:** Keep retrying Overpass — *Discussed at the time*.
- **What broke:** Overpass failed all 3 tries; filename differed once. Script later replaced.
- **Lesson:** One downloaded file beats overloaded free APIs. *Q:* Why rank places by Wikidata links?
- **Details:** `2026-12-22–23` · Chat 15 (`640351f1`) · `8ac2273`, `94a7cc0` · deleted `build-places.py`.

#### D-026 — Amend local commit and merge inner sights *(Replaced by [D-029](#d-029))*
- **What we did:** Dropped `implementation.md` from unpushed `f6aa5b3`. Merged smaller sights inside big venue outlines into one dot (Khordha `258 → 244`).
- **Why:** Avoid duplicate dots inside zoos or temples — *Discussed at the time*.
- **Other option:** Leave `implementation.md` committed — *Discussed at the time*.
- **What broke:** Local commit existed already; amended safely after confirming.
- **Lesson:** Check `git status` and `git log` before amending. *Q:* What does `git rm --cached` keep?
- **Details:** `2026-12-23` · Chat 16 (`5a10fd2f`) · `94a7cc0` (amended) · deleted `build-places.py`.

---

### Batch 5 — Chats 17–21 (`2026-12-24`)

#### D-027 — Handoff snapshot and accidental merge into `main` *(Active lesson)*
- **What we did:** Wrote `soFarIn_nocrowd.md` as an AI handoff summary, then ran a read-only audit after map UI fixes merged.
- **Why:** Keep project context accurate — *Discussed at the time*.
- **Other option:** Skip auditing — *Discussed at the time*.
- **What broke:** `fix/map-ui-parity` branched from `feature/district-places` (`5e92605`) instead of `main`, accidentally pulling unfinished Khordha edits and scratch docs onto `main`.
- **Lesson:** Always check which parent branch you create a fix branch from. *Q:* Why did merging one fix pull in unrelated commits?
- **Details:** `2026-12-24` · Chat 17 (`8332e8d4`) · `5e92605`, `2bc6d9f` · `soFarIn_nocrowd.md` (stale later).

#### D-028 — In-place theme switch, no shadow, zoom lock *(Active)*
- **What we did:** Deleted `DistrictShadow.jsx`, removed `key={theme}` so `<CrowdMap />` switches themes in place, matched geometry/labels across themes, and locked zoom/pan bounds.
- **Why:** Stop flashes and tile reloads on toggle — *Discussed at the time*.
- **Other option:** Keep remounting the map — *Discussed at the time*.
- **What broke:** Built-in browser tool couldn't open; checked with headless Edge. Land/ocean colors darkened.
- **Lesson:** Updating styles in place avoids reloading heavy WebGL maps. *Q:* What did removing `key={theme}` stop React from doing?
- **Details:** `2026-12-24` · Chat 18 (`d96421af`) · `cba03ec` · `CrowdMap.jsx`, `App.jsx`, `index.css`.

<a id="d-029"></a>
#### D-029 — All 30 Odisha districts and real outlines *(Active)*
- **What we did:** Fixed venue merging so museums don't swallow each other, built all 30 Odisha districts, exported real simplified outlines, and added `sonepur`/`deogarh` aliases.
- **Why:** Fix empty outlines and cover Odisha — *Discussed at the time*.
- **Other option:** Keep Nominatim outlines — *Discussed at the time*.
- **What broke:** 4 districts fell back to 37-point circles; replaced from the map file. Attribution stayed off.
- **Lesson:** Check generated shapes so fallback circles don't sneak in. *Q:* Why didn't `export-boundaries.py` keep full-detail edges?
- **Details:** `2026-12-24` · Chat 19 (`9a0f40fa`) · `52a6acd`, `df12b72`, `8c4051c`, `72e6978` · 30/30 OK.

#### D-030 — First database security audit *(Active snapshot)*
- **What we did:** Ran a read-only check of `VITE_*` variables, Supabase writes, SQL rules, `.env` history, and hosting config.
- **Why:** Know what was exposed before fixing security — *Discussed at the time*.
- **Other option:** Change rules without auditing — *Discussed at the time*.
- **What broke:** Found zero SQL/RLS files in repo, 3 third-party browser keys, and browser writes on 4 tables. `.env` was never committed.
- **Lesson:** Audit permissions before locking down a live database. *Q:* Why wasn't hiding `.env` enough to protect `VITE_*` keys?
- **Details:** `2026-12-24` · Chat 20 (`9b674a4e`) · Read-only audit · `src/services/*`.

#### D-031 — Transit hubs and markets across Odisha *(Active)*
- **What we did:** Expanded place extraction to malls, markets, airports, train stations, and bus stands; protected them from merging; rebuilt all 30 Odisha districts.
- **Why:** Fill empty `Travel` and `Markets` tabs — *Discussed at the time*.
- **Other option:** Keep sights only — *Discussed at the time*.
- **What broke:** Took 36 minutes, 30/30 built; hid `"Bhaiji Hotel"` in Khordha.
- **Lesson:** Protect important transit spots before running deduplication loops. *Q:* Why set transit `popularity = 2` instead of `0`?
- **Details:** `2026-12-24` · Chat 21 (`06ef57de`) · `8fa34e9`, `25e0b22` · deleted `build-places.py`.

---

### Batch 6 — Chats 22–26 (`2026-12-24` to `2026-12-25`)

#### D-032 — Swapped landing chips, dropped "Popular" *(Replaced by [D-038](#d-038))*
- **What we did:** Changed landing chips from Goa cities to `Puri`, `Cuttack`, `Khordha`, `Ganjam`, and removed the `"Popular"` label in Minimal.
- **Why:** Highlight supported Odisha districts — *Discussed at the time*.
- **Other option:** Keep Goa preset chips — *Discussed at the time*.
- **What broke:** Dev server briefly returned 404 from CLI flags; restarted cleanly. All chips later removed.
- **Lesson:** Share one array so both themes show identical presets. *Q:* Why inspect both themes before deleting a label?
- **Details:** `2026-12-24` · Chat 22 (`36674acb`) · Replaced · `c4b963b` · `CommandPill.jsx`.

#### D-033 — First `live-alerts` function and branch cleanup *(Active)*
- **What we did:** Built `live-alerts` Edge Function (server-side NewsData key, 8s timeout, 15m retry fallback keeping old news). Tagged 6 `archive/*` branches and deleted merged branches.
- **Why:** Move NewsData off the browser and tidy git — *Discussed at the time*.
- **Other option:** Call NewsData from the browser — *Discussed at the time*.
- **What broke:** Kept the weather-code bug for later. Old key revoked: **Confirmed by me on 26 Dec**.
- **Lesson:** **Tags** let you delete old branches without losing their history. *Q:* Why backdate `fetched_at` on NewsData failure?
- **Details:** `2026-12-24` · Chat 23 (`cbf24cbc`) · `cbe782c` · `supabase/functions/live-alerts/index.ts` (`50/50`).

#### D-034 — Crowd hubs for Khordha and Cuttack *(Active)*
- **What we did:** Added 15 busy squares/junctions (`highway` type) in `overrides.json` using real map coordinates (10 Khordha, 5 Cuttack).
- **Why:** Show real traffic hubs in Travel — *Discussed at the time*.
- **Other option:** Invent coordinates for missing squares — *Discussed at the time*.
- **What broke:** `osmium` emitted closed roundabouts twice; restricted to explicit overrides. Skipped `KIIT Square` and `College Square` (no coordinates given).
- **Lesson:** Never guess coordinates; keep hand-picked places in overrides so rebuilds keep them. *Q:* Why add `--out-dir` for testing rebuilds?
- **Details:** `2026-12-25` · Chat 24 (`a3de39d6`) · `2580bc8`, `c691221` · `overrides.json`.

<a id="d-035"></a>
#### D-035 — Single-pass all-India pipeline *(Active)*
- **What we did:** Moved 120 Odisha files into `odisha/` (`git mv`), wrote `build-india.py` for `india-latest.osm.pbf`, piloted 5 districts, then built 784 in 59 minutes.
- **Why:** Cover India without hand edits — *Discussed at the time*.
- **Other option:** Merge 6 zone files — *Discussed at the time*.
- **What broke:** Type-less fuzzy matching caused false hits; fixed. Removed a personal email before pushing. 2 odd OSM entries flagged.
- **Lesson:** Check repo visibility before pushing contact info. *Q:* Why scan the whole map file once instead of per district?
- **Details:** `2026-12-25` · Chat 25 (`53aef97e`) · `df42573`, `94f5c77`, `71a089c` · `build-india.py` (`47/47`).

#### D-036 — Read-only prep for search and `All` filter *(Active)*
- **What we did:** Mapped `CommandPill`, `CategoryChips`, district collisions, and static data schema before designing search and `All`.
- **Why:** Avoid breaking the all-India branch — *Discussed at the time*.
- **Other option:** Edit UI directly without checking — *Discussed at the time*.
- **What broke:** Nothing — read-only inspection only.
- **Lesson:** Read shared code before big UI changes so nothing gets overwritten. *Q:* Why check name collisions before adding autocomplete?
- **Details:** `2026-12-25` · Chat 26 (`c550634e`) · Read-only · `CommandPill.jsx`, `districtService.js`.

---

### Batch 7 — Chats 27–31 (`2026-12-25` to `2026-12-26`)

#### D-037 — Status dots, soft glows, and "Go later" *(Active)*
- **What we did:** Replaced white-peaked heatmaps with colored dots everywhere, soft glows for ~40 top places, hubs, and selection, `"Go later"` fallback, and full names.
- **Why:** Fix white blobs and empty lists — *Discussed at the time*.
- **Other option:** Different styles above/below 400 places — *Discussed at the time*.
- **What broke:** First pass looked empty in Bengaluru Urban; showing all dots fixed it.
- **Lesson:** Overlapping bright glows turn white; cap glows and use solid dots. *Q:* Why did Bengaluru look empty on Friday 4 PM?
- **Details:** `2026-12-25` · Chat 27 (`aa606f80`) · `0d78939`, `f364075` · deleted `viridisHeatmap.js` (`40/40`).

<a id="d-038"></a>
#### D-038 — `All` filter, suggestions, and place search *(Active)*
- **What we did:** Added default `All` filter, dropped landing chips, added `index.json` district autocomplete with `districtAliases.js` (hiding 2 odd OSM entries), and added in-district place search.
- **Why:** Let users browse and find places fast — *Discussed at the time*.
- **Other option:** Hardcode a second district list — *Discussed at the time*.
- **What broke:** Nothing reported; browser-checked both themes on desktop and mobile.
- **Lesson:** Reuse `index.json` so suggestions never drift from real data files. *Q:* Why keep suggestions open on duplicate district names?
- **Details:** `2026-12-25` · Chat 28 (`9083919e`) · `bcf0139`–`578d5af`, `6b50916` · `districtSearch.js`, `placeSearch.js` (`49/49`).

#### D-039 — `holidays` function, quotas, and env leak fix *(Active)*
- **What we did:** Added `holidays` Edge Function, `guard.ts`, `quota.ts` (daily caps + cooldowns), `001_edge_cache_and_quota.sql`, and fixed `dataIndex.js` so Vite won't inline extra `VITE_*` vars.
- **Why:** Keep Gemini and Calendarific keys off the browser — *Discussed at the time*.
- **Other option:** Keep single-flight leases in v1 — *Discussed at the time*.
- **What broke:** Found stray `Rhineland-Palatinate` rows in `holidays`. Keys revoked & SQL secured: **Confirmed by me on 26 Dec**.
- **Lesson:** Daily caps and caching stop strangers from burning paid API quotas. *Q:* Why revoke `EXECUTE` on quota functions from `anon`?
- **Details:** `2026-12-25` · Chat 29 (`3d8a3d55`) · `cda602d`, `f0d7d2a` · `001_edge_cache_and_quota.sql` (`70/70`).

#### D-040 — Ignored Supabase temp folder and merged functions *(Active)*
- **What we did:** Stopped merge when untracked `supabase/.temp/` CLI files appeared; added `supabase/.temp/` to `.gitignore`, then merged Edge Functions into `main`. (Chat 31 was a cut-short audit.)
- **Why:** Keep local CLI project IDs out of git — *Discussed at the time*.
- **Other option:** Commit `.temp/` files — *Discussed at the time*.
- **What broke:** Caught before committing. Remote deploy: **Confirmed by me on 26 Dec**.
- **Lesson:** Always inspect untracked files before running `git add` on a public repo. *Q:* Why keep `supabase/.temp/` ignored even without passwords?
- **Details:** `2026-12-25` · Chats 30–31 (`39e2d0b4`, `8c4758cf`) · `dd13cff`, `3931ff3` · `.gitignore`.

---

### Batch 8 — Chats 32–35 + This Chat (`2026-12-26`)

#### D-041 — Minimal desktop polish and 1.1× landing pill *(Active)*
- **What we did:** Scaled Minimal's landing pill to 1.1× explicit `rem`, trimmed placeholders, added lift/scale to bottom `PlaceSearch`, and switched card headings to `Space Grotesk`.
- **Why:** Sharper desktop feel without changing mobile — *Discussed at the time*.
- **Other option:** Use CSS `transform: scale(1.1)` — *Discussed at the time*.
- **What broke:** Bright `#1E1E20` controls looked harsh; reverted to `#121317` with gentler hover.
- **Lesson:** Explicit sizes keep borders sharp; `scale()` can blur lines and break dropdown widths. *Q:* Why protect `--min-surface` globally?
- **Details:** `2026-12-25–26` · Chat 32 (`a49237d1`) · `c07693d`, `971f129` · 9 UI files.

#### D-042 — Read-only snapshot audit *(Active)*
- **What we did:** Produced Part 1 of a 3-part read-only inventory of git history, files, and external `osm-data` layout before cleanup.
- **Why:** Confirm what was still used — *Discussed at the time*.
- **Other option:** Guess and delete old scripts — *Discussed at the time*.
- **What broke:** Nothing — no files changed.
- **Lesson:** Inventory first, delete second. *Q:* Why check outside folders referenced by scripts?
- **Details:** `2026-12-26` · Chat 33 (`3c5717d3`) · Read-only snapshot (`main` at `3931ff3`).

#### D-043 — Deleted legacy scripts, mockups, and plan doc *(Active)*
- **What we did:** Checked references, then deleted `build-all.py`, `build-places.py`, `export-boundaries.py`, `fetch-puri.mjs`, `implementation.md`, and `setup/`. Rebuilt `dist/` and updated docs.
- **Why:** Remove dead files after all-India replaced them — *Discussed at the time*.
- **Other option:** Keep old scripts alongside `build-india.py` — *Discussed at the time*.
- **What broke:** `ARCHITECTURE.md` and `HOW_IT_WORKS.md` still hold some stale details.
- **Lesson:** Search for imports and calls before deleting any file. *Q:* Why skip deleting files that tests still read?
- **Details:** `2026-12-26` · Chat 34 (`6c0f5c95`) · `4d3e3e2` · `-782` lines (`70/70`).

#### D-044 — Seed SQL, RLS lockdown, read-only cache *(Active)*
- **What we did:** Checked DB grants, wrote `002_seed_india_districts.sql` (782) and `003_lock_down_rls.sql`, dropped browser DB inserts, and skipped hotspots when static data exists.
- **Why:** Stop strangers from wiping tables — *Discussed at the time*.
- **Other option:** Keep browser `INSERT` checks — *Discussed at the time*.
- **What broke:** Found open policies plus `TRUNCATE` (bypasses RLS) and cascades. Secured: **Confirmed by me on 26 Dec**.
- **Lesson:** **Row Level Security** fails if `TRUNCATE` or open policies stay. *Q:* Why skip `boundary_geojson` in Supabase?
- **Details:** `2026-12-26` · Chat 35 (`11846e6e`) · `fc88963`, `ebf0e05` · `002_*`, `003_*`.

#### D-045 — India-only warning and attribution revert *(Attribution part replaced by [D-047](#d-047))*
- **What we did:** Blocked non-India lookups with a yellow `"India only, buddy"` warning (`fa917ee`), then hid MapLibre's attribution (`bb43078`).
- **Why:** Friendly boundary notice; user asked to hide `(i)` — *Discussed at the time*.
- **Other option:** Red error for foreign search; keep credit visible — *Discussed at the time*.
- **What broke:** Left OpenStreetMap credit hidden (restored in D-047).
- **Lesson:** Check license rules before hiding map credits. *Q:* Why confirm foreign searches before showing the warning?
- **Details:** `2026-12-26` · Chat 35 (`11846e6e`) · `fa917ee`, `bb43078` · `districtService.js`, `CrowdMap.jsx` (`80/80`).

#### D-046 — Decision log and agent rules *(Active)*
- **What we did:** Read all 35 past chats in 8 batches, checked code and git, added `AGENTS.md`, git-ignored `private/`, and wrote this log.
- **Why:** Learn the project and track future changes — *Discussed at the time*.
- **Other option:** Rely on scattered chats — *Discussed at the time*.
- **What broke:** Committed docs only (`6fec4f4`, not pushed). Keys revoked & tested: **Confirmed by me on 26 Dec**.
- **Lesson:** Record *why* choices happened right away, without secrets. *Q:* Why add `private/` to `.gitignore` *before* writing there?
- **Details:** `2026-12-26` · This chat (`953850a8`) · `6fec4f4` · `AGENTS.md`, `docs/DECISIONS.md`, `.gitignore`.

<a id="d-047"></a>
#### D-047 — Restored visible OpenStreetMap attribution *(Active)*
- **What we did:** Undid `bb43078` so the map shows **MapLibre · © OpenStreetMap contributors · Wikidata** (expanded on desktop, compact `(i)` button on smaller screens, above phone slider).
- **Why:** Meet OpenStreetMap license rules — *Discussed at the time*.
- **Other option:** Keep attribution hidden — *Discussed at the time*.
- **What broke:** `npm test` (`80/80`) and `npm run build` passed. **Visual check confirmed by me on 26 Dec**.
- **Lesson:** Open map data requires visible credit, even in minimal dark UIs. *Q:* Why collapse it on phones?
- **Details:** `2026-12-26` · This chat (`953850a8`) · `CrowdMap.jsx`, `index.css`, `ARCHITECTURE.md`, `edgeFunctions.test.js`.

---

## Batch progress *(for resuming across chats)*

| Batch | Chats | IDs & Dates (IST) | Status | Notes |
|---|---|---|---|---|
| **Batch 1** | 1–5 | `f60791a6`, `f9788061`, `e1d533e6`, `cbf2261f`, `db9400bd` (Dec 5–12) | **Done** (`2026-12-26`) | Approved shorter style; D-005 & D-007 simplified |
| **Batch 2** | 6 *(alone)* | `cea3991e` (Dec 12–16, 952 steps + 4 artifacts) | **Done** (`2026-12-26`) | Subagents summarized via parent logs |
| **Batch 3** | 7–11 | `a310c3e3`, `33bb286c`, `cc301b26`, `e15c6471`, `4fe479aa` (Dec 16–21) | **Done** (`2026-12-26`) | Chat 11 was "run the app" only |
| **Batch 4** | 12–16 | `253c8239`, `08ac401e`, `7bf85e99`, `640351f1`, `5a10fd2f` (Dec 21–23) | **Done** (`2026-12-26`) | Subagent checks summarized via parent |
| **Batch 5** | 17–21 | `8332e8d4`, `d96421af`, `9a0f40fa`, `9b674a4e`, `06ef57de` (Dec 24) | **Done** (`2026-12-26`) | Includes Supabase audit |
| **Batch 6** | 22–26 | `36674acb`, `cbf24cbc`, `a3de39d6`, `53aef97e`, `c550634e` (Dec 24–25) | **Done** (`2026-12-26`) | Edge Functions & all-India pipeline |
| **Batch 7** | 27–31 | `aa606f80`, `9083919e`, `3d8a3d55`, `39e2d0b4`, `8c4758cf` (Dec 25–26) | **Done** (`2026-12-26`) | API key migration plan |
| **Batch 8** | 32–35 + this chat | `a49237d1`, `3c5717d3`, `6c0f5c95`, `11846e6e` + `953850a8` (Dec 26) | **Done** (`2026-12-26`) | RLS lockdown & attribution revert |

---

## Self-test answers

- **D-001:** Vite keeps imports private inside modules instead of putting Leaflet on `window`, so the older add-on couldn't find `window.L`.
- **D-002:** Only when database security rules (RLS) stop strangers from writing or reading private tables; secret AI/news keys never belong in the browser.
- **D-003:** Tests stay fast, free, repeatable, and work offline without touching real data.
- **D-004:** Before that, Screen 1 kept the map mounted forever, so React's unmount cleanup path didn't run on screen switches.
- **D-005:** You can hide labels, change road colors, and reorder layers separately — image tiles bake everything flat into one picture.
- **D-006:** Old prompts describe what you *planned*, not what actually survived later edits and fixes.
- **D-007:** `evenodd` cuts out holes (like lakes or islands) correctly instead of filling right over them.
- **D-008:** The town node only covers the small city area, not the whole district where beaches and nearby towns sit.
- **D-009:** Holiday dots and crowd scores only cover 2026–2028, so hiding other years avoids empty or misleading calendars.
- **D-010:** Re-running the download script would overwrite the raw places file and wipe hand-added spots.
- **D-011:** So people can still tap and inspect quiet spots even when the heatmap fades down at midnight.
- **D-012:** Keeping the ocean above the dark shade stops the sea from turning black, while putting lakes below the glow stops dark cutouts over hot spots.
- **D-013:** Sweeping the mouse across crowded dots won't rapidly flicker the card open and shut.
- **D-014:** Short landscape screens (`< 500px` tall) have little room, so hiding the legend frees space for the map and sheet.
- **D-015:** It confirms the fallback message works and nothing crashes when popularity data hasn't been added yet.
- **D-016:** High-DPI screens report fractional widths like `1023.33px`, slipping past `max-width: 1023px` and breaking layout.
- **D-017:** Kachchh is huge and detailed, so testing it proves the shadow won't lag on slow phones.
- **D-018:** One span truncates the name (`min-w-0`), while the status span stays fixed (`shrink-0`).
- **D-019:** An empty string matched every holiday row inside `.includes('')`, turning all holidays into hits.
- **D-020:** React tracks hooks by call order; putting a hook after an `if return` crashes when the condition flips.
- **D-021:** Both themes use native `<input type="text">` boxes, which share the same horizontal scroll bug.
- **D-022:** Windows PowerShell didn't forward `--port 5173` properly through `npm run dev`, so Vite treated `5173` as the folder path.
- **D-023:** The browser spent ~99% of the animation shrinking from `999px` to `18px` (both look totally round!), then snapped square at the end.
- **D-024:** `aria-hidden` only hides elements from screen readers, leaving buttons clickable/focusable inside.
- **D-025:** Places with more Wikipedia/Wikidata language links are usually better-known landmarks people actually visit.
- **D-026:** `git rm --cached` removes a file from git tracking while leaving your copy safely on disk.
- **D-027:** Branching a fix off another feature branch carries all of that branch's commits into the merge.
- **D-028:** Removing `key={theme}` stopped React from destroying and rebuilding the WebGL map on every theme toggle.
- **D-029:** Simplifying (`0.001°`) keeps boundary JSON files tiny and fast to load while keeping district shapes accurate.
- **D-030:** Vite copies `VITE_*` values straight into the public browser bundle, so anyone visiting the site can read them.
- **D-031:** Setting `popularity = 2` keeps real transit hubs visible in rankings and prevents them from sinking to the bottom.
- **D-032:** Checking both themes avoids leaving dead CSS classes, mismatched spacing, or orphaned `aria-labelledby` links.
- **D-033:** Backdating `fetched_at` to `now - 2h 45m` triggers a retry in 15 minutes instead of waiting 3 full hours.
- **D-034:** `--out-dir` writes test rebuilds into a temp folder so you can diff them without touching live data files.
- **D-035:** Scanning once keeps every district in one pass instead of re-reading a 1.6 GB file hundreds of times.
- **D-036:** Two different states can share the same district name, so autocomplete must track state + district together.
- **D-037:** Bengaluru Urban had zero `popularity: 1` sights, and the Friday weekend boost pushed moderate spots above the calm cutoff.
- **D-038:** Keeping the list open avoids silently loading the wrong state when two districts share the same name.
- **D-039:** Only server Edge Functions (`service_role`) should consume quota; otherwise strangers could drain it directly.
- **D-040:** Those temp files hold local Supabase project/organization IDs and noisy CLI state that don't belong in a public repo.
- **D-041:** Other components (`PlacesPanel`, `HotspotCard`, `DateTimePicker`) share `--min-surface`, so changing it globally alters them too.
- **D-042:** Scripts can read or write files outside the repo (like `D:\Projects\osm-data`), which a repo-only check misses.
- **D-043:** Deleting a file that tests still load breaks `npm test` right away.
- **D-044:** `boundary_geojson` already ships as fast static files, so leaving it out of Supabase saved ~9.8 MB.
- **D-045:** A second lightweight lookup distinguishes real foreign places (yellow warning) from typos or gibberish (not-found error).
- **D-046:** Confirming `.gitignore` first guarantees private notes can never accidentally slip into a public commit.
- **D-047:** Collapsing to a compact `(i)` button saves scarce screen space on narrow phones while keeping credit accessible.
