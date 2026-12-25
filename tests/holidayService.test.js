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
const holidayServicePath = path.resolve(__dirname, '../src/services/holidayService.js');
const holidayServiceUrl = pathToFileURL(holidayServicePath).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './supabaseClient') {
      return { url: supabaseStubUrl, shortCircuit: true };
    }
    if (specifier === '../utils/dateTimeHelpers') {
      return {
        url: pathToFileURL(path.resolve(__dirname, '../src/utils/dateTimeHelpers.js')).href,
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

const { __setSupabase } = await import(supabaseStubUrl);
const { getStateHolidays } = await import(holidayServiceUrl);

test('getStateHolidays invokes holidays with only state_name and year and 12000ms timeout', async () => {
  const calls = [];
  const serverRows = [
    {
      state_name: 'Odisha',
      year: 2026,
      holiday_date: '2026-07-16',
      holiday_name: 'Ratha Yatra',
      affected_districts: ['Puri'],
      affected_categories: ['temple', 'sight', 'market', 'transit'],
      crowd_boost: 55,
    },
  ];

  __setSupabase({
    functions: {
      async invoke(fnName, options) {
        calls.push({ fnName, options });
        return { data: serverRows, error: null };
      },
    },
  });

  const result = await getStateHolidays(' Odisha ', 2026);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].fnName, 'holidays');
  assert.deepEqual(Object.keys(calls[0].options.body).sort(), ['state_name', 'year']);
  assert.deepEqual(calls[0].options.body, { state_name: 'Odisha', year: 2026 });
  assert.equal(calls[0].options.timeout, 12000);
  assert.deepEqual(result, serverRows);
});

test('getStateHolidays returns [] without invoking for null supabase, empty state, or out-of-range year', async () => {
  let invokeCount = 0;
  const stub = {
    functions: {
      async invoke() {
        invokeCount += 1;
        return { data: [], error: null };
      },
    },
  };

  __setSupabase(null);
  assert.deepEqual(await getStateHolidays('Odisha', 2026), []);

  __setSupabase(stub);
  assert.deepEqual(await getStateHolidays('', 2026), []);
  assert.deepEqual(await getStateHolidays('   ', 2026), []);
  assert.deepEqual(await getStateHolidays(null, 2026), []);
  assert.deepEqual(await getStateHolidays('Odisha', 2025), []);
  assert.deepEqual(await getStateHolidays('Odisha', 2029), []);
  assert.deepEqual(await getStateHolidays('Odisha', 2026.5), []);
  assert.deepEqual(await getStateHolidays('Odisha', 'not-a-year'), []);
  assert.equal(invokeCount, 0);
});

test('getStateHolidays returns [] and never throws on function error, non-array body, or rejection', async () => {
  __setSupabase({
    functions: {
      async invoke() {
        return { data: null, error: new Error('Function failed') };
      },
    },
  });
  assert.deepEqual(await getStateHolidays('Odisha', 2026), []);

  __setSupabase({
    functions: {
      async invoke() {
        return { data: { error: 'bad' }, error: null };
      },
    },
  });
  assert.deepEqual(await getStateHolidays('Odisha', 2026), []);

  __setSupabase({
    functions: {
      async invoke() {
        throw new Error('Network down');
      },
    },
  });
  assert.deepEqual(await getStateHolidays('Odisha', 2026), []);
});

test('getStateHolidays aborts real supabase-js invoke after 12000ms and returns []', async (t) => {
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

  const pending = getStateHolidays('Odisha', 2026);
  await fetchStarted;

  assert.equal(capturedUrl, 'https://example.supabase.co/functions/v1/holidays');
  assert.deepEqual(capturedBody, { state_name: 'Odisha', year: 2026 });
  assert.equal(aborted, false);

  t.mock.timers.tick(11999);
  await Promise.resolve();
  assert.equal(aborted, false);

  t.mock.timers.tick(1);
  const result = await pending;
  assert.equal(aborted, true);
  assert.deepEqual(result, []);
});

test('holidayService contains no client secret keys, upstream URLs, or direct holidays table access', () => {
  const source = fs.readFileSync(holidayServicePath, 'utf8');
  assert.doesNotMatch(source, /VITE_CALENDARIFIC_API_KEY/);
  assert.doesNotMatch(source, /VITE_GEMINI_API_KEY/);
  assert.doesNotMatch(source, /calendarific\.com/i);
  assert.doesNotMatch(source, /generativelanguage\.googleapis\.com/i);
  assert.doesNotMatch(source, /\.from\(\s*['"]holidays['"]\s*\)/);
});
