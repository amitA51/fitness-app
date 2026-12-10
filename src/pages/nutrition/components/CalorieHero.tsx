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
  const isOver = consumed > goal;
  const remaining = goal - consumed;
  const heroDisplayNum = isOver ? Math.abs(remaining) : Math.max(0, remaining);

  useCountUp(numberRef, heroDisplayNum, {
    fromPrevious: true,
    format: formatThousands,
    pop: false,
  });

  const isTrainingDay = dayType === 'training';
  const tone = isOver ? 'strength' : 'nutrition';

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
              fontSize: 12.5,
              fontWeight: 600,
              color: 'var(--atmo-text)',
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
            className="focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-92"
            aria-label="עריכת יעדים"
            title="עריכת יעדים"
            style={{
              width: 34,
              height: 34,
              background: 'var(--atmo-control-bg)',
              border: '1px solid var(--atmo-control-border)',
              color: 'var(--fs-ink)',
              cursor: 'pointer',
            }}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Segmented Radial Arc Gauge */}
      <SegmentedArcGauge
        progress={Math.min(100, truePct)}
        ariaLabel={
          isOver
            ? `חריגה של ${Math.abs(remaining)} קלוריות מתוך יעד ${goal}`
            : `נותרו ${Math.max(0, remaining)} קלוריות מתוך ${goal}, ${truePct}% נצרכו`
        }
        value={
          <span ref={numberRef}>
            {isOver ? `+${formatThousands(heroDisplayNum)}` : formatThousands(heroDisplayNum)}
          </span>
        }
        sublabel={
          <>
            מתוך{' '}
            <span dir="ltr" className="kinetic-number">
              {formatThousands(goal)}
            </span>{' '}
            קק״ל
          </>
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
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: 'var(--fs-muted)',
                    lineHeight: 1.2,
                  }}
                >
                  {m.label}
                </span>

                <div className="flex items-baseline gap-1 flex-wrap">
                  <span
                    dir="ltr"
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 17,
                      lineHeight: 1.1,
                      color: overMacro ? 'var(--fs-warn)' : 'var(--fs-ink)',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {m.cur}
                  </span>
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    ג׳
                  </span>
                  <span
                    dir="ltr"
                    className="kinetic-number"
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11,
                      fontWeight: 500,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    /{m.goal}
                  </span>
                </div>

                <SegmentedMiniTicks
                  percent={m.pct}
                  color={overMacro ? 'var(--fs-warn)' : m.color}
                  delayMs={idx * 70}
                  ariaLabel={`${m.label} ${m.cur} מתוך ${m.goal} גרם`}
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
                minHeight: 40,
                padding: 3,
                borderRadius: 'var(--radius-full)',
                background: 'var(--atmo-tray-bg)',
                border: '1px solid var(--atmo-tray-border)',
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
                  padding: '5px 10px',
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
                  padding: '5px 10px',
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
    </section>
  );
});
