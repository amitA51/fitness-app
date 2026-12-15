import { Flame, Sparkles, TrendingDown, TrendingUp, Trophy } from 'lucide-react';
import { Component, type ReactNode, memo, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlateauActionSheet } from '../../../components/ai/PlateauActionSheet';
import { WeeklyDebriefCard } from '../../../components/ai/WeeklyDebriefCard';
import { ConsistencyScore } from '../../../components/insights/ConsistencyScore';
import { MuscleBalanceInsight } from '../../../components/insights/MuscleBalanceInsight';
import { MuscleDistribution } from '../../../components/insights/MuscleDistribution';
import { MuscleVolumeLandmarks } from '../../../components/insights/MuscleVolumeLandmarks';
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
import { LevelCard } from '../components/LevelCard';
import { AdvancedSection, SectionCard } from '../components/SectionCard';
import { StrengthSnapshotCard } from '../components/StrengthSnapshotCard';
import { WeeklyRhythmCard } from '../components/WeeklyRhythmCard';
import {
  type ProgressAnswer,
  type StatDelta,
  isRecentPR,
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

/**
 * Text-safe zone color clearing WCAG AA (>=4.5:1) across Fresh Steel light,
 * Obsidian dark, and High-Contrast. Raw `--fs-accent` / `--fs-warn` are fill
 * tokens and fall below AA as small text on light surfaces.
 */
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

/** Natural Hebrew `ב` preposition attachment (Hebrew word → `ב`, Latin → `ב-`). */
function withHebrewIn(label: string): string {
  return `${/^[\u0590-\u05FF]/.test(label) ? 'ב' : 'ב-'}${label}`;
}

// The answer Progress opens on: one headline ("אתם מתקדמים" / "נתקעתם ב...")
// and one line of evidence. Plain text on the page, no card: the strength
// snapshot directly under it is the detail. The headline stays ink in both
// cases; only the evidence number carries a text-safe zone colour.
function ProgressAnswerLine({
  answer,
  onOpenPlateau,
}: {
  answer: ProgressAnswer;
  onOpenPlateau?: () => void;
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
    <section
      aria-labelledby="progress-answer"
      style={{ display: 'grid', gap: 6, paddingBlockStart: 4 }}
    >
      <span
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
          letterSpacing: '-0.01em',
          color: 'var(--fs-muted)',
        }}
      >
        כוח · 4 השבועות האחרונים
      </span>
      <h2
        id="progress-answer"
        style={{
          margin: 0,
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: 26,
          lineHeight: 1.15,
          letterSpacing: '-0.022em',
          color: 'var(--fs-ink)',
        }}
      >
        {answer.kind === 'progressing' ? (
          'אתם מתקדמים'
        ) : (
          <>
            נתקעתם <bdi>{inLabel}</bdi>
          </>
        )}
      </h2>
      <p
        style={{
          margin: 0,
          fontFamily: 'var(--font-body)',
          fontSize: 14,
          lineHeight: 1.45,
          letterSpacing: '-0.01em',
          color: 'var(--fs-muted)',
        }}
      >
        {answer.kind === 'progressing' ? (
          <>
            <bdi>{label}</bdi>{' '}
            <span
              className="kinetic-number"
              dir="ltr"
              style={{ fontWeight: 700, color: zoneTextColor('good') }}
            >
              +{answer.deltaKg}
            </span>{' '}
            ק״ג מול 4 השבועות הקודמים
          </>
        ) : answer.deltaKg < 0 ? (
          <>
            ירידה של{' '}
            <span
              className="kinetic-number"
              dir="ltr"
              style={{ fontWeight: 700, color: zoneTextColor('attention') }}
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
        <div style={{ paddingBlockStart: 4 }}>
          <button
            type="button"
            onClick={onOpenPlateau}
            className="focus-ring inline-flex items-center gap-2 transition-transform active:scale-[0.98] motion-reduce:active:scale-100"
            style={{
              minHeight: 44,
              paddingBlock: 8,
              paddingInline: 16,
              borderRadius: 'var(--radius-full)',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))',
              background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
              color: 'var(--fs-accent-text)',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            <Sparkles size={14} aria-hidden="true" />
            איך לשבור את הפלאטו? (AI)
          </button>
        </div>
      )}
    </section>
  );
}

// First-reveal count-up tween whose tweened text is written to its own node.
// Style-less so it inherits the surrounding HeroStat number treatment; the hook
// snaps to the final value under prefers-reduced-motion. Used as a HeroStat value.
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

