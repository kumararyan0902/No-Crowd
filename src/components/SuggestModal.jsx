import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, MapPin, MapPinPlus, TriangleAlert, Users, X, Zap } from 'lucide-react';
import { useTheme } from '../theme/ThemeContext.jsx';
import { getStatusChipStyle, STATUS_COLORS } from '../utils/statusColors';
import {
  buildReportPayload,
  canReportAtSpot,
  computeCurrentKolkataPrediction,
  getCurrentKolkataDateTime,
  getOrCreateDeviceId,
  getPlaceKey,
  REPORT_LEVEL_OPTIONS,
  REPORT_MESSAGES,
} from '../utils/crowdReport';
import { evaluateOpeningHoursAtInstant } from '../utils/openingHours';
import { requestUserLocation, submitCrowdReport } from '../services/crowdReportService';
import { resolveRealDistrictId, submitSuggestion } from '../services/suggestionService';
import {
  AUTH_REQUIRED_MESSAGE,
  clearSuggestionDraft,
  getAccessToken,
  saveSuggestionDraft,
  signInWithGoogle,
} from '../services/authService';
import { supabase } from '../services/supabaseClient';
import {
  EVENT_DURATIONS,
  MISSING_PLACE_CATEGORIES,
  SUGGESTION_MESSAGES,
  validateSuggestionDraft,
  WRONG_INFO_CATEGORIES,
} from '../utils/suggestionValidation';

const CHOICES = [
  { id: 'crowd_report', label: 'How busy is it now?', hint: 'How busy is it?', Icon: Users },
  { id: 'missing_place', label: 'Missing place', hint: 'We skipped a spot', Icon: MapPinPlus },
  { id: 'wrong_info', label: 'Wrong or missing information', hint: "Something's off", Icon: TriangleAlert },
  { id: 'sudden_event', label: 'Sudden event', hint: 'Something just happened', Icon: Zap },
];

const SIGNED_OUT_COPY =
  'Almost there! Sign in so we can post your suggestion. Your words will wait right here.';

