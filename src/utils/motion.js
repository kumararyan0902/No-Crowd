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

/**
 * Triggers MapLibre paint-transition dot animations safely.
 * Always restores full opacity and size if any error occurs.
 */
export function triggerDotsAnimation(
  map,
  { mode = 'load', activeTheme = 'brutalist', activeStyle, reduced = prefersReducedMotion() } = {}
) {
  if (!map || !activeStyle) return;
  const isMinimal = activeTheme === 'minimal';
  const dotLayers = [
    { id: 'status-dots', radius: activeStyle.statusDotRadius, opacity: activeStyle.dotOpacity },
    { id: 'glow-dots', radius: activeStyle.glowDotRadius, opacity: activeStyle.largeDotOpacity },
  ];

  const restoreFull = () => {
    for (const layer of dotLayers) {
      if (!map.getLayer?.(layer.id)) continue;
      map.setPaintProperty(layer.id, 'circle-opacity-transition', { duration: 0, delay: 0 });
      map.setPaintProperty(layer.id, 'circle-radius-transition', { duration: 0, delay: 0 });
      map.setPaintProperty(layer.id, 'circle-opacity', layer.opacity);
      map.setPaintProperty(layer.id, 'circle-radius', layer.radius);
    }
  };

  try {
    if (reduced) {
      restoreFull();
      return;
    }

    const schedule =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (fn) => setTimeout(fn, 0);

    if (mode === 'filter') {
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
          console.error('Dot filter animation failed:', err);
          restoreFull();
        }
      });
      return;
    }

    // Load animation: Minimal fades in with glow (600ms); Brutalist grows from 30% to 100% (500ms)
    if (isMinimal) {
      for (const layer of dotLayers) {
        if (!map.getLayer?.(layer.id)) continue;
        map.setPaintProperty(layer.id, 'circle-opacity-transition', { duration: 0, delay: 0 });
        map.setPaintProperty(layer.id, 'circle-opacity', 0);
      }
      schedule(() => {
        try {
          for (const layer of dotLayers) {
            if (!map.getLayer?.(layer.id)) continue;
            map.setPaintProperty(layer.id, 'circle-opacity-transition', { duration: 600, delay: 0 });
            map.setPaintProperty(layer.id, 'circle-opacity', layer.opacity);
          }
        } catch (err) {
          console.error('Dot load animation failed:', err);
          restoreFull();
        }
      });
    } else {
      for (const layer of dotLayers) {
        if (!map.getLayer?.(layer.id)) continue;
        map.setPaintProperty(layer.id, 'circle-radius-transition', { duration: 0, delay: 0 });
        map.setPaintProperty(layer.id, 'circle-radius', scaleCircleRadiusExpr(layer.radius, 0.3));
      }
      schedule(() => {
        try {
          for (const layer of dotLayers) {
            if (!map.getLayer?.(layer.id)) continue;
            map.setPaintProperty(layer.id, 'circle-radius-transition', { duration: 500, delay: 0 });
            map.setPaintProperty(layer.id, 'circle-radius', layer.radius);
          }
        } catch (err) {
          console.error('Dot load animation failed:', err);
          restoreFull();
        }
      });
    }
  } catch (err) {
    console.error('Dot animation failed:', err);
    try {
      restoreFull();
    } catch {
      // ignore fallback errors
    }
  }
}
