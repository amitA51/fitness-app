/**
 * Workout Detail Page - Displays a completed workout session in detail
 * Shows all exercises, sets, reps, weights, comparison, rich PNG share card,
 * 1-tap Repeat Workout, Save as Template, and clipboard summary copy.
 *
 * Data loading lives in useWorkoutDetail; presentational pieces and the
 * previous-session/share helpers live under ./workout-detail. Set/volume/rep
 * math is delegated to the canonical workoutMath SSOT.
 */

import { m } from 'framer-motion';
import {
  BarChart2,
  BookmarkPlus,
  Check,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Dumbbell,
  RotateCcw,
  Share2,
  Sparkles,
  Star,
  Target,
  TrendingUp,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { WorkoutDebriefCard } from '../components/ai/WorkoutDebriefCard';
import { WorkoutComparison } from '../components/fitness/WorkoutComparison';
import { Card } from '../components/ui/Card';
import EmptyState from '../components/ui/EmptyState';
import { showToast } from '../components/ui/GlobalToast';
import { resolveMuscleKey, translateMuscle } from '../constants/muscleNames';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { createWorkoutTemplate } from '../services/dataService';
import { STORES, dbPut } from '../services/indexedDBCore';
import type { WorkoutExercise, WorkoutSession, WorkoutSet, WorkoutTemplate } from '../types';
import { isCardioSession } from '../utils/cardio';
import {
  formatDuration,
  formatHebrewDate,
  formatHebrewTime,
  formatVolume,
} from '../utils/dateUtils';
import { triggerHapticEffect } from '../utils/haptics';
import { logger } from '../utils/logger';
import { HE_NOUNS, pluralizeHe } from '../utils/pluralizeHe';
import { computeSessionStats } from '../utils/workoutMath';
import {
  type WorkoutShareStats,
  canNativeShareCard,
  shareOrDownloadWorkoutCard,
} from '../utils/workoutShareCard';
import CardioDetail from './cardio/CardioDetail';
import { SectionCard } from './progress/components/SectionCard';
import { DetailSkeleton } from './workout-detail/DetailSkeleton';
import { ExerciseCard } from './workout-detail/ExerciseCard';
import { MuscleBreakdown } from './workout-detail/MuscleBreakdown';
import { StatItem } from './workout-detail/StatItem';
import { buildShareText } from './workout-detail/helpers';
import { useWorkoutDetail } from './workout-detail/useWorkoutDetail';

/** Deterministic hidden scratch template ID used by "חזרה על האימון". */
export const REPEAT_WORKOUT_TEMPLATE_ID = 'repeat-workout-session-scratch';

const GOAL_TYPE_LABELS: Record<string, string> = {
  strength: 'כוח',
  hypertrophy: 'נפח ושריר',
  endurance: 'סיבולת',
  maintenance: 'תחזוקה',
};

function deriveWorkingTargetReps(workingSets: readonly WorkoutSet[]): number {
  const positiveReps = workingSets
    .map((s) => s.reps)
    .filter((r): r is number => typeof r === 'number' && Number.isFinite(r) && r > 0)
    .sort((a, b) => a - b);
  if (positiveReps.length === 0) return 0;
  const mid = Math.floor(positiveReps.length / 2);
  return positiveReps[mid] ?? positiveReps[0] ?? 0;
}

function deriveWorkoutTitle(session: WorkoutSession): string {
  const translatedMuscles = Array.from(
    new Set(
      (session.exercises ?? [])
        .map((ex) => translateMuscle(resolveMuscleKey(ex)))
        .filter((label) => label && label !== 'אחר')
    )
  );
  if (translatedMuscles.length > 0) {
    return translatedMuscles.slice(0, 2).join(' + ');
  }
  if (session.goalType && GOAL_TYPE_LABELS[session.goalType]) {
    return `אימון ${GOAL_TYPE_LABELS[session.goalType]}`;
  }
  const firstExerciseName = session.exercises?.[0]?.exerciseName || session.exercises?.[0]?.name;
  if (firstExerciseName) return firstExerciseName;
  return 'אימון כוח';
}

function buildTemplatePayloadFromSession(
  session: WorkoutSession,
  name: string
): Omit<WorkoutTemplate, 'id' | 'createdAt'> {
  return {
    name,
    description: '',
    exercises: (session.exercises ?? []).map((ex: WorkoutExercise, idx: number) => {
      const allSets = ex.sets ?? [];
      const completedWorking = allSets.filter(
        (s) => !s.isWarmup && !s.skipped && (Boolean(s.completedAt) || s.isCompleted)
      );
      const workingSets =
        completedWorking.length > 0
          ? completedWorking
          : allSets.filter((s) => !s.isWarmup && !s.skipped);
      const targetSets = Math.max(1, workingSets.length);
      const targetReps = deriveWorkingTargetReps(workingSets);

      return {
        id: ex.id || `ex_${idx}`,
        exerciseId: ex.exerciseId || ex.id || `exercise_${idx}`,
        exerciseName: ex.exerciseName || ex.name || 'תרגיל',
        targetMuscle: ex.targetMuscle || ex.muscleGroup || 'Other',
        targetSets,
        targetReps,
        targetWeight: null,
        restSeconds: ex.targetRestTime || ex.restSeconds || 90,
        order: idx,
        notes: ex.notes ?? '',
        name: ex.name,
        muscleGroup: ex.muscleGroup,
        targetRestTime: ex.targetRestTime,
        ...(ex.tempo ? { tempo: ex.tempo } : {}),
        ...(ex.programExtras ? { programExtras: ex.programExtras } : {}),
        sets: workingSets.map((s) => ({
          reps: s.reps,
          weight: s.weight,
        })),
      };
    }),
    muscleGroups: Array.from(
      new Set(
        (session.exercises ?? []).map((e: WorkoutExercise) => resolveMuscleKey(e)).filter(Boolean)
      )
    ),
    isBuiltin: false,
    updatedAt: new Date().toISOString(),
    lastUsed: null,
    timesUsed: 0,
    isFavorite: false,
  };
}

/** Isolates the opt-in AI debrief card so standalone tests without AuthProvider or AI runtime errors never fail the detail page. */
class DebriefErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  render(): React.ReactNode {
    return this.state.hasError ? null : this.props.children;
  }
}

