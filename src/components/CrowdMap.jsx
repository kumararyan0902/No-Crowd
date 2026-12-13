import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { buildInvertedMask, getBoundingBox, haversineKm } from '../utils/geoHelpers';
import { computeHeatmapIntensityScale } from '../utils/timeProfiles';
import {
  generateDistrictViridisHeatmap,
  getViridisStyleForScore,
} from '../utils/viridisHeatmap';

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
const DEFAULT_BORDER_LINE_WIDTH = ['interpolate', ['linear'], ['zoom'], 8, 1.1, 12, 1.5, 15, 1.8];
const ENGLISH_PLACE_TEXT_FIELD = [
  'coalesce',
  ['get', 'name:en'],
  ['get', 'name_en'],
  ['get', 'name:latin'],
  ['get', 'name'],
];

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
  flyToTarget,
  onSelectHotspot,
  onMapBackgroundClick,
  onScreenPointChange,
}) {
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
  const [isStyleReady, setIsStyleReady] = useState(false);

  const callbacksRef = useRef({
    onSelectHotspot,
    onMapBackgroundClick,
    onScreenPointChange,
  });
  callbacksRef.current = {
    onSelectHotspot,
    onMapBackgroundClick,
    onScreenPointChange,
  };

  const activeHotspotRef = useRef(activeHotspot);
  activeHotspotRef.current = activeHotspot;

  const scoredHotspotsRef = useRef(scoredHotspots);
  scoredHotspotsRef.current = scoredHotspots;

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
    const orderedLayerIds = usePointHeatmap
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
          ...placeLabelLayerIds,
          'hotspots-selected-ring',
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
          ...placeLabelLayerIds,
          'hotspots-selected-ring',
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
      attributionControl: { compact: true },
      pitchWithRotate: false,
      dragRotate: false,
      touchPitch: false,
    });

    map.touchZoomRotate.disableRotation();

    const syncActivePoint = () => {
      const current = activeHotspotRef.current;
      if (current && mapRef.current) {
        const pt = mapRef.current.project([Number(current.lng), Number(current.lat)]);
        callbacksRef.current.onScreenPointChange?.({ x: pt.x, y: pt.y });
      }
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
              textColor: layer.paint?.['text-color'],
              textHaloColor: layer.paint?.['text-halo-color'],
              textHaloWidth: layer.paint?.['text-halo-width'],
              textHaloBlur: layer.paint?.['text-halo-blur'],
            };
          }
          map.setLayoutProperty(layer.id, 'visibility', 'none');
        } else if (layer.type === 'background') {
          backgroundLayerIds.push(layer.id);
          map.setPaintProperty(layer.id, 'background-color', '#0E0E10');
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
          'fill-opacity': 0.50,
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
          'line-color': 'rgba(255, 255, 255, 0.24)',
          'line-width': DEFAULT_BORDER_LINE_WIDTH,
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
          'fill-opacity': 0.08,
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
          'heatmap-opacity': 0.35,
          'heatmap-radius': [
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
          'heatmap-intensity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            9,
            0.35,
            13,
            0.7,
          ],
          'heatmap-color': [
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
          'heatmap-radius': [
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

      // 2. Hotspot click targets + faint 3px spot dots + selected-only focus ring
      map.addSource('hotspots-source', {
        type: 'geojson',
        data: EMPTY_FEATURE_COLLECTION,
      });
      map.addLayer({
        id: 'hotspots-faint-dots',
        type: 'circle',
        source: 'hotspots-source',
        paint: {
          'circle-radius': 4,
          'circle-color': 'rgba(255, 255, 255, 0.55)',
          'circle-stroke-width': 0,
        },
      });
      map.addLayer({
        id: 'hotspots-selected-ring',
        type: 'circle',
        source: 'hotspots-source',
        filter: ['==', ['get', 'id'], ''],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 7, 12, 10, 15, 13],
          'circle-color': 'rgba(255, 255, 255, 0.14)',
          'circle-stroke-color': 'rgba(255, 255, 255, 0.85)',
          'circle-stroke-width': 1.5,
        },
      });
      map.addLayer({
        id: 'hotspots-hit-area',
        type: 'circle',
        source: 'hotspots-source',
        paint: {
          'circle-opacity': 0,
          'circle-stroke-opacity': 0,
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 16, 12, 22, 15, 28],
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
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 14, 12, 18, 15, 24],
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

    const selectExistingHotspot = (spot) => {
      if (!spot) return;
      const pt = map.project([Number(spot.lng), Number(spot.lat)]);
      callbacksRef.current.onScreenPointChange?.({ x: pt.x, y: pt.y });
      callbacksRef.current.onSelectHotspot?.(spot);
    };

    map.on('mousemove', (e) => {
      const queryLayers = hasRichPlacesRef.current
        ? ['point-places-hit-area', 'hotspots-hit-area']
        : ['hotspots-hit-area'];
      const activeLayers = queryLayers.filter((id) => map.getLayer(id));
      const hits =
        activeLayers.length > 0
          ? map.queryRenderedFeatures(e.point, { layers: activeLayers })
          : [];
      map.getCanvas().style.cursor = hits.length > 0 ? 'pointer' : '';
    });

    map.on('click', (e) => {
      const pointHits =
        hasRichPlacesRef.current && map.getLayer('point-places-hit-area')
          ? map.queryRenderedFeatures(e.point, { layers: ['point-places-hit-area'] })
          : [];
      const hotspotHits = map.getLayer('hotspots-hit-area')
        ? map.queryRenderedFeatures(e.point, { layers: ['hotspots-hit-area'] })
        : [];

      if (pointHits.length > 0) {
        const nearestPointFeature = findNearestFeature(pointHits, e.lngLat);
        const matchedSpot = matchHotspotFromFeature(nearestPointFeature);
        if (matchedSpot) {
          selectExistingHotspot(matchedSpot);
          return;
        }
      }

      if (hotspotHits.length > 0) {
        const nearestHotspotFeature = findNearestFeature(hotspotHits, e.lngLat);
        const matchedHotspot = matchHotspotFromFeature(nearestHotspotFeature);
        if (matchedHotspot) {
          selectExistingHotspot(matchedHotspot);
          return;
        }
      }

      callbacksRef.current.onMapBackgroundClick?.();
    });

    map.on('move', syncActivePoint);

    mapRef.current = map;

    return () => {
      isMounted = false;
      setIsStyleReady(false);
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
      }
    } else {
      maskSource?.setData(EMPTY_FEATURE_COLLECTION);
      borderSource?.setData(EMPTY_FEATURE_COLLECTION);
      map.jumpTo({
        center: [Number(district.center_lng), Number(district.center_lat)],
        zoom: 11.5,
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
      scoredHotspots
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

    if (map.getLayer('district-border-line')) {
      if (usePointHeatmap) {
        map.setPaintProperty('district-border-line', 'line-color', 'rgba(255, 255, 255, 0.10)');
        map.setPaintProperty('district-border-line', 'line-width', 1);
      } else {
        map.setPaintProperty('district-border-line', 'line-color', 'rgba(255, 255, 255, 0.24)');
        map.setPaintProperty('district-border-line', 'line-width', DEFAULT_BORDER_LINE_WIDTH);
      }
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
        map.setPaintProperty(id, 'text-color', '#FFFFFF');
        map.setPaintProperty(id, 'text-halo-color', 'rgba(0, 0, 0, 0.85)');
        map.setPaintProperty(id, 'text-halo-width', 1.5);
        map.setPaintProperty(id, 'text-halo-blur', 0.5);
        map.setLayoutProperty(id, 'visibility', 'visible');
      } else {
        map.setLayoutProperty(id, 'visibility', 'none');
        if (defaults.filter !== undefined) {
          map.setFilter(id, defaults.filter);
        }
        if (defaults.textField !== undefined) {
          map.setLayoutProperty(id, 'text-field', defaults.textField);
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
        const viridis = getViridisStyleForScore(score);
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
  }, [isStyleReady, viewMode, scoredHotspots]);

  // Show subtle focus ring only when a hotspot is actively selected
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady || !map.getLayer('hotspots-selected-ring')) return;

    const selectedHotspotId =
      viewMode === 'district' && activeHotspot && !activeHotspot.isPuriPlace
        ? activeHotspot.id ?? activeHotspot.place_name
        : null;

    map.setFilter('hotspots-selected-ring', [
      '==',
      ['get', 'id'],
      selectedHotspotId ?? '',
    ]);
  }, [isStyleReady, viewMode, activeHotspot]);

  // Keep screen coordinates synced when activeHotspot changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady || !activeHotspot) return;
    const pt = map.project([Number(activeHotspot.lng), Number(activeHotspot.lat)]);
    onScreenPointChange?.({ x: pt.x, y: pt.y });
  }, [isStyleReady, activeHotspot, onScreenPointChange]);

  // Fly to a place selected from the side panel (zoom at least 12)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady || !flyToTarget) return;
    const reduced = Boolean(
      typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    );
    map.flyTo({
      center: [Number(flyToTarget.lng), Number(flyToTarget.lat)],
      zoom: Math.max(map.getZoom(), Number(flyToTarget.minZoom) || 12),
      duration: reduced ? 0 : 750,
      essential: true,
    });
  }, [isStyleReady, flyToTarget]);

  return (
    <div
      ref={containerRef}
      style={{ backgroundColor: '#0E0E10' }}
      className="fixed inset-0 w-screen h-screen z-0"
    />
  );
}
