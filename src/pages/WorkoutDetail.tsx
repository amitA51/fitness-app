/**
 * Workout Detail Page — Displays a completed workout session in detail.
 * Shows exercises, sets, reps, weights, comparison, rich PNG share card,
 * 1-tap Repeat Workout, Save as Template, and clipboard summary copy.
 *
 * Data loading lives in ./workout-detail/useWorkoutDetail; action handlers live
 * in ./workout-detail/useWorkoutDetailActions; presentational slices and pure
 * helpers live under ./workout-detail/.
 */

import { m } from 'framer-motion';
import { BarChart2, Clock, Dumbbell, TrendingUp } from 'lucide-react';
import { Suspense, lazy, useCallback, useMemo } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { WorkoutComparison } from '../components/fitness/WorkoutComparison';
import EmptyState from '../components/ui/EmptyState';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { isCardioSession } from '../utils/cardio/session';
import { formatDuration, formatVolume } from '../utils/dateUtils';
import { HE_NOUNS, pluralizeHe } from '../utils/pluralizeHe';
import { computeSessionStats } from '../utils/workoutMath';
import { type WorkoutShareStats, canNativeShareCard } from '../utils/workoutShareCard';
import { DebriefErrorBoundary } from './workout-detail/DebriefErrorBoundary';
import { DetailSkeleton } from './workout-detail/DetailSkeleton';
import { ExerciseCard } from './workout-detail/ExerciseCard';
import { MuscleBreakdown } from './workout-detail/MuscleBreakdown';
import { StatItem } from './workout-detail/StatItem';
import { WorkoutActionDock } from './workout-detail/WorkoutActionDock';
import { WorkoutDetailHeader } from './workout-detail/WorkoutDetailHeader';
import { WorkoutInsightCard } from './workout-detail/WorkoutInsightCard';
import { WorkoutMetaCard } from './workout-detail/WorkoutMetaCard';
import {
  GOAL_TYPE_LABELS,
  REPEAT_WORKOUT_TEMPLATE_ID,
  deriveHeaviestLift,
  deriveSessionMuscleKeys,
  deriveWorkoutTitle,
} from './workout-detail/helpers';
import { useWorkoutDetail } from './workout-detail/useWorkoutDetail';
import { useWorkoutDetailActions } from './workout-detail/useWorkoutDetailActions';
import './workout-detail/workoutDetail.css';

export { REPEAT_WORKOUT_TEMPLATE_ID };

const CardioDetail = lazy(() => import('./cardio/CardioDetail'));
const WorkoutDebriefCard = lazy(() =>
  import('../components/ai/WorkoutDebriefCard').then((mod) => ({
    default: mod.WorkoutDebriefCard ?? mod.default,
  }))
);

const STAT_CLOCK_ICON = <Clock size={14} aria-hidden="true" />;
const STAT_DUMBBELL_ICON = <Dumbbell size={14} aria-hidden="true" />;
const STAT_TREND_ICON = <TrendingUp size={14} aria-hidden="true" />;

