import test from 'node:test';
import assert from 'node:assert/strict';
import { restoreSavedSuggestion } from '../src/utils/suggestionRestore.js';
import { getStateDistrictKey } from '../src/utils/dateTimeHelpers.js';

const SAMPLE_INDEX = {
  districts: {
    'odisha/khordha': {
      state: 'Odisha',
      district: 'Khordha',
      centroid: [20.2, 85.8],
      bbox: [19.8, 85.0, 20.5, 86.1],
    },
  },
};

test('restoreSavedSuggestion calls loadDistrictPipeline with (district, date, options) and opens modal', async () => {
  let pipelineArgs = null;
  let restoredDraft = null;
  let modalOpened = false;
  let cleared = false;

  const saved = {
    draft: { type: 'missing_place', title: 'New Park', category: 'Sights', details: 'Nice park' },
    district: { state_name: 'Odisha', district_name: 'Khordha', id: null },
    pickedPoint: { lat: 20.296, lng: 85.825 },
    view: 'district',
  };

  const result = await restoreSavedSuggestion({
    saved,
    dataIndex: SAMPLE_INDEX,
    selectedDate: '2026-12-25',
    getStateDistrictKey,
    loadDistrictPipeline: async (...args) => {
      pipelineArgs = args;
    },
    onRestoreDraft: (d) => {
      restoredDraft = d;
    },
    onOpenModal: () => {
      modalOpened = true;
    },
    onClearDraft: () => {
      cleared = true;
    },
  });

  assert.equal(result.restored, true);
  assert.equal(pipelineArgs.length, 3);
  assert.equal(pipelineArgs[0].state_name, 'Odisha');
  assert.equal(pipelineArgs[0].district_name, 'Khordha');
  assert.equal(pipelineArgs[1], '2026-12-25');
  assert.deepEqual(pipelineArgs[2], { isProvisional: true, dataIndex: SAMPLE_INDEX });
  assert.equal(restoredDraft.title, 'New Park');
  assert.equal(restoredDraft.lat, 20.296);
  assert.equal(restoredDraft.lng, 85.825);
  assert.equal(modalOpened, true);
  assert.equal(cleared, false);
});

test('restoreSavedSuggestion does not open modal on pipeline failure and clears draft', async () => {
  let modalOpened = false;
  let cleared = false;
  let loggedMsg = '';

  const saved = {
    draft: { type: 'missing_place', title: 'Secret Draft', details: 'Do not log me' },
    district: { state_name: 'Odisha', district_name: 'Khordha', id: null },
    pickedPoint: null,
  };

  const result = await restoreSavedSuggestion({
    saved,
    dataIndex: SAMPLE_INDEX,
    selectedDate: '2026-12-25',
    getStateDistrictKey,
    loadDistrictPipeline: async () => {
      throw new Error('boom');
    },
    onOpenModal: () => {
      modalOpened = true;
    },
    onClearDraft: () => {
      cleared = true;
    },
    onError: (msg) => {
      loggedMsg = msg;
    },
  });

  assert.equal(result.restored, false);
  assert.equal(result.reason, 'pipeline_failed');
  assert.equal(modalOpened, false);
  assert.equal(cleared, true);
  assert.ok(loggedMsg.length > 0);
  assert.doesNotMatch(loggedMsg, /Secret Draft/);
});

test('restoreSavedSuggestion clears invalid or missing-district drafts without opening modal', async () => {
  let cleared = false;
  let modalOpened = false;
  const r1 = await restoreSavedSuggestion({
    saved: { draft: null, district: null },
    dataIndex: SAMPLE_INDEX,
    selectedDate: '2026-12-25',
    getStateDistrictKey,
    loadDistrictPipeline: async () => {},
    onOpenModal: () => {
      modalOpened = true;
    },
    onClearDraft: () => {
      cleared = true;
    },
  });
  assert.equal(r1.restored, false);
  assert.equal(r1.reason, 'invalid');
  assert.equal(cleared, true);
  assert.equal(modalOpened, false);
});

test('restoreSavedSuggestion matches districts by BOTH state and district', async () => {
  const index = {
    districts: {
      'bihar/aurangabad': { state: 'Bihar', district: 'Aurangabad', centroid: [24.7, 84.4], bbox: [24.4, 84.0, 25.1, 84.7] },
      'maharashtra/aurangabad': { state: 'Maharashtra', district: 'Aurangabad', centroid: [19.8, 75.3], bbox: [19.5, 74.9, 20.5, 76.0] },
    },
  };
  let pickedDistrict = null;
  const res = await restoreSavedSuggestion({
    saved: {
      draft: { type: 'missing_place', title: 'Bibi Ka Maqbara' },
      district: { state_name: 'Maharashtra', district_name: 'Aurangabad', id: null },
      pickedPoint: { lat: 19.901, lng: 75.32 },
    },
    dataIndex: index,
    selectedDate: '2026-12-25',
    getStateDistrictKey,
    loadDistrictPipeline: async (district) => {
      pickedDistrict = district;
    },
    onOpenModal: () => {},
    onClearDraft: () => {},
  });
  assert.equal(res.restored, true);
  assert.equal(pickedDistrict.state_name, 'Maharashtra');
  assert.equal(pickedDistrict.district_name, 'Aurangabad');
});
