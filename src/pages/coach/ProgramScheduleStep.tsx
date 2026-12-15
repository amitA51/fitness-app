// ============================================================================
// PROGRAM SCHEDULE STEP — optional post-assign calendar placement
// ============================================================================

import { Input } from '../../components/ui/Input';
import {
  DAYS_PER_WEEK,
  MAX_SCHEDULE_WEEKS,
  MIN_SCHEDULE_WEEKS,
  WEEKDAY_CHIPS,
} from './programBuilderUtils';

export interface ScheduleDayRef {
  templateId: string;
  name: string;
}

interface ProgramScheduleStepProps {
  dayRefs: readonly ScheduleDayRef[];
  weekStart: string;
  weeksCount: string;
  dayWeekdays: readonly number[];
  onWeekStartChange: (value: string) => void;
  onWeeksCountChange: (value: string) => void;
  onSelectWeekday: (dayIdx: number, weekday: number) => void;
}

export function ProgramScheduleStep({
  dayRefs,
  weekStart,
  weeksCount,
  dayWeekdays,
  onWeekStartChange,
  onWeeksCountChange,
  onSelectWeekday,
}: ProgramScheduleStepProps) {
  return (
    <section aria-label="שיבוץ ליומן המתאמן">
      <h3 className="font-body text-[13px] font-bold text-[var(--fs-muted)] mb-2.5">
        שיבוץ ליומן המתאמן
      </h3>
      <p className="font-body text-sm text-[var(--fs-ink)] leading-relaxed mb-4">
        התוכנית שויכה. בחרו את ימי השבוע לכל אימון, תאריך התחלה ומספר שבועות לשיבוץ ביומן המתאמן.
      </p>

      <div className="flex gap-2 mb-4">
        <div className="flex-1 min-w-0">
          <Input
            label="תאריך התחלה"
            type="date"
            dir="ltr"
            value={weekStart}
            onChange={(e) => onWeekStartChange(e.target.value)}
          />
        </div>
        <div className="w-24 shrink-0">
          <Input
            label="שבועות"
            type="number"
            inputMode="numeric"
            dir="ltr"
            min={MIN_SCHEDULE_WEEKS}
            max={MAX_SCHEDULE_WEEKS}
            value={weeksCount}
            onChange={(e) => onWeeksCountChange(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-3 mb-4">
        {dayRefs.map((dayRef, idx) => {
          const selectedDay = dayWeekdays[idx] ?? idx % DAYS_PER_WEEK;
          return (
            <div
              key={dayRef.templateId}
              className="px-3 py-2.5 bg-[var(--fs-surface-2)] border border-[var(--color-border)] rounded-[var(--radius-xl)]"
            >
              <div className="font-body text-[13px] font-semibold text-[var(--fs-ink)] mb-2">
                <bdi>{dayRef.name}</bdi>
              </div>
              <fieldset className="border-0 p-0 m-0 grid grid-cols-7 gap-1">
                <legend className="sr-only">{`יום בשבוע עבור ${dayRef.name}`}</legend>
                {WEEKDAY_CHIPS.map((wd) => {
                  const isSelected = selectedDay === wd.value;
                  return (
                    <button
                      key={wd.value}
                      type="button"
                      aria-label={`יום ${wd.full}`}
                      aria-pressed={isSelected}
                      onClick={() => onSelectWeekday(idx, wd.value)}
                      className={`focus-ring min-h-[44px] rounded-[var(--radius-md)] font-body text-[13px] cursor-pointer active:scale-[0.96] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 ${
                        isSelected
                          ? 'border-2 border-[var(--fs-accent)] bg-[var(--nav-pill-bg)] text-[var(--nav-pill-text)] font-bold'
                          : 'border border-[var(--color-border-strong)] bg-[var(--fs-surface)] text-[var(--fs-ink)] font-medium [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]'
                      }`}
                    >
                      {wd.short}
                    </button>
                  );
                })}
              </fieldset>
            </div>
          );
        })}
      </div>

      <p className="font-body text-xs text-[var(--fs-muted)] m-0">
        אפשר לדלג, התוכנית כבר שויכה למתאמן.
      </p>
    </section>
  );
}
