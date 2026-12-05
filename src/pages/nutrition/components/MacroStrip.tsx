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

  useCountUp(proteinNumRef, todayMacros.protein, { delay: 0 });
  useCountUp(carbsNumRef, todayMacros.carbs, { delay: STAGGER });
  useCountUp(fatNumRef, todayMacros.fat, { delay: STAGGER * 2 });

  const macroStrip = useMemo(
    () => [
      {
        label: 'PROTEIN',
        he: 'חלבון',
        icon: <Beef size={12} />,
        cur: todayMacros.protein,
        goal: macroGoals.protein,
        pct: proteinPct,
      },
      {
        label: 'CARBS',
        he: 'פחמימות',
        icon: <Wheat size={12} />,
        cur: todayMacros.carbs,
        goal: macroGoals.carbs,
        pct: carbsPct,
      },
      {
        label: 'FAT',
        he: 'שומן',
        icon: <Droplets size={12} />,
        cur: todayMacros.fat,
        goal: macroGoals.fat,
        pct: fatPct,
      },
    ],
    [
      todayMacros.protein,
      todayMacros.carbs,
      todayMacros.fat,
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
        border: '2px solid var(--fs-primary)',
        borderTop: 'none',
      }}
    >
      {macroStrip.map((m, i) => {
        // Zone semantics: on-track (at/under goal) = good (accent), OVER = attention
        // (warn) — never lime. The bar fill stays visually clamped (pct caps at
        // 100), but crossing the goal escalates the fill + number to warn so the
        // overshoot isn't invisible. zoneColor is the single status vocabulary.
        const isOver = m.cur > m.goal;
        const zone = isOver ? 'attention' : 'good';
        const tone = zoneColor(zone);
        return (
          <div
            key={m.label}
            className="glass-surface"
            style={{
              background: 'var(--fs-surface)',
              padding: '18px 14px',
              borderInlineStart: i > 0 ? '2px solid var(--fs-primary)' : 'none',
            }}
          >
            <div
              className="flex items-center gap-1 mb-2"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '10px',
                letterSpacing: '-0.01em',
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
                fontSize: '32px',
                lineHeight: 0.9,
                color: isOver ? 'var(--fs-warn)' : 'var(--fs-ink)',
                letterSpacing: '-0.02em',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span ref={numRefs[i]}>{m.cur}</span>
              <em
                style={{
                  fontStyle: 'normal',
                  fontSize: '16px',
                  // accent-2, not accent: mint "G" on the white card is 2.1:1
                  color: 'var(--fs-accent-2)',
                  marginInlineStart: '2px',
                }}
              >
                ג׳
              </em>
            </div>
            <div className="mt-2 fs-progress-track" style={{ height: '4px' }}>
              <div
                className="fs-progress-fill"
                style={{
                  height: '100%',
                  transformOrigin: 'right center',
                  transform: `scaleX(${reduced || mounted ? Math.max(0, Math.min(1, m.pct / 100)) : 0})`,
                  transition: reduced
                    ? 'none'
                    : `transform ${DUR.base}s cubic-bezier(${FRAMER_EASE.reveal.join(', ')}) ${i * STAGGER}s`,
                  // Token-bar carries the zone grade: on-track = good (accent,
                  // the .fs-progress-fill default), over = attention (warn).
                  background: isOver ? tone : undefined,
                }}
              />
            </div>
            <div
              className="mt-1"
              dir="ltr"
              style={{
                fontFamily: 'var(--font-hebrew)',
                fontSize: '11px',
                textAlign: 'start',
                color: isOver ? tone : 'var(--fs-muted)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {m.cur}/{m.goal}
            </div>
            {/* Grams-remaining verdict — mirrors CalorieHero's tense. Tone is
                carried only by the number's zone: remaining = neutral muted (no
                opinion until the goal lands), overshoot = attention (warn). The
                Hebrew label is RTL; the inline number renders dir="ltr". */}
            <div
              className="mt-0.5"
              style={{
                fontFamily: 'var(--font-hebrew)',
                fontSize: '11px',
                textAlign: 'start',
                color: isOver ? tone : 'var(--fs-muted)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {isOver ? 'חריגה ' : 'נותרו '}
              <span dir="ltr">
                {Math.round(isOver ? m.cur - m.goal : Math.max(0, m.goal - m.cur))}ג׳
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
});
