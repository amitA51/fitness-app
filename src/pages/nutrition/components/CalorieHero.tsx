import { SegmentedArcGauge } from '@/components/atmospheric/SegmentedArcGauge';
import { SegmentedMiniTicks } from '@/components/atmospheric/SegmentedMiniTicks';
import { useCountUp } from '@/hooks/useCountUp';
import type { MacroNutrients } from '@/types';
import { formatThousands } from '@/utils/formatThousands';
import { Dumbbell, Moon, SlidersHorizontal } from 'lucide-react';
import { memo, useMemo, useRef } from 'react';
import '../nutrition.css';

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

const TOUCH_TARGET_STYLE = { minWidth: 44, minHeight: 44 } as const;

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

  const gaugeValue = useMemo(
    () => (
      <span style={{ color: isOver ? 'var(--atmo-text)' : 'var(--fs-ink)' }}>
        {isOver ? '+' : null}
        <span ref={numberRef}>{formatThousands(heroDisplayNum)}</span>
      </span>
    ),
    [isOver, heroDisplayNum]
  );

  const gaugeSublabel = useMemo(
    () =>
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
      ),
    [consumed, goal]
  );

  const macros = useMemo(() => {
    if (!todayMacros || !macroGoals) return null;
    return [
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
    ];
  }, [todayMacros, macroGoals, proteinPct, carbsPct, fatPct]);

  return (
    <section
      dir="rtl"
      data-atmo={tone}
      className="atmo-hero-card fade-rise-in"
      aria-label="סיכום קלוריות ומאקרו"
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="atmo-pill">
          {isOver ? 'מעל היעד' : isToday ? 'קלוריות שנותרו' : 'נותרו ליום'}
        </span>

        <div className="flex items-center gap-2">
          <span className="nut-hero-pct">
            <span dir="ltr" className="kinetic-number">
              {truePct}%
            </span>{' '}
            נצרכו
          </span>

          <button
            type="button"
            onClick={onEditGoals}
            style={TOUCH_TARGET_STYLE}
            className="nut-hero-goals-btn focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-[0.98] motion-reduce:active:scale-100 shrink-0"
            aria-label="עריכת יעדי תזונה"
            title="עריכת יעדי תזונה"
          >
            <SlidersHorizontal size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Segmented Radial Arc Gauge — non-interactive visual gauge, zero buttons inside role="img" */}
      <SegmentedArcGauge
        progress={Math.min(100, truePct)}
        ariaLabel={gaugeAriaLabel}
        value={gaugeValue}
        sublabel={gaugeSublabel}
      />

      {macros ? (
        <section className="atmo-kpi-tray mt-3" aria-label="פירוט אבות מזון">
          {macros.map((m, idx) => {
            const overMacro = m.goal > 0 && m.cur > m.goal;
            return (
              <div key={m.key} className="atmo-kpi-cell">
                <span className="nut-hero-macro-label">{m.label}</span>

                <div className="flex items-baseline gap-1 flex-wrap">
                  <span dir="ltr" className="kinetic-number inline-flex items-baseline">
                    <span
                      className="nut-hero-macro-val"
                      style={{ color: overMacro ? 'var(--atmo-strength-text)' : 'var(--fs-ink)' }}
                    >
                      {m.cur}
                    </span>
                    <span className="nut-hero-macro-goal">/{m.goal}</span>
                  </span>
                  <span className="nut-hero-macro-unit">ג׳</span>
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
        </section>
      ) : null}

      {coachTarget || cyclingEnabled ? (
        <div className="flex items-center justify-center flex-wrap gap-2 mt-3">
          {coachTarget ? <span className="nut-coach-badge">יעד מהמאמן</span> : null}

          {cyclingEnabled ? (
            <button
              type="button"
              onClick={onToggleDayType}
              disabled={coachTarget || !onToggleDayType}
              aria-pressed={isTrainingDay}
              aria-label={
                coachTarget
                  ? 'מצב יום אימון או מנוחה נעול על ידי יעד המאמן'
                  : isTrainingDay
                    ? 'יום אימון פעיל, הקישו למעבר ליום מנוחה'
                    : 'יום מנוחה פעיל, הקישו למעבר ליום אימון'
              }
              style={TOUCH_TARGET_STYLE}
              className="nut-cycle-toggle focus-ring inline-flex items-center gap-1 transition-transform active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100"
            >
              <span
                className={`nut-cycle-seg inline-flex items-center gap-1${
                  isTrainingDay ? ' nut-cycle-seg--active' : ''
                }`}
              >
                <Dumbbell size={13} aria-hidden="true" />
                יום אימון
              </span>
              <span
                className={`nut-cycle-seg inline-flex items-center gap-1${
                  !isTrainingDay ? ' nut-cycle-seg--active' : ''
                }`}
              >
                <Moon size={13} aria-hidden="true" />
                יום מנוחה
              </span>
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
});
