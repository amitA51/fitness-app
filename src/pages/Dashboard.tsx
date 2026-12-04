/**
 * SparkOS Fitness — Dashboard (Fresh Steel)
 * Lean home: entry point + one primary CTA + glanceable weekly summary.
 * Deep analytics (consistency, muscle distribution, full history) live in Progress.
 */

import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  Dumbbell,
  Play,
  RefreshCw,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { COACH_INTENT_KEY } from '../appOnboarding';
import { CoachRequestCard } from '../components/coach/CoachRequestCard';
import { DashboardHeader } from '../components/dashboard/DashboardHeader';
import { InsightCard } from '../components/dashboard/InsightCard';
import { LastWorkoutCard } from '../components/dashboard/LastWorkoutCard';
import { ProgramCard } from '../components/dashboard/ProgramCard';
import { RunningNextRow } from '../components/dashboard/RunningNextRow';
import { StartWorkoutSheet } from '../components/dashboard/StartWorkoutSheet';
import { TemplateStrip } from '../components/dashboard/TemplateQuickStart';
import { TodaysWorkoutCard } from '../components/dashboard/TodaysWorkoutCard';
import { WeekHero } from '../components/dashboard/WeekHero';
import { WeeklyGrid } from '../components/dashboard/WeeklyGrid';
import { WorkoutStreak } from '../components/dashboard/WorkoutStreak';
import { computeHomeStats, headerSubtitle } from '../components/dashboard/homeStats';
import { pickDashboardInsight } from '../components/dashboard/insightPicker';
import { CoachMark } from '../components/guidance/CoachMark';
import { FadeIn } from '../components/motion/FadeIn';
import { Button } from '../components/ui/Button';
import { SkeletonBox } from '../components/ui/SkeletonLoader';
import { Z_INDEX } from '../constants/zIndex';
import { useAuth } from '../contexts/AuthContext';
import { useCoach } from '../contexts/CoachContext';
import { useData } from '../contexts/DataContext';
import { useFitnessInsights } from '../hooks/fitness/useFitnessInsights';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import { COACH_LINK_STATE_EVENT } from '../services/coach/coachLinkEvents';
import { getCoachLinkState } from '../services/coach/messageService';
import { listMyCoaches } from '../services/coach/relationshipService';
import { type ScheduledWorkout, getMySchedule } from '../services/coach/scheduleService';
import { onWorkoutSaved } from '../services/dataEvents';
import { TRAINING_DAYS, getProgress } from '../services/programProgressService';
import { getCurrentUser } from '../services/supabaseAuth';
import {
  getDeclaredDaysPerWeek,
  getTrainingInterests,
  leadsWithCardio,
} from '../services/trainingProfile';
import { getWorkoutTemplates } from '../services/workoutDb';
import type { WorkoutTemplate } from '../types';
import { toLocalDateStr } from '../utils/dateUtils';
import { logger } from '../utils/logger';

// The embedded week strip shows the current week only — no week paging.
const noop = () => {};

// ── The coach's plan, as the home screen needs it ─────────────────────────────
// A coached trainee's home answers "what does my coach want from me": today's
// coach workout leads, else the next one the coach planned. Self-guided users
// (most users) never trigger the schedule read — the cached coach-link probe
// (shared with the unread badge and TodaysWorkoutCard) answers "nobody" first.

/** How far ahead the home looks for the coach's next planned workout. */
const COACH_PLAN_LOOKAHEAD_DAYS = 14;

interface CoachPlan {
  /** An active coach link is KNOWN. Unknown (offline, failed probe) reads as false. */
  coached: boolean;
  /** This trainee's schedule rows from today on, oldest first. */
  rows: readonly ScheduledWorkout[];
}

const NO_COACH_PLAN: CoachPlan = { coached: false, rows: [] };

function useCoachPlan(refreshKey = 0): CoachPlan {
  const [plan, setPlan] = useState<CoachPlan>(NO_COACH_PLAN);

  useEffect(() => {
    // refreshKey triggers a deliberate re-read when a skip or undo lands.
    void refreshKey;
    let active = true;
    const load = async () => {
      try {
        const link = await getCoachLinkState();
        // Unknown: keep what we had (the home stays as it was).
        if (!active || link === null) return;
        if (link.coachIds.length === 0) {
          setPlan(NO_COACH_PLAN);
          return;
        }
        const now = new Date();
        const until = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() + COACH_PLAN_LOOKAHEAD_DAYS - 1
        );
        // getMySchedule answers [] on a failed read: the calm state, not an error.
        const rows = await getMySchedule(toLocalDateStr(now), toLocalDateStr(until));
        if (active) setPlan({ coached: true, rows });
      } catch (err) {
        logger.db.warn('Coach plan for home could not be read (non-fatal)', err);
      }
    };
    const onLinkStateChange = () => void load();
    void load();
    // A coach link made or ended on this device, or a failed probe that now has
    // an answer: read the plan again.
    window.addEventListener(COACH_LINK_STATE_EVENT, onLinkStateChange);
    return () => {
      active = false;
      window.removeEventListener(COACH_LINK_STATE_EVENT, onLinkStateChange);
    };
  }, [refreshKey]);

  return plan;
}

