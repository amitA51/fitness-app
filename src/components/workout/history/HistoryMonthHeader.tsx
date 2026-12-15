// HistoryMonthHeader — month section divider inside full-mode WorkoutHistory.

import { memo } from 'react';

interface HistoryMonthHeaderProps {
  label: string;
  count: number;
}

export const HistoryMonthHeader = memo(function HistoryMonthHeader({
  label,
  count,
}: HistoryMonthHeaderProps) {
  return (
    <div
      className="flex items-center gap-3.5 pb-2.5"
      style={{ borderBottom: '2px solid var(--color-border)' }}
    >
      <span
        className="font-bold text-[26px] tracking-[-0.02em] tabular-nums"
        style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
      >
        {count}
      </span>
      <span
        className="font-semibold text-[13px] tracking-[-0.01em]"
        style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
      >
        {label}
      </span>
    </div>
  );
});
