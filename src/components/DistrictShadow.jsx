import { useEffect, useRef, useState } from 'react';
import { normalizeGeoJsonPolygons } from '../utils/viridisHeatmap';

const MIN_VERTEX_STEP_SQ = 1.5 * 1.5;

function buildProjectedShadowState(map, geometry) {
  const polygons = normalizeGeoJsonPolygons(geometry);
  if (!polygons.length) {
    return { pathD: '', dx: 6, dy: 6 };
  }

  const ringPaths = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const poly of polygons) {
    for (const ring of poly) {
      if (!Array.isArray(ring) || ring.length < 3) continue;

      const n = ring.length;
      const cmds = [];
      let lastX = 0;
      let lastY = 0;
      let hasFirst = false;

      for (let i = 0; i < n; i++) {
        const lng = Number(ring[i]?.[0]);
        const lat = Number(ring[i]?.[1]);
        if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;

        const pt = map.project([lng, lat]);
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;

        const isFirst = !hasFirst;
        const isLast = i === n - 1;

        if (isFirst) {
          cmds.push(`M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
          lastX = pt.x;
          lastY = pt.y;
          hasFirst = true;
          continue;
        }

        if (!isLast) {
          const dx = pt.x - lastX;
          const dy = pt.y - lastY;
          if (dx * dx + dy * dy <= MIN_VERTEX_STEP_SQ) {
            continue;
          }
        }

        cmds.push(`L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
        lastX = pt.x;
        lastY = pt.y;
      }

      if (cmds.length >= 2) {
        cmds.push('Z');
        ringPaths.push(cmds.join(' '));
      }
    }
  }

  if (!ringPaths.length || !Number.isFinite(minX)) {
    return { pathD: '', dx: 6, dy: 6 };
  }

  const shortSide = Math.min(maxX - minX, maxY - minY);
  const maxOffset =
    typeof window !== 'undefined' && window.innerWidth >= 1024
      ? 5.4
      : typeof window !== 'undefined' && window.innerWidth >= 768
      ? 2.7
      : 3;
  const d = Math.min(maxOffset, Math.max(1, shortSide * 0.03));
  return {
    pathD: ringPaths.join(' '),
    dx: d,
    dy: d,
  };
}

export default function DistrictShadow({ map, geometry, active }) {
  const [shadowState, setShadowState] = useState({
    pathD: '',
    dx: 6,
    dy: 6,
  });
  const rafRef = useRef(null);

  useEffect(() => {
    if (!active || !map || !geometry) {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setShadowState((prev) => (prev.pathD ? { pathD: '', dx: 6, dy: 6 } : prev));
      return undefined;
    }

    const updatePath = () => {
      setShadowState(buildProjectedShadowState(map, geometry));
    };

    const scheduleUpdate = () => {
      if (rafRef.current != null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        updatePath();
      });
    };

    updatePath();
    map.on('move', scheduleUpdate);
    map.on('zoom', scheduleUpdate);
    map.on('rotate', scheduleUpdate);
    map.on('resize', scheduleUpdate);
    window.addEventListener('resize', scheduleUpdate);

    return () => {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      map.off('move', scheduleUpdate);
      map.off('zoom', scheduleUpdate);
      map.off('rotate', scheduleUpdate);
      map.off('resize', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
    };
  }, [map, geometry, active]);

  if (!active || !shadowState.pathD) return null;

  return (
    <svg
      aria-hidden="true"
      className="fixed inset-0 w-screen h-screen z-10 pointer-events-none"
      style={{ overflow: 'hidden' }}
    >
      <defs>
        <clipPath id="district-shadow-clip">
          <path
            clipRule="evenodd"
            d={`M -10000 -10000 H 20000 V 20000 H -10000 Z ${shadowState.pathD}`}
          />
        </clipPath>
      </defs>
      <g clipPath="url(#district-shadow-clip)">
        <path
          d={shadowState.pathD}
          fill="#F0E6D2"
          fillRule="evenodd"
          transform={`translate(${shadowState.dx} ${shadowState.dy})`}
        />
      </g>
    </svg>
  );
}
