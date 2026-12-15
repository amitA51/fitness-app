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
import './waterTracker.css';

interface WaterTrackerProps {
  /** Day the page is showing. Defaults to today. */
  selectedDate?: string;
  /** Whether the selected day is today. Controls "היום" framing in copy. */
  isToday?: boolean;
}

/** One-tap quick-add volumes always surfaced in the water card. */
const QUICK_ADD_AMOUNTS_ML = [250, 500] as const;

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
 * Features a layered rising wave background, glowing crest orb, fast +250 / +500 ml
 * quick-add pills (>=44px touch targets), and a >=44px undo button.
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
  const loadSeqRef = useRef(0);

  const loadTotal = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    const t = await getWaterTotalForDate(dateToShow);
    if (seq === loadSeqRef.current) {
      setTotalMl(Math.max(0, t));
      if (goalMl > 0 && t >= goalMl) goalCelebratedRef.current = true;
    }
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
  const hasCustomGlassSize = !QUICK_ADD_AMOUNTS_ML.includes(
    glassMl as (typeof QUICK_ADD_AMOUNTS_ML)[number]
  );

  const handleQuickAdd = useCallback(
    async (amountMl: number) => {
      loadSeqRef.current += 1;
      triggerHapticEffect('tap', 'light');
      const nextTotal = totalMl + amountMl;
      setTotalMl(nextTotal);
      celebrateIfGoalReached(nextTotal);
      try {
        await addWaterEntry(amountMl, dateToShow);
      } catch {
        setTotalMl((prev) => Math.max(0, prev - amountMl));
      }
    },
    [totalMl, dateToShow, celebrateIfGoalReached]
  );

  const handleRemove = useCallback(async () => {
    if (totalMl <= 0) return;
    loadSeqRef.current += 1;
    triggerHapticEffect('tap', 'light');
    const delta = Math.min(glassMl, totalMl);
    setTotalMl((prev) => Math.max(0, prev - delta));
    try {
      await addWaterEntry(-delta, dateToShow);
    } catch {
      setTotalMl((prev) => prev + delta);
    }
  }, [glassMl, totalMl, dateToShow]);

  const waveHeightPct = 22 + (pct / 100) * 54;
  const orbXPct = 24 + (pct / 100) * 56;

  return (
    <section data-atmo="water" aria-label="מעקב שתייה" className="atmo-bento-card nut-water-card">
      {/* Rising layered liquid wave artwork (hidden in HC) */}
      <div
        aria-hidden="true"
        className={`atmo-water-wave-layer nut-water-wave-container${
          reduced ? ' nut-water-wave-container--reduced' : ''
        }`}
        style={{ height: `${waveHeightPct}%` }}
      >
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 320 120"
          preserveAspectRatio="none"
          className="atmo-water-wave"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '200%',
            height: '100%',
            opacity: 0.14,
          }}
        >
          <path
            d="M0 24 Q 40 8, 80 24 T 160 24 T 240 24 T 320 24 L 320 120 L 0 120 Z"
            fill="var(--atmo-accent)"
          />
        </svg>

        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 320 120"
          preserveAspectRatio="none"
          style={{
            position: 'absolute',
            top: 8,
            left: 0,
            width: '100%',
            height: '100%',
            opacity: 0.2,
          }}
        >
          <path
            d="M0 16 Q 60 28, 120 14 T 240 18 T 320 12 L 320 120 L 0 120 Z"
            fill="var(--atmo-accent)"
          />
        </svg>

        <svg
          aria-hidden="true"
          focusable="false"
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
            stroke="rgba(var(--atmo-water-rgb), 0.3)"
            strokeWidth={0.8}
          />
        </svg>
        <span
          className={`nut-water-orb${reduced ? ' nut-water-orb--reduced' : ''}`}
          style={{ left: `${orbXPct}%` }}
        />
      </div>

      {/* Screen-reader native progress indicator */}
      <progress value={pct} max={100} aria-label="התקדמות שתיית מים" className="sr-only" />

      {/* Header: title + undo (-) and optional custom-glass (+) buttons (>=44px targets) */}
      <div className="relative z-10 flex items-center justify-between gap-1.5">
        <span className="nut-water-title">{isToday ? 'מים היום' : 'מים'}</span>

        <div className="flex items-center gap-1 shrink-0">
          {hasCustomGlassSize ? (
            <button
              type="button"
              onClick={() => void handleQuickAdd(glassMl)}
              aria-label={`הוספת כוס (${glassMl} מ״ל)`}
              className="nut-water-icon-btn nut-water-icon-btn--accent focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-[0.98] motion-reduce:active:scale-100"
            >
              <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => void handleRemove()}
            disabled={totalMl <= 0}
            aria-label="הסרת כוס מים"
            className="nut-water-icon-btn focus-ring inline-flex items-center justify-center rounded-full transition-transform active:scale-[0.98] motion-reduce:active:scale-100"
          >
            <Minus size={15} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Big water figure + glasses summary */}
      <div className="relative z-10 mt-1">
        <div className="flex items-baseline gap-1.5">
          <span dir="ltr" className="kinetic-number nut-water-figure">
            {num}
          </span>
          <span className="nut-water-unit">{unit}</span>
        </div>

        <p aria-label={`${glasses} מתוך ${goalGlasses} כוסות`} className="nut-water-glasses">
          <span dir="ltr" className="kinetic-number">
            {glasses}
          </span>{' '}
          מתוך{' '}
          <span dir="ltr" className="kinetic-number">
            {goalGlasses}
          </span>{' '}
          כוסות
        </p>
      </div>

      {/* Fast +250 ml and +500 ml quick-add buttons (>=44px targets) */}
      <div className="relative z-10 mt-auto pt-3 grid grid-cols-2 gap-1.5">
        {QUICK_ADD_AMOUNTS_ML.map((amount) => (
          <button
            key={amount}
            type="button"
            onClick={() => void handleQuickAdd(amount)}
            aria-label={`הוספת ${amount} מ״ל`}
            className="atmo-water-quick-btn focus-ring"
          >
            <span dir="ltr" className="kinetic-number">
              +{amount}
            </span>
            <span>מ״ל</span>
          </button>
        ))}
      </div>
    </section>
  );
});
