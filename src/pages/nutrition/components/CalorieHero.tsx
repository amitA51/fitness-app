import { SegmentedArcGauge, SegmentedMiniTicks } from '@/components/atmospheric';
import { useCountUp } from '@/hooks/useCountUp';
import type { MacroNutrients } from '@/types';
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
  /** When supplied, renders the recessed 3-col macro tick-bar tray inside the hero card. */
  todayMacros?: MacroNutrients;
  macroGoals?: MacroNutrients;
  proteinPct?: number;
  carbsPct?: number;
  fatPct?: number;
}

export const CalorieHero = memo(function CalorieHero({
  calories,
  goal,
  coachTarget,
  isToday,
  onEditGoals,
  cyclingEnabled = false,
  dayType = 'training',
  onToggleDayType,
  todayMacros,
  macroGoals,
  proteinPct = 0,
  carbsPct = 0,
  fatPct = 0,
}: CalorieHeroProps) {
  const numberRef = useRef<HTMLSpanElement>(null);

  const consumed = Math.round(calories || 0);
  const truePct = goal > 0 ? Math.round((consumed / goal) * 100) : 0;
  const isOver = goal > 0 && consumed > goal;
  const remaining = goal - consumed;
  const heroDisplayNum = isOver ? Math.abs(remaining) : Math.max(0, remaining);

  useCountUp(numberRef, heroDisplayNum, {
    fromPrevious: true,
    format: formatThousands,
    pop: false,
  });

  const isTrainingDay = dayType === 'training';
  const tone = isOver ? 'strength' : 'nutrition';

  const gaugeAriaLabel =
    goal <= 0
      ? `נצרכו ${formatThousands(consumed)} קלוריות`
      : isOver
        ? `חריגה של ${formatThousands(Math.abs(remaining))} קלוריות מתוך יעד ${formatThousands(goal)}, נצרכו ${formatThousands(consumed)} קלוריות`
        : `נותרו ${formatThousands(Math.max(0, remaining))} קלוריות מתוך ${formatThousands(goal)}, נצרכו ${formatThousands(consumed)} קלוריות (${truePct}%)`;

  const macros =
    todayMacros && macroGoals
      ? [
          {
            key: 'protein',
            label: 'חלבון',
            cur: Math.round(todayMacros.protein || 0),
            goal: Math.round(macroGoals.protein || 0),
            pct: proteinPct,
            color: 'var(--atmo-water-accent)',
          },
          {
            key: 'carbs',
            label: 'פחמימות',
            cur: Math.round(todayMacros.carbs || 0),
            goal: Math.round(macroGoals.carbs || 0),
            pct: carbsPct,
            color: 'var(--atmo-amber-accent)',
          },
          {
            key: 'fat',
            label: 'שומן',
            cur: Math.round(todayMacros.fat || 0),
            goal: Math.round(macroGoals.fat || 0),
            pct: fatPct,
            color: 'var(--atmo-nutrition-accent)',
          },
        ]
      : null;

  return (
    <section
      dir="rtl"
      data-atmo={tone}
      className="atmo-hero-card fade-rise-in"
      aria-label="סיכום קלוריות ומאקרו"
    >
      {/* Top strip: pill badge (start) + eaten percentage & goals button (end) */}
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="atmo-pill">
          {isOver ? 'מעל היעד' : isToday ? 'קלוריות שנותרו' : 'נותרו ליום'}
        </span>

        <div className="flex items-center gap-2">
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 700,
              color: 'var(--atmo-text)',
              whiteSpace: 'nowrap',
            }}
          >
            <span dir="ltr" className="kinetic-number">
              {truePct}%
            </span>{' '}
            נצרכו
          </span>

          <button
            type="button"
            onClick={onEditGoals}
            className="focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-[0.98] motion-reduce:active:scale-100 shrink-0"
            aria-label="עריכת יעדי תזונה"
            title="עריכת יעדי תזונה"
            style={{
              width: 44,
              height: 44,
              minWidth: 44,
              minHeight: 44,
              background: 'var(--atmo-control-bg)',
              border: '1px solid var(--atmo-control-border)',
              color: 'var(--fs-ink)',
              cursor: 'pointer',
            }}
          >
            <SlidersHorizontal size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Segmented Radial Arc Gauge — non-interactive visual gauge, zero buttons inside role="img" */}
      <SegmentedArcGauge
        progress={Math.min(100, truePct)}
        ariaLabel={gaugeAriaLabel}
        value={
          <span style={{ color: isOver ? 'var(--atmo-text)' : 'var(--fs-ink)' }}>
            {isOver && '+'}
            <span ref={numberRef}>{formatThousands(heroDisplayNum)}</span>
          </span>
        }
        sublabel={
          goal > 0 ? (
            <>
              נצרכו{' '}
              <span dir="ltr" className="kinetic-number">
                {formatThousands(consumed)}/{formatThousands(goal)}
              </span>{' '}
              קק״ל
            </>
          ) : (
            <>
              נצרכו{' '}
              <span dir="ltr" className="kinetic-number">
                {formatThousands(consumed)}
              </span>{' '}
              קק״ל
            </>
          )
        }
      />

      {/* Recessed 3-Column Macro Tray with Mini Segmented Tick Bars */}
      {macros && (
        <div className="atmo-kpi-tray mt-3" role="group" aria-label="פירוט אבות מזון">
          {macros.map((m, idx) => {
            const overMacro = m.goal > 0 && m.cur > m.goal;
            return (
              <div key={m.key} className="atmo-kpi-cell">
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--fs-muted)',
                    lineHeight: 1.2,
                  }}
                >
                  {m.label}
                </span>

                <div className="flex items-baseline gap-1 flex-wrap">
                  <span dir="ltr" className="kinetic-number inline-flex items-baseline">
                    <span
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 17,
                        lineHeight: 1.1,
                        color: overMacro ? 'var(--atmo-strength-text)' : 'var(--fs-ink)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {m.cur}
                    </span>
                    <span
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 11,
                        fontWeight: 600,
                        color: 'var(--fs-muted)',
                      }}
                    >
                      /{m.goal}
                    </span>
                  </span>
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    ג׳
                  </span>
                </div>

                <SegmentedMiniTicks
                  percent={m.pct}
                  color={overMacro ? 'var(--atmo-strength-accent)' : m.color}
                  delayMs={idx * 70}
                  ariaLabel={`${m.label}: ${m.cur} מתוך ${m.goal} גרם`}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Context pills: coach-assigned badge & training/rest-day macro cycling toggle */}
      {(coachTarget || cyclingEnabled) && (
        <div className="flex items-center justify-center flex-wrap gap-2 mt-3">
          {coachTarget && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                paddingBlock: 6,
                paddingInline: 12,
                borderRadius: 'var(--radius-full)',
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 700,
                whiteSpace: 'nowrap',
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
              className="focus-ring inline-flex items-center gap-1 transition-transform active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100"
              style={{
                minHeight: 44,
                minWidth: 44,
                padding: 4,
                borderRadius: 'var(--radius-full)',
                background: 'var(--atmo-tray-bg)',
                border: '1px solid var(--atmo-tray-border)',
                cursor: coachTarget || !onToggleDayType ? 'not-allowed' : 'pointer',
                opacity: coachTarget ? 0.6 : 1,
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <span
                className="inline-flex items-center gap-1"
                style={{
                  paddingBlock: 6,
                  paddingInline: 12,
                  borderRadius: 'var(--radius-full)',
                  background: isTrainingDay ? 'var(--nav-pill-bg)' : 'transparent',
                  color: isTrainingDay ? 'var(--nav-pill-text)' : 'var(--fs-muted)',
                  whiteSpace: 'nowrap',
                  transition: 'background-color 150ms ease, color 150ms ease',
                }}
              >
                <Dumbbell size={13} aria-hidden="true" />
                יום אימון
              </span>
              <span
                className="inline-flex items-center gap-1"
                style={{
                  paddingBlock: 6,
                  paddingInline: 12,
                  borderRadius: 'var(--radius-full)',
                  background: !isTrainingDay ? 'var(--nav-pill-bg)' : 'transparent',
                  color: !isTrainingDay ? 'var(--nav-pill-text)' : 'var(--fs-muted)',
                  whiteSpace: 'nowrap',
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
    </section>
  );
});
