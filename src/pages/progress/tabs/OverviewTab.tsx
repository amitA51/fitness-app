import { Flame, TrendingDown, TrendingUp, Trophy } from 'lucide-react';
import { memo, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConsistencyScore } from '../../../components/insights/ConsistencyScore';
import { MuscleBalanceInsight } from '../../../components/insights/MuscleBalanceInsight';
import { MuscleDistribution } from '../../../components/insights/MuscleDistribution';
import { VerdictLine, VerdictNumber } from '../../../components/insights/VerdictLine';
import { HeroStat } from '../../../components/ui/HeroStat';
import { useCountUp } from '../../../hooks/useCountUp';
import { useWorkoutStreak } from '../../../hooks/useWorkoutStreak';
import { TRAINING_DAYS, getProgress } from '../../../services/programProgressService';
import { getDeclaredDaysPerWeek } from '../../../services/trainingProfile';
import type { PersonalRecord, WorkoutSession } from '../../../types';
import { formatVolume } from '../../../utils/dateUtils';
import { weeklyTarget } from '../../../utils/trainingWeek';
import { zoneColor } from '../../../utils/zoneColor';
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

// The answer Progress opens on: one headline ("אתם מתקדמים" / "נתקעתם ב...")
// and one line of evidence. Plain text on the page, no card: the strength
// snapshot directly under it is the detail. The headline stays ink in both
// cases; only the evidence number carries a zone colour.
function ProgressAnswerLine({ answer }: { answer: ProgressAnswer }) {
  const label = exerciseLabel(answer.exerciseName);
  // Hebrew attaches the preposition; a Latin name gets a maqaf ("ב-Squat").
  const inLabel = `${/^[\u0590-\u05FF]/.test(label) ? 'ב' : 'ב-'}${label}`;
  const othersUp =
    answer.kind === 'stalled' && answer.othersUp > 0
      ? answer.othersUp === 1
        ? ' · תרגיל אחר עולה'
        : ` · ${answer.othersUp} תרגילים אחרים עולים`
      : '';

  return (
    <section aria-labelledby="progress-answer" style={{ display: 'grid', gap: 6, paddingTop: 4 }}>
      <span
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 10,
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
        {answer.kind === 'progressing' ? 'אתם מתקדמים' : `נתקעתם ${inLabel}`}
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
            {label} <VerdictNumber value={`+${answer.deltaKg}`} zone="good" /> ק״ג מול 4 השבועות
            הקודמים
          </>
        ) : answer.deltaKg < 0 ? (
          <>
            ירידה של <VerdictNumber value={Math.abs(answer.deltaKg)} zone="attention" /> ק״ג מול 4
            השבועות הקודמים{othersUp}
          </>
        ) : (
          <>אותו משקל כמו ב-4 השבועות הקודמים{othersUp}</>
        )}
      </p>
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
    <span ref={ref} dir="ltr">
      {format ? format(value) : value}
    </span>
  );
}

// Mono "vs last week" delta chip. Color comes from the zone vocabulary
// (up=good/accent, down=attention/warn) — never lime. The chip owns the sign;
// `format` receives the absolute magnitude.
//
// A FLAT delta renders NOTHING. It used to print a bare muted "0" with no sign,
// no icon and no baseline under "אימונים", which read as the week's second
// number rather than as "same as last week".
function DeltaChip({ delta, format }: { delta: StatDelta; format: (v: number) => string }) {
  if (!delta.hasPrev || delta.diff === 0) return null;
  const color = zoneColor(delta.zone);
  const up = delta.diff > 0;
  return (
    <span
      className="mt-1 inline-flex items-center gap-1"
      style={{
        fontFamily: 'var(--font-mono)',
        fontSize: 10,
        fontWeight: 700,
        letterSpacing: '-0.01em',
        color,
      }}
    >
      {up ? (
        <TrendingUp size={11} aria-hidden="true" />
      ) : (
        <TrendingDown size={11} aria-hidden="true" />
      )}
      <span dir="ltr">
        {up ? '+' : '−'}
        {format(Math.abs(delta.diff))}
      </span>
    </span>
  );
}

