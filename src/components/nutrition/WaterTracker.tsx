import { useReducedMotion } from '@/hooks/useReducedMotion';
import { fireSparks } from '@/lib/gsapSparks';
import { DUR, FRAMER_EASE } from '@/lib/motionTokens';
import { zoneColor } from '@/utils/zoneColor';
import { Droplets, Minus, Plus } from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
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

/** Resolve Fresh Steel droplet particle tokens at runtime (zero third-accent hex). */
function resolveFreshSteelDropletColors(): string[] {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return ['var(--fs-accent)', 'var(--fs-accent-2)'];
  }
  const styles = getComputedStyle(document.documentElement);
  const accent = styles.getPropertyValue('--fs-accent').trim();
  const accent2 = styles.getPropertyValue('--fs-accent-2').trim();
  const accentText = styles.getPropertyValue('--fs-accent-text').trim();
  const resolved = [accent, accent2, accentText].filter((c) => c.length > 0);
  return resolved.length > 0 ? resolved : ['var(--fs-accent)', 'var(--fs-accent-2)'];
}

/** One-tap quick-add volumes; an amount equal to the glass size is hidden. */
const QUICK_ADD_AMOUNTS_ML = [250, 500];

export const WaterTracker = memo(function WaterTracker({
  selectedDate,
  isToday = true,
}: WaterTrackerProps) {
  const [totalMl, setTotalMl] = useState(0);
  // Bumped only on user-initiated additions so the splash fires on add, never
  // on initial load, date switches, or removals.
  const [addTick, setAddTick] = useState(0);
  const [goalMl, setGoalMl] = useState(getWaterGoal);
  const [glassMl, setGlassMl] = useState(getGlassSize);
  const dateToShow = selectedDate ?? todayStr();

  const reduced = useReducedMotion();
  const sparkContainerRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);
  const prevPctRef = useRef<number | null>(null);
  // Fires the goal celebration once per day. Latched true as soon as the day
  // loads already at/over goal so re-opening the page (or further adds past
  // 100%) doesn't re-fire it; reset whenever the shown day changes.
  const goalCelebratedRef = useRef(false);

  const loadTotal = useCallback(async () => {
    const t = await getWaterTotalForDate(dateToShow);
    setTotalMl(Math.max(0, t));
    if (goalMl > 0 && t >= goalMl) goalCelebratedRef.current = true;
  }, [dateToShow, goalMl]);

  // A fresh day starts un-celebrated. loadTotal re-latches if it's already done.
  // biome-ignore lint/correctness/useExhaustiveDependencies: dateToShow intentionally resets the per-day celebration latch.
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
  const goalGlasses = glassMl > 0 ? Math.round(goalMl / glassMl) : 0;
  // Hitting the daily hydration goal is on-track, NOT a PR — grade it with the
  // 'good' zone (accent), never --fs-signal (lime, reserved for PR celebration).
  const goalReachedColor = zoneColor('good');

  // Track fill direction so increases get a pop overshoot and removals ease out
  // using GPU-composited transform (never layout-thrashing width).
  const [fillTransition, setFillTransition] = useState<string>('none');

  useEffect(() => {
    if (reduced) {
      setFillTransition('none');
      prevPctRef.current = pct;
      return;
    }
    const prev = prevPctRef.current;
    const isIncrease = prev !== null && pct > prev;
    prevPctRef.current = pct;
    const ease = isIncrease ? FRAMER_EASE.pop : FRAMER_EASE.out;
    const dur = isIncrease ? DUR.base : DUR.fast;
    setFillTransition(`transform ${dur}s cubic-bezier(${ease.join(', ')})`);
  }, [pct, reduced]);

  // Add-a-glass feedback: a tiny droplet splash at the fill's leading edge plus
  // a quick pop on the glasses count. Skipped on first run and reduced motion.
  useEffect(() => {
    if (addTick === 0 || reduced) return;

    const count = countRef.current;
    let popAnim: Animation | null = null;
    if (count && typeof count.animate === 'function') {
      popAnim = count.animate(
        [
          { transform: 'scale(1)', offset: 0 },
          { transform: 'scale(1.22)', offset: 0.5 },
          { transform: 'scale(1)', offset: 1 },
        ],
        {
          duration: DUR.micro * 2 * 1000,
          easing: `cubic-bezier(${FRAMER_EASE.popHard.join(', ')})`,
          fill: 'none',
        }
      );
    }

    const container = sparkContainerRef.current;
    const fill = fillRef.current;
    if (!container || !fill) {
      return () => {
        popAnim?.cancel();
      };
    }

    // Origin = the fill's leading (growing) edge. In RTL the fill is anchored
    // to the right and grows left, so its left edge leads; LTR is mirrored.
    const isRTL = document.dir === 'rtl';
    const containerRect = container.getBoundingClientRect();
    const fillRect = fill.getBoundingClientRect();
    const edgeX = isRTL ? fillRect.left : fillRect.right;

    const burst = fireSparks(container, {
      count: 8,
      colors: resolveFreshSteelDropletColors(),
      originX: edgeX - containerRect.left,
      originY: fillRect.top - containerRect.top + fillRect.height / 2,
      angleMin: 240,
      angleMax: 300,
      minVelocity: 120,
      maxVelocity: 260,
      gravity: 700,
      sizeMin: 4,
      sizeMax: 8,
      duration: 0.8,
      mixedShapes: false,
    });

    return () => {
      popAnim?.cancel();
      burst?.kill();
    };
  }, [addTick, reduced]);

  const handleAdd = useCallback(async () => {
    triggerHapticEffect('tap', 'light');
    setTotalMl((prev) => prev + glassMl);
    celebrateIfGoalReached(totalMl + glassMl);
    setAddTick((t) => t + 1);
    try {
      await addWaterEntry(glassMl, dateToShow);
    } catch {
      setTotalMl((prev) => Math.max(0, prev - glassMl));
    }
  }, [glassMl, totalMl, dateToShow, celebrateIfGoalReached]);

  const handleRemove = useCallback(async () => {
    if (totalMl <= 0) return;
    // Clamp removal to totalMl so raising glass size never writes a negative total.
    const delta = Math.min(glassMl, totalMl);
    setTotalMl((prev) => Math.max(0, prev - delta));
    try {
      await addWaterEntry(-delta, dateToShow);
    } catch {
      setTotalMl((prev) => prev + delta);
    }
  }, [glassMl, totalMl, dateToShow]);

  const handleQuickAdd = useCallback(
    async (amountMl: number) => {
      triggerHapticEffect('tap', 'light');
      setTotalMl((prev) => prev + amountMl);
      celebrateIfGoalReached(totalMl + amountMl);
      setAddTick((t) => t + 1);
      try {
        await addWaterEntry(amountMl, dateToShow);
      } catch {
        setTotalMl((prev) => Math.max(0, prev - amountMl));
      }
    },
    [totalMl, dateToShow, celebrateIfGoalReached]
  );

  return (
    <div
      role="region"
      aria-label="מעקב שתייה"
      className="magnetic-card glass-surface fs-accent-rail scrim-noise"
      style={{
        margin: '16px 0',
        padding: '14px 16px',
        border: '1px solid var(--color-border)',
        background: 'var(--fs-surface)',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
      }}
    >
      <Droplets size={20} style={{ color: 'var(--fs-accent)', flexShrink: 0 }} aria-hidden="true" />
      <div ref={sparkContainerRef} style={{ flex: 1, minWidth: 0, position: 'relative' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              fontWeight: 600,
              color: 'var(--fs-ink)',
            }}
          >
            {isToday ? 'מים היום' : 'מים'}
          </span>
          <span
            aria-label={`${glasses} מתוך ${goalGlasses} כוסות`}
            style={{ display: 'inline-flex', alignItems: 'baseline', gap: 4 }}
          >
            <span
              ref={countRef}
              className="kinetic-number"
              dir="ltr"
              aria-hidden="true"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 12,
                letterSpacing: '-0.01em',
                color: pct >= 100 ? 'var(--fs-accent-text)' : 'var(--fs-ink)',
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                display: 'inline-block',
              }}
            >
              {glasses}/{goalGlasses}
            </span>
            <span
              aria-hidden="true"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 11,
                color: 'var(--fs-muted)',
                fontWeight: 600,
              }}
            >
              כוסות
            </span>
          </span>
        </div>
        <div
          className="mt-2.5 brim-wave-track"
          role="progressbar"
          tabIndex={-1}
          aria-label="התקדמות שתיית מים"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          style={{ height: 14 }}
        >
          <div
            ref={fillRef}
            className="fs-progress-fill"
            style={{
              position: 'relative',
              height: '100%',
              width: '100%',
              overflow: 'hidden',
              borderRadius: 9999,
              transformOrigin: 'var(--progress-fill-origin-inline-start)',
              transform: `scaleX(${pct / 100})`,
              transition: reduced ? 'none' : fillTransition,
              background:
                pct >= 100
                  ? goalReachedColor
                  : 'linear-gradient(90deg, var(--fs-accent-2), var(--fs-accent))',
            }}
          >
            {pct > 0 && (
              <svg
                aria-hidden="true"
                className="brim-wave-svg"
                viewBox="0 0 200 14"
                preserveAspectRatio="none"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '200%',
                  height: '100%',
                  opacity: 0.28,
                  pointerEvents: 'none',
                }}
              >
                <path
                  d="M0 5 Q 25 0, 50 5 T 100 5 T 150 5 T 200 5 L 200 0 L 0 0 Z"
                  fill="#ffffff"
                />
              </svg>
            )}
          </div>
          {/* Glossy liquid-glass specular top reflection */}
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              insetInline: 4,
              top: 1.5,
              height: 3,
              borderRadius: 9999,
              background:
                'linear-gradient(90deg, transparent, rgba(255,255,255,0.45), transparent)',
              pointerEvents: 'none',
            }}
          />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
        <button
          type="button"
          onClick={handleRemove}
          disabled={totalMl <= 0}
          aria-label="הסרת כוס מים"
          className="icon-btn focus-ring"
          style={{
            width: 44,
            height: 44,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--fs-surface-2)',
            border: 'none',
            cursor: totalMl <= 0 ? 'not-allowed' : 'pointer',
            opacity: totalMl <= 0 ? 0.4 : 1,
          }}
        >
          <Minus size={16} style={{ color: 'var(--fs-ink)' }} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleAdd}
          aria-label={`הוספת כוס (${glassMl} מ״ל)`}
          className="icon-btn accent-glow focus-ring"
          style={{
            width: 44,
            height: 44,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--fs-accent)',
            border: 'none',
            cursor: 'pointer',
          }}
        >
          <Plus size={16} style={{ color: 'var(--color-ink-on-accent)' }} aria-hidden="true" />
        </button>
        {/* Quick-add pills. A quick-add equal to the glass size duplicates the
            + button (two controls, one intent), so it is filtered out. */}
        {QUICK_ADD_AMOUNTS_ML.filter((amount) => amount !== glassMl).map((amount) => (
          <button
            key={amount}
            type="button"
            onClick={() => handleQuickAdd(amount)}
            aria-label={`הוספת ${amount} מ״ל`}
            className="focus-ring"
            style={{
              padding: '0 10px',
              minWidth: 44,
              height: 44,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              background: 'var(--fs-accent)',
              border: 'none',
              cursor: 'pointer',
              borderRadius: 15,
              fontFamily: 'var(--font-body)',
              fontSize: '11px',
              fontWeight: 700,
              color: 'var(--color-ink-on-accent)',
            }}
          >
            <span dir="ltr" className="kinetic-number" style={{ fontFamily: 'var(--font-mono)' }}>
              +{amount}
            </span>
            <span style={{ fontSize: '10px', opacity: 0.9 }}>מ״ל</span>
          </button>
        ))}
      </div>
    </div>
  );
});
