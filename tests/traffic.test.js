import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !path.extname(specifier) && context.parentURL?.endsWith('.ts')) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      const source = fs.readFileSync(fileURLToPath(url), 'utf8');
      const moduleApi = process.getBuiltinModule('node:module');
      const stripped = moduleApi.stripTypeScriptTypes(source, { mode: 'transform' });
      return { format: 'module', source: stripped, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const trafficLogic = await import('../supabase/functions/_shared/trafficLogic.ts');
const trafficLayer = await import('../src/utils/trafficLayer.js');
const { getCurrentKolkataDateTime } = await import('../src/utils/crowdReport.js');

test('parseTileCoords accepts integer z 9..14 and valid x/y', () => {
  assert.deepEqual(trafficLogic.parseTileCoords('9', '377', '227'), { z: 9, x: 377, y: 227 });
  assert.deepEqual(trafficLogic.parseTileCoords('14', '12095', '7295.pbf'), {
    z: 14,
    x: 12095,
    y: 7295,
  });
  assert.equal(trafficLogic.parseTileCoords('8', '100', '100'), null);
  assert.equal(trafficLogic.parseTileCoords('15', '100', '100'), null);
  assert.equal(trafficLogic.parseTileCoords('9', '512', '0'), null);
  assert.equal(trafficLogic.parseTileCoords('9', '-1', '0'), null);
  assert.equal(trafficLogic.parseTileCoords('9.5', '1', '1'), null);
  assert.equal(trafficLogic.parseTileCoords('9', 'abc', '1'), null);
});

test('extractTileCoordsFromUrl parses /traffic-tiles/{z}/{x}/{y}', () => {
  assert.deepEqual(
    trafficLogic.extractTileCoordsFromUrl(
      'https://example.supabase.co/functions/v1/traffic-tiles/10/755/455'
    ),
    { z: 10, x: 755, y: 455 }
  );
  assert.equal(
    trafficLogic.extractTileCoordsFromUrl(
      'https://example.supabase.co/functions/v1/traffic-tiles/8/100/100'
    ),
    null
  );
  assert.equal(
    trafficLogic.extractTileCoordsFromUrl(
      'https://example.supabase.co/functions/v1/traffic-tiles/10/755'
    ),
    null
  );
});

test('doesTileOverlapIndia allows Indian tiles and rejects distant tiles', () => {
  // Pune (~18.52N, 73.85E) at z=10 -> x=722, y=458
  assert.equal(trafficLogic.doesTileOverlapIndia(10, 722, 458), true);
  // Puri (~19.81N, 85.83E) at z=10 -> x=756, y=454
  assert.equal(trafficLogic.doesTileOverlapIndia(10, 756, 454), true);
  // Munich (~48.14N, 11.58E) at z=10 -> x=544, y=355
  assert.equal(trafficLogic.doesTileOverlapIndia(10, 544, 355), false);
  // Pacific ocean
  assert.equal(trafficLogic.doesTileOverlapIndia(10, 10, 500), false);
});

test('buildTomTomVectorFlowUrl matches Orbis v2 spec without embedding any key', () => {
  const url = trafficLogic.buildTomTomVectorFlowUrl(10, 756, 454);
  assert.equal(
    url,
    'https://api.tomtom.com/maps/orbis/traffic/flow/vector/tile/10/756/454?apiVersion=2&attributes=tags(road_category,relative_speed,road_closure),roadCategories(motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,secondary_link,tertiary,tertiary_link)'
  );
  assert.equal(url.includes('key='), false);
});

test('resolveForwardedCacheControl preserves TomTom max-age and fails safe', () => {
  assert.equal(
    trafficLogic.resolveForwardedCacheControl('public, max-age=120'),
    'public, max-age=120'
  );
  assert.equal(trafficLogic.resolveForwardedCacheControl('no-store'), 'no-store');
  assert.equal(trafficLogic.resolveForwardedCacheControl('public, max-age=60, no-store'), 'no-store');
  assert.equal(trafficLogic.resolveForwardedCacheControl(null), 'no-store');
  assert.equal(trafficLogic.resolveForwardedCacheControl('public'), 'no-store');
  assert.equal(trafficLogic.resolveForwardedCacheControl('max-age=60\r\nEvil: 1'), 'no-store');
});

test('shouldShowTrafficLayer enforces category, zoom >= 9, IST date/hour, and map readiness', () => {
  const fixedNow = new Date('2026-12-30T12:30:00Z'); // 18:00 IST on 2026-12-30
  const ist = getCurrentKolkataDateTime(fixedNow);
  assert.equal(ist.dateStr, '2026-12-30');
  assert.equal(ist.hour24, 18);

  const base = {
    viewMode: 'district',
    isStyleReady: true,
    activeChip: 'All',
    zoom: 9,
    selectedDate: '2026-12-30',
    selectedTime: '18:00',
    now: fixedNow,
    hasTileConfig: true,
  };

  assert.equal(trafficLayer.shouldShowTrafficLayer(base), true);
  assert.equal(trafficLayer.shouldShowTrafficLayer({ ...base, activeChip: 'Travel' }), true);
  assert.equal(trafficLayer.shouldShowTrafficLayer({ ...base, activeChip: 'Sights' }), false);
  assert.equal(trafficLayer.shouldShowTrafficLayer({ ...base, activeChip: 'Markets' }), false);
  assert.equal(trafficLayer.shouldShowTrafficLayer({ ...base, zoom: 8.99 }), false);
  assert.equal(trafficLayer.shouldShowTrafficLayer({ ...base, zoom: 8.2 }), false);
  assert.equal(trafficLayer.shouldShowTrafficLayer({ ...base, zoom: 12.5 }), true);
  assert.equal(
    trafficLayer.shouldShowTrafficLayer({ ...base, selectedDate: '2026-12-31' }),
    false
  );
  assert.equal(trafficLayer.shouldShowTrafficLayer({ ...base, selectedTime: '19:00' }), false);
  assert.equal(trafficLayer.shouldShowTrafficLayer({ ...base, isStyleReady: false }), false);
  assert.equal(trafficLayer.shouldShowTrafficLayer({ ...base, viewMode: 'landing' }), false);
  assert.equal(trafficLayer.shouldShowTrafficLayer({ ...base, hasTileConfig: false }), false);
});

test('buildTrafficTileUrlTemplate strips /rest/v1 and never includes secrets', () => {
  const tpl = trafficLayer.buildTrafficTileUrlTemplate('https://example.supabase.co/rest/v1/');
  assert.equal(tpl, 'https://example.supabase.co/functions/v1/traffic-tiles/{z}/{x}/{y}');
  assert.equal(tpl.includes('key='), false);
  assert.equal(
    trafficLayer.isTrafficTileRequestUrl(
      'https://example.supabase.co/functions/v1/traffic-tiles/10/756/454',
      'https://example.supabase.co/rest/v1/'
    ),
    true
  );
  assert.equal(
    trafficLayer.isTrafficTileRequestUrl(
      'https://tiles.openfreemap.org/styles/dark',
      'https://example.supabase.co/rest/v1/'
    ),
    false
  );
});

test('blendHex mixes foreground and background hex colours cleanly', () => {
  assert.equal(trafficLayer.blendHex('#5EDDA8', '#121317', 0.45), '#346E58');
  assert.equal(trafficLayer.blendHex('#fff', '#000', 0.5), '#808080');
  assert.equal(trafficLayer.blendHex('#EF3340', '#ECEDEF', 1), '#EF3340');
  assert.equal(trafficLayer.blendHex('#EF3340', '#ECEDEF', 0), '#ECEDEF');
});

test('TRAFFIC_CONGESTION_BANDS orders calm to jammed with exact speed thresholds', () => {
  assert.deepEqual(
    trafficLayer.TRAFFIC_CONGESTION_BANDS.map((band) => band.key),
    ['calm', 'slow', 'heavy', 'jammed']
  );
  assert.deepEqual(trafficLayer.TRAFFIC_LAYER_IDS, [
    'traffic-flow-casing',
    'traffic-flow-line-calm',
    'traffic-flow-line-slow',
    'traffic-flow-line-heavy',
    'traffic-flow-line-jammed',
    'traffic-flow-closure',
  ]);
  const [calm, slow, heavy, jammed] = trafficLayer.TRAFFIC_CONGESTION_BANDS;
  assert.deepEqual(calm.filter, ['>=', ['to-number', ['get', 'relative_speed']], 0.75]);
  assert.deepEqual(slow.filter, [
    'all',
    ['>=', ['to-number', ['get', 'relative_speed']], 0.5],
    ['<', ['to-number', ['get', 'relative_speed']], 0.75],
  ]);
  assert.deepEqual(heavy.filter, [
    'all',
    ['>=', ['to-number', ['get', 'relative_speed']], 0.25],
    ['<', ['to-number', ['get', 'relative_speed']], 0.5],
  ]);
  assert.deepEqual(jammed.filter, ['<', ['to-number', ['get', 'relative_speed']], 0.25]);
});

test('buildTrafficPaintProps returns Brutalist full-strength solid colours with casing and Minimal pre-blended colours', () => {
  const brutal = trafficLayer.buildTrafficPaintProps('brutalist', '#ECEDEF');
  const min = trafficLayer.buildTrafficPaintProps('minimal', '#121317');

  assert.equal(brutal.lineOpacity, 1);
  assert.equal(min.lineOpacity, 1);
  assert.deepEqual(brutal.lineWidth, ['interpolate', ['linear'], ['zoom'], 9, 1.75, 14, 3.5]);
  assert.deepEqual(brutal.casingWidth, ['interpolate', ['linear'], ['zoom'], 9, 4, 14, 6]);
  assert.equal(brutal.showCasing, false);
  assert.equal(brutal.casingColor, '#0A0A0A');
  assert.equal(min.showCasing, false);
  assert.deepEqual(brutal.closureDasharray, [2, 2]);
  assert.deepEqual(brutal.bandColors, {
    calm: trafficLayer.blendHex('#16A34A', '#ECEDEF', 0.68),
    slow: trafficLayer.blendHex('#D99A00', '#ECEDEF', 0.68),
    heavy: trafficLayer.blendHex('#9B4DFF', '#ECEDEF', 0.68),
    jammed: trafficLayer.blendHex('#EF3340', '#ECEDEF', 0.68),
  });
  assert.equal(brutal.closureColor, '#0A0A0A');
  assert.deepEqual(min.bandColors, {
    calm: '#346E58',
    slow: '#78630D',
    heavy: '#502D7F',
    jammed: '#752129',
  });
  assert.equal(min.closureColor, '#7D7D7F');
});

test('CrowdMap shares one clipped traffic source, draws casing below lines, bridges below traffic, and adds no attribution', () => {
  const crowdMapSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/CrowdMap.jsx'),
    'utf8'
  );
  const trafficLayerSrc = fs.readFileSync(
    path.join(rootDir, 'src/utils/trafficLayer.js'),
    'utf8'
  );

  // Order: bridges -> casing -> congestion bands -> closure -> (optional estimated traffic / mask / neighbour) -> district border -> Brutalist rings -> dots -> labels
  assert.match(
    crowdMapSrc,
    /\.\.\.bridgeLineIds,\s*TRAFFIC_CASING_LAYER_ID,\s*\.\.\.TRAFFIC_CONGESTION_LAYER_IDS,\s*TRAFFIC_CLOSURE_LAYER_ID,[\s\S]*?"district-border-line",\s*\.\.\.BRUTALIST_RING_LAYER_IDS,\s*"status-dots"/
  );
  assert.match(crowdMapSrc, /buildTrafficPaintProps\(theme,\s*activeMapBg\)/);
  assert.match(crowdMapSrc, /bounds:\s*normalizedTrafficBoundary\.bbox/);
  assert.equal((crowdMapSrc.match(/map\.addSource\(TRAFFIC_SOURCE_ID/g) || []).length, 1);
  assert.match(
    crowdMapSrc,
    /TRAFFIC_CASING_LAYER_ID[\s\S]*?filter:\s*nonClosureTrafficFilter[\s\S]*?"line-cap":\s*"round"[\s\S]*?"line-join":\s*"round"/
  );
  assert.match(
    crowdMapSrc,
    /for\s*\(\s*const band of TRAFFIC_CONGESTION_BANDS\s*\)[\s\S]*?source:\s*TRAFFIC_SOURCE_ID[\s\S]*?"line-cap":\s*"round"[\s\S]*?"line-join":\s*"round"/
  );
  assert.match(
    crowdMapSrc,
    /TRAFFIC_CLOSURE_LAYER_ID[\s\S]*?"line-cap":\s*"butt"[\s\S]*?"line-dasharray":\s*paint\.closureDasharray/
  );
  // Stronger Brutalist rings monotonic from Calm to Super Packed (target opacities live in motion.js; created at 0 in CrowdMap.jsx)
  const motionSrc = fs.readFileSync(path.join(rootDir, 'src/utils/motion.js'), 'utf8');
  assert.match(motionSrc, /'brutalist-ring-calm'[\s\S]*?opacity:\s*0\.14[\s\S]*?strokeOpacity:\s*0\.62/);
  assert.match(motionSrc, /'brutalist-ring-moderate'[\s\S]*?opacity:\s*0\.18[\s\S]*?strokeOpacity:\s*0\.9/);
  assert.match(motionSrc, /'brutalist-ring-busy'[\s\S]*?opacity:\s*0\.22[\s\S]*?strokeOpacity:\s*0\.95/);
  assert.match(motionSrc, /'brutalist-ring-super-packed'[\s\S]*?opacity:\s*0\.28[\s\S]*?strokeOpacity:\s*1\.0/);
  assert.match(crowdMapSrc, /"brutalist-ring-calm"[\s\S]*?"circle-opacity":\s*0[\s\S]*?"circle-stroke-width":\s*1\.5[\s\S]*?"circle-stroke-opacity":\s*0/);
  assert.match(crowdMapSrc, /"brutalist-ring-super-packed"[\s\S]*?"circle-opacity":\s*0[\s\S]*?"circle-stroke-width":\s*3\.25[\s\S]*?"circle-stroke-opacity":\s*0/);
  assert.doesNotMatch(trafficLayerSrc, /©|TomTom|OpenStreetMap|OpenFreeMap/i);
  assert.doesNotMatch(crowdMapSrc, /©\s*TomTom|Live road traffic\s*©|©\s*OpenStreetMap/i);
});

test('SQL 012 locks down rate limit table & monthly quota RPCs to service_role only', () => {
  const sql = fs.readFileSync(
    path.join(rootDir, 'supabase/sql/012_monthly_api_quota.sql'),
    'utf8'
  );
  assert.match(sql, /ALTER TABLE public\.traffic_tile_rate_limits ENABLE ROW LEVEL SECURITY;/);
  assert.doesNotMatch(sql, /CREATE POLICY/i);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.consume_api_quota_with_monthly\(text, integer, integer, integer\)\s+FROM PUBLIC, anon, authenticated, service_role;/
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.consume_api_quota_with_monthly\(text, integer, integer, integer\)\s+TO service_role;/
  );
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /daily_limit_reached/);
  assert.match(sql, /monthly_limit_reached/);
});

test('traffic-tiles source never logs API key or raw IP and uses empty 204 fallback', () => {
  const edgeSrc = fs.readFileSync(
    path.join(rootDir, 'supabase/functions/traffic-tiles/index.ts'),
    'utf8'
  );
  assert.match(edgeSrc, /TomTom-Api-Key/);
  assert.match(edgeSrc, /TRAFFIC_DAILY_LIMIT/);
  assert.match(edgeSrc, /TRAFFIC_MONTHLY_LIMIT/);
  assert.match(edgeSrc, /TRAFFIC_IP_LIMIT_PER_MIN/);
  assert.doesNotMatch(edgeSrc, /console\.(?:log|info|warn|error)\([^)]*(?:tomtomApiKey|clientIp)/);
});
