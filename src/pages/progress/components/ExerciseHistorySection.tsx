import { memo, useMemo } from 'react';
import { parseLocalDate } from '../../../services/analytics/shared';
import type { Zone } from '../../../utils/zoneColor';
import '../progress.css';
import type { StrengthSessionPoint } from '../types';
import { SectionCard } from './SectionCard';

const HISTORY_ROWS = 12;

interface HistoryRow {
  point: StrengthSessionPoint;
  diff: number | null;
}

interface HistoryMonth {
  label: string;
  rows: HistoryRow[];
}

function zoneTextColor(zone: Zone): string {
  switch (zone) {
    case 'good':
      return 'var(--fs-accent-text)';
    case 'neutral':
      return 'var(--fs-muted)';
    case 'attention':
      return 'var(--atmo-strength-text)';
  }
}

/** Group the most-recent points into month buckets (newest first). */
function groupByMonth(points: StrengthSessionPoint[], limit: number): HistoryMonth[] {
  const newestFirst = [...points].reverse().slice(0, limit);
  const months: HistoryMonth[] = [];
  for (let i = 0; i < newestFirst.length; i++) {
    const point = newestFirst[i]!;
    const olderIdx = points.length - 1 - i - 1;
    const older = points[olderIdx];
    const diff = older ? point.e1RM - older.e1RM : null;
    const d = parseLocalDate(point.date.slice(0, 10));
    const label = Number.isNaN(d.getTime())
      ? '-'
      : d.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
    const bucket = months[months.length - 1];
    if (bucket && bucket.label === label) bucket.rows.push({ point, diff });
    else months.push({ label, rows: [{ point, diff }] });
  }
  return months;
}

export const ExerciseHistorySection = memo(function ExerciseHistorySection({
  points,
}: {
  points: StrengthSessionPoint[];
}) {
  const historyMonths = useMemo(() => groupByMonth(points, HISTORY_ROWS), [points]);

  return (
    <SectionCard rail={false} style={{ padding: '18px 20px' }}>
      <div className="flex items-baseline justify-between gap-2 mb-3.5">
        <h3 className="pg-kicker">היסטוריית אימונים</h3>
        <span className="text-xs font-semibold text-[var(--fs-muted)]">
          אחרונים:{' '}
          <span className="kinetic-number" dir="ltr">
            {Math.min(points.length, HISTORY_ROWS)}
          </span>
        </span>
      </div>
      <div className="flex flex-col gap-4">
        {historyMonths.map((month) => (
          <div key={month.label}>
            <div className="text-xs font-bold text-[var(--fs-muted)] mb-2">{month.label}</div>
            <div className="grid gap-1.5">
              {month.rows.map(({ point, diff }) => (
                <div
                  key={point.date}
                  className="bg-[var(--fs-surface-2)] border border-[var(--color-border)] px-3.5 py-2.5"
                  style={{ borderRadius: 'var(--radius-md)' }}
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[12.5px] font-semibold text-[var(--fs-muted)]">
                      {parseLocalDate(point.date.slice(0, 10)).toLocaleDateString('he-IL', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    </span>
                    <span className="inline-flex items-baseline gap-1.5 shrink-0">
                      {diff !== null && diff !== 0 && (
                        <span
                          className="kinetic-number text-xs font-bold"
                          dir="ltr"
                          style={{
                            fontFamily: 'var(--font-mono)',
                            color: zoneTextColor(diff > 0 ? 'good' : 'attention'),
                          }}
                        >
                          {diff > 0 ? '+' : '−'}
                          {Math.abs(diff)}
                        </span>
                      )}
                      <span
                        className="kinetic-number text-[19px] font-bold text-[var(--fs-ink)]"
                        dir="ltr"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {point.e1RM}
                      </span>
                      <span
                        dir="ltr"
                        className="text-xs font-bold text-[var(--fs-muted)]"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        1RM
                      </span>
                    </span>
                  </div>
                  <div className="text-xs text-[var(--fs-muted)] mt-1" dir="rtl">
                    הכי כבד{' '}
                    <span className="kinetic-number font-bold text-[var(--fs-ink)]" dir="ltr">
                      {point.topWeight}×{point.topReps}
                    </span>{' '}
                    ·{' '}
                    <span className="kinetic-number font-bold text-[var(--fs-ink)]" dir="ltr">
                      {point.workingSets}
                    </span>{' '}
                    {point.workingSets === 1 ? 'סט' : 'סטים'} · נפח{' '}
                    <span className="kinetic-number font-bold text-[var(--fs-ink)]" dir="ltr">
                      {point.volume.toLocaleString('en-US')}
                    </span>{' '}
                    ק״ג
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </SectionCard>
  );
});
