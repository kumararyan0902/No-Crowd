import { CHIP_GROUPS } from '../utils/timeProfiles';

export default function CategoryChips({ activeChip, onSelectChip }) {
  return (
    <div
      role="tablist"
      aria-label="Place categories"
      className="fixed top-[78px] left-[12px] lg:left-[20px] z-20 flex items-center gap-[8px] pointer-events-auto"
      style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
    >
      {CHIP_GROUPS.map((group) => {
        const isSelected = activeChip === group;
        return (
          <button
            key={group}
            type="button"
            role="tab"
            aria-selected={isSelected}
            onClick={() => onSelectChip(group)}
            style={{
              height: '34px',
              padding: '0 15px',
              borderRadius: '9999px',
              fontSize: '13px',
              fontWeight: 500,
              lineHeight: 1,
              cursor: 'pointer',
              transition: 'all 140ms ease',
              background: isSelected ? '#F4F4F5' : '#19191D',
              color: isSelected ? '#0E0E10' : '#E4E4E7',
              border: isSelected
                ? '1px solid #FFFFFF'
                : '1px solid rgba(255, 255, 255, 0.14)',
              boxShadow: isSelected
                ? '0 2px 10px rgba(0, 0, 0, 0.40)'
                : '0 6px 16px rgba(0, 0, 0, 0.45)',
            }}
          >
            {group}
          </button>
        );
      })}
    </div>
  );
}
