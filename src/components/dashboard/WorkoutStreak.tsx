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
  const { current: currentStreak, best: bestStreak, activeToday } = useWorkoutStreak(sessions);
  const restDaysVersion = useRestDaysVersion();
  const reduced = useReducedMotion();
  const currentRef = useRef<HTMLSpanElement>(null);
  const bestRef = useRef<HTMLSpanElement>(null);

  const [lastSeen] = useState<number>(readLastSeenStreak);
  const shouldAnimate = currentStreak > lastSeen;
  const glowEnabled = shouldAnimate && !reduced;

  useEffect(() => {
    if (currentStreak <= 0) return;
    try {
      localStorage.setItem(LAST_SEEN_STREAK_KEY, String(currentStreak));
    } catch (err) {
      logger.app.warn('Failed to persist last-seen streak', err);
    }
  }, [currentStreak]);

  useCountUp(currentRef, currentStreak, {
    duration: DUR.base,
    pop: true,
    enabled: shouldAnimate,
  });
  useCountUp(bestRef, bestStreak, { duration: DUR.base, enabled: shouldAnimate });

  // Forgiving streak rescue: when current===0 && best>0, check whether marking
  // yesterday as a planned rest day via computeStreakWithRests rescues >= 2 days.
  const rescueState = useMemo(() => {
    const existingRests = restDaysVersion >= 0 ? getRestDays() : new Set<string>();
    const now = new Date();
    const todayKey = toRestDayKey(now);
    const todayIsRest = existingRests.has(todayKey);

    if (currentStreak > 0 || bestStreak <= 0) {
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

    if (completedDays.has(yesterdayKey) || existingRests.has(yesterdayKey)) {
      return { canRescue: false, rescuedStreak: 0, yesterdayKey, todayKey, todayIsRest };
    }

    const withYesterdayRest = new Set([...existingRests, yesterdayKey]);
    const { currentStreak: rescued } = computeStreakWithRests(
      completedDays,
      withYesterdayRest,
      now
    );

    return {
      canRescue: rescued >= 2,
      rescuedStreak: rescued,
      yesterdayKey,
      todayKey,
      todayIsRest,
    };
  }, [sessions, currentStreak, bestStreak, restDaysVersion]);

  const handleRescueYesterday = () => {
    if (!rescueState.yesterdayKey) return;
    addRestDay(rescueState.yesterdayKey);
    showToast('אתמול סומן כיום התאוששות, הרצף נשמר', { variant: 'info', duration: 3000 });
  };

  const handleMarkTodayRest = () => {
    addRestDay(rescueState.todayKey);
    showToast('היום סומן כיום התאוששות, הרצף נשמר', { variant: 'info', duration: 3000 });
  };

  if (currentStreak === 0) {
    if (!rescueState.canRescue) return null;

    return (
      <output
        aria-label={`שמירה על רצף של ${rescueState.rescuedStreak} ימים עם יום התאוששות`}
        className={`${DASHBOARD_SURFACE_CARD} db-streak-card`}
      >
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="db-streak-orb db-streak-orb--sm">
            <ShieldCheck size={18} strokeWidth={2} />
          </span>
          <p className="db-streak-rescue-text">
            התאוששות היא חלק מהדרך: רצף של{' '}
            <span dir="ltr" className="kinetic-number" style={{ color: 'var(--fs-accent-text)' }}>
              {rescueState.rescuedStreak}
            </span>{' '}
            ימים עדיין נשמר.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRescueYesterday}
          className={`db-streak-rescue-btn inline-flex items-center justify-center gap-2 w-full rounded-full focus-ring ${TACTILE_PRESS}`}
        >
          <CalendarCheck
            size={15}
            aria-hidden="true"
            className="shrink-0"
            style={{ color: 'var(--fs-accent-text)' }}
          />
          שמרו על הרצף · סימון אתמול כהתאוששות
        </button>
      </output>
    );
  }

  const showTodayRestAction = recommendation === 'rest' && !activeToday && !rescueState.todayIsRest;

  return (
    <output
      aria-label={`רצף אימונים: ${currentStreak} ימים`}
      className={`${DASHBOARD_SURFACE_CARD} db-streak-card`}
    >
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="db-streak-orb">
          <Flame size={19} strokeWidth={2} />
        </span>

        <span className="font-medium inline-flex items-baseline gap-1.5 min-w-0">
          <m.span
            // Replays the one-shot glow pass only when a new streak is earned.
            key={`${currentStreak}-${glowEnabled ? 'glow' : 'still'}`}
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
            className="inline-block"
          >
            <span ref={currentRef} className="kinetic-number db-streak-number" dir="ltr">
              {currentStreak}
            </span>
          </m.span>
          <span className="db-streak-unit">{currentStreak === 1 ? 'יום ברצף' : 'ימים ברצף'}</span>
        </span>

        {activeToday ? (
          <span aria-label="אימון הושלם היום" className="db-streak-today-pill">
            <span aria-hidden="true" className="db-streak-today-dot" />
            היום
          </span>
        ) : rescueState.todayIsRest ? (
          <span aria-label="היום מסומן כיום התאוששות" className="db-streak-rest-pill">
            <ShieldCheck
              size={12}
              aria-hidden="true"
              className="shrink-0"
              style={{ color: 'var(--fs-accent-text)' }}
            />
            יום התאוששות
          </span>
        ) : null}

        {bestStreak > currentStreak && (
          <span className="db-streak-best">
            שיא{' '}
            <span
              ref={bestRef}
              className="kinetic-number font-bold"
              dir="ltr"
              style={{ color: 'var(--fs-ink)' }}
            >
              {bestStreak}
            </span>
          </span>
        )}
      </div>

      {showTodayRestAction && (
        <button
          type="button"
          onClick={handleMarkTodayRest}
          className={`db-streak-rest-btn inline-flex items-center justify-center gap-2 w-full rounded-full focus-ring ${TACTILE_PRESS}`}
        >
          <CalendarCheck
            size={15}
            aria-hidden="true"
            className="shrink-0"
            style={{ color: 'var(--fs-accent-text)' }}
          />
          סימון היום כיום התאוששות
        </button>
      )}
    </output>
  );
});

export default WorkoutStreak;