type CoachFocus =
  | { kind: 'today'; title: string | null }
  | { kind: 'next'; title: string | null; date: string }
  | { kind: 'none' };

/**
 * What the coach planned that the home should point at.
 *   today — a planned coach workout today AND TodaysWorkoutCard is showing it
 *           (its own signal), so its start button can be the one primary action.
 *           A card that failed or is still loading must not lose the page its
 *           start button, so a row alone is not enough.
 *   next  — nothing left to do today: the next planned workout, if any.
 *   none  — not coached, nothing planned, or today's card is not up yet.
 */
function pickCoachFocus(plan: CoachPlan, cardShowsToday: boolean, today: string): CoachFocus {
  if (!plan.coached) return { kind: 'none' };
  const planned = plan.rows.filter((r) => r.status === 'planned');
  const todayRow = planned.find((r) => r.scheduledDate === today);
  if (todayRow) {
    return cardShowsToday
      ? { kind: 'today', title: todayRow.title?.trim() || null }
      : { kind: 'none' };
  }
  const next = planned.find((r) => r.scheduledDate > today);
  if (!next) return { kind: 'none' };
  return { kind: 'next', title: next.title?.trim() || null, date: next.scheduledDate };
}

/** A workout name inside a Hebrew sentence keeps its own direction (FSI…PDI). */
const isolate = (text: string): string => `\u2068${text}\u2069`;

/** When a future YYYY-MM-DD is, as a trainee says it: מחר / ביום שלישי / ב־5 בנובמבר. */
function upcomingDayLabel(dateKey: string, now: Date): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((date.getTime() - startOfToday.getTime()) / 86_400_000);
  if (days === 1) return 'מחר';
  if (days > 1 && days < 7) return `ב${date.toLocaleDateString('he-IL', { weekday: 'long' })}`;
  return `ב־${date.toLocaleDateString('he-IL', { day: 'numeric', month: 'long' })}`;
}

