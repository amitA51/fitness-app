import { ChevronDown, Pencil, Trash2 } from 'lucide-react';
import { memo, useState } from 'react';
import { parseLocalDate } from '../../../services/analytics/shared';
import type { BodyWeightEntry } from '../../../services/bodyStatsService';
import { SectionCard } from '../components/SectionCard';
import '../progress.css';

function formatFullDay(dateStr: string): string {
  const parsed = parseLocalDate(dateStr.slice(0, 10));
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('he-IL', { day: 'numeric', month: 'short', year: 'numeric' });
}

interface WeightRecentHistoryCardProps {
  recentEntries: BodyWeightEntry[];
  totalCount: number;
  onEditEntry?: ((entry: BodyWeightEntry) => void) | undefined;
  onRequestDelete: (entry: BodyWeightEntry) => void;
}

export const WeightRecentHistoryCard = memo(function WeightRecentHistoryCard({
  recentEntries,
  totalCount,
  onEditEntry,
  onRequestDelete,
}: WeightRecentHistoryCardProps) {
  const [historyOpen, setHistoryOpen] = useState(false);

  if (recentEntries.length === 0) return null;

  return (
    <SectionCard rail={false} style={{ padding: '12px 16px' }}>
      <button
        type="button"
        onClick={() => setHistoryOpen((open) => !open)}
        aria-expanded={historyOpen}
        className="pg-hist-toggle focus-ring flex items-center justify-between w-full"
      >
        <span>
          שקילות אחרונות{' '}
          <span className="kinetic-number text-xs font-medium text-[var(--fs-muted)]" dir="ltr">
            ({totalCount})
          </span>
        </span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className="text-[var(--fs-muted)]"
          style={{
            transform: historyOpen ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.2s var(--ease-out, ease-out)',
          }}
        />
      </button>

      {historyOpen && (
        <ul className="list-none mt-2 mb-0 p-0 border-t border-[var(--color-border)]">
          {recentEntries.map((entry) => (
            <li
              key={entry.id}
              className="flex items-center justify-between gap-2 py-2 border-b border-[var(--color-border)] last:border-b-0"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-1.5">
                  <span
                    className="kinetic-number text-base font-bold text-[var(--fs-ink)]"
                    dir="ltr"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {entry.weight.toFixed(1)}
                  </span>
                  <span className="text-xs text-[var(--fs-muted)]">ק״ג</span>
                  <span className="text-xs text-[var(--fs-muted)]">
                    · {formatFullDay(entry.date)}
                  </span>
                </div>
                {entry.notes && (
                  <p className="mt-0.5 mb-0 text-xs text-[var(--fs-muted)] truncate">
                    {entry.notes}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {onEditEntry && (
                  <button
                    type="button"
                    onClick={() => onEditEntry(entry)}
                    aria-label={`עריכת שקילה מתאריך ${formatFullDay(entry.date)}`}
                    className="focus-ring inline-flex items-center justify-center rounded-lg size-11 bg-transparent border-0 text-[var(--fs-muted)] cursor-pointer"
                  >
                    <Pencil size={15} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onRequestDelete(entry)}
                  aria-label={`מחיקת שקילה מתאריך ${formatFullDay(entry.date)}`}
                  className="focus-ring inline-flex items-center justify-center rounded-lg size-11 bg-transparent border-0 text-[var(--color-error-fg)] cursor-pointer"
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
});
