// Regenerates supabase/sql/002_seed_india_districts.sql from public/data/index.json
// and public/data/boundaries/ (782 clean Indian districts, no boundary_geojson, no keys).
// Usage: node scripts/generate-district-seed.mjs
import fs from 'node:fs';
import path from 'node:path';

const idx = JSON.parse(fs.readFileSync('public/data/index.json', 'utf8'));
const hidden = new Set([
  'kerala/alamkode-grama-panchayath-malappuram',
  'uttar-pradesh/security-men-path-way',
]);

function ringAreaAbs(ring) {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[j];
    const [x2, y2] = ring[i];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area) / 2;
}

function ringCentroid(ring) {
  let crossSum = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[j];
    const [x2, y2] = ring[i];
    const f = x1 * y2 - x2 * y1;
    crossSum += f;
    cx += (x1 + x2) * f;
    cy += (y1 + y2) * f;
  }
  if (Math.abs(crossSum) > 1e-10) {
    return { lng: cx / (3 * crossSum), lat: cy / (3 * crossSum) };
  }
  let minLat = 90;
  let maxLat = -90;
  let minLng = 180;
  let maxLng = -180;
  for (const [lng, lat] of ring) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  return { lng: (minLng + maxLng) / 2, lat: (minLat + maxLat) / 2 };
}

function computeCenter(geom) {
  const outerRings = [];
  if (geom.type === 'Polygon' && Array.isArray(geom.coordinates?.[0])) {
    outerRings.push(geom.coordinates[0]);
  } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    for (const poly of geom.coordinates) {
      if (Array.isArray(poly?.[0])) outerRings.push(poly[0]);
    }
  }
  if (outerRings.length === 0) throw new Error('No outer ring');
  let best = outerRings[0];
  let bestArea = ringAreaAbs(best);
  for (let i = 1; i < outerRings.length; i++) {
    const a = ringAreaAbs(outerRings[i]);
    if (a > bestArea) {
      bestArea = a;
      best = outerRings[i];
    }
  }
  const c = ringCentroid(best);
  if (!Number.isFinite(c.lat) || !Number.isFinite(c.lng)) {
    throw new Error('Non-finite centroid');
  }
  return { lat: Number(c.lat.toFixed(5)), lng: Number(c.lng.toFixed(5)) };
}

function sqlStr(s) {
  return `'${String(s).replace(/'/g, "''")}'`;
}

