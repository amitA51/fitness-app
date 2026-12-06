import { useCountUp } from '@/hooks/useCountUp';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { DUR, FRAMER_EASE } from '@/lib/motionTokens';
import { zoneColor } from '@/utils/zoneColor';
import { Beef, Droplets, Wheat } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { MacroNutrients } from '../../../types';

interface MacroStripProps {
  todayMacros: MacroNutrients;
  macroGoals: MacroNutrients;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
}

/** Staggered offset (s) between the three bars / count-ups. */
const STAGGER = 0.08;

/** Clean 1-decimal rounding with no trailing .0 or float artifacts. */
const formatMacro = (value: number): string => String(Math.round((value || 0) * 10) / 10);

export const MacroStrip = memo(function MacroStrip({
  todayMacros,
  macroGoals,
  proteinPct,
  carbsPct,
  fatPct,
}: MacroStripProps) {
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);

  // Trigger staggered CSS scaleX reveal after first paint (reduced motion starts settled).
  useEffect(() => {
    if (reduced) {
      setMounted(true);
      return;
    }
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, [reduced]);

  // One ref per macro (fixed order: protein, carbs, fat) so the hook count is
  // stable. The number counts up to its current gram value on mount/update.
  const proteinNumRef = useRef<HTMLSpanElement>(null);
  const carbsNumRef = useRef<HTMLSpanElement>(null);
  const fatNumRef = useRef<HTMLSpanElement>(null);
  const numRefs = [proteinNumRef, carbsNumRef, fatNumRef];

  const roundedProtein = Math.round(todayMacros.protein || 0);
  const roundedCarbs = Math.round(todayMacros.carbs || 0);
  const roundedFat = Math.round(todayMacros.fat || 0);

  useCountUp(proteinNumRef, roundedProtein, { delay: 0 });
  useCountUp(carbsNumRef, roundedCarbs, { delay: STAGGER });
  useCountUp(fatNumRef, roundedFat, { delay: STAGGER * 2 });

  const macroStrip = useMemo(
    () => [
      {
        label: 'PROTEIN',
        he: 'חלבון',
        icon: <Beef size={12} aria-hidden="true" />,
        cur: Math.round((todayMacros.protein || 0) * 10) / 10,
        curRounded: roundedProtein,
        goal: Math.round((macroGoals.protein || 0) * 10) / 10,
        pct: proteinPct,
      },
      {
        label: 'CARBS',
        he: 'פחמימות',
        icon: <Wheat size={12} aria-hidden="true" />,
        cur: Math.round((todayMacros.carbs || 0) * 10) / 10,
        curRounded: roundedCarbs,
        goal: Math.round((macroGoals.carbs || 0) * 10) / 10,
        pct: carbsPct,
      },
      {
        label: 'FAT',
        he: 'שומן',
        icon: <Droplets size={12} aria-hidden="true" />,
        cur: Math.round((todayMacros.fat || 0) * 10) / 10,
        curRounded: roundedFat,
        goal: Math.round((macroGoals.fat || 0) * 10) / 10,
        pct: fatPct,
      },
    ],
    [
      todayMacros.protein,
      todayMacros.carbs,
      todayMacros.fat,
      roundedProtein,
      roundedCarbs,
      roundedFat,
      macroGoals.protein,
      macroGoals.carbs,
      macroGoals.fat,
      proteinPct,
      carbsPct,
      fatPct,
    ]
  );

  return (
    <div
      className="mx-0"
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr 1fr',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-xl)',
        overflow: 'hidden',
        background: 'var(--fs-surface)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {macroStrip.map((m, i) => {
        // Zone semantics: on-track (at/under goal) = good (accent), OVER = attention
        // (warn) — never lime.
        const isOver = m.cur > m.goal;
        const zone = isOver ? 'attention' : 'good';
        const tone = zoneColor(zone);
        const diffGrams = Math.round(isOver ? m.cur - m.goal : Math.max(0, m.goal - m.cur));
        return (
          <div
            key={m.label}
            style={{
              background: 'var(--fs-surface)',
              padding: '16px 12px',
              borderInlineStart: i > 0 ? '1px solid var(--color-border)' : 'none',
            }}
          >
            <div
              className="flex items-center gap-1 mb-2"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: '12px',
                fontWeight: 600,
                color: 'var(--fs-muted)',
              }}
            >
              {m.icon}
              <span>{m.he}</span>
            </div>
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: '30px',
                lineHeight: 0.95,
                color: isOver ? 'var(--fs-warn)' : 'var(--fs-ink)',
                letterSpacing: '-0.02em',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span ref={numRefs[i]} dir="ltr" className="kinetic-number">
                {m.curRounded}
              </span>
              <em
                style={{
                  fontStyle: 'normal',
                  fontFamily: 'var(--font-body)',
                  fontSize: '14px',
                  fontWeight: 600,
                  color: 'var(--fs-accent-text)',
                  marginInlineStart: '2px',
                }}
              >
                ג׳
              </em>
            </div>
            <div
              className="mt-2 fs-progress-track"
              role="progressbar"
              tabIndex={-1}
              aria-label={`${m.he} ${m.pct}%`}
              aria-valuenow={m.pct}
              aria-valuemin={0}
              aria-valuemax={100}
              style={{ height: '4px' }}
            >
              <div
                className="fs-progress-fill"
                style={{
                  height: '100%',
                  transformOrigin: 'var(--progress-fill-origin-inline-start)',
                  transform: `scaleX(${reduced || mounted ? Math.max(0, Math.min(1, m.pct / 100)) : 0})`,
                  transition: reduced
                    ? 'none'
                    : `transform ${DUR.base}s cubic-bezier(${FRAMER_EASE.reveal.join(', ')}) ${i * STAGGER}s`,
                  background: isOver ? tone : undefined,
                }}
              />
            </div>
            <div
              className="mt-1.5"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: '11px',
                textAlign: 'start',
                color: isOver ? tone : 'var(--fs-muted)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span dir="ltr" className="kinetic-number">
                {formatMacro(m.cur)}/{formatMacro(m.goal)}
              </span>
            </div>
            {/* Grams-remaining verdict — Hebrew stays RTL, numeric span isolated LTR, unit outside. */}
            <div
              className="mt-0.5"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: '11px',
                textAlign: 'start',
                color: isOver ? tone : 'var(--fs-muted)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {isOver ? 'חריגה ' : 'נותרו '}
              <span dir="ltr" className="kinetic-number">
                {diffGrams}
              </span>{' '}
              ג׳
            </div>
          </div>
        );
      })}
    </div>
  );
});
