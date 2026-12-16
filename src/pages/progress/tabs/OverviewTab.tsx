import { Flame, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { Component, type ReactNode, Suspense, lazy, memo, useMemo, useRef, useState } from 'react';
import { VerdictLine } from '../../../components/insights/VerdictLine';
import { HeroStat } from '../../../components/ui/HeroStat';
import { useCountUp } from '../../../hooks/useCountUp';
import { useWorkoutStreak } from '../../../hooks/useWorkoutStreak';
import type { RecoveryLog } from '../../../services/bodyStatsService';
import {
  type PlateauAlert,
  detectPlateausAndDeload,
} from '../../../services/intelligence/plateauDetector';
import { TRAINING_DAYS, getProgress } from '../../../services/programProgressService';
import {
  type TrainingLoadResult,
  calculateTrainingLoad,
} from '../../../services/trainingLoadService';
import { getDeclaredDaysPerWeek } from '../../../services/trainingProfile';
import type { PersonalRecord, WorkoutSession } from '../../../types';
import { formatVolume } from '../../../utils/dateUtils';
import { weeklyTarget } from '../../../utils/trainingWeek';
import type { Zone } from '../../../utils/zoneColor';
import { ConsistencyHeatmapCard } from '../components/ConsistencyHeatmapCard';
import { AdvancedSection, SectionCard } from '../components/SectionCard';
import { StrengthSnapshotCard } from '../components/StrengthSnapshotCard';
import { WeeklyRhythmCard } from '../components/WeeklyRhythmCard';
import '../progress.css';
import {
  type ProgressAnswer,
  type StatDelta,
  progressAnswer,
  recentPRs,
  strengthSnapshot,
  summarizeWeeklyVolume,
  weekVerdict,
  weeklyCountDelta,
  weeklyTimeDelta,
  weeklyVolumeDelta,
} from '../progressMetrics';
import { exerciseLabel } from '../strengthFormat';
import { OverviewEmptyState, OverviewRecentPRsCard } from './OverviewSections';

// Lazy-load AI sheets/cards and below-the-fold Advanced analytics so initial
// Progress Overview renders its hero, heatmap, rhythm, and PRs with a lean chunk.
const PlateauActionSheet = lazy(() =>
  import('../../../components/ai/PlateauActionSheet').then((m) => ({
    default: m.PlateauActionSheet,
  }))
);
const WeeklyDebriefCard = lazy(() =>
  import('../../../components/ai/WeeklyDebriefCard').then((m) => ({ default: m.WeeklyDebriefCard }))
);
const MuscleVolumeLandmarks = lazy(() =>
  import('../../../components/insights/MuscleVolumeLandmarks').then((m) => ({
    default: m.MuscleVolumeLandmarks,
  }))
);
const LevelCard = lazy(() =>
  import('../components/LevelCard').then((m) => ({ default: m.LevelCard }))
);
const ConsistencyScore = lazy(() =>
  import('../../../components/insights/ConsistencyScore').then((m) => ({
    default: m.ConsistencyScore,
  }))
);
const MuscleDistribution = lazy(() =>
  import('../../../components/insights/MuscleDistribution').then((m) => ({
    default: m.MuscleDistribution,
  }))
);
const MuscleBalanceInsight = lazy(() =>
  import('../../../components/insights/MuscleBalanceInsight').then((m) => ({
    default: m.MuscleBalanceInsight,
  }))
);

/**
 * Isolates AI cards that depend on AuthProvider so isolated unit tests rendering
 * ProgressPage without AuthProvider gracefully omit AI cards instead of throwing.
 */
class SafeAiCardBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override componentDidCatch(): void {
    // Expected only in test harnesses that mount OverviewTab outside AuthProvider.
  }
  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

function zoneTextColor(zone: Zone): string {
  switch (zone) {
    case 'good':
      return 'var(--fs-accent-text)';
    case 'attention':
      return 'var(--atmo-strength-text)';
    case 'neutral':
      return 'var(--fs-muted)';
  }
}

/** Natural Hebrew `ב` preposition attachment (Hebrew word -> `ב`, Latin -> `ב-`). */
function withHebrewIn(label: string): string {
  return `${/^[\u0590-\u05FF]/.test(label) ? 'ב' : 'ב-'}${label}`;
}

function ProgressAnswerLine({
  answer,
  onOpenPlateau,
}: {
  answer: ProgressAnswer;
  onOpenPlateau?: (() => void) | undefined;
}) {
  const label = exerciseLabel(answer.exerciseName);
  const inLabel = withHebrewIn(label);
  const othersUpNode =
    answer.kind === 'stalled' && answer.othersUp > 0 ? (
      answer.othersUp === 1 ? (
        ' · תרגיל אחר עולה'
      ) : (
        <>
          {' · '}
          <span dir="ltr" className="kinetic-number">
            {answer.othersUp}
          </span>{' '}
          תרגילים אחרים עולים
        </>
      )
    ) : null;

  return (
    <section aria-labelledby="progress-answer" className="grid gap-1.5 pt-1">
      <span className="pg-kicker">כוח · 4 השבועות האחרונים</span>
      <h2
        id="progress-answer"
        className="m-0 font-semibold text-[26px] leading-[1.15] tracking-[-0.022em] text-[var(--fs-ink)]"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        {answer.kind === 'progressing' ? (
          'אתם מתקדמים'
        ) : (
          <>
            נתקעתם <bdi>{inLabel}</bdi>
          </>
        )}
      </h2>
      <p className="m-0 text-sm leading-snug tracking-[-0.01em] text-[var(--fs-muted)]">
        {answer.kind === 'progressing' ? (
          <>
            <bdi>{label}</bdi>{' '}
            <span
              className="kinetic-number font-bold"
              dir="ltr"
              style={{ color: zoneTextColor('good') }}
            >
              +{answer.deltaKg}
            </span>{' '}
            ק״ג מול 4 השבועות הקודמים
          </>
        ) : answer.deltaKg < 0 ? (
          <>
            ירידה של{' '}
            <span
              className="kinetic-number font-bold"
              dir="ltr"
              style={{ color: zoneTextColor('attention') }}
            >
              {Math.abs(answer.deltaKg)}
            </span>{' '}
            ק״ג מול 4 השבועות הקודמים{othersUpNode}
          </>
        ) : (
          <>אותו משקל כמו ב-4 השבועות הקודמים{othersUpNode}</>
        )}
      </p>
      {answer.kind === 'stalled' && onOpenPlateau && (
        <div className="pt-1">
          <button
            type="button"
            onClick={onOpenPlateau}
            className="pg-pill-cta focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
          >
            <Sparkles size={14} aria-hidden="true" />
            איך לשבור את הפלאטו? (AI)
          </button>
        </div>
      )}
    </section>
  );
}

function CountUpValue({
  value,
  delay = 0,
  format,
}: {
  value: number;
  delay?: number;
  format?: (v: number) => string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useCountUp(ref, value, { delay, ...(format ? { format } : {}) });
  return (
    <span ref={ref} dir="ltr" className="kinetic-number">
      {format ? format(value) : value}
    </span>
  );
}

function DeltaChip({ delta, format }: { delta: StatDelta; format: (v: number) => string }) {
  if (!delta.hasPrev || delta.diff === 0) return null;
  const color = zoneTextColor(delta.zone);
  const up = delta.diff > 0;
  return (
    <span className="mt-1 pg-delta-chip" style={{ color }}>
      {up ? (
        <TrendingUp size={12} aria-hidden="true" />
      ) : (
        <TrendingDown size={12} aria-hidden="true" />
      )}
      <span dir="ltr" className="kinetic-number">
        {up ? '+' : '−'}
        {format(Math.abs(delta.diff))}
      </span>
    </span>
  );
}

const EMPTY_RECOVERY_LOGS: RecoveryLog[] = [];

export const OverviewTab = memo(function OverviewTab({
  sessions,
  prs,
  recoveryHistory = EMPTY_RECOVERY_LOGS,
  trainingLoad: trainingLoadProp,
}: {
  sessions: WorkoutSession[];
  prs: PersonalRecord[];
  recoveryHistory?: RecoveryLog[];
  trainingLoad?: TrainingLoadResult;
}) {
  const [activeAlert, setActiveAlert] = useState<PlateauAlert | null>(null);

  const effectiveLoad = useMemo(
    () => trainingLoadProp ?? calculateTrainingLoad(sessions, recoveryHistory),
    [trainingLoadProp, sessions, recoveryHistory]
  );

  const plateauReport = useMemo(
    () => detectPlateausAndDeload(sessions, effectiveLoad),
    [sessions, effectiveLoad]
  );

  const weekly = useMemo(() => summarizeWeeklyVolume(sessions), [sessions]);

  const target = useMemo(() => {
    const progress = getProgress();
    const program = progress && progress.status !== 'completed' ? TRAINING_DAYS.length : null;
    return weeklyTarget(sessions, program ?? getDeclaredDaysPerWeek());
  }, [sessions]);

  const { current: streakDays } = useWorkoutStreak(sessions);
  const latestPRs = useMemo(() => recentPRs(prs, 2), [prs]);
  const answer = useMemo(() => progressAnswer(strengthSnapshot(sessions, 3)), [sessions]);

  const verdict = useMemo(() => weekVerdict(weekly, streakDays), [weekly, streakDays]);
  const countDelta = useMemo(() => weeklyCountDelta(weekly), [weekly]);
  const volumeDelta = useMemo(() => weeklyVolumeDelta(weekly), [weekly]);
  const timeDelta = useMemo(() => weeklyTimeDelta(weekly), [weekly]);
  const hasAnyDelta = [countDelta, volumeDelta, timeDelta].some((d) => d.hasPrev && d.diff !== 0);

  if (sessions.length === 0) {
    return <OverviewEmptyState />;
  }

  const openStalledAnswerAlert = () => {
    if (!answer || answer.kind !== 'stalled') return;
    const normalized = answer.exerciseName.trim().toLowerCase();
    const matched = plateauReport.stalledExercises.find(
      (item) => item.exerciseName.trim().toLowerCase() === normalized
    );
    if (matched) {
      const matchedInLabel = withHebrewIn(exerciseLabel(matched.exerciseName));
      setActiveAlert({
        kind: 'plateau',
        severity: matched.severity,
        title:
          matched.status === 'declining'
            ? `ירידה בביצועים ${matchedInLabel}`
            : `תקיעה מתמשכת ${matchedInLabel}`,
        summary: matched.reason,
        exerciseName: matched.exerciseName,
        reasons: [matched.reason],
      });
      return;
    }
    const label = exerciseLabel(answer.exerciseName);
    const inLabel = withHebrewIn(label);
    setActiveAlert({
      kind: 'plateau',
      severity: answer.deltaKg < 0 ? 'high' : 'medium',
      title: `תקיעה ${inLabel}`,
      summary:
        answer.deltaKg < 0
          ? `ירידה של ${Math.abs(answer.deltaKg)} ק״ג ב-1RM משוער מול 4 השבועות הקודמים.`
          : 'ללא עלייה ב-1RM משוער מול 4 השבועות הקודמים.',
      exerciseName: answer.exerciseName,
      reasons: [
        answer.deltaKg < 0
          ? `ירידה של ${Math.abs(answer.deltaKg)} ק״ג ${inLabel} מול 4 השבועות הקודמים`
          : `אותו משקל ${inLabel} כמו ב-4 השבועות הקודמים`,
      ],
    });
  };

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      {answer ? (
        <ProgressAnswerLine
          answer={answer}
          onOpenPlateau={answer.kind === 'stalled' ? openStalledAnswerAlert : undefined}
        />
      ) : (
        <VerdictLine kicker="סיכום השבוע">
          {verdict.lead}
          <span
            className="kinetic-number font-bold"
            dir="ltr"
            style={{ color: zoneTextColor(verdict.zone) }}
          >
            {verdict.count}
          </span>
          {verdict.tail}
        </VerdictLine>
      )}

      {plateauReport.needsDeload && plateauReport.topAlert && answer?.kind !== 'stalled' && (
        <div>
          <button
            type="button"
            onClick={() => setActiveAlert(plateauReport.topAlert)}
            className="pg-pill-cta pg-pill-cta--warn focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
          >
            <Sparkles size={14} aria-hidden="true" />
            בנו לי שבוע דלואד (AI)
          </button>
        </div>
      )}

      {/* Row 1: Primary Weekly KPI card paired with Weekly Rhythm / Strength Snapshot */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-stretch">
        <div className="lg:col-span-5 min-w-0 flex flex-col">
          <SectionCard style={{ border: '1px solid var(--color-border)' }}>
            <div className="flex items-center gap-2 mb-3.5">
              <Flame size={16} style={{ color: zoneTextColor(verdict.zone) }} aria-hidden="true" />
              <span className="pg-kicker">השבוע</span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="min-w-0">
                <HeroStat
                  value={
                    target === null ? (
                      <CountUpValue value={weekly.count} />
                    ) : (
                      <span dir="ltr" className="kinetic-number whitespace-nowrap">
                        <CountUpValue value={weekly.count} />
                        <span className="text-[var(--fs-muted)] text-[0.62em]">
                          {' / '}
                          {target}
                        </span>
                      </span>
                    )
                  }
                  label="אימונים"
                  size={30}
                />
                <DeltaChip delta={countDelta} format={String} />
              </div>
              <div className="min-w-0">
                <HeroStat
                  value={<CountUpValue value={weekly.volume} delay={0.06} format={formatVolume} />}
                  label="נפח (ק״ג)"
                  size={30}
                />
                <DeltaChip delta={volumeDelta} format={formatVolume} />
              </div>
              <div className="min-w-0">
                <HeroStat
                  value={<CountUpValue value={weekly.timeMin} delay={0.12} />}
                  label="דקות אימון"
                  size={30}
                />
                <DeltaChip delta={timeDelta} format={String} />
              </div>
            </div>

            {hasAnyDelta && (
              <p className="mt-3 mb-0 mx-0 text-xs leading-snug text-[var(--fs-muted)]">
                ההפרשים מול השבוע שעבר
              </p>
            )}
          </SectionCard>
        </div>

        <div className="lg:col-span-7 min-w-0">
          {answer ? (
            <StrengthSnapshotCard sessions={sessions} />
          ) : (
            <WeeklyRhythmCard sessions={sessions} target={target} />
          )}
        </div>
      </div>

      <SafeAiCardBoundary>
        <Suspense fallback={null}>
          <WeeklyDebriefCard
            sessions={sessions}
            recoveryLogs={recoveryHistory}
            trainingLoad={effectiveLoad}
          />
        </Suspense>
      </SafeAiCardBoundary>

      {/* Training Consistency Heatmap (16w mobile / 24w desktop) */}
      <ConsistencyHeatmapCard sessions={sessions} prs={prs} />

      {/* Row 2: Secondary trend / strength snapshot alongside Recent PRs on desktop */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start">
        <div className={`min-w-0 ${latestPRs.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
          {answer ? (
            <WeeklyRhythmCard sessions={sessions} target={target} />
          ) : (
            <StrengthSnapshotCard sessions={sessions} />
          )}
        </div>

        <OverviewRecentPRsCard latestPRs={latestPRs} />
      </div>

      <AdvancedSection
        id="overview-advanced"
        defaultOpenOnDesktop
        contentClassName="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start"
      >
        <Suspense fallback={null}>
          <div className="lg:col-span-2 min-w-0">
            <MuscleVolumeLandmarks sessions={sessions} />
          </div>
          <LevelCard />
          <ConsistencyScore sessions={sessions} />
          <MuscleDistribution sessions={sessions} />
          <MuscleBalanceInsight sessions={sessions} />
        </Suspense>
      </AdvancedSection>

      {activeAlert && (
        <SafeAiCardBoundary>
          <Suspense fallback={null}>
            <PlateauActionSheet
              isOpen={Boolean(activeAlert)}
              onClose={() => setActiveAlert(null)}
              alert={activeAlert}
              sessions={sessions}
              trainingLoad={effectiveLoad}
            />
          </Suspense>
        </SafeAiCardBoundary>
      )}
    </div>
  );
});