const STYLES = {
  minimal: {
    backdrop: 'bg-black/60',
    panelClass: 'rounded-[1rem] lg:rounded-[1rem] rounded-b-none lg:rounded-b-[1rem]',
    panelStyle: {
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      boxShadow: 'var(--min-shadow-soft)',
      color: 'var(--min-text)',
      fontFamily: 'var(--min-font-ui)',
    },
    titleStyle: {
      fontFamily: 'var(--min-font-wordmark)',
      fontWeight: 700,
      fontSize: '1.125rem',
      letterSpacing: '-0.02em',
      color: 'var(--min-text)',
    },
    mutedStyle: { color: 'var(--min-text-2)', fontSize: '0.75rem' },
    choiceIdleStyle: {
      background: 'rgba(255, 255, 255, 0.03)',
      border: '1px solid var(--min-border)',
      borderRadius: '0.75rem',
      color: 'var(--min-text)',
    },
    choiceActiveStyle: {
      background: 'rgba(94, 221, 168, 0.12)',
      border: '2px solid #5EDDA8',
      borderRadius: '0.75rem',
      color: 'var(--min-text)',
    },
    choiceTickColor: '#5EDDA8',
    inputStyle: {
      background: 'rgba(255, 255, 255, 0.04)',
      border: '1px solid var(--min-border)',
      borderRadius: '0.5rem',
      color: 'var(--min-text)',
      fontFamily: 'var(--min-font-ui)',
      fontSize: '0.875rem',
    },
    chipIdleStyle: {
      background: 'rgba(255, 255, 255, 0.04)',
      border: '1px solid var(--min-border)',
      borderRadius: '0.5rem',
      color: 'var(--min-text-2)',
    },
    chipActiveStyle: {
      background: '#F4F4F5',
      border: '1px solid #F4F4F5',
      borderRadius: '0.5rem',
      color: '#0B0C0F',
    },
    primaryBtnStyle: {
      background: '#F4F4F5',
      color: '#0B0C0F',
      border: '1px solid #F4F4F5',
      borderRadius: '0.625rem',
      fontWeight: 600,
    },
    secondaryBtnStyle: {
      background: 'transparent',
      color: 'var(--min-text)',
      border: '1px solid var(--min-border)',
      borderRadius: '0.625rem',
      fontWeight: 500,
    },
    errorColor: '#FCA5A5',
    successColor: '#6EE7B7',
    reportBtnLevelStyles: {
      Calm: {
        ...getStatusChipStyle('Calm', 'minimal'),
        border: `1px solid ${STATUS_COLORS.minimal.Calm.edge}`,
        borderRadius: '0.5rem',
      },
      Moderate: {
        ...getStatusChipStyle('Moderate', 'minimal'),
        border: `1px solid ${STATUS_COLORS.minimal.Moderate.edge}`,
        borderRadius: '0.5rem',
      },
      Busy: {
        ...getStatusChipStyle('Busy', 'minimal'),
        border: `1px solid ${STATUS_COLORS.minimal.Busy.edge}`,
        borderRadius: '0.5rem',
      },
    },
    closeBtnClass:
      'flex items-center justify-center w-[2.75rem] h-[2.75rem] rounded-full bg-transparent border-none text-[var(--min-text-2)] hover:text-[var(--min-text)] hover:bg-white/[0.08] cursor-pointer shrink-0',
    listBoxStyle: {
      background: 'var(--min-surface-2)',
      border: '1px solid var(--min-border)',
      borderRadius: '0.5rem',
    },
  },
  brutalist: {
    backdrop: 'bg-black/70',
    panelClass: 'rounded-none',
    panelStyle: {
      background: 'var(--surface)',
      border: '0.125rem solid var(--cream)',
      boxShadow: '0.375rem 0.375rem 0 0 var(--cream)',
      color: 'var(--cream)',
      fontFamily: 'var(--font-body)',
    },
    titleStyle: {
      fontFamily: 'var(--font-display)',
      fontWeight: 400,
      fontSize: '1.25rem',
      letterSpacing: '0.04em',
      color: 'var(--cream)',
    },
    mutedStyle: { color: 'var(--muted)', fontSize: '0.75rem' },
    choiceIdleStyle: {
      background: 'var(--surface)',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      boxShadow: '0.1875rem 0.1875rem 0 0 var(--cream)',
      color: 'var(--cream)',
    },
    choiceActiveStyle: {
      background: 'rgba(22, 163, 74, 0.14)',
      border: '0.1875rem solid #16A34A',
      borderRadius: 0,
      boxShadow: '0.1875rem 0.1875rem 0 0 #16A34A',
      color: 'var(--cream)',
    },
    choiceTickColor: '#16A34A',
    inputStyle: {
      background: 'var(--surface)',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      color: 'var(--cream)',
      fontFamily: 'var(--font-body)',
      fontSize: '0.875rem',
    },
    chipIdleStyle: {
      background: 'var(--surface)',
      border: '0.125rem solid var(--line)',
      borderRadius: 0,
      color: 'var(--cream)',
    },
    chipActiveStyle: {
      background: 'var(--cream)',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      color: 'var(--dark-text)',
    },
    primaryBtnStyle: {
      background: 'var(--cream)',
      color: 'var(--dark-text)',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      fontFamily: 'var(--font-button)',
      fontWeight: 600,
      textTransform: 'uppercase',
      letterSpacing: '0.06em',
    },
    secondaryBtnStyle: {
      background: 'transparent',
      color: 'var(--cream)',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      fontFamily: 'var(--font-button)',
      fontWeight: 500,
      textTransform: 'uppercase',
      letterSpacing: '0.06em',
    },
    errorColor: '#B91C1C',
    successColor: '#15803D',
    reportBtnLevelStyles: {
      Calm: {
        ...getStatusChipStyle('Calm', 'brutalist'),
        border: `0.125rem solid ${STATUS_COLORS.brutalist.Calm.edge}`,
        borderRadius: 0,
        fontFamily: 'var(--font-mono)',
        fontWeight: 700,
        textTransform: 'uppercase',
      },
      Moderate: {
        ...getStatusChipStyle('Moderate', 'brutalist'),
        border: `0.125rem solid ${STATUS_COLORS.brutalist.Moderate.edge}`,
        borderRadius: 0,
        fontFamily: 'var(--font-mono)',
        fontWeight: 700,
        textTransform: 'uppercase',
      },
      Busy: {
        ...getStatusChipStyle('Busy', 'brutalist'),
        border: `0.125rem solid ${STATUS_COLORS.brutalist.Busy.edge}`,
        borderRadius: 0,
        fontFamily: 'var(--font-mono)',
        fontWeight: 700,
        textTransform: 'uppercase',
      },
    },
    closeBtnClass:
      'flex items-center justify-center w-[2.75rem] h-[2.75rem] rounded-none bg-transparent border border-[var(--line)] text-[var(--cream)] hover:bg-[var(--cream)] hover:text-[var(--dark-text)] cursor-pointer shrink-0',
    listBoxStyle: {
      background: 'var(--surface)',
      border: '0.125rem solid var(--line)',
      borderRadius: 0,
    },
  },
};

