import { useReducedMotion } from '@/hooks/useReducedMotion';
import { Minus, Plus } from 'lucide-react';
import { memo, useCallback, useEffect, useId, useRef, useState } from 'react';
import { showToast } from '../../components/ui/GlobalToast';
import {
  WATER_UPDATED_EVENT,
  addWaterEntry,
  getGlassSize,
  getWaterGoal,
  getWaterTotalForDate,
} from '../../services/waterService';
import { todayStr } from '../../utils/dateUtils';
import { triggerHapticEffect } from '../../utils/haptics';

interface WaterTrackerProps {
  /** Day the page is showing. Defaults to today. */
  selectedDate?: string;
  /** Whether the selected day is today. Controls "היום" framing in copy. */
  isToday?: boolean;
}

/** Format millilitres cleanly as liters (`1.25`) or ml when below 1L (`500`). */
function formatWaterAmount(ml: number): { num: string; unit: string } {
  if (ml >= 1000) {
    const liters = Math.round((ml / 1000) * 100) / 100;
    return { num: String(liters), unit: 'ליטר' };
  }
  return { num: String(Math.round(ml)), unit: 'מ״ל' };
}

/**
 * Cobalt Atmospheric Liquid-Wave Water Bento Card.
 * Features a layered rising wave background, glowing crest orb with drop stem,
 * quick `+` corner button, and subtle `-` undo button.
 */
