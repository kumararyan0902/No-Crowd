import { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import DistrictShadow from './DistrictShadow';
import { buildInvertedMask, getBoundingBox, haversineKm } from '../utils/geoHelpers';
import { computeHeatmapIntensityScale } from '../utils/timeProfiles';
import {
  HIT_RADIUS,
  LEAVE_CLOSE_DELAY,
  OPEN_DELAY,
  SWITCH_REST_DELAY,
  TAP_RADIUS,
  pickHoverTarget,
} from '../utils/hoverTarget';
import {
  generateDistrictViridisHeatmap,
  getViridisStyleForScore,
} from '../utils/viridisHeatmap';
import { useTheme } from '../theme/ThemeContext.jsx';

if (typeof window !== 'undefined' && maplibreWorkerUrl) {
  maplibregl.setWorkerUrl(maplibreWorkerUrl);
}

const INITIAL_CENTER = [85.8245, 20.2961]; // [lng, lat]
const INITIAL_ZOOM = 11.5;

const EMPTY_FEATURE_COLLECTION = {
  type: 'FeatureCollection',
  features: [],
};

const PLACE_LABEL_IDS = ['place_village', 'place_town', 'place_city', 'place_city_large'];
const POINT_HEATMAP_LAYER_IDS = [
  'point-base-tint',
  'point-soft-glow-heatmap',
  'point-hotspot-heatmap',
  'point-places-hit-area',
];
const MAP_STYLES = {
  minimal: {
    mapBackgroundColor: '#0B0C0F',
    defaultBorderLineWidth: ['interpolate', ['linear'], ['zoom'], 8, 1.1, 12, 1.5, 15, 1.8],
    maskFillOpacity: 0.50,
    borderLineColor: 'rgba(255, 255, 255, 0.24)',
    pointHeatmapBorderColor: 'rgba(255, 255, 255, 0.10)',
    pointHeatmapBorderWidth: 1,
    pointBaseTintOpacity: 0.08,
    pointSoftGlowOpacity: 0.35,
    pointSoftGlowHeatmapColor: [
      'interpolate',
      ['linear'],
      ['heatmap-density'],
      0,
      'rgba(0, 0, 0, 0)',
      0.1,
      '#86EFAC',
      0.4,
      '#14B8A6',
      0.7,
      '#4F46E5',
      1,
      '#5B21B6',
    ],
    borderBeforeWater: false,
    labelTextColor: '#ECEDEF',
    labelTextHaloColor: '#0B0C0F',
    labelTextHaloWidth: 1.5,
    labelTextHaloBlur: 0.5,
    labelTextFont: ['Noto Sans Regular'],
    labelTextSize: 13,
    labelTextTransform: 'uppercase',
    labelTextLetterSpacing: 0.05,
    labelTextAnchor: null,
    labelTextOffset: null,
    labelTextVariableAnchor: null,
    labelTextRadialOffset: null,
    showDistrictShadow: false,
  },
  brutalist: {
    mapBackgroundColor: '#0E0E10',
    defaultBorderLineWidth: ['interpolate', ['linear'], ['zoom'], 8, 1.5, 12, 2, 15, 2.5],
    maskFillOpacity: 0.30,
    borderLineColor: '#F0E6D2',
    pointHeatmapBorderColor: '#F0E6D2',
    pointHeatmapBorderWidth: ['interpolate', ['linear'], ['zoom'], 8, 1.5, 12, 2, 15, 2.5],
    pointBaseTintOpacity: 0.14,
    pointSoftGlowOpacity: 0.5,
    pointSoftGlowHeatmapColor: [
      'interpolate',
      ['linear'],
      ['heatmap-density'],
      0,
      'rgba(134,239,172,0)',
      0.12,
      'rgba(134,239,172,0)',
      0.1201,
      '#86EFAC',
      0.4,
      '#86EFAC',
      0.4001,
      '#A5B4FC',
      0.7,
      '#A5B4FC',
      0.7001,
      '#E879F9',
      1,
      '#E879F9',
    ],
    borderBeforeWater: true,
    labelTextColor: '#F0E6D2',
    labelTextHaloColor: '#121214',
    labelTextHaloWidth: 3,
    labelTextHaloBlur: 0,
    labelTextFont: ['Noto Sans Bold'],
    labelTextSize: null,
    labelTextTransform: 'uppercase',
    labelTextLetterSpacing: 0.1,
    labelTextAnchor: undefined,
    labelTextOffset: undefined,
    labelTextVariableAnchor: ['bottom-right', 'bottom', 'right'],
    labelTextRadialOffset: 1,
    showDistrictShadow: true,
  },
};

const ENGLISH_PLACE_TEXT_FIELD = [
  'coalesce',
  ['get', 'name:en'],
  ['get', 'name_en'],
  ['get', 'name:latin'],
  ['get', 'name'],
];

function getBrutalistMapScale(theme) {
  if (theme !== 'brutalist') return 1;
  return typeof window !== 'undefined' && window.innerWidth >= 768 ? 0.9 : 1;
}

function scaleMapValue(value, factor) {
  if (factor === 1 || value == null) return value;
  if (typeof value === 'number') {
    return Number((value * factor).toFixed(4));
  }
  if (Array.isArray(value) && value[0] === 'interpolate' && value.length >= 5) {
    const out = value.slice(0, 3);
    for (let i = 3; i < value.length; i += 2) {
      out.push(value[i]);
      out.push(
        typeof value[i + 1] === 'number'
          ? Number((value[i + 1] * factor).toFixed(4))
          : value[i + 1]
      );
    }
    return out;
  }
  return value;
}

function getDistrictFitPadding() {
  if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
    return { top: 90, right: 300, bottom: 70, left: 40 };
  }
  return { top: 170, right: 16, bottom: 120, left: 16 };
}

function getWithinBoundaryGeoJson(geojson) {
  if (!geojson) return null;
  if (geojson.type === 'Polygon' || geojson.type === 'MultiPolygon') {
    return geojson;
  }
  if (
    geojson.type === 'Feature' &&
    (geojson.geometry?.type === 'Polygon' || geojson.geometry?.type === 'MultiPolygon')
  ) {
    return geojson;
  }
  if (geojson.type === 'FeatureCollection') {
    return geojson;
  }
  return null;
}

function findNearestFeature(features, lngLat) {
  if (!Array.isArray(features) || features.length === 0) return null;
  let best = null;
  let bestDistKm = Infinity;
  for (const feature of features) {
    const coords = feature?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const distKm = haversineKm(lngLat.lat, lngLat.lng, Number(coords[1]), Number(coords[0]));
    if (distKm < bestDistKm) {
      bestDistKm = distKm;
      best = feature;
    }
  }
  return best;
}

function toGeoJsonFeature(geojson) {
  if (!geojson) return EMPTY_FEATURE_COLLECTION;
  if (geojson.type === 'Feature' || geojson.type === 'FeatureCollection') {
    return geojson;
  }
  return {
    type: 'Feature',
    properties: {},
    geometry: geojson,
  };
}

