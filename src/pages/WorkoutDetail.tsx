/**
 * Workout Detail Page - Displays a completed workout session in detail
 * Shows all exercises, sets, reps, weights, and overall stats.
 *
 * Data loading lives in useWorkoutDetail; presentational pieces and the
 * previous-session/share helpers live under ./workout-detail. Set/volume/rep
 * math is delegated to the canonical workoutMath SSOT.
 */

import { m } from 'framer-motion';
import {
  ArrowRight,
  BarChart2,
  ChevronRight,
  Clock,
  Dumbbell,
  Share2,
  Sparkles,
  Star,
  Target,
  TrendingUp,
} from 'lucide-react';
import React, { useCallback } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { WorkoutDebriefCard } from '../components/ai/WorkoutDebriefCard';
import { WorkoutComparison } from '../components/fitness/WorkoutComparison';
import { Card } from '../components/ui/Card';
import EmptyState from '../components/ui/EmptyState';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { isCardioSession } from '../utils/cardio';
import {
  formatDuration,
  formatHebrewDate,
  formatHebrewTime,
  formatVolume,
} from '../utils/dateUtils';
import { logger } from '../utils/logger';
import { computeSessionStats } from '../utils/workoutMath';
import CardioDetail from './cardio/CardioDetail';
import { SectionCard } from './progress/components/SectionCard';
import { DetailSkeleton } from './workout-detail/DetailSkeleton';
import { ExerciseCard } from './workout-detail/ExerciseCard';
import { MuscleBreakdown } from './workout-detail/MuscleBreakdown';
import { StatItem } from './workout-detail/StatItem';
import { buildShareText } from './workout-detail/helpers';
import { useWorkoutDetail } from './workout-detail/useWorkoutDetail';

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

  const handleShare = useCallback(async () => {
    if (!session) return;

    const text = buildShareText(session);

    try {
      if (navigator.share) {
        await navigator.share({ text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== 'AbortError') {
        logger.workout.error('Error sharing workout', err);
      }
    }
  }, [session]);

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

  // Exclude warmups from the displayed set/rep tally — warmups are ramp-ups,
  // not working sets (matches the live summary and the runner's working count).
  const { totalSets, totalReps } = computeSessionStats(session, { excludeWarmup: true });

  return (
    // The wash stays FULL-BLEED: capping the element that paints the
    // background/ambient mesh would shrink it to a 480px strip down the middle
    // of a wide screen. The cap belongs on the content column below. The sticky
    // glass header is chrome on this same full-bleed layer, matching Settings /
    // Dashboard where PageHeader also sits outside the capped column.
    <div
      className="ambient-mesh ambient-mesh-soft"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
    >
      {/* Header */}
      <div
        className="glass-surface sticky top-0 z-10"
        style={{
          borderBottom: '1px solid var(--color-border)',
          paddingTop: 'max(0px, env(safe-area-inset-top, 0px))',
        }}
      >
        <div
          className="page-header-inner py-4"
          style={{
            paddingInlineStart: 'max(var(--content-padding), var(--safe-inline-start))',
            paddingInlineEnd: 'max(var(--content-padding), var(--safe-inline-end))',
          }}
        >
          <button
            type="button"
            onClick={handleBack}
            aria-label="חזרה"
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
            <ChevronRight size={20} aria-hidden="true" style={{ color: 'var(--fs-ink)' }} />
          </button>
          <div className="flex-1">
            <h1
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: 18,
                color: 'var(--fs-ink)',
              }}
            >
              פרטי אימון
            </h1>
            <p
              style={{
                fontSize: 12,
                fontWeight: 500,
                fontFamily: 'var(--font-body)',
                color: 'var(--fs-muted)',
              }}
            >
              {formatHebrewDate(session.date || session.startTime)}
            </p>
          </div>
          {session.rating && (
            <div
              className="flex items-center gap-1"
              style={{ color: 'var(--fs-accent-text)' }}
              aria-label={`דירוג אימון: ${session.rating} מתוך 5`}
            >
              <Star size={16} fill="currentColor" aria-hidden="true" />
              <span
                dir="ltr"
                className="kinetic-number"
                style={{ fontSize: 14, fontFamily: 'var(--font-display)', fontWeight: 700 }}
              >
                {session.rating}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* `.page-shell` (components.css) is the house content container: responsive
          width + margin-inline auto + content padding + mobile fixed-nav clearance. */}
      <div className="page-shell page-shell--wide pt-4">
        <div className="lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
          {/* Summary & analytics column (inline-start, sticky on desktop) */}
          <div className="lg:col-span-5 lg:sticky lg:top-20 min-w-0">
            {/* Time Info */}
            <m.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              style={{ marginBottom: 16 }}
            >
              <SectionCard style={{ border: '1px solid var(--color-border)' }}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Clock
                      size={14}
                      aria-hidden="true"
                      style={{ color: 'var(--fs-accent-text)' }}
                    />
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 500,
                        fontFamily: 'var(--font-body)',
                        color: 'var(--fs-muted)',
                      }}
                    >
                      שעת התחלה
                    </span>
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      fontFamily: 'var(--font-mono)',
                      fontWeight: 600,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {formatHebrewTime(session.startTime)}
                  </span>
                </div>
                <div style={{ height: 1, background: 'var(--color-separator)', margin: '8px 0' }} />
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Clock
                      size={14}
                      aria-hidden="true"
                      style={{ color: 'var(--fs-accent-text)' }}
                    />
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 500,
                        fontFamily: 'var(--font-body)',
                        color: 'var(--fs-muted)',
                      }}
                    >
                      שעת סיום
                    </span>
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      fontFamily: 'var(--font-mono)',
                      fontWeight: 600,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {session.endTime ? formatHebrewTime(session.endTime) : '—'}
                  </span>
                </div>
              </SectionCard>
            </m.div>

            {/* Stats Grid — 3 balanced KPI tiles (fixes the former 2-col orphan cell) */}
            <m.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
              className="grid grid-cols-3 gap-2.5 sm:gap-3 mb-6"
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

            {/* Goal Badge */}
            {session.goalType && (
              <m.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15 }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: 8,
                  background: 'var(--color-primary-subtle)',
                  border: '1px solid var(--color-primary-subtle)',
                  borderRadius: 16,
                  marginBottom: 24,
                }}
              >
                <Target size={14} aria-hidden="true" style={{ color: 'var(--fs-heading)' }} />
                <span
                  style={{
                    fontSize: 12,
                    fontFamily: 'var(--font-body)',
                    color: 'var(--fs-heading)',
                  }}
                >
                  סוג אימון:
                </span>
                <span
                  style={{
                    fontSize: 12,
                    fontFamily: 'var(--font-body)',
                    fontWeight: 600,
                    color: 'var(--fs-ink)',
                    marginInlineEnd: 'auto',
                  }}
                >
                  {session.goalType === 'strength'
                    ? 'כוח'
                    : session.goalType === 'hypertrophy'
                      ? 'נפח/שריר'
                      : session.goalType === 'endurance'
                        ? 'סיבולת'
                        : 'תחזוקה'}
                </span>
              </m.div>
            )}

            {/* Muscle Breakdown */}
            <MuscleBreakdown exercises={session.exercises} reduceMotion={reduceMotion} />

            {/* Comparison with Previous */}
            <div className="mb-6">
              <WorkoutComparison current={session} previous={previousSession} />
            </div>

            {/* AI Post-Workout Debrief Card */}
            <DebriefErrorBoundary>
              <WorkoutDebriefCard
                session={session}
                previousSession={previousSession}
                className="mb-6"
              />
            </DebriefErrorBoundary>

            {/* Next time recommendation */}
            <m.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              style={{ marginBottom: 24 }}
            >
              <Card
                variant="elevated"
                asymmetric
                style={{ padding: 16, border: '1px solid var(--color-border)' }}
              >
                <div
                  style={{
                    position: 'absolute',
                    insetInlineStart: 0,
                    top: 0,
                    bottom: 0,
                    width: 4,
                    background: 'var(--fs-accent)',
                    borderStartStartRadius: '22px',
                    borderEndStartRadius: '16px',
                  }}
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  <Sparkles
                    size={13}
                    aria-hidden="true"
                    style={{ color: 'var(--fs-accent-text)' }}
                  />
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11,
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
                    fontSize: 13.5,
                    lineHeight: 1.6,
                    color: 'var(--fs-ink)',
                  }}
                >
                  {previousSession ? (
                    <>
                      האימון הקודם היה עם נפח של{' '}
                      <span dir="ltr" className="kinetic-number">
                        {formatVolume(previousSession.totalVolume)}
                      </span>{' '}
                      ק״ג.{' '}
                      {session.totalVolume > previousSession.totalVolume ? (
                        <>
                          שיפור של{' '}
                          <span dir="ltr" className="kinetic-number">
                            {formatVolume(session.totalVolume - previousSession.totalVolume)}
                          </span>{' '}
                          ק״ג!
                        </>
                      ) : (
                        'נסו להוסיף סט או להעלות משקל בפעם הבאה.'
                      )}
                    </>
                  ) : (
                    'המשיכו לעקוב אחר ההתקדמות שלכם לאורך זמן.'
                  )}
                </p>
              </Card>
            </m.div>

            {/* Notes Section */}
            {session.notes && (
              <m.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.35 }}
                style={{ marginBottom: 24 }}
              >
                <SectionCard style={{ border: '1px solid var(--color-border)' }}>
                  <h3
                    style={{
                      fontSize: 12,
                      fontFamily: 'var(--font-body)',
                      fontWeight: 700,
                      color: 'var(--fs-muted)',
                      marginBottom: 8,
                    }}
                  >
                    הערות
                  </h3>
                  <p
                    style={{
                      fontSize: 13.5,
                      fontFamily: 'var(--font-body)',
                      color: 'var(--fs-ink)',
                      lineHeight: 1.6,
                    }}
                  >
                    {session.notes}
                  </p>
                </SectionCard>
              </m.div>
            )}

            {/* Action Buttons */}
            <m.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
              className="flex gap-3 mb-6 lg:mb-0"
            >
              <button
                type="button"
                onClick={handleBack}
                className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fs-accent)]"
                style={{
                  flex: 1,
                  minHeight: 48,
                  padding: '12px 24px',
                  background: 'var(--fs-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-card)',
                  fontFamily: 'var(--font-body)',
                  fontWeight: 700,
                  fontSize: 14,
                  color: 'var(--fs-ink)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  cursor: 'pointer',
                }}
              >
                <ArrowRight size={14} aria-hidden="true" className="ltr:rotate-180" />
                חזרה
              </button>
              <button
                type="button"
                onClick={handleShare}
                aria-label="שיתוף אימון"
                className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fs-accent)]"
                style={{
                  flex: 1,
                  minHeight: 48,
                  padding: '12px 24px',
                  background: 'linear-gradient(135deg, var(--fs-accent), var(--fs-accent-2))',
                  border: 'none',
                  borderRadius: 'var(--radius-card)',
                  fontFamily: 'var(--font-body)',
                  fontWeight: 700,
                  fontSize: 14,
                  color: 'var(--color-ink-on-accent)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  cursor: 'pointer',
                }}
              >
                <Share2 size={14} aria-hidden="true" />
                שיתוף אימון
              </button>
            </m.div>
          </div>

          {/* Exercises Section (inline-end main feed on desktop) */}
          <div className="mb-6 lg:col-span-7 min-w-0">
            <div
              className="flex items-center justify-between mb-4"
              style={{
                borderBottom: '1px solid var(--color-border)',
                paddingBottom: 8,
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
                }}
              >
                <BarChart2
                  size={16}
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
                style={{ fontSize: 12, fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
              >
                <span dir="ltr" className="kinetic-number">
                  {totalSets}
                </span>{' '}
                סטים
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
