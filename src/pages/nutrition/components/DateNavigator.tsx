import { Calendar, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { memo } from 'react';
import { parseLocalDate } from '../../../services/analytics/shared';

interface DateNavigatorProps {
  isToday: boolean;
  selectedDate: string;
  goBack: () => void;
  goForward: () => void;
  /** Optional quick button on the inline-end to edit nutrition goals. */
  onEditGoals?: () => void;
}

export const DateNavigator = memo(function DateNavigator({
  isToday,
  selectedDate,
  goBack,
  goForward,
  onEditGoals,
}: DateNavigatorProps) {
  const dateLabel = isToday
    ? 'היום'
    : parseLocalDate(selectedDate).toLocaleDateString('he-IL', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });

  return (
    <div className="flex items-center justify-between gap-2 pt-2 pb-1">
      {/* Decorative date indicator circle matching the reference top bar */}
      <span
        aria-hidden="true"
        className="inline-flex items-center justify-center rounded-full shrink-0"
        style={{
          width: 42,
          height: 42,
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border)',
          color: 'var(--fs-muted)',
        }}
      >
        <Calendar size={17} strokeWidth={2} />
      </span>

      {/* Centered floating date capsule: < Today > */}
      <div className="atmo-date-capsule" role="group" aria-label="ניווט בין ימים">
        <button
          type="button"
          onClick={goBack}
          aria-label="יום קודם"
          className="focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-90"
          style={{
            width: 38,
            height: 38,
            minWidth: 38,
            minHeight: 38,
            background: 'transparent',
            border: 'none',
            color: 'var(--fs-muted)',
            cursor: 'pointer',
          }}
        >
          <ChevronRight size={17} strokeWidth={2.2} aria-hidden="true" />
        </button>

        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 14.5,
            fontWeight: 700,
            color: 'var(--fs-ink)',
            paddingInline: 10,
            minWidth: 74,
            textAlign: 'center',
            whiteSpace: 'nowrap',
          }}
        >
          {dateLabel}
        </span>

        <button
          type="button"
          onClick={goForward}
          disabled={isToday}
          aria-label="יום הבא"
          className="focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-90"
          style={{
            width: 38,
            height: 38,
            minWidth: 38,
            minHeight: 38,
            background: 'transparent',
            border: 'none',
            color: 'var(--fs-muted)',
            cursor: isToday ? 'not-allowed' : 'pointer',
            opacity: isToday ? 0.32 : 1,
          }}
        >
          <ChevronLeft size={17} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>

      {/* Quick goals button on inline-end (keeps top bar symmetric) */}
      {onEditGoals ? (
        <button
          type="button"
          onClick={onEditGoals}
          aria-label="עריכת יעדי תזונה"
          className="focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-92 shrink-0"
          style={{
            width: 44,
            height: 44,
            minWidth: 44,
            minHeight: 44,
            background: 'var(--fs-surface)',
            border: '1px solid var(--color-border)',
            color: 'var(--fs-ink)',
            cursor: 'pointer',
          }}
        >
          <SlidersHorizontal size={17} strokeWidth={2} aria-hidden="true" />
        </button>
      ) : (
        <span style={{ width: 42, flexShrink: 0 }} aria-hidden="true" />
      )}
    </div>
  );
});