/** The masthead line for a coach focus, or null to keep the usual one. */
function coachHeaderLine(focus: CoachFocus, now: Date): string | null {
  if (focus.kind === 'today') {
    return focus.title ? `היום: ${isolate(focus.title)} מהמאמן` : 'היום: אימון מהמאמן';
  }
  if (focus.kind === 'next') {
    const when = upcomingDayLabel(focus.date, now);
    return focus.title
      ? `האימון הבא מהמאמן: ${isolate(focus.title)}, ${when}`
      : `האימון הבא מהמאמן: ${when}`;
  }
  return null;
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [isStartSheetOpen, setIsStartSheetOpen] = useState(false);
  // First-load skeleton gate: only show the page skeleton on the very first
  // mount-load, never on pull-to-refresh (which keeps the populated page).
  const hasLoadedOnce = useRef(false);

  const { sessions: dataContextSessions, refreshData, loading: dataLoading } = useData();
  const {
    workoutSessions,
    weekOverWeekDeltas,
    muscleGroups,
    allPRs,
    error: insightsError,
  } = useFitnessInsights(dataContextSessions);

  // One locally-computed insight (progression → neglected muscle). Pure math
  // over the already-aggregated insights — no AI calls here. Returns null when
  // nothing real qualifies, and InsightCard then renders nothing.
  const dashboardInsight = useMemo(
    () => pickDashboardInsight({ weekOverWeekDeltas, muscleGroups }),
    [weekOverWeekDeltas, muscleGroups]
  );

  const [templatesError, setTemplatesError] = useState(false);
  const loadTemplates = useCallback(async () => {
    try {
      setTemplates(await getWorkoutTemplates());
      setTemplatesError(false);
    } catch (err) {
      logger.workout.warn('Failed to load templates on dashboard', err);
      setTemplatesError(true);
    }
  }, []);

  const { isPulling, isRefreshing, pullDistance, threshold, handlers } = usePullToRefresh({
    onRefresh: async () => {
      await Promise.all([refreshData(), loadTemplates()]);
    },
    threshold: 80,
  });

  useEffect(() => {
    loadTemplates();
    return onWorkoutSaved(loadTemplates);
  }, [loadTemplates]);

  // Mark the first successful data load so the skeleton only shows on the very
  // first mount, not on subsequent pull-to-refreshes.
  useEffect(() => {
    if (!dataLoading) hasLoadedOnce.current = true;
  }, [dataLoading]);

  // Single source of completed sessions — all derived calcs feed from this so
  // we don't re-filter the same array in several memos.
  const completedSessions = useMemo(
    () => workoutSessions.filter((s) => s.status === 'completed'),
    [workoutSessions]
  );

  // Zero-session trainees get a composed first-run hero instead of the stack of
  // self-hidden cards (avoids the empty-calendar / duplicate "start" collision).
  const hasAnySession = completedSessions.length > 0;
  // Show the dashboard-shaped skeleton only on the first mount-load.
  const showSkeleton = dataLoading && !hasLoadedOnce.current;

  // ProgramCard vs TodaysWorkoutCard: exactly ONE "next workout" block. The
  // coach-scheduled card reports when it actually has something for today, and
  // the self-guided program card stands down for as long as it does.
  const [hasCoachSchedule, setHasCoachSchedule] = useState(false);
  const handleScheduleChange = useCallback((has: boolean) => setHasCoachSchedule(has), []);
  // Bumped when the trainee skips today's coach workout or undoes the skip, so
  // the home's own plan read follows at once (T-165 follow-up).
  const [coachPlanKey, setCoachPlanKey] = useState(0);
  const handleCoachScheduleChanged = useCallback(() => setCoachPlanKey((k) => k + 1), []);

  // A coached trainee with the coach's workout planned today: that card's start
  // button is the one primary action. The mint start slab and the first-run hero
  // (whose mint "בחרו תבנית מוכנה" was louder than the coach's own start) step
  // down to one quiet line, and the masthead names the coach's workout.
  const coachPlan = useCoachPlan(coachPlanKey);
  const coachFocus = pickCoachFocus(coachPlan, hasCoachSchedule, toLocalDateStr(new Date()));
  const coachLeadsToday = coachFocus.kind === 'today';

  // The zero-session first-run hero owns the start CTA + explanation; when it is
  // showing, the masthead start CTA above would be a second identical mint button.
  const showFirstRunHero = !showSkeleton && !insightsError && !hasAnySession && !coachLeadsToday;

  const sortedTemplates = useMemo(() => {
    return [...templates.filter((t) => t.isFavorite), ...templates.filter((t) => !t.isFavorite)];
  }, [templates]);

  const lastUsedTemplate = useMemo(() => {
    const completed = [...templates].filter((t) => t.lastUsed);
    if (completed.length === 0) return null;
    completed.sort((a, b) => {
      const ta = a.lastUsed ? new Date(a.lastUsed).getTime() : 0;
      const tb = b.lastUsed ? new Date(b.lastUsed).getTime() : 0;
      return tb - ta;
    });
    return completed[0] ?? null;
  }, [templates]);

  // ── Start-workout flow ──────────────────────────────────────────────────────
  // One primary CTA opens a choice sheet (continue last / pick template / empty).
  const openStartSheet = useCallback(() => setIsStartSheetOpen(true), []);
  const closeStartSheet = useCallback(() => setIsStartSheetOpen(false), []);

  const handleContinueLast = useCallback(() => {
    setIsStartSheetOpen(false);
    if (lastUsedTemplate) navigate(`/workout/${lastUsedTemplate.id}`);
  }, [lastUsedTemplate, navigate]);

  const handlePickTemplate = useCallback(() => {
    setIsStartSheetOpen(false);
    navigate('/templates');
  }, [navigate]);

  const handleEmptyWorkout = useCallback(() => {
    setIsStartSheetOpen(false);
    // Skip the PreWorkout welcome and land straight on the exercise selector —
    // "אימון ריק" means "add exercises as you go", so a second start tap is friction.
    navigate('/workout', { state: { startEmpty: true } });
  }, [navigate]);

  const handleCardio = useCallback(() => {
    setIsStartSheetOpen(false);
    navigate('/cardio');
  }, [navigate]);

  const goToHistory = useCallback(
    () => navigate('/progress', { state: { tab: 'workouts', subTab: 'history' } }),
    [navigate]
  );

  // Completed only: an abandoned/in-progress session started today must not
  // light up the "פעיל היום" chip or relabel the CTA to "אימון נוסף".
  const hasSessionToday = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const d = now.getDate();
    return completedSessions.some((s) => {
      const sd = new Date(s.startTime);
      return sd.getFullYear() === y && sd.getMonth() === m && sd.getDate() === d;
    });
  }, [completedSessions]);

  const handleNavigate = useCallback((path: string) => navigate(path), [navigate]);
  const goToTemplates = useCallback(() => navigate('/templates'), [navigate]);

  // ── The training numbers this screen used to hide ────────────────────────────
  // One pure pass (src/components/dashboard/homeStats.ts) over sessions the page
  // has ALREADY loaded: this week's count, an honest weekly target, the volume
  // signal, and the last-session recap. Templates only name the last session;
  // allPRs is the locally-aggregated PR list, so the PR mention costs no query.
  // A stated plan beats an inferred habit: while the structured program is
  // running, its own sessions/week is the weekly target. Synchronous localStorage
  // read (the same one ProgramCard does) — no fetch, no catalog import.
  const programSessionsPerWeek = useMemo(() => {
    const progress = getProgress();
    return progress && progress.status !== 'completed' ? TRAINING_DAYS.length : null;
  }, []);
  // A running program is today's plan; a not-started one is only an invitation.
  const programActive = programSessionsPerWeek !== null;
  // The weekly target: the program's own sessions/week, else the days/week the
  // user declared in onboarding, else (inside computeHomeStats) their habit.
  const declaredSessionsPerWeek = useMemo(
    () => programSessionsPerWeek ?? getDeclaredDaysPerWeek(),
    [programSessionsPerWeek]
  );
  // A user who said they train for cardio and not strength sees the next run
  // before the strength program card.
  const cardioFirst = useMemo(() => leadsWithCardio(getTrainingInterests()), []);
  // Written by onboarding's "אני מאמן/ת" answer (appOnboarding COACH_INTENT_KEY).
  const hasCoachIntent = useMemo(() => {
    try {
      return localStorage.getItem(COACH_INTENT_KEY) === 'true';
    } catch {
      return false;
    }
  }, []);

  const homeStats = useMemo(
    () =>
      computeHomeStats({
        sessions: completedSessions,
        templates,
        records: allPRs,
        programSessionsPerWeek: declaredSessionsPerWeek,
      }),
    [completedSessions, templates, allPRs, declaredSessionsPerWeek]
  );

  // A returning trainee reads a fact in the masthead ("אימון אחרון אתמול · 3
  // אימונים השבוע"); first-run keeps the onboarding instruction. A coached
  // trainee reads the coach's plan instead: today's workout, else the next one.
  const headerLine =
    coachHeaderLine(coachFocus, new Date()) ?? (hasAnySession ? headerSubtitle(homeStats) : null);

  // The novice hint is onboarding, not furniture — it retires once the trainee
  // has clearly learned the flow. It points at the start slab, which is not
  // there while the coach's workout leads.
  const showNoviceHint = hasAnySession && completedSessions.length < 3 && !coachLeadsToday;

  return (
    <div
      dir="rtl"
      className="ambient-mesh ambient-mesh-soft"
      style={{
        background: 'var(--fs-bg)',
        minHeight: '100dvh',
        touchAction: 'pan-y',
        WebkitOverflowScrolling: 'touch',
        // No bottom padding here on purpose: the inner `.page-shell` column
        // already carries the fixed-nav clearance. Paying it on both layers
        // stacked ~204px of dead space under the last card.
      }}
      {...handlers}
    >
      {/* Pull-to-refresh indicator */}
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          // Floats above the sticky header; uses the shared scale (was an
          // off-scale 9999) and stays below modals/toasts.
          zIndex: Z_INDEX.overlay,
          height: pullDistance > 0 ? Math.min(pullDistance, threshold * 1.5) : 0,
          overflow: 'hidden',
          transition: isPulling && !isRefreshing ? 'none' : 'height 0.3s ease',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'none',
        }}
      >
        <div
          className={`glass-surface ${pullDistance > threshold || isRefreshing ? 'accent-glow' : ''}`}
          style={{
            width: 44,
            height: 44,
            borderRadius: 999,
            display: 'grid',
            placeItems: 'center',
            opacity: isRefreshing
              ? 1
              : pullDistance > 20
                ? Math.min(pullDistance / threshold, 1)
                : 0,
            transform: `scale(${isRefreshing ? 1 : Math.min(pullDistance / (threshold * 0.8), 1)})`,
            transition: 'opacity 0.2s, transform 0.2s',
            animation: isRefreshing ? 'spin 1.2s linear infinite' : 'none',
          }}
        >
          <svg width={44} height={44} viewBox="0 0 44 44" aria-hidden="true">
            <circle className="ring-track" cx={22} cy={22} r={18} fill="none" strokeWidth={4} />
            <circle
              className="ring-progress"
              cx={22}
              cy={22}
              r={18}
              fill="none"
              strokeWidth={4}
              strokeDasharray={2 * Math.PI * 18}
              strokeDashoffset={
                2 * Math.PI * 18 * (1 - (isRefreshing ? 1 : Math.min(pullDistance / threshold, 1)))
              }
              transform="rotate(-90 22 22)"
            />
          </svg>
        </div>
      </div>

      <DashboardHeader hasSessionToday={hasSessionToday} subtitle={headerLine} />

      <div className="page-shell page-shell--wide" style={{ paddingTop: 8 }}>
        <div className="page-stack-loose">
          {/* 0. The coach's workout for today, when one is scheduled — the most
              specific answer to "what do I do today", so it leads. Renders
              nothing for guests, self-guided users and on any load error. */}
          <TodaysWorkoutCard
            onHasScheduleChange={handleScheduleChange}
            onScheduleChanged={handleCoachScheduleChanged}
          />

          {/* 1. Primary CTA — opens the start-workout choice sheet. Suppressed on
              first-run (FirstRunHero owns the start action). While the coach's
              workout leads (the card above), it is one quiet line instead. */}
          {!showFirstRunHero && coachLeadsToday && (
            <button
              type="button"
              onClick={openStartSheet}
              className="cta-ghost focus-ring"
              aria-haspopup="dialog"
              aria-expanded={isStartSheetOpen}
              style={{ width: '100%', gap: 6 }}
            >
              בחירת אימון אחר
              <ChevronLeft size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
            </button>
          )}
          {!showFirstRunHero && !coachLeadsToday && (
            <button
              type="button"
              onClick={openStartSheet}
              className="home-start-cta focus-ring"
              aria-haspopup="dialog"
              aria-expanded={isStartSheetOpen}
              aria-label={hasSessionToday ? 'אימון נוסף' : 'התחלת אימון'}
            >
              <span style={{ display: 'grid', gap: 4, textAlign: 'start', minWidth: 0 }}>
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontWeight: 700,
                    fontSize: 20,
                    letterSpacing: '-0.02em',
                    lineHeight: 1.15,
                  }}
                >
                  {hasSessionToday ? 'אימון נוסף' : 'התחלת אימון'}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    fontWeight: 500,
                    letterSpacing: '-0.01em',
                    opacity: 0.88,
                    lineHeight: 1.3,
                  }}
                >
                  {hasSessionToday
                    ? 'לחצו לבחירת תבנית או אימון ריק'
                    : 'תבנית מוכנה · או אימון ריק'}
                </span>
              </span>
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 44,
                  height: 44,
                  borderRadius: 9999,
                  background: 'var(--fs-primary)',
                  color: 'var(--color-ink-on-dark)',
                  flexShrink: 0,
                }}
              >
                {/* Play/forward glyph — this opens the workout runner, it is NOT
                    a back affordance (vision QA flagged the arrow as confusing
                    on a home screen). RTL: forward = left. */}
                <Play size={20} aria-hidden="true" style={{ transform: 'scaleX(-1)' }} />
              </span>
            </button>
          )}

          {showNoviceHint && (
            <CoachMark hintKey="hintDashboard" dismissLabel="הבנתי" dismissAriaLabel="הבנתי, סגירה">
              לחצו על הכפתור למעלה — בחרו תבנית או אימון ריק, והאפליקציה תנחה אתכם בסטים.
            </CoachMark>
          )}

          {showSkeleton ? (
            <DashboardSkeleton hasTemplatesSection={templatesError || sortedTemplates.length > 0} />
          ) : insightsError && !hasAnySession ? (
            <InsightErrorChip message={insightsError} onRetry={refreshData} />
          ) : !hasAnySession ? (
            <>
              {/* A coach-to-be has just finished onboarding with zero workouts:
                  this is exactly when the coach-account path matters most. */}
              {hasCoachIntent && <CoachIntentEntry />}
              {!coachLeadsToday && (
                <div className="lg:max-w-2xl lg:mx-auto w-full">
                  <FirstRunHero
                    onStartTemplate={goToTemplates}
                    onStartEmpty={handleEmptyWorkout}
                    onCardio={handleCardio}
                    hasCoach={coachPlan.coached}
                  />
                </div>
              )}
            </>
          ) : (
            renderPopulatedBody()
          )}
        </div>

        <StartWorkoutSheet
          isOpen={isStartSheetOpen}
          onClose={closeStartSheet}
          lastUsedTemplate={lastUsedTemplate}
          onContinueLast={handleContinueLast}
          onPickTemplate={handlePickTemplate}
          onEmptyWorkout={handleEmptyWorkout}
          onCardio={handleCardio}
        />
      </div>
    </div>
  );

  // The full populated body, in the order the brief asks of this screen:
  //   TODAY  — the week (count + which days) and today's plan, in the first
  //            screenful together with the start CTA above.
  //   LATER  — recap, streak, templates, insight, discovery: below the fold.
  // Insertion points for other workers are the two marked groups below; add a
  // block to TODAY only if it changes what the trainee does in the next hour.
  function renderPopulatedBody() {
    return (
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        {insightsError && (
          <div className="lg:col-span-12">
            <InsightErrorChip message={insightsError} onRetry={refreshData} />
          </div>
        )}

        {/* Primary desktop column (inline-start, 8/12): Weekly progress, recent workout, quick-start templates */}
        <div className="flex flex-col gap-5 lg:col-span-8 min-w-0">
          {/* ── TODAY ─────────────────────────────────────────────────────────── */}
          {/* The week: sessions vs target as the largest number, and the seven
              day cells in place of a progress bar. Older weeks are history, one
              tap away (Progress → אימונים → היסטוריה). */}
          <WeekHero
            sessions={homeStats.thisWeek}
            target={homeStats.target}
            volumeDeltaPct={homeStats.volumeDeltaPct}
            distanceKm={homeStats.weekDistanceKm}
            strip={
              <WeeklyGrid
                compact
                sessions={workoutSessions}
                weekOffset={0}
                onPrevWeek={noop}
                onNextWeek={noop}
              />
            }
            historyAction={{ label: 'כל ההיסטוריה', onClick: goToHistory }}
          />

          {/* ── LATER (main stream) ──────────────────────────────────────────── */}
          {homeStats.lastWorkout && <LastWorkoutCard recap={homeStats.lastWorkout} />}

          {templatesError ? (
            <section className="section-block">
              <SectionTitle
                text="תבניות"
                action={{ label: 'כל התבניות', onClick: goToTemplates }}
              />
              <InsightErrorChip message="לא הצלחנו לטעון את התבניות" onRetry={loadTemplates} />
            </section>
          ) : sortedTemplates.length > 0 ? (
            <section className="section-block">
              <SectionTitle
                text="תבניות"
                action={{ label: 'כל התבניות', onClick: goToTemplates }}
              />
              <TemplateStrip templates={sortedTemplates} onNavigate={handleNavigate} />
            </section>
          ) : null}
        </div>

        {/* Secondary desktop rail (inline-end, 4/12): Plan, Streak, Insight, Coach */}
        <div className="flex flex-col gap-5 lg:col-span-4 min-w-0">
          {/* Today's plan — exactly ONE next-workout block. The coach's schedule
              (top of the page) wins over a running self-guided program. Someone
              who trains for cardio and not strength sees the next run first. */}
          {cardioFirst && <RunningNextRow />}
          {programActive && !hasCoachSchedule && <ProgramCard />}
          {!cardioFirst && <RunningNextRow />}

          <WorkoutStreak sessions={workoutSessions} />

          {/* Insight last: analytics inform, they don't gate the path to action
              (Strong/Hevy order — actions before insights). */}
          <InsightCard insight={dashboardInsight} />

          {/* No program running: the program card is an invitation, not today's
              plan, so it waits down here instead of sitting above the fold. */}
          {!programActive && !hasCoachSchedule && <ProgramCard />}

          {/* Someone who answered "אני מאמן/ת" in onboarding is not looking for a
              coach: they get the coach-account request instead. */}
          {hasCoachIntent ? <CoachIntentEntry /> : <FindCoachCard />}
        </div>
      </div>
    );
  }
}

