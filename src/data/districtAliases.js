/**
 * Alias terms mapped to canonical state/district keys present in public/data/index.json.
 * No district list is duplicated here; display names and states come strictly from index.json.
 */
export const DISTRICT_ALIASES = {
  bhubaneswar: ['odisha/khordha'],
  bbsr: ['odisha/khordha'],
  bangalore: ['karnataka/bengaluru-urban'],
  panjim: ['goa/north-goa'],
  guwahati: ['assam/kamrup-metropolitan'],
  bombay: ['maharashtra/mumbai-city', 'maharashtra/mumbai-suburban'],
  sonepur: ['odisha/subarnapur'],
  deogarh: ['odisha/debagarh'],
};

/**
 * Malformed OSM boundary entries in public/data/index.json hidden from district suggestions.
 */
export const HIDDEN_DISTRICT_KEYS = new Set([
  'kerala/alamkode-grama-panchayath-malappuram',
  'uttar-pradesh/security-men-path-way',
]);
