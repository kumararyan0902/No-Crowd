import { useMemo } from 'react';
import { getTodayDateString } from '../utils/crowdScoring';
import { buildPanelSections } from '../utils/timeProfiles';

const LEVEL_PILL_STYLES = {
  Busy: {
    background: '#E879F9',
    color: '#0E0E10',
  },
  Moderate: {
    background: '#2DD4BF',
    color: '#0E0E10',
  },
  Calm: {
    background: '#86EFAC',
    color: '#0E0E10',
  },
};

function PanelRow({ spot, onSelectPlace }) {
  const pillStyle = LEVEL_PILL_STYLES[spot.level] || LEVEL_PILL_STYLES.Calm;
  return (
    <button
      type="button"
      onClick={() => onSelectPlace?.(spot)}
      className="w-full flex items-center justify-between gap-2 py-[5px] px-[6px] -mx-[6px] rounded-[8px] hover:bg-white/[0.06] text-left cursor-pointer bg-transparent border-none transition-colors"
    >
      <span className="text-[13px] font-medium text-[#F4F4F5] truncate min-w-0">
        {spot.place_name}
      </span>
      <span
        style={{
          background: pillStyle.background,
          color: pillStyle.color,
          borderRadius: '9999px',
          padding: '2px 8px',
          fontSize: '11px',
          fontWeight: 600,
          lineHeight: 1.25,
          flexShrink: 0,
        }}
      >
        {spot.level}
      </span>
    </button>
  );
}

export default function PlacesPanel({
  timeScoredHotspots,
  activeChip,
  hasPopularityData,
  selectedDate,
  selectedTime,
  onSelectPlace,
}) {
  const sections = useMemo(
    () =>
      buildPanelSections({
        timeScoredHotspots,
        activeChip,
        hasPopularityData,
        selectedDate,
        selectedTime,
        todayStr: getTodayDateString(),
      }),
    [timeScoredHotspots, activeChip, hasPopularityData, selectedDate, selectedTime]
  );

  return (
    <aside
      aria-label="District places summary"
      className="fixed top-[16px] right-[16px] z-20 pointer-events-auto"
      style={{
        width: '264px',
        padding: '16px',
        borderRadius: '14px',
        background: '#19191D',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.55)',
        fontFamily: "'Plus Jakarta Sans', sans-serif",
      }}
    >
      {sections.mode === 'no_popularity' ? (
        <p className="text-[13px] text-[#A1A1AA] m-0 leading-snug">
          Popularity data not added yet
        </p>
      ) : sections.mode === 'empty_group' ? (
        <p className="text-[13px] text-[#A1A1AA] m-0 leading-snug">
          No places in this group yet
        </p>
      ) : (
        <>
          <div>
            <h2 className="text-[13px] font-semibold text-[#F4F4F5] m-0 mb-[8px]">
              {sections.busiestHeading}
            </h2>
            {sections.busiestRows.length > 0 ? (
              <div className="flex flex-col gap-[4px]">
                {sections.busiestRows.map((spot) => (
                  <PanelRow
                    key={spot.id}
                    spot={spot}
                    onSelectPlace={onSelectPlace}
                  />
                ))}
              </div>
            ) : (
              <p className="text-[12.5px] text-[#A1A1AA] m-0 leading-snug">
                {sections.busiestEmptyText}
              </p>
            )}
          </div>

          <div
            aria-hidden="true"
            style={{
              height: '1px',
              background: 'rgba(255, 255, 255, 0.10)',
              margin: '12px 0',
            }}
          />

          <div>
            <h2 className="text-[13px] font-semibold text-[#F4F4F5] m-0 mb-[8px]">
              {sections.calmHeading}
            </h2>
            {sections.calmRows.length > 0 ? (
              <div className="flex flex-col gap-[4px]">
                {sections.calmRows.map((spot) => (
                  <PanelRow
                    key={spot.id}
                    spot={spot}
                    onSelectPlace={onSelectPlace}
                  />
                ))}
              </div>
            ) : (
              <p className="text-[12.5px] text-[#A1A1AA] m-0 leading-snug">
                {sections.calmEmptyText}
              </p>
            )}
          </div>

          <p className="mt-[12px] mb-0 text-[11.5px] text-[#71717A]">
            Expected, not a live count
          </p>
        </>
      )}
    </aside>
  );
}
