import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const supabaseStubUrl =
  'data:text/javascript,export%20let%20supabase%20=%20null;export%20function%20__setSupabase(v){supabase=v;}';
const serviceUrl = pathToFileURL(
  path.resolve(__dirname, '../src/services/crowdReportService.js')
).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './supabaseClient.js') {
      return { url: supabaseStubUrl, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { __setSupabase } = await import(supabaseStubUrl);
const { requestUserLocation, submitCrowdReport } = await import(serviceUrl);
const { REPORT_MESSAGES } = await import('../src/utils/crowdReport.js');

const SAMPLE_PAYLOAD = {
  district_id: '11111111-2222-4333-8444-555555555555',
  place_key: '20.25230,85.81348',
  reported_level: 1,
  predicted_score: 48,
  predicted_level: 'Moderate',
  rules_version: 'v1',
  rain_mm: null,
  temp_c: null,
  holiday_name: null,
  event_id: null,
  device_id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
  user_lat: 20.2523,
  user_lng: 85.81348,
};

test('submitCrowdReport invokes submit-report with exact payload and 12000ms timeout', async () => {
  const calls = [];
  __setSupabase({
    functions: {
      async invoke(fnName, options) {
        calls.push({ fnName, options });
        return { data: { ok: true, id: 'row-1' }, error: null };
      },
    },
  });

  const res = await submitCrowdReport(SAMPLE_PAYLOAD);
  assert.deepEqual(res, { status: 'saved', message: REPORT_MESSAGES.saved });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].fnName, 'submit-report');
  assert.equal(calls[0].options.timeout, 12000);
  assert.deepEqual(calls[0].options.body, SAMPLE_PAYLOAD);
});

test('submitCrowdReport maps 403, 429, 400, 500, unexpected body, null client, and throws cleanly', async () => {
  __setSupabase(null);
  assert.deepEqual(await submitCrowdReport(SAMPLE_PAYLOAD), {
    status: 'error',
    message: REPORT_MESSAGES.error,
  });

  const cases = [
    { error: { context: { status: 403 } }, expected: { status: 'too_far', message: REPORT_MESSAGES.too_far } },
    { error: { context: { status: 429 } }, expected: { status: 'rate_limited', message: REPORT_MESSAGES.rate_limited } },
    { error: { context: { status: 400 } }, expected: { status: 'error', message: REPORT_MESSAGES.error } },
    { error: { context: { status: 500 } }, expected: { status: 'error', message: REPORT_MESSAGES.error } },
    { error: { status: 403 }, expected: { status: 'too_far', message: REPORT_MESSAGES.too_far } },
  ];

  for (const c of cases) {
    __setSupabase({
      functions: {
        async invoke() {
          return { data: null, error: c.error };
        },
      },
    });
    assert.deepEqual(await submitCrowdReport(SAMPLE_PAYLOAD), c.expected);
  }

  __setSupabase({
    functions: {
      async invoke() {
        return { data: { ok: false }, error: null };
      },
    },
  });
  assert.deepEqual(await submitCrowdReport(SAMPLE_PAYLOAD), {
    status: 'error',
    message: REPORT_MESSAGES.error,
  });

  __setSupabase({
    functions: {
      async invoke() {
        throw new Error('network down');
      },
    },
  });
  assert.deepEqual(await submitCrowdReport(SAMPLE_PAYLOAD), {
    status: 'error',
    message: REPORT_MESSAGES.error,
  });
});

test('requestUserLocation enables high accuracy, sets timeout, and rejects cached fixes older than 60s', async () => {
  const originalNavigator = globalThis.navigator;
  let capturedOptions = null;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      geolocation: {
        getCurrentPosition(success, _err, options) {
          capturedOptions = options;
          success({ coords: { latitude: 20.2523, longitude: 85.8135 } });
        },
      },
    },
  });
  try {
    const loc = await requestUserLocation();
    assert.deepEqual(loc, { ok: true, lat: 20.2523, lng: 85.8135 });
    assert.equal(capturedOptions?.enableHighAccuracy, true);
    assert.ok(Number.isFinite(capturedOptions?.timeout) && capturedOptions.timeout > 0);
    assert.ok(
      Number.isFinite(capturedOptions?.maximumAge) && capturedOptions.maximumAge <= 60000
    );
  } finally {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: originalNavigator,
    });
  }
});

test('crowdReportService contains no secret keys, direct DB writes, or coordinate logging', () => {
  const src = fs.readFileSync(
    path.resolve(__dirname, '../src/services/crowdReportService.js'),
    'utf8'
  );
  assert.doesNotMatch(src, /REPORT_SALT|SITE_URL|sb_secret_/);
  assert.doesNotMatch(src, /\.from\(/);
  assert.doesNotMatch(src, /console\./);
});
