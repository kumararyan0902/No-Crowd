export const ROAD_LEVEL_OPTIONS = [
  { value: 'off', label: 'Off' },
  { value: 'primary', label: 'Primary' },
  { value: 'secondary', label: 'Secondary' },
  { value: 'tertiary', label: 'Tertiary' },
  { value: 'all', label: 'All' },
];

const PRIMARY_CLASSES = [
  'major',
  'motorway',
  'motorway_link',
  'trunk',
  'trunk_link',
  'primary',
  'primary_link',
];

const SECONDARY_CLASSES = [...PRIMARY_CLASSES, 'secondary', 'secondary_link'];
const TERTIARY_CLASSES = [...SECONDARY_CLASSES, 'tertiary', 'tertiary_link'];

export function getAllowedRoadClasses(roadLevel) {
  switch (roadLevel) {
    case 'primary':
      return PRIMARY_CLASSES;
    case 'secondary':
      return SECONDARY_CLASSES;
    case 'tertiary':
      return TERTIARY_CLASSES;
    case 'all':
      return null; // null = allow all road classes
    case 'off':
    default:
      return [];
  }
}

export function buildRoadLevelFilter(roadLevel) {
  const allowed = getAllowedRoadClasses(roadLevel);
  if (allowed === null) return null;
  if (allowed.length === 0) return ['==', ['get', 'roadLevel'], '__none__'];
  return [
    'any',
    ['in', ['get', 'roadLevel'], ['literal', allowed]],
    ['in', ['get', 'roadClass'], ['literal', allowed]],
  ];
}

/**
 * Combines a layer's base filter with the active roadLevel filter using AND.
 */
export function buildRoadFilter(baseFilter, roadLevel) {
  const levelFilter = buildRoadLevelFilter(roadLevel);
  if (!levelFilter) return baseFilter;
  if (!baseFilter) return levelFilter;
  return ['all', baseFilter, levelFilter];
}

export function isRoadVisibleAtLevel(roadClassOrLevel, roadLevel) {
  const allowed = getAllowedRoadClasses(roadLevel);
  if (allowed === null) return true;
  if (allowed.length === 0) return false;
  return allowed.includes(String(roadClassOrLevel || '').toLowerCase());
}
