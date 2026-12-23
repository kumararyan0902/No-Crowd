# Implementation Plan: Standalone District Places Fetch Script

Project: `/d/Projects/mark6_no_crowd/`

## Strict Rules
- Do not decide or assume anything. If something is unclear or differs from this prompt, STOP and ask the user.
- Do not modify any existing file. Do not touch `src`, the UI, scoring, Supabase, or `package.json`.
- Do not install packages.
- Do not change the query, server list, or output format.
- Do not commit, push, or merge.

## Steps

### Step 0: Plan
- Write `implementation.md` in the project root listing the steps below.
- WAIT for user approval before proceeding to Step 1.

### Step 1: Checks (report results, then continue only if all pass)
- Run: `node --version` (must be 18 or higher)
- Run: `git status` (must be clean, ignoring `implementation.md`)
- Run: `git branch --show-current` (must be `main`)
- If any check fails, STOP and tell the user.

### Step 2: Branch
- Run: `git checkout -b feature/district-places`

### Step 3: Create `scripts/fetch-places.mjs`
Create `scripts/fetch-places.mjs` with the exact content provided by the user:

```js
import { mkdir, writeFile } from "node:fs/promises";

const district = process.argv[2] ?? "Puri";
const servers = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

const query = `
[out:json][timeout:60];
area["name:en"="Odisha"]["admin_level"="4"]->.state;
rel(area.state)["admin_level"="5"]["name:en"="${district}"];
map_to_area->.d;
(
  nwr(area.d)["tourism"~"attraction|museum|zoo|viewpoint"];
  nwr(area.d)["natural"="beach"];
  nwr(area.d)["amenity"="place_of_worship"]["wikidata"];
  nwr(area.d)["amenity"="marketplace"];
);
out center tags;`;

let success = false;

for (const url of servers) {
  try {
    console.log(`Trying ${url}`);
    const res = await fetch(url, {
      method: "POST",
      headers: { "User-Agent": "NoCrowd-student-project" },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(90000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { elements, remark } = await res.json();
    if (remark) throw new Error(remark);
    if (elements.length === 0) throw new Error("0 results");

    const places = elements
      .filter((e) => e.tags?.name)
      .map((e) => ({
        name: e.tags["name:en"] ?? e.tags.name,
        type: e.tags.tourism ?? e.tags.natural ?? e.tags.amenity,
        lat: e.lat ?? e.center.lat,
        lon: e.lon ?? e.center.lon,
        wikidata: e.tags.wikidata ?? null,
      }));

    console.table(places, ["name", "type"]);
    console.log(`${places.length} named places, ${elements.length - places.length} unnamed skipped`);
    await mkdir("scripts/output", { recursive: true });
    await writeFile(`scripts/output/places-${district}.json`, JSON.stringify(places, null, 2));
    success = true;
    break;
  } catch (err) {
    console.log(`${url} failed: ${err.message}`);
  }
}

if (!success) process.exitCode = 1;
```

### Step 4: Run
- From the project root, run once: `node scripts/fetch-places.mjs Puri`
- Do not retry in a loop. Do not run other districts.

### Step 5: Report, Then Stop
Provide:
1. The full terminal output, unedited
2. The contents of `scripts/output/places-Puri.json`, if it was created
3. The list of files created
- If it failed, do NOT fix or change anything. Just show the error.