// ── InsightErrorChip — compact inline error for the insight/rings cluster ─────
// Surfaces useFitnessInsights.error (previously never read) with a retry that
// re-runs refreshData() instead of silently rendering nothing.
const InsightErrorChip = memo(function InsightErrorChip({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      style={{
        marginTop: 16,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '12px 16px',
        background: 'var(--fs-surface)',
        border: '1px solid var(--fs-surface-2)',
        borderRadius: 'var(--radius-card)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <AlertTriangle
        size={18}
        aria-hidden="true"
        style={{ color: 'var(--fs-warn)', flexShrink: 0 }}
      />
      <span
        style={{
          flex: 1,
          minWidth: 0,
          fontFamily: 'var(--font-body)',
          fontSize: 13,
          color: 'var(--fs-ink)',
          lineHeight: 1.3,
        }}
      >
        {message}
      </span>
      <button
        type="button"
        onClick={onRetry}
        className="focus-ring active:scale-[0.98]"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          flexShrink: 0,
          minHeight: 44,
          padding: '8px 12px',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          fontFamily: 'var(--font-mono)',
          fontSize: 10,
          letterSpacing: '-0.01em',
          color: 'var(--fs-accent-2)',
        }}
      >
        <RefreshCw size={14} aria-hidden="true" />
        נסו שוב
      </button>
    </div>
  );
});

