import { Calendar, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { memo } from 'react';
import { parseLocalDate } from '../../../services/analytics/shared';

interface DateNavigatorProps {
  isToday: boolean;
  selectedDate: string;
  goBack: () => void;
  goForward: () => void;
  /** Optional quick button on the inline-start to jump directly back to today when viewing a past date. */
  onGoToToday?: () => void;
  /** Optional quick button on the inline-end to edit nutrition goals. */
  onEditGoals?: () => void;
}

export const DateNavigator = memo(function DateNavigator({
  isToday,
  selectedDate,
  goBack,
  goForward,
  onGoToToday,
  onEditGoals,
}: DateNavigatorProps) {
  // parseLocalDate: new Date('YYYY-MM-DD') is UTC midnight and shifts
  // the displayed weekday/date for users ahead of UTC (Israel).
  const dateLabel = isToday
    ? 'היום'
    : parseLocalDate(selectedDate).toLocaleDateString('he-IL', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });

  return (
    <div dir="rtl" className="flex items-center justify-between gap-2 pt-2 pb-1">
      {/* Inline-start slot: interactive "back to today" button when viewing a past day (if wired),
          otherwise a symmetric decorative calendar badge. */}
      {onGoToToday && !isToday ? (
        <button
          type="button"
          onClick={onGoToToday}
          aria-label="חזרה להיום"
          title="חזרה להיום"
          className="focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-[0.98] motion-reduce:active:scale-100 shrink-0"
          style={{
            width: 44,
            height: 44,
            minWidth: 44,
            minHeight: 44,
            background: 'var(--fs-surface)',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-card)',
            color: 'var(--fs-accent-text)',
            cursor: 'pointer',
          }}
        >
          <Calendar size={17} strokeWidth={2} aria-hidden="true" />
        </button>
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex items-center justify-center rounded-full shrink-0"
          style={{
            width: 44,
            height: 44,
            background: 'var(--fs-surface)',
            border: '1px solid var(--color-border)',
            color: 'var(--fs-muted)',
          }}
        >
          <Calendar size={17} strokeWidth={2} />
        </span>
      )}

      {/* Centered floating date capsule — RTL order: inline-start (right) = previous/older day,
          inline-end (left) = next/newer day. */}
      <div className="atmo-date-capsule" role="group" aria-label="ניווט בין ימים">
        <button
          type="button"
          onClick={goBack}
          aria-label="יום קודם"
          title="יום קודם"
          className="focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-[0.98] motion-reduce:active:scale-100"
          style={{
            width: 44,
            height: 44,
            minWidth: 44,
            minHeight: 44,
            background: 'transparent',
            border: 'none',
            color: 'var(--fs-ink)',
            cursor: 'pointer',
          }}
        >
          <ChevronRight size={18} strokeWidth={2.2} aria-hidden="true" />
        </button>

        <time
          dateTime={selectedDate}
          aria-live="polite"
          aria-atomic="true"
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 14.5,
            fontWeight: 700,
            color: 'var(--fs-ink)',
            paddingInline: 8,
            minWidth: 72,
            textAlign: 'center',
            whiteSpace: 'nowrap',
          }}
        >
          {dateLabel}
        </time>

        <button
          type="button"
          onClick={goForward}
          disabled={isToday}
          aria-label="יום הבא"
          title={isToday ? 'מוצג היום הנוכחי' : 'יום הבא'}
          className="focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100"
          style={{
            width: 44,
            height: 44,
            minWidth: 44,
            minHeight: 44,
            background: 'transparent',
            border: 'none',
            color: 'var(--fs-ink)',
            cursor: isToday ? 'not-allowed' : 'pointer',
            opacity: isToday ? 0.35 : 1,
          }}
        >
          <ChevronLeft size={18} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>

      {/* Quick goals button on inline-end (keeps top bar symmetric) */}
      {onEditGoals ? (
        <button
          type="button"
          onClick={onEditGoals}
          aria-label="עריכת יעדי תזונה"
          title="עריכת יעדי תזונה"
          className="focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-[0.98] motion-reduce:active:scale-100 shrink-0"
          style={{
            width: 44,
            height: 44,
            minWidth: 44,
            minHeight: 44,
            background: 'var(--fs-surface)',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-card)',
            color: 'var(--fs-ink)',
            cursor: 'pointer',
          }}
        >
          <SlidersHorizontal size={17} strokeWidth={2} aria-hidden="true" />
        </button>
      ) : (
        <span style={{ width: 44, flexShrink: 0 }} aria-hidden="true" />
      )}
    </div>
  );
});
