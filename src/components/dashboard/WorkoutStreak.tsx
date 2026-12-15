import { m } from 'framer-motion';
import { CalendarCheck, Flame, ShieldCheck } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useCountUp } from '../../hooks/useCountUp';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useWorkoutStreak } from '../../hooks/useWorkoutStreak';
import { DUR, FRAMER_EASE } from '../../lib/motionTokens';
import type { TrainingLoadRecommendation } from '../../services/trainingLoadService';
import type { WorkoutSession } from '../../types';
import { logger } from '../../utils/logger';
import {
  addRestDay,
  computeStreakWithRests,
  getRestDays,
  isRestDay,
  toRestDayKey,
  useRestDaysVersion,
} from '../../utils/restDays';
import { showToast } from '../ui/GlobalToast';
import { DASHBOARD_SURFACE_CARD, TACTILE_PRESS } from './surfaceStyles';

interface WorkoutStreakProps {
  sessions: WorkoutSession[];
  /** Optional deterministic load recommendation; surfaces a rest-day action when 'rest'. */
  recommendation?: TrainingLoadRecommendation;
}

const LAST_SEEN_STREAK_KEY = 'fitness_last_seen_streak';
const NO_GLOW = 'drop-shadow(0 0 0 transparent)';

const readLastSeenStreak = (): number => {
  try {
    const raw = localStorage.getItem(LAST_SEEN_STREAK_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  } catch (err) {
    logger.app.warn('Failed to read last-seen streak', err);
    return 0;
  }
};

export const WorkoutStreak = memo(function WorkoutStreak({
  sessions,
  recommendation,
}: WorkoutStreakProps) {
  const streak = useWorkoutStreak(sessions);
  const restDaysVersion = useRestDaysVersion();
  const reduced = useReducedMotion();
  const currentRef = useRef<HTMLSpanElement>(null);
  const bestRef = useRef<HTMLSpanElement>(null);

  const [lastSeen] = useState<number>(readLastSeenStreak);
  const shouldAnimate = streak.current > lastSeen;
  const glowEnabled = shouldAnimate && !reduced;

  useEffect(() => {
    if (streak.current <= 0) return;
    try {
      localStorage.setItem(LAST_SEEN_STREAK_KEY, String(streak.current));
    } catch (err) {
      logger.app.warn('Failed to persist last-seen streak', err);
    }
  }, [streak.current]);

  useCountUp(currentRef, streak.current, {
    duration: DUR.base,
    pop: true,
    enabled: shouldAnimate,
  });
  useCountUp(bestRef, streak.best, { duration: DUR.base, enabled: shouldAnimate });

  // Forgiving streak rescue: when current===0 && best>0, check whether marking
  // yesterday as a planned rest day via computeStreakWithRests rescues >= 2 days.
  // biome-ignore lint/correctness/useExhaustiveDependencies: restDaysVersion forces recompute when the rest-day ledger changes
  const rescueState = useMemo(() => {
    const now = new Date();
    const todayKey = toRestDayKey(now);
    const todayIsRest = isRestDay(todayKey);

    if (streak.current > 0 || streak.best <= 0) {
      return {
        canRescue: false,
        rescuedStreak: 0,
        yesterdayKey: '',
        todayKey,
        todayIsRest,
      };
    }

    const completedDays = new Set<string>();
    for (const s of sessions) {
      if (s.status !== 'completed') continue;
      const d = new Date(s.startTime);
      if (!Number.isNaN(d.getTime())) completedDays.add(toRestDayKey(d));
    }

    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = toRestDayKey(yesterday);

    const existingRests = getRestDays();
    if (completedDays.has(yesterdayKey) || existingRests.has(yesterdayKey)) {
      return { canRescue: false, rescuedStreak: 0, yesterdayKey, todayKey, todayIsRest };
    }

    const withYesterdayRest = new Set([...existingRests, yesterdayKey]);
    const { currentStreak } = computeStreakWithRests(completedDays, withYesterdayRest, now);

    return {
      canRescue: currentStreak >= 2,
      rescuedStreak: currentStreak,
      yesterdayKey,
      todayKey,
      todayIsRest,
    };
  }, [sessions, streak.current, streak.best, restDaysVersion]);

  const handleRescueYesterday = () => {
    if (!rescueState.yesterdayKey) return;
    addRestDay(rescueState.yesterdayKey);
    showToast('אתמול סומן כיום מנוחה — הרצף נשמר', { variant: 'info', duration: 3000 });
  };

  const handleMarkTodayRest = () => {
    addRestDay(rescueState.todayKey);
    showToast('היום סומן כיום מנוחה — הרצף נשמר', { variant: 'info', duration: 3000 });
  };

  if (streak.current === 0) {
    if (!rescueState.canRescue) return null;

    return (
      <div
        role="status"
        aria-label={`אפשר לשמור על רצף של ${rescueState.rescuedStreak} ימים`}
        className={DASHBOARD_SURFACE_CARD}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          padding: '16px 18px',
          color: 'var(--fs-ink)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 36,
              height: 36,
              borderRadius: 9999,
              background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface-2))',
              color: 'var(--fs-accent-text)',
              flexShrink: 0,
            }}
          >
            <ShieldCheck size={18} strokeWidth={2} />
          </span>
          <p
            style={{
              margin: 0,
              fontFamily: 'var(--font-body)',
              fontSize: 13.5,
              fontWeight: 600,
              color: 'var(--fs-ink)',
              lineHeight: 1.4,
            }}
          >
            יום מנוחה אתמול? רצף של{' '}
            <span dir="ltr" className="kinetic-number" style={{ color: 'var(--fs-accent-text)' }}>
              {rescueState.rescuedStreak}
            </span>{' '}
            ימים עדיין פתוח.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRescueYesterday}
          className={`inline-flex items-center justify-center gap-2 w-full rounded-full focus-ring ${TACTILE_PRESS}`}
          style={{
            minHeight: 44,
            padding: '10px 16px',
            background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))',
            border: '1px solid color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))',
            color: 'var(--fs-heading)',
            fontFamily: 'var(--font-body)',
            fontSize: 13.5,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <CalendarCheck
            size={15}
            aria-hidden="true"
            style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
          />
          שמרו על הרצף · סימון אתמול כיום מנוחה
        </button>
      </div>
    );
  }

  const showTodayRestAction =
    recommendation === 'rest' && !streak.activeToday && !rescueState.todayIsRest;

  return (
    <div
      role="status"
      aria-label={`רצף אימונים: ${streak.current} ימים`}
      className={DASHBOARD_SURFACE_CARD}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: '16px 18px',
        color: 'var(--fs-ink)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 40,
            height: 40,
            borderRadius: 9999,
            background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface-2))',
            color: 'var(--fs-accent-text)',
            flexShrink: 0,
          }}
        >
          <Flame size={19} strokeWidth={2} />
        </span>

        <span
          style={{
            fontWeight: 500,
            display: 'inline-flex',
            alignItems: 'baseline',
            gap: 6,
            minWidth: 0,
          }}
        >
          <m.span
            // The former GSAP tween started after the 0.6s count, glowed for one
            // DUR.base pass, then yoyoed out for another. This key intentionally
            // replays that same one-shot only when a new streak is earned.
            key={`${streak.current}-${glowEnabled ? 'glow' : 'still'}`}
            initial={glowEnabled ? { filter: NO_GLOW } : false}
            animate={
              glowEnabled
                ? {
                    filter: [
                      NO_GLOW,
                      'drop-shadow(0 0 10px color-mix(in srgb, var(--fs-accent) 70%, transparent))',
                      NO_GLOW,
                    ],
                  }
                : { filter: NO_GLOW }
            }
            transition={
              glowEnabled
                ? {
                    duration: DUR.base * 2,
                    delay: DUR.base,
                    ease: FRAMER_EASE.out,
                    times: [0, 0.5, 1],
                  }
                : { duration: 0 }
            }
            style={{ display: 'inline-block' }}
          >
            <span
              ref={currentRef}
              className="kinetic-number"
              dir="ltr"
              style={{
                display: 'inline-block',
                fontFamily: 'var(--font-display)',
                fontSize: 'clamp(24px, 5.5vw, 28px)',
                fontWeight: 700,
                lineHeight: 1,
                letterSpacing: '-0.02em',
                color: 'var(--fs-accent-text)',
              }}
            >
              {streak.current}
            </span>
          </m.span>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 15,
              fontWeight: 600,
              color: 'var(--fs-ink)',
            }}
          >
            {streak.current === 1 ? 'יום ברצף' : 'ימים ברצף'}
          </span>
        </span>

        {streak.activeToday && (
          <span
            aria-label="פעיל היום"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '3px 9px',
              borderRadius: 9999,
              background: 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 28%, transparent)',
              color: 'var(--fs-accent-text)',
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              fontWeight: 600,
              lineHeight: 1.2,
              flexShrink: 0,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                display: 'inline-block',
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: 'var(--fs-accent)',
              }}
            />
            היום
          </span>
        )}

        {streak.best > streak.current && (
          <span
            style={{
              marginInlineStart: 'auto',
              color: 'var(--fs-muted)',
              fontSize: 13,
              fontFamily: 'var(--font-body)',
              flexShrink: 0,
              whiteSpace: 'nowrap',
            }}
          >
            שיא{' '}
            <span
              ref={bestRef}
              className="kinetic-number"
              dir="ltr"
              style={{ fontWeight: 700, color: 'var(--fs-ink)' }}
            >
              {streak.best}
            </span>
          </span>
        )}
      </div>

      {showTodayRestAction && (
        <button
          type="button"
          onClick={handleMarkTodayRest}
          className={`inline-flex items-center justify-center gap-2 w-full rounded-full focus-ring ${TACTILE_PRESS}`}
          style={{
            minHeight: 44,
            padding: '10px 14px',
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
            color: 'var(--fs-ink)',
            fontFamily: 'var(--font-body)',
            fontSize: 13.5,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <CalendarCheck
            size={15}
            aria-hidden="true"
            style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
          />
          סימון היום כיום מנוחה
        </button>
      )}
    </div>
  );
});

export default WorkoutStreak;
