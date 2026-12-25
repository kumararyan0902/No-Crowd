import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const supabaseStubUrl =
  'data:text/javascript,export%20let%20supabase%20=%20null;export%20function%20__setSupabase(v){supabase=v;}';
const liveAlertsPath = path.resolve(__dirname, '../src/services/liveAlertsService.js');
const liveAlertsUrl = pathToFileURL(liveAlertsPath).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './supabaseClient') {
      return { url: supabaseStubUrl, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { __setSupabase } = await import(supabaseStubUrl);
const { getLiveAlerts } = await import(liveAlertsUrl);

const SAMPLE_UUID = '11111111-2222-3333-4444-555555555555';

test('getLiveAlerts invokes live-alerts with only district_id and 8000ms timeout', async () => {
  const calls = [];
  const serverRow = {
    district_id: SAMPLE_UUID,
    fetched_at: '2026-12-24T12:00:00.000Z',
    weather_severity: 'moderate',
    weather_summary: 'Light Rain / Wet Roads',
    news_headlines: [{ title: 'Traffic diversion near station' }],
  };

  __setSupabase({
    functions: {
      async invoke(fnName, options) {
        calls.push({ fnName, options });
        return { data: serverRow, error: null };
      },
    },
  });

  const result = await getLiveAlerts({
    id: SAMPLE_UUID,
    district_name: 'Puri',
    center_lat: 19.8135,
    center_lng: 85.8312,
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].fnName, 'live-alerts');
  assert.deepEqual(Object.keys(calls[0].options.body), ['district_id']);
  assert.equal(calls[0].options.body.district_id, SAMPLE_UUID);
  assert.equal(calls[0].options.timeout, 8000);
  assert.deepEqual(result, serverRow);
});

test('getLiveAlerts returns null without invoking for null supabase, missing id, or local-* id', async () => {
  let invokeCount = 0;
  const stub = {
    functions: {
      async invoke() {
        invokeCount += 1;
        return { data: {}, error: null };
      },
    },
  };

  __setSupabase(null);
  assert.equal(await getLiveAlerts({ id: SAMPLE_UUID }), null);

  __setSupabase(stub);
  assert.equal(await getLiveAlerts(null), null);
  assert.equal(await getLiveAlerts({ district_name: 'Puri' }), null);
  assert.equal(await getLiveAlerts({ id: 'local-puri', district_name: 'Puri' }), null);
  assert.equal(invokeCount, 0);
});

test('getLiveAlerts returns null and never throws on function error, empty body, or rejection', async () => {
  __setSupabase({
    functions: {
      async invoke() {
        return { data: null, error: new Error('Function failed') };
      },
    },
  });
  assert.equal(await getLiveAlerts({ id: SAMPLE_UUID }), null);

  __setSupabase({
    functions: {
      async invoke() {
        return { data: null, error: null };
      },
    },
  });
  assert.equal(await getLiveAlerts({ id: SAMPLE_UUID }), null);

  __setSupabase({
    functions: {
      async invoke() {
        throw new Error('Network down');
      },
    },
  });
  assert.equal(await getLiveAlerts({ id: SAMPLE_UUID }), null);
});

test('getLiveAlerts aborts real supabase-js invoke after 8000ms and returns null', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  let capturedUrl = '';
  let capturedBody = null;
  let aborted = false;
  let resolveFetchStarted;
  const fetchStarted = new Promise((resolve) => {
    resolveFetchStarted = resolve;
  });

  const client = createClient('https://example.supabase.co', 'sb_publishable_test', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch(url, init) {
        capturedUrl = String(url);
        capturedBody = JSON.parse(String(init?.body || '{}'));
        resolveFetchStarted();
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => {
              aborted = true;
              const abortErr = new Error('The operation was aborted.');
              abortErr.name = 'AbortError';
              reject(abortErr);
            },
            { once: true }
          );
        });
      },
    },
  });

  __setSupabase(client);

  const pending = getLiveAlerts({ id: SAMPLE_UUID, district_name: 'Puri' });
  await fetchStarted;

  assert.equal(capturedUrl, 'https://example.supabase.co/functions/v1/live-alerts');
  assert.deepEqual(capturedBody, { district_id: SAMPLE_UUID });
  assert.equal(aborted, false);

  t.mock.timers.tick(7999);
  await Promise.resolve();
  assert.equal(aborted, false);

  t.mock.timers.tick(1);
  const result = await pending;
  assert.equal(aborted, true);
  assert.equal(result, null);
});

test('liveAlertsService contains no client NewsData key, upstream URLs, or direct live_alerts access', () => {
  const source = fs.readFileSync(liveAlertsPath, 'utf8');
  assert.doesNotMatch(source, /VITE_NEWSDATA_API_KEY/);
  assert.doesNotMatch(source, /newsdata\.io/i);
  assert.doesNotMatch(source, /open-meteo\.com/i);
  assert.doesNotMatch(source, /\.from\(\s*['"]live_alerts['"]\s*\)/);
});
