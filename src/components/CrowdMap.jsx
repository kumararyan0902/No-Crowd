import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { LiveRoadsBadge } from "./CrowdLegend.jsx";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  buildInvertedMask,
  getBoundingBox,
  haversineKm,
} from "../utils/geoHelpers";
import {
  computeVisibleNeighbourLabelPoint,
  isValidPolygonClick,
} from "../utils/neighbourLabelPlacement";
import {
  clearNeighbourHoverState,
  computeSafeMaxBounds,
  findNeighbourAtLngLat,
  getBoundsMidpoint,
  getFitPadding,
  getNeighbourSlideDurationMs,
  getSearchFlightDurationMs,
  getSearchFlightOptions,
  getVisibleCenterOffset,
  setNeighbourHoverState,
} from "../utils/mapCamera";
import {
  getCrowdLevel,
  MAX_GLOW_PLACES_PER_CATEGORY,
  selectHeatmapGlowPlaces,
} from "../utils/timeProfiles";
import {
  HIT_RADIUS,
  LEAVE_CLOSE_DELAY,
  OPEN_DELAY,
  SWITCH_REST_DELAY,
  TAP_RADIUS,
  pickHoverTarget,
} from "../utils/hoverTarget";
import { useTheme } from "../theme/ThemeContext.jsx";
import { STATUS_COLORS } from "../utils/statusColors.js";
import {
  supabasePublishableKey,
  supabaseUrl,
} from "../services/supabaseClient.js";
import {
  applyRoadsVisibility,
  buildEstimatedTrafficPaintProps,
  buildTrafficPaintProps,
  buildTrafficTileUrlTemplate,
  isTrafficTileRequestUrl,
  shouldShowTrafficLayer,
  TRAFFIC_CASING_LAYER_ID,
  TRAFFIC_CLOSURE_LAYER_ID,
  TRAFFIC_CONGESTION_BANDS,
  TRAFFIC_CONGESTION_LAYER_IDS,
  TRAFFIC_MAX_ZOOM,
  TRAFFIC_MIN_ZOOM,
  TRAFFIC_REFRESH_MS,
  TRAFFIC_SOURCE_ID,
  TRAFFIC_SOURCE_LAYER,
} from "../utils/trafficLayer.js";
import { loadDistrictRoads } from "../services/districtRoadsLoader.js";
import {
  applyEstimatedRoadTheme,
  ESTIMATED_TRAFFIC_LAYER_IDS,
  ESTIMATED_TRAFFIC_SOURCE_ID,
  joinEstimatedRoadSegments,
  precomputeRoadPieces,
  scoreRoadPieces,
  shouldShowEstimatedTrafficLayer,
} from "../utils/roadEstimate.js";
import { normalizeBoundaryPolygons } from "../utils/trafficClip.js";
import {
  buildClippedTrafficTileUrlTemplate,
  ensureTrafficProtocolRegistered,
  setActiveTrafficClipContext,
} from "../utils/trafficProtocol.js";

if (typeof window !== "undefined" && maplibreWorkerUrl) {
  maplibregl.setWorkerUrl(maplibreWorkerUrl);
}

const INITIAL_CENTER = [85.8245, 20.2961]; // [lng, lat]
const INITIAL_ZOOM = 11.5;

const EMPTY_FEATURE_COLLECTION = {
  type: "FeatureCollection",
  features: [],
};

const PLACE_LABEL_IDS = [
  "place_village",
  "place_town",
  "place_city",
  "place_city_large",
];
const HEATMAP_LAYER_IDS = [
  "heatmap-calm",
  "heatmap-moderate",
  "heatmap-busy",
  "heatmap-super-packed",
];
const BRUTALIST_RING_LAYER_IDS = [
  "brutalist-ring-calm",
  "brutalist-ring-moderate",
  "brutalist-ring-busy",
  "brutalist-ring-super-packed",
];
const PLACE_MAP_LAYER_IDS = [
  "point-base-tint",
  ...HEATMAP_LAYER_IDS,
  ...BRUTALIST_RING_LAYER_IDS,
  "status-dots",
  "glow-dots",
  "selected-dot",
];
const STATUS_SORT_RANK = {
  Closed: 0,
  Calm: 1,
  Moderate: 2,
  Busy: 3,
  "Super Packed": 4,
};
const SHARED_BORDER_LINE_WIDTH = [
  "interpolate",
  ["linear"],
  ["zoom"],
  8,
  1.1,
  12,
  1.5,
  15,
  1.8,
];
const BRUTALIST_BORDER_LINE_WIDTH = [
  "interpolate",
  ["linear"],
  ["zoom"],
  8,
  2.6,
  12,
  3.0,
  15,
  3.5,
];
const SHARED_MASK_FILL_COLOR = "#050506";
const SHARED_MASK_FILL_OPACITY = 0.4;
const SHARED_OCEAN_FILL_COLOR = "#060708";
const SHARED_INLAND_WATER_COLOR = "#1C1E24";
const SHARED_WATERWAY_COLOR = "#19191C";
const SHARED_WATERWAY_OPACITY = 0.9;
const SHARED_ROAD_MAJOR_COLOR = "#484C54";
const SHARED_ROAD_MAJOR_OPACITY = 0.95;
const SHARED_ROAD_MAJOR_WIDTH = [
  "interpolate",
  ["linear"],
  ["zoom"],
  8,
  1.0,
  11,
  1.6,
  14,
  2.8,
];
const SHARED_ROAD_MID_COLOR = "#34373F";
const SHARED_ROAD_MID_OPACITY = 0.85;
const SHARED_ROAD_MID_WIDTH = [
  "interpolate",
  ["linear"],
  ["zoom"],
  8,
  0.6,
  11,
  1.1,
  14,
  2.0,
];
const SHARED_ROAD_MINOR_COLOR = "#25282E";
const SHARED_ROAD_MINOR_OPACITY = 0.75;
const SHARED_ROAD_MINOR_WIDTH = [
  "interpolate",
  ["linear"],
  ["zoom"],
  10,
  0.4,
  13,
  0.8,
  16,
  1.4,
];
const BRUTALIST_ROAD_MINOR_WIDTH = [
  "interpolate",
  ["linear"],
  ["zoom"],
  10,
  0.3,
  13,
  0.6,
  16,
  1.1,
];
const BRUTALIST_ROAD_MINOR_OPACITY = [
  "interpolate",
  ["linear"],
  ["zoom"],
  8,
  0.25,
  11,
  0.48,
  13,
  0.72,
  16,
  0.85,
];
const BRUTALIST_ROAD_MID_OPACITY = [
  "interpolate",
  ["linear"],
  ["zoom"],
  8,
  0.4,
  11,
  0.62,
  14,
  0.82,
];
const MINIMAL_STATUS_DOT_RADIUS = [
  "interpolate",
  ["linear"],
  ["zoom"],
  9,
  1.5,
  11,
  2.2,
  13,
  3,
  15,
  4,
];
const BRUTALIST_STATUS_DOT_RADIUS = [
  "interpolate",
  ["linear"],
  ["zoom"],
  9,
  2.0,
  11,
  2.7,
  13,
  3.5,
  15,
  4.5,
];
const MINIMAL_GLOW_DOT_RADIUS = [
  "interpolate",
  ["linear"],
  ["zoom"],
  9,
  3.2,
  12,
  4,
  15,
  5,
];
const BRUTALIST_GLOW_DOT_RADIUS = [
  "interpolate",
  ["linear"],
  ["zoom"],
  9,
  3.7,
  12,
  4.5,
  15,
  5.5,
];
const MINIMAL_STATUS_DOT_OPACITY = [
  "interpolate",
  ["linear"],
  ["zoom"],
  9,
  0.78,
  11,
  0.84,
  13,
  0.9,
];
const GLOW_RADIUS = [
  "interpolate",
  ["linear"],
  ["zoom"],
  9,
  28,
  11,
  46,
  13,
  72,
  15,
  108,
];
const CALM_HEATMAP_FILTER = ["<", ["coalesce", ["get", "timeScore"], 0], 35];
const MODERATE_HEATMAP_FILTER = [
  "all",
  [">=", ["coalesce", ["get", "timeScore"], 0], 35],
  ["<", ["coalesce", ["get", "timeScore"], 0], 60],
];
const BUSY_HEATMAP_FILTER = [
  "all",
  [">=", ["coalesce", ["get", "timeScore"], 0], 60],
  ["!=", ["get", "level"], "Super Packed"],
];
const SUPER_PACKED_HEATMAP_FILTER = ["==", ["get", "level"], "Super Packed"];
const SHARED_HIT_AREA_RADIUS = [
  "interpolate",
  ["linear"],
  ["zoom"],
  8,
  16,
  12,
  22,
  15,
  28,
];

function buildSoftGlowColor(rgb) {
  return [
    "interpolate",
    ["linear"],
    ["heatmap-density"],
    0,
    `rgba(${rgb}, 0)`,
    0.2,
    `rgba(${rgb}, 0.25)`,
    0.55,
    `rgba(${rgb}, 0.72)`,
    1,
    `rgba(${rgb}, 0.95)`,
  ];
}

function getSpotKey(spot) {
  return String(spot?.id ?? spot?.place_name ?? "");
}

function getStatusLevelForSpot(spot) {
  const score = Number(spot?.timeScore ?? spot?.crowd_score ?? 0);
  return spot?.level || getCrowdLevel(score);
}

function getStatusHexForSpot(spot, activeTheme) {
  const palette = STATUS_COLORS[activeTheme] || STATUS_COLORS.brutalist;
  if (spot?.isClosed) return palette.Closed.hex;
  const level = getStatusLevelForSpot(spot);
  const token = palette[level] || palette.Calm;
  return token.mapFill || token.hex;
}

function getStatusRankForSpot(spot) {
  if (spot?.isClosed) return STATUS_SORT_RANK.Closed;
  const level = getStatusLevelForSpot(spot);
  return STATUS_SORT_RANK[level] ?? STATUS_SORT_RANK.Calm;
}

function getStatusEdgeForSpot(spot, activeTheme) {
  const palette = STATUS_COLORS[activeTheme] || STATUS_COLORS.brutalist;
  if (spot?.isClosed) return palette.Closed.edge;
  const level = getStatusLevelForSpot(spot);
  return (palette[level] || palette.Calm).edge;
}

const ENGLISH_PLACE_TEXT_FIELD = [
  "coalesce",
  ["get", "name:en"],
  ["get", "name_en"],
  ["get", "name:latin"],
  ["get", "name"],
];

const SHARED_PLACE_LABEL_LAYOUT = {
  "text-field": ENGLISH_PLACE_TEXT_FIELD,
  "text-size": 13,
  "text-padding": 1,
  "text-transform": "uppercase",
  "text-letter-spacing": 0.05,
};

const SHARED_PLACE_LABEL_PAINT = {
  "text-halo-width": 1.5,
  "text-halo-blur": 0.5,
};

const MAP_STYLES = {
  minimal: {
    mapBackgroundColor: "#121317",
    maskFillColor: "#0D0D10",
    maskFillOpacity: 1,
    oceanWaterColor: SHARED_OCEAN_FILL_COLOR,
    inlandWaterColor: SHARED_INLAND_WATER_COLOR,
    waterwayColor: SHARED_WATERWAY_COLOR,
    waterwayOpacity: SHARED_WATERWAY_OPACITY,
    roadMajorColor: SHARED_ROAD_MAJOR_COLOR,
    roadMajorOpacity: SHARED_ROAD_MAJOR_OPACITY,
    roadMidColor: SHARED_ROAD_MID_COLOR,
    roadMidOpacity: SHARED_ROAD_MID_OPACITY,
    roadMinorColor: SHARED_ROAD_MINOR_COLOR,
    roadMinorOpacity: SHARED_ROAD_MINOR_OPACITY,
    roadMinorWidth: SHARED_ROAD_MINOR_WIDTH,
    borderLineColor: "rgba(255, 255, 255, 0.28)",
    borderLineWidth: SHARED_BORDER_LINE_WIDTH,
    oceanAboveMask: true,
    useCrispRings: false,
    statusDotRadius: MINIMAL_STATUS_DOT_RADIUS,
    glowDotRadius: MINIMAL_GLOW_DOT_RADIUS,
    dotOpacity: MINIMAL_STATUS_DOT_OPACITY,
    largeDotOpacity: 0.96,
    smallDotStrokeWidth: 0.75,
    largeDotStrokeWidth: 1.25,
    dotStrokeColorOverride: null,
    selectionRingWidth: 2,
    selectionGlowScale: 0.32,
    tempPinLabelColor: "#FFFFFF",
    tempPinLabelHaloColor: "#0A0A0A",
    pointBaseTintOpacity: 0.05,
    calmGlowOpacity: 0.34,
    moderateGlowOpacity: 0.42,
    busyGlowOpacity: 0.5,
    superPackedGlowOpacity: 0.6,
    calmGlowColor: buildSoftGlowColor(STATUS_COLORS.minimal.Calm.rgb),
    moderateGlowColor: buildSoftGlowColor(STATUS_COLORS.minimal.Moderate.rgb),
    busyGlowColor: buildSoftGlowColor(STATUS_COLORS.minimal.Busy.rgb),
    superPackedGlowColor: buildSoftGlowColor(
      STATUS_COLORS.minimal["Super Packed"].rgb,
    ),
    labelTextColor: "#ECEDEF",
    labelTextHaloColor: "#121317",
    labelTextFont: ["Noto Sans Regular"],
    neighbourLineColor: "rgba(255, 255, 255, 0.16)",
    neighbourHoverLineColor: "rgba(255, 255, 255, 0.55)",
    neighbourHoverFillColor: "#FFFFFF",
    neighbourHoverFillOpacity: 0.09,
    neighbourLabelColor: "rgba(236, 237, 239, 0.58)",
    neighbourLabelHaloColor: "#121317",
  },
  brutalist: {
    mapBackgroundColor: "#ECEDEF",
    maskFillColor: "#ECEDEF",
    maskFillOpacity: 1,
    oceanWaterColor: "#C5CBD3",
    inlandWaterColor: "#C5CBD3",
    waterwayColor: "#C5CBD3",
    waterwayOpacity: 0.9,
    roadMajorColor: "#7A7F87",
    roadMajorOpacity: 0.9,
    roadMidColor: "#A7ACB4",
    roadMidOpacity: BRUTALIST_ROAD_MID_OPACITY,
    roadMinorColor: "#CBCED3",
    roadMinorOpacity: BRUTALIST_ROAD_MINOR_OPACITY,
    roadMinorWidth: BRUTALIST_ROAD_MINOR_WIDTH,
    borderLineColor: "#0A0A0A",
    borderLineWidth: BRUTALIST_BORDER_LINE_WIDTH,
    oceanAboveMask: false,
    useCrispRings: true,
    statusDotRadius: BRUTALIST_STATUS_DOT_RADIUS,
    glowDotRadius: BRUTALIST_GLOW_DOT_RADIUS,
    dotOpacity: 1,
    largeDotOpacity: 1,
    smallDotStrokeWidth: 1,
    largeDotStrokeWidth: 2,
    dotStrokeColorOverride: "#0A0A0A",
    selectionRingWidth: 2.5,
    selectionGlowScale: 0,
    tempPinLabelColor: "#0A0A0A",
    tempPinLabelHaloColor: "#ECEDEF",
    pointBaseTintOpacity: 0,
    calmGlowOpacity: 0,
    moderateGlowOpacity: 0,
    busyGlowOpacity: 0,
    superPackedGlowOpacity: 0,
    calmGlowColor: buildSoftGlowColor(STATUS_COLORS.brutalist.Calm.rgb),
    moderateGlowColor: buildSoftGlowColor(STATUS_COLORS.brutalist.Moderate.rgb),
    busyGlowColor: buildSoftGlowColor(STATUS_COLORS.brutalist.Busy.rgb),
    superPackedGlowColor: buildSoftGlowColor(
      STATUS_COLORS.brutalist["Super Packed"].rgb,
    ),
    labelTextColor: "#0A0A0A",
    labelTextHaloColor: "#ECEDEF",
    labelTextFont: ["Noto Sans Bold"],
    neighbourLineColor: "#9CA3AF",
    neighbourHoverLineColor: "#0A0A0A",
    neighbourHoverFillColor: "#0A0A0A",
    neighbourHoverFillOpacity: 0.08,
    neighbourLabelColor: "#555555",
    neighbourLabelHaloColor: "#ECEDEF",
  },
};

