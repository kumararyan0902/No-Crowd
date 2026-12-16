import { CHIP_GROUPS } from '../utils/timeProfiles';

export default function CategoryChips({ activeChip, onSelectChip }) {
  return (
    <div
      role="tablist"
      aria-label="Place categories"
      className="mobile-chips-row fixed left-0 right-0 px-[12px] overflow-x-auto no-scrollbar lg:overflow-visible lg:right-auto lg:left-[20px] lg:px-0 top-[calc(111px+env(safe-area-inset-top,0px))] lg:top-[78px] z-20 flex items-center gap-[8px] flex-nowrap pointer-events-auto"
      style={{
        fontFamily: "'Plus Jakarta Sans', sans-serif",
        paddingLeft: 'max(12px, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(12px, env(safe-area-inset-right, 0px))',
      }}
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
            className="h-[44px] min-w-[44px] px-[18px] text-[14px] lg:h-[34px] lg:min-w-0 lg:px-[15px] lg:text-[13px] shrink-0 rounded-full font-medium leading-none cursor-pointer transition-all"
            style={{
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
