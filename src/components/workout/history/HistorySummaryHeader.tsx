// HistorySummaryHeader — full-mode stats grid, search input, and type filter chips.

import { Search } from 'lucide-react';
import { memo } from 'react';
import { formatVolume } from '../../../utils/workoutFormatters';
import { Card } from '../../ui/Card';
import type { HistoryStats, HistoryTypeFilter } from './workoutHistoryHelpers';

interface HistorySummaryHeaderProps {
  stats: HistoryStats;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  typeFilter: HistoryTypeFilter;
  onTypeFilterChange: (value: HistoryTypeFilter) => void;
}

const FILTER_CHIPS: ReadonlyArray<{ key: HistoryTypeFilter; label: string }> = [
  { key: 'all', label: 'הכל' },
  { key: 'strength', label: 'כוח' },
  { key: 'cardio', label: 'אירובי' },
];

export const HistorySummaryHeader = memo(function HistorySummaryHeader({
  stats,
  searchQuery,
  onSearchChange,
  typeFilter,
  onTypeFilterChange,
}: HistorySummaryHeaderProps) {
  const topCards = [
    { label: 'סה״כ אימונים', value: stats.totalWorkouts },
    { label: 'נפח ממוצע', value: formatVolume(stats.averageVolume) },
    { label: 'זמן ממוצע', value: `${stats.averageDuration}′` },
  ];

  const periodCards = [
    { label: 'השבוע', value: stats.workoutsThisWeek },
    { label: 'החודש', value: stats.workoutsThisMonth },
  ];

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {topCards.map((item) => (
          <Card key={item.label} variant="sunken" noPadding className="px-4 py-3.5">
            <div
              className="text-xs font-semibold tracking-[-0.01em] mb-2"
              style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
            >
              {item.label}
            </div>
            <div
              className="kinetic-number font-semibold text-[26px] leading-none tracking-[-0.02em]"
              dir="ltr"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
            >
              {item.value}
            </div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {periodCards.map((item) => (
          <Card key={item.label} variant="sunken" noPadding className="px-4 py-3.5">
            <div
              className="text-xs font-semibold tracking-[-0.01em] mb-2"
              style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
            >
              {item.label}
            </div>
            <div
              className="kinetic-number font-semibold text-[26px] leading-none tracking-[-0.02em]"
              dir="ltr"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
            >
              {item.value}
            </div>
          </Card>
        ))}
      </div>

      {/* Search + quick type filters */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search
            size={16}
            aria-hidden="true"
            className="absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--fs-muted)' }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="חיפוש לפי תרגיל או קבוצת שריר..."
            aria-label="חיפוש אימונים"
            className="focus-ring w-full h-12 ps-10 pe-4 text-[15px] rounded-2xl"
            style={{
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border)',
              fontFamily: 'var(--font-body)',
              color: 'var(--fs-ink)',
            }}
          />
        </div>

        <fieldset
          aria-label="סינון לפי סוג אימון"
          className="flex items-center gap-1.5 border-0 p-0 m-0 min-w-0"
        >
          {FILTER_CHIPS.map((chip) => {
            const active = typeFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                aria-pressed={active}
                onClick={() => onTypeFilterChange(chip.key)}
                className="min-h-11 px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors focus-ring active:scale-[0.98]"
                style={{
                  background: active ? 'var(--fs-accent)' : 'var(--fs-surface)',
                  color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                  border: active ? '1px solid var(--fs-accent)' : '1px solid var(--color-border)',
                  fontFamily: 'var(--font-body)',
                }}
              >
                {chip.label}
              </button>
            );
          })}
        </fieldset>
      </div>
    </>
  );
});
