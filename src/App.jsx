import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import CrowdMap from './components/CrowdMap';
import CommandPill from './components/CommandPill';
import CategoryChips from './components/CategoryChips';
import PlacesPanel from './components/PlacesPanel';
import PlaceSearch from './components/PlaceSearch';
import SachetAlertBanner from './components/SachetAlertBanner';
import CrowdLegend from './components/CrowdLegend';
import LandingFooter from './components/LandingFooter';
import MapCredit from './components/MapCredit';
import AuthControl from './components/AuthControl';
import { clearSuggestionDraft, loadSuggestionDraft } from './services/authService';
import SuggestModal from './components/SuggestModal';
import NeighbourNavList from './components/NeighbourNavList';
import HotspotCard from './components/HotspotCard';
import ThemeSlider from './components/ThemeSlider';
import { useTheme } from './theme/ThemeContext.jsx';
import { getTodayDateString, scoreHotspots } from './utils/crowdScoring';
import { getCurrentKolkataDateTime, getPlaceKey } from './utils/crowdReport';
import { hasAnyOpeningHours, loadOpeningHoursLib } from './utils/openingHours';
import {
  getCurrentHourTimeString,
  getStateDistrictKey,
} from './utils/dateTimeHelpers';
import { ALL_FILTER, prepareDistrictPlaces, applyTimeProfile, parseHour24 } from './utils/timeProfiles';
import { MEGA_EVENTS } from './utils/megaEvents';
import {
  buildDistrictCatalog,
  buildProvisionalDistrict,
  findDistrictInIndex,
  resolveSingleTargetAlias,
} from './utils/districtSearch';
import {
  loadRecentSearches,
  recentEntryToSearchItem,
  removeRecentSearch,
  saveRecentSearch,
} from './utils/recentSearches';
import { getDataIndex } from './services/dataIndex';
import {
  loadDistrictBoundary,
  loadDistrictStaticData,
  scheduleNeighbourPreload,
} from './services/districtDataLoader';
import { loadDistrictRoads } from './services/districtRoadsLoader';
import { searchNominatimOnce } from './services/nominatimSearch';
import {
  OutsideIndiaError,
  resolveDistrict,
  resolveDistrictByCoords,
  resolveDistrictRecordCached,
} from './services/districtService';
import { getDistrictHotspots } from './services/hotspotService';
import { getStateHolidays } from './services/holidayService';
import { getLiveAlerts } from './services/liveAlertsService';
import { getSachetAlerts } from './services/sachetAlertsService';

const STYLES = {
  minimal: {
    landingBg: 'min-landing-bg',
    districtBg: 'bg-[#121317]',
    loadingPillClass: '',
    loadingPillStyle: {
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      borderRadius: '1rem',
      boxShadow: '0 1.5rem 3.75rem rgba(0, 0, 0, 0.5)',
      padding: '0.625rem 1.125rem',
      fontFamily: 'var(--min-font-ui)',
      fontSize: '0.8125rem',
      fontWeight: 500,
      color: 'var(--min-text)',
    },
  },
  brutalist: {
    landingBg: 'bg-[var(--page)]',
    districtBg: 'bg-[var(--bg-map)]',
    loadingPillClass: 'nc-box',
    loadingPillStyle: {
      boxShadow: 'none',
      fontFamily: 'var(--font-body)',
      padding: '0.625rem 1.125rem',
      fontSize: '0.8125rem',
      fontWeight: 500,
      color: 'var(--cream)',
    },
  },
};