// Mono "vs last week" delta chip. Color comes from the text-safe zone vocabulary
// (up=good/accent-text, down=attention/strength-text) — never lime. The chip owns
// the sign; `format` receives the absolute magnitude.
//
// A FLAT delta renders NOTHING. It used to print a bare muted "0" with no sign,
// no icon and no baseline under "אימונים", which read as the week's second
// number rather than as "same as last week".
function DeltaChip({ delta, format }: { delta: StatDelta; format: (v: number) => string }) {
  if (!delta.hasPrev || delta.diff === 0) return null;
  const color = zoneTextColor(delta.zone);
  const up = delta.diff > 0;
  return (
    <span
      className="mt-1 inline-flex items-center gap-1"
      style={{
        fontFamily: 'var(--font-mono)',
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: '-0.01em',
        color,
      }}
    >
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

export const OverviewTab = memo(function OverviewTab({
  sessions,
  prs,
  recoveryHistory = [],
  trainingLoad: trainingLoadProp,
}: {
  sessions: WorkoutSession[];
  prs: PersonalRecord[];
  recoveryHistory?: RecoveryLog[];
  trainingLoad?: TrainingLoadResult;
}) {
  const navigate = useNavigate();
  const [activeAlert, setActiveAlert] = useState<PlateauAlert | null>(null);

  const effectiveLoad = useMemo(
    () => trainingLoadProp ?? calculateTrainingLoad(sessions, recoveryHistory),
    [trainingLoadProp, sessions, recoveryHistory]
  );

  const plateauReport = useMemo(
    () => detectPlateausAndDeload(sessions, effectiveLoad),
    [sessions, effectiveLoad]
  );
  // ONE definition of "this week", shared with the home screen (utils/trainingWeek):
  // Sunday-based, completed sessions, volume from completed sets.
  const weekly = useMemo(() => summarizeWeeklyVolume(sessions), [sessions]);

  // Same target rule the home screen uses: a running program's stated
  // sessions/week beats the days/week the user declared in onboarding, which
  // beats the inferred median; `null` means "unknown" so the card prints a bare
  // count instead of a made-up denominator. Synchronous localStorage reads,
  // exactly as Dashboard does them — no fetch.
  const target = useMemo(() => {
    const progress = getProgress();
    const program = progress && progress.status !== 'completed' ? TRAINING_DAYS.length : null;
    return weeklyTarget(sessions, program ?? getDeclaredDaysPerWeek());
  }, [sessions]);

  // Unified streak math — same hook the Dashboard chip uses, so the two surfaces
  // can never drift apart. Read by the verdict line only: the week card no
  // longer prints a streak.
  const streak = useWorkoutStreak(sessions);

  const latestPRs = useMemo(() => recentPRs(prs, 2), [prs]);
  // "Am I progressing?" — from the same snapshot the strength card draws.
  const answer = useMemo(() => progressAnswer(strengthSnapshot(sessions, 3)), [sessions]);

  const verdict = useMemo(() => weekVerdict(weekly, streak.current), [weekly, streak.current]);
  const countDelta = useMemo(() => weeklyCountDelta(weekly), [weekly]);
  const volumeDelta = useMemo(() => weeklyVolumeDelta(weekly), [weekly]);
  const timeDelta = useMemo(() => weeklyTimeDelta(weekly), [weekly]);
  // The caption is only true if at least one chip actually rendered — a flat
  // delta now renders nothing at all.
  const hasAnyDelta = [countDelta, volumeDelta, timeDelta].some((d) => d.hasPrev && d.diff !== 0);

  if (sessions.length === 0) {
    return (
      <div className="page-stack" style={{ paddingBlockStart: 4 }}>
        <div className="section-heading">
          <h2 className="section-heading-title">סקירה</h2>
        </div>
        <div className="fs-surface-card-soft" style={{ border: '1px solid var(--color-border)' }}>
          <div className="flex flex-col items-center py-8 text-center gap-5 px-2">
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 9999,
                background: 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, var(--color-border))',
                color: 'var(--fs-accent-text)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <Trophy size={26} strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div style={{ display: 'grid', gap: 8, maxWidth: 300 }}>
              <h3
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: 24,
                  letterSpacing: '-0.022em',
                  color: 'var(--fs-ink)',
                  margin: 0,
                }}
              >
                האימון הראשון פותח את המעקב
              </h3>
              <p
                style={{
                  fontSize: 15,
                  color: 'var(--fs-muted)',
                  margin: 0,
                  lineHeight: 1.5,
                  letterSpacing: '-0.01em',
                }}
              >
                אחרי האימון הראשון יופיעו כאן סיכום שבועי, רצף, נפח ושיאים.
              </p>
            </div>
            <ol
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
                width: '100%',
                maxWidth: 300,
                display: 'grid',
                gap: 10,
                textAlign: 'start',
              }}
            >
              {['בחרו תבנית מוכנה', 'השלימו אימון אחד', 'חזרו לכאן לראות התקדמות'].map(
                (label, i) => (
                  <li key={label} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span
                      aria-hidden="true"
                      dir="ltr"
                      className="kinetic-number"
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 999,
                        background: 'color-mix(in srgb, var(--fs-accent) 12%, transparent)',
                        border:
                          '1px solid color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))',
                        color: 'var(--fs-accent-text)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 13,
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                    >
                      {i + 1}
                    </span>
                    <span
                      style={{
                        fontSize: 15,
                        fontWeight: 500,
                        letterSpacing: '-0.01em',
                        color: 'var(--fs-ink)',
                      }}
                    >
                      {label}
                    </span>
                  </li>
                )
              )}
            </ol>
            <button
              type="button"
              onClick={() => navigate('/templates')}
              className="start-workout-btn focus-ring motion-reduce:active:scale-100"
              style={{ maxWidth: 300, whiteSpace: 'nowrap' }}
            >
              בחרו תבנית והתחילו
            </button>
            <button
              type="button"
              onClick={() => navigate('/workout')}
              className="cta-ghost focus-ring motion-reduce:active:scale-100"
              style={{ whiteSpace: 'nowrap' }}
            >
              או אימון ריק
            </button>
          </div>
        </div>
      </div>
    );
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
    <div className="space-y-4 lg:space-y-6">
      {/* Opening editorial answer — full width above the desktop bento so paired
          cards underneath start on the exact same horizontal baseline. */}
      {answer ? (
        <ProgressAnswerLine
          answer={answer}
          onOpenPlateau={answer.kind === 'stalled' ? openStalledAnswerAlert : undefined}
        />
      ) : (
        <VerdictLine kicker="סיכום השבוע">
          {verdict.lead}
          <span
            className="kinetic-number"
            dir="ltr"
            style={{ fontWeight: 700, color: zoneTextColor(verdict.zone) }}
          >
            {verdict.count}
          </span>
          {verdict.tail}
        </VerdictLine>
      )}

      {/* Contextual deload CTA when systemic fatigue/ACWR triggers a deload alert */}
      {plateauReport.needsDeload && plateauReport.topAlert && answer?.kind !== 'stalled' && (
        <div>
          <button
            type="button"
            onClick={() => setActiveAlert(plateauReport.topAlert)}
            className="focus-ring inline-flex items-center gap-2 transition-transform active:scale-[0.98] motion-reduce:active:scale-100"
            style={{
              minHeight: 44,
              paddingBlock: 8,
              paddingInline: 16,
              borderRadius: 'var(--radius-full)',
              border:
                '1px solid color-mix(in srgb, var(--atmo-strength-accent) 45%, var(--color-border))',
              background: 'color-mix(in srgb, var(--atmo-strength-accent) 12%, var(--fs-surface))',
              color: 'var(--atmo-strength-text)',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            <Sparkles size={14} aria-hidden="true" />
            בנו לי שבוע דלואד (AI)
          </button>
        </div>
      )}

      {/* Row 1: Primary Weekly KPI card paired with Weekly Rhythm (or Strength
          Snapshot when backing the opening answer) on desktop. */}
      <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-stretch">
        <div className="lg:col-span-5 min-w-0 flex flex-col">
          <SectionCard style={{ border: '1px solid var(--color-border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBlockEnd: 14 }}>
              <Flame size={16} style={{ color: zoneTextColor(verdict.zone) }} aria-hidden="true" />
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  letterSpacing: '-0.01em',
                  color: 'var(--fs-muted)',
                }}
              >
                השבוע
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 12,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <HeroStat
                  value={
                    // "3 / 4" when a target is known, a bare "3" when it is not —
                    // an invented denominator is worse than no denominator.
                    target === null ? (
                      <CountUpValue value={weekly.count} />
                    ) : (
                      <span dir="ltr" className="kinetic-number" style={{ whiteSpace: 'nowrap' }}>
                        <CountUpValue value={weekly.count} />
                        <span style={{ color: 'var(--fs-muted)', fontSize: '0.62em' }}>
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
              <div style={{ minWidth: 0 }}>
                <HeroStat
                  value={<CountUpValue value={weekly.volume} delay={0.06} format={formatVolume} />}
                  label="נפח (ק״ג)"
                  size={30}
                />
                <DeltaChip delta={volumeDelta} format={formatVolume} />
              </div>
              <div style={{ minWidth: 0 }}>
                <HeroStat
                  value={<CountUpValue value={weekly.timeMin} delay={0.12} />}
                  label="דקות אימון"
                  size={30}
                />
                <DeltaChip delta={timeDelta} format={String} />
              </div>
            </div>

            {/* One caption for the whole delta row. Three chips with no stated
                baseline were three numbers nobody could interpret. */}
            {hasAnyDelta && (
              <p
                style={{
                  marginBlockStart: 12,
                  marginBlockEnd: 0,
                  marginInline: 0,
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  lineHeight: 1.4,
                  color: 'var(--fs-muted)',
                }}
              >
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

      {/* Opt-in AI Weekly Performance Debrief — below the weekly KPI row */}
      <SafeAiCardBoundary>
        <WeeklyDebriefCard
          sessions={sessions}
          recoveryLogs={recoveryHistory}
          trainingLoad={effectiveLoad}
        />
      </SafeAiCardBoundary>

      {/* Row 2: Secondary trend / strength snapshot alongside Recent PRs on desktop */}
      <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start">
        <div className={`min-w-0 ${latestPRs.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
          {answer ? (
            <WeeklyRhythmCard sessions={sessions} target={target} />
          ) : (
            <StrengthSnapshotCard sessions={sessions} />
          )}
        </div>

        {/* Recent PRs — pulled from the same prService source as the Strength board */}
        {latestPRs.length > 0 && (
          <div className="lg:col-span-5 min-w-0">
            <SectionCard style={{ border: '1px solid var(--color-border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBlockEnd: 12 }}>
                <Trophy size={15} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                    letterSpacing: '-0.01em',
                    color: 'var(--fs-muted)',
                  }}
                >
                  שיאים אחרונים
                </span>
              </div>
              <ul
                style={{
                  listStyle: 'none',
                  margin: 0,
                  padding: 0,
                  display: 'grid',
                  gap: 8,
                }}
              >
                {latestPRs.map((pr) => {
                  const fresh = isRecentPR(pr);
                  const displayExercise = pr.exerciseName.split('|')[0]?.trim() || pr.exerciseName;
                  return (
                    <li
                      key={pr.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        paddingBlock: 10,
                        paddingInline: 12,
                        background: 'var(--fs-surface-2)',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--color-border)',
                        // Trailing-edge accent: in RTL the visual trailing edge is the
                        // inline-end (left). Anchors the row without a full rail.
                        borderInlineEnd: '3px solid var(--fs-accent)',
                      }}
                    >
                      <span
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 13,
                          fontWeight: 600,
                          color: 'var(--fs-ink)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          minWidth: 0,
                        }}
                      >
                        <bdi>{displayExercise}</bdi>
                      </span>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'baseline',
                          gap: 6,
                          flexShrink: 0,
                        }}
                      >
                        {/* Lime dot ONLY when the PR was earned recently (celebration). */}
                        {fresh && (
                          <>
                            <span
                              aria-hidden="true"
                              title="שיא חדש"
                              style={{
                                alignSelf: 'center',
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                background: 'var(--fs-signal)',
                                border:
                                  '1px solid color-mix(in srgb, var(--fs-ink) 28%, transparent)',
                                marginInlineEnd: 2,
                              }}
                            />
                            <span className="sr-only">שיא חדש</span>
                          </>
                        )}
                        {/* Weight is the anchor — hero-like display number, LTR. */}
                        <span
                          className="kinetic-number"
                          dir="ltr"
                          style={{
                            fontFamily: 'var(--font-display)',
                            fontWeight: 700,
                            fontSize: 22,
                            lineHeight: 1,
                            letterSpacing: '-0.02em',
                            color: 'var(--fs-ink)',
                          }}
                        >
                          {pr.weight}
                        </span>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 11,
                            fontWeight: 700,
                            color: 'var(--fs-muted)',
                            letterSpacing: '-0.01em',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          ק״ג ×{' '}
                          <span dir="ltr" className="kinetic-number">
                            {pr.reps}
                          </span>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </SectionCard>
          </div>
        )}
      </div>

      {/* מתקדם — expanded automatically on desktop in a 2×2 analytics bento;
          collapsed on mobile so phone screens stay crisp and glanceable. */}
      <AdvancedSection
        id="overview-advanced"
        defaultOpenOnDesktop
        contentClassName="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-5 lg:items-start"
      >
        <div className="lg:col-span-2 min-w-0">
          <MuscleVolumeLandmarks sessions={sessions} />
        </div>
        <LevelCard />
        <ConsistencyScore sessions={sessions} />
        <MuscleDistribution sessions={sessions} />
        <MuscleBalanceInsight sessions={sessions} />
      </AdvancedSection>

      {activeAlert && (
        <SafeAiCardBoundary>
          <PlateauActionSheet
            isOpen={Boolean(activeAlert)}
            onClose={() => setActiveAlert(null)}
            alert={activeAlert}
            sessions={sessions}
            trainingLoad={effectiveLoad}
          />
        </SafeAiCardBoundary>
      )}
    </div>
  );
});