export default function CrowdMap({
  viewMode,
  district,
  hasRichPlaces = false,
  scoredHotspots,
  activeHotspot,
  isHotspotPinned = false,
  flyToTarget,
  panRequest,
  onSelectHotspot,
  onHoverHotspot,
  onMapBackgroundClick,
  onCardSpotOffscreen,
  onFlyToArrived,
  onScreenPointChange,
}) {
  const { theme } = useTheme();
  const ms = MAP_STYLES[theme];

  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupsRef = useRef({
    backgroundLayerIds: [],
    inlandWaterLayerIds: [],
    waterwayLayerIds: [],
    roadLayerIds: [],
    waterFillLayerIds: [],
    bridgeLineLayerIds: [],
    placeLabelLayerIds: [],
  });
  const placeLabelDefaultsRef = useRef({});
  const hasRichPlacesRef = useRef(false);
  hasRichPlacesRef.current = viewMode === 'district' && Boolean(hasRichPlaces);
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const [isStyleReady, setIsStyleReady] = useState(false);
  const [isDesktopWidth, setIsDesktopWidth] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 768
  );
  const isStyleReadyRef = useRef(false);
  isStyleReadyRef.current = isStyleReady;

  const callbacksRef = useRef({
    onSelectHotspot,
    onHoverHotspot,
    onMapBackgroundClick,
    onCardSpotOffscreen,
    onFlyToArrived,
    onScreenPointChange,
  });
  callbacksRef.current = {
    onSelectHotspot,
    onHoverHotspot,
    onMapBackgroundClick,
    onCardSpotOffscreen,
    onFlyToArrived,
    onScreenPointChange,
  };

  const activeHotspotRef = useRef(activeHotspot);
  activeHotspotRef.current = activeHotspot;

  const isHotspotPinnedRef = useRef(isHotspotPinned);
  isHotspotPinnedRef.current = isHotspotPinned;

  const scoredHotspotsRef = useRef(scoredHotspots);
  scoredHotspotsRef.current = scoredHotspots;

  // Step 6 PC-only hover card state refs (no magnet)
  const desktopHoverEnabledRef = useRef(false);
  const projectedPointsRef = useRef([]);
  const projectedDirtyRef = useRef(true);
  const hoverCandidateIdRef = useRef(null);
  const lastRestPointerRef = useRef(null);
  const isDraggingRef = useRef(false);
  const isMapMovingRef = useRef(false);
  const hoverTimerRef = useRef(null);
  const closeTimerRef = useRef(null);
  const ringAnimFrameRef = useRef(null);
  const prevRingTargetIdRef = useRef(null);

  const enforceLayerOrder = (map) => {
    if (!map) return;
    const {
      backgroundLayerIds,
      inlandWaterLayerIds,
      waterwayLayerIds,
      roadLayerIds,
      waterFillLayerIds,
      bridgeLineLayerIds,
      placeLabelLayerIds,
    } = layerGroupsRef.current;

    const usePointHeatmap = hasRichPlacesRef.current;

    // Deterministic bottom-to-top WebGL layer stack
    const orderedLayerIds = ms.borderBeforeWater
      ? usePointHeatmap
        ? [
            ...backgroundLayerIds,
            ...inlandWaterLayerIds,
            ...waterwayLayerIds,
            ...roadLayerIds,
            'point-base-tint',
            'point-soft-glow-heatmap',
            'point-hotspot-heatmap',
            'district-mask-fill',
            'district-viridis-heatmap-layer',
            'district-border-line',
            ...waterFillLayerIds,
            ...bridgeLineLayerIds,
            'hotspots-faint-dots',
            'hotspots-selection-glow',
            'hotspots-selection-ring',
            ...placeLabelLayerIds,
            'hotspots-hit-area',
            'point-places-hit-area',
          ]
        : [
            ...backgroundLayerIds,
            ...inlandWaterLayerIds,
            ...waterwayLayerIds,
            ...roadLayerIds,
            'point-base-tint',
            'point-soft-glow-heatmap',
            'point-hotspot-heatmap',
            'district-mask-fill',
            'district-viridis-heatmap-layer',
            'district-border-line',
            ...waterFillLayerIds,
            ...bridgeLineLayerIds,
            'hotspots-faint-dots',
            'hotspots-selection-glow',
            'hotspots-selection-ring',
            ...placeLabelLayerIds,
            'hotspots-hit-area',
            'point-places-hit-area',
          ]
      : usePointHeatmap
        ? [
            ...backgroundLayerIds,
            ...inlandWaterLayerIds,
            ...waterwayLayerIds,
            ...roadLayerIds,
            'point-base-tint',
            'point-soft-glow-heatmap',
            'point-hotspot-heatmap',
            'district-mask-fill',
            'district-viridis-heatmap-layer',
            ...waterFillLayerIds,
            ...bridgeLineLayerIds,
            'district-border-line',
            'hotspots-faint-dots',
            'hotspots-selection-glow',
            'hotspots-selection-ring',
            ...placeLabelLayerIds,
            'hotspots-hit-area',
            'point-places-hit-area',
          ]
        : [
            ...backgroundLayerIds,
            ...inlandWaterLayerIds,
            ...waterwayLayerIds,
            ...roadLayerIds,
            'point-base-tint',
            'point-soft-glow-heatmap',
            'point-hotspot-heatmap',
            'district-mask-fill',
            'district-viridis-heatmap-layer',
            ...waterFillLayerIds,
            ...bridgeLineLayerIds,
            'district-border-line',
            'hotspots-faint-dots',
            'hotspots-selection-glow',
            'hotspots-selection-ring',
            ...placeLabelLayerIds,
            'hotspots-hit-area',
            'point-places-hit-area',
          ];

    for (const layerId of orderedLayerIds) {
      if (map.getLayer(layerId)) {
        map.moveLayer(layerId);
      }
    }
  };

  const enforceLayerOrderRef = useRef(enforceLayerOrder);
  enforceLayerOrderRef.current = enforceLayerOrder;

  // Initialize MapLibre GL JS with OpenFreeMap Dark vector tiles
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let isMounted = true;
    const initialCenter = district
      ? [
          Number(district.center_lng) || INITIAL_CENTER[0],
          Number(district.center_lat) || INITIAL_CENTER[1],
        ]
      : INITIAL_CENTER;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: 'https://tiles.openfreemap.org/styles/dark',
      center: initialCenter,
      zoom: INITIAL_ZOOM,
      attributionControl: false,
      pitchWithRotate: false,
      dragRotate: false,
      touchPitch: false,
    });

    map.touchZoomRotate.disableRotation();

    const syncActivePoint = () => {
      const current = activeHotspotRef.current;
      if (!current || !mapRef.current) return;
      const pt = mapRef.current.project([Number(current.lng), Number(current.lat)]);
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        const rect = mapRef.current.getCanvas()?.getBoundingClientRect();
        const vw = rect?.width || window.innerWidth;
        const vh = rect?.height || window.innerHeight;
        if (pt.x < 0 || pt.x > vw || pt.y < 0 || pt.y > vh) {
          callbacksRef.current.onCardSpotOffscreen?.();
          return;
        }
      }
      callbacksRef.current.onScreenPointChange?.({ x: pt.x, y: pt.y });
    };

    map.on('style.load', () => {
      if (!isMounted) return;

      const style = map.getStyle();
      const layers = style?.layers || [];
      const backgroundLayerIds = [];
      const inlandWaterLayerIds = [];
      const waterwayLayerIds = [];
      const roadLayerIds = [];
      const waterFillLayerIds = [];
      const bridgeLineLayerIds = [];

      for (const layer of layers) {
        const src = String(layer['source-layer'] || '').toLowerCase();
        const id = String(layer.id || '').toLowerCase();
        if (src === 'building' || id.includes('building') || layer.type === 'fill-extrusion') {
          map.setLayoutProperty(layer.id, 'visibility', 'none');
          continue;
        }
        if (layer.type === 'symbol') {
          if (PLACE_LABEL_IDS.includes(layer.id)) {
            placeLabelDefaultsRef.current[layer.id] = {
              filter: layer.filter ?? null,
              textField: layer.layout?.['text-field'],
              textFont: layer.layout?.['text-font'],
              textSize: layer.layout?.['text-size'],
              textTransform: layer.layout?.['text-transform'],
              textLetterSpacing: layer.layout?.['text-letter-spacing'],
              textVariableAnchor: layer.layout?.['text-variable-anchor'],
              textRadialOffset: layer.layout?.['text-radial-offset'],
              textAnchor: layer.layout?.['text-anchor'],
              textOffset: layer.layout?.['text-offset'],
              textColor: layer.paint?.['text-color'],
              textHaloColor: layer.paint?.['text-halo-color'],
              textHaloWidth: layer.paint?.['text-halo-width'],
              textHaloBlur: layer.paint?.['text-halo-blur'],
            };
          }
          map.setLayoutProperty(layer.id, 'visibility', 'none');
        } else if (layer.type === 'background') {
          backgroundLayerIds.push(layer.id);
          map.setPaintProperty(layer.id, 'background-color', ms.mapBackgroundColor);
        } else if (layer.type === 'fill') {
          if (src === 'water' || id.includes('water')) {
            const baseFilter = layer.filter ?? null;
            const oceanFilter = baseFilter
              ? ['all', baseFilter, ['==', ['get', 'class'], 'ocean']]
              : ['==', ['get', 'class'], 'ocean'];
            const inlandFilter = baseFilter
              ? ['all', baseFilter, ['!=', ['get', 'class'], 'ocean']]
              : ['!=', ['get', 'class'], 'ocean'];

            // Above-heatmap stack: keep ocean (#0A0A0C) only so inland water tanks/ponds
            // never draw dark shapes on top of the glowing heatmap.
            map.setFilter(layer.id, oceanFilter);
            map.setLayoutProperty(layer.id, 'visibility', 'visible');
            map.setPaintProperty(layer.id, 'fill-color', '#0A0A0C');
            map.setPaintProperty(layer.id, 'fill-opacity', 1);
            waterFillLayerIds.push(layer.id);

            // Render inland water (#1F1F23, e.g. Chilika Lake) cleanly underneath the heatmap stack.
            const inlandLayerId = `${layer.id}-inland-underlay`;
            if (!map.getLayer(inlandLayerId) && layer.source) {
              map.addLayer({
                id: inlandLayerId,
                type: 'fill',
                source: layer.source,
                ...(layer['source-layer'] ? { 'source-layer': layer['source-layer'] } : {}),
                ...(layer.minzoom !== undefined ? { minzoom: layer.minzoom } : {}),
                ...(layer.maxzoom !== undefined ? { maxzoom: layer.maxzoom } : {}),
                filter: inlandFilter,
                paint: {
                  'fill-color': '#1F1F23',
                  'fill-opacity': 1,
                  'fill-antialias': false,
                },
              });
              inlandWaterLayerIds.push(inlandLayerId);
            }
          } else {
            map.setLayoutProperty(layer.id, 'visibility', 'none');
          }
        } else if (layer.type === 'line') {
          if (src === 'waterway') {
            waterwayLayerIds.push(layer.id);
            map.setPaintProperty(layer.id, 'line-color', '#19191C');
            map.setPaintProperty(layer.id, 'line-opacity', 0.9);
          } else if (
            src === 'transportation' &&
            !id.includes('rail') &&
            !id.includes('ferry') &&
            !id.includes('aerial')
          ) {
            if (id.includes('casing')) {
              map.setLayoutProperty(layer.id, 'visibility', 'none');
            } else {
              if (id.includes('bridge')) {
                bridgeLineLayerIds.push(layer.id);
              } else {
                roadLayerIds.push(layer.id);
              }

              if (
                id.includes('motorway') ||
                id.includes('trunk') ||
                id.includes('primary')
              ) {
                map.setPaintProperty(layer.id, 'line-color', '#3D3D42');
                map.setPaintProperty(layer.id, 'line-opacity', 0.92);
                map.setPaintProperty(layer.id, 'line-width', [
                  'interpolate',
                  ['linear'],
                  ['zoom'],
                  8,
                  1.0,
                  11,
                  1.6,
                  14,
                  2.8,
                ]);
              } else if (id.includes('secondary') || id.includes('tertiary')) {
                map.setPaintProperty(layer.id, 'line-color', '#2C2C30');
                map.setPaintProperty(layer.id, 'line-opacity', 0.85);
                map.setPaintProperty(layer.id, 'line-width', [
                  'interpolate',
                  ['linear'],
                  ['zoom'],
                  8,
                  0.6,
                  11,
                  1.1,
                  14,
                  2.0,
                ]);
              } else {
                map.setPaintProperty(layer.id, 'line-color', '#212124');
                map.setPaintProperty(layer.id, 'line-opacity', 0.75);
                map.setPaintProperty(layer.id, 'line-width', [
                  'interpolate',
                  ['linear'],
                  ['zoom'],
                  10,
                  0.4,
                  13,
                  0.8,
                  16,
                  1.4,
                ]);
              }
            }
          } else {
            map.setLayoutProperty(layer.id, 'visibility', 'none');
          }
        } else {
          map.setLayoutProperty(layer.id, 'visibility', 'none');
        }
      }

      const placeLabelLayerIds = PLACE_LABEL_IDS.filter((id) =>
        layers.some((layer) => layer.id === id && layer.type === 'symbol')
      );

      layerGroupsRef.current = {
        backgroundLayerIds,
        inlandWaterLayerIds,
        waterwayLayerIds,
        roadLayerIds,
        waterFillLayerIds,
        bridgeLineLayerIds,
        placeLabelLayerIds,
      };

      const initMapScale = getBrutalistMapScale(theme);

      // 1. District boundary spotlight mask + border source
      map.addSource('district-mask-source', {
        type: 'geojson',
        data: EMPTY_FEATURE_COLLECTION,
      });
      map.addLayer({
        id: 'district-mask-fill',
        type: 'fill',
        source: 'district-mask-source',
        paint: {
          'fill-color': '#050506',
          'fill-opacity': ms.maskFillOpacity,
        },
      });

      map.addSource('district-border-source', {
        type: 'geojson',
        data: EMPTY_FEATURE_COLLECTION,
      });
      map.addLayer({
        id: 'district-border-line',
        type: 'line',
        source: 'district-border-source',
        paint: {
          'line-color': ms.borderLineColor,
          'line-width': scaleMapValue(ms.defaultBorderLineWidth, initMapScale),
        },
      });

      // 1b. Generic score-weighted point heatmap layers & click targets (for {district-slug}-places.json districts)
      map.addSource('point-places-source', {
        type: 'geojson',
        data: EMPTY_FEATURE_COLLECTION,
      });
      map.addLayer({
        id: 'point-base-tint',
        type: 'fill',
        source: 'district-border-source',
        layout: {
          visibility: 'none',
        },
        paint: {
          'fill-color': '#86EFAC',
          'fill-opacity': ms.pointBaseTintOpacity,
        },
      });
      map.addLayer({
        id: 'point-soft-glow-heatmap',
        type: 'heatmap',
        source: 'point-places-source',
        layout: {
          visibility: 'none',
        },
        paint: {
          'heatmap-weight': [
            'interpolate',
            ['linear'],
            ['coalesce', ['get', 'timeScore'], 0],
            0,
            0.1,
            20,
            0.5,
            50,
            1,
            100,
            1.6,
          ],
          'heatmap-opacity': ms.pointSoftGlowOpacity,
          'heatmap-radius': scaleMapValue(
            [
              'interpolate',
              ['linear'],
              ['zoom'],
              9,
              40,
              11,
              70,
              13,
              120,
              15,
              180,
            ],
            initMapScale
          ),
          'heatmap-intensity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            9,
            0.35,
            13,
            0.7,
          ],
          'heatmap-color': ms.pointSoftGlowHeatmapColor,
        },
      });
      map.addLayer({
        id: 'point-hotspot-heatmap',
        type: 'heatmap',
        source: 'point-places-source',
        layout: {
          visibility: 'none',
        },
        paint: {
          'heatmap-weight': [
            'interpolate',
            ['linear'],
            ['coalesce', ['get', 'timeScore'], 0],
            0,
            0.1,
            20,
            0.5,
            50,
            1,
            100,
            1.6,
          ],
          'heatmap-opacity': 1,
          'heatmap-radius': scaleMapValue(
            [
              'interpolate',
              ['linear'],
              ['zoom'],
              9,
              10,
              11,
              16,
              13,
              24,
              15,
              32,
            ],
            initMapScale
          ),
          'heatmap-intensity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            9,
            0.6,
            13,
            1.2,
          ],
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(0, 0, 0, 0)',
            0.1,
            '#F5D0FE',
            0.5,
            '#E879F9',
            1,
            '#FFFFFF',
          ],
        },
      });

      // 2. Hotspot click targets + faint 4px spot dots + open-card selection ring
      map.addSource('hotspots-source', {
        type: 'geojson',
        data: EMPTY_FEATURE_COLLECTION,
      });
      map.addLayer({
        id: 'hotspots-faint-dots',
        type: 'circle',
        source: 'hotspots-source',
        paint: {
          'circle-radius': scaleMapValue(4, initMapScale),
          'circle-color': 'rgba(255, 255, 255, 0.55)',
          'circle-stroke-width': 0,
        },
      });
      const emptyRingFilter = ['==', ['to-string', ['get', 'id']], '__none__'];
      map.addLayer({
        id: 'hotspots-selection-glow',
        type: 'circle',
        source: 'hotspots-source',
        filter: emptyRingFilter,
        paint: {
          'circle-radius': scaleMapValue(8, initMapScale),
          'circle-color': 'rgba(0, 0, 0, 0)',
          'circle-opacity': 0,
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': scaleMapValue(7, initMapScale),
          'circle-stroke-opacity': 0,
          'circle-blur': 0.65,
        },
      });
      map.addLayer({
        id: 'hotspots-selection-ring',
        type: 'circle',
        source: 'hotspots-source',
        filter: emptyRingFilter,
        paint: {
          'circle-radius': scaleMapValue(10, initMapScale),
          'circle-color': 'rgba(0, 0, 0, 0)',
          'circle-opacity': 0,
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': scaleMapValue(2, initMapScale),
          'circle-stroke-opacity': 0,
        },
      });
      map.addLayer({
        id: 'hotspots-hit-area',
        type: 'circle',
        source: 'hotspots-source',
        paint: {
          'circle-opacity': 0,
          'circle-stroke-opacity': 0,
          'circle-radius': scaleMapValue(
            ['interpolate', ['linear'], ['zoom'], 8, 16, 12, 22, 15, 28],
            initMapScale
          ),
        },
      });
      map.addLayer({
        id: 'point-places-hit-area',
        type: 'circle',
        source: 'point-places-source',
        layout: {
          visibility: 'none',
        },
        paint: {
          'circle-opacity': 0,
          'circle-stroke-opacity': 0,
          'circle-radius': scaleMapValue(
            ['interpolate', ['linear'], ['zoom'], 8, 14, 12, 18, 15, 24],
            initMapScale
          ),
        },
      });

      enforceLayerOrderRef.current?.(map);

      setIsStyleReady(true);
    });

    // Start compact attribution collapsed as an unobtrusive icon in bottom-right
    map.once('load', () => {
      const attribEl = containerRef.current?.querySelector(
        '.maplibregl-ctrl-attrib.maplibregl-compact'
      );
      if (attribEl) {
        attribEl.classList.remove('maplibregl-compact-show');
        attribEl.removeAttribute('open');
      }
    });

    const matchHotspotFromFeature = (feature) => {
      if (!feature) return null;
      const props = feature.properties || {};
      return (
        (scoredHotspotsRef.current || []).find(
          (s) =>
            (props.id != null && s.id != null && String(s.id) === String(props.id)) ||
            s.place_name === props.place_name
        ) || null
      );
    };

    const clearHoverTimer = () => {
      if (hoverTimerRef.current) {
        clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
    };

    const clearCloseTimer = () => {
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
    };

    const resetHoverState = () => {
      clearHoverTimer();
      hoverCandidateIdRef.current = null;
      lastRestPointerRef.current = null;
      map.getCanvas().style.cursor = '';
    };

    const getProjectedPoints = () => {
      if (!isStyleReadyRef.current || viewModeRef.current !== 'district') {
        return [];
      }
      if (!projectedDirtyRef.current && projectedPointsRef.current.length > 0) {
        return projectedPointsRef.current;
      }
      const rect = containerRef.current?.getBoundingClientRect();
      const vw = rect?.width || window.innerWidth;
      const vh = rect?.height || window.innerHeight;
      const list = [];
      for (const spot of scoredHotspotsRef.current || []) {
        const lat = Number(spot.lat);
        const lng = Number(spot.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const pt = map.project([lng, lat]);
        if (pt.x < -40 || pt.x > vw + 40 || pt.y < -40 || pt.y > vh + 40) continue;
        list.push({
          id: spot.id ?? spot.place_name,
          x: pt.x,
          y: pt.y,
          isListed: Boolean(spot.isListed),
          popularity: Number(spot.popularity || 0),
          spot,
        });
      }
      projectedPointsRef.current = list;
      projectedDirtyRef.current = false;
      return list;
    };

    const scheduleHoverClose = () => {
      if (isHotspotPinnedRef.current || !activeHotspotRef.current) return;
      if (closeTimerRef.current) return;
      closeTimerRef.current = setTimeout(() => {
        closeTimerRef.current = null;
        if (!isHotspotPinnedRef.current) {
          callbacksRef.current.onHoverHotspot?.(null);
        }
      }, LEAVE_CLOSE_DELAY);
    };

    const selectExistingHotspot = (spot) => {
      if (!spot) return;
      const pt = map.project([Number(spot.lng), Number(spot.lat)]);
      callbacksRef.current.onScreenPointChange?.({ x: pt.x, y: pt.y });
      callbacksRef.current.onSelectHotspot?.(spot);
    };

    const openHoverHotspot = (spot, pt) => {
      if (!spot) return;
      const proj = pt || map.project([Number(spot.lng), Number(spot.lat)]);
      callbacksRef.current.onScreenPointChange?.({ x: proj.x, y: proj.y });
      callbacksRef.current.onHoverHotspot?.(spot);
    };

    const scheduleHoverTarget = (target, delayMs) => {
      clearHoverTimer();
      const chosen = target;
      const chosenId = String(chosen.id);
      hoverCandidateIdRef.current = chosenId;
      hoverTimerRef.current = setTimeout(() => {
        hoverTimerRef.current = null;
        if (
          !desktopHoverEnabledRef.current ||
          isDraggingRef.current ||
          isMapMovingRef.current
        ) {
          return;
        }
        if (hoverCandidateIdRef.current !== chosenId) return;
        clearCloseTimer();
        openHoverHotspot(chosen.spot, { x: chosen.x, y: chosen.y });
      }, delayMs);
    };

    const evaluatePointer = (pointer) => {
      if (
        !pointer ||
        !desktopHoverEnabledRef.current ||
        !isStyleReadyRef.current ||
        viewModeRef.current !== 'district' ||
        isDraggingRef.current ||
        isMapMovingRef.current
      ) {
        resetHoverState();
        return;
      }

      const target = pickHoverTarget(pointer, getProjectedPoints());
      if (!target) {
        resetHoverState();
        scheduleHoverClose();
        return;
      }

      map.getCanvas().style.cursor = 'pointer';

      const currentActive = activeHotspotRef.current;
      const activeId = currentActive
        ? String(currentActive.id ?? currentActive.place_name)
        : null;
      const targetId = String(target.id);

      // Already showing this dot's card: keep open cleanly and cancel pending leave-close.
      if (activeId === targetId) {
        clearCloseTimer();
        clearHoverTimer();
        hoverCandidateIdRef.current = targetId;
        lastRestPointerRef.current = null;
        return;
      }

      if (!activeId) {
        // No card open: open after 90ms on target.
        if (hoverCandidateIdRef.current !== targetId) {
          lastRestPointerRef.current = pointer;
          scheduleHoverTarget(target, OPEN_DELAY);
        }
        return;
      }

      // Different target while a card is already open: switch only after resting 150ms.
      clearCloseTimer();
      if (hoverCandidateIdRef.current !== targetId) {
        lastRestPointerRef.current = pointer;
        scheduleHoverTarget(target, SWITCH_REST_DELAY);
      } else {
        const prevPt = lastRestPointerRef.current;
        const movedPx = prevPt ? Math.hypot(pointer.x - prevPt.x, pointer.y - prevPt.y) : 0;
        if (movedPx > 2 || !hoverTimerRef.current) {
          lastRestPointerRef.current = pointer;
          scheduleHoverTarget(target, SWITCH_REST_DELAY);
        }
      }
    };

    const hoverMedia = window.matchMedia?.('(hover: hover) and (pointer: fine)');
    const updateCapabilities = () => {
      const hoverOk = Boolean(hoverMedia ? hoverMedia.matches : false);
      const desktopOk = window.innerWidth >= 1024;
      desktopHoverEnabledRef.current = hoverOk && desktopOk;
      setIsDesktopWidth(window.innerWidth >= 768);
      projectedDirtyRef.current = true;
      if (!desktopHoverEnabledRef.current) {
        resetHoverState();
        clearCloseTimer();
      }
    };
    updateCapabilities();

    const handleWindowPointerMove = (e) => {
      if (!desktopHoverEnabledRef.current || viewModeRef.current !== 'district') return;

      const canvas = map.getCanvas();
      const canvasRect = canvas?.getBoundingClientRect();
      if (!canvas || !canvasRect) return;

      const pointer = {
        x: e.clientX - canvasRect.left,
        y: e.clientY - canvasRect.top,
      };

      const hitEl =
        document.elementFromPoint(e.clientX, e.clientY) ||
        (e.target instanceof Element ? e.target : null);
      const isOverCard = Boolean(hitEl?.closest?.('[data-place-card="true"]'));
      const isOnMapCanvas = Boolean(hitEl === canvas || canvas.contains(hitEl));

      if (isOverCard) {
        clearHoverTimer();
        clearCloseTimer();
        hoverCandidateIdRef.current = null;
        lastRestPointerRef.current = null;
        canvas.style.cursor = '';
        return;
      }

      if (!isOnMapCanvas) {
        resetHoverState();
        scheduleHoverClose();
        return;
      }

      evaluatePointer(pointer);
    };

    const handleWindowBlur = () => {
      resetHoverState();
      clearCloseTimer();
    };

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });
    window.addEventListener('resize', updateCapabilities);
    window.addEventListener('blur', handleWindowBlur);
    hoverMedia?.addEventListener?.('change', updateCapabilities);

    map.on('dragstart', () => {
      isDraggingRef.current = true;
      resetHoverState();
    });
    map.on('dragend', () => {
      isDraggingRef.current = false;
      projectedDirtyRef.current = true;
    });
    map.on('movestart', () => {
      isMapMovingRef.current = true;
      resetHoverState();
    });
    map.on('zoomstart', () => {
      isMapMovingRef.current = true;
      resetHoverState();
    });
    map.on('moveend', () => {
      isMapMovingRef.current = false;
      projectedDirtyRef.current = true;
    });
    map.on('zoomend', () => {
      isMapMovingRef.current = false;
      projectedDirtyRef.current = true;
    });

    map.on('click', (e) => {
      clearHoverTimer();
      clearCloseTimer();
      hoverCandidateIdRef.current = null;
      lastRestPointerRef.current = null;

      const points = getProjectedPoints();
      const tapRadius = desktopHoverEnabledRef.current ? HIT_RADIUS : TAP_RADIUS;
      let matchedSpot = pickHoverTarget(e.point, points, tapRadius)?.spot || null;

      if (!matchedSpot && !desktopHoverEnabledRef.current && points.length === 0) {
        const pointHits =
          hasRichPlacesRef.current && map.getLayer('point-places-hit-area')
            ? map.queryRenderedFeatures(e.point, { layers: ['point-places-hit-area'] })
            : [];
        const hotspotHits = map.getLayer('hotspots-hit-area')
          ? map.queryRenderedFeatures(e.point, { layers: ['hotspots-hit-area'] })
          : [];

        if (pointHits.length > 0) {
          const nearestPointFeature = findNearestFeature(pointHits, e.lngLat);
          matchedSpot = matchHotspotFromFeature(nearestPointFeature);
        } else if (hotspotHits.length > 0) {
          const nearestHotspotFeature = findNearestFeature(hotspotHits, e.lngLat);
          matchedSpot = matchHotspotFromFeature(nearestHotspotFeature);
        }
      }

      if (matchedSpot) {
        selectExistingHotspot(matchedSpot);
        return;
      }

      callbacksRef.current.onMapBackgroundClick?.();
    });

    map.on('move', () => {
      projectedDirtyRef.current = true;
      syncActivePoint();
    });

    mapRef.current = map;

    return () => {
      isMounted = false;
      setIsStyleReady(false);
      clearHoverTimer();
      clearCloseTimer();
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('resize', updateCapabilities);
      window.removeEventListener('blur', handleWindowBlur);
      hoverMedia?.removeEventListener?.('change', updateCapabilities);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update district inverted mask, border outline, and camera bounds
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady || viewMode !== 'district' || !district) return;

    const maskSource = map.getSource('district-mask-source');
    const borderSource = map.getSource('district-border-source');
    const maskFeature = buildInvertedMask(district.boundary_geojson);

    if (maskFeature) {
      maskSource?.setData(maskFeature);
      borderSource?.setData(toGeoJsonFeature(district.boundary_geojson));

      const bbox = getBoundingBox(district.boundary_geojson);
      if (bbox) {
        const [south, west, north, east] = bbox;
        map.fitBounds(
          [
            [west, south],
            [east, north],
          ],
          {
            padding: getDistrictFitPadding(),
            duration: 0,
            maxZoom: 13,
          }
        );
        if (theme === 'brutalist' && typeof window !== 'undefined' && window.innerWidth >= 768) {
          map.setZoom(map.getZoom() - 0.15);
        }
      }
    } else {
      maskSource?.setData(EMPTY_FEATURE_COLLECTION);
      borderSource?.setData(EMPTY_FEATURE_COLLECTION);
      const fallbackZoom =
        theme === 'brutalist' && typeof window !== 'undefined' && window.innerWidth >= 768
          ? 11.5 - 0.15
          : 11.5;
      map.jumpTo({
        center: [Number(district.center_lng), Number(district.center_lat)],
        zoom: fallbackZoom,
      });
    }
  }, [isStyleReady, viewMode, district]);

  // Update continuous district-clipped Reversed Viridis surface heat map (when not using point-heatmap dataset)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;

    if (viewMode !== 'district' || !district?.boundary_geojson || hasRichPlaces) {
      if (map.getLayer('district-viridis-heatmap-layer')) {
        map.setLayoutProperty('district-viridis-heatmap-layer', 'visibility', 'none');
      }
      return;
    }

    const heatmap = generateDistrictViridisHeatmap(
      district.boundary_geojson,
      scoredHotspots,
      theme
    );
    if (!heatmap) {
      if (map.getLayer('district-viridis-heatmap-layer')) {
        map.setLayoutProperty('district-viridis-heatmap-layer', 'visibility', 'none');
      }
      return;
    }

    const existingSource = map.getSource('district-viridis-heatmap-source');
    if (existingSource) {
      existingSource.updateImage({
        url: heatmap.url,
        coordinates: heatmap.coordinates,
      });
      if (map.getLayer('district-viridis-heatmap-layer')) {
        map.setLayoutProperty('district-viridis-heatmap-layer', 'visibility', 'visible');
      }
    } else {
      map.addSource('district-viridis-heatmap-source', {
        type: 'image',
        url: heatmap.url,
        coordinates: heatmap.coordinates,
      });
      map.addLayer({
        id: 'district-viridis-heatmap-layer',
        type: 'raster',
        source: 'district-viridis-heatmap-source',
        paint: {
          'raster-opacity': 1,
          'raster-resampling': 'linear',
          'raster-fade-duration': 0,
        },
      });
      enforceLayerOrderRef.current?.(map);
    }
  }, [
    isStyleReady,
    viewMode,
    hasRichPlaces,
    district?.district_name,
    district?.state_name,
    district?.boundary_geojson,
    scoredHotspots,
    isDesktopWidth,
    theme,
  ]);

  // Active-district English place labels + generic score-weighted point heatmap stack
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;

    const isDistrictActive = viewMode === 'district' && Boolean(district);
    const usePointHeatmap = isDistrictActive && Boolean(hasRichPlaces);
    const { placeLabelLayerIds } = layerGroupsRef.current;
    const withinBoundary = isDistrictActive
      ? getWithinBoundaryGeoJson(district?.boundary_geojson)
      : null;

    const mapScale = getBrutalistMapScale(theme);

    if (map.getLayer('district-border-line')) {
      if (usePointHeatmap) {
        map.setPaintProperty('district-border-line', 'line-color', ms.pointHeatmapBorderColor);
        map.setPaintProperty(
          'district-border-line',
          'line-width',
          scaleMapValue(ms.pointHeatmapBorderWidth, mapScale)
        );
      } else {
        map.setPaintProperty('district-border-line', 'line-color', ms.borderLineColor);
        map.setPaintProperty(
          'district-border-line',
          'line-width',
          scaleMapValue(ms.defaultBorderLineWidth, mapScale)
        );
      }
    }

    if (map.getLayer('point-soft-glow-heatmap')) {
      map.setPaintProperty(
        'point-soft-glow-heatmap',
        'heatmap-radius',
        scaleMapValue(
          ['interpolate', ['linear'], ['zoom'], 9, 40, 11, 70, 13, 120, 15, 180],
          mapScale
        )
      );
    }
    if (map.getLayer('point-hotspot-heatmap')) {
      map.setPaintProperty(
        'point-hotspot-heatmap',
        'heatmap-radius',
        scaleMapValue(
          ['interpolate', ['linear'], ['zoom'], 9, 10, 11, 16, 13, 24, 15, 32],
          mapScale
        )
      );
    }
    if (map.getLayer('hotspots-faint-dots')) {
      map.setPaintProperty('hotspots-faint-dots', 'circle-radius', scaleMapValue(4, mapScale));
    }
    if (map.getLayer('hotspots-selection-glow')) {
      map.setPaintProperty(
        'hotspots-selection-glow',
        'circle-stroke-width',
        scaleMapValue(7, mapScale)
      );
    }
    if (map.getLayer('hotspots-selection-ring')) {
      map.setPaintProperty(
        'hotspots-selection-ring',
        'circle-stroke-width',
        scaleMapValue(2, mapScale)
      );
    }
    if (map.getLayer('hotspots-hit-area')) {
      map.setPaintProperty(
        'hotspots-hit-area',
        'circle-radius',
        scaleMapValue(
          ['interpolate', ['linear'], ['zoom'], 8, 16, 12, 22, 15, 28],
          mapScale
        )
      );
    }
    if (map.getLayer('point-places-hit-area')) {
      map.setPaintProperty(
        'point-places-hit-area',
        'circle-radius',
        scaleMapValue(
          ['interpolate', ['linear'], ['zoom'], 8, 14, 12, 18, 15, 24],
          mapScale
        )
      );
    }

    for (const id of placeLabelLayerIds) {
      if (!map.getLayer(id)) continue;
      const defaults = placeLabelDefaultsRef.current[id] || {};
      if (isDistrictActive) {
        const combinedFilter = withinBoundary
          ? defaults.filter
            ? ['all', defaults.filter, ['within', withinBoundary]]
            : ['within', withinBoundary]
          : defaults.filter;
        if (combinedFilter !== undefined) {
          map.setFilter(id, combinedFilter);
        }
        map.setLayoutProperty(id, 'text-field', ENGLISH_PLACE_TEXT_FIELD);
        if (ms.labelTextFont !== null) {
          map.setLayoutProperty(id, 'text-font', ms.labelTextFont);
        }
        if (ms.labelTextSize !== null) {
          map.setLayoutProperty(id, 'text-size', ms.labelTextSize);
        } else if (defaults.textSize !== undefined) {
          map.setLayoutProperty(id, 'text-size', scaleMapValue(defaults.textSize, mapScale));
        }
        if (ms.labelTextTransform !== null) {
          map.setLayoutProperty(id, 'text-transform', ms.labelTextTransform);
        }
        if (ms.labelTextLetterSpacing !== null) {
          map.setLayoutProperty(id, 'text-letter-spacing', ms.labelTextLetterSpacing);
        }
        if (ms.labelTextAnchor !== null) {
          map.setLayoutProperty(id, 'text-anchor', ms.labelTextAnchor);
        }
        if (ms.labelTextOffset !== null) {
          map.setLayoutProperty(id, 'text-offset', ms.labelTextOffset);
        }
        if (ms.labelTextVariableAnchor !== null) {
          map.setLayoutProperty(id, 'text-variable-anchor', ms.labelTextVariableAnchor);
        }
        if (ms.labelTextRadialOffset !== null) {
          map.setLayoutProperty(id, 'text-radial-offset', ms.labelTextRadialOffset);
        }
        map.setPaintProperty(id, 'text-color', ms.labelTextColor);
        map.setPaintProperty(id, 'text-halo-color', ms.labelTextHaloColor);
        map.setPaintProperty(id, 'text-halo-width', ms.labelTextHaloWidth);
        map.setPaintProperty(id, 'text-halo-blur', ms.labelTextHaloBlur);
        map.setLayoutProperty(id, 'visibility', 'visible');
      } else {
        map.setLayoutProperty(id, 'visibility', 'none');
        if (defaults.filter !== undefined) {
          map.setFilter(id, defaults.filter);
        }
        if (defaults.textField !== undefined) {
          map.setLayoutProperty(id, 'text-field', defaults.textField);
        }
        map.setLayoutProperty(id, 'text-font', defaults.textFont);
        if (defaults.textSize !== undefined) {
          map.setLayoutProperty(id, 'text-size', defaults.textSize);
        }
        map.setLayoutProperty(id, 'text-transform', defaults.textTransform ?? 'none');
        map.setLayoutProperty(id, 'text-letter-spacing', defaults.textLetterSpacing ?? 0);
        map.setLayoutProperty(id, 'text-variable-anchor', defaults.textVariableAnchor);
        map.setLayoutProperty(id, 'text-radial-offset', defaults.textRadialOffset);
        if (defaults.textAnchor !== undefined) {
          map.setLayoutProperty(id, 'text-anchor', defaults.textAnchor);
        }
        if (defaults.textOffset !== undefined) {
          map.setLayoutProperty(id, 'text-offset', defaults.textOffset);
        }
        if (defaults.textColor !== undefined) {
          map.setPaintProperty(id, 'text-color', defaults.textColor);
        }
        if (defaults.textHaloColor !== undefined) {
          map.setPaintProperty(id, 'text-halo-color', defaults.textHaloColor);
        }
        if (defaults.textHaloWidth !== undefined) {
          map.setPaintProperty(id, 'text-halo-width', defaults.textHaloWidth);
        }
        if (defaults.textHaloBlur !== undefined) {
          map.setPaintProperty(id, 'text-halo-blur', defaults.textHaloBlur);
        }
      }
    }

    const pointSource = map.getSource('point-places-source');
    if (!usePointHeatmap) {
      for (const layerId of POINT_HEATMAP_LAYER_IDS) {
        if (map.getLayer(layerId)) {
          map.setLayoutProperty(layerId, 'visibility', 'none');
        }
      }
      pointSource?.setData(EMPTY_FEATURE_COLLECTION);
      enforceLayerOrderRef.current?.(map);
      return;
    }

    const features = (scoredHotspots || [])
      .filter((spot) => Number.isFinite(Number(spot.lat)) && Number.isFinite(Number(spot.lng)))
      .map((spot) => ({
        type: 'Feature',
        properties: {
          id: spot.id ?? spot.place_name,
          place_name: spot.place_name,
          timeScore: Number(spot.timeScore ?? spot.crowd_score ?? 0),
          category: spot.category || '',
          chipGroup: spot.chipGroup || '',
        },
        geometry: {
          type: 'Point',
          coordinates: [Number(spot.lng), Number(spot.lat)],
        },
      }));

    const intensityScale = computeHeatmapIntensityScale(scoredHotspots);
    if (map.getLayer('point-soft-glow-heatmap')) {
      map.setPaintProperty('point-soft-glow-heatmap', 'heatmap-intensity', [
        'interpolate',
        ['linear'],
        ['zoom'],
        9,
        0.35 * intensityScale,
        13,
        0.7 * intensityScale,
      ]);
    }
    if (map.getLayer('point-hotspot-heatmap')) {
      map.setPaintProperty('point-hotspot-heatmap', 'heatmap-intensity', [
        'interpolate',
        ['linear'],
        ['zoom'],
        9,
        0.6 * intensityScale,
        13,
        1.2 * intensityScale,
      ]);
    }

    pointSource?.setData({
      type: 'FeatureCollection',
      features,
    });
    for (const layerId of POINT_HEATMAP_LAYER_IDS) {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', 'visible');
      }
    }
    enforceLayerOrderRef.current?.(map);
  }, [
    isStyleReady,
    viewMode,
    hasRichPlaces,
    district?.district_name,
    district?.state_name,
    district?.boundary_geojson,
    scoredHotspots,
    isDesktopWidth,
    theme,
  ]);

  // Update invisible clickable hotspots GeoJSON source
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;

    const hotspotsSource = map.getSource('hotspots-source');
    if (!hotspotsSource) return;

    if (viewMode !== 'district' || !Array.isArray(scoredHotspots) || scoredHotspots.length === 0) {
      hotspotsSource.setData(EMPTY_FEATURE_COLLECTION);
      return;
    }

    const features = scoredHotspots
      .filter((spot) => Number.isFinite(Number(spot.lat)) && Number.isFinite(Number(spot.lng)))
      .map((spot) => {
        const score = Number(spot.crowd_score);
        const viridis = getViridisStyleForScore(score, theme);
        return {
          type: 'Feature',
          properties: {
            id: spot.id ?? spot.place_name,
            place_name: spot.place_name,
            crowd_score: score,
            reason: spot.reason || '',
            category: spot.category || '',
            swatchColor: viridis.dotHex,
          },
          geometry: {
            type: 'Point',
            coordinates: [Number(spot.lng), Number(spot.lat)],
          },
        };
      });

    hotspotsSource.setData({
      type: 'FeatureCollection',
      features,
    });
    projectedDirtyRef.current = true;
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    hoverCandidateIdRef.current = null;
    lastRestPointerRef.current = null;
  }, [isStyleReady, viewMode, scoredHotspots]);

  // Selection ring around whichever dot has an open place card (pan/zoom synced via MapLibre layer)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;
    if (!map.getLayer('hotspots-selection-ring') || !map.getLayer('hotspots-selection-glow')) {
      return;
    }

    if (ringAnimFrameRef.current != null) {
      cancelAnimationFrame(ringAnimFrameRef.current);
      ringAnimFrameRef.current = null;
    }

    const emptyFilter = ['==', ['to-string', ['get', 'id']], '__none__'];
    const ringScale = getBrutalistMapScale(theme);

    if (!activeHotspot || viewMode !== 'district') {
      prevRingTargetIdRef.current = null;
      map.setFilter('hotspots-selection-ring', emptyFilter);
      map.setFilter('hotspots-selection-glow', emptyFilter);
      map.setPaintProperty('hotspots-selection-ring', 'circle-stroke-opacity', 0);
      map.setPaintProperty('hotspots-selection-glow', 'circle-stroke-opacity', 0);
      map.setPaintProperty('hotspots-selection-ring', 'circle-radius', scaleMapValue(10, ringScale));
      map.setPaintProperty('hotspots-selection-glow', 'circle-radius', scaleMapValue(8, ringScale));
      return;
    }

    const selectedId = String(activeHotspot.id ?? activeHotspot.place_name ?? '');
    if (!selectedId) {
      prevRingTargetIdRef.current = null;
      map.setFilter('hotspots-selection-ring', emptyFilter);
      map.setFilter('hotspots-selection-glow', emptyFilter);
      return;
    }

    const spotFilter = ['==', ['to-string', ['get', 'id']], selectedId];
    map.setFilter('hotspots-selection-ring', spotFilter);
    map.setFilter('hotspots-selection-glow', spotFilter);

    const getTargetRadius = () =>
      (typeof window !== 'undefined' && window.innerWidth < 1024 ? 18 : 16) *
      getBrutalistMapScale(theme);

    const applyRingState = (radius, opacityProgress) => {
      if (!map.getLayer('hotspots-selection-ring') || !map.getLayer('hotspots-selection-glow')) {
        return;
      }
      const clampedOpacity = Math.max(0, Math.min(1, opacityProgress));
      const clampedRadius = Math.max(1, radius);
      map.setPaintProperty('hotspots-selection-ring', 'circle-radius', clampedRadius);
      map.setPaintProperty(
        'hotspots-selection-ring',
        'circle-stroke-opacity',
        0.9 * clampedOpacity
      );
      map.setPaintProperty(
        'hotspots-selection-glow',
        'circle-radius',
        Math.max(1, clampedRadius - 2 * getBrutalistMapScale(theme))
      );
      map.setPaintProperty(
        'hotspots-selection-glow',
        'circle-stroke-opacity',
        0.32 * clampedOpacity
      );
    };

    const reduced = Boolean(
      typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    );
    const isSameSpot = prevRingTargetIdRef.current === selectedId;
    prevRingTargetIdRef.current = selectedId;

    if (reduced || isSameSpot) {
      applyRingState(getTargetRadius(), 1);
    } else {
      const startRadius = 10 * ringScale;
      const durationMs = 140;
      let startTime = null;
      applyRingState(startRadius, 0);

      const step = (now) => {
        if (startTime == null) startTime = now;
        const t = Math.max(0, Math.min(1, (now - startTime) / durationMs));
        const eased = 1 - Math.pow(1 - t, 3);
        const currentRadius = startRadius + (getTargetRadius() - startRadius) * eased;
        applyRingState(currentRadius, eased);
        if (t < 1) {
          ringAnimFrameRef.current = requestAnimationFrame(step);
        } else {
          ringAnimFrameRef.current = null;
        }
      };
      ringAnimFrameRef.current = requestAnimationFrame(step);
    }

    const handleResize = () => {
      if (ringAnimFrameRef.current == null && prevRingTargetIdRef.current === selectedId) {
        applyRingState(getTargetRadius(), 1);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      if (ringAnimFrameRef.current != null) {
        cancelAnimationFrame(ringAnimFrameRef.current);
        ringAnimFrameRef.current = null;
      }
    };
  }, [isStyleReady, viewMode, activeHotspot, isDesktopWidth, theme]);

  // Keep screen coordinates synced when activeHotspot changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady || !activeHotspot) return;
    const pt = map.project([Number(activeHotspot.lng), Number(activeHotspot.lat)]);
    onScreenPointChange?.({ x: pt.x, y: pt.y });
  }, [isStyleReady, activeHotspot, onScreenPointChange]);

  // Fly to a place selected from the side panel / sheet (zoom >= 12; mobile places dot at 40% height and waits for moveend)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady || !flyToTarget) return;
    const reduced = Boolean(
      typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    );
    const targetZoom = Math.max(map.getZoom(), Number(flyToTarget.minZoom) || 12);

    if (flyToTarget.mobileFly) {
      const vh = map.getCanvas()?.getBoundingClientRect()?.height || window.innerHeight;
      const offsetY = Math.round(vh * Number(flyToTarget.offsetYRatio ?? -0.1));
      let settled = false;
      const onMoveEnd = () => {
        if (settled) return;
        settled = true;
        callbacksRef.current.onFlyToArrived?.(flyToTarget);
      };
      map.once('moveend', onMoveEnd);
      map.flyTo({
        center: [Number(flyToTarget.lng), Number(flyToTarget.lat)],
        zoom: targetZoom,
        offset: [0, offsetY],
        duration: reduced ? 0 : 650,
        essential: true,
      });
      if (!map.isMoving() && !settled) {
        settled = true;
        map.off('moveend', onMoveEnd);
        callbacksRef.current.onFlyToArrived?.(flyToTarget);
      }
      return () => {
        settled = true;
        map.off('moveend', onMoveEnd);
      };
    }

    map.flyTo({
      center: [Number(flyToTarget.lng), Number(flyToTarget.lat)],
      zoom: targetZoom,
      duration: reduced ? 0 : 750,
      essential: true,
    });
  }, [isStyleReady, flyToTarget]);

  // Smooth minimal map pan when an expanded mobile card wouldn't otherwise fit above/below
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady || !panRequest) return;
    const rect = map.getCanvas()?.getBoundingClientRect();
    const vw = rect?.width || window.innerWidth;
    const vh = rect?.height || window.innerHeight;
    const reduced = Boolean(
      typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    );
    const nextCenter = map.unproject([
      vw / 2 + Number(panRequest.dx || 0),
      vh / 2 + Number(panRequest.dy || 0),
    ]);
    map.easeTo({
      center: nextCenter,
      duration: reduced ? 0 : 250,
      essential: true,
    });
  }, [isStyleReady, panRequest]);

  const shadowGeometry = useMemo(() => {
    if (viewMode !== 'district' || !district?.boundary_geojson) return null;
    const maskFeature = buildInvertedMask(district.boundary_geojson);
    if (!maskFeature) return null;
    return toGeoJsonFeature(district.boundary_geojson);
  }, [viewMode, district?.boundary_geojson]);

  return (
    <>
      <div
        ref={containerRef}
        style={{ backgroundColor: ms.mapBackgroundColor }}
        className="fixed inset-0 w-screen h-screen z-0"
      />
      <DistrictShadow
        map={mapRef.current}
        geometry={shadowGeometry}
        active={ms.showDistrictShadow && isStyleReady && viewMode === 'district' && Boolean(shadowGeometry)}
      />
    </>
  );
}
