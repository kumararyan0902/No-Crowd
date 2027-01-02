export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
  );
}

export function scaleCircleRadiusExpr(expr, factor) {
  if (typeof expr === 'number') return expr * factor;
  if (Array.isArray(expr) && expr[0] === 'interpolate') {
    return expr.map((item, idx) =>
      idx >= 3 && idx % 2 === 0 && typeof item === 'number' ? item * factor : item
    );
  }
  return expr;
}

const RING_LAYER_SPECS = [
  {
    id: 'brutalist-ring-calm',
    radius: ['interpolate', ['linear'], ['zoom'], 9, 9, 13, 15, 15, 20],
    opacity: 0.14,
    strokeOpacity: 0.62,
  },
  {
    id: 'brutalist-ring-moderate',
    radius: ['interpolate', ['linear'], ['zoom'], 9, 11, 13, 18, 15, 24],
    opacity: 0.18,
    strokeOpacity: 0.9,
  },
  {
    id: 'brutalist-ring-busy',
    radius: ['interpolate', ['linear'], ['zoom'], 9, 13, 13, 22, 15, 28],
    opacity: 0.22,
    strokeOpacity: 0.95,
  },
  {
    id: 'brutalist-ring-super-packed',
    radius: ['interpolate', ['linear'], ['zoom'], 9, 16, 13, 26, 15, 34],
    opacity: 0.28,
    strokeOpacity: 1.0,
  },
];

function getDotLayerSpecs(activeStyle) {
  return [
    {
      id: 'status-dots',
      radius: activeStyle.statusDotRadius,
      opacity: activeStyle.dotOpacity,
      strokeOpacity: 1,
    },
    {
      id: 'glow-dots',
      radius: activeStyle.glowDotRadius,
      opacity: activeStyle.largeDotOpacity,
      strokeOpacity: 1,
    },
    ...RING_LAYER_SPECS,
  ];
}

function getHeatmapLayerSpecs(activeStyle) {
  return [
    { id: 'heatmap-calm', opacity: activeStyle.calmGlowOpacity },
    { id: 'heatmap-moderate', opacity: activeStyle.moderateGlowOpacity },
    { id: 'heatmap-busy', opacity: activeStyle.busyGlowOpacity },
    { id: 'heatmap-super-packed', opacity: activeStyle.superPackedGlowOpacity },
  ];
}

export function hideDotLayers(map, activeStyle) {
  if (!map) return;
  const circleIds = activeStyle
    ? getDotLayerSpecs(activeStyle).map((l) => l.id)
    : ['status-dots', 'glow-dots', ...RING_LAYER_SPECS.map((r) => r.id)];
  const heatmapIds = [
    'heatmap-calm',
    'heatmap-moderate',
    'heatmap-busy',
    'heatmap-super-packed',
  ];

  for (const id of circleIds) {
    if (!map.getLayer?.(id)) continue;
    map.setPaintProperty(id, 'circle-opacity-transition', { duration: 0, delay: 0 });
    map.setPaintProperty(id, 'circle-stroke-opacity-transition', { duration: 0, delay: 0 });
    map.setPaintProperty(id, 'circle-opacity', 0);
    map.setPaintProperty(id, 'circle-stroke-opacity', 0);
  }
  for (const id of heatmapIds) {
    if (!map.getLayer?.(id)) continue;
    map.setPaintProperty(id, 'heatmap-opacity-transition', { duration: 0, delay: 0 });
    map.setPaintProperty(id, 'heatmap-opacity', 0);
  }
}

