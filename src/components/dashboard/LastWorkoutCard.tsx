// ============================================================================
// LastWorkoutCard — "what did I last do", one tap from its full detail or a
// 1-tap repeat straight into ActiveWorkout (strength sessions).
// ============================================================================
// Root is a semantic `<article>` holding two sibling interactive targets (NO
// nested interactive elements): the detail `<Link>` and, for strength workouts,
// a tactile 44px+ "שוב" repeat button that reuses WorkoutDetail's hidden
// scratch-template contract. Lime --fs-signal appears ONLY on the PR chip.

import { Activity, ChevronLeft, Dumbbell, RotateCcw, Trophy } from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { WorkoutTemplate } from '../../types';
import { UNIT_KM, formatKm } from '../../utils/cardio/format';
import { formatThousandsDecimal } from '../../utils/formatThousands';
import { triggerHapticEffect } from '../../utils/haptics';
import { logger } from '../../utils/logger';
import { prefetchRoute } from '../../utils/routePrefetch';
import { formatDuration } from '../../utils/workoutFormatters';
import { showToast } from '../ui/GlobalToast';
import type { LastWorkoutRecap } from './homeStats';
import { DASHBOARD_SURFACE_CARD, TACTILE_PRESS } from './surfaceStyles';

interface LastWorkoutCardProps {
  recap: LastWorkoutRecap;
}

const REPEAT_BTN_CLASS =
  'shrink-0 min-w-[68px] min-h-[44px] px-3.5 py-3 rounded-[var(--radius-2xl)] ' +
  'flex flex-col items-center justify-center gap-1 cursor-pointer select-none ' +
  'border border-[color-mix(in_srgb,var(--fs-accent)_34%,var(--color-border))] ' +
  'bg-[color-mix(in_srgb,var(--fs-accent)_10%,var(--fs-surface))] ' +
  'text-[var(--fs-accent-text)] shadow-[var(--shadow-card)] ' +
  'hover:bg-[color-mix(in_srgb,var(--fs-accent)_16%,var(--fs-surface))] ' +
  'hover:border-[color-mix(in_srgb,var(--fs-accent)_52%,var(--color-border))] ' +
  'disabled:opacity-60 disabled:cursor-wait ' +
  '[html.high-contrast_&]:bg-[var(--fs-surface)] [html.high-contrast_&]:border-2 ' +
  '[html.high-contrast_&]:border-[var(--fs-accent)] [html.high-contrast_&]:shadow-none ' +
  '[html.a11y-contrast-high_&]:bg-[var(--fs-surface)] [html.a11y-contrast-high_&]:border-2 ' +
  '[html.a11y-contrast-high_&]:border-[var(--fs-accent)] [html.a11y-contrast-high_&]:shadow-none ' +
  '[html.reduce-motion_&]:transition-none [html.a11y-reduce-motion_&]:transition-none ' +
  '[html.reduce-motion_&]:active:scale-100 [html.a11y-reduce-motion_&]:active:scale-100';

