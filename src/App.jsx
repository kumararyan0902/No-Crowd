import { useState, useEffect, useMemo, useCallback } from 'react';
import CrowdMap from './components/CrowdMap';
import CommandPill from './components/CommandPill';
import LandingFooter from './components/LandingFooter';
import AboutModal from './components/AboutModal';
import HotspotCard from './components/HotspotCard';
import { getTodayDateString, scoreHotspots } from './utils/crowdScoring';
import { getCurrentHourTimeString, getDistrictSlug } from './utils/dateTimeHelpers';
import { prepareDistrictPlaces, applyTimeProfile } from './utils/timeProfiles';
import { resolveDistrict, resolveDistrictByCoords } from './services/districtService';
import { getDistrictHotspots } from './services/hotspotService';
import { getStateHolidays } from './services/holidayService';
import { getLiveAlerts } from './services/liveAlertsService';

const districtStaticCache = new Map();

async function fetchOptionalJsonArray(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    const parsed = await res.json();
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function loadDistrictStaticData(districtName) {
  const slug = getDistrictSlug(districtName);
  if (!slug) return { richPlaces: null, popularityEntries: null };
  if (districtStaticCache.has(slug)) {
    return districtStaticCache.get(slug);
  }
  const base = import.meta.env.BASE_URL || '/';
  const [richPlaces, popularityEntries] = await Promise.all([
    fetchOptionalJsonArray(`${base}data/${slug}-places.json`),
    fetchOptionalJsonArray(`${base}data/popularity/${slug}.json`),
  ]);
  const validRich = Array.isArray(richPlaces) && richPlaces.length > 0 ? richPlaces : null;
  const result = { richPlaces: validRich, popularityEntries };
  districtStaticCache.set(slug, result);
  return result;
}

export default function App() {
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
  const [liveAlerts, setLiveAlerts] = useState(null);
  const [activeChip] = useState('Sights');

  const [activeHotspot, setActiveHotspot] = useState(null);
  const [hotspotScreenPoint, setHotspotScreenPoint] = useState(null);
  const [aboutOpen, setAboutOpen] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const hasRichPlaces = Boolean(richPlaces && richPlaces.length > 0);
  const sourcePlaces = hasRichPlaces ? richPlaces : rawHotspots;

  // Step 1-2: Popularity override -> day scoring -> time multiplier -> chip filter
  const { places: preparedPlaces } = useMemo(
    () => prepareDistrictPlaces(sourcePlaces, popularityEntries),
    [sourcePlaces, popularityEntries]
  );

  const { scoredHotspots: dayScoredHotspots } = useMemo(() => {
    return scoreHotspots({
      hotspots: preparedPlaces,
      holidays,
      liveAlerts,
      selectedDate,
      districtName: district?.district_name || '',
      todayStr,
    });
  }, [preparedPlaces, holidays, liveAlerts, selectedDate, district, todayStr]);

  const timeScoredHotspots = useMemo(
    () => applyTimeProfile(dayScoredHotspots, selectedTime),
    [dayScoredHotspots, selectedTime]
  );

  const scoredHotspots = useMemo(
    () =>
      timeScoredHotspots
        .filter((spot) => spot.chipGroup === activeChip)
        .map((spot) => ({
          ...spot,
          crowd_score: spot.timeScore,
        })),
    [timeScoredHotspots, activeChip]
  );

  // Keep activeHotspot synced with updated score when date or time changes
  const activeScoredHotspot = useMemo(() => {
    if (!activeHotspot) return null;
    return (
      scoredHotspots.find(
        (s) =>
          (activeHotspot.id && s.id === activeHotspot.id) ||
          s.place_name === activeHotspot.place_name
      ) || activeHotspot
    );
  }, [activeHotspot, scoredHotspots]);

  const loadDistrictPipeline = useCallback(async (resolvedDistrict, targetDate) => {
    const targetYear = Number((targetDate || todayStr).slice(0, 4)) || new Date().getFullYear();

    setDistrict(resolvedDistrict);
    setQuery(
      resolvedDistrict.state_name
        ? `${resolvedDistrict.district_name}, ${resolvedDistrict.state_name}`
        : resolvedDistrict.district_name
    );
    setActiveHotspot(null);
    setViewMode('district');

    const [spots, stateHolidays, alerts, staticData] = await Promise.all([
      getDistrictHotspots(resolvedDistrict),
      getStateHolidays(resolvedDistrict.state_name, targetYear),
      getLiveAlerts(resolvedDistrict),
      loadDistrictStaticData(resolvedDistrict.district_name),
    ]);

    setRawHotspots(spots);
    setHolidays(stateHolidays);
    setLiveAlerts(alerts);
    setRichPlaces(staticData.richPlaces);
    setPopularityEntries(staticData.popularityEntries);
  }, [todayStr]);

  const handleSubmitSearch = async (searchText) => {
    setErrorMessage('');
    setIsLoading(true);

    try {
      const resolved = await resolveDistrict(searchText);
      await loadDistrictPipeline(resolved, selectedDate);
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to load district data. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickSelect = (cityName) => {
    if (isLoading) return;
    setQuery(cityName);
    handleSubmitSearch(cityName);
  };

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      setErrorMessage('Geolocation is not supported by your browser.');
      return;
    }

    setErrorMessage('');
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
          setErrorMessage(err?.message || 'Could not detect district from GPS coordinates.');
        } finally {
          setIsLoading(false);
        }
      },
      (geoErr) => {
        setIsLoading(false);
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
        const yearHolidays = await getStateHolidays(district.state_name, Number(nextYear));
        setHolidays(yearHolidays);
      }
    }
    if (nextTime) {
      setSelectedTime(nextTime);
    }
  };

  const handleResetToLanding = () => {
    setViewMode('landing');
    setIsLoading(false);
    setDistrict(null);
    setRawHotspots([]);
    setRichPlaces(null);
    setPopularityEntries(null);
    setActiveHotspot(null);
    setErrorMessage('');
    setQuery('');
  };

  const handleSelectHotspot = useCallback((spot) => {
    setActiveHotspot((prev) => {
      if (!prev) return spot;
      if (prev.isPuriPlace || spot.isPuriPlace) {
        const isSamePuri =
          Boolean(prev.isPuriPlace) === Boolean(spot.isPuriPlace) &&
          prev.id != null &&
          prev.id === spot.id;
        return isSamePuri ? null : spot;
      }
      const isSame =
        (prev.id && spot.id === prev.id) || prev.place_name === spot.place_name;
      if (isSame) {
        return null;
      }
      return spot;
    });
  }, []);

  const handleMapBackgroundClick = useCallback(() => {
    setActiveHotspot((prev) => (prev ? null : prev));
  }, []);

  const handleCloseHotspotCard = useCallback(() => {
    setActiveHotspot(null);
  }, []);

  const handleOpenAbout = () => {
    setAboutOpen(true);
  };

  const handleCloseAbout = () => {
    setAboutOpen(false);
  };

  // Global Escape key dismissal
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (aboutOpen) {
        setAboutOpen(false);
      } else if (activeHotspot) {
        setActiveHotspot(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [aboutOpen, activeHotspot]);

  return (
    <main
      className={`relative w-screen h-screen overflow-hidden ${
        viewMode === 'district' ? 'bg-[#0E0E10]' : 'bg-[#111113]'
      }`}
    >
      {/* Screen 2: District Heat Map (never mounted on landing page) */}
      {viewMode === 'district' && (
        <CrowdMap
          viewMode={viewMode}
          district={district}
          hasRichPlaces={hasRichPlaces}
          scoredHotspots={scoredHotspots}
          activeHotspot={activeScoredHotspot}
          onSelectHotspot={handleSelectHotspot}
          onMapBackgroundClick={handleMapBackgroundClick}
          onScreenPointChange={setHotspotScreenPoint}
        />
      )}

      {/* Command Pill (Centered hero on Landing -> Top-Left on District View) */}
      <CommandPill
        isDistrictView={viewMode === 'district'}
        query={query}
        onQueryChange={setQuery}
        onSubmitSearch={handleSubmitSearch}
        onQuickSelect={handleQuickSelect}
        onDetectGps={handleDetectGps}
        selectedDate={selectedDate}
        selectedTime={selectedTime}
        holidays={holidays}
        districtName={district?.district_name || ''}
        onDateTimeApply={handleDateTimeApply}
        onResetToLanding={handleResetToLanding}
        isLoading={isLoading}
        errorMessage={errorMessage}
      />

      {/* Screen 1 Footer & About Modal */}
      <LandingFooter visible={viewMode === 'landing'} onOpenAbout={handleOpenAbout} />
      <AboutModal isOpen={aboutOpen} onClose={handleCloseAbout} />

      {/* Screen 2 District Overlays */}
      {viewMode === 'district' && (
        <>
          {isLoading && (
            <div className="fixed inset-0 z-30 flex items-center justify-center pointer-events-none">
              <div
                style={{
                  background: 'rgba(18, 19, 24, 0.88)',
                  backdropFilter: 'blur(12px)',
                  WebkitBackdropFilter: 'blur(12px)',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: '9999px',
                  padding: '10px 18px',
                  fontSize: '13px',
                  fontWeight: 500,
                  color: '#F4F4F5',
                }}
              >
                Loading district map...
              </div>
            </div>
          )}

          <HotspotCard
            hotspot={activeScoredHotspot}
            screenPoint={hotspotScreenPoint}
            onClose={handleCloseHotspotCard}
          />
        </>
      )}
    </main>
  );
}