function normKey(s) {
  return String(s || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[–—]/g, '-')
    .toLowerCase()
    .trim()
    .replace(/&/g, ' and ')
    .replace(/^district\s+|\s+district$/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normStateKey(s) {
  const aliases = {
    orissa: 'odisha',
    uttaranchal: 'uttarakhand',
    pondicherry: 'puducherry',
    'daman-and-diu': 'dadra-and-nagar-haveli-and-daman-and-diu',
    'dadra-and-nagar-haveli': 'dadra-and-nagar-haveli-and-daman-and-diu',
    'andaman-and-nicobar': 'andaman-and-nicobar-islands',
    'national-capital-territory-of-delhi': 'delhi',
    'new-delhi': 'delhi',
  };
  const k = String(s || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[–—]/g, '-')
    .toLowerCase()
    .trim()
    .replace(/&/g, ' and ')
    .replace(/^(?:nct of|union territory of|state of)\s+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return aliases[k] || k;
}

const rows = [];
const seenExact = new Set();
const seenNorm = new Set();
const keyMismatches = [];
const outOfBounds = [];

for (const [key, entry] of Object.entries(idx.districts).sort(([a], [b]) => a.localeCompare(b))) {
  if (hidden.has(key)) continue;
  const bPath = path.join('public/data/boundaries', entry.stateSlug, `${entry.districtSlug}.json`);
  const arr = JSON.parse(fs.readFileSync(bPath, 'utf8'));
  const geom = arr?.[0];
  if (!geom) throw new Error(`Missing geometry for ${key}`);
  const { lat, lng } = computeCenter(geom);
  if (lat < 6 || lat > 38 || lng < 68 || lng > 98) {
    outOfBounds.push({ key, lat, lng });
  }
  const sKey = normStateKey(entry.state);
  const dKey = normKey(entry.district);
  if (sKey !== entry.stateSlug || dKey !== entry.districtSlug) {
    keyMismatches.push({ key, sKey, stateSlug: entry.stateSlug, dKey, districtSlug: entry.districtSlug });
  }
  const exactKey = `${entry.district}||${entry.state}`;
  const nKey = `${sKey}/${dKey}`;
  if (seenExact.has(exactKey)) throw new Error(`Dup exact: ${exactKey}`);
  if (seenNorm.has(nKey)) throw new Error(`Dup norm: ${nKey}`);
  seenExact.add(exactKey);
  seenNorm.add(nKey);
  rows.push({
    district_name: entry.district,
    state_name: entry.state,
    lat,
    lng,
    state_key: sKey,
    district_key: dKey,
  });
}

if (rows.length !== 782) throw new Error(`Expected 782 rows, got ${rows.length}`);
if (outOfBounds.length > 0) throw new Error(`Out of India bounds: ${JSON.stringify(outOfBounds)}`);
if (keyMismatches.length > 0) throw new Error(`Key mismatches: ${JSON.stringify(keyMismatches)}`);

const valueLines = rows
  .map(
    (r) =>
      `  (${sqlStr(r.district_name)}, ${sqlStr(r.state_name)}, ${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}, ${sqlStr(r.state_key)}, ${sqlStr(r.district_key)})`
  )
  .join(',\n');

const sql = `-- 002_seed_india_districts.sql
-- Generated deterministically from public/data/index.json + public/data/boundaries/.
-- Run the ENTIRE file at once in Supabase SQL Editor (so pg_temp._seed_report persists
-- past COMMIT to the final SELECT).
--
-- Scope & safety:
--   - Inserts 782 clean Indian districts across all 36 states/UTs.
--   - Excludes the 2 HIDDEN_DISTRICT_KEYS from src/data/districtAliases.js:
--       * kerala/alamkode-grama-panchayath-malappuram
--       * uttar-pradesh/security-men-path-way
--   - Omits boundary_geojson (nullable per Step 0 snapshot; static files serve all 782).
--   - Computes (center_lat, center_lng) as the largest outer ring shoelace centroid.
--   - Skips any district already matching normalized (state_key, district_key).
--   - NEVER updates or deletes existing rows; NEVER changes existing UUIDs.
--   - Safe to run twice (2nd run reports inserted_count = 0, skipped_existing_count = 782).
--   - Last statement AFTER COMMIT returns ONE JSON seed_report with near-duplicate warnings.

DROP TABLE IF EXISTS pg_temp._seed_report;

BEGIN;

-- Serialize accidental concurrent executions of this seed script.
SELECT pg_advisory_xact_lock(784002);

-- 1. Snapshot pre-existing rows BEFORE inserting so the near-duplicate report compares
--    strictly against rows that existed prior to this run.
CREATE TEMP TABLE _pre_seed_districts ON COMMIT DROP AS
WITH raw_pre AS (
  SELECT
    id,
    district_name,
    state_name,
    center_lat,
    center_lng,
    trim(both '-' from regexp_replace(
      regexp_replace(
        regexp_replace(
          btrim(lower(translate(state_name, 'üÜöÖäÄéÉèÈáÁàÀíÍìÌóÓòÒúÚùÙñÑçÇ–—', 'uUoOaAeEeEaAaAiIiIoOoOuUuUnNcC--'))),
          '&', ' and ', 'g'
        ),
        '^(nct of|union territory of|state of)\\s+', ''
      ),
      '[^a-z0-9]+', '-', 'g'
    )) AS raw_state_key,
    trim(both '-' from regexp_replace(
      regexp_replace(
        regexp_replace(
          btrim(lower(translate(district_name, 'üÜöÖäÄéÉèÈáÁàÀíÍìÌóÓòÒúÚùÙñÑçÇ–—', 'uUoOaAeEeEaAaAiIiIoOoOuUuUnNcC--'))),
          '&', ' and ', 'g'
        ),
        '^district\\s+|\\s+district$', '', 'g'
      ),
      '[^a-z0-9]+', '-', 'g'
    )) AS district_key
  FROM public.districts
)
SELECT
  id,
  district_name,
  state_name,
  center_lat,
  center_lng,
  CASE raw_state_key
    WHEN 'orissa' THEN 'odisha'
    WHEN 'uttaranchal' THEN 'uttarakhand'
    WHEN 'pondicherry' THEN 'puducherry'
    WHEN 'daman-and-diu' THEN 'dadra-and-nagar-haveli-and-daman-and-diu'
    WHEN 'dadra-and-nagar-haveli' THEN 'dadra-and-nagar-haveli-and-daman-and-diu'
    WHEN 'andaman-and-nicobar' THEN 'andaman-and-nicobar-islands'
    WHEN 'national-capital-territory-of-delhi' THEN 'delhi'
    WHEN 'new-delhi' THEN 'delhi'
    ELSE raw_state_key
  END AS state_key,
  district_key
FROM raw_pre;

-- 2. Stage all 782 clean Indian districts (boundary_geojson omitted -> NULL).
CREATE TEMP TABLE _seed_districts (
  district_name text NOT NULL,
  state_name    text NOT NULL,
  center_lat    double precision NOT NULL,
  center_lng    double precision NOT NULL,
  state_key     text NOT NULL,
  district_key  text NOT NULL
) ON COMMIT DROP;

INSERT INTO _seed_districts (district_name, state_name, center_lat, center_lng, state_key, district_key)
VALUES
${valueLines};

-- 3. Insert ONLY missing districts. Existing rows and UUIDs are never touched.
CREATE TEMP TABLE _inserted_districts (
  id            uuid NOT NULL,
  district_name text NOT NULL,
  state_name    text NOT NULL
) ON COMMIT DROP;

WITH ins AS (
  INSERT INTO public.districts (district_name, state_name, center_lat, center_lng)
  SELECT s.district_name, s.state_name, s.center_lat, s.center_lng
  FROM _seed_districts s
  WHERE NOT EXISTS (
    SELECT 1
    FROM _pre_seed_districts e
    WHERE e.state_key = s.state_key
      AND e.district_key = s.district_key
  )
  ON CONFLICT (district_name, state_name) DO NOTHING
  RETURNING id, district_name, state_name
)
INSERT INTO _inserted_districts (id, district_name, state_name)
SELECT id, district_name, state_name FROM ins;

-- 4. Store the single JSON report in a session-scoped temp table (ON COMMIT PRESERVE ROWS)
--    so the SELECT AFTER COMMIT is the final statement shown by Supabase SQL Editor.
CREATE TEMP TABLE _seed_report (
  seed_report jsonb NOT NULL
) ON COMMIT PRESERVE ROWS;

WITH alias_pairs (old_key, new_key) AS (
  VALUES
    ('aurangabad', 'chhatrapati-sambhajinagar'),
    ('osmanabad', 'dharashiv'),
    ('allahabad', 'prayagraj'),
    ('faizabad', 'ayodhya'),
    ('hoshangabad', 'narmadapuram'),
    ('sonepur', 'subarnapur'),
    ('deogarh', 'debagarh'),
    ('bangalore-urban', 'bengaluru-urban'),
    ('bangalore-rural', 'bengaluru-rural'),
    ('gurgaon', 'gurugram'),
    ('belgaum', 'belagavi'),
    ('mysore', 'mysuru'),
    ('mangalore', 'mangaluru'),
    ('gulbarga', 'kalaburagi'),
    ('bellary', 'ballari'),
    ('bijapur', 'vijayapura'),
    ('shimoga', 'shivamogga'),
    ('tumkur', 'tumakuru'),
    ('trivandrum', 'thiruvananthapuram'),
    ('cochin', 'ernakulam'),
    ('calicut', 'kozhikode'),
    ('baroda', 'vadodara'),
    ('benares', 'varanasi'),
    ('madras', 'chennai'),
    ('calcutta', 'kolkata'),
    ('panjim', 'north-goa')
),
near_dups AS (
  SELECT
    e.id AS existing_id,
    e.district_name AS existing_district,
    e.state_name AS existing_state,
    s.district_name AS seed_district,
    s.state_name AS seed_state,
    round((
      2 * 6371 * asin(least(1.0, sqrt(
        power(sin(radians(s.center_lat - e.center_lat) / 2), 2) +
        cos(radians(e.center_lat)) * cos(radians(s.center_lat)) *
        power(sin(radians(s.center_lng - e.center_lng) / 2), 2)
      )))
    )::numeric, 1) AS distance_km,
    CASE
      WHEN EXISTS (
        SELECT 1 FROM alias_pairs ap
        WHERE (e.district_key = ap.old_key AND s.district_key = ap.new_key)
           OR (e.district_key = ap.new_key AND s.district_key = ap.old_key)
      ) THEN 'known_rename_alias'
      WHEN e.state_key = s.state_key
       AND (e.district_key LIKE '%' || s.district_key || '%' OR s.district_key LIKE '%' || e.district_key || '%')
        THEN 'same_state_substring'
      ELSE 'nearby_within_25km'
    END AS match_reason
  FROM _pre_seed_districts e
  JOIN _seed_districts s
    ON e.district_key <> s.district_key
   AND (
     (e.state_key = s.state_key AND EXISTS (
       SELECT 1 FROM alias_pairs ap
       WHERE (e.district_key = ap.old_key AND s.district_key = ap.new_key)
          OR (e.district_key = ap.new_key AND s.district_key = ap.old_key)
     ))
     OR (e.state_key = s.state_key AND (
       e.district_key LIKE '%' || s.district_key || '%'
       OR s.district_key LIKE '%' || e.district_key || '%'
     ))
     OR (
       (e.state_key = s.state_key OR e.state_key = '' OR e.state_key = 'india')
       AND abs(s.center_lat - e.center_lat) <= 0.3
       AND abs(s.center_lng - e.center_lng) <= 0.3
       AND (
         2 * 6371 * asin(least(1.0, sqrt(
           power(sin(radians(s.center_lat - e.center_lat) / 2), 2) +
           cos(radians(e.center_lat)) * cos(radians(s.center_lat)) *
           power(sin(radians(s.center_lng - e.center_lng) / 2), 2)
         )))
       ) <= 25
     )
   )
)
INSERT INTO _seed_report (seed_report)
SELECT jsonb_build_object(
  'seed_row_count', (SELECT count(*) FROM _seed_districts),
  'pre_existing_count', (SELECT count(*) FROM _pre_seed_districts),
  'inserted_count', (SELECT count(*) FROM _inserted_districts),
  'skipped_existing_count', (SELECT count(*) FROM _seed_districts) - (SELECT count(*) FROM _inserted_districts),
  'total_after', (SELECT count(*) FROM public.districts),
  'existing_ids_preserved', NOT EXISTS (
    SELECT 1
    FROM _pre_seed_districts e
    WHERE NOT EXISTS (
      SELECT 1 FROM public.districts d
      WHERE d.id = e.id
        AND d.district_name = e.district_name
        AND d.state_name = e.state_name
    )
  ),
  'near_duplicate_warnings', COALESCE((
    SELECT jsonb_agg(to_jsonb(nd) ORDER BY nd.match_reason, nd.existing_state, nd.existing_district)
    FROM near_dups nd
  ), '[]'::jsonb),
  'inserted_ids', COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object('id', id, 'district_name', district_name, 'state_name', state_name)
      ORDER BY state_name, district_name
    )
    FROM _inserted_districts
  ), '[]'::jsonb)
);

COMMIT;

-- Final statement AFTER COMMIT so Supabase SQL Editor displays the full seed report.
SELECT seed_report FROM pg_temp._seed_report;
`;

fs.writeFileSync('supabase/sql/002_seed_india_districts.sql', sql, 'utf8');
console.log(
  JSON.stringify(
    {
      wrote: 'supabase/sql/002_seed_india_districts.sql',
      rowCount: rows.length,
      bytes: Buffer.byteLength(sql, 'utf8'),
      sampleFirst3: rows.slice(0, 3),
      sampleLast3: rows.slice(-3),
      sampleUnicode: rows.filter((r) => /[^A-Za-z0-9 .&()'-]/.test(r.district_name)),
      samplePuriKhordha: rows.filter((r) => r.state_key === 'odisha' && (r.district_key === 'puri' || r.district_key === 'khordha')),
    },
    null,
    2
  )
);
