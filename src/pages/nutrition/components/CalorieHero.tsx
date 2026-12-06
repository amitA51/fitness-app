import { RingProgress } from '@/components/charts/RingProgress';
import { VerdictLine, VerdictNumber } from '@/components/insights/VerdictLine';
import { useCountUp } from '@/hooks/useCountUp';
import { formatThousands } from '@/utils/formatThousands';
import { Dumbbell, Moon, SlidersHorizontal } from 'lucide-react';
import { memo, useRef } from 'react';

interface CalorieHeroProps {
  calories: number;
  goal: number;
  coachTarget: boolean;
  /** False when a past day is being viewed — copy drops the "היום" framing. */
  isToday: boolean;
  onEditGoals: () => void;
  /** Optional training/rest macro cycling toggle support. */
  cyclingEnabled?: boolean;
  dayType?: 'training' | 'rest';
  onToggleDayType?: () => void;
}

const RING_SIZE = 184;
const RING_STROKE = 10;

export const CalorieHero = memo(function CalorieHero({
  calories,
  goal,
  coachTarget,
  isToday,
  onEditGoals,
  cyclingEnabled = false,
  dayType = 'training',
  onToggleDayType,
}: CalorieHeroProps) {
  const numberRef = useRef<HTMLSpanElement>(null);

  // RingProgress wants the TRUE percentage so its over-achievement overlay can
  // render past 100; derive it from the raw consumed/goal values.
  const consumed = Math.round(calories || 0);
  const truePct = goal > 0 ? Math.round((consumed / goal) * 100) : 0;
  const isOver = consumed > goal;
  const remaining = goal - consumed;

  // Zone semantics for calories: under-budget = good (accent), OVER = attention
  // (warn). Never lime — hitting a calorie target is not a PR.
  const ringVariant = isOver ? 'warn' : 'accent';

  // Count FROM the previously displayed value (re-tweens on each meal log).
  useCountUp(numberRef, consumed, {
    fromPrevious: true,
    format: formatThousands,
    pop: true,
  });

  const isTrainingDay = dayType === 'training';

  return (
    <div
      className="section-spotlight magnetic-card glass-surface scrim-noise fade-rise-in"
      style={{
        position: 'relative',
        padding: '24px 20px',
        color: 'var(--fs-ink)',
      }}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        {/* On a past day "נצרך היום"/"נותרו להיום" is a lie — drop the today framing. */}
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--fs-muted)',
          }}
        >
          {isToday ? 'נצרך היום' : 'נצרך'}
        </span>

        <button
          type="button"
          onClick={onEditGoals}
          className="flex items-center gap-1.5 focus-ring active:scale-[0.98]"
          aria-label="עריכת יעדים"
          style={{
            minHeight: 44,
            padding: '6px 12px',
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-full)',
            color: 'var(--fs-ink)',
            cursor: 'pointer',
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          <SlidersHorizontal size={13} aria-hidden="true" />
          עריכת יעדים
        </button>
      </div>

      {/* Premium calorie gauge. Pass the TRUE percentage so an overshoot draws
          RingProgress's over-achievement overlay (in warn) instead of silently
          capping at a full accent ring. */}
      <div className="mx-auto mt-1" style={{ width: RING_SIZE }}>
        <RingProgress
          value={truePct}
          size={RING_SIZE}
          strokeWidth={RING_STROKE}
          variant={ringVariant}
          ariaLabel={`${truePct}% מהיעד הקלורי`}
          centerContent={
            <div className="relative flex flex-col items-center justify-center text-center">
              <span
                ref={numberRef}
                dir="ltr"
                className="kinetic-number"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 42,
                  lineHeight: 0.95,
                  letterSpacing: '-0.03em',
                  color: 'var(--fs-ink)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatThousands(consumed)}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontWeight: 500,
                  fontSize: 13,
                  color: 'var(--fs-muted)',
                  marginTop: 6,
                }}
              >
                מתוך{' '}
                <span dir="ltr" className="kinetic-number">
                  {formatThousands(goal)}
                </span>{' '}
                קק״ל
              </span>
            </div>
          }
        />
      </div>

      {/* Daily takeaway — the stated "so what". Gender-neutral phrasing ("נותרו" / "חריגה"). */}
      <VerdictLine
        kicker={isOver ? 'מעל היעד' : isToday ? 'נותרו להיום' : 'נותרו'}
        className="mt-3 text-center"
      >
        {isOver ? (
          <>
            חריגה של <VerdictNumber value={Math.abs(remaining)} zone="attention" /> קק״ל מהיעד
          </>
        ) : (
          <>
            נותרו <VerdictNumber value={remaining} zone="good" /> קק״ל{isToday ? ' להיום' : ''}
          </>
        )}
      </VerdictLine>

      {/* Context pills: coach-assigned badge & training/rest-day macro cycling toggle */}
      {(coachTarget || cyclingEnabled) && (
        <div className="flex items-center justify-center flex-wrap gap-2 mt-3">
          {coachTarget && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '5px 12px',
                borderRadius: 'var(--radius-full)',
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              יעד מהמאמן
            </span>
          )}

          {cyclingEnabled && (
            <button
              type="button"
              onClick={onToggleDayType}
              disabled={coachTarget || !onToggleDayType}
              aria-pressed={isTrainingDay}
              aria-label={
                coachTarget
                  ? 'מצב יום אימון או מנוחה נעול על ידי יעד המאמן'
                  : isTrainingDay
                    ? 'יום אימון פעיל — הקישו למעבר ליום מנוחה'
                    : 'יום מנוחה פעיל — הקישו למעבר ליום אימון'
              }
              className="focus-ring inline-flex items-center gap-1"
              style={{
                minHeight: 44,
                padding: '4px',
                borderRadius: 'var(--radius-full)',
                background: 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
                cursor: coachTarget || !onToggleDayType ? 'not-allowed' : 'pointer',
                opacity: coachTarget ? 0.55 : 1,
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <span
                className="inline-flex items-center gap-1"
                style={{
                  padding: '6px 10px',
                  borderRadius: 'var(--radius-full)',
                  background: isTrainingDay ? 'var(--nav-pill-bg)' : 'transparent',
                  color: isTrainingDay ? 'var(--nav-pill-text)' : 'var(--fs-muted)',
                  transition: 'background-color 150ms ease, color 150ms ease',
                }}
              >
                <Dumbbell size={13} aria-hidden="true" />
                יום אימון
              </span>
              <span
                className="inline-flex items-center gap-1"
                style={{
                  padding: '6px 10px',
                  borderRadius: 'var(--radius-full)',
                  background: !isTrainingDay ? 'var(--nav-pill-bg)' : 'transparent',
                  color: !isTrainingDay ? 'var(--nav-pill-text)' : 'var(--fs-muted)',
                  transition: 'background-color 150ms ease, color 150ms ease',
                }}
              >
                <Moon size={13} aria-hidden="true" />
                יום מנוחה
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
});
