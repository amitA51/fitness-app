import React, { useRef } from 'react';
import { useIsRTL } from '../../../hooks/useIsRTL';
import { arrowKeyTargetIndex } from '../../../pages/progress/components/SegmentedControl';

export type SummaryViewTab = 'overview' | 'details';

interface SummaryViewTabsProps {
  tabIdPrefix: string;
  view: SummaryViewTab;
  onSelectView: (view: SummaryViewTab) => void;
}

const TABS: readonly SummaryViewTab[] = ['overview', 'details'];

const SummaryViewTabs: React.FC<SummaryViewTabsProps> = ({ tabIdPrefix, view, onSelectView }) => {
  const isRTL = useIsRTL();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  return (
    <div className="tab-row mx-5 mt-3 shrink-0" role="tablist" aria-label="תצוגת סיכום אימון">
      {TABS.map((v, idx) => {
        const isSelected = view === v;
        return (
          <button
            key={v}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            id={`${tabIdPrefix}-tab-${v}`}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-controls={`${tabIdPrefix}-panel-${v}`}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => onSelectView(v)}
            onKeyDown={(e) => {
              const nextIdx = arrowKeyTargetIndex(e.key, isRTL, idx, TABS.length);
              if (nextIdx === null) return;
              e.preventDefault();
              const nextView = TABS[nextIdx] ?? 'overview';
              onSelectView(nextView);
              tabRefs.current[nextIdx]?.focus();
            }}
            className={`tab focus-ring min-h-[44px] tracking-[-0.01em]${isSelected ? ' active' : ''}`}
          >
            {v === 'overview' ? 'סקירה' : 'פרטים'}
          </button>
        );
      })}
    </div>
  );
};

export default React.memo(SummaryViewTabs);