export const LastWorkoutCard = memo(function LastWorkoutCard({ recap }: LastWorkoutCardProps) {
  const navigate = useNavigate();
  const [isRepeating, setIsRepeating] = useState(false);
  const mountedRef = useRef(true);
  const isCardioOnly = recap.distanceKm > 0 && recap.volume === 0;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handlePrefetchDetail = useCallback(() => {
    prefetchRoute('/detail');
  }, []);

  const handlePrefetchWorkout = useCallback(() => {
    prefetchRoute('/workout');
  }, []);

  const handleRepeat = useCallback(async () => {
    if (isRepeating) return;
    setIsRepeating(true);
    try {
      const [
        { getWorkoutSession },
        { STORES, dbPut },
        { REPEAT_WORKOUT_TEMPLATE_ID, buildTemplatePayloadFromSession },
      ] = await Promise.all([
        import('../../services/sessionDb'),
        import('../../services/indexedDBCore'),
        import('../../pages/workout-detail/helpers'),
      ]);

      const session = await getWorkoutSession(recap.id);
      if (!session || session.exercises.length === 0) {
        showToast('לא הצלחנו לפתוח את האימון. נסו שוב.', { variant: 'error' });
        return;
      }

      const now = new Date().toISOString();
      const scratchTemplate: WorkoutTemplate = {
        ...buildTemplatePayloadFromSession(session, recap.name),
        id: REPEAT_WORKOUT_TEMPLATE_ID,
        createdAt: now,
        updatedAt: now,
        isProgramHidden: true,
      };
      await dbPut(STORES.WORKOUT_TEMPLATES, scratchTemplate);
      triggerHapticEffect('success');
      navigate(`/workout/${REPEAT_WORKOUT_TEMPLATE_ID}`);
    } catch (err: unknown) {
      logger.workout.error('Error repeating last workout from dashboard', err);
      showToast('לא הצלחנו לפתוח את האימון. נסו שוב.', { variant: 'error' });
    } finally {
      if (mountedRef.current) {
        setIsRepeating(false);
      }
    }
  }, [isRepeating, navigate, recap.id, recap.name]);

  return (
    <article className="db-last-workout-wrap flex items-stretch gap-2">
      <Link
        to={`/detail/${recap.id}`}
        onMouseEnter={handlePrefetchDetail}
        onTouchStart={handlePrefetchDetail}
        onFocus={handlePrefetchDetail}
        className={`${DASHBOARD_SURFACE_CARD} db-last-workout-link magnetic-card focus-ring ${TACTILE_PRESS} flex-1 min-w-0`}
        aria-label={`האימון האחרון: ${recap.name}, ${recap.dateLabel}`}
      >
        <span aria-hidden="true" className="db-last-workout-orb">
          {isCardioOnly ? (
            <Activity size={18} strokeWidth={2} />
          ) : (
            <Dumbbell size={18} strokeWidth={2} />
          )}
        </span>

        <span className="min-w-0 flex-1 grid gap-1">
          <span className="db-last-workout-kicker">האימון האחרון · {recap.dateLabel}</span>

          <span className="db-last-workout-name">
            <bdi>{recap.name}</bdi>
          </span>

          <span className="db-last-workout-stats">
            {recap.durationSec > 0 && (
              <span className="db-last-workout-stat">{formatDuration(recap.durationSec)}</span>
            )}
            {recap.durationSec > 0 && recap.volume > 0 && (
              <span aria-hidden="true" className="db-last-workout-stat">
                ·
              </span>
            )}
            {recap.volume > 0 && (
              <span className="db-last-workout-stat">
                <span dir="ltr" className="kinetic-number db-last-workout-stat-strong">
                  {formatThousandsDecimal(Math.round(recap.volume))}
                </span>{' '}
                ק״ג
              </span>
            )}
            {recap.distanceKm > 0 && (
              <span className="db-last-workout-stat">
                {(recap.durationSec > 0 || recap.volume > 0) && (
                  <span aria-hidden="true" className="me-2">
                    ·
                  </span>
                )}
                <span dir="ltr" className="kinetic-number db-last-workout-stat-strong">
                  {formatKm(recap.distanceKm)}
                </span>{' '}
                {UNIT_KM}
              </span>
            )}
            {recap.prCount > 0 && (
              <span
                className="inline-flex items-center gap-1 db-last-workout-pr-pill"
                style={{
                  background: 'var(--fs-signal)',
                  color: 'var(--color-on-mustard)',
                }}
              >
                <Trophy size={12} strokeWidth={2.3} aria-hidden="true" />
                {recap.prCount === 1 ? (
                  'שיא חדש'
                ) : (
                  <>
                    <span dir="ltr" className="kinetic-number">
                      {recap.prCount}
                    </span>{' '}
                    שיאים חדשים
                  </>
                )}
              </span>
            )}
          </span>
        </span>

        <ChevronLeft
          size={18}
          aria-hidden="true"
          className="ltr:rotate-180 shrink-0"
          style={{ color: 'var(--fs-muted)' }}
        />
      </Link>

      {!isCardioOnly && (
        <button
          type="button"
          onClick={handleRepeat}
          onMouseEnter={handlePrefetchWorkout}
          onTouchStart={handlePrefetchWorkout}
          onFocus={handlePrefetchWorkout}
          disabled={isRepeating}
          aria-busy={isRepeating}
          aria-label={`חזרה על האימון ${recap.name}`}
          className={`${REPEAT_BTN_CLASS} focus-ring ${TACTILE_PRESS}`}
        >
          <RotateCcw
            size={18}
            strokeWidth={2.2}
            aria-hidden="true"
            className={
              isRepeating
                ? 'animate-spin motion-reduce:animate-none [html.reduce-motion_&]:animate-none [html.a11y-reduce-motion_&]:animate-none'
                : undefined
            }
          />
          <span className="text-xs font-bold leading-none">שוב</span>
        </button>
      )}
    </article>
  );
});

export default LastWorkoutCard;