// ── FirstRunHero — composed zero-session guidance (replaces the self-hidden
// card stack for brand-new users). Answers "what do I do now?" with numbered
// steps + a recommended primary path (template library) and a secondary empty
// start. ────────────────────────────────────────────────────────────────────
const FIRST_RUN_STEPS = [
  { n: '1', label: 'בחרו תבנית מוכנה (מומלץ)' },
  { n: '2', label: 'הזינו משקל וחזרות בכל סט' },
  { n: '3', label: 'סיימו — ותראו התקדמות כאן' },
] as const;

const FirstRunHero = memo(function FirstRunHero({
  onStartTemplate,
  onStartEmpty,
  onCardio,
  hasCoach = false,
}: {
  /** Recommended path: open template library with ready exercises. */
  onStartTemplate: () => void;
  /** Secondary path: blank workout (add exercises as you go). */
  onStartEmpty: () => void;
  /** Runners: the cardio screen. */
  onCardio: () => void;
  /** Already linked to a coach: the "יש לכם קוד מאמן?" link asks nothing of them. */
  hasCoach?: boolean;
}) {
  return (
    <FadeIn>
      <section
        aria-label="התחלה מהירה — האימון הראשון"
        className="fs-surface-card-soft"
        style={{
          padding: '28px 22px',
          display: 'grid',
          gap: 20,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 52,
            height: 52,
            borderRadius: 9999,
            background: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
            color: 'var(--fs-accent)',
          }}
        >
          <Sparkles size={24} strokeWidth={1.75} />
        </span>
        <div style={{ display: 'grid', gap: 8 }}>
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 28,
              lineHeight: 1.12,
              letterSpacing: '-0.022em',
              color: 'var(--fs-ink)',
              margin: 0,
            }}
          >
            מה עושים עכשיו?
          </h2>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 15,
              lineHeight: 1.47,
              letterSpacing: '-0.01em',
              color: 'var(--fs-muted)',
              margin: 0,
            }}
          >
            התחילו באימון ראשון — מומלץ תבנית מוכנה עם תרגילים. אחרי שתסיימו יופיעו כאן הטבעות, הרצף
            והתובנות.
          </p>
        </div>

        {/* Numbered steps — explicit mental model before any tap */}
        <ol
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'grid',
            gap: 12,
          }}
        >
          {FIRST_RUN_STEPS.map((step) => (
            <li
              key={step.n}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 28,
                  height: 28,
                  flexShrink: 0,
                  borderRadius: 999,
                  /* Accent-tinted ring instead of a flat surface fill — the
                     circle reads on BOTH themes without glare in dark. */
                  background: 'color-mix(in srgb, var(--fs-accent) 12%, transparent)',
                  border: '1px solid color-mix(in srgb, var(--fs-accent) 45%, transparent)',
                  color: 'var(--fs-accent-2)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                {step.n}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 15,
                  fontWeight: 500,
                  color: 'var(--fs-ink)',
                  lineHeight: 1.35,
                  letterSpacing: '-0.01em',
                }}
              >
                {step.label}
              </span>
            </li>
          ))}
        </ol>

        {/* Primary: recommended template path */}
        <button
          type="button"
          onClick={onStartTemplate}
          className="start-workout-btn active:scale-[0.98] focus-ring"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            width: '100%',
            minHeight: 56,
            padding: '14px 22px',
            marginTop: 0,
          }}
        >
          <Dumbbell size={18} aria-hidden="true" strokeWidth={2} />
          בחרו תבנית מוכנה
        </button>

        {/* Secondary: empty workout */}
        <button type="button" onClick={onStartEmpty} className="cta-secondary focus-ring">
          התחילו בלי תבנית
        </button>

        {/* Runners and every other sport land here: the cardio screen, one tap away. */}
        <button
          type="button"
          onClick={onCardio}
          className="cta-ghost focus-ring"
          style={{ width: '100%' }}
        >
          ריצה, יוגה, פאדל ועוד
          <ChevronLeft size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
        </button>

        {!hasCoach && (
          <Link
            to="/my-coach"
            className="cta-ghost focus-ring"
            style={{ width: '100%', textDecoration: 'none' }}
          >
            יש לכם קוד מאמן?
            <ChevronLeft size={14} aria-hidden="true" style={{ flexShrink: 0 }} />
          </Link>
        )}
      </section>
    </FadeIn>
  );
});

