import { Calendar, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { memo } from 'react';
import { parseLocalDate } from '../../../services/analytics/shared';
import '../nutrition.css';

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

const TOUCH_TARGET_STYLE = { minWidth: 44, minHeight: 44 } as const;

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
      {/* Inline-start slot: interactive "back to today" button when viewing a past day */}
      {onGoToToday && !isToday ? (
        <button
          type="button"
          onClick={onGoToToday}
          aria-label="חזרה להיום"
          title="חזרה להיום"
          style={TOUCH_TARGET_STYLE}
          className="nut-nav-circle nut-nav-circle--accent focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-[0.98] motion-reduce:active:scale-100 shrink-0"
        >
          <Calendar size={17} strokeWidth={2} aria-hidden="true" />
        </button>
      ) : (
        <span
          aria-hidden="true"
          className="nut-nav-circle nut-nav-circle--muted inline-flex items-center justify-center rounded-full shrink-0"
        >
          <Calendar size={17} strokeWidth={2} />
        </span>
      )}

      {/* Centered floating date capsule — RTL order: inline-start (right) = previous day */}
      <nav className="atmo-date-capsule" aria-label="ניווט בין ימים">
        <button
          type="button"
          onClick={goBack}
          aria-label="יום קודם"
          title="יום קודם"
          style={TOUCH_TARGET_STYLE}
          className="nut-nav-arrow focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-[0.98] motion-reduce:active:scale-100"
        >
          <ChevronRight size={18} strokeWidth={2.2} aria-hidden="true" className="ltr:rotate-180" />
        </button>

        <time
          dateTime={selectedDate}
          aria-live="polite"
          aria-atomic="true"
          className="nut-nav-date"
        >
          {dateLabel}
        </time>

        <button
          type="button"
          onClick={goForward}
          disabled={isToday}
          aria-label="יום הבא"
          title={isToday ? 'מוצג היום הנוכחי' : 'יום הבא'}
          style={TOUCH_TARGET_STYLE}
          className="nut-nav-arrow focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100"
        >
          <ChevronLeft size={18} strokeWidth={2.2} aria-hidden="true" className="ltr:rotate-180" />
        </button>
      </nav>

      {/* Quick goals button on inline-end */}
      {onEditGoals ? (
        <button
          type="button"
          onClick={onEditGoals}
          aria-label="עריכת יעדי תזונה"
          title="עריכת יעדי תזונה"
          style={TOUCH_TARGET_STYLE}
          className="nut-nav-circle focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-[0.98] motion-reduce:active:scale-100 shrink-0"
        >
          <SlidersHorizontal size={17} strokeWidth={2} aria-hidden="true" />
        </button>
      ) : (
        <span style={{ width: 44, flexShrink: 0 }} aria-hidden="true" />
      )}
    </div>
  );
});
