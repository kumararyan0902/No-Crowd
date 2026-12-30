import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './supabaseClient') {
      return {
        url: 'data:text/javascript,export const supabase = null;',
        shortCircuit: true,
      };
    }
    if (
      (specifier.startsWith('../utils/') || specifier.startsWith('./')) &&
      !specifier.endsWith('.js')
    ) {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  createNominatimSearcher,
  findDistrictByOutline,
  NOMINATIM_NETWORK_ERROR_MESSAGE,
  NOMINATIM_NO_RESULT_MESSAGE,
} = await import('../src/services/nominatimSearch.js');
const { OUTSIDE_INDIA_MESSAGE } = await import('../src/services/districtService.js');

const square = (s, w, n, e) => ({
  type: 'Polygon',
  coordinates: [
    [
      [w, s],
      [e, s],
      [e, n],
      [w, n],
      [w, s],
    ],
  ],
});

const testIndex = {
  districts: {
    'odisha/puri': {
      state: 'Odisha',
      district: 'Puri',
      stateSlug: 'odisha',
      districtSlug: 'puri',
      bbox: [19.5, 85.2, 20.1, 86.2],
      hasBoundary: true,
    },
    'maharashtra/mumbai-suburban': {
      state: 'Maharashtra',
      district: 'Mumbai Suburban',
      stateSlug: 'maharashtra',
      districtSlug: 'mumbai-suburban',
      bbox: [19.0, 72.7, 19.3, 73.0],
      hasBoundary: true,
    },
  },
};

const loadBoundary = async (state, district) => {
  if (district === 'Puri') return [square(19.5, 85.2, 20.1, 86.2)];
  if (district === 'Mumbai Suburban') return [square(19.0, 72.7, 19.3, 73.0)];
  return null;
};

test('findDistrictByOutline assigns district by bbox + polygon test, ignoring wrong returned district names', async () => {
  const hit = await findDistrictByOutline(19.1582, 72.8904, testIndex, loadBoundary);
  assert.equal(hit?.districtKey, 'maharashtra/mumbai-suburban');
  assert.equal(await findDistrictByOutline(48.137, 11.576, testIndex, loadBoundary), null);
});

test('createNominatimSearcher enforces 1 req/s throttle, caches results, detects outside India, errors, empty, and multiple districts', async () => {
  const calls = [];
  const waits = [];
  let clock = 1000;
  const mockFetch = async (url) => {
    calls.push(url);
    assert.match(url, /format=jsonv2/);
    assert.match(url, /addressdetails=1/);
    assert.match(url, /limit=5/);
    const q = new URL(url).searchParams.get('q');
    if (q === 'Munich') {
      return {
        ok: true,
        json: async () => [{ name: 'Munich', lat: '48.137', lon: '11.576', address: { country_code: 'de' } }],
      };
    }
    if (q === 'Film City Mumbai') {
      return {
        ok: true,
        json: async () => [
          {
            name: 'Film City',
            lat: '19.1582',
            lon: '72.8904',
            address: { country_code: 'in', state_district: 'WRONG DISTRICT NAME' },
          },
        ],
      };
    }
    if (q === 'Multi') {
      return {
        ok: true,
        json: async () => [
          { name: 'Place A', lat: '19.8', lon: '85.8', address: { country_code: 'in' } },
          { name: 'Place B', lat: '19.15', lon: '72.89', address: { country_code: 'in' } },
        ],
      };
    }
    if (q === 'FailNet') {
      throw new Error('offline');
    }
    return { ok: true, json: async () => [] };
  };

  const searcher = createNominatimSearcher({
    fetchImpl: mockFetch,
    nowImpl: () => clock,
    waitImpl: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
    loadBoundary,
    minIntervalMs: 1000,
  });

  const munich = await searcher.search('Munich', testIndex);
  assert.equal(munich.status, 'outside_india');
  assert.equal(munich.message, OUTSIDE_INDIA_MESSAGE);

  // Cached hit makes no second fetch and no wait
  const munich2 = await searcher.search('  munich ', testIndex);
  assert.equal(munich2.status, 'outside_india');
  assert.equal(calls.length, 1);

  // Second distinct call immediately triggers throttle wait (~1000 ms)
  const film = await searcher.search('Film City Mumbai', testIndex);
  assert.equal(waits.length, 1);
  assert.equal(waits[0], 1000);
  assert.equal(film.status, 'resolved');
  assert.equal(film.result.districtKey, 'maharashtra/mumbai-suburban');

  // Multiple districts returned as choices
  const multi = await searcher.search('Multi', testIndex);
  assert.equal(multi.status, 'multiple');
  assert.equal(multi.candidates.length, 2);

  // Empty & network failure messages
  const empty = await searcher.search('zxqvbnm12345', testIndex);
  assert.equal(empty.status, 'empty');
  assert.equal(empty.message, NOMINATIM_NO_RESULT_MESSAGE);

  const err = await searcher.search('FailNet', testIndex);
  assert.equal(err.status, 'error');
  assert.equal(err.message, NOMINATIM_NETWORK_ERROR_MESSAGE);
});