// ── DashboardSkeleton — first-load placeholder matching the page shape ────────
// Mirrors renderPopulatedBody() block-for-block: week hero (with its day strip)
// → last-workout recap → streak card → templates (heading + strip, only when a
// templates section will actually render). The program card is not mirrored:
// it renders under the hero only while a program runs, and low otherwise.
// The old rings circle is gone because the weekly-rings card it stood in for was
// deleted from this screen. Header + CTA + TodaysWorkoutCard stay visible above
// this. Built only from SkeletonBox (premium-shimmer); reduced-motion is handled
// by the shimmer. Outer gap matches .page-stack-loose, inner gap .section-block.
const DashboardSkeleton = memo(function DashboardSkeleton({
  hasTemplatesSection,
}: {
  /** Mirrors the populated body's own gate — a skeleton strip for a section that
      will not render collapses ~100px of layout at hand-off. */
  hasTemplatesSection: boolean;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="טוען את מסך הבית"
      style={{ margin: 0, display: 'grid', gap: 28 }}
    >
      {/* WeekHero — kicker row + big numeral + caption + seven day cells */}
      <SkeletonBox height={236} borderRadius="var(--radius-2xl)" />

      {/* LastWorkoutCard */}
      <SkeletonBox height={90} borderRadius="var(--radius-2xl)" />

      {/* WorkoutStreak */}
      <SkeletonBox height={54} borderRadius="var(--radius-2xl)" />

      {/* Templates: section heading (no action) + horizontal template strip */}
      {hasTemplatesSection && (
        <div style={{ display: 'grid', gap: 12 }}>
          <SkeletonBox height={22} width="28%" />
          <SkeletonBox height={64} borderRadius="var(--radius-2xl)" />
        </div>
      )}
    </div>
  );
});