export default function WorkoutDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const justSaved = !!(location.state as { justSaved?: boolean } | null)?.justSaved;
  const reduceMotion = useReducedMotion() ?? false;

  const { session, previousSession, loading, error } = useWorkoutDetail(id);

  // Exclude warmups from displayed set/rep/best-set tallies to match live summary & runner.
  const sessionStats = useMemo(
    () =>
      session
        ? computeSessionStats(session, { excludeWarmup: true })
        : { totalVolume: 0, totalSets: 0, totalReps: 0, exerciseCount: 0, exerciseStats: [] },
    [session]
  );

  const workoutTitle = useMemo(
    () => (session ? deriveWorkoutTitle(session) : 'אימון כוח'),
    [session]
  );

  const shareStats = useMemo<WorkoutShareStats | null>(() => {
    if (!session) return null;
    return {
      totalVolume: session.totalVolume,
      totalSets: sessionStats.totalSets,
      durationSec: session.duration,
      prsCount: 0,
      title: workoutTitle,
      exerciseCount: session.exercises.length,
      topLift: deriveHeaviestLift(sessionStats.exerciseStats),
      muscles: deriveSessionMuscleKeys(session),
      date: session.date || session.startTime,
    };
  }, [session, sessionStats, workoutTitle]);

  const actions = useWorkoutDetailActions({
    session,
    workoutTitle,
    shareStats,
    navigate,
  });

  // Back returns to where the user came from — pop in-app history when available,
  // otherwise fall back to home (mirrors CoachPage).
  const goBack = useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (idx && idx > 0) navigate(-1);
    else navigate('/');
  }, [navigate]);

  if (loading) {
    return <DetailSkeleton />;
  }

  if (error || !session) {
    return (
      <div className="min-h-screen min-h-[100dvh] wd-error-shell" dir="rtl">
        <EmptyState
          illustration="error"
          title={error || 'האימון לא נמצא'}
          description="לא ניתן לטעון את פרטי האימון"
          action={{ label: 'חזרה לבית', onClick: () => navigate('/') }}
        />
      </div>
    );
  }

  // A run / ride / swim has its own screen: distance, pace, splits, route.
  if (isCardioSession(session)) {
    return (
      <Suspense fallback={<DetailSkeleton />}>
        <CardioDetail session={session} justSaved={justSaved} onBack={goBack} />
      </Suspense>
    );
  }

  const { totalSets, totalReps } = sessionStats;
  const hasExercises = session.exercises.length > 0;
  const nativeCardShare = canNativeShareCard();
  const goalLabel = session.goalType ? (GOAL_TYPE_LABELS[session.goalType] ?? 'תחזוקה') : null;

  return (
    // The wash stays FULL-BLEED; the cap belongs on `.page-shell` below.
    // Sticky glass header stays on the full-bleed layer outside `.page-shell`.
    <div className="ambient-mesh ambient-mesh-soft min-h-screen min-h-[100dvh] wd-page" dir="rtl">
      <WorkoutDetailHeader
        workoutTitle={workoutTitle}
        hasExercises={hasExercises}
        dateSource={session.date || session.startTime}
        rating={session.rating}
        onBack={goBack}
      />

      <div className="page-shell page-shell--wide pt-4">
        <div className="lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
          {/* Summary & analytics column (inline-start, sticky on desktop) */}
          <div className="lg:col-span-5 lg:sticky lg:top-20 min-w-0 space-y-4">
            {/* Stats Grid — 3 balanced KPI tiles */}
            <m.div
              initial={reduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduceMotion ? { duration: 0 } : { duration: 0.22 }}
              className="grid grid-cols-3 gap-2.5 sm:gap-3"
            >
              <StatItem
                icon={STAT_CLOCK_ICON}
                label="משך האימון"
                value={formatDuration(session.duration)}
              />
              <StatItem
                icon={STAT_DUMBBELL_ICON}
                label="נפח כולל"
                value={`${formatVolume(session.totalVolume)} ק״ג`}
              />
              <StatItem
                icon={STAT_TREND_ICON}
                label="סטים"
                value={totalSets.toString()}
                subValue={`${totalReps} חזרות`}
              />
            </m.div>

            {/* Action Dock: Repeat, Save as Template, Share Card, Copy Text */}
            <WorkoutActionDock
              hasExercises={hasExercises}
              shareMode={nativeCardShare ? 'native' : 'download'}
              actionState={{
                isRepeating: actions.isRepeating,
                isSavingTemplate: actions.isSavingTemplate,
                templateSaved: actions.templateSaved,
                isSharingCard: actions.isSharingCard,
                copiedSummary: actions.copiedSummary,
              }}
              reduceMotion={reduceMotion}
              onRepeat={actions.repeatWorkout}
              onSaveTemplate={actions.saveAsTemplate}
              onShareCard={actions.shareCard}
              onCopySummary={actions.copySummary}
            />

            {/* Time & Goal Metadata */}
            <WorkoutMetaCard
              startTime={session.startTime}
              endTime={session.endTime}
              goalLabel={goalLabel}
              reduceMotion={reduceMotion}
            />

            {/* Muscle Breakdown */}
            <MuscleBreakdown exercises={session.exercises} reduceMotion={reduceMotion} />

            {/* Comparison with Previous */}
            <div>
              <WorkoutComparison current={session} previous={previousSession} />
            </div>

            {/* AI Post-Workout Debrief Card */}
            <DebriefErrorBoundary>
              <Suspense fallback={null}>
                <WorkoutDebriefCard session={session} previousSession={previousSession} />
              </Suspense>
            </DebriefErrorBoundary>

            {/* Next-time insight & Notes */}
            <WorkoutInsightCard
              session={session}
              previousSession={previousSession}
              reduceMotion={reduceMotion}
            />
          </div>

          {/* Exercises Section (inline-end main feed on desktop) */}
          <div className="mt-6 lg:mt-0 mb-6 lg:col-span-7 min-w-0">
            <div className="wd-exercises-head">
              <h2 className="wd-exercises-title">
                <BarChart2 size={17} aria-hidden="true" className="wd-icon-accent" />
                <span>
                  תרגילים (
                  <span dir="ltr" className="kinetic-number">
                    {session.exercises.length}
                  </span>
                  )
                </span>
              </h2>
              <span className="wd-exercises-badge">{pluralizeHe(totalSets, HE_NOUNS.set)}</span>
            </div>

            <div className="space-y-3">
              {session.exercises.map((exercise, index) => (
                <ExerciseCard
                  key={exercise.id || `exercise-${exercise.order}-${index}`}
                  exercise={exercise}
                  index={index}
                  reduceMotion={reduceMotion}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