function bboxArrayToBounds(bbox) {
  if (!Array.isArray(bbox) || bbox.length !== 4) return null;
  const [south, west, north, east] = bbox.map(Number);
  if (
    !Number.isFinite(south) ||
    !Number.isFinite(west) ||
    !Number.isFinite(north) ||
    !Number.isFinite(east)
  ) {
    return null;
  }
  return [
    [west, south],
    [east, north],
  ];
}

function applyDistrictCameraAndBounds(
  map,
  bboxBounds,
  { resetView, lockOnly = false } = {},
) {
  const container = map.getContainer();
  if (!container || container.clientWidth === 0 || container.clientHeight === 0)
    return null;

  // Release previous district constraints first so small->large switches never clamp
  map.setMaxBounds(null);
  map.setMinZoom(0);

  const padding = getFitPadding(window.innerWidth);
  const fitCam = map.cameraForBounds(bboxBounds, {
    padding,
    maxZoom: 13,
  });
  if (!fitCam) return null;

  const prevCenter = map.getCenter();
  const prevZoom = map.getZoom();

  // Compute exact visible geo-bounds at fitCam (active district only, never neighbours)
  map.jumpTo({
    center: fitCam.center,
    zoom: fitCam.zoom,
    bearing: 0,
    pitch: 0,
  });
  const fitVisible = map.getBounds();
  const safeMaxBounds = computeSafeMaxBounds(fitVisible);

  // Lock zoom-out and panning bounds to the active district
  map.setMinZoom(fitCam.zoom);
  map.setMaxBounds(safeMaxBounds);

  // Preserve current viewport when locking after a slide/flight or resizing while zoomed in
  if (lockOnly) {
    map.jumpTo({
      center: prevCenter,
      zoom: Math.max(prevZoom, fitCam.zoom),
      bearing: 0,
      pitch: 0,
    });
  } else if (!resetView && prevZoom > fitCam.zoom) {
    map.jumpTo({
      center: prevCenter,
      zoom: prevZoom,
      bearing: 0,
      pitch: 0,
    });
  }
  return { fitCam, safeMaxBounds };
}

function getWithinBoundaryGeoJson(geojson) {
  if (!geojson) return null;
  if (geojson.type === "Polygon" || geojson.type === "MultiPolygon") {
    return geojson;
  }
  if (
    geojson.type === "Feature" &&
    (geojson.geometry?.type === "Polygon" ||
      geojson.geometry?.type === "MultiPolygon")
  ) {
    return geojson;
  }
  if (geojson.type === "FeatureCollection") {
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
    const distKm = haversineKm(
      lngLat.lat,
      lngLat.lng,
      Number(coords[1]),
      Number(coords[0]),
    );
    if (distKm < bestDistKm) {
      bestDistKm = distKm;
      best = feature;
    }
  }
  return best;
}

function toGeoJsonFeature(geojson) {
  if (!geojson) return EMPTY_FEATURE_COLLECTION;
  if (geojson.type === "Feature" || geojson.type === "FeatureCollection") {
    return geojson;
  }
  return {
    type: "Feature",
    properties: {},
    geometry: geojson,
  };
}

