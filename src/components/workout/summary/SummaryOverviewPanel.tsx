import { m } from 'framer-motion';
import { Zap } from 'lucide-react';
import React, { useMemo } from 'react';
import { resolveMuscleKey, translateMuscle } from '../../../constants/muscleNames';
import type { WorkoutSession } from '../../../types';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';
import type { WorkoutShareStats } from '../../../utils/workoutShareCard';
import { WorkoutDebriefCard } from '../../ai/WorkoutDebriefCard';
import { MuscleMap } from '../../fitness/MuscleMap';
import { CameraReviewCard } from '../../formCheck/CameraReviewCard';
import { type ComparisonData, StatsGrid } from '../components/StatsGrid';
import { SummaryExerciseList } from '../components/SummaryExerciseList';
import { WorkoutSharePreview } from '../components/WorkoutSharePreview';
import { DebriefErrorBoundary } from './DebriefErrorBoundary';
import type { ComputedSummaryStats } from './workoutSummaryStats';

const RATING_OPTIONS = [
  { label: 'קשה מאוד', value: 1 },
  { label: 'קשה', value: 2 },
  { label: 'טוב', value: 3 },
  { label: 'מעולה', value: 4 },
  { label: 'אגדי', value: 5 },
] as const;

const RATING_FEEDBACK = [
  '',
  'קשה מאוד',
  'קשה',
  'אימון טוב!',
  'אימון מעולה!',
  'אימון אגדי!',
] as const;

interface SessionMuscleSetRow {
  label: string;
  sets: number;
}

/**
 * Aggregates completed working sets per canonical Hebrew muscle group for the
 * post-workout RP volume snapshot. Strictly excludes warmup sets, skipped sets,
 * and cardio/untagged exercises so counts agree with the summary totals.
 */
function computeSessionMuscleSets(
  exercises: WorkoutSession['exercises'] | undefined
): SessionMuscleSetRow[] {
  if (!exercises || exercises.length === 0) return [];
  const counts = new Map<string, number>();

  for (const ex of exercises) {
    if (ex.trackingType === 'cardio') continue;
    const rawMuscle = resolveMuscleKey(ex);
    if (!rawMuscle || rawMuscle.toLowerCase() === 'cardio') continue;

    let workingSets = 0;
    for (const set of ex.sets ?? []) {
      if (set.isWarmup || set.skipped) continue;
      if (set.completedAt || set.isCompleted) {
        workingSets += 1;
      }
    }
    if (workingSets <= 0) continue;

    const label = translateMuscle(rawMuscle);
    counts.set(label, (counts.get(label) ?? 0) + workingSets);
  }

  return Array.from(counts.entries())
    .map(([label, sets]) => ({ label, sets }))
    .sort((a, b) => b.sets - a.sets || a.label.localeCompare(b.label, 'he'));
}

interface SummaryOverviewPanelProps {
  panelId: string;
  labelledById: string;
  reduced: boolean;
  stats: ComputedSummaryStats;
  prsCount: number;
  prExercises: Set<string>;
  session: Partial<WorkoutSession>;
  comparison: ComparisonData | null;
  statsStartDelay: number;
  exercisesStartDelay: number;
  xp: number;
  level: number;
  intoLevel: number;
  levelSpan: number;
  workoutRating: number | null;
  onRateWorkout: (rating: number) => void;
  workedMuscles: string[];
  shareStats: WorkoutShareStats;
  isSharingCard: boolean;
  onShareCard: () => void;
  onDownloadedFeedback: () => void;
}