// ── CoachIntentEntry — the coach-account path for an "אני מאמן/ת" answer ──────
// Coach status is granted by the operator, never self-served. A signed-in user
// files a request (CoachRequestCard hides itself for a coach, offline, or while
// the coach_requests migration is not applied). A guest has no account to
// attach a request to, so they get the one step that unblocks it: sign up.
const CoachIntentEntry = memo(function CoachIntentEntry() {
  const { isCoach } = useCoach();
  const { isGuest, clearGuest } = useAuth();
  if (isCoach) return null;
  if (!isGuest) return <CoachRequestCard />;
  return (
    <section className="fs-surface-card" style={{ padding: 16 }}>
      <p
        style={{
          margin: 0,
          fontFamily: 'var(--font-hebrew)',
          fontSize: 15,
          fontWeight: 600,
          color: 'var(--fs-ink)',
        }}
      >
        מאמנים? פותחים חשבון ומבקשים חשבון מאמן
      </p>
      <p
        style={{
          margin: '4px 0 12px',
          fontFamily: 'var(--font-hebrew)',
          fontSize: 13,
          color: 'var(--fs-muted)',
        }}
      >
        חשבון מאמן מאפשר להזמין מתאמנים ולעקוב אחרי האימונים שלהם.
      </p>
      <Button variant="secondary" fullWidth onClick={clearGuest}>
        הרשמה או התחברות
      </Button>
    </section>
  );
});

