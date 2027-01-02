import { isPointInGeoJson } from './geoHelpers.js';

/**
 * Pure map camera and neighbour-hover helpers shared by CrowdMap and tests.
 */

export const NEIGHBOUR_SLIDE_DURATION_MS = 800;

export function getFitPadding(width) {
  return width >= 1024
    ? { top: 90, right: 300, bottom: 70, left: 40 }
    : { top: 170, right: 16, bottom: 120, left: 16 };
}

/**
 * Screen offset [dx, dy] that places a geographic center in the middle of the
 * visible map area (after accounting for top bar and desktop side panel).
 */
export function getVisibleCenterOffset(width) {
  const p = getFitPadding(width);
  return [(p.left - p.right) / 2, (p.top - p.bottom) / 2];
}

/**
 * Returns [lng, lat] midpoint of [[west, south], [east, north]] bounds.
 */
export function getBoundsMidpoint(bboxBounds) {
  if (!Array.isArray(bboxBounds) || bboxBounds.length !== 2) return null;
  const [[west, south], [east, north]] = bboxBounds;
  if (
    !Number.isFinite(west) ||
    !Number.isFinite(south) ||
    !Number.isFinite(east) ||
    !Number.isFinite(north)
  ) {
    return null;
  }
  return [(west + east) / 2, (south + north) / 2];
}

/**
 * Straight-line distance flight duration for search navigation:
 * - reduced motion: 0 ms (instant)
 * - 50 km or less: unchanged (1200 ms)
 * - farther than 50 km: clamp(2000 + km * 3, 2500, 4500) ms
 */
export function getSearchFlightDurationMs(distanceKm, reducedMotion = false) {
  if (reducedMotion) return 0;
  if (!Number.isFinite(distanceKm) || distanceKm <= 50) return 1200;
  return Math.min(4500, Math.max(2500, Math.round(2000 + distanceKm * 3)));
}

/**
 * Flight options for search navigation (> 50 km uses curve 1.42 and essential: false).
 */
export function getSearchFlightOptions(distanceKm, reducedMotion = false) {
  const duration = getSearchFlightDurationMs(distanceKm, reducedMotion);
  if (reducedMotion || !Number.isFinite(distanceKm) || distanceKm <= 50) {
    return { duration, essential: true };
  }
  return { duration, curve: 1.42, essential: false };
}

export function getNeighbourSlideDurationMs(reducedMotion = false) {
  return reducedMotion ? 0 : NEIGHBOUR_SLIDE_DURATION_MS;
}

/**
 * Restores pre-Phase-3 panning limit: 25% buffer around the active district's
 * fit-camera visible bounds so edge spots stay reachable without drifting away.
 */
export function computeSafeMaxBounds(fitVisible) {
  const west = fitVisible.getWest();
  const east = fitVisible.getEast();
  const south = fitVisible.getSouth();
  const north = fitVisible.getNorth();
  const spanLng = Math.max(east - west, 0.01);
  const spanLat = Math.max(north - south, 0.01);
  const padLng = spanLng * 0.25;
  const padLat = spanLat * 0.25;
  return [
    [Math.max(-180, west - padLng), Math.max(-85, south - padLat)],
    [Math.min(180, east + padLng), Math.min(85, north + padLat)],
  ];
}

/**
 * Clears all feature-state hover flags on the neighbour GeoJSON source and
 * resets the tracked hovered district key ref.
 */
export function clearNeighbourHoverState(map, hoveredRef, sourceId = 'neighbour-source') {
  if (hoveredRef) {
    hoveredRef.current = null;
  }
  if (map && typeof map.removeFeatureState === 'function' && map.getSource?.(sourceId)) {
    try {
      map.removeFeatureState({ source: sourceId });
    } catch {
      // Source may be mid-teardown during unmount.
    }
  }
}

/**
 * Sets hover feature-state on at most one stable district ID (`{stateSlug}/{districtSlug}`).
 * Always clears previous state first so no stale highlight survives data swaps.
 */
export function setNeighbourHoverState(
  map,
  hoveredRef,
  nextKey,
  sourceId = 'neighbour-source'
) {
  const normalizedNext = nextKey ? String(nextKey) : null;
  if (hoveredRef && hoveredRef.current === normalizedNext) {
    return false;
  }
  clearNeighbourHoverState(map, hoveredRef, sourceId);
  if (
    normalizedNext &&
    map &&
    typeof map.setFeatureState === 'function' &&
    map.getSource?.(sourceId)
  ) {
    try {
      map.setFeatureState({ source: sourceId, id: normalizedNext }, { hover: true });
    } catch {
      return false;
    }
  }
  if (hoveredRef) {
    hoveredRef.current = normalizedNext;
  }
  return true;
}

/**
 * Exact geo-coordinate hit test for direct neighbours using active district
 * exclusion + bbox prefilter + GeoJSON point-in-polygon. Avoids WebGL
 * queryRenderedFeatures inaccuracies on MultiPolygon/fill-opacity layers.
 */
export function findNeighbourAtLngLat(lat, lng, activeBoundaryGeoJson, neighboursData) {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    !Array.isArray(neighboursData) ||
    neighboursData.length === 0
  ) {
    return null;
  }
  if (activeBoundaryGeoJson && isPointInGeoJson(lat, lng, activeBoundaryGeoJson)) {
    return null;
  }
  for (const nb of neighboursData) {
    if (!nb?.districtKey || !nb?.boundary_geojson) continue;
    if (Array.isArray(nb.bbox) && nb.bbox.length === 4) {
      const [south, west, north, east] = nb.bbox;
      if (lat < south || lat > north || lng < west || lng > east) {
        continue;
      }
    }
    if (isPointInGeoJson(lat, lng, nb.boundary_geojson)) {
      return nb.districtKey;
    }
  }
  return null;
}