function getFocusableElements(container) {
  if (!container) return [];
  return [...container.querySelectorAll(
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter((el) => el.offsetParent !== null || el === document.activeElement);
}

export default function SuggestModal({
  isOpen,
  isPickingPoint = false,
  draft,
  onDraftChange,
  onStartPickPoint,
  onClose,
  district,
  hasRichPlaces = false,
  liveAlerts,
  openingHoursLib = null,
  openingHoursPending = false,
  onResolveCurrentIstHolidays,
  timeScoredHotspots = [],
}) {
  const { theme } = useTheme();
  const s = STYLES[theme];
  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);

  const [placeFilter, setPlaceFilter] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitState, setSubmitState] = useState({ status: 'idle', message: '' });
  const [isSending, setIsSending] = useState(false);
  const [reportState, setReportState] = useState({ status: 'idle', message: '' });
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [isSignedOut, setIsSignedOut] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [animState, setAnimState] = useState('closed');

  const isVisible = isOpen && !isPickingPoint;

  // Check sign-in state whenever dialog opens (only show signed-out prompt when signed out)
  useEffect(() => {
    if (!isVisible) return undefined;
    let active = true;
    getAccessToken().then((token) => {
      if (active) setIsSignedOut(!token);
    });
    return () => {
      active = false;
    };
  }, [isVisible]);

  // Open/close animation lifecycle (transform & opacity only, respects prefers-reduced-motion)
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

    if (isVisible) {
      setIsMounted(true);
      if (reduced) {
        setAnimState('open');
        return undefined;
      }
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setAnimState('open'));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    if (!isMounted) return undefined;
    if (reduced) {
      setAnimState('closed');
      setIsMounted(false);
      return undefined;
    }
    setAnimState('closing');
    const exitMs = typeof window !== 'undefined' && window.innerWidth >= 1024 ? 180 : 200;
    const timer = setTimeout(() => {
      setAnimState('closed');
      setIsMounted(false);
    }, exitMs);
    return () => clearTimeout(timer);
  }, [isVisible, isMounted]);

  // Focus management, Tab trap, and Escape dismissal
  useEffect(() => {
    if (!isVisible) return undefined;
    const focusTimer = requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose?.();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = getFocusableElements(dialogRef.current);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      cancelAnimationFrame(focusTimer);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isVisible, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setPlaceFilter('');
      setFieldErrors({});
      setSubmitState({ status: 'idle', message: '' });
      setIsSending(false);
      setReportState({ status: 'idle', message: '' });
      setIsSubmittingReport(false);
    }
  }, [isOpen]);

  const matchedPlaces = useMemo(() => {
    const q = placeFilter.trim().toLowerCase();
    const list = Array.isArray(timeScoredHotspots) ? timeScoredHotspots : [];
    const filtered = q
      ? list.filter((p) => String(p.place_name || '').toLowerCase().includes(q))
      : list;
    return filtered.slice(0, 6);
  }, [placeFilter, timeScoredHotspots]);

  const selectedSpot = useMemo(() => {
    if (draft?.spot) return draft.spot;
    if (!draft?.placeRef || !Array.isArray(timeScoredHotspots)) return null;
    return timeScoredHotspots.find((p) => getPlaceKey(p) === draft.placeRef) || null;
  }, [draft?.spot, draft?.placeRef, timeScoredHotspots]);

  if ((!isMounted && !isVisible) || !draft) return null;

  const activeChoice = draft.type || 'missing_place';

  const updateField = (patch) => {
    onDraftChange?.({ ...draft, ...patch });
    setFieldErrors((prev) => {
      if (Object.keys(prev).length === 0) return prev;
      const next = { ...prev };
      for (const k of Object.keys(patch)) {
        delete next[k];
        if (k === 'lat' || k === 'lng') delete next.location;
        if (k === 'placeRef' || k === 'placeName') {
          delete next.place;
          delete next.location;
        }
      }
      return next;
    });
    if (submitState.status !== 'idle') {
      setSubmitState({ status: 'idle', message: '' });
    }
  };

  const handleSelectChoice = (nextType) => {
    setFieldErrors({});
    setSubmitState({ status: 'idle', message: '' });
    setReportState({ status: 'idle', message: '' });
    onDraftChange?.({
      ...draft,
      type: nextType,
      duration: nextType === 'sudden_event' ? draft.duration || 'today' : draft.duration,
    });
  };

  const handlePickExistingPlace = (spot) => {
    if (!spot) return;
    const key = getPlaceKey(spot);
    updateField({
      spot,
      placeRef: key,
      placeName: spot.place_name || '',
      lat: Number(spot.lat),
      lng: Number(spot.lng),
    });
    setPlaceFilter('');
  };

  const handleSendSuggestion = async (e) => {
    if (e) e.preventDefault();
    if (isSending) return;
    setSubmitState({ status: 'idle', message: '' });

    // Validate fields client-side first (using placeholder UUID only for field checks if pending)
    const previewCheck = validateSuggestionDraft(
      draft,
      '00000000-0000-0000-0000-000000000000'
    );
    if (!previewCheck.ok && Object.keys(previewCheck.fieldErrors).length > 0) {
      setFieldErrors(previewCheck.fieldErrors);
      setSubmitState({ status: 'error', message: previewCheck.summary });
      return;
    }

    setFieldErrors({});
    setIsSending(true);
    setSubmitState({ status: 'pending', message: SUGGESTION_MESSAGES.district_pending });
    try {
      // Owner requirement: always wait for the real Supabase UUID; never send a provisional/local id.
      const realDistrictId = await resolveRealDistrictId(district);
      if (!realDistrictId) {
        setSubmitState({
          status: 'district_failed',
          message: SUGGESTION_MESSAGES.district_failed,
        });
        return;
      }

      const finalValidation = validateSuggestionDraft(draft, realDistrictId);
      if (!finalValidation.ok) {
        setFieldErrors(finalValidation.fieldErrors);
        setSubmitState({ status: 'error', message: finalValidation.summary });
        return;
      }

      const savedPoint =
        draft && Number.isFinite(Number(draft.lat)) && Number.isFinite(Number(draft.lng))
          ? { lat: Number(draft.lat), lng: Number(draft.lng) }
          : null;

      const accessToken = await getAccessToken();
      if (!accessToken) {
        saveSuggestionDraft({
          draft,
          district: district
            ? {
                state_name: district.state_name,
                district_name: district.district_name,
                id: district.id,
              }
            : null,
          pickedPoint: savedPoint,
          view: 'district',
        });
        setSubmitState({ status: 'auth_required', message: AUTH_REQUIRED_MESSAGE });
        return;
      }

      const res = await submitSuggestion(finalValidation.payload);
      if (res.status === 'auth_required') {
        saveSuggestionDraft({
          draft,
          district: district
            ? {
                state_name: district.state_name,
                district_name: district.district_name,
                id: district.id,
              }
            : null,
          pickedPoint: savedPoint,
          view: 'district',
        });
      } else if (res.status === 'saved') {
        clearSuggestionDraft();
      }
      setSubmitState(res);
    } catch {
      setSubmitState({ status: 'error', message: SUGGESTION_MESSAGES.error });
    } finally {
      setIsSending(false);
    }
  };

  const hasPlaceHours = Boolean(
    selectedSpot &&
      typeof selectedSpot.opening_hours === 'string' &&
      selectedSpot.opening_hours.trim()
  );
  const isSpotClosedNow = Boolean(
    hasPlaceHours &&
      openingHoursLib &&
      evaluateOpeningHoursAtInstant(selectedSpot.opening_hours, new Date(), openingHoursLib) ===
        'closed'
  );
  const isHoursPendingForSpot = hasPlaceHours && openingHoursPending;
  const canSubmitCrowdReport = Boolean(
    selectedSpot &&
      district &&
      Boolean(supabase) &&
      canReportAtSpot(
        // Allow provisional district here so clicking waits cleanly for the real UUID.
        district.isProvisional ? { ...district, id: '00000000-0000-0000-0000-000000000000' } : district,
        selectedSpot,
        Boolean(supabase),
        hasRichPlaces
      ) &&
      !isSpotClosedNow &&
      !isHoursPendingForSpot
  );

  const handleSubmitCrowdReport = async (reportedLevel) => {
    if (!canSubmitCrowdReport || isSubmittingReport || !selectedSpot || !district) return;
    setIsSubmittingReport(true);
    setReportState({ status: 'idle', message: '' });
    try {
      const realDistrictId = await resolveRealDistrictId(district);
      if (!realDistrictId) {
        setReportState({
          status: 'district_failed',
          message: SUGGESTION_MESSAGES.district_failed,
        });
        return;
      }

      const location = await requestUserLocation();
      if (!location.ok) {
        setReportState({ status: 'location_denied', message: REPORT_MESSAGES.location_denied });
        return;
      }

      const now = new Date();
      const ist = getCurrentKolkataDateTime(now);
      const istHolidays = onResolveCurrentIstHolidays
        ? await onResolveCurrentIstHolidays(ist.year)
        : [];
      const prediction = computeCurrentKolkataPrediction({
        spot: selectedSpot,
        holidays: istHolidays,
        liveAlerts,
        districtName: district.district_name || '',
        now,
      });

      const deviceId = getOrCreateDeviceId();
      const payload = buildReportPayload({
        districtId: realDistrictId,
        spot: selectedSpot,
        reportedLevel,
        prediction,
        deviceId,
        userLat: location.lat,
        userLng: location.lng,
      });
      const result = await submitCrowdReport(payload);
      setReportState(result);
    } catch {
      setReportState({ status: 'error', message: REPORT_MESSAGES.error });
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const renderPlacePicker = (requiredLabel) => (
    <div className="flex flex-col gap-1.5">
      <label className="text-[0.8125rem] font-medium" htmlFor="suggest-place-search">
        {requiredLabel}
      </label>
      {selectedSpot ? (
        <div
          className="flex items-center justify-between gap-2 px-3 py-2 text-[0.8125rem]"
          style={s.listBoxStyle}
        >
          <span className="truncate font-medium">{selectedSpot.place_name}</span>
          <button
            type="button"
            onClick={() => updateField({ spot: null, placeRef: '', placeName: '', lat: null, lng: null })}
            className="text-[0.75rem] underline bg-transparent border-none cursor-pointer shrink-0"
            style={{ color: 'inherit' }}
          >
            Change
          </button>
        </div>
      ) : (
        <>
          <input
            id="suggest-place-search"
            type="text"
            value={placeFilter}
            onChange={(e) => setPlaceFilter(e.target.value)}
            placeholder="Search places in this district..."
            autoComplete="off"
            className="w-full min-h-[2.75rem] px-3 outline-none"
            style={s.inputStyle}
          />
          {matchedPlaces.length > 0 && (
            <div
              role="listbox"
              aria-label="Places in this district"
              className="max-h-[9rem] overflow-y-auto overscroll-contain flex flex-col"
              style={s.listBoxStyle}
            >
              {matchedPlaces.map((p) => (
                <button
                  key={getPlaceKey(p) || p.place_name}
                  type="button"
                  role="option"
                  aria-selected="false"
                  onClick={() => handlePickExistingPlace(p)}
                  className="w-full text-left px-3 py-2 min-h-[2.5rem] bg-transparent border-none cursor-pointer text-[0.8125rem] hover:opacity-80 truncate"
                  style={{ color: 'inherit' }}
                >
                  {p.place_name}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {fieldErrors.place && (
        <p role="alert" className="m-0 text-[0.75rem]" style={{ color: s.errorColor }}>
          {fieldErrors.place}
        </p>
      )}
    </div>
  );

  const hasPickedCoords =
    draft.lat != null &&
    draft.lng != null &&
    Number.isFinite(Number(draft.lat)) &&
    Number.isFinite(Number(draft.lng));

  const handleContinueWithGoogle = async () => {
    const savedPoint =
      draft && Number.isFinite(Number(draft.lat)) && Number.isFinite(Number(draft.lng))
        ? { lat: Number(draft.lat), lng: Number(draft.lng) }
        : null;
    saveSuggestionDraft({
      draft,
      district: district
        ? {
            state_name: district.state_name,
            district_name: district.district_name,
            id: district.id,
          }
        : null,
      pickedPoint: savedPoint,
      view: 'district',
    });
    const authRes = await signInWithGoogle();
    if (!authRes.ok) {
      setSubmitState({
        status: 'auth_required',
        message: authRes.error || SIGNED_OUT_COPY,
      });
    }
  };

  return (
    <div
      className={`suggest-backdrop fixed inset-0 z-[80] flex items-end lg:items-center justify-center p-0 lg:p-4 ${s.backdrop}`}
      data-state={animState}
      onClick={onClose}
      data-suggest-backdrop="true"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="suggest-dialog-title"
        data-suggest-dialog="true"
        data-state={animState}
        onClick={(e) => e.stopPropagation()}
        className={`suggest-panel w-full lg:max-w-[28rem] max-h-[85dvh] overflow-y-auto overscroll-contain p-4 ${s.panelClass}`}
        style={s.panelStyle}
      >
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="min-w-0">
            <h2 id="suggest-dialog-title" className="m-0 leading-tight" style={s.titleStyle}>
              Help fix the map
            </h2>
            {district?.district_name && (
              <p className="m-0 mt-0.5 truncate" style={s.mutedStyle}>
                {district.state_name
                  ? `${district.district_name}, ${district.state_name}`
                  : district.district_name}
              </p>
            )}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close Help fix the map"
            className={s.closeBtnClass}
          >
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        {/* Four choices (2 x 2 grid) */}
        <div
          role="radiogroup"
          aria-label="What would you like to report?"
          data-suggest-type-grid="true"
          className="grid grid-cols-2 gap-2 mb-3"
        >
          {CHOICES.map(({ id, label, hint, Icon }) => {
            const selected = activeChoice === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={selected}
                data-suggest-choice={id}
                onClick={() => handleSelectChoice(id)}
                className="suggest-type-card relative w-full min-h-[4.75rem] p-3 flex flex-col items-start justify-between gap-1 text-left cursor-pointer"
                style={selected ? s.choiceActiveStyle : s.choiceIdleStyle}
              >
                <div className="w-full flex items-center justify-between gap-1">
                  <Icon size={18} strokeWidth={2} aria-hidden="true" />
                  {selected && (
                    <Check
                      size={16}
                      strokeWidth={2.5}
                      aria-hidden="true"
                      style={{ color: s.choiceTickColor }}
                    />
                  )}
                </div>
                <span className="text-[0.8125rem] font-semibold leading-tight">{label}</span>
                <span className="text-[0.71875rem] leading-tight opacity-75">{hint}</span>
              </button>
            );
          })}
        </div>

        {/* Choice 1: Existing crowd report controls */}
        {activeChoice === 'crowd_report' && (
          <div className="flex flex-col gap-2.5" data-suggest-crowd-report="true">
            {!selectedSpot ? (
              renderPlacePicker('Pick a place to report')
            ) : (
              <>
                <p className="m-0 text-[0.8125rem] font-medium">
                  Place: {selectedSpot.place_name}
                </p>
                {canSubmitCrowdReport ? (
                  <div
                    role="group"
                    aria-label="Report current crowd level"
                    className="flex items-stretch gap-2"
                  >
                    {REPORT_LEVEL_OPTIONS.map(({ level, label }) => (
                      <button
                        key={level}
                        type="button"
                        disabled={isSubmittingReport}
                        onClick={() => handleSubmitCrowdReport(level)}
                        className="flex-1 min-h-[2.75rem] px-2 text-[0.8125rem] font-semibold cursor-pointer"
                        style={{
                          ...(s.reportBtnLevelStyles[label] || {}),
                          opacity: isSubmittingReport ? 0.55 : 1,
                          cursor: isSubmittingReport ? 'not-allowed' : 'pointer',
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 text-[0.8125rem]" style={s.mutedStyle}>
                    {isSpotClosedNow
                      ? 'This place appears closed right now. Choose "Wrong or missing information" if its hours are wrong.'
                      : 'Crowd reporting is unavailable for this place right now.'}
                  </p>
                )}
                <p className="m-0" style={s.mutedStyle}>
                  Anonymous. Location is only used to check you are nearby.
                </p>
                {reportState.message && (
                  <div
                    role="status"
                    aria-live="polite"
                    data-report-status={reportState.status}
                    className="text-[0.8125rem] font-medium"
                    style={{
                      color: reportState.status === 'saved' ? s.successColor : s.errorColor,
                    }}
                  >
                    {reportState.message}
                    {reportState.status === 'district_failed' && (
                      <button
                        type="button"
                        onClick={() => setReportState({ status: 'idle', message: '' })}
                        className="ml-2 underline bg-transparent border-none cursor-pointer"
                        style={{ color: 'inherit' }}
                      >
                        Retry
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
            <div className="flex justify-end gap-2 mt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[2.75rem] px-4 cursor-pointer text-[0.84375rem]"
                style={s.secondaryBtnStyle}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Choices 2-4: Suggestion form */}
        {activeChoice !== 'crowd_report' && (
          <form onSubmit={handleSendSuggestion} className="flex flex-col gap-3" noValidate>
            {activeChoice === 'missing_place' && (
              <>
                <div className="flex flex-col gap-1">
                  <label className="text-[0.8125rem] font-medium" htmlFor="suggest-missing-name">
                    Name (required)
                  </label>
                  <input
                    id="suggest-missing-name"
                    type="text"
                    value={draft.title || ''}
                    maxLength={80}
                    onChange={(e) => updateField({ title: e.target.value })}
                    placeholder="e.g. City Craft Bazaar"
                    className="w-full min-h-[2.75rem] px-3 outline-none"
                    style={s.inputStyle}
                  />
                  {fieldErrors.title && (
                    <p role="alert" className="m-0 text-[0.75rem]" style={{ color: s.errorColor }}>
                      {fieldErrors.title}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-[0.8125rem] font-medium">Category (required)</span>
                  <div role="radiogroup" aria-label="Place category" className="flex flex-wrap gap-1.5">
                    {MISSING_PLACE_CATEGORIES.map((cat) => {
                      const active = draft.category === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => updateField({ category: cat })}
                          className="min-h-[2.75rem] px-3 text-[0.8125rem] font-medium cursor-pointer"
                          style={active ? s.chipActiveStyle : s.chipIdleStyle}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                  {fieldErrors.category && (
                    <p role="alert" className="m-0 text-[0.75rem]" style={{ color: s.errorColor }}>
                      {fieldErrors.category}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={onStartPickPoint}
                    data-pick-map-btn="true"
                    className="w-full min-h-[2.75rem] px-3 flex items-center justify-center gap-2 text-[0.84375rem] font-medium cursor-pointer"
                    style={s.secondaryBtnStyle}
                  >
                    <MapPin size={16} strokeWidth={2} aria-hidden="true" />
                    <span>
                      {hasPickedCoords
                        ? `Point marked (${Number(draft.lat).toFixed(4)}, ${Number(draft.lng).toFixed(4)}) — tap to move`
                        : 'Tap the map to mark it'}
                    </span>
                  </button>
                  {fieldErrors.location && (
                    <p role="alert" className="m-0 text-[0.75rem]" style={{ color: s.errorColor }}>
                      {fieldErrors.location}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[0.8125rem] font-medium" htmlFor="suggest-missing-note">
                    Note (optional)
                  </label>
                  <textarea
                    id="suggest-missing-note"
                    rows={2}
                    maxLength={500}
                    value={draft.details || ''}
                    onChange={(e) => updateField({ details: e.target.value })}
                    placeholder="Any helpful detail (up to 500 characters)"
                    className="w-full p-2.5 outline-none resize-y"
                    style={s.inputStyle}
                  />
                  {fieldErrors.details && (
                    <p role="alert" className="m-0 text-[0.75rem]" style={{ color: s.errorColor }}>
                      {fieldErrors.details}
                    </p>
                  )}
                </div>
              </>
            )}

            {activeChoice === 'wrong_info' && (
              <>
                {renderPlacePicker('Place (required)')}

                <div className="flex flex-col gap-1">
                  <span className="text-[0.8125rem] font-medium">What is wrong (required)</span>
                  <div role="radiogroup" aria-label="What is wrong" className="flex flex-wrap gap-1.5">
                    {WRONG_INFO_CATEGORIES.map((cat) => {
                      const active = draft.category === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => updateField({ category: cat })}
                          className="min-h-[2.75rem] px-3 text-[0.8125rem] font-medium cursor-pointer"
                          style={active ? s.chipActiveStyle : s.chipIdleStyle}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                  {fieldErrors.category && (
                    <p role="alert" className="m-0 text-[0.75rem]" style={{ color: s.errorColor }}>
                      {fieldErrors.category}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[0.8125rem] font-medium" htmlFor="suggest-wrong-details">
                    Details (required, 10 to 500 characters)
                  </label>
                  <textarea
                    id="suggest-wrong-details"
                    rows={3}
                    maxLength={500}
                    value={draft.details || ''}
                    onChange={(e) => updateField({ details: e.target.value })}
                    placeholder="Describe what should be updated"
                    className="w-full p-2.5 outline-none resize-y"
                    style={s.inputStyle}
                  />
                  {fieldErrors.details && (
                    <p role="alert" className="m-0 text-[0.75rem]" style={{ color: s.errorColor }}>
                      {fieldErrors.details}
                    </p>
                  )}
                </div>
              </>
            )}

            {activeChoice === 'sudden_event' && (
              <>
                <div className="flex flex-col gap-1">
                  <label className="text-[0.8125rem] font-medium" htmlFor="suggest-event-title">
                    Short title (required)
                  </label>
                  <input
                    id="suggest-event-title"
                    type="text"
                    value={draft.title || ''}
                    maxLength={80}
                    onChange={(e) => updateField({ title: e.target.value })}
                    placeholder="e.g. Temple procession"
                    className="w-full min-h-[2.75rem] px-3 outline-none"
                    style={s.inputStyle}
                  />
                  {fieldErrors.title && (
                    <p role="alert" className="m-0 text-[0.75rem]" style={{ color: s.errorColor }}>
                      {fieldErrors.title}
                    </p>
                  )}
                </div>

                {renderPlacePicker('Place or map point (required)')}

                <button
                  type="button"
                  onClick={onStartPickPoint}
                  data-pick-map-btn="true"
                  className="w-full min-h-[2.75rem] px-3 flex items-center justify-center gap-2 text-[0.8125rem] font-medium cursor-pointer"
                  style={s.secondaryBtnStyle}
                >
                  <MapPin size={15} strokeWidth={2} aria-hidden="true" />
                  <span>
                    {hasPickedCoords && !selectedSpot
                      ? `Point marked (${Number(draft.lat).toFixed(4)}, ${Number(draft.lng).toFixed(4)}) — tap to move`
                      : 'Or tap the map to mark it'}
                  </span>
                </button>
                {fieldErrors.location && (
                  <p role="alert" className="m-0 text-[0.75rem]" style={{ color: s.errorColor }}>
                    {fieldErrors.location}
                  </p>
                )}

                <div className="flex flex-col gap-1">
                  <span className="text-[0.8125rem] font-medium">Lasts until (required)</span>
                  <div role="radiogroup" aria-label="Event duration" className="flex flex-wrap gap-1.5">
                    {EVENT_DURATIONS.map(({ value, label }) => {
                      const active = (draft.duration || 'today') === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => updateField({ duration: value })}
                          className="min-h-[2.75rem] px-3 text-[0.8125rem] font-medium cursor-pointer"
                          style={active ? s.chipActiveStyle : s.chipIdleStyle}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[0.8125rem] font-medium" htmlFor="suggest-event-details">
                    Details (required, 10 to 500 characters)
                  </label>
                  <textarea
                    id="suggest-event-details"
                    rows={3}
                    maxLength={500}
                    value={draft.details || ''}
                    onChange={(e) => updateField({ details: e.target.value })}
                    placeholder="What is happening and expected crowd impact"
                    className="w-full p-2.5 outline-none resize-y"
                    style={s.inputStyle}
                  />
                  {fieldErrors.details && (
                    <p role="alert" className="m-0 text-[0.75rem]" style={{ color: s.errorColor }}>
                      {fieldErrors.details}
                    </p>
                  )}
                </div>
              </>
            )}

            {(isSignedOut || submitState.status === 'auth_required') && (
              <div
                role="status"
                aria-live="polite"
                data-suggest-signed-out="true"
                className="flex flex-col gap-2 p-3 text-[0.8125rem]"
                style={s.listBoxStyle}
              >
                <p className="m-0 leading-snug">{SIGNED_OUT_COPY}</p>
                <button
                  type="button"
                  data-continue-google-btn="true"
                  onClick={handleContinueWithGoogle}
                  className="w-full min-h-[2.75rem] px-4 text-[0.84375rem] cursor-pointer"
                  style={s.primaryBtnStyle}
                >
                  Continue with Google
                </button>
              </div>
            )}

            {submitState.message && submitState.status !== 'auth_required' && (
              <div
                role="status"
                aria-live="polite"
                data-suggest-status={submitState.status}
                className="text-[0.8125rem] font-medium"
                style={{
                  color:
                    submitState.status === 'saved'
                      ? s.successColor
                      : submitState.status === 'pending'
                      ? 'inherit'
                      : s.errorColor,
                }}
              >
                {submitState.message}
                {submitState.status === 'district_failed' && (
                  <button
                    type="button"
                    onClick={() => handleSendSuggestion()}
                    className="ml-2 underline bg-transparent border-none cursor-pointer"
                    style={{ color: 'inherit' }}
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[2.75rem] px-4 text-[0.84375rem] cursor-pointer"
                style={s.secondaryBtnStyle}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSending}
                aria-busy={isSending ? 'true' : 'false'}
                className="min-h-[2.75rem] px-4 text-[0.84375rem]"
                style={{
                  ...s.primaryBtnStyle,
                  opacity: isSending ? 0.55 : 1,
                  cursor: isSending ? 'not-allowed' : 'pointer',
                }}
              >
                {isSending ? 'Sending...' : 'Send'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