// ── FindCoachCard — discovery affordance for signed-in trainees with no coach ─
// Joining is invite-code only (no coach search), so the copy points at the code
// entry on /my-coach rather than promising a directory. Shown only when we can
// CONFIRM the viewer is a signed-in trainee with zero active coaches; any
// uncertainty (coach, guest, offline, lookup error) hides the card so it never
// prompts someone who can't act on it.
const FindCoachCard = memo(function FindCoachCard() {
  const { isCoach, loading: roleLoading } = useCoach();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (isCoach || roleLoading) {
      setShow(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const user = await getCurrentUser();
        if (!user) return; // guests can't accept an invite — don't prompt
        // throwOnError: a failed read lands in the catch below (stay hidden)
        // instead of reading as "no coach" and prompting a coached trainee.
        const coaches = await listMyCoaches('active', { throwOnError: true });
        if (!cancelled) setShow(coaches.length === 0);
      } catch {
        // Offline / unconfigured / lookup error — stay hidden.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isCoach, roleLoading]);

  if (!show) return null;

  return (
    <section>
      <Link
        to="/my-coach"
        aria-label="התחברות למאמן"
        className="fs-surface-card focus-ring active:scale-[0.99]"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          padding: '18px 20px',
          textDecoration: 'none',
          color: 'inherit',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 48,
            height: 48,
            borderRadius: 9999,
            background: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
            color: 'var(--fs-accent)',
            flexShrink: 0,
          }}
        >
          <UserPlus size={22} strokeWidth={1.75} />
        </span>
        <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontWeight: 600,
              fontSize: 17,
              letterSpacing: '-0.015em',
              color: 'var(--fs-ink)',
              lineHeight: 1.2,
            }}
          >
            התחברות למאמן
          </span>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              color: 'var(--fs-muted)',
              lineHeight: 1.4,
              letterSpacing: '-0.01em',
            }}
          >
            יש לכם קוד הזמנה ממאמן? התחברו כדי לקבל תוכניות ומעקב.
          </span>
        </span>
        <ArrowLeft
          size={20}
          aria-hidden="true"
          style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
        />
      </Link>
    </section>
  );
});

// ── SectionTitle ─────────────────────────────────────────────────────────────
interface SectionTitleAction {
  label: string;
  onClick: () => void;
}

const SectionTitle = memo(function SectionTitle({
  text,
  action,
}: {
  text: string;
  action?: SectionTitleAction;
}) {
  return (
    <div className="section-heading">
      <h2 className="section-heading-title">{text}</h2>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="section-heading-action focus-ring"
        >
          {action.label}
          <ChevronLeft size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
        </button>
      )}
    </div>
  );
});