const SummaryOverviewPanel: React.FC<SummaryOverviewPanelProps> = ({
  panelId,
  labelledById,
  reduced,
  stats,
  prsCount,
  prExercises,
  session,
  comparison,
  statsStartDelay,
  exercisesStartDelay,
  xp,
  level,
  intoLevel,
  levelSpan,
  workoutRating,
  onRateWorkout,
  workedMuscles,
  shareStats,
  isSharingCard,
  onShareCard,
  onDownloadedFeedback,
}) => {
  const progressRatio = Math.min(1, Math.max(0, levelSpan > 0 ? intoLevel / levelSpan : 0));
  const progressPercent = Math.round(progressRatio * 100);
  const muscleVolumeRows = useMemo(
    () => computeSessionMuscleSets(session.exercises),
    [session.exercises]
  );
  const muscleVolumeScaleMax = muscleVolumeRows.reduce((max, row) => Math.max(max, row.sets), 4);

  return (
    <m.div
      key="overview"
      id={panelId}
      role="tabpanel"
      aria-labelledby={labelledById}
      tabIndex={0}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.14 }}
      className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start"
    >
      <div className="flex flex-col gap-5 lg:col-span-7 min-w-0">
        <StatsGrid
          totalVolume={stats.totalVolume}
          duration={stats.duration}
          totalSets={stats.totalSets}
          prsCount={prsCount}
          caloriesBurned={session.caloriesBurned}
          comparison={comparison}
          startDelay={statsStartDelay}
        />

        {xp > 0 && (
          <div
            className="flex flex-col gap-2 px-[18px] py-3.5 rounded-[var(--radius-card)]"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 30%, transparent)',
            }}
          >
            <div className="flex items-center justify-center gap-2.5">
              <span className="inline-flex text-[var(--fs-accent-text)]" aria-hidden="true">
                <Zap size={16} strokeWidth={2.5} />
              </span>
              <span
                dir="ltr"
                className="tabular-nums text-lg font-bold tracking-[-0.02em] text-[var(--fs-ink)] [font-family:var(--font-display)]"
              >
                +{xp}
              </span>
              <span className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--fs-muted)] [font-family:var(--font-body)]">
                XP נצברו
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold bg-[var(--fs-accent)] text-[var(--color-ink-on-accent)] [font-family:var(--font-body)]">
                דרגה {level}
              </span>
              <div className="relative flex-1 h-[5px]">
                <progress
                  value={progressPercent}
                  max={100}
                  aria-label={`התקדמות לדרגה ${level + 1}`}
                  className="sr-only"
                />
                <div
                  aria-hidden="true"
                  className="w-full h-full rounded-full overflow-hidden"
                  style={{ background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)' }}
                >
                  <div
                    className="w-full h-full rounded-full bg-[var(--fs-accent)]"
                    style={{
                      transform: `scaleX(${progressRatio})`,
                      transformOrigin: 'var(--progress-fill-origin-inline-start)',
                      transition: reduced
                        ? 'none'
                        : 'transform 0.6s var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1))',
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        <div
          className="flex flex-col items-center gap-2.5 p-4 bg-[var(--fs-surface)] border border-[var(--color-border)]"
          style={{
            borderRadius: '20px 14px 20px 14px',
            boxShadow: 'var(--elevation-1)',
          }}
        >
          <span className="self-stretch text-start text-[12.5px] font-bold tracking-[-0.01em] text-[var(--fs-muted)] [font-family:var(--font-body)]">
            איך היה האימון?
          </span>
          <div className="flex items-center justify-center gap-2 w-full">
            {RATING_OPTIONS.map((r) => {
              const selected = workoutRating === r.value;
              return (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => onRateWorkout(r.value)}
                  aria-label={r.label}
                  aria-pressed={selected}
                  title={r.label}
                  className="focus-ring flex-1 max-w-[56px] h-12 grid place-items-center rounded-[14px] text-[19px] font-bold cursor-pointer [font-family:var(--font-display)] transition-[background-color,border-color,transform,color,box-shadow] duration-150 active:scale-[0.97] motion-reduce:active:scale-100"
                  style={{
                    color: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-heading)',
                    background: selected ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                    border: selected
                      ? '1.5px solid var(--fs-accent)'
                      : '1px solid var(--color-border)',
                    boxShadow: selected
                      ? '0 4px 14px color-mix(in srgb, var(--fs-accent) 32%, transparent)'
                      : 'none',
                    transform: selected ? 'scale(1.06)' : 'scale(1)',
                  }}
                >
                  {r.value}
                </button>
              );
            })}
          </div>
          {workoutRating && (
            <span
              className="px-3 py-1 rounded-full text-xs font-bold text-[var(--fs-accent-text)] [font-family:var(--font-body)]"
              style={{
                background: 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
              }}
            >
              {RATING_FEEDBACK[workoutRating]}
            </span>
          )}
        </div>

        <CameraReviewCard startTime={session.startTime} endTime={session.endTime} />

        {session.id && session.exercises && session.exercises.length > 0 && (
          <DebriefErrorBoundary>
            <WorkoutDebriefCard
              session={session as WorkoutSession}
              prNames={Array.from(prExercises)}
            />
          </DebriefErrorBoundary>
        )}
      </div>

      <div className="flex flex-col gap-5 lg:col-span-5 min-w-0">
        {workedMuscles.length > 0 && (
          <div className="flex flex-col gap-2.5 px-4 py-3.5 bg-[var(--fs-surface)] border border-[var(--fs-surface-2)] rounded-[var(--radius-inset)]">
            <span className="text-xs font-semibold tracking-[-0.01em] text-[var(--fs-muted)] text-start [font-family:var(--font-body)]">
              שרירים שעבדו
            </span>
            <MuscleMap primary={workedMuscles} />
          </div>
        )}

        {muscleVolumeRows.length > 0 && (
          <section
            aria-label="נפח אימון לפי שריר"
            data-testid="summary-muscle-volume"
            className="flex flex-col gap-3 px-4 py-3.5 bg-[var(--fs-surface)] border border-[var(--fs-surface-2)] rounded-[var(--radius-inset)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold tracking-[-0.01em] text-[var(--fs-muted)] text-start [font-family:var(--font-body)]">
                נפח אימון לפי שריר
              </span>
              <span className="text-xs font-medium text-[var(--fs-muted)] [font-family:var(--font-body)]">
                סטי עבודה
              </span>
            </div>
            <div className="flex flex-col gap-2.5">
              {muscleVolumeRows.map((row) => {
                const ratio = Math.min(1, Math.max(0.08, row.sets / muscleVolumeScaleMax));
                return (
                  <div key={row.label} className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[var(--fs-ink)] truncate [font-family:var(--font-body)]">
                        {row.label}
                      </span>
                      <span
                        dir="ltr"
                        className="kinetic-number tabular-nums text-[14px] font-bold text-[var(--fs-heading)] shrink-0 [font-family:var(--font-display)]"
                      >
                        {row.sets}
                      </span>
                    </div>
                    <div className="relative h-1.5 w-full">
                      <progress
                        value={row.sets}
                        max={muscleVolumeScaleMax}
                        aria-label={`${row.label}: ${pluralizeHe(row.sets, HE_NOUNS.set)}`}
                        className="sr-only"
                      />
                      <div
                        aria-hidden="true"
                        className="w-full h-full rounded-full overflow-hidden bg-[var(--fs-surface-2)]"
                      >
                        <div
                          className="summary-muscle-bar-fill w-full h-full rounded-full bg-[var(--fs-accent)]"
                          style={{
                            transform: `scaleX(${ratio})`,
                            transition: reduced ? 'none' : undefined,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {stats.exerciseStats.length > 0 && (
          <SummaryExerciseList
            exercises={stats.exerciseStats}
            prExercises={prExercises}
            maxItems={4}
            startDelay={exercisesStartDelay}
          />
        )}

        <WorkoutSharePreview
          shareStats={shareStats}
          isSharing={isSharingCard}
          onShareOrDownload={onShareCard}
          onDownloaded={onDownloadedFeedback}
        />
      </div>
    </m.div>
  );
};

export default React.memo(SummaryOverviewPanel);