export default function WorkoutDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const justSaved = !!(location.state as { justSaved?: boolean } | null)?.justSaved;
  const reduceMotion = useReducedMotion() ?? false;

  const { session, previousSession, loading, error } = useWorkoutDetail(id);

  const [isSharingCard, setIsSharingCard] = useState(false);
  const [isRepeating, setIsRepeating] = useState(false);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [savedForSessionId, setSavedForSessionId] = useState<string | null>(null);
  const [copiedForSessionId, setCopiedForSessionId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const templateSaved = Boolean(session && savedForSessionId === session.id);
  const copiedSummary = Boolean(session && copiedForSessionId === session.id);

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    },
    []
  );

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
    const heaviest = sessionStats.exerciseStats
      .filter((ex) => ex.bestSet && ex.name)
      .sort((a, b) => (b.bestSet?.weight ?? 0) - (a.bestSet?.weight ?? 0))[0];

    const muscles = Array.from(
      new Set(
        (session.exercises ?? [])
          .map((ex) => resolveMuscleKey(ex))
          .filter((m): m is string => m.length > 0)
      )
    );

    return {
      totalVolume: session.totalVolume,
      totalSets: sessionStats.totalSets,
      durationSec: session.duration,
      prsCount: 0,
      title: workoutTitle,
      exerciseCount: session.exercises.length,
      topLift:
        heaviest?.bestSet && heaviest.name
          ? {
              exerciseName: heaviest.name,
              weight: heaviest.bestSet.weight,
              reps: heaviest.bestSet.reps,
            }
          : null,
      muscles,
      date: session.date || session.startTime,
    };
  }, [session, sessionStats, workoutTitle]);

  const handleCopySummary = useCallback(async () => {
    if (!session) return;
    const text = buildShareText(session);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        triggerHapticEffect('success');
        showToast('סיכום האימון הועתק ללוח', 'success');
        setCopiedForSessionId(session.id);
        if (copyTimerRef.current !== null) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
          setCopiedForSessionId(null);
        }, 2500);
        return;
      }
      showToast('לא ניתן להעתיק ללוח במכשיר זה', { variant: 'error' });
    } catch (err: unknown) {
      logger.workout.error('Error copying workout summary', err);
      showToast('העתקת הסיכום נכשלה. נסו שוב.', { variant: 'error' });
    }
  }, [session]);

  const handleShareCard = useCallback(async () => {
    if (!session || !shareStats || isSharingCard) return;
    setIsSharingCard(true);
    try {
      const result = await shareOrDownloadWorkoutCard(shareStats);
      if (result === 'shared') {
        triggerHapticEffect('success');
        showToast('כרטיס האימון שותף בהצלחה', 'success');
        return;
      }
      if (result === 'downloaded') {
        triggerHapticEffect('success');
        showToast('כרטיס האימון נשמר כתמונה', 'success');
        return;
      }
      if (result === 'cancelled') return;

      // Canvas unavailable fallback: copy text summary with visible toast confirmation.
      await handleCopySummary();
    } catch (err: unknown) {
      logger.workout.error('Error sharing workout card', err);
      await handleCopySummary();
    } finally {
      setIsSharingCard(false);
    }
  }, [session, shareStats, isSharingCard, handleCopySummary]);

  const handleRepeatWorkout = useCallback(async () => {
    if (!session || session.exercises.length === 0 || isRepeating) return;
    setIsRepeating(true);
    try {
      const now = new Date().toISOString();
      const scratchTemplate: WorkoutTemplate = {
        ...buildTemplatePayloadFromSession(session, workoutTitle),
        id: REPEAT_WORKOUT_TEMPLATE_ID,
        createdAt: now,
        updatedAt: now,
        isProgramHidden: true,
      };
      await dbPut(STORES.WORKOUT_TEMPLATES, scratchTemplate);
      triggerHapticEffect('success');
      navigate(`/workout/${REPEAT_WORKOUT_TEMPLATE_ID}`);
    } catch (err: unknown) {
      logger.workout.error('Error starting repeated workout', err);
      showToast('לא הצלחנו לפתוח את האימון. נסו שוב.', { variant: 'error' });
    } finally {
      setIsRepeating(false);
    }
  }, [session, workoutTitle, isRepeating, navigate]);

  const handleSaveAsTemplate = useCallback(async () => {
    if (!session || session.exercises.length === 0 || isSavingTemplate || templateSaved) return;
    setIsSavingTemplate(true);
    try {
      const payload = buildTemplatePayloadFromSession(session, workoutTitle);
      await createWorkoutTemplate(payload);
      setSavedForSessionId(session.id);
      triggerHapticEffect('success');
      showToast('התבנית נשמרה בספריית התבניות', {
        variant: 'success',
        action: {
          label: 'לתבניות',
          onClick: () => navigate('/templates'),
        },
      });
    } catch (err: unknown) {
      logger.workout.error('Error saving workout as template', err);
      showToast('שמירת התבנית נכשלה. בדקו את החיבור ונסו שוב.', { variant: 'error' });
    } finally {
      setIsSavingTemplate(false);
    }
  }, [session, workoutTitle, isSavingTemplate, templateSaved, navigate]);

  // Back returns to where the user came from — this screen is only reached from
  // the history list / calendar, so pop in-app history to land back there (with
  // scroll position intact). On a cold entry (deep link / push tap as the first
  // navigation) there's nothing to pop, so fall back to home. Mirrors CoachPage.
  const handleBack = useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (idx && idx > 0) navigate(-1);
    else navigate('/');
  }, [navigate]);

  if (loading) {
    return <DetailSkeleton />;
  }

  if (error || !session) {
    return (
      <div
        className="min-h-screen min-h-[100dvh]"
        style={{
          background: 'var(--fs-bg)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
        }}
      >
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
    return <CardioDetail session={session} justSaved={justSaved} onBack={handleBack} />;
  }

  const { totalSets, totalReps } = sessionStats;
  const hasExercises = session.exercises.length > 0;
  const nativeCardShare = canNativeShareCard();
  const goalLabel = session.goalType ? (GOAL_TYPE_LABELS[session.goalType] ?? 'תחזוקה') : null;

  return (
    // The wash stays FULL-BLEED: capping the element that paints the
    // background/ambient mesh would shrink it to a 480px strip down the middle
    // of a wide screen. The cap belongs on the content column below. The sticky
    // glass header is chrome on this same full-bleed layer, matching Settings /
    // Dashboard where PageHeader also sits outside the capped column.
    <div
      className="ambient-mesh ambient-mesh-soft min-h-screen min-h-[100dvh]"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
    >
      {/* Sticky Glass Header */}
      <header
        className="glass-surface sticky top-0 z-10"
        style={{
          borderBottom: '1px solid var(--color-border)',
          paddingTop: 'max(0px, env(safe-area-inset-top, 0px))',
        }}
      >
        <div
          className="page-header-inner py-3.5"
          style={{
            paddingInlineStart: 'max(var(--content-padding), var(--safe-inline-start))',
            paddingInlineEnd: 'max(var(--content-padding), var(--safe-inline-end))',
            gap: 12,
          }}
        >
          <button
            type="button"
            onClick={handleBack}
            aria-label="חזרה"
            className="focus-ring active:scale-[0.98] transition-transform shrink-0"
            style={{
              width: 44,
              height: 44,
              minWidth: 44,
              minHeight: 44,
              borderRadius: '50%',
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <ChevronRight
              size={20}
              aria-hidden="true"
              className="ltr:rotate-180"
              style={{ color: 'var(--fs-ink)' }}
            />
          </button>

          <div className="flex-1 min-w-0">
            <h1
              className="truncate"
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 19,
                lineHeight: 1.2,
                letterSpacing: '-0.02em',
                color: 'var(--fs-ink)',
                margin: 0,
              }}
            >
              פרטי אימון
            </h1>
            <p
              className="truncate"
              style={{
                fontSize: 12.5,
                fontWeight: 500,
                fontFamily: 'var(--font-body)',
                color: 'var(--fs-muted)',
                margin: '2px 0 0',
              }}
            >
              {hasExercises ? `${workoutTitle} · ` : ''}
              {formatHebrewDate(session.date || session.startTime)}
            </p>
          </div>

          {session.rating && (
            <div
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full shrink-0"
              style={{
                background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 30%, transparent)',
                color: 'var(--fs-accent-text)',
              }}
              aria-label={`דירוג אימון: ${session.rating} מתוך 5`}
            >
              <Star size={14} fill="currentColor" aria-hidden="true" />
              <span
                dir="ltr"
                className="kinetic-number"
                style={{ fontSize: 13.5, fontFamily: 'var(--font-display)', fontWeight: 700 }}
              >
                {session.rating}
              </span>
            </div>
          )}
        </div>
      </header>

      {/* `.page-shell` (components.css) is the house content container: responsive
          width + margin-inline auto + content padding + mobile fixed-nav clearance. */}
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
                icon={
                  <Clock size={14} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />
                }
                label="משך האימון"
                value={formatDuration(session.duration)}
              />
              <StatItem
                icon={
                  <Dumbbell
                    size={14}
                    aria-hidden="true"
                    style={{ color: 'var(--fs-accent-text)' }}
                  />
                }
                label="נפח כולל"
                value={`${formatVolume(session.totalVolume)} ק״ג`}
              />
              <StatItem
                icon={
                  <TrendingUp
                    size={14}
                    aria-hidden="true"
                    style={{ color: 'var(--fs-accent-text)' }}
                  />
                }
                label="סטים"
                value={totalSets.toString()}
                subValue={`${totalReps} חזרות`}
              />
            </m.div>

            {/* Hevy / Strong Action Dock: Repeat, Save as Template, Share Card, Copy Text */}
            <m.div
              initial={reduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduceMotion ? { duration: 0 } : { delay: 0.05, duration: 0.22 }}
              className="fs-surface-card space-y-2.5"
              style={{ padding: 14, borderRadius: 'var(--radius-card)' }}
              role="region"
              aria-label="פעולות אימון"
            >
              {hasExercises && (
                <button
                  type="button"
                  onClick={handleRepeatWorkout}
                  disabled={isRepeating}
                  className="btn-primary focus-ring active:scale-[0.98] transition-transform w-full inline-flex items-center justify-center gap-2 whitespace-nowrap"
                  style={{
                    minHeight: 48,
                    fontSize: 15,
                    fontWeight: 700,
                    opacity: isRepeating ? 0.65 : 1,
                  }}
                >
                  <RotateCcw size={17} strokeWidth={2.25} aria-hidden="true" />
                  <span>{isRepeating ? 'פותח אימון...' : 'חזרה על האימון'}</span>
                </button>
              )}

              <div className={hasExercises ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1 gap-2'}>
                {hasExercises && (
                  <button
                    type="button"
                    onClick={handleSaveAsTemplate}
                    disabled={isSavingTemplate || templateSaved}
                    className="focus-ring active:scale-[0.98] transition-colors inline-flex items-center justify-center gap-2 px-3 whitespace-nowrap"
                    style={{
                      minHeight: 44,
                      borderRadius: 'var(--radius-full)',
                      background: templateSaved
                        ? 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))'
                        : 'var(--fs-surface-2)',
                      border: templateSaved
                        ? '1px solid color-mix(in srgb, var(--fs-accent) 36%, transparent)'
                        : '1px solid var(--color-border)',
                      color: templateSaved ? 'var(--fs-accent-text)' : 'var(--fs-ink)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 13.5,
                      fontWeight: 600,
                      cursor: isSavingTemplate || templateSaved ? 'default' : 'pointer',
                      opacity: isSavingTemplate ? 0.65 : 1,
                    }}
                  >
                    {templateSaved ? (
                      <Check size={15} strokeWidth={2.4} aria-hidden="true" />
                    ) : (
                      <BookmarkPlus size={15} strokeWidth={2.1} aria-hidden="true" />
                    )}
                    <span>
                      {templateSaved
                        ? 'נשמר כתבנית'
                        : isSavingTemplate
                          ? 'שומר...'
                          : 'שמירה כתבנית'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleShareCard}
                  disabled={isSharingCard}
                  aria-label={nativeCardShare ? 'שיתוף כרטיס אימון' : 'שמירת כרטיס אימון כתמונה'}
                  className="focus-ring active:scale-[0.98] transition-colors inline-flex items-center justify-center gap-2 px-3 whitespace-nowrap"
                  style={{
                    minHeight: 44,
                    borderRadius: 'var(--radius-full)',
                    background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))',
                    border: '1px solid color-mix(in srgb, var(--fs-accent) 34%, transparent)',
                    color: 'var(--fs-ink)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 13.5,
                    fontWeight: 600,
                    cursor: isSharingCard ? 'wait' : 'pointer',
                    opacity: isSharingCard ? 0.65 : 1,
                  }}
                >
                  {nativeCardShare ? (
                    <Share2
                      size={15}
                      strokeWidth={2.2}
                      aria-hidden="true"
                      style={{ color: 'var(--fs-accent-text)' }}
                    />
                  ) : (
                    <Download
                      size={15}
                      strokeWidth={2.2}
                      aria-hidden="true"
                      style={{ color: 'var(--fs-accent-text)' }}
                    />
                  )}
                  <span>{isSharingCard ? 'מכין כרטיס...' : 'שיתוף כרטיס'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleCopySummary}
                className="focus-ring active:scale-[0.98] transition-colors w-full inline-flex items-center justify-center gap-2 px-3 whitespace-nowrap"
                style={{
                  minHeight: 44,
                  borderRadius: 'var(--radius-full)',
                  background: 'transparent',
                  border: '1px solid var(--color-border)',
                  color: copiedSummary ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {copiedSummary ? (
                  <Check size={14} strokeWidth={2.4} aria-hidden="true" />
                ) : (
                  <Copy size={14} strokeWidth={2} aria-hidden="true" />
                )}
                <span>{copiedSummary ? 'הסיכום הועתק ללוח' : 'העתקת סיכום טקסט'}</span>
              </button>
            </m.div>

            {/* Time & Goal Metadata */}
            <m.div
              initial={reduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduceMotion ? { duration: 0 } : { delay: 0.1, duration: 0.22 }}
            >
              <SectionCard style={{ border: '1px solid var(--color-border)' }}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Clock
                      size={14}
                      aria-hidden="true"
                      style={{ color: 'var(--fs-accent-text)' }}
                    />
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 500,
                        fontFamily: 'var(--font-body)',
                        color: 'var(--fs-muted)',
                      }}
                    >
                      שעת התחלה
                    </span>
                  </div>
                  <span
                    dir="ltr"
                    className="kinetic-number"
                    style={{
                      fontSize: 13,
                      fontFamily: 'var(--font-mono)',
                      fontWeight: 600,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {formatHebrewTime(session.startTime)}
                  </span>
                </div>

                <div
                  style={{ height: 1, background: 'var(--color-separator)', margin: '10px 0' }}
                />

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Clock
                      size={14}
                      aria-hidden="true"
                      style={{ color: 'var(--fs-accent-text)' }}
                    />
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 500,
                        fontFamily: 'var(--font-body)',
                        color: 'var(--fs-muted)',
                      }}
                    >
                      שעת סיום
                    </span>
                  </div>
                  <span
                    dir="ltr"
                    className="kinetic-number"
                    style={{
                      fontSize: 13,
                      fontFamily: 'var(--font-mono)',
                      fontWeight: 600,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {session.endTime ? formatHebrewTime(session.endTime) : '—'}
                  </span>
                </div>

                {goalLabel && (
                  <>
                    <div
                      style={{
                        height: 1,
                        background: 'var(--color-separator)',
                        margin: '10px 0',
                      }}
                    />
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Target
                          size={14}
                          aria-hidden="true"
                          style={{ color: 'var(--fs-accent-text)' }}
                        />
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 500,
                            fontFamily: 'var(--font-body)',
                            color: 'var(--fs-muted)',
                          }}
                        >
                          סוג אימון
                        </span>
                      </div>
                      <span
                        className="px-2.5 py-0.5 rounded-full text-xs font-semibold"
                        style={{
                          fontFamily: 'var(--font-body)',
                          background: 'var(--fs-surface-2)',
                          color: 'var(--fs-ink)',
                        }}
                      >
                        {goalLabel}
                      </span>
                    </div>
                  </>
                )}
              </SectionCard>
            </m.div>

            {/* Muscle Breakdown */}
            <MuscleBreakdown exercises={session.exercises} reduceMotion={reduceMotion} />

            {/* Comparison with Previous */}
            <div>
              <WorkoutComparison current={session} previous={previousSession} />
            </div>

            {/* AI Post-Workout Debrief Card */}
            <DebriefErrorBoundary>
              <WorkoutDebriefCard session={session} previousSession={previousSession} />
            </DebriefErrorBoundary>

            {/* Next time recommendation */}
            <m.div
              initial={reduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduceMotion ? { duration: 0 } : { delay: 0.18, duration: 0.22 }}
            >
              <Card
                variant="elevated"
                asymmetric
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  paddingBlock: 16,
                  paddingInlineStart: 20,
                  paddingInlineEnd: 16,
                  border: '1px solid var(--color-border)',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    insetInlineStart: 0,
                    top: 0,
                    bottom: 0,
                    width: 4,
                    background: 'var(--fs-accent)',
                  }}
                />
                <div className="flex items-center gap-1.5 mb-2">
                  <Sparkles
                    size={14}
                    aria-hidden="true"
                    style={{ color: 'var(--fs-accent-text)' }}
                  />
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 12,
                      fontWeight: 700,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    תובנה אוטומטית
                  </span>
                </div>
                <p
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 14,
                    lineHeight: 1.6,
                    color: 'var(--fs-ink)',
                    margin: 0,
                  }}
                >
                  {previousSession ? (
                    <>
                      האימון הקודם הסתיים בנפח של{' '}
                      <span dir="ltr" className="kinetic-number font-semibold">
                        {formatVolume(previousSession.totalVolume)}
                      </span>{' '}
                      ק״ג.{' '}
                      {session.totalVolume > previousSession.totalVolume ? (
                        <>
                          שיפור של{' '}
                          <span dir="ltr" className="kinetic-number font-semibold">
                            {formatVolume(session.totalVolume - previousSession.totalVolume)}
                          </span>{' '}
                          ק״ג.
                        </>
                      ) : (
                        'באימון הבא אפשר לנסות להוסיף סט או להעלות משקל בהדרגה.'
                      )}
                    </>
                  ) : (
                    'המשיכו לתעד אימונים כדי לראות השוואת נפח והתקדמות לאורך זמן.'
                  )}
                </p>
              </Card>
            </m.div>

            {/* Notes Section */}
            {session.notes && (
              <m.div
                initial={reduceMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reduceMotion ? { duration: 0 } : { delay: 0.22, duration: 0.22 }}
              >
                <SectionCard style={{ border: '1px solid var(--color-border)' }}>
                  <h3
                    style={{
                      fontSize: 12.5,
                      fontFamily: 'var(--font-body)',
                      fontWeight: 700,
                      color: 'var(--fs-muted)',
                      margin: '0 0 8px',
                    }}
                  >
                    הערות
                  </h3>
                  <p
                    style={{
                      fontSize: 14,
                      fontFamily: 'var(--font-body)',
                      color: 'var(--fs-ink)',
                      lineHeight: 1.6,
                      margin: 0,
                    }}
                  >
                    {session.notes}
                  </p>
                </SectionCard>
              </m.div>
            )}
          </div>

          {/* Exercises Section (inline-end main feed on desktop) */}
          <div className="mt-6 lg:mt-0 mb-6 lg:col-span-7 min-w-0">
            <div
              className="flex items-center justify-between gap-2 mb-4"
              style={{
                borderBottom: '1px solid var(--color-border)',
                paddingBottom: 10,
              }}
            >
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: 18,
                  color: 'var(--fs-ink)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  margin: 0,
                }}
              >
                <BarChart2
                  size={17}
                  aria-hidden="true"
                  style={{ color: 'var(--fs-accent-text)' }}
                />
                <span>
                  תרגילים (
                  <span dir="ltr" className="kinetic-number">
                    {session.exercises.length}
                  </span>
                  )
                </span>
              </h2>
              <span
                className="px-2.5 py-1 rounded-full text-xs font-semibold"
                style={{
                  fontFamily: 'var(--font-body)',
                  background: 'var(--fs-surface)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--fs-muted)',
                }}
              >
                {pluralizeHe(totalSets, HE_NOUNS.set)}
              </span>
            </div>

            <div className="space-y-3">
              {session.exercises.map((exercise, index) => (
                <ExerciseCard
                  key={exercise.id || index}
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