function restoreFullDotLayers(map, activeStyle) {
  if (!map || !activeStyle) return;
  for (const layer of getDotLayerSpecs(activeStyle)) {
    if (!map.getLayer?.(layer.id)) continue;
    map.setPaintProperty(layer.id, 'circle-opacity-transition', { duration: 0, delay: 0 });
    map.setPaintProperty(layer.id, 'circle-stroke-opacity-transition', { duration: 0, delay: 0 });
    map.setPaintProperty(layer.id, 'circle-radius-transition', { duration: 0, delay: 0 });
    map.setPaintProperty(layer.id, 'circle-opacity', layer.opacity);
    map.setPaintProperty(layer.id, 'circle-stroke-opacity', layer.strokeOpacity);
    map.setPaintProperty(layer.id, 'circle-radius', layer.radius);
  }
  for (const hm of getHeatmapLayerSpecs(activeStyle)) {
    if (!map.getLayer?.(hm.id)) continue;
    map.setPaintProperty(hm.id, 'heatmap-opacity-transition', { duration: 0, delay: 0 });
    map.setPaintProperty(hm.id, 'heatmap-opacity', hm.opacity);
  }
}

/**
 * Single reveal function called once per district load.
 * - Dots start first (delay 0), glow & rings start 150ms later over the same duration.
 * - Minimal: fades opacity & stroke opacity 0 -> normal over 700ms.
 * - Brutalist: fades opacity & stroke opacity 0 -> normal AND grows radius 30% -> 100% over 500ms.
 * - instant/reduced: shows full opacity & radius immediately together.
 */
export function revealDotLayers(
  map,
  {
    activeTheme = 'brutalist',
    activeStyle,
    instant = false,
    reduced = prefersReducedMotion(),
  } = {}
) {
  if (!map || !activeStyle) return;
  const specs = getDotLayerSpecs(activeStyle);
  const heatmaps = getHeatmapLayerSpecs(activeStyle);
  const isMinimal = activeTheme === 'minimal';

  try {
    if (instant || reduced) {
      restoreFullDotLayers(map, activeStyle);
      return;
    }

    const schedule =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (fn) => setTimeout(fn, 0);

    // Ensure starting frame is hidden (and 30% radius in Brutalist)
    for (const layer of specs) {
      if (!map.getLayer?.(layer.id)) continue;
      map.setPaintProperty(layer.id, 'circle-opacity-transition', { duration: 0, delay: 0 });
      map.setPaintProperty(layer.id, 'circle-stroke-opacity-transition', { duration: 0, delay: 0 });
      map.setPaintProperty(layer.id, 'circle-opacity', 0);
      map.setPaintProperty(layer.id, 'circle-stroke-opacity', 0);
      if (!isMinimal) {
        map.setPaintProperty(layer.id, 'circle-radius-transition', { duration: 0, delay: 0 });
        map.setPaintProperty(layer.id, 'circle-radius', scaleCircleRadiusExpr(layer.radius, 0.3));
      } else {
        map.setPaintProperty(layer.id, 'circle-radius-transition', { duration: 0, delay: 0 });
        map.setPaintProperty(layer.id, 'circle-radius', layer.radius);
      }
    }
    for (const hm of heatmaps) {
      if (!map.getLayer?.(hm.id)) continue;
      map.setPaintProperty(hm.id, 'heatmap-opacity-transition', { duration: 0, delay: 0 });
      map.setPaintProperty(hm.id, 'heatmap-opacity', 0);
    }

    const duration = isMinimal ? 700 : 500;
    const glowDelay = 150;
    schedule(() => {
      try {
        for (const layer of specs) {
          if (!map.getLayer?.(layer.id)) continue;
          const isRing = layer.id.startsWith('brutalist-ring-');
          const delay = isRing ? glowDelay : 0;
          map.setPaintProperty(layer.id, 'circle-opacity-transition', { duration, delay });
          map.setPaintProperty(layer.id, 'circle-stroke-opacity-transition', { duration, delay });
          map.setPaintProperty(layer.id, 'circle-opacity', layer.opacity);
          map.setPaintProperty(layer.id, 'circle-stroke-opacity', layer.strokeOpacity);
          if (!isMinimal) {
            map.setPaintProperty(layer.id, 'circle-radius-transition', { duration, delay });
            map.setPaintProperty(layer.id, 'circle-radius', layer.radius);
          }
        }
        for (const hm of heatmaps) {
          if (!map.getLayer?.(hm.id)) continue;
          map.setPaintProperty(hm.id, 'heatmap-opacity-transition', { duration, delay: glowDelay });
          map.setPaintProperty(hm.id, 'heatmap-opacity', hm.opacity);
        }
      } catch (err) {
        console.error('Dot reveal animation failed:', err);
        restoreFullDotLayers(map, activeStyle);
      }
    });
  } catch (err) {
    console.error('Dot reveal failed:', err);
    try {
      restoreFullDotLayers(map, activeStyle);
    } catch {
      // ignore fallback errors
    }
  }
}