export const WaterTracker = memo(function WaterTracker({
  selectedDate,
  isToday = true,
}: WaterTrackerProps) {
  const [totalMl, setTotalMl] = useState(0);
  const [goalMl, setGoalMl] = useState(getWaterGoal);
  const [glassMl, setGlassMl] = useState(getGlassSize);
  const dateToShow = selectedDate ?? todayStr();
  const reduced = useReducedMotion();
  const glowId = useId();
  const goalCelebratedRef = useRef(false);

  const loadTotal = useCallback(async () => {
    const t = await getWaterTotalForDate(dateToShow);
    setTotalMl(Math.max(0, t));
    if (goalMl > 0 && t >= goalMl) goalCelebratedRef.current = true;
  }, [dateToShow, goalMl]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: dateToShow resets per-day celebration latch
  useEffect(() => {
    goalCelebratedRef.current = false;
  }, [dateToShow]);

  const celebrateIfGoalReached = useCallback(
    (newTotalMl: number) => {
      if (goalMl <= 0 || goalCelebratedRef.current) return;
      if (newTotalMl < goalMl) return;
      goalCelebratedRef.current = true;
      triggerHapticEffect('success');
      showToast(isToday ? 'הגעתם ליעד המים היומי!' : 'הגעתם ליעד המים!', { variant: 'water' });
    },
    [goalMl, isToday]
  );

  useEffect(() => {
    void loadTotal();
    const onWaterUpdated = () => {
      setGoalMl(getWaterGoal());
      setGlassMl(getGlassSize());
      void loadTotal();
    };
    window.addEventListener(WATER_UPDATED_EVENT, onWaterUpdated);
    return () => window.removeEventListener(WATER_UPDATED_EVENT, onWaterUpdated);
  }, [loadTotal]);

  const pct = goalMl > 0 ? Math.min(Math.max(0, Math.round((totalMl / goalMl) * 100)), 100) : 0;
  const glasses = glassMl > 0 ? Math.max(0, Math.round(totalMl / glassMl)) : 0;
  const goalGlasses = glassMl > 0 ? Math.max(1, Math.round(goalMl / glassMl)) : 8;
  const { num, unit } = formatWaterAmount(totalMl);

  const handleAdd = useCallback(async () => {
    triggerHapticEffect('tap', 'light');
    setTotalMl((prev) => prev + glassMl);
    celebrateIfGoalReached(totalMl + glassMl);
    try {
      await addWaterEntry(glassMl, dateToShow);
    } catch {
      setTotalMl((prev) => Math.max(0, prev - glassMl));
    }
  }, [glassMl, totalMl, dateToShow, celebrateIfGoalReached]);

  const handleRemove = useCallback(async () => {
    if (totalMl <= 0) return;
    triggerHapticEffect('tap', 'light');
    const delta = Math.min(glassMl, totalMl);
    setTotalMl((prev) => Math.max(0, prev - delta));
    try {
      await addWaterEntry(-delta, dateToShow);
    } catch {
      setTotalMl((prev) => prev + delta);
    }
  }, [glassMl, totalMl, dateToShow]);

  // Visual wave fill height smoothly moves between 22% (empty ripple) and 76% (full)
  const waveHeightPct = 22 + (pct / 100) * 54;
  // Horizontal orb position shifts smoothly with progress (24% -> 82%)
  const orbXPct = 24 + (pct / 100) * 56;

  return (
    <div
      data-atmo="water"
      role="region"
      aria-label="מעקב שתייה"
      className="atmo-bento-card"
      style={{ padding: 15, minHeight: 162 }}
    >
      {/* Rising layered liquid wave artwork */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          insetInline: 0,
          bottom: 0,
          height: `${waveHeightPct}%`,
          transition: reduced ? 'none' : 'height 520ms var(--ease-out)',
          pointerEvents: 'none',
          overflow: 'hidden',
          borderRadius: '0 0 21px 21px',
        }}
      >
        {/* Back wave layer */}
        <svg
          aria-hidden="true"
          viewBox="0 0 320 120"
          preserveAspectRatio="none"
          className="atmo-water-wave"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '200%',
            height: '100%',
            opacity: 0.34,
          }}
        >
          <path
            d="M0 24 Q 40 8, 80 24 T 160 24 T 240 24 T 320 24 L 320 120 L 0 120 Z"
            fill="var(--atmo-accent)"
          />
        </svg>

        {/* Front wave layer */}
        <svg
          aria-hidden="true"
          viewBox="0 0 320 120"
          preserveAspectRatio="none"
          style={{
            position: 'absolute',
            top: 8,
            left: 0,
            width: '100%',
            height: '100%',
            opacity: 0.5,
          }}
        >
          <path
            d="M0 16 Q 60 28, 120 14 T 240 18 T 320 12 L 320 120 L 0 120 Z"
            fill="var(--atmo-accent)"
          />
        </svg>

        {/* Glowing crest orb + delicate hairline vertical stem */}
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            overflow: 'visible',
          }}
        >
          <defs>
            <filter id={glowId} x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <line
            x1={orbXPct}
            y1={16}
            x2={orbXPct}
            y2={100}
            stroke="rgba(255, 255, 255, 0.35)"
            strokeWidth={0.8}
          />
        </svg>
        <span
          style={{
            position: 'absolute',
            left: `${orbXPct}%`,
            top: 10,
            width: 11,
            height: 11,
            borderRadius: '50%',
            transform: 'translate(-50%, -50%)',
            background: 'var(--atmo-orb-core)',
            boxShadow: '0 0 0 4px rgba(var(--atmo-water-rgb), 0.36), 0 0 14px var(--atmo-accent)',
            transition: reduced ? 'none' : 'left 520ms var(--ease-out)',
          }}
        />
      </div>

      {/* Header: label + circular quick-add (+) button */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--atmo-text)',
          }}
        >
          מים
        </span>
        <button
          type="button"
          onClick={() => void handleAdd()}
          aria-label={`הוספת כוס (${glassMl} מ״ל)`}
          className="focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-90"
          style={{
            width: 36,
            height: 36,
            minWidth: 36,
            minHeight: 36,
            background: 'var(--atmo-control-bg)',
            border: '1px solid var(--atmo-control-border)',
            color: 'var(--fs-ink)',
            cursor: 'pointer',
          }}
        >
          <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>

      {/* Big water figure */}
      <div className="relative z-10 mt-1 flex items-baseline gap-1.5">
        <span
          dir="ltr"
          className="kinetic-number"
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 30,
            lineHeight: 1,
            letterSpacing: '-0.03em',
            color: 'var(--fs-ink)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {num}
        </span>
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--atmo-text)',
          }}
        >
          {unit}
        </span>
      </div>

      {/* Footer: glasses count + subtle remove button */}
      <div className="relative z-10 mt-auto pt-6 flex items-center justify-between gap-1.5">
        <span
          aria-label={`${glasses} מתוך ${goalGlasses} כוסות`}
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--fs-ink)',
            opacity: 0.92,
          }}
        >
          <span dir="ltr" className="kinetic-number">
            {glasses}
          </span>{' '}
          מתוך{' '}
          <span dir="ltr" className="kinetic-number">
            {goalGlasses}
          </span>{' '}
          כוסות
        </span>

        {totalMl > 0 && (
          <button
            type="button"
            onClick={() => void handleRemove()}
            aria-label="הסרת כוס מים"
            className="focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-90"
            style={{
              width: 28,
              height: 28,
              background: 'rgba(0, 0, 0, 0.22)',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              color: '#ffffff',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Minus size={13} strokeWidth={2.5} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
});