export default function App() {
  const { theme } = useTheme();
  const s = STYLES[theme];
  const todayStr = useMemo(() => getTodayDateString(), []);
  const initialTimeStr = useMemo(() => getCurrentHourTimeString(), []);

  const [viewMode, setViewMode] = useState('landing');
  const [query, setQuery] = useState('');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [selectedTime, setSelectedTime] = useState(initialTimeStr);

  const [district, setDistrict] = useState(null);
  const [rawHotspots, setRawHotspots] = useState([]);
  const [richPlaces, setRichPlaces] = useState(null);
  const [popularityEntries, setPopularityEntries] = useState(null);
  const [holidays, setHolidays] = useState([]);
  const [currentIstHolidays, setCurrentIstHolidays] = useState([]);
  const [liveAlerts, setLiveAlerts] = useState(null);
  const [sachetAlerts, setSachetAlerts] = useState([]);
  const [activeChip, setActiveChip] = useState(ALL_FILTER);
  const [flyToTarget, setFlyToTarget] = useState(null);

  const [activeHotspot, setActiveHotspot] = useState(null);
  const [isHotspotPinned, setIsHotspotPinned] = useState(false);
  const isHotspotPinnedRef = useRef(false);
  isHotspotPinnedRef.current = isHotspotPinned;
  const [hotspotScreenPoint, setHotspotScreenPoint] = useState(null);
  const [sheetPref, setSheetPref] = useState('collapsed');
  const lastIsLandscapeRef = useRef(
    typeof window !== 'undefined' &&
      window.innerWidth >= 500 &&
      window.innerWidth < 1024 &&
      window.innerHeight < 500
  );
  const [pendingMobileSpot, setPendingMobileSpot] = useState(null);
  const pendingMobileFlyNonceRef = useRef(null);
  const [panRequest, setPanRequest] = useState(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [isPickingSuggestionPoint, setIsPickingSuggestionPoint] = useState(false);
  const [suggestionDraft, setSuggestionDraft] = useState(null);
  const suggestTriggerRef = useRef(null);
  const restoredDraftRef = useRef(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [errorTone, setErrorTone] = useState('error');
  const [dataIndex, setDataIndex] = useState(null);
  const [openingHoursLib, setOpeningHoursLib] = useState(null);
  const [openingHoursState, setOpeningHoursState] = useState('idle');
  const [tempPin, setTempPin] = useState(null);
  const [pendingPlaceFocus, setPendingPlaceFocus] = useState(null);
  const [searchFeedbackItems, setSearchFeedbackItems] = useState([]);
  const [searchFeedbackMessage, setSearchFeedbackMessage] = useState('');
  const [recentSearches, setRecentSearches] = useState(() => loadRecentSearches());
  const [neighboursData, setNeighboursData] = useState([]);
  const [focusedNeighbourKey, setFocusedNeighbourKey] = useState(null);
  const [switchError, setSwitchError] = useState(null);
  const [showSlowLoading, setShowSlowLoading] = useState(false);
  const loadTokenRef = useRef(0);
  const holidayYearTokenRef = useRef(0);
  const currentIstHolidaysYearRef = useRef(null);
  const cancelPreloadRef = useRef(null);
  const loadingTimerRef = useRef(null);

  useEffect(() => {
    if (loadingTimerRef.current) {
      clearTimeout(loadingTimerRef.current);
      loadingTimerRef.current = null;
    }
    if (!isLoading) {
      setShowSlowLoading(false);
      return undefined;
    }
    loadingTimerRef.current = setTimeout(() => {
      setShowSlowLoading(true);
      loadingTimerRef.current = null;
    }, 400);
    return () => {
      if (loadingTimerRef.current) {
        clearTimeout(loadingTimerRef.current);
        loadingTimerRef.current = null;
      }
    };
  }, [isLoading]);

  useEffect(() => {
    return () => {
      cancelPreloadRef.current?.();
      cancelPreloadRef.current = null;
    };
  }, []);

  // Keep Popular places closed whenever the phone rotates (ignoring portrait soft-keyboard height shrinks).
  useEffect(() => {
    const checkRotation = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w >= 1024) {
        lastIsLandscapeRef.current = false;
        return;
      }
      const nextLandscape = w >= 500 && h < 500;
      if (nextLandscape !== lastIsLandscapeRef.current) {
        lastIsLandscapeRef.current = nextLandscape;
        setSheetPref('collapsed');
      }
    };
    const onOrientationChange = () => {
      lastIsLandscapeRef.current =
        window.innerWidth >= 500 && window.innerWidth < 1024 && window.innerHeight < 500;
      setSheetPref('collapsed');
    };
    window.addEventListener('resize', checkRotation);
    window.addEventListener('orientationchange', onOrientationChange);
    return () => {
      window.removeEventListener('resize', checkRotation);
      window.removeEventListener('orientationchange', onOrientationChange);
    };
  }, []);

  useEffect(() => {
    let active = true;
    getDataIndex().then((idx) => {
      if (active && idx) setDataIndex(idx);
    });
    return () => {
      active = false;
    };
  }, []);

  const districtCatalog = useMemo(() => buildDistrictCatalog(dataIndex), [dataIndex]);
  const activeDistrictLabel = district
    ? district.state_name
      ? `${district.district_name}, ${district.state_name}`
      : district.district_name
    : '';

  const hasRichPlaces = Boolean(richPlaces && richPlaces.length > 0);
  const sourcePlaces = hasRichPlaces ? richPlaces : rawHotspots;
  const districtHasOpeningHours = useMemo(
    () => hasAnyOpeningHours(sourcePlaces),
    [sourcePlaces]
  );

  useEffect(() => {
    if (!districtHasOpeningHours || openingHoursLib || openingHoursState === 'error') {
      return undefined;
    }
    let active = true;
    setOpeningHoursState('loading');
    loadOpeningHoursLib()
      .then((lib) => {
        if (!active) return;
        if (lib) {
          setOpeningHoursLib(() => lib);
          setOpeningHoursState('ready');
        } else {
          setOpeningHoursState('error');
        }
      })
      .catch(() => {
        if (active) setOpeningHoursState('error');
      });
    return () => {
      active = false;
    };
  }, [districtHasOpeningHours, openingHoursLib, openingHoursState]);

  // Step 1-2: Popularity override -> day scoring -> time multiplier -> chip filter
  const { places: preparedPlaces, hasPopularityData } = useMemo(
    () => prepareDistrictPlaces(sourcePlaces, popularityEntries),
    [sourcePlaces, popularityEntries]
  );

  const { scoredHotspots: dayScoredHotspots } = useMemo(() => {
    return scoreHotspots({
      hotspots: preparedPlaces,
      holidays,
      liveAlerts,
      selectedDate,
      selectedHour: parseHour24(selectedTime),
      districtName: district?.district_name || '',
      todayStr,
      megaEvents: MEGA_EVENTS,
    });
  }, [preparedPlaces, holidays, liveAlerts, selectedDate, selectedTime, district, todayStr]);

  const timeScoredHotspots = useMemo(
    () =>
      applyTimeProfile(dayScoredHotspots, selectedTime, {
        selectedDate,
        openingHoursLib,
      }),
    [dayScoredHotspots, selectedTime, selectedDate, openingHoursLib]
  );

  const scoredHotspots = useMemo(
    () =>
      (activeChip === ALL_FILTER
        ? timeScoredHotspots
        : timeScoredHotspots.filter((spot) => spot.chipGroup === activeChip)
      ).map((spot) => ({
        ...spot,
        crowd_score: spot.timeScore,
      })),
    [timeScoredHotspots, activeChip]
  );

  // Keep activeHotspot synced with updated score when date or time changes
  const activeScoredHotspot = useMemo(() => {
    if (!activeHotspot) return null;
    const match = timeScoredHotspots.find(
      (s) =>
        (activeHotspot.id != null && s.id != null && String(s.id) === String(activeHotspot.id)) ||
        s.place_name === activeHotspot.place_name
    );
    return match ? { ...match, crowd_score: match.timeScore } : activeHotspot;
  }, [activeHotspot, timeScoredHotspots]);

  // Load direct neighbour outlines for faint map boundaries, hover/click, and keyboard list.
  const activeDistrictKey = district
    ? getStateDistrictKey(district.state_name, district.district_name)
    : '';
  useEffect(() => {
    if (viewMode !== 'district' || !activeDistrictKey || !dataIndex?.districts) {
      setNeighboursData([]);
      return undefined;
    }
    const entry = dataIndex.districts[activeDistrictKey];
    const nbKeys = Array.isArray(entry?.neighbours) ? entry.neighbours : [];
    if (nbKeys.length === 0) {
      setNeighboursData([]);
      return undefined;
    }
    let active = true;
    Promise.all(
      nbKeys.map(async (nbKey) => {
        const nbEntry = dataIndex.districts[nbKey];
        if (!nbEntry) return null;
        const outlineArr = await loadDistrictBoundary(
          nbEntry.state,
          nbEntry.district,
          nbEntry
        );
        const geom = Array.isArray(outlineArr) ? outlineArr[0] : null;
        if (!geom) return null;
        return {
          districtKey: nbKey,
          district: nbEntry.district,
          state: nbEntry.state,
          bbox: nbEntry.bbox,
          centroid: nbEntry.centroid,
          labelPoint: nbEntry.labelPoint,
          boundary_geojson: geom,
        };
      })
    )
      .then((rows) => {
        if (active) {
          setNeighboursData(rows.filter(Boolean));
        }
      })
      .catch(() => {
        if (active) setNeighboursData([]);
      });
    return () => {
      active = false;
    };
  }, [viewMode, activeDistrictKey, dataIndex]);

  const loadDistrictPipeline = useCallback(async (resolvedDistrict, targetDate, options = {}) => {
    const loadToken = ++loadTokenRef.current;
    holidayYearTokenRef.current += 1;
    cancelPreloadRef.current?.();
    cancelPreloadRef.current = null;
    setSwitchError(null);
    const istYear = getCurrentKolkataDateTime().year;
    const targetYear = Number((targetDate || todayStr).slice(0, 4)) || istYear;
    currentIstHolidaysYearRef.current = null;

    const locKey = getStateDistrictKey(resolvedDistrict.state_name, resolvedDistrict.district_name);
    const dataIndex = options.dataIndex || (await getDataIndex());
    if (loadTokenRef.current !== loadToken) return;
    const indexEntry = dataIndex && locKey ? dataIndex.districts?.[locKey] ?? null : null;

    // Fetch static outline, places, and popularity in parallel (never wait for Supabase UUID).
    const staticEntry = dataIndex
      ? indexEntry ?? { hasBoundary: false, hasPlaces: false, hasPopularity: false }
      : null;

    const isProvisional = Boolean(options.isProvisional || resolvedDistrict.isProvisional);
    const isSeamlessSwitch = Boolean(options.seamlessSwitch);

    // Kick off camera movement immediately when switching seamlessly between districts.
    if (isSeamlessSwitch && options.initialFlyTo) {
      setActiveHotspot(null);
      setIsHotspotPinned(false);
      setPendingMobileSpot(null);
      pendingMobileFlyNonceRef.current = null;
      setFocusedNeighbourKey(null);
      setTempPin(null);
      setFlyToTarget(options.initialFlyTo);
    }

    // Kick off background Supabase district record lookup immediately without blocking render.
    const dbRecordPromise = isProvisional
      ? resolveDistrictRecordCached(resolvedDistrict.district_name, resolvedDistrict.state_name)
      : Promise.resolve(resolvedDistrict);

    const outlinePromise = loadDistrictBoundary(
      resolvedDistrict.state_name,
      resolvedDistrict.district_name,
      staticEntry
    );
    const staticDataPromise = loadDistrictStaticData(
      resolvedDistrict.state_name,
      resolvedDistrict.district_name,
      staticEntry
    );

    const [outlineFile, staticData] = await Promise.all([outlinePromise, staticDataPromise]);
    if (loadTokenRef.current !== loadToken) return;

    // If switching districts and outline load fails, keep old district and show Retry banner.
    if (isSeamlessSwitch && !outlineFile?.[0] && !resolvedDistrict.boundary_geojson) {
      setSwitchError({
        message: `Could not load ${resolvedDistrict.district_name}.`,
        districtKey: locKey,
        switchMode: options.switchMode || 'neighbour',
      });
      return;
    }

    const initialDistrict = outlineFile?.[0]
      ? { ...resolvedDistrict, boundary_geojson: outlineFile[0] }
      : resolvedDistrict;

    // Atomic state update: title, side panel, legend, phone sheet, places, and alerts switch together.
    // Category, date, time, and theme are preserved; open place card is closed.
    setDistrict(initialDistrict);
    setQuery(
      resolvedDistrict.state_name
        ? `${resolvedDistrict.district_name}, ${resolvedDistrict.state_name}`
        : resolvedDistrict.district_name
    );
    setHolidays([]);
    setCurrentIstHolidays([]);
    setLiveAlerts(null);
    setSachetAlerts([]);
    setRichPlaces(staticData.richPlaces);
    setPopularityEntries(staticData.popularityEntries);
    setActiveHotspot(null);
    setIsHotspotPinned(false);
    setPendingMobileSpot(null);
    pendingMobileFlyNonceRef.current = null;
    setSheetPref('collapsed');
    setTempPin(options.initialTempPin || null);
    if (!isSeamlessSwitch) {
      setFlyToTarget(options.initialFlyTo || null);
    }
    setViewMode('district');

    // Holidays only need state_name + year, so start immediately.
    Promise.resolve()
      .then(() => getStateHolidays(resolvedDistrict.state_name, targetYear))
      .then((stateHolidays) => {
        if (loadTokenRef.current === loadToken) {
          const rows = Array.isArray(stateHolidays) ? stateHolidays : [];
          setHolidays(rows);
          if (targetYear === istYear) {
            currentIstHolidaysYearRef.current = istYear;
            setCurrentIstHolidays(rows);
          }
        }
      })
      .catch(() => {
        if (loadTokenRef.current === loadToken) {
          setHolidays([]);
          if (targetYear === istYear) {
            currentIstHolidaysYearRef.current = istYear;
            setCurrentIstHolidays([]);
          }
        }
      });

    if (targetYear !== istYear) {
      Promise.resolve()
        .then(() => getStateHolidays(resolvedDistrict.state_name, istYear))
        .then((istRows) => {
          if (loadTokenRef.current === loadToken) {
            currentIstHolidaysYearRef.current = istYear;
            setCurrentIstHolidays(Array.isArray(istRows) ? istRows : []);
          }
        })
        .catch(() => {
          if (loadTokenRef.current === loadToken) {
            currentIstHolidaysYearRef.current = istYear;
            setCurrentIstHolidays([]);
          }
        });
    }

    // Anything that needs district.id waits safely for the background DB record.
    const hydrateIdDependentData = dbRecordPromise
      .then((dbDistrict) => {
        if (loadTokenRef.current !== loadToken || !dbDistrict) return null;
        if (isProvisional) {
          setDistrict((prev) => {
            if (!prev || loadTokenRef.current !== loadToken) return prev;
            if (prev.id === dbDistrict.id && !prev.isProvisional) return prev;
            return {
              ...prev,
              ...dbDistrict,
              center_lat: prev.center_lat,
              center_lng: prev.center_lng,
              boundary_geojson: prev.boundary_geojson || dbDistrict.boundary_geojson,
              isProvisional: false,
            };
          });
        }

        Promise.resolve()
          .then(() => getLiveAlerts(dbDistrict))
          .then((alerts) => {
            if (loadTokenRef.current === loadToken) {
              setLiveAlerts(alerts || null);
            }
          })
          .catch(() => {
            if (loadTokenRef.current === loadToken) {
              setLiveAlerts(null);
            }
          });

        // SACHET warnings are display-only and never fed into scoreHotspots or predictions.
        Promise.resolve()
          .then(() => getSachetAlerts(dbDistrict))
          .then((alerts) => {
            if (loadTokenRef.current === loadToken) {
              setSachetAlerts(Array.isArray(alerts) ? alerts : []);
            }
          })
          .catch(() => {
            if (loadTokenRef.current === loadToken) {
              setSachetAlerts([]);
            }
          });

        return dbDistrict;
      })
      .catch(() => null);

    if (dataIndex && locKey) {
      cancelPreloadRef.current?.();
      cancelPreloadRef.current = scheduleNeighbourPreload(locKey, dataIndex, {
        isCancelled: () => loadTokenRef.current !== loadToken,
      });
    }

    // Background road preload for the active district (cached, saveData-gated, non-blocking).
    if (locKey) {
      Promise.resolve()
        .then(() => {
          if (loadTokenRef.current !== loadToken) return null;
          return loadDistrictRoads(locKey, undefined, { isBackground: true });
        })
        .catch(() => null);
    }

    // Skip Supabase hotspots + Overpass when bundled rich place data exists.
    if (staticData.richPlaces && staticData.richPlaces.length > 0) {
      setRawHotspots([]);
      return;
    }

    const fallbackTarget = (await hydrateIdDependentData) || resolvedDistrict;
    if (loadTokenRef.current !== loadToken) return;
    const fallbackSpots = await getDistrictHotspots(fallbackTarget).catch(() => []);
    if (loadTokenRef.current !== loadToken) return;
    setRawHotspots(Array.isArray(fallbackSpots) ? fallbackSpots : []);
  }, [todayStr]);

  const handleClearSearchFeedback = useCallback(() => {
    setSearchFeedbackItems([]);
    setSearchFeedbackMessage('');
  }, []);

  const recordRecentSearch = useCallback((entry) => {
    setRecentSearches((prev) => saveRecentSearch(entry, prev));
  }, []);

  const handleRemoveRecentSearch = useCallback((entry) => {
    setRecentSearches((prev) => removeRecentSearch(entry, prev));
  }, []);

  const openDistrictByKey = useCallback(
    async (districtKey, pipelineOptions = {}) => {
      const idx = dataIndex || (await getDataIndex());
      const entry = idx?.districts?.[districtKey];
      if (!entry) return false;
      const provisional = buildProvisionalDistrict({ key: districtKey, ...entry });
      if (!provisional) return false;
      await loadDistrictPipeline(provisional, selectedDate, {
        isProvisional: true,
        dataIndex: idx,
        ...pipelineOptions,
      });
      return true;
    },
    [dataIndex, loadDistrictPipeline, selectedDate]
  );

  // Open queued place card once the target district's hotspots finish loading.
  useEffect(() => {
    if (!pendingPlaceFocus || viewMode !== 'district' || !district) return;
    const currentKey = getStateDistrictKey(district.state_name, district.district_name);
    if (currentKey !== pendingPlaceFocus.districtKey) return;
    if (!Array.isArray(timeScoredHotspots) || timeScoredHotspots.length === 0) return;

    const match = timeScoredHotspots.find((spot) => {
      if (pendingPlaceFocus.placeKey && getPlaceKey(spot) === pendingPlaceFocus.placeKey) {
        return true;
      }
      if (
        Number.isFinite(pendingPlaceFocus.lat) &&
        Number.isFinite(pendingPlaceFocus.lng) &&
        Math.abs(Number(spot.lat) - pendingPlaceFocus.lat) < 0.0002 &&
        Math.abs(Number(spot.lng) - pendingPlaceFocus.lng) < 0.0002
      ) {
        return true;
      }
      return (
        pendingPlaceFocus.name &&
        String(spot.place_name || '').toLowerCase() === pendingPlaceFocus.name.toLowerCase()
      );
    });

    if (match) {
      const withScore = { ...match, crowd_score: match.timeScore };
      setActiveChip(ALL_FILTER);
      setActiveHotspot(withScore);
      setIsHotspotPinned(true);
      setFlyToTarget({
        lat: Number(match.lat),
        lng: Number(match.lng),
        zoom: 14.5,
        nonce: Date.now(),
      });
      setPendingPlaceFocus(null);
    }
  }, [pendingPlaceFocus, viewMode, district, timeScoredHotspots]);

  const handleSelectNeighbour = useCallback(
    async (neighbourKey) => {
      if (!neighbourKey) return;
      const idx = dataIndex || (await getDataIndex());
      const entry = idx?.districts?.[neighbourKey];
      if (!entry) return;
      const center = Array.isArray(entry.centroid) ? entry.centroid : null;
      const bbox = Array.isArray(entry.bbox) && entry.bbox.length === 4 ? entry.bbox : null;
      setSwitchError(null);
      setFocusedNeighbourKey(null);
      setPendingPlaceFocus(null);
      setIsLoading(true);
      try {
        await openDistrictByKey(neighbourKey, {
          seamlessSwitch: viewMode === 'district',
          switchMode: 'neighbour',
          initialFlyTo:
            bbox || center
              ? {
                  lat: center ? Number(center[0]) : undefined,
                  lng: center ? Number(center[1]) : undefined,
                  bbox,
                  keepZoom: true,
                  mode: 'ease',
                  duration: 800,
                  nonce: Date.now(),
                }
              : null,
        });
      } catch {
        setSwitchError({
          message: `Could not load ${entry.district}.`,
          districtKey: neighbourKey,
          switchMode: 'neighbour',
        });
      } finally {
        setIsLoading(false);
      }
    },
    [dataIndex, openDistrictByKey, viewMode]
  );

  const handleSelectSearchResult = useCallback(
    async (item) => {
      if (!item) return;
      setErrorMessage('');
      setErrorTone('error');
      setSearchFeedbackItems([]);
      setSearchFeedbackMessage('');
      setFocusedNeighbourKey(null);
      setTempPin(null);

      const fromLanding = viewMode !== 'district';
      setIsLoading(true);
      try {
        if (item.kind === 'district') {
          setPendingPlaceFocus(null);
          const idx = dataIndex || (await getDataIndex());
          const entry = idx?.districts?.[item.districtKey];
          const bbox = Array.isArray(entry?.bbox) && entry.bbox.length === 4 ? entry.bbox : null;
          const center = Array.isArray(entry?.centroid) ? entry.centroid : null;
          const opened = await openDistrictByKey(item.districtKey, {
            seamlessSwitch: !fromLanding,
            switchMode: 'search',
            initialFlyTo:
              !fromLanding && (bbox || center)
                ? {
                    mode: 'district-fit',
                    bbox,
                    lat: center ? Number(center[0]) : undefined,
                    lng: center ? Number(center[1]) : undefined,
                    fromLanding: false,
                    nonce: Date.now(),
                  }
                : null,
          });
          if (opened) {
            recordRecentSearch({
              type: 'district',
              label: item.name || entry?.district || '',
              districtKey: item.districtKey,
              district: item.district || entry?.district || item.name || '',
              state: item.state || entry?.state || '',
            });
          }
          return;
        }
        if (item.kind === 'city') {
          setPendingPlaceFocus(null);
          const idx = dataIndex || (await getDataIndex());
          const entry = idx?.districts?.[item.districtKey];
          const bbox = Array.isArray(entry?.bbox) && entry.bbox.length === 4 ? entry.bbox : null;
          const nonce = Date.now();
          const opened = await openDistrictByKey(item.districtKey, {
            seamlessSwitch: !fromLanding,
            switchMode: 'search',
            initialFlyTo: {
              mode: 'search-fly',
              lat: Number(item.lat),
              lng: Number(item.lng),
              bbox,
              zoom: 12.5,
              centerOffset: true,
              fromLanding,
              nonce,
            },
          });
          if (opened) {
            recordRecentSearch({
              type: 'city',
              label: item.name,
              districtKey: item.districtKey,
              district: item.district || entry?.district || '',
              state: item.state || entry?.state || '',
              lat: Number(item.lat),
              lng: Number(item.lng),
            });
          }
          return;
        }
        if (item.kind === 'place') {
          setActiveChip(ALL_FILTER);
          setPendingPlaceFocus({
            districtKey: item.districtKey,
            placeKey: item.placeKey || null,
            lat: Number(item.lat),
            lng: Number(item.lng),
            name: item.name,
          });
          const idx = dataIndex || (await getDataIndex());
          const entry = idx?.districts?.[item.districtKey];
          const bbox = Array.isArray(entry?.bbox) && entry.bbox.length === 4 ? entry.bbox : null;
          const currentKey = district
            ? getStateDistrictKey(district.state_name, district.district_name)
            : '';
          let opened = false;
          if (viewMode === 'district' && currentKey === item.districtKey) {
            setFlyToTarget({
              mode: 'search-fly',
              lat: Number(item.lat),
              lng: Number(item.lng),
              bbox,
              zoom: 14.5,
              fromLanding: false,
              nonce: Date.now(),
            });
            opened = true;
          } else {
            opened = await openDistrictByKey(item.districtKey, {
              seamlessSwitch: !fromLanding,
              switchMode: 'search',
              initialFlyTo: {
                mode: 'search-fly',
                lat: Number(item.lat),
                lng: Number(item.lng),
                bbox,
                zoom: 14.5,
                fromLanding,
                nonce: Date.now(),
              },
            });
          }
          if (opened) {
            recordRecentSearch({
              type: 'place',
              label: item.name,
              districtKey: item.districtKey,
              district: item.district || entry?.district || '',
              state: item.state || entry?.state || '',
              lat: Number(item.lat),
              lng: Number(item.lng),
              placeKey: item.placeKey || null,
            });
          }
          return;
        }
        if (item.kind === 'temp_place') {
          setPendingPlaceFocus(null);
          const idx = dataIndex || (await getDataIndex());
          const entry = idx?.districts?.[item.districtKey];
          const bbox = Array.isArray(entry?.bbox) && entry.bbox.length === 4 ? entry.bbox : null;
          const pin = {
            lat: Number(item.lat),
            lng: Number(item.lng),
            name: item.name,
          };
          const currentKey = district
            ? getStateDistrictKey(district.state_name, district.district_name)
            : '';
          let opened = false;
          if (viewMode === 'district' && currentKey === item.districtKey) {
            setTempPin(pin);
            setActiveHotspot(null);
            setIsHotspotPinned(false);
            setFlyToTarget({
              mode: 'search-fly',
              lat: pin.lat,
              lng: pin.lng,
              bbox,
              zoom: 14.5,
              fromLanding: false,
              nonce: Date.now(),
            });
            opened = true;
          } else {
            opened = await openDistrictByKey(item.districtKey, {
              seamlessSwitch: !fromLanding,
              switchMode: 'search',
              initialTempPin: pin,
              initialFlyTo: {
                mode: 'search-fly',
                lat: pin.lat,
                lng: pin.lng,
                bbox,
                zoom: 14.5,
                fromLanding,
                nonce: Date.now(),
              },
            });
          }
          if (opened) {
            recordRecentSearch({
              type: 'temp_place',
              label: item.name,
              districtKey: item.districtKey,
              district: item.district || entry?.district || '',
              state: item.state || entry?.state || '',
              lat: pin.lat,
              lng: pin.lng,
            });
          }
        }
      } catch (err) {
        setErrorTone(err instanceof OutsideIndiaError ? 'warning' : 'error');
        setErrorMessage(err?.message || 'Unable to load district data. Please try again.');
      } finally {
        setIsLoading(false);
      }
    },
    [dataIndex, district, openDistrictByKey, recordRecentSearch, viewMode]
  );

  const handleSelectRecentSearch = useCallback(
    (entry) => {
      const item = recentEntryToSearchItem(entry);
      if (!item) return;
      return handleSelectSearchResult(item);
    },
    [handleSelectSearchResult]
  );

  const handleSubmitFallbackSearch = useCallback(
    async (searchText) => {
      const trimmed = String(searchText || '').trim();
      if (!trimmed) return null;
      setErrorMessage('');
      setErrorTone('error');
      setSearchFeedbackItems([]);
      setSearchFeedbackMessage('');
      setTempPin(null);

      const idx = dataIndex || (await getDataIndex());
      const indexMatch = findDistrictInIndex(trimmed, '', idx);
      if (indexMatch) {
        await handleSelectSearchResult({
          kind: 'district',
          districtKey: indexMatch.key,
          name: indexMatch.district,
          state: indexMatch.state,
        });
        return { status: 'resolved' };
      }

      const outcome = await searchNominatimOnce(trimmed, idx);
      if (outcome.status === 'resolved' && outcome.result) {
        await handleSelectSearchResult(outcome.result);
        return outcome;
      }
      if (outcome.status === 'outside_india') {
        setErrorTone('warning');
        setErrorMessage(outcome.message);
        return outcome;
      }
      if (outcome.status === 'multiple') {
        setSearchFeedbackItems(outcome.candidates);
        setSearchFeedbackMessage('Multiple places found. Choose one:');
        return outcome;
      }
      setErrorTone('error');
      setErrorMessage(outcome.message);
      return outcome;
    },
    [dataIndex, handleSelectSearchResult]
  );

  const handleSubmitSearch = async (searchText, stateOverride = '') => {
    setErrorMessage('');
    setErrorTone('error');
    setSearchFeedbackItems([]);
    setSearchFeedbackMessage('');
    setTempPin(null);
    setPendingPlaceFocus(null);
    setIsLoading(true);

    try {
      const idx = dataIndex || (await getDataIndex());
      const indexMatch = findDistrictInIndex(searchText, stateOverride, idx);
      if (indexMatch) {
        const provisional = buildProvisionalDistrict(indexMatch);
        if (provisional) {
          await loadDistrictPipeline(provisional, selectedDate, {
            isProvisional: true,
            dataIndex: idx,
          });
          recordRecentSearch({
            type: 'district',
            label: indexMatch.district,
            districtKey: indexMatch.key,
            district: indexMatch.district,
            state: indexMatch.state,
          });
          return;
        }
      }

      if (!stateOverride) {
        const outcome = await searchNominatimOnce(searchText, idx);
        if (outcome.status === 'resolved' && outcome.result) {
          await handleSelectSearchResult(outcome.result);
          return;
        }
        if (outcome.status === 'multiple') {
          setSearchFeedbackItems(outcome.candidates);
          setSearchFeedbackMessage('Multiple places found. Choose one:');
          return;
        }
        if (outcome.status === 'outside_india') {
          setErrorTone('warning');
          setErrorMessage(outcome.message);
          return;
        }
        setErrorTone('error');
        setErrorMessage(outcome.message);
        return;
      }

      const resolved = await resolveDistrict(searchText, stateOverride);
      await loadDistrictPipeline(resolved, selectedDate, { dataIndex: idx });
      const resolvedKey = getStateDistrictKey(resolved.state_name, resolved.district_name);
      if (resolvedKey) {
        recordRecentSearch({
          type: 'district',
          label: resolved.district_name,
          districtKey: resolvedKey,
          district: resolved.district_name,
          state: resolved.state_name,
        });
      }
    } catch (err) {
      setErrorTone(err instanceof OutsideIndiaError ? 'warning' : 'error');
      setErrorMessage(err?.message || 'Unable to load district data. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      setErrorTone('error');
      setErrorMessage('Geolocation is not supported by your browser.');
      return;
    }

    setErrorMessage('');
    setErrorTone('error');
    setIsLoading(true);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const resolved = await resolveDistrictByCoords(
            pos.coords.latitude,
            pos.coords.longitude
          );
          await loadDistrictPipeline(resolved, selectedDate);
        } catch (err) {
          setErrorTone(err instanceof OutsideIndiaError ? 'warning' : 'error');
          setErrorMessage(err?.message || 'Could not detect district from GPS coordinates.');
        } finally {
          setIsLoading(false);
        }
      },
      (geoErr) => {
        setIsLoading(false);
        setErrorTone('error');
        setErrorMessage(
          geoErr.code === 1
            ? 'Location permission denied. Enter a district name manually.'
            : 'Unable to determine GPS location.'
        );
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  const handleDateTimeApply = async (nextDate, nextTime) => {
    if (nextDate) {
      const prevYear = selectedDate.slice(0, 4);
      const nextYear = nextDate.slice(0, 4);
      setSelectedDate(nextDate);

      if (district && nextYear !== prevYear) {
        const expectedLoadToken = loadTokenRef.current;
        const yearToken = ++holidayYearTokenRef.current;
        try {
          const yearHolidays = await getStateHolidays(district.state_name, Number(nextYear));
          if (
            loadTokenRef.current === expectedLoadToken &&
            holidayYearTokenRef.current === yearToken
          ) {
            setHolidays(Array.isArray(yearHolidays) ? yearHolidays : []);
          }
        } catch {
          if (
            loadTokenRef.current === expectedLoadToken &&
            holidayYearTokenRef.current === yearToken
          ) {
            setHolidays([]);
          }
        }
      }
    }
    if (nextTime) {
      setSelectedTime(nextTime);
    }
  };

  const handleResetToLanding = () => {
    loadTokenRef.current += 1;
    holidayYearTokenRef.current += 1;
    cancelPreloadRef.current?.();
    cancelPreloadRef.current = null;
    setViewMode('landing');
    setIsLoading(false);
    setDistrict(null);
    setRawHotspots([]);
    setRichPlaces(null);
    setPopularityEntries(null);
    setHolidays([]);
    setCurrentIstHolidays([]);
    currentIstHolidaysYearRef.current = null;
    setLiveAlerts(null);
    setSachetAlerts([]);
    setActiveChip(ALL_FILTER);
    setFlyToTarget(null);
    setTempPin(null);
    setPendingPlaceFocus(null);
    setFocusedNeighbourKey(null);
    setSearchFeedbackItems([]);
    setSearchFeedbackMessage('');
    setNeighboursData([]);
    setSwitchError(null);
    setSuggestOpen(false);
    setIsPickingSuggestionPoint(false);
    setSuggestionDraft(null);
    setActiveHotspot(null);
    setIsHotspotPinned(false);
    setPendingMobileSpot(null);
    pendingMobileFlyNonceRef.current = null;
    setSheetPref('collapsed');
    setErrorMessage('');
    setErrorTone('error');
    setQuery('');
  };

  const handleSelectChip = useCallback((nextChip) => {
    setActiveChip(nextChip);
    setActiveHotspot(null);
    setIsHotspotPinned(false);
    setPendingMobileSpot(null);
    pendingMobileFlyNonceRef.current = null;
  }, []);

  const handlePanelSelectPlace = useCallback((spot) => {
    if (!spot) return;
    const withScore = { ...spot, crowd_score: spot.timeScore };
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 1024;
    const nonce = Date.now();

    if (isMobile) {
      pendingMobileFlyNonceRef.current = nonce;
      setActiveHotspot(null);
      setIsHotspotPinned(false);
      setPendingMobileSpot(withScore);
      setFlyToTarget({
        lat: Number(spot.lat),
        lng: Number(spot.lng),
        minZoom: 12,
        offsetYRatio: -0.1,
        mobileFly: true,
        spot: withScore,
        nonce,
      });
      return;
    }

    setActiveHotspot(withScore);
    setIsHotspotPinned(true);
    setFlyToTarget({
      lat: Number(spot.lat),
      lng: Number(spot.lng),
      minZoom: 12,
      nonce,
    });
  }, []);

  const handleSearchSelectPlace = useCallback(
    (spot) => {
      if (!spot) return;
      if (activeChip !== ALL_FILTER && spot.chipGroup !== activeChip) {
        setActiveChip(ALL_FILTER);
      }
      handlePanelSelectPlace(spot);
    },
    [activeChip, handlePanelSelectPlace]
  );

  const handleFlyToArrived = useCallback((flyTarget) => {
    if (!flyTarget?.mobileFly || !flyTarget?.spot) return;
    if (pendingMobileFlyNonceRef.current !== flyTarget.nonce) return;
    pendingMobileFlyNonceRef.current = null;
    setPendingMobileSpot(null);
    setActiveHotspot(flyTarget.spot);
    setIsHotspotPinned(true);
  }, []);

  const handleSelectHotspot = useCallback((spot) => {
    if (!spot) return;
    pendingMobileFlyNonceRef.current = null;
    setPendingMobileSpot(null);
    setActiveHotspot(spot);
    setIsHotspotPinned(true);
  }, []);

  const handleHoverHotspot = useCallback((spot) => {
    if (!spot) {
      if (!isHotspotPinnedRef.current) {
        setActiveHotspot(null);
      }
      return;
    }
    setActiveHotspot(spot);
    setIsHotspotPinned(false);
  }, []);

  const handleMapBackgroundClick = useCallback(() => {
    pendingMobileFlyNonceRef.current = null;
    setPendingMobileSpot(null);
    setActiveHotspot((prev) => (prev ? null : prev));
    setIsHotspotPinned(false);
  }, []);

  const handleCloseHotspotCard = useCallback(() => {
    setActiveHotspot(null);
  }, []);

  const resolveCurrentIstHolidays = useCallback(
    async (istYear) => {
      if (!district?.state_name) return [];
      if (currentIstHolidaysYearRef.current === istYear) {
        return currentIstHolidays;
      }
      const expectedLoadToken = loadTokenRef.current;
      const rows = await getStateHolidays(district.state_name, istYear).catch(() => []);
      const safeRows = Array.isArray(rows) ? rows : [];
      if (loadTokenRef.current === expectedLoadToken) {
        currentIstHolidaysYearRef.current = istYear;
        setCurrentIstHolidays(safeRows);
      }
      return safeRows;
    },
    [district, currentIstHolidays]
  );

  // Restore saved suggestion draft after OAuth redirect (success or cancelled).
  // Runs once per page load (StrictMode-safe) after dataIndex is available; never auto-submits.
  useEffect(() => {
    if (restoredDraftRef.current || !dataIndex?.districts) return;
    const saved = loadSuggestionDraft();
    if (!saved) {
      restoredDraftRef.current = true;
      return;
    }
    const sName = saved.district?.state_name;
    const dName = saved.district?.district_name;
    if (!saved.draft || !sName || !dName) {
      clearSuggestionDraft();
      restoredDraftRef.current = true;
      return;
    }
    const key = getStateDistrictKey(sName, dName);
    const indexEntry = key ? dataIndex.districts[key] : null;
    if (!indexEntry) {
      clearSuggestionDraft();
      restoredDraftRef.current = true;
      return;
    }
    restoredDraftRef.current = true;
    const restoredDraft = {
      ...saved.draft,
      ...(saved.pickedPoint?.lat != null && saved.pickedPoint?.lng != null
        ? { lat: saved.pickedPoint.lat, lng: saved.pickedPoint.lng }
        : {}),
    };
    const provisionalDistrict = {
      id: saved.district?.id || null,
      state_name: indexEntry.state || sName,
      district_name: indexEntry.district || dName,
      center_lat: indexEntry.centroid?.[0] ?? null,
      center_lng: indexEntry.centroid?.[1] ?? null,
      bbox: indexEntry.bbox || null,
      isProvisional: !saved.district?.id,
    };
    setSuggestionDraft(restoredDraft);
    Promise.resolve()
      .then(() => loadDistrictPipeline(provisionalDistrict, { isProvisional: !saved.district?.id }))
      .then(() => {
        setSuggestOpen(true);
      })
      .catch(() => {
        clearSuggestionDraft();
      });
  }, [dataIndex, loadDistrictPipeline]);

  const handleOpenSuggest = useCallback(
    (spot = null, triggerEl = null) => {
      suggestTriggerRef.current =
        triggerEl || (typeof document !== 'undefined' ? document.activeElement : null);
      const placeRef = spot ? getPlaceKey(spot) : '';
      setSuggestionDraft({
        type: spot ? 'crowd_report' : 'missing_place',
        title: '',
        category: spot ? '' : 'Sights',
        placeRef: placeRef || '',
        placeName: spot?.place_name || '',
        spot: spot || null,
        lat: spot && Number.isFinite(Number(spot.lat)) ? Number(spot.lat) : null,
        lng: spot && Number.isFinite(Number(spot.lng)) ? Number(spot.lng) : null,
        details: '',
        duration: 'today',
      });
      setIsPickingSuggestionPoint(false);
      setSuggestOpen(true);
    },
    []
  );

  const handleCloseSuggest = useCallback(() => {
    setSuggestOpen(false);
    setIsPickingSuggestionPoint(false);
    const trigger = suggestTriggerRef.current;
    suggestTriggerRef.current = null;
    if (trigger && typeof trigger.focus === 'function') {
      requestAnimationFrame(() => trigger.focus());
    }
  }, []);

  const handlePickSuggestionPoint = useCallback(({ lat, lng }) => {
    setSuggestionDraft((prev) =>
      prev
        ? {
            ...prev,
            lat: Number(lat),
            lng: Number(lng),
            ...(prev.type === 'sudden_event'
              ? { spot: null, placeRef: '', placeName: '' }
              : {}),
          }
        : prev
    );
    setIsPickingSuggestionPoint(false);
  }, []);

  const handleCancelPickSuggestionPoint = useCallback(() => {
    setIsPickingSuggestionPoint(false);
  }, []);

  // Global Escape key dismissal
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (isPickingSuggestionPoint) {
        setIsPickingSuggestionPoint(false);
      } else if (suggestOpen) {
        handleCloseSuggest();
      } else if (activeHotspot || pendingMobileSpot) {
        pendingMobileFlyNonceRef.current = null;
        setPendingMobileSpot(null);
        setActiveHotspot(null);
        setIsHotspotPinned(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeHotspot, pendingMobileSpot, suggestOpen, isPickingSuggestionPoint, handleCloseSuggest]);

  const isMobileSheetHidden = Boolean(activeScoredHotspot) || Boolean(pendingMobileSpot);

  return (
    <main
      className={`relative w-screen h-[100dvh] overflow-hidden ${
        viewMode === 'district' ? s.districtBg : s.landingBg
      }`}
    >
      {/* Screen 2: District Heat Map (never mounted on landing page) */}
      {viewMode === 'district' && (
        <CrowdMap
          viewMode={viewMode}
          district={district}
          scoredHotspots={scoredHotspots}
          activeHotspot={activeScoredHotspot}
          isHotspotPinned={isHotspotPinned}
          flyToTarget={flyToTarget}
          panRequest={panRequest}
          tempPin={tempPin}
          pickedPoint={
            suggestOpen &&
            suggestionDraft &&
            suggestionDraft.lat != null &&
            suggestionDraft.lng != null &&
            !suggestionDraft.spot
              ? { lat: Number(suggestionDraft.lat), lng: Number(suggestionDraft.lng) }
              : null
          }
          isPickingPoint={isPickingSuggestionPoint}
          onPickPoint={handlePickSuggestionPoint}
          neighboursData={neighboursData}
          focusedNeighbourKey={focusedNeighbourKey}
          onSelectNeighbour={handleSelectNeighbour}
          onSelectHotspot={handleSelectHotspot}
          onHoverHotspot={handleHoverHotspot}
          onMapBackgroundClick={handleMapBackgroundClick}
          onCardSpotOffscreen={handleMapBackgroundClick}
          onFlyToArrived={handleFlyToArrived}
          onScreenPointChange={setHotspotScreenPoint}
          activeChip={activeChip}
          selectedDate={selectedDate}
          selectedTime={selectedTime}
        />
      )}

      {/* Command Pill (Centered hero on Landing -> Top-Left on District View) */}
      <CommandPill
        isDistrictView={viewMode === 'district'}
        query={query}
        onQueryChange={setQuery}
        onSubmitSearch={handleSubmitSearch}
        onDetectGps={handleDetectGps}
        onOpenSuggest={handleOpenSuggest}
        selectedDate={selectedDate}
        selectedTime={selectedTime}
        holidays={holidays}
        districtName={district?.district_name || ''}
        onDateTimeApply={handleDateTimeApply}
        onResetToLanding={handleResetToLanding}
        isLoading={isLoading}
        errorMessage={errorMessage}
        errorTone={errorTone}
        activeChip={activeChip}
        onSelectChip={handleSelectChip}
        districtCatalog={districtCatalog}
        activeDistrictLabel={activeDistrictLabel}
        timeScoredHotspots={timeScoredHotspots}
        onSelectPlace={handleSearchSelectPlace}
        onSelectSearchResult={handleSelectSearchResult}
        searchFeedbackItems={searchFeedbackItems}
        searchFeedbackMessage={searchFeedbackMessage}
        onClearSearchFeedback={handleClearSearchFeedback}
        recentSearches={recentSearches}
        onSelectRecent={handleSelectRecentSearch}
        onRemoveRecent={handleRemoveRecentSearch}
      />

      {/* Screen 1 Footer & Landing About Button */}
      <LandingFooter visible={viewMode === 'landing'} />
      {viewMode === 'landing' && (
        <div className="fixed top-3 left-3 z-30">
          <AuthControl />
        </div>
      )}
      {viewMode === 'landing' && <MapCredit variant="about" />}
      {viewMode === 'landing' && <ThemeSlider placement="home" />}

      {/* Screen 2 District Overlays */}
      {viewMode === 'district' && (
        <>
          <CategoryChips activeChip={activeChip} onSelectChip={handleSelectChip} />

          <SachetAlertBanner alerts={sachetAlerts} districtKey={activeDistrictLabel} />

          <PlacesPanel
            timeScoredHotspots={timeScoredHotspots}
            activeChip={activeChip}
            hasPopularityData={hasPopularityData}
            selectedDate={selectedDate}
            selectedTime={selectedTime}
            openingHoursLib={openingHoursLib}
            onSelectPlace={handlePanelSelectPlace}
            sheetPref={sheetPref}
            isSheetHidden={isMobileSheetHidden}
            onToggleSheetPref={() =>
              setSheetPref((prev) => (prev === 'expanded' ? 'collapsed' : 'expanded'))
            }
          />

          <CrowdLegend />

          <PlaceSearch
            onSelectResult={handleSelectSearchResult}
            onSubmitFallback={handleSubmitFallbackSearch}
            districtKey={activeDistrictLabel}
            recentSearches={recentSearches}
            onSelectRecent={handleSelectRecentSearch}
            onRemoveRecent={handleRemoveRecentSearch}
          />

          <ThemeSlider placement="district" />

          <NeighbourNavList
            neighbours={neighboursData}
            onSelectNeighbour={handleSelectNeighbour}
            onFocusNeighbour={setFocusedNeighbourKey}
            onBlurNeighbour={(key) =>
              setFocusedNeighbourKey((prev) => (prev === key ? null : prev))
            }
          />

          {!isPickingSuggestionPoint && (
            <button
              type="button"
              data-district-suggest-btn="true"
              onClick={(e) => handleOpenSuggest(null, e.currentTarget)}
              aria-label="Suggest a fix for the map"
              className="hidden lg:inline-flex items-center justify-center fixed z-20 cursor-pointer pointer-events-auto min-h-[2.25rem] px-3 py-1.5 text-[0.75rem] font-semibold bottom-[var(--legend-bottom,1rem)] left-[calc(var(--legend-left,1rem)+var(--legend-w,15.5rem)+0.625rem)]"
              style={
                theme === 'minimal'
                  ? {
                      background: 'var(--min-control-bg)',
                      border: '1px solid var(--min-control-border)',
                      borderRadius: '9999px',
                      color: 'var(--min-text)',
                      fontFamily: 'var(--min-font-ui)',
                      boxShadow: 'var(--min-control-shadow)',
                    }
                  : {
                      background: 'var(--surface)',
                      border: '0.125rem solid var(--cream)',
                      borderRadius: 0,
                      color: 'var(--cream)',
                      fontFamily: 'var(--font-button)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      boxShadow: '0.1875rem 0.1875rem 0 0 var(--cream)',
                    }
              }
            >
              Suggest
            </button>
          )}

          {isPickingSuggestionPoint && (
            <div
              role="status"
              aria-live="polite"
              data-map-pick-banner="true"
              className="fixed bottom-16 left-1/2 -translate-x-1/2 z-[75] flex items-center gap-3 px-4 py-2.5 pointer-events-auto"
              style={
                theme === 'minimal'
                  ? {
                      background: 'var(--min-surface)',
                      border: '1px solid var(--min-border-strong)',
                      borderRadius: '0.75rem',
                      color: 'var(--min-text)',
                      fontFamily: 'var(--min-font-ui)',
                      fontSize: '0.84375rem',
                      boxShadow: 'var(--min-shadow-soft)',
                    }
                  : {
                      background: 'var(--surface)',
                      border: '0.125rem solid var(--cream)',
                      borderRadius: 0,
                      color: 'var(--cream)',
                      fontFamily: 'var(--font-body)',
                      fontSize: '0.84375rem',
                      boxShadow: '0.25rem 0.25rem 0 0 var(--cream)',
                    }
              }
            >
              <span>Tap the map to mark the location</span>
              <button
                type="button"
                onClick={handleCancelPickSuggestionPoint}
                className="min-h-[2.25rem] px-3 cursor-pointer font-semibold"
                style={
                  theme === 'minimal'
                    ? {
                        background: 'var(--min-surface-2)',
                        color: 'var(--min-text)',
                        border: '1px solid var(--min-border)',
                        borderRadius: '0.5rem',
                      }
                    : {
                        background: 'var(--cream)',
                        color: 'var(--dark-text)',
                        border: 'none',
                        borderRadius: 0,
                      }
                }
              >
                Cancel
              </button>
            </div>
          )}

          <SuggestModal
            isOpen={suggestOpen}
            isPickingPoint={isPickingSuggestionPoint}
            draft={suggestionDraft}
            onDraftChange={setSuggestionDraft}
            onStartPickPoint={() => setIsPickingSuggestionPoint(true)}
            onClose={handleCloseSuggest}
            district={district}
            hasRichPlaces={hasRichPlaces}
            liveAlerts={liveAlerts}
            openingHoursLib={openingHoursLib}
            openingHoursPending={
              districtHasOpeningHours &&
              openingHoursState !== 'ready' &&
              openingHoursState !== 'error'
            }
            onResolveCurrentIstHolidays={resolveCurrentIstHolidays}
            timeScoredHotspots={timeScoredHotspots}
          />

          {showSlowLoading && (
            <div className="fixed inset-0 z-30 flex items-center justify-center pointer-events-none">
              <div className={s.loadingPillClass} style={s.loadingPillStyle}>
                Loading district map...
              </div>
            </div>
          )}

          {switchError && (
            <div
              role="alert"
              data-switch-error="true"
              className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 pointer-events-auto"
              style={{
                background: theme === 'minimal' ? 'var(--min-surface)' : 'var(--surface)',
                border:
                  theme === 'minimal'
                    ? '1px solid var(--min-border-strong)'
                    : '0.125rem solid var(--danger)',
                borderRadius: theme === 'minimal' ? '0.75rem' : 0,
                boxShadow:
                  theme === 'minimal'
                    ? 'var(--min-shadow-soft)'
                    : '0.25rem 0.25rem 0 0 var(--danger)',
                color: theme === 'minimal' ? 'var(--min-text)' : 'var(--cream)',
                fontFamily: theme === 'minimal' ? 'var(--min-font-ui)' : 'var(--font-body)',
                fontSize: '0.8125rem',
              }}
            >
              <span>{switchError.message}</span>
              <button
                type="button"
                onClick={() => handleSelectNeighbour(switchError.districtKey)}
                className="px-2.5 py-1 min-h-[2rem] cursor-pointer font-semibold"
                style={{
                  background: theme === 'minimal' ? 'var(--min-surface-2)' : 'var(--cream)',
                  color: theme === 'minimal' ? 'var(--min-text)' : 'var(--dark-text)',
                  border: theme === 'minimal' ? '1px solid var(--min-border)' : 'none',
                  borderRadius: theme === 'minimal' ? '0.375rem' : 0,
                }}
              >
                Retry
              </button>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setSwitchError(null)}
                className="px-1.5 py-1 bg-transparent border-none cursor-pointer"
                style={{ color: 'inherit' }}
              >
                ×
              </button>
            </div>
          )}

          <HotspotCard
            hotspot={activeScoredHotspot}
            openingHoursLib={openingHoursLib}
            screenPoint={hotspotScreenPoint}
            timeScoredHotspots={timeScoredHotspots}
            hasPopularityData={hasPopularityData}
            selectedDate={selectedDate}
            selectedTime={selectedTime}
            todayStr={todayStr}
            onRequestPan={setPanRequest}
            onOpenSuggest={handleOpenSuggest}
          />
        </>
      )}
    </main>
  );
}
