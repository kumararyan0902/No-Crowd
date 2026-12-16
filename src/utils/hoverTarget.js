export const HIT_RADIUS = 14;
export const TAP_RADIUS = 22;
export const CLUSTER_RADIUS = 8;
export const OPEN_DELAY = 90;
export const SWITCH_REST_DELAY = 150;
export const LEAVE_CLOSE_DELAY = 400;

function compareClusterPriority(a, b) {
  const listedDiff = (b.isListed ? 1 : 0) - (a.isListed ? 1 : 0);
  if (listedDiff !== 0) return listedDiff;

  const popDiff = Number(b.popularity || 0) - Number(a.popularity || 0);
  if (popDiff !== 0) return popDiff;

  if (a.d !== b.d) return a.d - b.d;
  return String(a.id).localeCompare(String(b.id));
}

/**
 * Picks the hover/click target within hitRadius (default 14px; 22px on mobile tap)
 * of the pointer. Among hits within CLUSTER_RADIUS (8px) of the nearest hit dot,
 * prefers places listed in the popularity file (highest popularity first).
 */
export function pickHoverTarget(pointer, points, hitRadius = HIT_RADIUS) {
  if (!pointer || !Number.isFinite(pointer.x) || !Number.isFinite(pointer.y)) {
    return null;
  }
  if (!Array.isArray(points) || points.length === 0) {
    return null;
  }

  const maxRadius = Number.isFinite(Number(hitRadius)) ? Number(hitRadius) : HIT_RADIUS;
  const hits = [];
  for (const pt of points) {
    if (!pt || pt.id == null) continue;
    const x = Number(pt.x);
    const y = Number(pt.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const d = Math.hypot(x - pointer.x, y - pointer.y);
    if (d <= maxRadius) {
      hits.push({
        point: pt,
        id: pt.id,
        x,
        y,
        d,
        isListed: Boolean(pt.isListed),
        popularity: Number(pt.popularity || 0),
      });
    }
  }

  if (hits.length === 0) return null;

  hits.sort((a, b) => {
    if (a.d !== b.d) return a.d - b.d;
    return compareClusterPriority(a, b);
  });

  const nearest = hits[0];
  const cluster = hits.filter(
    (item) => Math.hypot(item.x - nearest.x, item.y - nearest.y) <= CLUSTER_RADIUS
  );

  cluster.sort(compareClusterPriority);
  return cluster[0].point;
}