export default function CrowdMap({
  viewMode,
  district,
  scoredHotspots,
  activeHotspot,
  isHotspotPinned = false,
  flyToTarget,
  panRequest,
  tempPin = null,
  pickedPoint = null,
  isPickingPoint = false,
  onPickPoint,
  neighboursData = [],
  focusedNeighbourKey = null,
  onSelectNeighbour,
  onSelectHotspot,
  onHoverHotspot,
  onMapBackgroundClick,
  onCardSpotOffscreen,
  onFlyToArrived,
  onScreenPointChange,
  activeChip = "All",
  roadsOn = false,
  onRoadsReadyChange,
  onReturnToNow,
  selectedDate = "",
  selectedTime = "",
  onTrafficVisibilityChange,
}) {
  const { theme } = useTheme();
  const ms = MAP_STYLES[theme];

  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const styleLoadedRef = useRef(false);
  const bboxBoundsRef = useRef(null);
  const styleLayersRef = useRef({
    backgroundIds: [],
    oceanWaterIds: [],
    inlandWaterIds: [],
    waterwayIds: [],
    roadIds: [],
    roadMajorIds: [],
    roadMidIds: [],
    roadMinorIds: [],
    bridgeLineIds: [],
    placeLabelIds: [],
  });
  const placeLabelDefaultsRef = useRef({});
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const [isStyleReady, setIsStyleReady] = useState(false);
  const isStyleReadyRef = useRef(false);
  isStyleReadyRef.current = isStyleReady;
  const [isTrafficZoomOk, setIsTrafficZoomOk] = useState(
    INITIAL_ZOOM >= TRAFFIC_MIN_ZOOM,
  );
  const [trafficClockTick, setTrafficClockTick] = useState(0);
  const trafficTileUrlTemplate = buildTrafficTileUrlTemplate(supabaseUrl);
  const districtTrafficKey = district
    ? `${district.state_name || ""}::${district.district_name || ""}`
    : "";
  const normalizedTrafficBoundary = useMemo(
    () => normalizeBoundaryPolygons(district?.boundary_geojson),
    [district?.boundary_geojson],
  );
  const activeTrafficSourceKeyRef = useRef(null);
  const activeTrafficBoundaryRef = useRef(null);
  const trafficClipRevRef = useRef(0);
  const hasTrafficTileConfig = Boolean(
    trafficTileUrlTemplate && supabasePublishableKey,
  );
  const roadsOnRef = useRef(roadsOn);
  roadsOnRef.current = roadsOn;
  const onRoadsReadyChangeRef = useRef(onRoadsReadyChange);
  onRoadsReadyChangeRef.current = onRoadsReadyChange;
  const isDesktopRoads =
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true;
  const roadsChipOverride = isDesktopRoads ? "All" : activeChip;
  const shouldShowTraffic = shouldShowTrafficLayer({
    viewMode,
    isStyleReady,
    activeChip: roadsChipOverride,
    zoom: isTrafficZoomOk ? TRAFFIC_MIN_ZOOM : 0,
    selectedDate,
    selectedTime,
    now: new Date(),
    hasTileConfig: hasTrafficTileConfig,
  });
  const shouldShowEstimatedTraffic =
    !shouldShowTraffic &&
    shouldShowEstimatedTrafficLayer({
      viewMode,
      isStyleReady,
      activeChip: roadsChipOverride,
      zoom: isTrafficZoomOk ? TRAFFIC_MIN_ZOOM : 0,
      selectedDate,
      selectedTime,
      now: new Date(),
    });
  const estimatedRoadsPrecompRef = useRef({ key: null, data: null });
  const showTrafficRef = useRef(shouldShowTraffic);
  showTrafficRef.current = shouldShowTraffic;
  const showEstimatedTrafficRef = useRef(shouldShowEstimatedTraffic);
  showEstimatedTrafficRef.current = shouldShowEstimatedTraffic;

  const syncRoadsVisibility = (map) => {
    if (!map) return;
    const isOn = Boolean(roadsOnRef.current);
    applyRoadsVisibility(map, isOn, {
      showLive: showTrafficRef.current,
      showEstimated: showEstimatedTrafficRef.current,
      estimatedLayerIds: ESTIMATED_TRAFFIC_LAYER_IDS,
    });
  };

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;
    syncRoadsVisibility(map);
  }, [isStyleReady, roadsOn, shouldShowTraffic, shouldShowEstimatedTraffic, theme, districtTrafficKey]);
  const estimatedLoadTokenRef = useRef(0);
  const estimatedRoadsDataRef = useRef(null);
  const shouldShowEstimatedTrafficRef = useRef(shouldShowEstimatedTraffic);
  shouldShowEstimatedTrafficRef.current = shouldShowEstimatedTraffic;
  const mapBackgroundColorRef = useRef(ms.mapBackgroundColor);
  mapBackgroundColorRef.current = ms.mapBackgroundColor;

  const ensureEstimatedRoads = (map) => {
    if (!map) return;
    const geojson = estimatedRoadsDataRef.current;
    if (!geojson) return;

    if (!map.getSource(ESTIMATED_TRAFFIC_SOURCE_ID)) {
      map.addSource(ESTIMATED_TRAFFIC_SOURCE_ID, {
        type: "geojson",
        data: geojson,
      });
    } else {
      map.getSource(ESTIMATED_TRAFFIC_SOURCE_ID).setData(geojson);
    }

    const activeTheme = themeRef.current;
    const activeBg = (MAP_STYLES[activeTheme] || MAP_STYLES.brutalist).mapBackgroundColor;
    const paint = buildEstimatedTrafficPaintProps(activeTheme, activeBg);
    const beforeId = map.getLayer("hotspot-glow-calm")
      ? "hotspot-glow-calm"
      : map.getLayer("hotspot-dots")
        ? "hotspot-dots"
        : undefined;

    const bands = [
      { id: ESTIMATED_TRAFFIC_LAYER_IDS[0], level: "Calm" },
      { id: ESTIMATED_TRAFFIC_LAYER_IDS[1], level: "Moderate" },
      { id: ESTIMATED_TRAFFIC_LAYER_IDS[2], level: "Busy" },
      { id: ESTIMATED_TRAFFIC_LAYER_IDS[3], level: "Super Packed" },
    ];

    let hadExisting = false;
    for (const band of bands) {
      const levelFilter =
        band.level === "Calm"
          ? ["any", ["==", ["get", "level"], "Calm"], ["!", ["has", "level"]]]
          : ["==", ["get", "level"], band.level];
      const filter = [
        "all",
        levelFilter,
        [">=", ["zoom"], ["get", "minZoom"]],
      ];
      if (!map.getLayer(band.id)) {
        map.addLayer(
          {
            id: band.id,
            type: "line",
            source: ESTIMATED_TRAFFIC_SOURCE_ID,
            minzoom: TRAFFIC_MIN_ZOOM,
            filter,
            layout: {
              "line-cap": "round",
              "line-join": "round",
            },
            paint: {
              "line-color": paint.bandColors[band.level],
              "line-width": paint.lineWidth,
              "line-opacity": paint.lineOpacity,
            },
          },
          beforeId,
        );
      } else {
        hadExisting = true;
        map.setFilter(band.id, filter);
      }
    }

    const showEstimatedVisible = Boolean(roadsOnRef.current);

    if (hadExisting) {
      applyEstimatedRoadTheme(map, activeTheme, {
        mapBackgroundColor: activeBg,
        visible: showEstimatedVisible,
      });
    }
    syncRoadsVisibility(map);
  };

  const callbacksRef = useRef({
    onSelectHotspot,
    onHoverHotspot,
    onMapBackgroundClick,
    onCardSpotOffscreen,
    onFlyToArrived,
    onScreenPointChange,
    onSelectNeighbour,
    onPickPoint,
    onTrafficVisibilityChange,
  });
  callbacksRef.current = {
    onSelectHotspot,
    onHoverHotspot,
    onMapBackgroundClick,
    onCardSpotOffscreen,
    onFlyToArrived,
    onScreenPointChange,
    onSelectNeighbour,
    onPickPoint,
    onTrafficVisibilityChange,
  };

  const isPickingPointRef = useRef(isPickingPoint);
  isPickingPointRef.current = isPickingPoint;

  const districtRef = useRef(district);
  districtRef.current = district;
  const neighboursDataRef = useRef(neighboursData);
  neighboursDataRef.current = neighboursData;
  const hoveredNeighbourKeyRef = useRef(null);
  const focusedNeighbourKeyRef = useRef(focusedNeighbourKey);
  focusedNeighbourKeyRef.current = focusedNeighbourKey;
  const isCameraTransitionRef = useRef(false);
  const activeFlyNonceRef = useRef(null);
  const pointerDownRef = useRef({ x: NaN, y: NaN, hadMultiTouch: false });
  const crossFadeFrameRef = useRef(null);
  const prevDistrictKeyForFadeRef = useRef(null);

  const syncHoveredNeighbourDom = (key) => {
    if (containerRef.current) {
      containerRef.current.dataset.hoveredNeighbour = key || "";
    }
  };

  const applyNeighbourHover = (map, nextKey) => {
    const changed = setNeighbourHoverState(
      map,
      hoveredNeighbourKeyRef,
      nextKey,
      "neighbour-source",
    );
    syncHoveredNeighbourDom(hoveredNeighbourKeyRef.current);
    return changed;
  };

  const clearNeighbourHover = (map) => {
    clearNeighbourHoverState(map, hoveredNeighbourKeyRef, "neighbour-source");
    syncHoveredNeighbourDom("");
  };

  const activeHotspotRef = useRef(activeHotspot);
  activeHotspotRef.current = activeHotspot;

  const isHotspotPinnedRef = useRef(isHotspotPinned);
  isHotspotPinnedRef.current = isHotspotPinned;

  const flyToTargetRef = useRef(flyToTarget);
  flyToTargetRef.current = flyToTarget;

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
      backgroundIds,
      inlandWaterIds,
      waterwayIds,
      roadIds,
      oceanWaterIds,
      bridgeLineIds,
      placeLabelIds,
    } = styleLayersRef.current;

    // Unified deterministic bottom-to-top WebGL layer stack for both themes:
    // border sits AFTER ocean water fills and bridge lines, before dots/rings/labels.
    const activeStyle = MAP_STYLES[themeRef.current] || MAP_STYLES.brutalist;
    // In Brutalist pure-white mode, ocean sits below district-mask-fill so outside water fades cleanly to ~#D9D9D9.
    const orderedLayerIds = [
      ...backgroundIds,
      ...(activeStyle.oceanAboveMask ? [] : oceanWaterIds),
      ...inlandWaterIds,
      ...waterwayIds,
      ...roadIds,
      "point-base-tint",
      ...HEATMAP_LAYER_IDS,
      "base-roads-underlay",
      ...(activeStyle.oceanAboveMask ? oceanWaterIds : []),
      ...bridgeLineIds,
      TRAFFIC_CASING_LAYER_ID,
      ...TRAFFIC_CONGESTION_LAYER_IDS,
      TRAFFIC_CLOSURE_LAYER_ID,
      ...ESTIMATED_TRAFFIC_LAYER_IDS,
      "district-mask-fill",
      "neighbour-fill",
      "neighbour-outline",
      "district-border-line",
      ...BRUTALIST_RING_LAYER_IDS,
      "status-dots",
      "glow-dots",
      "hotspots-selection-glow",
      "hotspots-selection-ring",
      "selected-dot",
      "temp-pin-dot",
      "temp-pin-label",
      "picked-point-dot",
      "neighbour-labels",
      ...placeLabelIds,
      "hotspots-hit-area",
    ];

    for (const layerId of orderedLayerIds) {
      if (map.getLayer(layerId)) {
        map.moveLayer(layerId);
      }
    }
  };

  const applyMapTheme = (map, activeTheme) => {
    if (!map) return;
    const activeStyle = MAP_STYLES[activeTheme] || MAP_STYLES.brutalist;
    const {
      backgroundIds,
      oceanWaterIds,
      inlandWaterIds,
      waterwayIds,
      roadMajorIds,
      roadMidIds,
      roadMinorIds,
      placeLabelIds,
    } = styleLayersRef.current;

    for (const id of backgroundIds) {
      if (map.getLayer(id)) {
        map.setPaintProperty(
          id,
          "background-color",
          activeStyle.mapBackgroundColor,
        );
      }
    }

    if (map.getLayer("base-roads-underlay")) {
      const isMinimalTheme = activeTheme === "minimal";
      map.setPaintProperty(
        "base-roads-underlay",
        "line-color",
        isMinimalTheme ? "#4A4F55" : "#B5B5B5",
      );
      map.setPaintProperty("base-roads-underlay", "line-opacity", 1);
    }

    enforceLayerOrder(map);

    for (const id of oceanWaterIds) {
      if (map.getLayer(id)) {
        map.setPaintProperty(id, "fill-color", activeStyle.oceanWaterColor);
        map.setPaintProperty(id, "fill-opacity", 1);
      }
    }

    for (const id of inlandWaterIds) {
      if (map.getLayer(id)) {
        map.setPaintProperty(id, "fill-color", activeStyle.inlandWaterColor);
        map.setPaintProperty(id, "fill-opacity", 1);
      }
    }

    for (const id of waterwayIds) {
      if (map.getLayer(id)) {
        map.setPaintProperty(id, "line-color", activeStyle.waterwayColor);
        map.setPaintProperty(id, "line-opacity", activeStyle.waterwayOpacity);
      }
    }

    const skipTrafficIds = new Set([
      ...ESTIMATED_TRAFFIC_LAYER_IDS,
      TRAFFIC_CASING_LAYER_ID,
      ...TRAFFIC_CONGESTION_LAYER_IDS,
      TRAFFIC_CLOSURE_LAYER_ID,
    ]);

    for (const id of roadMajorIds) {
      if (skipTrafficIds.has(id)) continue;
      if (map.getLayer(id)) {
        map.setPaintProperty(id, "line-color", activeStyle.roadMajorColor);
        map.setPaintProperty(id, "line-opacity", activeStyle.roadMajorOpacity);
        map.setPaintProperty(id, "line-width", SHARED_ROAD_MAJOR_WIDTH);
      }
    }

    for (const id of roadMidIds) {
      if (skipTrafficIds.has(id)) continue;
      if (map.getLayer(id)) {
        map.setPaintProperty(id, "line-color", activeStyle.roadMidColor);
        map.setPaintProperty(id, "line-opacity", activeStyle.roadMidOpacity);
        map.setPaintProperty(id, "line-width", SHARED_ROAD_MID_WIDTH);
      }
    }

    for (const id of roadMinorIds) {
      if (skipTrafficIds.has(id)) continue;
      if (map.getLayer(id)) {
        map.setPaintProperty(id, "line-color", activeStyle.roadMinorColor);
        map.setPaintProperty(id, "line-opacity", activeStyle.roadMinorOpacity);
        map.setPaintProperty(id, "line-width", activeStyle.roadMinorWidth);
      }
    }

    if (map.getLayer("district-mask-fill")) {
      map.setPaintProperty(
        "district-mask-fill",
        "fill-color",
        activeStyle.maskFillColor,
      );
      map.setPaintProperty(
        "district-mask-fill",
        "fill-opacity",
        activeStyle.maskFillOpacity,
      );
    }

    if (map.getLayer("district-border-line")) {
      map.setPaintProperty(
        "district-border-line",
        "line-color",
        activeStyle.borderLineColor,
      );
      map.setPaintProperty(
        "district-border-line",
        "line-width",
        activeStyle.borderLineWidth,
      );
    }

    if (map.getLayer("temp-pin-label")) {
      map.setPaintProperty(
        "temp-pin-label",
        "text-color",
        activeStyle.tempPinLabelColor,
      );
      map.setPaintProperty(
        "temp-pin-label",
        "text-halo-color",
        activeStyle.tempPinLabelHaloColor,
      );
    }

    if (map.getLayer("neighbour-fill")) {
      map.setPaintProperty(
        "neighbour-fill",
        "fill-color",
        activeStyle.neighbourHoverFillColor,
      );
      map.setPaintProperty("neighbour-fill", "fill-opacity", [
        "case",
        ["boolean", ["feature-state", "hover"], false],
        activeStyle.neighbourHoverFillOpacity,
        0,
      ]);
    }
    if (map.getLayer("neighbour-outline")) {
      map.setPaintProperty("neighbour-outline", "line-color", [
        "case",
        ["boolean", ["feature-state", "hover"], false],
        activeStyle.neighbourHoverLineColor,
        activeStyle.neighbourLineColor,
      ]);
      map.setPaintProperty("neighbour-outline", "line-width", [
        "case",
        ["boolean", ["feature-state", "hover"], false],
        2.2,
        1.25,
      ]);
    }
    if (map.getLayer("neighbour-labels")) {
      map.setPaintProperty(
        "neighbour-labels",
        "text-color",
        activeStyle.neighbourLabelColor,
      );
      map.setPaintProperty(
        "neighbour-labels",
        "text-halo-color",
        activeStyle.neighbourLabelHaloColor,
      );
    }

    if (map.getLayer("point-base-tint")) {
      map.setPaintProperty(
        "point-base-tint",
        "fill-opacity",
        activeStyle.pointBaseTintOpacity,
      );
    }

    if (map.getLayer("heatmap-calm")) {
      map.setPaintProperty(
        "heatmap-calm",
        "heatmap-opacity",
        activeStyle.calmGlowOpacity,
      );
      map.setPaintProperty(
        "heatmap-calm",
        "heatmap-color",
        activeStyle.calmGlowColor,
      );
    }

    if (map.getLayer("heatmap-moderate")) {
      map.setPaintProperty(
        "heatmap-moderate",
        "heatmap-opacity",
        activeStyle.moderateGlowOpacity,
      );
      map.setPaintProperty(
        "heatmap-moderate",
        "heatmap-color",
        activeStyle.moderateGlowColor,
      );
    }

    if (map.getLayer("heatmap-busy")) {
      map.setPaintProperty(
        "heatmap-busy",
        "heatmap-opacity",
        activeStyle.busyGlowOpacity,
      );
      map.setPaintProperty(
        "heatmap-busy",
        "heatmap-color",
        activeStyle.busyGlowColor,
      );
    }

    if (map.getLayer("heatmap-super-packed")) {
      map.setPaintProperty(
        "heatmap-super-packed",
        "heatmap-opacity",
        activeStyle.superPackedGlowOpacity,
      );
      map.setPaintProperty(
        "heatmap-super-packed",
        "heatmap-color",
        activeStyle.superPackedGlowColor,
      );
    }

    const isDistrictActive = viewModeRef.current === "district";
    for (const id of HEATMAP_LAYER_IDS) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(
          id,
          "visibility",
          isDistrictActive && !activeStyle.useCrispRings ? "visible" : "none",
        );
      }
    }
    for (const id of BRUTALIST_RING_LAYER_IDS) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(
          id,
          "visibility",
          isDistrictActive && activeStyle.useCrispRings ? "visible" : "none",
        );
      }
    }

    const strokeColorExpr = activeStyle.dotStrokeColorOverride || ["get", "statusEdge"];
    if (map.getLayer("status-dots")) {
      map.setPaintProperty("status-dots", "circle-radius", activeStyle.statusDotRadius);
      map.setPaintProperty("status-dots", "circle-opacity", activeStyle.dotOpacity);
      map.setPaintProperty("status-dots", "circle-stroke-width", activeStyle.smallDotStrokeWidth);
      map.setPaintProperty("status-dots", "circle-stroke-color", strokeColorExpr);
    }
    if (map.getLayer("glow-dots")) {
      map.setPaintProperty("glow-dots", "circle-radius", activeStyle.glowDotRadius);
      map.setPaintProperty("glow-dots", "circle-opacity", activeStyle.largeDotOpacity);
      map.setPaintProperty("glow-dots", "circle-stroke-width", activeStyle.largeDotStrokeWidth);
      map.setPaintProperty("glow-dots", "circle-stroke-color", strokeColorExpr);
    }
    if (map.getLayer("hotspots-selection-ring")) {
      map.setPaintProperty(
        "hotspots-selection-ring",
        "circle-stroke-width",
        activeStyle.selectionRingWidth,
      );
    }

    for (const id of placeLabelIds) {
      if (!map.getLayer(id)) continue;
      for (const [prop, val] of Object.entries(SHARED_PLACE_LABEL_LAYOUT)) {
        map.setLayoutProperty(id, prop, val);
      }
      map.setLayoutProperty(id, "text-font", activeStyle.labelTextFont);
      for (const [prop, val] of Object.entries(SHARED_PLACE_LABEL_PAINT)) {
        map.setPaintProperty(id, prop, val);
      }
      map.setPaintProperty(id, "text-color", activeStyle.labelTextColor);
      map.setPaintProperty(
        id,
        "text-halo-color",
        activeStyle.labelTextHaloColor,
      );
    }

    syncRoadsVisibility(map);
  };

  const enforceLayerOrderRef = useRef(enforceLayerOrder);
  enforceLayerOrderRef.current = enforceLayerOrder;
  const applyMapThemeRef = useRef(applyMapTheme);
  applyMapThemeRef.current = applyMapTheme;

  // Initialize MapLibre GL JS with OpenFreeMap Dark vector tiles
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    let isMounted = true;
    ensureTrafficProtocolRegistered(maplibregl);
    const initialCenter = district
      ? [
          Number(district.center_lng) || INITIAL_CENTER[0],
          Number(district.center_lat) || INITIAL_CENTER[1],
        ]
      : INITIAL_CENTER;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: "https://tiles.openfreemap.org/styles/dark",
      center: initialCenter,
      zoom: INITIAL_ZOOM,
      renderWorldCopies: false,
      attributionControl: false,
      pitchWithRotate: false,
      dragRotate: false,
      touchPitch: false,
      transformRequest: (url) => {
        if (
          supabasePublishableKey &&
          isTrafficTileRequestUrl(url, supabaseUrl)
        ) {
          return {
            url,
            headers: {
              apikey: supabasePublishableKey,
            },
          };
        }
        return { url };
      },
    });

    map.touchZoomRotate.disableRotation();

    const syncActivePoint = () => {
      const current = activeHotspotRef.current;
      if (!current || !mapRef.current) return;
      const pt = mapRef.current.project([
        Number(current.lng),
        Number(current.lat),
      ]);
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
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

    const handleEstimatedRoadsStyleLoad = () => {
      if (!isMounted) return;
      ensureEstimatedRoads(map);
    };
    map.on("style.load", handleEstimatedRoadsStyleLoad);

    map.on("style.load", () => {
      if (!isMounted) return;

      map.setProjection?.({ type: "mercator" });

      const style = map.getStyle();
      const layers = style?.layers || [];
      const backgroundIds = [];
      const oceanWaterIds = [];
      const inlandWaterIds = [];
      const waterwayIds = [];
      const roadIds = [];
      const roadMajorIds = [];
      const roadMidIds = [];
      const roadMinorIds = [];
      const bridgeLineIds = [];

      for (const layer of layers) {
        const src = String(layer["source-layer"] || "").toLowerCase();
        const id = String(layer.id || "").toLowerCase();
        if (
          src === "building" ||
          id.includes("building") ||
          layer.type === "fill-extrusion"
        ) {
          map.setLayoutProperty(layer.id, "visibility", "none");
          continue;
        }
        if (layer.type === "symbol") {
          if (PLACE_LABEL_IDS.includes(layer.id)) {
            placeLabelDefaultsRef.current[layer.id] = {
              filter: layer.filter ?? null,
            };
          }
          map.setLayoutProperty(layer.id, "visibility", "none");
        } else if (layer.type === "background") {
          backgroundIds.push(layer.id);
        } else if (layer.type === "fill") {
          if (src === "water" || id.includes("water")) {
            const baseFilter = layer.filter ?? null;
            const oceanFilter = baseFilter
              ? ["all", baseFilter, ["==", ["get", "class"], "ocean"]]
              : ["==", ["get", "class"], "ocean"];
            const inlandFilter = baseFilter
              ? ["all", baseFilter, ["!=", ["get", "class"], "ocean"]]
              : ["!=", ["get", "class"], "ocean"];

            // Above-heatmap stack: keep ocean only so inland water tanks/ponds
            // never draw dark shapes on top of the glowing heatmap.
            map.setFilter(layer.id, oceanFilter);
            map.setLayoutProperty(layer.id, "visibility", "visible");
            oceanWaterIds.push(layer.id);

            // Render inland water (e.g. Chilika Lake) cleanly underneath the heatmap stack.
            const inlandLayerId = `${layer.id}-inland-underlay`;
            if (!map.getLayer(inlandLayerId) && layer.source) {
              map.addLayer({
                id: inlandLayerId,
                type: "fill",
                source: layer.source,
                ...(layer["source-layer"]
                  ? { "source-layer": layer["source-layer"] }
                  : {}),
                ...(layer.minzoom !== undefined
                  ? { minzoom: layer.minzoom }
                  : {}),
                ...(layer.maxzoom !== undefined
                  ? { maxzoom: layer.maxzoom }
                  : {}),
                filter: inlandFilter,
                paint: {
                  "fill-color": SHARED_INLAND_WATER_COLOR,
                  "fill-opacity": 1,
                  "fill-antialias": false,
                },
              });
              inlandWaterIds.push(inlandLayerId);
            }
          } else {
            map.setLayoutProperty(layer.id, "visibility", "none");
          }
        } else if (layer.type === "line") {
          if (src === "waterway") {
            waterwayIds.push(layer.id);
          } else if (
            src === "transportation" &&
            !id.includes("rail") &&
            !id.includes("ferry") &&
            !id.includes("aerial")
          ) {
            if (id.includes("casing")) {
              map.setLayoutProperty(layer.id, "visibility", "none");
            } else {
              if (id.includes("bridge")) {
                bridgeLineIds.push(layer.id);
              } else {
                roadIds.push(layer.id);
              }

              if (
                id.includes("motorway") ||
                id.includes("trunk") ||
                id.includes("primary")
              ) {
                roadMajorIds.push(layer.id);
              } else if (id.includes("secondary") || id.includes("tertiary")) {
                roadMidIds.push(layer.id);
              } else {
                roadMinorIds.push(layer.id);
              }
            }
          } else {
            map.setLayoutProperty(layer.id, "visibility", "none");
          }
        } else {
          map.setLayoutProperty(layer.id, "visibility", "none");
        }
      }

      const placeLabelIds = PLACE_LABEL_IDS.filter((id) =>
        layers.some((layer) => layer.id === id && layer.type === "symbol"),
      );

      styleLayersRef.current = {
        backgroundIds,
        oceanWaterIds,
        inlandWaterIds,
        waterwayIds,
        roadIds,
        roadMajorIds,
        roadMidIds,
        roadMinorIds,
        bridgeLineIds,
        placeLabelIds,
      };

      const activeStyle = MAP_STYLES[themeRef.current] || MAP_STYLES.brutalist;

      // Major & connecting OpenFreeMap roads in neutral grey, drawn under traffic lines
      // and masked outside the active district by district-mask-fill.
      const transportLayer = layers.find(
        (layer) =>
          layer.type === "line" &&
          String(layer["source-layer"] || "").toLowerCase() ===
            "transportation" &&
          layer.source,
      );
      if (transportLayer && !map.getLayer("base-roads-underlay")) {
        const isMinimalInitial = themeRef.current === "minimal";
        map.addLayer({
          id: "base-roads-underlay",
          type: "line",
          source: transportLayer.source,
          "source-layer": "transportation",
          minzoom: TRAFFIC_MIN_ZOOM,
          filter: [
            "match",
            ["get", "class"],
            ["motorway", "trunk", "primary", "secondary", "tertiary"],
            true,
            false,
          ],
          layout: {
            "line-cap": "round",
            "line-join": "round",
            visibility: "none",
          },
          paint: {
            "line-color": isMinimalInitial ? "#4A4F55" : "#B5B5B5",
            "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.2, 14, 2.6],
            "line-opacity": 1,
          },
        });
      }

      // 1. District boundary spotlight mask + border source
      map.addSource("district-mask-source", {
        type: "geojson",
        data: EMPTY_FEATURE_COLLECTION,
      });
      map.addLayer({
        id: "district-mask-fill",
        type: "fill",
        source: "district-mask-source",
        paint: {
          "fill-color": SHARED_MASK_FILL_COLOR,
          "fill-opacity": SHARED_MASK_FILL_OPACITY,
        },
      });

      map.addSource("neighbour-source", {
        type: "geojson",
        data: EMPTY_FEATURE_COLLECTION,
        promoteId: "districtKey",
      });
      map.addLayer({
        id: "neighbour-fill",
        type: "fill",
        source: "neighbour-source",
        paint: {
          "fill-color": activeStyle.neighbourHoverFillColor,
          "fill-opacity": [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            activeStyle.neighbourHoverFillOpacity,
            0,
          ],
        },
      });
      map.addLayer({
        id: "neighbour-outline",
        type: "line",
        source: "neighbour-source",
        paint: {
          "line-color": [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            activeStyle.neighbourHoverLineColor,
            activeStyle.neighbourLineColor,
          ],
          "line-width": [
            "case",
            ["boolean", ["feature-state", "hover"], false],
            2.2,
            1.25,
          ],
        },
      });
      map.addSource("neighbour-labels-source", {
        type: "geojson",
        data: EMPTY_FEATURE_COLLECTION,
      });
      map.addLayer({
        id: "neighbour-labels",
        type: "symbol",
        source: "neighbour-labels-source",
        layout: {
          "text-field": ["get", "name"],
          "text-size": 11,
          "text-font": ["Noto Sans Regular"],
          "text-transform": "uppercase",
          "text-letter-spacing": 0.06,
          "text-padding": 2,
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": activeStyle.neighbourLabelColor,
          "text-halo-color": activeStyle.neighbourLabelHaloColor,
          "text-halo-width": 1.25,
          "text-halo-blur": 0.4,
        },
      });

      map.addSource("district-border-source", {
        type: "geojson",
        data: EMPTY_FEATURE_COLLECTION,
      });
      map.addLayer({
        id: "district-border-line",
        type: "line",
        source: "district-border-source",
        paint: {
          "line-color": activeStyle.borderLineColor,
          "line-width": SHARED_BORDER_LINE_WIDTH,
        },
      });

      // 1b. District base tint + soft status-colored glows (best-known ~40, crowd hubs, and selected place)
      map.addLayer({
        id: "point-base-tint",
        type: "fill",
        source: "district-border-source",
        layout: {
          visibility: "none",
        },
        paint: {
          "fill-color": STATUS_COLORS.brutalist.Calm.fill,
          "fill-opacity": activeStyle.pointBaseTintOpacity,
        },
      });
      map.addSource("place-glow-source", {
        type: "geojson",
        data: EMPTY_FEATURE_COLLECTION,
      });
      map.addLayer({
        id: "heatmap-calm",
        type: "heatmap",
        source: "place-glow-source",
        filter: CALM_HEATMAP_FILTER,
        layout: {
          visibility: "none",
        },
        paint: {
          "heatmap-weight": 1,
          "heatmap-opacity": activeStyle.calmGlowOpacity,
          "heatmap-radius": GLOW_RADIUS,
          "heatmap-intensity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            9,
            0.95,
            13,
            1.25,
          ],
          "heatmap-color": activeStyle.calmGlowColor,
        },
      });
      map.addLayer({
        id: "heatmap-moderate",
        type: "heatmap",
        source: "place-glow-source",
        filter: MODERATE_HEATMAP_FILTER,
        layout: {
          visibility: "none",
        },
        paint: {
          "heatmap-weight": 1,
          "heatmap-opacity": activeStyle.moderateGlowOpacity,
          "heatmap-radius": GLOW_RADIUS,
          "heatmap-intensity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            9,
            0.95,
            13,
            1.25,
          ],
          "heatmap-color": activeStyle.moderateGlowColor,
        },
      });
      map.addLayer({
        id: "heatmap-busy",
        type: "heatmap",
        source: "place-glow-source",
        filter: BUSY_HEATMAP_FILTER,
        layout: {
          visibility: "none",
        },
        paint: {
          "heatmap-weight": 1,
          "heatmap-opacity": activeStyle.busyGlowOpacity,
          "heatmap-radius": GLOW_RADIUS,
          "heatmap-intensity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            9,
            1,
            13,
            1.3,
          ],
          "heatmap-color": activeStyle.busyGlowColor,
        },
      });
      map.addLayer({
        id: "heatmap-super-packed",
        type: "heatmap",
        source: "place-glow-source",
        filter: SUPER_PACKED_HEATMAP_FILTER,
        layout: {
          visibility: "none",
        },
        paint: {
          "heatmap-weight": 1,
          "heatmap-opacity": activeStyle.superPackedGlowOpacity,
          "heatmap-radius": GLOW_RADIUS,
          "heatmap-intensity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            9,
            1.1,
            13,
            1.4,
          ],
          "heatmap-color": activeStyle.superPackedGlowColor,
        },
      });

      map.addLayer({
        id: "brutalist-ring-calm",
        type: "circle",
        source: "place-glow-source",
        filter: CALM_HEATMAP_FILTER,
        layout: { visibility: "none" },
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 9, 13, 15, 15, 20],
          "circle-color": STATUS_COLORS.brutalist.Calm.mapFill,
          "circle-opacity": 0.14,
          "circle-stroke-color": STATUS_COLORS.brutalist.Calm.mapFill,
          "circle-stroke-width": 1.5,
          "circle-stroke-opacity": 0.62,
        },
      });
      map.addLayer({
        id: "brutalist-ring-moderate",
        type: "circle",
        source: "place-glow-source",
        filter: MODERATE_HEATMAP_FILTER,
        layout: { visibility: "none" },
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 11, 13, 18, 15, 24],
          "circle-color": STATUS_COLORS.brutalist.Moderate.fill,
          "circle-opacity": 0.18,
          "circle-stroke-color": STATUS_COLORS.brutalist.Moderate.fill,
          "circle-stroke-width": 2.0,
          "circle-stroke-opacity": 0.9,
        },
      });
      map.addLayer({
        id: "brutalist-ring-busy",
        type: "circle",
        source: "place-glow-source",
        filter: BUSY_HEATMAP_FILTER,
        layout: { visibility: "none" },
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 13, 13, 22, 15, 28],
          "circle-color": STATUS_COLORS.brutalist.Busy.fill,
          "circle-opacity": 0.22,
          "circle-stroke-color": STATUS_COLORS.brutalist.Busy.fill,
          "circle-stroke-width": 2.5,
          "circle-stroke-opacity": 0.95,
        },
      });
      map.addLayer({
        id: "brutalist-ring-super-packed",
        type: "circle",
        source: "place-glow-source",
        filter: SUPER_PACKED_HEATMAP_FILTER,
        layout: { visibility: "none" },
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 16, 13, 26, 15, 34],
          "circle-color": STATUS_COLORS.brutalist["Super Packed"].fill,
          "circle-opacity": 0.28,
          "circle-stroke-color": STATUS_COLORS.brutalist["Super Packed"].fill,
          "circle-stroke-width": 3.25,
          "circle-stroke-opacity": 1.0,
        },
      });

      // 2. Every place as a status-colored dot + larger glow dots + selection ring/dot + click target
      map.addSource("hotspots-source", {
        type: "geojson",
        data: EMPTY_FEATURE_COLLECTION,
      });
      map.addLayer({
        id: "status-dots",
        type: "circle",
        source: "hotspots-source",
        filter: ["!=", ["get", "isGlow"], true],
        layout: {
          visibility: "none",
          "circle-sort-key": ["get", "statusRank"],
        },
        paint: {
          "circle-radius": activeStyle.statusDotRadius,
          "circle-color": ["get", "statusColor"],
          "circle-opacity": activeStyle.dotOpacity,
          "circle-stroke-width": activeStyle.smallDotStrokeWidth,
          "circle-stroke-color": activeStyle.dotStrokeColorOverride || ["get", "statusEdge"],
        },
      });
      map.addLayer({
        id: "glow-dots",
        type: "circle",
        source: "hotspots-source",
        filter: ["==", ["get", "isGlow"], true],
        layout: {
          visibility: "none",
          "circle-sort-key": ["get", "statusRank"],
        },
        paint: {
          "circle-radius": activeStyle.glowDotRadius,
          "circle-color": ["get", "statusColor"],
          "circle-opacity": activeStyle.largeDotOpacity,
          "circle-stroke-width": activeStyle.largeDotStrokeWidth,
          "circle-stroke-color": activeStyle.dotStrokeColorOverride || ["get", "statusEdge"],
        },
      });
      const emptyRingFilter = ["==", ["to-string", ["get", "id"]], "__none__"];
      map.addLayer({
        id: "hotspots-selection-glow",
        type: "circle",
        source: "hotspots-source",
        filter: emptyRingFilter,
        paint: {
          "circle-radius": 8,
          "circle-color": "rgba(0, 0, 0, 0)",
          "circle-opacity": 0,
          "circle-stroke-color": "#FFFFFF",
          "circle-stroke-width": 7,
          "circle-stroke-opacity": 0,
          "circle-blur": 0.65,
        },
      });
      map.addLayer({
        id: "hotspots-selection-ring",
        type: "circle",
        source: "hotspots-source",
        filter: emptyRingFilter,
        paint: {
          "circle-radius": 10,
          "circle-color": "rgba(0, 0, 0, 0)",
          "circle-opacity": 0,
          "circle-stroke-color": "#FFFFFF",
          "circle-stroke-width": 2,
          "circle-stroke-opacity": 0,
        },
      });
      map.addLayer({
        id: "selected-dot",
        type: "circle",
        source: "hotspots-source",
        filter: emptyRingFilter,
        layout: {
          visibility: "none",
        },
        paint: {
          "circle-radius": 5.5,
          "circle-color": "#FFFFFF",
          "circle-opacity": 1,
          "circle-stroke-width": 1.75,
          "circle-stroke-color": "rgba(18, 19, 23, 0.9)",
        },
      });
      map.addSource("temp-pin-source", {
        type: "geojson",
        data: EMPTY_FEATURE_COLLECTION,
      });
      map.addLayer({
        id: "temp-pin-dot",
        type: "circle",
        source: "temp-pin-source",
        paint: {
          "circle-radius": 7,
          "circle-color": "#FFFFFF",
          "circle-opacity": 1,
          "circle-stroke-width": 2.5,
          "circle-stroke-color": "#0A0A0A",
        },
      });
      map.addLayer({
        id: "temp-pin-label",
        type: "symbol",
        source: "temp-pin-source",
        layout: {
          "text-field": ["get", "name"],
          "text-size": 12,
          "text-font": ["Noto Sans Bold"],
          "text-offset": [0, -1.4],
          "text-anchor": "bottom",
          "text-allow-overlap": true,
        },
        paint: {
          "text-color": "#FFFFFF",
          "text-halo-color": "#0A0A0A",
          "text-halo-width": 1.5,
        },
      });
      map.addSource("picked-point-source", {
        type: "geojson",
        data: EMPTY_FEATURE_COLLECTION,
      });
      map.addLayer({
        id: "picked-point-dot",
        type: "circle",
        source: "picked-point-source",
        paint: {
          "circle-radius": 8,
          "circle-color": STATUS_COLORS.brutalist.Moderate.fill,
          "circle-opacity": 1,
          "circle-stroke-width": 2.5,
          "circle-stroke-color": "#0A0A0A",
        },
      });
      map.addLayer({
        id: "hotspots-hit-area",
        type: "circle",
        source: "hotspots-source",
        paint: {
          "circle-opacity": 0,
          "circle-stroke-opacity": 0,
          "circle-radius": SHARED_HIT_AREA_RADIUS,
        },
      });

      enforceLayerOrderRef.current?.(map);
    syncRoadsVisibility(map);
      applyMapThemeRef.current?.(map, themeRef.current);

      styleLoadedRef.current = true;
      setIsStyleReady(true);
    });

    const matchHotspotFromFeature = (feature) => {
      if (!feature) return null;
      const props = feature.properties || {};
      return (
        (scoredHotspotsRef.current || []).find(
          (s) =>
            (props.id != null &&
              s.id != null &&
              String(s.id) === String(props.id)) ||
            s.place_name === props.place_name,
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
      map.getCanvas().style.cursor = "";
    };

    const getProjectedPoints = () => {
      if (!isStyleReadyRef.current || viewModeRef.current !== "district") {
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
        if (pt.x < -40 || pt.x > vw + 40 || pt.y < -40 || pt.y > vh + 40)
          continue;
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
        viewModeRef.current !== "district" ||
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

      map.getCanvas().style.cursor = "pointer";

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
        const movedPx = prevPt
          ? Math.hypot(pointer.x - prevPt.x, pointer.y - prevPt.y)
          : 0;
        if (movedPx > 2 || !hoverTimerRef.current) {
          lastRestPointerRef.current = pointer;
          scheduleHoverTarget(target, SWITCH_REST_DELAY);
        }
      }
    };

    const hoverMedia = window.matchMedia?.(
      "(hover: hover) and (pointer: fine)",
    );
    const updateCapabilities = () => {
      const hoverOk = Boolean(hoverMedia ? hoverMedia.matches : false);
      const desktopOk = window.innerWidth >= 1024;
      desktopHoverEnabledRef.current = hoverOk && desktopOk;
      projectedDirtyRef.current = true;
      if (!desktopHoverEnabledRef.current) {
        resetHoverState();
        clearCloseTimer();
        if (!focusedNeighbourKeyRef.current) {
          clearNeighbourHover(map);
        }
      }
    };
    updateCapabilities();

    const handleWindowPointerMove = (e) => {
      if (e.pointerType === "touch") {
        clearNeighbourHover(map);
        return;
      }
      if (!desktopHoverEnabledRef.current || viewModeRef.current !== "district")
        return;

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
        canvas.style.cursor = "";
        if (!focusedNeighbourKeyRef.current) clearNeighbourHover(map);
        return;
      }

      if (!isOnMapCanvas) {
        resetHoverState();
        scheduleHoverClose();
        if (!focusedNeighbourKeyRef.current) clearNeighbourHover(map);
        return;
      }

      if (isPickingPointRef.current) {
        if (!focusedNeighbourKeyRef.current) clearNeighbourHover(map);
        resetHoverState();
        map.getCanvas().style.cursor = "crosshair";
        return;
      }

      evaluatePointer(pointer);

      // Neighbour polygon hover (place dot cursor always wins; feature-state by stable state/district ID)
      if (isDraggingRef.current || isMapMovingRef.current) {
        if (!focusedNeighbourKeyRef.current) clearNeighbourHover(map);
        return;
      }

      const dotHit = pickHoverTarget(pointer, getProjectedPoints(), HIT_RADIUS);
      if (dotHit) {
        if (!focusedNeighbourKeyRef.current) clearNeighbourHover(map);
        return;
      }

      const lngLat = map.unproject([pointer.x, pointer.y]);
      const hitKey = findNeighbourAtLngLat(
        lngLat.lat,
        lngLat.lng,
        districtRef.current?.boundary_geojson,
        neighboursDataRef.current,
      );
      if (hitKey) {
        applyNeighbourHover(map, hitKey);
        canvas.style.cursor = "pointer";
      } else if (!focusedNeighbourKeyRef.current) {
        clearNeighbourHover(map);
      }
    };

    const handleCanvasPointerDown = (e) => {
      pointerDownRef.current = {
        x: e.clientX,
        y: e.clientY,
        hadMultiTouch: false,
      };
      if (e.pointerType === "touch") {
        clearNeighbourHover(map);
      }
    };
    const handleCanvasTouchStart = (e) => {
      if (e.touches && e.touches.length > 1) {
        pointerDownRef.current.hadMultiTouch = true;
      }
      clearNeighbourHover(map);
    };
    const handleCanvasPointerLeave = () => {
      if (!focusedNeighbourKeyRef.current) {
        clearNeighbourHover(map);
      }
      map.getCanvas().style.cursor = "";
    };
    const handleDocumentMouseLeave = () => {
      resetHoverState();
      if (!focusedNeighbourKeyRef.current) {
        clearNeighbourHover(map);
      }
    };
    const canvasEl = map.getCanvas();
    canvasEl?.addEventListener("pointerdown", handleCanvasPointerDown, {
      passive: true,
    });
    canvasEl?.addEventListener("touchstart", handleCanvasTouchStart, {
      passive: true,
    });
    canvasEl?.addEventListener("pointerleave", handleCanvasPointerLeave, {
      passive: true,
    });
    canvasEl?.addEventListener("pointercancel", handleCanvasPointerLeave, {
      passive: true,
    });

    const handleWindowBlur = () => {
      resetHoverState();
      clearCloseTimer();
      clearNeighbourHover(map);
    };

    window.addEventListener("pointermove", handleWindowPointerMove, {
      passive: true,
    });
    document.addEventListener("mouseleave", handleDocumentMouseLeave);
    window.addEventListener("resize", updateCapabilities);
    window.addEventListener("blur", handleWindowBlur);
    hoverMedia?.addEventListener?.("change", updateCapabilities);

    map.on("dragstart", () => {
      isDraggingRef.current = true;
      resetHoverState();
      clearNeighbourHover(map);
    });
    map.on("dragend", () => {
      isDraggingRef.current = false;
      projectedDirtyRef.current = true;
    });
    map.on("movestart", () => {
      isMapMovingRef.current = true;
      resetHoverState();
      clearNeighbourHover(map);
    });
    map.on("zoomstart", () => {
      isMapMovingRef.current = true;
      resetHoverState();
      clearNeighbourHover(map);
    });
    const updateNeighbourLabels = () => {
      const labelSrc = map.getSource("neighbour-labels-source");
      if (!labelSrc || viewModeRef.current !== "district") return;
      const b = map.getBounds();
      const viewBounds = {
        south: b.getSouth(),
        west: b.getWest(),
        north: b.getNorth(),
        east: b.getEast(),
      };
      const features = [];
      for (const nb of neighboursDataRef.current || []) {
        const pt = computeVisibleNeighbourLabelPoint(
          nb,
          nb.boundary_geojson,
          viewBounds,
        );
        if (!pt) continue;
        features.push({
          type: "Feature",
          properties: {
            districtKey: nb.districtKey,
            name: nb.district,
          },
          geometry: { type: "Point", coordinates: pt },
        });
      }
      labelSrc.setData({ type: "FeatureCollection", features });
    };

    map.on("moveend", () => {
      isMapMovingRef.current = false;
      projectedDirtyRef.current = true;
      updateNeighbourLabels();
      const z = map.getZoom();
      setIsTrafficZoomOk((prev) => {
        const next = z >= TRAFFIC_MIN_ZOOM;
        return prev === next ? prev : next;
      });
      if (containerRef.current) {
        containerRef.current.dataset.mapZoom = z.toFixed(2);
      }
    });
    map.on("zoomend", () => {
      isMapMovingRef.current = false;
      projectedDirtyRef.current = true;
      const z = map.getZoom();
      setIsTrafficZoomOk((prev) => {
        const next = z >= TRAFFIC_MIN_ZOOM;
        return prev === next ? prev : next;
      });
      if (containerRef.current) {
        containerRef.current.dataset.mapZoom = z.toFixed(2);
      }
    });

    map.on("click", (e) => {
      clearHoverTimer();
      clearCloseTimer();
      hoverCandidateIdRef.current = null;
      lastRestPointerRef.current = null;

      // While picking a point for a suggestion, map clicks only mark coordinates.
      // Never switch districts, open place cards, or move to a neighbour.
      if (isPickingPointRef.current) {
        const origEv = e.originalEvent;
        const clickAllowed = isValidPolygonClick({
          downX: pointerDownRef.current.x,
          downY: pointerDownRef.current.y,
          upX: origEv?.clientX,
          upY: origEv?.clientY,
          hadMultiTouch: pointerDownRef.current.hadMultiTouch,
        });
        if (clickAllowed) {
          callbacksRef.current.onPickPoint?.({
            lat: Number(e.lngLat.lat),
            lng: Number(e.lngLat.lng),
          });
        }
        return;
      }

      const points = getProjectedPoints();
      const tapRadius = desktopHoverEnabledRef.current
        ? HIT_RADIUS
        : TAP_RADIUS;
      let matchedSpot =
        pickHoverTarget(e.point, points, tapRadius)?.spot || null;

      if (
        !matchedSpot &&
        !desktopHoverEnabledRef.current &&
        points.length === 0
      ) {
        const hotspotHits = map.getLayer("hotspots-hit-area")
          ? map.queryRenderedFeatures(e.point, {
              layers: ["hotspots-hit-area"],
            })
          : [];

        if (hotspotHits.length > 0) {
          const nearestHotspotFeature = findNearestFeature(
            hotspotHits,
            e.lngLat,
          );
          matchedSpot = matchHotspotFromFeature(nearestHotspotFeature);
        }
      }

      // Priority 1: place dot always wins over neighbour polygon beneath it.
      if (matchedSpot) {
        selectExistingHotspot(matchedSpot);
        return;
      }

      // Priority 2: click/tap on direct neighbour switches active district (drag/pinch guarded).
      const origEv = e.originalEvent;
      const clickAllowed = isValidPolygonClick({
        downX: pointerDownRef.current.x,
        downY: pointerDownRef.current.y,
        upX: origEv?.clientX,
        upY: origEv?.clientY,
        hadMultiTouch: pointerDownRef.current.hadMultiTouch,
      });
      if (clickAllowed) {
        const hitKey = findNeighbourAtLngLat(
          e.lngLat.lat,
          e.lngLat.lng,
          districtRef.current?.boundary_geojson,
          neighboursDataRef.current,
        );
        if (hitKey) {
          clearNeighbourHover(map);
          callbacksRef.current.onSelectNeighbour?.(hitKey);
          return;
        }
      }

      callbacksRef.current.onMapBackgroundClick?.();
    });

    map.on("move", () => {
      projectedDirtyRef.current = true;
      syncActivePoint();
    });

    const mapContainer = containerRef.current;
    let lastWidth = mapContainer.clientWidth;
    let lastHeight = mapContainer.clientHeight;
    let resizeDebounceTimer = null;
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver((entries) => {
            const entry = entries[0];
            if (!entry) return;
            const newWidth = Math.round(entry.contentRect.width);
            const newHeight = Math.round(entry.contentRect.height);
            if (newWidth === 0 || newHeight === 0) return;
            if (
              Math.abs(newWidth - lastWidth) <= 2 &&
              Math.abs(newHeight - lastHeight) <= 80
            ) {
              return;
            }
            lastWidth = newWidth;
            lastHeight = newHeight;
            if (resizeDebounceTimer !== null) {
              clearTimeout(resizeDebounceTimer);
            }
            resizeDebounceTimer = setTimeout(() => {
              resizeDebounceTimer = null;
              if (
                !isMounted ||
                !styleLoadedRef.current ||
                viewModeRef.current !== "district"
              ) {
                return;
              }
              if (bboxBoundsRef.current && !isCameraTransitionRef.current) {
                map.resize();
                applyDistrictCameraAndBounds(map, bboxBoundsRef.current, {
                  resetView: false,
                });
                syncActivePoint();
                if (containerRef.current) {
                  containerRef.current.dataset.mapZoom = map.getZoom().toFixed(2);
                }
              }
            }, 120);
          })
        : null;
    resizeObserver?.observe(mapContainer);

    mapRef.current = map;

    return () => {
      isMounted = false;
      styleLoadedRef.current = false;
      setIsStyleReady(false);
      clearHoverTimer();
      clearCloseTimer();
      if (resizeDebounceTimer !== null) {
        clearTimeout(resizeDebounceTimer);
        resizeDebounceTimer = null;
      }
      resizeObserver?.disconnect();
      if (crossFadeFrameRef.current !== null) {
        cancelAnimationFrame(crossFadeFrameRef.current);
        crossFadeFrameRef.current = null;
      }
      canvasEl?.removeEventListener("pointerdown", handleCanvasPointerDown);
      canvasEl?.removeEventListener("touchstart", handleCanvasTouchStart);
      canvasEl?.removeEventListener("pointerleave", handleCanvasPointerLeave);
      canvasEl?.removeEventListener("pointercancel", handleCanvasPointerLeave);
      window.removeEventListener("pointermove", handleWindowPointerMove);
      document.removeEventListener("mouseleave", handleDocumentMouseLeave);
      window.removeEventListener("resize", updateCapabilities);
      window.removeEventListener("blur", handleWindowBlur);
      hoverMedia?.removeEventListener?.("change", updateCapabilities);
      map.off("style.load", handleEstimatedRoadsStyleLoad);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Apply theme-only paint/layout changes in-place (zero remount, zero tile reload)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoadedRef.current) return;

    applyMapThemeRef.current?.(map, theme);
    const activeBg = (MAP_STYLES[theme] || MAP_STYLES.brutalist).mapBackgroundColor;
    applyEstimatedRoadTheme(map, theme, {
      mapBackgroundColor: activeBg,
      visible: Boolean(roadsOnRef.current),
    });
    syncRoadsVisibility(map);
  }, [theme]);

  const scaleCircleRadiusExpr = (expr, factor) => {
    if (typeof expr === "number") return expr * factor;
    if (Array.isArray(expr) && expr[0] === "interpolate") {
      // Scale output stops in ["interpolate", ["linear"], ["zoom"], z1, r1, z2, r2, ...]
      return expr.map((item, idx) =>
        idx >= 3 && idx % 2 === 0 && typeof item === "number" ? item * factor : item,
      );
    }
    return expr;
  };

  const triggerDotsAnimation = (map, mode = "load") => {
    if (!map) return;
    const reduced = prefersReducedMotion();
    const activeTheme = themeRef.current;
    const activeStyle = MAP_STYLES[activeTheme] || MAP_STYLES.brutalist;
    const isMinimal = activeTheme === "minimal";
    const dotLayers = [
      { id: "status-dots", radius: activeStyle.statusDotRadius, opacity: activeStyle.dotOpacity },
      { id: "glow-dots", radius: activeStyle.glowDotRadius, opacity: activeStyle.largeDotOpacity },
    ];

    if (reduced) {
      for (const layer of dotLayers) {
        if (!map.getLayer(layer.id)) continue;
        map.setPaintProperty(layer.id, "circle-opacity-transition", { duration: 0, delay: 0 });
        map.setPaintProperty(layer.id, "circle-radius-transition", { duration: 0, delay: 0 });
        map.setPaintProperty(layer.id, "circle-opacity", layer.opacity);
        map.setPaintProperty(layer.id, "circle-radius", layer.radius);
      }
      return;
    }

    if (mode === "filter") {
      for (const layer of dotLayers) {
        if (!map.getLayer(layer.id)) continue;
        map.setPaintProperty(layer.id, "circle-radius-transition", { duration: 0, delay: 0 });
        map.setPaintProperty(layer.id, "circle-radius", scaleCircleRadiusExpr(layer.radius, 0.7));
      }
      requestAnimationFrame(() => {
        for (const layer of dotLayers) {
          if (!map.getLayer(layer.id)) continue;
          map.setPaintProperty(layer.id, "circle-radius-transition", { duration: 300, delay: 0 });
          map.setPaintProperty(layer.id, "circle-radius", layer.radius);
        }
      });
      return;
    }

    // Load animation: Minimal fades in with glow (600ms); Brutalist grows from 30% to 100% (500ms)
    if (isMinimal) {
      for (const layer of dotLayers) {
        if (!map.getLayer(layer.id)) continue;
        map.setPaintProperty(layer.id, "circle-opacity-transition", { duration: 0, delay: 0 });
        map.setPaintProperty(layer.id, "circle-opacity", 0);
      }
      requestAnimationFrame(() => {
        for (const layer of dotLayers) {
          if (!map.getLayer(layer.id)) continue;
          map.setPaintProperty(layer.id, "circle-opacity-transition", { duration: 600, delay: 0 });
          map.setPaintProperty(layer.id, "circle-opacity", layer.opacity);
        }
      });
    } else {
      for (const layer of dotLayers) {
        if (!map.getLayer(layer.id)) continue;
        map.setPaintProperty(layer.id, "circle-radius-transition", { duration: 0, delay: 0 });
        map.setPaintProperty(layer.id, "circle-radius", scaleCircleRadiusExpr(layer.radius, 0.3));
      }
      requestAnimationFrame(() => {
        for (const layer of dotLayers) {
          if (!map.getLayer(layer.id)) continue;
          map.setPaintProperty(layer.id, "circle-radius-transition", { duration: 500, delay: 0 });
          map.setPaintProperty(layer.id, "circle-radius", layer.radius);
        }
      });
    }
  };

  // Trigger a short 300ms grow on date, time, or category change
  const filterAnimInitRef = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;
    if (!filterAnimInitRef.current) {
      filterAnimInitRef.current = true;
      return;
    }
    triggerDotsAnimation(map, "filter");
  }, [isStyleReady, selectedDate, selectedTime, activeChip]);

  // Update district inverted mask, border outline, and camera bounds
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady || viewMode !== "district" || !district) return;

    const maskSource = map.getSource("district-mask-source");
    const borderSource = map.getSource("district-border-source");
    const maskFeature = buildInvertedMask(district.boundary_geojson);

    if (maskFeature) {
      maskSource?.setData(maskFeature);
      if (map.getLayer("district-mask-fill")) {
        map.setLayoutProperty("district-mask-fill", "visibility", "visible");
      }
      borderSource?.setData(toGeoJsonFeature(district.boundary_geojson));

      const bbox = getBoundingBox(district.boundary_geojson);
      if (bbox) {
        const [south, west, north, east] = bbox;
        const bboxBounds = [
          [west, south],
          [east, north],
        ];
        bboxBoundsRef.current = bboxBounds;
        const flyReq = flyToTargetRef.current;
        const hasPendingCustomCam =
          isCameraTransitionRef.current ||
          (flyReq &&
            (Number.isFinite(Number(flyReq.zoom)) ||
              flyReq.keepZoom === true ||
              flyReq.mode === "ease" ||
              flyReq.mode === "district-fit" ||
              flyReq.mode === "search-fly"));
        if (!hasPendingCustomCam) {
          applyDistrictCameraAndBounds(map, bboxBounds, { resetView: true });
          const z = map.getZoom();
          setIsTrafficZoomOk((prev) => {
            const next = z >= TRAFFIC_MIN_ZOOM;
            return prev === next ? prev : next;
          });
          if (containerRef.current) {
            containerRef.current.dataset.mapZoom = z.toFixed(2);
          }
        }
      } else {
        bboxBoundsRef.current = null;
      }
    } else {
      bboxBoundsRef.current = null;
      maskSource?.setData(EMPTY_FEATURE_COLLECTION);
      if (map.getLayer("district-mask-fill")) {
        map.setLayoutProperty("district-mask-fill", "visibility", "none");
      }
      borderSource?.setData(EMPTY_FEATURE_COLLECTION);
      map.setMaxBounds(null);
      map.setMinZoom(0);
      map.jumpTo({
        center: [Number(district.center_lng), Number(district.center_lat)],
        zoom: INITIAL_ZOOM,
        bearing: 0,
        pitch: 0,
      });
    }
  }, [
    isStyleReady,
    viewMode,
    district?.district_name,
    district?.state_name,
    district?.boundary_geojson,
    district?.center_lat,
    district?.center_lng,
  ]);

  // Active-district English place labels + unified dot/glow layer visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;

    const isDistrictActive = viewMode === "district" && Boolean(district);
    const { placeLabelIds } = styleLayersRef.current;
    const withinBoundary = isDistrictActive
      ? getWithinBoundaryGeoJson(district?.boundary_geojson)
      : null;

    for (const id of placeLabelIds) {
      if (!map.getLayer(id)) continue;
      const defaults = placeLabelDefaultsRef.current[id] || {};
      if (isDistrictActive) {
        const combinedFilter = withinBoundary
          ? defaults.filter
            ? ["all", defaults.filter, ["within", withinBoundary]]
            : ["within", withinBoundary]
          : defaults.filter;
        if (combinedFilter !== undefined) {
          map.setFilter(id, combinedFilter);
        }
        map.setLayoutProperty(id, "visibility", "visible");
      } else {
        map.setLayoutProperty(id, "visibility", "none");
        if (defaults.filter !== undefined) {
          map.setFilter(id, defaults.filter);
        }
      }
    }

    const activeStyle = MAP_STYLES[themeRef.current] || MAP_STYLES.brutalist;
    const visibility = isDistrictActive ? "visible" : "none";
    for (const layerId of PLACE_MAP_LAYER_IDS) {
      if (!map.getLayer(layerId)) continue;
      if (HEATMAP_LAYER_IDS.includes(layerId)) {
        map.setLayoutProperty(
          layerId,
          "visibility",
          isDistrictActive && !activeStyle.useCrispRings ? "visible" : "none",
        );
      } else if (BRUTALIST_RING_LAYER_IDS.includes(layerId)) {
        map.setLayoutProperty(
          layerId,
          "visibility",
          isDistrictActive && activeStyle.useCrispRings ? "visible" : "none",
        );
      } else {
        map.setLayoutProperty(layerId, "visibility", visibility);
      }
    }
    enforceLayerOrderRef.current?.(map);
    syncRoadsVisibility(map);
  }, [
    isStyleReady,
    viewMode,
    district?.district_name,
    district?.state_name,
    district?.boundary_geojson,
  ]);

  // Populate soft-glow source (~40 best-known places, crowd hubs, and selected place)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;

    const glowSource = map.getSource("place-glow-source");
    if (!glowSource) return;

    if (
      viewMode !== "district" ||
      !Array.isArray(scoredHotspots) ||
      scoredHotspots.length === 0
    ) {
      glowSource.setData(EMPTY_FEATURE_COLLECTION);
      return;
    }

    const selectedId = activeHotspot ? getSpotKey(activeHotspot) : null;
    const glowPlaces = selectHeatmapGlowPlaces(
      scoredHotspots,
      MAX_GLOW_PLACES_PER_CATEGORY,
      {
        selectedId,
      },
    );
    const features = glowPlaces.map((spot) => ({
      type: "Feature",
      properties: {
        id: spot.id ?? spot.place_name,
        place_name: spot.place_name,
        timeScore: Number(spot.timeScore ?? spot.crowd_score ?? 0),
        level: getStatusLevelForSpot(spot),
        category: spot.category || "",
        chipGroup: spot.chipGroup || "",
      },
      geometry: {
        type: "Point",
        coordinates: [Number(spot.lng), Number(spot.lat)],
      },
    }));

    glowSource.setData({
      type: "FeatureCollection",
      features,
    });
  }, [isStyleReady, viewMode, scoredHotspots, activeHotspot]);

  // Populate hotspots source with every place as a status-colored dot + click target
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;

    const hotspotsSource = map.getSource("hotspots-source");
    if (!hotspotsSource) return;

    if (
      viewMode !== "district" ||
      !Array.isArray(scoredHotspots) ||
      scoredHotspots.length === 0
    ) {
      hotspotsSource.setData(EMPTY_FEATURE_COLLECTION);
      return;
    }

    const glowIdSet = new Set(
      selectHeatmapGlowPlaces(scoredHotspots, MAX_GLOW_PLACES_PER_CATEGORY).map(
        (spot) => getSpotKey(spot),
      ),
    );

    const features = scoredHotspots
      .filter(
        (spot) =>
          Number.isFinite(Number(spot.lat)) &&
          Number.isFinite(Number(spot.lng)),
      )
      .map((spot) => {
        const score = Number(spot.crowd_score);
        const isGlow = glowIdSet.has(getSpotKey(spot));
        const statusColor = getStatusHexForSpot(spot, theme);
        const statusEdge = getStatusEdgeForSpot(spot, theme);
        const statusRank = getStatusRankForSpot(spot);
        return {
          type: "Feature",
          properties: {
            id: spot.id ?? spot.place_name,
            place_name: spot.place_name,
            crowd_score: score,
            timeScore: Number(spot.timeScore ?? score),
            reason: spot.reason || "",
            category: spot.category || "",
            statusColor,
            statusEdge,
            statusRank,
            isGlow,
          },
          geometry: {
            type: "Point",
            coordinates: [Number(spot.lng), Number(spot.lat)],
          },
        };
      })
      .sort((a, b) => a.properties.statusRank - b.properties.statusRank);

    hotspotsSource.setData({
      type: "FeatureCollection",
      features,
    });
    projectedDirtyRef.current = true;
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    hoverCandidateIdRef.current = null;
    lastRestPointerRef.current = null;
  }, [isStyleReady, viewMode, theme, scoredHotspots]);

  // Selection ring, glow, and dot colored to match the status on the open card
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;
    if (
      !map.getLayer("hotspots-selection-ring") ||
      !map.getLayer("hotspots-selection-glow")
    ) {
      return;
    }

    if (ringAnimFrameRef.current != null) {
      cancelAnimationFrame(ringAnimFrameRef.current);
      ringAnimFrameRef.current = null;
    }

    const emptyFilter = ["==", ["to-string", ["get", "id"]], "__none__"];

    if (!activeHotspot || viewMode !== "district") {
      prevRingTargetIdRef.current = null;
      map.setFilter("hotspots-selection-ring", emptyFilter);
      map.setFilter("hotspots-selection-glow", emptyFilter);
      if (map.getLayer("selected-dot")) {
        map.setFilter("selected-dot", emptyFilter);
      }
      map.setPaintProperty(
        "hotspots-selection-ring",
        "circle-stroke-opacity",
        0,
      );
      map.setPaintProperty(
        "hotspots-selection-glow",
        "circle-stroke-opacity",
        0,
      );
      map.setPaintProperty("hotspots-selection-ring", "circle-radius", 10);
      map.setPaintProperty("hotspots-selection-glow", "circle-radius", 8);
      return;
    }

    const selectedId = String(
      activeHotspot.id ?? activeHotspot.place_name ?? "",
    );
    if (!selectedId) {
      prevRingTargetIdRef.current = null;
      map.setFilter("hotspots-selection-ring", emptyFilter);
      map.setFilter("hotspots-selection-glow", emptyFilter);
      if (map.getLayer("selected-dot")) {
        map.setFilter("selected-dot", emptyFilter);
      }
      return;
    }

    const selectionColor = getStatusHexForSpot(activeHotspot, theme);
    const spotFilter = ["==", ["to-string", ["get", "id"]], selectedId];
    map.setPaintProperty(
      "hotspots-selection-ring",
      "circle-stroke-color",
      selectionColor,
    );
    map.setPaintProperty(
      "hotspots-selection-glow",
      "circle-stroke-color",
      selectionColor,
    );
    if (map.getLayer("selected-dot")) {
      map.setPaintProperty("selected-dot", "circle-color", selectionColor);
      map.setFilter("selected-dot", spotFilter);
    }

    map.setFilter("hotspots-selection-ring", spotFilter);
    map.setFilter("hotspots-selection-glow", spotFilter);

    const getTargetRadius = () =>
      typeof window !== "undefined" && window.innerWidth < 1024 ? 18 : 16;

    const applyRingState = (radius, opacityProgress) => {
      if (
        !map.getLayer("hotspots-selection-ring") ||
        !map.getLayer("hotspots-selection-glow")
      ) {
        return;
      }
      const clampedOpacity = Math.max(0, Math.min(1, opacityProgress));
      const clampedRadius = Math.max(1, radius);
      map.setPaintProperty(
        "hotspots-selection-ring",
        "circle-radius",
        clampedRadius,
      );
      map.setPaintProperty(
        "hotspots-selection-ring",
        "circle-stroke-opacity",
        0.9 * clampedOpacity,
      );
      map.setPaintProperty(
        "hotspots-selection-glow",
        "circle-radius",
        Math.max(1, clampedRadius - 2),
      );
      const activeStyle = MAP_STYLES[themeRef.current] || MAP_STYLES.brutalist;
      map.setPaintProperty(
        "hotspots-selection-glow",
        "circle-stroke-opacity",
        activeStyle.selectionGlowScale * clampedOpacity,
      );
    };

    const reduced = Boolean(
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
    );
    const isSameSpot = prevRingTargetIdRef.current === selectedId;
    prevRingTargetIdRef.current = selectedId;

    if (reduced || isSameSpot) {
      applyRingState(getTargetRadius(), 1);
    } else {
      const startRadius = 10;
      const durationMs = 140;
      let startTime = null;
      applyRingState(startRadius, 0);

      const step = (now) => {
        if (startTime == null) startTime = now;
        const t = Math.max(0, Math.min(1, (now - startTime) / durationMs));
        const eased = 1 - Math.pow(1 - t, 3);
        const currentRadius =
          startRadius + (getTargetRadius() - startRadius) * eased;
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
      if (
        ringAnimFrameRef.current == null &&
        prevRingTargetIdRef.current === selectedId
      ) {
        applyRingState(getTargetRadius(), 1);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      if (ringAnimFrameRef.current != null) {
        cancelAnimationFrame(ringAnimFrameRef.current);
        ringAnimFrameRef.current = null;
      }
    };
  }, [isStyleReady, viewMode, theme, activeHotspot]);

  // Keep screen coordinates synced when activeHotspot changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady || !activeHotspot) return;
    const pt = map.project([
      Number(activeHotspot.lng),
      Number(activeHotspot.lat),
    ]);
    onScreenPointChange?.({ x: pt.x, y: pt.y });
  }, [isStyleReady, activeHotspot, onScreenPointChange]);

  // Populate direct neighbour outlines and visible labels (direct neighbours only).
  // Always clears all feature-state hover flags before replacing GeoJSON data (A, G).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;
    const nbSrc = map.getSource("neighbour-source");
    const labelSrc = map.getSource("neighbour-labels-source");
    if (!nbSrc || !labelSrc) return;

    clearNeighbourHover(map);

    if (viewMode !== "district" || !Array.isArray(neighboursData) || neighboursData.length === 0) {
      nbSrc.setData(EMPTY_FEATURE_COLLECTION);
      labelSrc.setData(EMPTY_FEATURE_COLLECTION);
      return;
    }

    const polyFeatures = neighboursData
      .filter((nb) => nb?.boundary_geojson && nb?.districtKey)
      .map((nb) => ({
        type: "Feature",
        id: nb.districtKey,
        properties: {
          districtKey: nb.districtKey,
          district: nb.district,
          state: nb.state,
        },
        geometry: nb.boundary_geojson,
      }));
    nbSrc.setData({ type: "FeatureCollection", features: polyFeatures });

    const b = map.getBounds();
    const viewBounds = {
      south: b.getSouth(),
      west: b.getWest(),
      north: b.getNorth(),
      east: b.getEast(),
    };
    const labelFeatures = [];
    for (const nb of neighboursData) {
      const pt = computeVisibleNeighbourLabelPoint(
        nb,
        nb.boundary_geojson,
        viewBounds,
      );
      if (!pt) continue;
      labelFeatures.push({
        type: "Feature",
        properties: {
          districtKey: nb.districtKey,
          name: nb.district,
        },
        geometry: { type: "Point", coordinates: pt },
      });
    }
    labelSrc.setData({ type: "FeatureCollection", features: labelFeatures });
  }, [isStyleReady, viewMode, neighboursData, district?.state_name, district?.district_name]);

  // Sync keyboard focus from NeighbourNavList so only the focused neighbour highlights (A.2).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady || viewMode !== "district") return;
    if (focusedNeighbourKey) {
      applyNeighbourHover(map, focusedNeighbourKey);
    } else {
      clearNeighbourHover(map);
    }
  }, [isStyleReady, viewMode, focusedNeighbourKey]);

  // Cross-fade dots (250 ms; instant when prefers-reduced-motion) on district switch
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady || viewMode !== "district" || !district) return;
    const distKey = `${district.state_name || ""}/${district.district_name || ""}`;
    const prevKey = prevDistrictKeyForFadeRef.current;
    prevDistrictKeyForFadeRef.current = distKey;
    if (!prevKey || prevKey === distKey) return;

    const reduced = Boolean(
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
    );
    if (reduced || !map.getLayer("status-dots")) return;

    if (crossFadeFrameRef.current !== null) {
      cancelAnimationFrame(crossFadeFrameRef.current);
      crossFadeFrameRef.current = null;
    }

    const start = performance.now();
    const duration = 250;
    const step = (now) => {
      const t = Math.max(0, Math.min(1, (now - start) / duration));
      if (map.getLayer("status-dots")) {
        map.setPaintProperty("status-dots", "circle-opacity", 0.2 + 0.8 * t);
      }
      if (map.getLayer("glow-dots")) {
        map.setPaintProperty("glow-dots", "circle-opacity", 0.2 + 0.8 * t);
      }
      if (t < 1) {
        crossFadeFrameRef.current = requestAnimationFrame(step);
      } else {
        crossFadeFrameRef.current = null;
      }
    };
    crossFadeFrameRef.current = requestAnimationFrame(step);
  }, [isStyleReady, viewMode, district?.state_name, district?.district_name, scoredHotspots]);

  // Re-evaluate current IST hour once a minute while on district view
  useEffect(() => {
    if (viewMode !== "district") return;
    const id = setInterval(() => {
      setTrafficClockTick((t) => t + 1);
    }, 60 * 1000);
    return () => clearInterval(id);
  }, [viewMode]);

  // TomTom live road traffic vector overlay, clipped strictly to the active district outline
  useEffect(() => {
    const map = mapRef.current;
    const canDisplayClippedTraffic = Boolean(
      shouldShowTraffic && trafficTileUrlTemplate && normalizedTrafficBoundary,
    );
    callbacksRef.current.onTrafficVisibilityChange?.(canDisplayClippedTraffic);
    if (containerRef.current) {
      containerRef.current.dataset.trafficVisible = canDisplayClippedTraffic
        ? "true"
        : "false";
    }
    if (!map || !isStyleReady) return;

    if (map.getLayer("base-roads-underlay")) {
      map.setLayoutProperty(
        "base-roads-underlay",
        "visibility",
        canDisplayClippedTraffic || shouldShowEstimatedTraffic
          ? "visible"
          : "none",
      );
    }

    const removeTraffic = () => {
      if (map.getLayer(TRAFFIC_CLOSURE_LAYER_ID)) {
        map.removeLayer(TRAFFIC_CLOSURE_LAYER_ID);
      }
      for (const layerId of TRAFFIC_CONGESTION_LAYER_IDS) {
        if (map.getLayer(layerId)) {
          map.removeLayer(layerId);
        }
      }
      if (map.getLayer(TRAFFIC_CASING_LAYER_ID)) {
        map.removeLayer(TRAFFIC_CASING_LAYER_ID);
      }
      if (map.getSource(TRAFFIC_SOURCE_ID)) {
        map.removeSource(TRAFFIC_SOURCE_ID);
      }
    };

    if (!canDisplayClippedTraffic) {
      setActiveTrafficClipContext(null);
      activeTrafficSourceKeyRef.current = null;
      activeTrafficBoundaryRef.current = null;
      removeTraffic();
      return;
    }

    ensureTrafficProtocolRegistered(maplibregl);

    // Drop old district traffic immediately on district or boundary change.
    const districtChanged =
      activeTrafficSourceKeyRef.current !== districtTrafficKey ||
      activeTrafficBoundaryRef.current !== normalizedTrafficBoundary;
    if (districtChanged) {
      removeTraffic();
      trafficClipRevRef.current += 1;
      activeTrafficSourceKeyRef.current = districtTrafficKey;
      activeTrafficBoundaryRef.current = normalizedTrafficBoundary;
    }

    setActiveTrafficClipContext({
      districtKey: districtTrafficKey,
      rev: trafficClipRevRef.current,
      boundary: normalizedTrafficBoundary,
      tileUrlTemplate: trafficTileUrlTemplate,
      publishableKey: supabasePublishableKey,
      sourceLayer: TRAFFIC_SOURCE_LAYER,
    });

    const clippedTileUrlTemplate = buildClippedTrafficTileUrlTemplate(
      districtTrafficKey,
      trafficClipRevRef.current,
    );
    const activeMapBg = (MAP_STYLES[theme] || MAP_STYLES.brutalist)
      .mapBackgroundColor;
    const paint = buildTrafficPaintProps(theme, activeMapBg);
    const roadClosureExpr = [
      "any",
      ["==", ["get", "road_closure"], true],
      ["==", ["get", "road_closure"], "true"],
      ["==", ["get", "road_closure"], 1],
    ];
    const nonClosureTrafficFilter = [
      "all",
      ["!", roadClosureExpr],
      ["has", "relative_speed"],
    ];

    if (!map.getSource(TRAFFIC_SOURCE_ID)) {
      map.addSource(TRAFFIC_SOURCE_ID, {
        type: "vector",
        tiles: [clippedTileUrlTemplate],
        minzoom: TRAFFIC_MIN_ZOOM,
        maxzoom: TRAFFIC_MAX_ZOOM,
        bounds: normalizedTrafficBoundary.bbox,
      });
    }

    // Brutalist casing sits below ALL coloured lines so joins never get dark overlap marks.
    if (!map.getLayer(TRAFFIC_CASING_LAYER_ID)) {
      map.addLayer({
        id: TRAFFIC_CASING_LAYER_ID,
        type: "line",
        source: TRAFFIC_SOURCE_ID,
        "source-layer": TRAFFIC_SOURCE_LAYER,
        minzoom: TRAFFIC_MIN_ZOOM,
        filter: nonClosureTrafficFilter,
        layout: {
          "line-cap": "round",
          "line-join": "round",
          visibility: paint.showCasing ? "visible" : "none",
        },
        paint: {
          "line-color": paint.casingColor,
          "line-width": paint.casingWidth,
          "line-opacity": 1,
        },
      });
    } else {
      map.setLayoutProperty(
        TRAFFIC_CASING_LAYER_ID,
        "visibility",
        paint.showCasing ? "visible" : "none",
      );
      map.setPaintProperty(
        TRAFFIC_CASING_LAYER_ID,
        "line-color",
        paint.casingColor,
      );
      map.setPaintProperty(
        TRAFFIC_CASING_LAYER_ID,
        "line-width",
        paint.casingWidth,
      );
      map.setPaintProperty(TRAFFIC_CASING_LAYER_ID, "line-opacity", paint.showCasing ? 1 : 0);
    }

    // Separate filtered layers share one source (zero extra TomTom requests)
    // and draw bottom-to-top from calm to jammed.
    for (const band of TRAFFIC_CONGESTION_BANDS) {
      const bandColor = paint.bandColors[band.key];
      if (!map.getLayer(band.layerId)) {
        map.addLayer({
          id: band.layerId,
          type: "line",
          source: TRAFFIC_SOURCE_ID,
          "source-layer": TRAFFIC_SOURCE_LAYER,
          minzoom: TRAFFIC_MIN_ZOOM,
          filter: ["all", ...nonClosureTrafficFilter.slice(1), band.filter],
          layout: {
            "line-cap": "round",
            "line-join": "round",
          },
          paint: {
            "line-color": bandColor,
            "line-width": paint.lineWidth,
            "line-opacity": paint.lineOpacity,
          },
        });
      } else {
        map.setPaintProperty(band.layerId, "line-color", bandColor);
        map.setPaintProperty(band.layerId, "line-width", paint.lineWidth);
        map.setPaintProperty(band.layerId, "line-opacity", paint.lineOpacity);
      }
    }

    if (!map.getLayer(TRAFFIC_CLOSURE_LAYER_ID)) {
      map.addLayer({
        id: TRAFFIC_CLOSURE_LAYER_ID,
        type: "line",
        source: TRAFFIC_SOURCE_ID,
        "source-layer": TRAFFIC_SOURCE_LAYER,
        minzoom: TRAFFIC_MIN_ZOOM,
        filter: roadClosureExpr,
        layout: {
          "line-cap": "butt",
          "line-join": "round",
        },
        paint: {
          "line-color": paint.closureColor,
          "line-width": paint.lineWidth,
          "line-opacity": paint.lineOpacity,
          "line-dasharray": paint.closureDasharray,
        },
      });
    } else {
      map.setPaintProperty(
        TRAFFIC_CLOSURE_LAYER_ID,
        "line-color",
        paint.closureColor,
      );
      map.setPaintProperty(
        TRAFFIC_CLOSURE_LAYER_ID,
        "line-width",
        paint.lineWidth,
      );
      map.setPaintProperty(
        TRAFFIC_CLOSURE_LAYER_ID,
        "line-opacity",
        paint.lineOpacity,
      );
      map.setPaintProperty(
        TRAFFIC_CLOSURE_LAYER_ID,
        "line-dasharray",
        paint.closureDasharray,
      );
    }

    enforceLayerOrderRef.current?.(map);
    syncRoadsVisibility(map);

    const handleTrafficSourceData = (e) => {
      if (e?.sourceId === TRAFFIC_SOURCE_ID && e?.isSourceLoaded) {
        onRoadsReadyChangeRef.current?.(true);
      }
    };
    map.on("sourcedata", handleTrafficSourceData);

    const refreshTimer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const src = map.getSource(TRAFFIC_SOURCE_ID);
      if (src && typeof src.setTiles === "function") {
        trafficClipRevRef.current += 1;
        setActiveTrafficClipContext({
          districtKey: districtTrafficKey,
          rev: trafficClipRevRef.current,
          boundary: normalizedTrafficBoundary,
          tileUrlTemplate: trafficTileUrlTemplate,
          publishableKey: supabasePublishableKey,
          sourceLayer: TRAFFIC_SOURCE_LAYER,
        });
        src.setTiles([
          buildClippedTrafficTileUrlTemplate(
            districtTrafficKey,
            trafficClipRevRef.current,
          ),
        ]);
      }
    }, TRAFFIC_REFRESH_MS);

    return () => {
      clearInterval(refreshTimer);
      map.off("sourcedata", handleTrafficSourceData);
    };
  }, [
    isStyleReady,
    shouldShowTraffic,
    theme,
    trafficTileUrlTemplate,
    trafficClockTick,
    districtTrafficKey,
    normalizedTrafficBoundary,
  ]);

  // Ensure traffic source & layers are removed cleanly on component unmount
  useEffect(() => {
    return () => {
      setActiveTrafficClipContext(null);
      callbacksRef.current.onTrafficVisibilityChange?.(false);
    };
  }, []);

  // Sync crosshair cursor while picking a point for a suggestion.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;
    map.getCanvas().style.cursor = isPickingPoint ? "crosshair" : "";
    if (isPickingPoint) {
      clearNeighbourHover(map);
    }
  }, [isStyleReady, isPickingPoint]);

  // Sync temporary suggestion picked point marker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;
    const src = map.getSource("picked-point-source");
    if (!src) return;
    if (
      pickedPoint &&
      Number.isFinite(Number(pickedPoint.lat)) &&
      Number.isFinite(Number(pickedPoint.lng))
    ) {
      src.setData({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: {},
            geometry: {
              type: "Point",
              coordinates: [Number(pickedPoint.lng), Number(pickedPoint.lat)],
            },
          },
        ],
      });
    } else {
      src.setData(EMPTY_FEATURE_COLLECTION);
    }
  }, [isStyleReady, pickedPoint]);

  // Sync temporary Nominatim search pin (neutral marker, no invented crowd level)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;
    const src = map.getSource("temp-pin-source");
    if (!src) return;
    if (
      tempPin &&
      Number.isFinite(Number(tempPin.lat)) &&
      Number.isFinite(Number(tempPin.lng))
    ) {
      src.setData({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: String(tempPin.name || "") },
            geometry: {
              type: "Point",
              coordinates: [Number(tempPin.lng), Number(tempPin.lat)],
            },
          },
        ],
      });
    } else {
      src.setData(EMPTY_FEATURE_COLLECTION);
    }
  }, [isStyleReady, tempPin]);

  // Camera transitions for neighbour clicks (B, H.4, I) and search (C, E, H, I).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady || !flyToTarget) return;
    const reduced = Boolean(
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
    );
    const flyNonce = flyToTarget.nonce ?? Date.now();
    activeFlyNonceRef.current = flyNonce;
    const padding = getFitPadding(window.innerWidth);
    const visibleOffset = getVisibleCenterOffset(window.innerWidth);

    const recordZoom = () => {
      if (containerRef.current) {
        containerRef.current.dataset.mapZoom = map.getZoom().toFixed(2);
      }
    };
    const lockBoundsAfterMove = (fallbackBounds) => {
      if (activeFlyNonceRef.current !== flyNonce) return;
      isCameraTransitionRef.current = false;
      const boundsToLock = fallbackBounds || bboxBoundsRef.current;
      if (boundsToLock) {
        applyDistrictCameraAndBounds(map, boundsToLock, {
          resetView: false,
          lockOnly: true,
        });
      }
      recordZoom();
    };

    map.stop();
    clearNeighbourHover(map);

    if (flyToTarget.mode === "ease") {
      const targetBounds = bboxArrayToBounds(flyToTarget.bbox) || bboxBoundsRef.current;
      const currentZoom = map.getZoom();
      map.setMaxBounds(null);
      map.setMinZoom(0);
      const fitCam = targetBounds
        ? map.cameraForBounds(targetBounds, { padding, maxZoom: 13 })
        : null;
      const slideZoom = fitCam ? Math.max(currentZoom, fitCam.zoom) : currentZoom;
      const targetCenter =
        getBoundsMidpoint(targetBounds) || [
          Number(flyToTarget.lng),
          Number(flyToTarget.lat),
        ];

      const duration = getNeighbourSlideDurationMs(reduced);
      isCameraTransitionRef.current = true;
      let finished = false;
      const onEaseEnd = () => {
        if (finished) return;
        finished = true;
        lockBoundsAfterMove(targetBounds);
      };
      map.once("moveend", onEaseEnd);
      map.easeTo({
        center: targetCenter,
        zoom: slideZoom,
        offset: visibleOffset,
        duration,
        essential: true,
      });
      if (duration === 0 && !map.isMoving() && !finished) {
        onEaseEnd();
      }
      return () => {
        finished = true;
        map.off("moveend", onEaseEnd);
        if (activeFlyNonceRef.current === flyNonce) {
          isCameraTransitionRef.current = false;
        }
      };
    }

    if (flyToTarget.mode === "district-fit") {
      const targetBounds = bboxArrayToBounds(flyToTarget.bbox) || bboxBoundsRef.current;
      const prevCenter = map.getCenter();
      map.setMaxBounds(null);
      map.setMinZoom(0);
      const fitCam = targetBounds
        ? map.cameraForBounds(targetBounds, { padding, maxZoom: 13 })
        : null;
      const targetCenter = fitCam
        ? [fitCam.center.lng, fitCam.center.lat]
        : [Number(flyToTarget.lng), Number(flyToTarget.lat)];
      const targetZoom = fitCam ? fitCam.zoom : INITIAL_ZOOM;
      const distKm = haversineKm(
        prevCenter.lat,
        prevCenter.lng,
        targetCenter[1],
        targetCenter[0],
      );
      const flightOpts = getSearchFlightOptions(distKm, reduced);

      isCameraTransitionRef.current = true;
      let finished = false;
      const onFitEnd = () => {
        if (finished) return;
        finished = true;
        lockBoundsAfterMove(targetBounds);
        triggerDotsAnimation(map, "load");
      };
      map.once("moveend", onFitEnd);
      map.flyTo({
        center: targetCenter,
        zoom: targetZoom,
        ...flightOpts,
      });
      if (flightOpts.duration === 0 && !map.isMoving() && !finished) {
        onFitEnd();
      }
      return () => {
        finished = true;
        map.off("moveend", onFitEnd);
        if (activeFlyNonceRef.current === flyNonce) {
          isCameraTransitionRef.current = false;
        }
      };
    }

    const keepZoom = flyToTarget.keepZoom === true;
    const hasExplicitZoom =
      flyToTarget.zoom !== undefined &&
      flyToTarget.zoom !== null &&
      Number.isFinite(Number(flyToTarget.zoom));
    const targetZoom = keepZoom
      ? map.getZoom()
      : hasExplicitZoom
      ? Number(flyToTarget.zoom)
      : Math.max(map.getZoom(), Number(flyToTarget.minZoom) || 12);

    if (flyToTarget.mobileFly) {
      const vh =
        map.getCanvas()?.getBoundingClientRect()?.height || window.innerHeight;
      const offsetY = Math.round(vh * Number(flyToTarget.offsetYRatio ?? -0.1));
      let settled = false;
      const onMoveEnd = () => {
        if (settled) return;
        settled = true;
        recordZoom();
        callbacksRef.current.onFlyToArrived?.(flyToTarget);
      };
      map.once("moveend", onMoveEnd);
      map.flyTo({
        center: [Number(flyToTarget.lng), Number(flyToTarget.lat)],
        zoom: targetZoom,
        offset: [0, offsetY],
        duration: reduced ? 0 : 800,
        essential: true,
      });
      if (!map.isMoving() && !settled) {
        settled = true;
        map.off("moveend", onMoveEnd);
        recordZoom();
        callbacksRef.current.onFlyToArrived?.(flyToTarget);
      }
      return () => {
        settled = true;
        map.off("moveend", onMoveEnd);
      };
    }

    const prevCenter = map.getCenter();
    const targetLat = Number(flyToTarget.lat);
    const targetLng = Number(flyToTarget.lng);
    const distKm = haversineKm(
      prevCenter.lat,
      prevCenter.lng,
      targetLat,
      targetLng,
    );
    const isSearchFly = flyToTarget.mode === "search-fly";
    const flightOpts =
      isSearchFly && !flyToTarget.fromLanding
        ? getSearchFlightOptions(distKm, reduced)
        : { duration: reduced ? 0 : 900, essential: true };

    if (isSearchFly) {
      map.setMaxBounds(null);
      map.setMinZoom(0);
    }
    isCameraTransitionRef.current = isSearchFly;
    let finished = false;
    const onFlyEnd = () => {
      if (finished) return;
      finished = true;
      if (isSearchFly) {
        lockBoundsAfterMove(bboxArrayToBounds(flyToTarget.bbox));
        triggerDotsAnimation(map, "load");
      } else {
        recordZoom();
      }
    };
    map.once("moveend", onFlyEnd);
    map.flyTo({
      center: [targetLng, targetLat],
      zoom: targetZoom,
      ...(flyToTarget.centerOffset ? { offset: visibleOffset } : {}),
      ...flightOpts,
    });
    if (flightOpts.duration === 0 && !map.isMoving() && !finished) {
      onFlyEnd();
    }
    return () => {
      finished = true;
      map.off("moveend", onFlyEnd);
      if (activeFlyNonceRef.current === flyNonce) {
        isCameraTransitionRef.current = false;
      }
    };
  }, [isStyleReady, flyToTarget]);

  // Past/future estimated road traffic overlay using stored OSM road files (never TomTom).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady) return;

    const removeEstimated = () => {
      estimatedRoadsDataRef.current = null;
      onRoadsReadyChangeRef.current?.(false);
      for (const layerId of ESTIMATED_TRAFFIC_LAYER_IDS) {
        if (map.getLayer(layerId)) {
          map.removeLayer(layerId);
        }
      }
      if (map.getSource(ESTIMATED_TRAFFIC_SOURCE_ID)) {
        map.removeSource(ESTIMATED_TRAFFIC_SOURCE_ID);
      }
    };

    if (!shouldShowEstimatedTraffic || !districtTrafficKey) {
      estimatedLoadTokenRef.current += 1;
      removeEstimated();
      return;
    }

    const token = ++estimatedLoadTokenRef.current;
    const stateName = district?.state_name || "";
    const districtName = district?.district_name || "";
    const distKey = `${stateName}/${districtName}`;

    const runWithRoads = (roadsGeoJson) => {
      if (estimatedLoadTokenRef.current !== token) return;
      if (estimatedRoadsPrecompRef.current.key !== distKey) {
        estimatedRoadsPrecompRef.current = {
          key: distKey,
          data: precomputeRoadPieces(roadsGeoJson, scoredHotspots),
        };
      }
      const scored = scoreRoadPieces(estimatedRoadsPrecompRef.current.data, {
        selectedDate,
        selectedTime,
        placeScoresIncludeBoosts: true,
      });
      estimatedRoadsDataRef.current = joinEstimatedRoadSegments(scored);
      ensureEstimatedRoads(map);
      onRoadsReadyChangeRef.current?.(true);
    };

    onRoadsReadyChangeRef.current?.(false);
    loadDistrictRoads(stateName, districtName, { isBackground: false })
      .then((res) => {
        if (estimatedLoadTokenRef.current !== token || res?.stale) return;
        runWithRoads(res?.geojson || { type: "FeatureCollection", features: [] });
      })
      .catch(() => {
        if (estimatedLoadTokenRef.current === token) {
          removeEstimated();
        }
      });

    return () => {
      if (estimatedLoadTokenRef.current === token) {
        estimatedLoadTokenRef.current += 1;
      }
    };
  }, [
    isStyleReady,
    shouldShowEstimatedTraffic,
    districtTrafficKey,
    district?.state_name,
    district?.district_name,
    roadsOn,
    scoredHotspots,
    selectedDate,
    selectedTime,
    theme,
    ms.mapBackgroundColor,
    trafficClockTick,
  ]);

  // Smooth minimal map pan when an expanded mobile card wouldn't otherwise fit above/below
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isStyleReady || !panRequest) return;
    const rect = map.getCanvas()?.getBoundingClientRect();
    const vw = rect?.width || window.innerWidth;
    const vh = rect?.height || window.innerHeight;
    const reduced = Boolean(
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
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

  return (
    <div
      ref={containerRef}
      style={{ backgroundColor: ms.mapBackgroundColor }}
      className="crowd-map-container fixed inset-0 w-screen h-screen z-0"
    >
      {roadsOn && (shouldShowTraffic || shouldShowEstimatedTraffic) && (
        <div className="pointer-events-none fixed bottom-16 right-3 z-20 lg:hidden">
          <LiveRoadsBadge isLive={shouldShowTraffic} onReturnToNow={onReturnToNow} theme={theme} isPhone />
        </div>
      )}
    </div>
  );
}
