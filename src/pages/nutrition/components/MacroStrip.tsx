import { useCountUp } from '@/hooks/useCountUp';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { DUR, FRAMER_EASE } from '@/lib/motionTokens';
import { zoneColor } from '@/utils/zoneColor';
import { Beef, Droplets, Wheat } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { MacroNutrients } from '../../../types';
import '../nutrition.css';

interface MacroStripProps {
  todayMacros: MacroNutrients;
  macroGoals: MacroNutrients;
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
}

const STAGGER = 0.08;

const formatMacro = (value: number): string => String(Math.round((value || 0) * 10) / 10);

const PROTEIN_ICON = <Beef size={12} aria-hidden="true" />;
const CARBS_ICON = <Wheat size={12} aria-hidden="true" />;
const FAT_ICON = <Droplets size={12} aria-hidden="true" />;

export const MacroStrip = memo(function MacroStrip({
  todayMacros,
  macroGoals,
  proteinPct,
  carbsPct,
  fatPct,
}: MacroStripProps) {
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (reduced) {
      setMounted(true);
      return;
    }
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, [reduced]);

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
        icon: PROTEIN_ICON,
        cur: Math.round((todayMacros.protein || 0) * 10) / 10,
        curRounded: roundedProtein,
        goal: Math.round((macroGoals.protein || 0) * 10) / 10,
        pct: proteinPct,
      },
      {
        label: 'CARBS',
        he: 'פחמימות',
        icon: CARBS_ICON,
        cur: Math.round((todayMacros.carbs || 0) * 10) / 10,
        curRounded: roundedCarbs,
        goal: Math.round((macroGoals.carbs || 0) * 10) / 10,
        pct: carbsPct,
      },
      {
        label: 'FAT',
        he: 'שומן',
        icon: FAT_ICON,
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
    <div className="nut-macro-strip mx-0">
      {macroStrip.map((m, i) => {
        const isOver = m.cur > m.goal;
        const zone = isOver ? 'attention' : 'good';
        const tone = zoneColor(zone);
        const diffGrams = Math.round(isOver ? m.cur - m.goal : Math.max(0, m.goal - m.cur));
        return (
          <div key={m.label} className="nut-macro-strip-cell">
            <div
              className="flex items-center gap-1 mb-2"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 12,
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
                fontSize: 30,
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
                  fontSize: 14,
                  fontWeight: 600,
                  color: 'var(--fs-accent-text)',
                  marginInlineStart: 2,
                }}
              >
                ג׳
              </em>
            </div>
            <progress
              value={m.pct}
              max={100}
              aria-label={`${m.he} ${m.pct}%`}
              className="sr-only"
            />
            <div className="mt-2 fs-progress-track" aria-hidden="true" style={{ height: 4 }}>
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
              className="nut-macro-strip-meta mt-1.5"
              style={{ color: isOver ? tone : 'var(--fs-muted)' }}
            >
              <span dir="ltr" className="kinetic-number">
                {formatMacro(m.cur)}/{formatMacro(m.goal)}
              </span>
            </div>
            <div
              className="nut-macro-strip-meta mt-0.5"
              style={{ color: isOver ? tone : 'var(--fs-muted)' }}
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