export const OverviewTab = memo(function OverviewTab({
  sessions,
  prs,
}: {
  sessions: WorkoutSession[];
  prs: PersonalRecord[];
}) {
  const navigate = useNavigate();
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
      <div className="page-stack" style={{ paddingTop: 4 }}>
        <div className="section-heading">
          <h2 className="section-heading-title">סקירה</h2>
        </div>
        <div className="fs-surface-card-soft">
          <div className="flex flex-col items-center py-8 text-center gap-5 px-2">
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 9999,
                background: 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
                color: 'var(--fs-accent)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <Trophy size={26} strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div style={{ display: 'grid', gap: 8, maxWidth: 300 }}>
              <p
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: 24,
                  letterSpacing: '-0.022em',
                  color: 'var(--fs-ink)',
                  margin: 0,
                }}
              >
                עדיין אין נתונים
              </p>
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
                      aria-hidden
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 999,
                        /* Accent-tinted ring (matches the FirstRunHero steps):
                           the flat surface fill vanished against the dark card. */
                        background: 'color-mix(in srgb, var(--fs-accent) 12%, transparent)',
                        border: '1px solid color-mix(in srgb, var(--fs-accent) 45%, transparent)',
                        color: 'var(--fs-accent-2)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 13,
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      {i + 1}
                    </span>
                    <span style={{ fontSize: 15, fontWeight: 500, letterSpacing: '-0.01em' }}>
                      {label}
                    </span>
                  </li>
                )
              )}
            </ol>
            <button
              type="button"
              onClick={() => navigate('/templates')}
              className="start-workout-btn"
              style={{ maxWidth: 300 }}
            >
              בחרו תבנית והתחילו
            </button>
            <button type="button" onClick={() => navigate('/workout')} className="cta-ghost">
              או אימון ריק
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 lg:space-y-6">
      {/* Row 1: Opening answer + Strength snapshot alongside Weekly KPI card on desktop */}
      <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start">
        <div className="space-y-4 lg:col-span-7 min-w-0">
          {answer ? (
            <>
              {/* The one answer, then its evidence: the lifts and how they moved. */}
              <ProgressAnswerLine answer={answer} />
              <StrengthSnapshotCard sessions={sessions} />
            </>
          ) : (
            // No lift with two comparable windows yet (a runner, a new lifter):
            // the week's attendance verdict is the honest opening line.
            <VerdictLine kicker="סיכום השבוע">
              {verdict.lead}
              <VerdictNumber value={verdict.count} zone={verdict.zone} />
              {verdict.tail}
            </VerdictLine>
          )}
        </div>

        {/* Weekly-review card: three numbers that answer "what did this week
            actually contain" — sessions against the target, volume, and time on
            the floor. */}
        <div className="lg:col-span-5 min-w-0">
          <SectionCard>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <Flame size={16} style={{ color: zoneColor(verdict.zone) }} aria-hidden="true" />
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 10,
                  letterSpacing: '-0.01em',
                  color: 'var(--fs-muted)',
                }}
              >
                השבוע
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
              <div style={{ minWidth: 0 }}>
                <HeroStat
                  value={
                    // "3 / 4" when a target is known, a bare "3" when it is not —
                    // an invented denominator is worse than no denominator.
                    target === null ? (
                      <CountUpValue value={weekly.count} />
                    ) : (
                      <span dir="ltr" style={{ whiteSpace: 'nowrap' }}>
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
                  label='נפח (ק"ג)'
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
                  margin: '12px 0 0',
                  fontFamily: 'var(--font-hebrew)',
                  fontSize: 11,
                  lineHeight: 1.4,
                  color: 'var(--fs-muted)',
                }}
              >
                ההפרשים מול השבוע שעבר
              </p>
            )}
          </SectionCard>
        </div>
      </div>

      {/* Row 2: Weekly Rhythm + Recent PRs side-by-side on desktop */}
      <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start">
        <div className="space-y-4 lg:col-span-7 min-w-0">
          {/* Eight weeks of rhythm — self-hides under two complete weeks. */}
          <WeeklyRhythmCard sessions={sessions} target={target} />

          {/* The lifts being trained, with their e1RM move — self-hides when no
              exercise has two training days in the window. Rendered at the top
              instead when it backs the opening answer. */}
          {!answer && <StrengthSnapshotCard sessions={sessions} />}
        </div>

        {/* Recent PRs — pulled from the same prService source as the Strength board */}
        {latestPRs.length > 0 && (
          <div className="lg:col-span-5 min-w-0">
            <SectionCard>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <Trophy size={14} style={{ color: 'var(--fs-accent)' }} />
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 10,
                    letterSpacing: '-0.01em',
                    color: 'var(--fs-muted)',
                  }}
                >
                  שיאים אחרונים
                </span>
              </div>
              <div style={{ display: 'grid', gap: 6 }}>
                {latestPRs.map((pr) => {
                  const fresh = isRecentPR(pr);
                  return (
                    <div
                      key={pr.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        padding: '10px 12px',
                        background: 'var(--fs-surface-2)',
                        borderRadius: 10,
                        // Trailing-edge accent: in RTL the visual trailing edge is the
                        // inline-end (left). Anchors the row without a full rail.
                        borderInlineEnd: '2px solid var(--fs-accent)',
                      }}
                    >
                      {/* Exercise name demoted: small, medium weight, muted. */}
                      <span
                        style={{
                          fontFamily: 'var(--font-hebrew)',
                          fontSize: 12,
                          fontWeight: 500,
                          color: 'var(--fs-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          minWidth: 0,
                        }}
                      >
                        {pr.exerciseName.split('|')[0]?.trim() || pr.exerciseName}
                      </span>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'baseline',
                          gap: 5,
                          flexShrink: 0,
                        }}
                      >
                        {/* Lime dot ONLY when the PR was earned recently (celebration). */}
                        {fresh && (
                          <span
                            aria-label="שיא חדש"
                            style={{
                              alignSelf: 'center',
                              width: 7,
                              height: 7,
                              borderRadius: '50%',
                              background: 'var(--fs-signal)',
                              marginInlineEnd: 2,
                            }}
                          />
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
                            fontSize: 9,
                            fontWeight: 700,
                            color: 'var(--fs-muted)',
                            letterSpacing: '-0.01em',
                          }}
                        >
                          ק"ג × {pr.reps}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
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
        <LevelCard />
        <ConsistencyScore sessions={sessions} />
        <MuscleDistribution sessions={sessions} />
        <MuscleBalanceInsight sessions={sessions} />
      </AdvancedSection>
    </div>
  );
});