/**
 * Date, time, or category change: dots STAY visible (opacity never set to 0),
 * only a short 300ms radius grow runs.
 */
export function growDotsForFilter(
  map,
  { activeStyle, reduced = prefersReducedMotion() } = {}
) {
  if (!map || !activeStyle) return;
  const dotLayers = [
    { id: 'status-dots', radius: activeStyle.statusDotRadius },
    { id: 'glow-dots', radius: activeStyle.glowDotRadius },
  ];

  try {
    if (reduced) {
      for (const layer of dotLayers) {
        if (!map.getLayer?.(layer.id)) continue;
        map.setPaintProperty(layer.id, 'circle-radius-transition', { duration: 0, delay: 0 });
        map.setPaintProperty(layer.id, 'circle-radius', layer.radius);
      }
      return;
    }

    const schedule =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (fn) => setTimeout(fn, 0);

    for (const layer of dotLayers) {
      if (!map.getLayer?.(layer.id)) continue;
      map.setPaintProperty(layer.id, 'circle-radius-transition', { duration: 0, delay: 0 });
      map.setPaintProperty(layer.id, 'circle-radius', scaleCircleRadiusExpr(layer.radius, 0.7));
    }
    schedule(() => {
      try {
        for (const layer of dotLayers) {
          if (!map.getLayer?.(layer.id)) continue;
          map.setPaintProperty(layer.id, 'circle-radius-transition', { duration: 300, delay: 0 });
          map.setPaintProperty(layer.id, 'circle-radius', layer.radius);
        }
      } catch (err) {
        console.error('Dot filter grow failed:', err);
      }
    });
  } catch (err) {
    console.error('Dot filter grow failed:', err);
  }
}

/**
 * Load-id gated single-reveal state machine with 6-second fail-safe timer.
 * Guarantees dots reveal at most ONCE per district load, ignoring late/repeated events.
 */
export function createDotRevealController({ failsafeMs = 6000 } = {}) {
  let loadId = 0;
  let dataReady = false;
  let flightDone = false;
  let revealed = false;
  let timer = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const doReveal = (id, onReveal, instant = false) => {
    if (id !== loadId || revealed) return false;
    clearTimer();
    revealed = true;
    onReveal?.({ loadId: id, instant });
    return true;
  };

  return {
    getLoadId: () => loadId,
    isRevealed: () => revealed,
    beginLoad(onHide) {
      clearTimer();
      loadId += 1;
      dataReady = false;
      flightDone = false;
      revealed = false;
      onHide?.(loadId);
      return loadId;
    },
    markDataReady(id, onReveal) {
      if (id !== loadId || revealed) return false;
      dataReady = true;
      if (flightDone) {
        return doReveal(id, onReveal, false);
      }
      if (timer === null && failsafeMs > 0) {
        timer = setTimeout(() => {
          doReveal(id, onReveal, true);
        }, failsafeMs);
      }
      return false;
    },
    markFlightDone(id, onReveal) {
      if (id !== loadId || revealed) return false;
      flightDone = true;
      if (dataReady) {
        return doReveal(id, onReveal, false);
      }
      return false;
    },
    dispose() {
      clearTimer();
    },
  };
}

/**
 * Backwards-compatible wrapper used by existing callers/tests.
 */
export function triggerDotsAnimation(
  map,
  { mode = 'load', activeTheme = 'brutalist', activeStyle, reduced = prefersReducedMotion() } = {}
) {
  if (mode === 'filter') {
    growDotsForFilter(map, { activeStyle, reduced });
    return;
  }
  revealDotLayers(map, { activeTheme, activeStyle, reduced });
}
