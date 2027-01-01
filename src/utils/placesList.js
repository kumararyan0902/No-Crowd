const LEVEL_RANK = {
  'Super Packed': 3,
  Busy: 2,
  Moderate: 1,
  Calm: 0,
};

/**
 * Filters places by the selected category (All, Sights, Markets, Travel)
 * and sorts by highest current level first, then name A to Z.
 * No limit on row count.
 */
export function buildPlacesList(timeScoredHotspots = [], activeChip = 'All') {
  const list = Array.isArray(timeScoredHotspots) ? timeScoredHotspots : [];
  const filtered =
    !activeChip || activeChip === 'All'
      ? list
      : list.filter((p) => p?.category === activeChip || p?.group === activeChip);

  return filtered.slice().sort((a, b) => {
    const rankA = LEVEL_RANK[a?.level] ?? -1;
    const rankB = LEVEL_RANK[b?.level] ?? -1;
    if (rankB !== rankA) return rankB - rankA;
    const nameA = String(a?.place_name || a?.name || '');
    const nameB = String(b?.place_name || b?.name || '');
    return nameA.localeCompare(nameB);
  });
}
