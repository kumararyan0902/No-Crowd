import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

function mapPredictedRank(level) {
  switch (level) {
    case 'Calm':
      return 0;
    case 'Moderate':
      return 1;
    case 'Busy':
    case 'Super Packed':
      return 2;
    default:
      return null;
  }
}

// JS mirror of the aggregation queries in supabase/sql/010_accuracy_report.sql
function aggregateAccuracy(rows, groupByDistrict = true) {
  const buckets = new Map();
  for (const r of rows) {
    const rank = mapPredictedRank(r.predicted_level);
    if (rank === null || ![0, 1, 2].includes(r.reported_level)) continue;
    const key = groupByDistrict ? `${r.rules_version}||${r.district_id}` : r.rules_version;
    if (!buckets.has(key)) {
      buckets.set(key, {
        rules_version: r.rules_version,
        ...(groupByDistrict ? { district_id: r.district_id } : {}),
        report_count: 0,
        exact_matches: 0,
        two_level_misses: 0,
        one_level_misses: 0,
        super_packed_count: 0,
      });
    }
    const b = buckets.get(key);
    b.report_count++;
    const diff = Math.abs(rank - r.reported_level);
    if (diff === 0) b.exact_matches++;
    else if (diff === 1) b.one_level_misses++;
    else if (diff === 2) b.two_level_misses++;
    if (r.predicted_level === 'Super Packed') b.super_packed_count++;
  }
  return [...buckets.values()].map((b) => ({
    ...b,
    exact_match_pct:
      b.report_count > 0 ? Number(((100 * b.exact_matches) / b.report_count).toFixed(2)) : null,
    two_level_miss_pct:
      b.report_count > 0 ? Number(((100 * b.two_level_misses) / b.report_count).toFixed(2)) : null,
  }));
}

test('010_accuracy_report.sql is strictly read-only and encodes the approved Phase 8 mapping', () => {
  const sql = fs.readFileSync(path.join(repoRoot, 'supabase/sql/010_accuracy_report.sql'), 'utf8');
  const codeOnly = sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

  // Strictly read-only: zero DDL/DML/privilege statements
  assert.doesNotMatch(
    codeOnly,
    /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT|REVOKE|MERGE)\b/i
  );
  assert.doesNotMatch(sql, /sb_secret_|sb_publishable_|eyJ[A-Za-z0-9_-]{10,}/);

  // Approved mapping and grouping
  assert.match(codeOnly, /WHEN 'Calm' THEN 0/);
  assert.match(codeOnly, /WHEN 'Moderate' THEN 1/);
  assert.match(codeOnly, /WHEN 'Busy' THEN 2/);
  assert.match(codeOnly, /WHEN 'Super Packed' THEN 2/);
  assert.match(codeOnly, /ABS\(predicted_rank - reported_level\) = 2/);
  assert.match(codeOnly, /GROUP BY rules_version, state_name, district_name, district_id/);
  assert.match(codeOnly, /GROUP BY rules_version/);
  assert.match(codeOnly, /NULLIF\(COUNT\(\*\), 0\)/);
});

test('accuracy aggregation logic handles Super Packed=Busy, two-level misses both ways, grouping, and empty sets', () => {
  assert.deepEqual(aggregateAccuracy([]), []);

  const sample = [
    // v1, district A: 1 exact, 1 two-level miss (Calm vs Busy)
    { rules_version: 'v1', district_id: 'A', predicted_level: 'Calm', reported_level: 0 },
    { rules_version: 'v1', district_id: 'A', predicted_level: 'Calm', reported_level: 2 },
    // v2, district A: Super Packed vs Busy (exact!), Super Packed vs Calm (two-level miss!), Moderate vs Busy (1-level miss)
    { rules_version: 'v2', district_id: 'A', predicted_level: 'Super Packed', reported_level: 2 },
    { rules_version: 'v2', district_id: 'A', predicted_level: 'Super Packed', reported_level: 0 },
    { rules_version: 'v2', district_id: 'A', predicted_level: 'Moderate', reported_level: 2 },
    // v3, district B: Busy vs Calm (two-level miss!), Moderate vs Moderate (exact!)
    { rules_version: 'v3', district_id: 'B', predicted_level: 'Busy', reported_level: 0 },
    { rules_version: 'v3', district_id: 'B', predicted_level: 'Moderate', reported_level: 1 },
    // Ignored invalid row
    { rules_version: 'v3', district_id: 'B', predicted_level: 'Unknown', reported_level: 1 },
  ];

  const byDist = aggregateAccuracy(sample, true);
  assert.equal(byDist.length, 3);

  const v1A = byDist.find((r) => r.rules_version === 'v1' && r.district_id === 'A');
  assert.deepEqual(v1A, {
    rules_version: 'v1',
    district_id: 'A',
    report_count: 2,
    exact_matches: 1,
    two_level_misses: 1,
    one_level_misses: 0,
    super_packed_count: 0,
    exact_match_pct: 50,
    two_level_miss_pct: 50,
  });

  const v2A = byDist.find((r) => r.rules_version === 'v2' && r.district_id === 'A');
  assert.deepEqual(v2A, {
    rules_version: 'v2',
    district_id: 'A',
    report_count: 3,
    exact_matches: 1,
    two_level_misses: 1,
    one_level_misses: 1,
    super_packed_count: 2,
    exact_match_pct: 33.33,
    two_level_miss_pct: 33.33,
  });

  const v3B = byDist.find((r) => r.rules_version === 'v3' && r.district_id === 'B');
  assert.deepEqual(v3B, {
    rules_version: 'v3',
    district_id: 'B',
    report_count: 2,
    exact_matches: 1,
    two_level_misses: 1,
    one_level_misses: 0,
    super_packed_count: 0,
    exact_match_pct: 50,
    two_level_miss_pct: 50,
  });
});
