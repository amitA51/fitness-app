import { useCountUp } from '@/hooks/useCountUp';
import { fireSparks } from '@/lib/gsapSparks';
import { DUR } from '@/lib/motionTokens';
import { levelFromXp } from '@/utils/workoutLevels';
import { awardSessionXp, getTotalXp, isSessionCounted } from '@/utils/xpStore';
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HABIT_HAPTIC_PATTERNS } from '../../../hooks/useHaptics';
import { triggerHapticEffect, vibratePattern } from '../../../utils/haptics';

const HEADLINE_DELAY = 0.15;
const SPARKS_DELAY = 1.0;

export interface UseSummaryCelebrationOptions {
  isOpen: boolean;
  sessionId: string | undefined;
  xp: number;
  prsCount: number;
  isFirstSession: boolean;
  streakMilestone: number | null;
  reduced: boolean;
  mastheadRef: React.RefObject<HTMLDivElement | null>;
  headlineRef: React.RefObject<HTMLSpanElement | null>;
}

export interface SummaryCelebrationResult {
  level: number;
  intoLevel: number;
  levelSpan: number;
  isPrCelebration: boolean;
}

/**
 * Orchestrates post-workout XP persistence, level derivation, PR headline count-up,
 * celebration haptics, and masthead spark burst for WorkoutSummary.
 */
export function useSummaryCelebration({
  isOpen,
  sessionId,
  xp,
  prsCount,
  isFirstSession,
  streakMilestone,
  reduced,
  mastheadRef,
  headlineRef,
}: UseSummaryCelebrationOptions): SummaryCelebrationResult {
  // Snapshot pre-award XP once at mount, derive cumulative XP inline during render,
  // and persist idempotently in the effect (no setState-in-effect derivation).
  const [xpBaseline] = useState(() => ({
    total: getTotalXp(),
    alreadyCounted: isSessionCounted(sessionId),
  }));

  useEffect(() => {
    if (xp > 0) {
      awardSessionXp(xp, sessionId);
    }
  }, [xp, sessionId]);

  const xpTotal = xpBaseline.alreadyCounted ? xpBaseline.total : xpBaseline.total + xp;
  const { level, intoLevel, levelSpan } = useMemo(() => levelFromXp(xpTotal), [xpTotal]);

  useCountUp(headlineRef, prsCount, {
    delay: HEADLINE_DELAY,
    duration: DUR.slow,
    pop: true,
    enabled: isOpen && prsCount > 0,
  });

  const hapticsFiredRef = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      hapticsFiredRef.current = false;
      return;
    }
    if (hapticsFiredRef.current) return;
    const hasCelebration = prsCount > 0 || isFirstSession || streakMilestone !== null;
    if (!hasCelebration) return;
    hapticsFiredRef.current = true;
    if (streakMilestone !== null) {
      vibratePattern([...HABIT_HAPTIC_PATTERNS.streakMilestone]);
    } else {
      triggerHapticEffect('success', 'medium');
    }
  }, [isOpen, prsCount, isFirstSession, streakMilestone]);

  const isPrCelebration = prsCount > 0;
  const hasCelebration = isPrCelebration || isFirstSession || streakMilestone !== null;

  useEffect(() => {
    if (reduced || !isOpen || !hasCelebration) return;
    const cont = mastheadRef.current;
    if (!cont) return;
    const head = headlineRef.current;
    let originX = cont.clientWidth / 2;
    let originY = cont.clientHeight / 2;
    if (head) {
      const cr = cont.getBoundingClientRect();
      const hr = head.getBoundingClientRect();
      originX = hr.left - cr.left + hr.width / 2;
      originY = hr.top - cr.top + hr.height / 2;
    }
    let prColors: string[] | undefined;
    if (isPrCelebration) {
      const computed = getComputedStyle(cont);
      const signal = computed.getPropertyValue('--fs-signal').trim();
      const lightInk = computed.getPropertyValue('--color-ink-on-dark').trim();
      const accent = computed.getPropertyValue('--fs-accent').trim();
      if (signal) prColors = [signal, lightInk || accent || signal, signal];
    }
    let burst: ReturnType<typeof fireSparks> = null;
    const timer = window.setTimeout(() => {
      burst = fireSparks(cont, {
        count: 18,
        ...(prColors ? { colors: prColors } : {}),
        originX,
        originY,
        angleMin: 240,
        angleMax: 300,
        minVelocity: 220,
        maxVelocity: 420,
        gravity: 700,
        duration: 1.1,
      });
    }, SPARKS_DELAY * 1000);
    return () => {
      window.clearTimeout(timer);
      burst?.kill();
    };
  }, [isOpen, hasCelebration, isPrCelebration, reduced, mastheadRef, headlineRef]);

  return { level, intoLevel, levelSpan, isPrCelebration };
}
