// WorkoutSummary - Fresh Steel / Obsidian design language
// Primary masthead · surface body · Bricolage Grotesque typography · Sharp corners

import { useCountUp } from '@/hooks/useCountUp';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { fireSparks } from '@/lib/gsapSparks';
import { DUR } from '@/lib/motionTokens';
import { levelFromXp } from '@/utils/workoutLevels';
import { computeWorkoutXp } from '@/utils/workoutXp';
import { awardSessionXp, getTotalXp } from '@/utils/xpStore';
import { AnimatePresence, m } from 'framer-motion';
import {
  Check,
  CheckCircle as CheckCircleIcon,
  Download,
  RotateCcw,
  Share2,
  Trophy,
  Zap,
} from 'lucide-react';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { translateMuscle } from '../../constants/muscleNames';
import { HABIT_HAPTIC_PATTERNS } from '../../hooks/useHaptics';
import { useIsRTL } from '../../hooks/useIsRTL';
import { arrowKeyTargetIndex } from '../../pages/progress/components/SegmentedControl';
import { saveWorkoutSession } from '../../services/dataService';
import { exportWorkoutHistoryCSV } from '../../services/exportService';
import type { WorkoutSession } from '../../types';
import {
  type CardioEffort,
  cardioActivityConfig,
  cardioDistance,
  cardioEffortsOf,
  cardioPace,
} from '../../utils/cardio';
import { triggerHapticEffect, vibratePattern } from '../../utils/haptics';
import { logger } from '../../utils/logger';
import { HE_NOUNS, pluralizeHe } from '../../utils/pluralizeHe';
import { formatDuration } from '../../utils/workoutFormatters';
import { computeSessionStats } from '../../utils/workoutMath';
import {
  type WorkoutShareStats,
  canNativeShareCard,
  shareOrDownloadWorkoutCard,
} from '../../utils/workoutShareCard';
import { WorkoutDebriefCard } from '../ai/WorkoutDebriefCard';
import { cardioEffortText } from '../cardio/CardioEffortLine';
import { MuscleMap } from '../fitness/MuscleMap';
import { CameraReviewCard } from '../formCheck/CameraReviewCard';
import { showToast } from '../ui/GlobalToast';
import { ModalOverlay } from '../ui/ModalOverlay';
import { StatsGrid } from './components/StatsGrid';
import { SummaryExerciseList } from './components/SummaryExerciseList';
import { WorkoutSharePreview } from './components/WorkoutSharePreview';
import { splitExerciseName } from './core/exerciseDisplayName';
import { holdOrBodyweightLine } from './core/exerciseModes';
import { useWorkoutSummaryData } from './summary/useWorkoutSummaryData';

/** Isolates the optional AI debrief card so a missing AuthProvider in standalone tests or runtime AI errors can never disrupt the summary modal. */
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

interface WorkoutSummaryProps {
  isOpen: boolean;
  session: Partial<WorkoutSession>;
  onClose: () => void;
  onSaveAsTemplate?: () => void;
  /**
   * "חזרו על האימון" — repeat this session as a starting template, closing the
   * retention loop. When provided, a secondary footer action invokes it and
   * then closes the summary. Omitted ⇒ the action isn't rendered.
   */
  onRepeatWorkout?: () => void;
  /**
   * Forward loop-closer — "צפו בהתקדמות" → Progress (Workouts tab). Rendered as
   * the SECOND-tier footer action directly under the primary "סיום": at the end
   * of a workout the default intent is "I'm done", not "browse my progress", so
   * "סיום" owns the mint fill in BOTH branches and this stays the opt-in detour
   * onto the trend the session just moved. Omitted ⇒ the action isn't rendered
   * and the footer simply loses its second tier.
   */
  onViewProgress?: () => void;
}

// ============================================================
// STATS CALCULATION
// ============================================================

interface ComputedStats {
  totalVolume: number;
  totalSets: number;
  totalReps: number;
  /** Duration in MINUTES (for the StatsGrid count-up number). */
  duration: number;
  /** Canonical duration in SECONDS (for the human formatDuration label). */
  durationSec: number;
  exerciseCount: number;
  exerciseStats: {
    name: string | undefined;
    setsCompleted: number;
    totalVolume: number;
    bestSet?: { weight: number; reps: number };
    cardioLine?: string;
    modeLine?: string;
  }[];
  /** "הליכון 20:00 · 3.2 ק״מ" for the share receipt; empty without cardio. */
  cardioReceipt: string;
  /** Share-card hero for a cardio-only workout (distance + pace). */
  cardioHero: WorkoutShareStats['hero'] | null;
}

const computeStats = (session: Partial<WorkoutSession>): ComputedStats => {
  // Warmup sets are excluded and volume/reps require completed sets — see
  // computeSessionStats options for the exact rules.
  const { totalVolume, totalSets, totalReps, exerciseCount, exerciseStats } = computeSessionStats(
    session,
    { excludeWarmup: true }
  );

  // Duration is read from the canonical `session.duration` (SECONDS) — NOT
  // recomputed from start/end, which produced absurd values when a stale
  // persisted startTime leaked in. `durationMin` feeds the StatsGrid number;
  // the subtitle/share text use the shared formatDuration for the human label.
  const durationSec = session.duration && session.duration > 0 ? session.duration : 0;
  const duration = Math.round(durationSec / 60);

  // Cardio exercises read "20:00 · 3.2 ק״מ", not "1 סט · 0 ק״ג × 0".
  const cardio = cardioEffortsOf({ exercises: session.exercises ?? [] });
  const cardioByName = new Map(cardio.map((e) => [e.exerciseName, cardioEffortText(e)]));
  // A plank reads "1:30", push-ups "15 חזרות" — not a bare set count.
  const modeByName = new Map<string, string>();
  for (const ex of session.exercises ?? []) {
    const line = holdOrBodyweightLine(ex.sets ?? []);
    if (!line) continue;
    for (const key of [ex.exerciseName, ex.name]) if (key) modeByName.set(key, line);
  }
  const cardioReceipt = cardio
    .map((e) => `${cardioActivityConfig(e.activity).label} ${cardioEffortText(e)}`)
    .join(' · ');
  const first = cardio[0];
  const firstDist = first ? cardioDistance(first.activity, first.distanceKm) : null;
  const firstPace = first ? cardioPace(first.activity, first.distanceKm, first.durationSec) : null;
  const cardioHero = firstDist
    ? {
        value: firstDist.value,
        label: `${firstDist.unit} ${cardioActivityConfig((first as CardioEffort).activity).label}`,
        secondary: firstPace ? { value: firstPace.value, label: firstPace.unit } : undefined,
      }
    : null;

  return {
    totalVolume,
    totalSets,
    totalReps,
    duration,
    durationSec,
    exerciseCount,
    exerciseStats: exerciseStats.map((e) => ({
      ...e,
      cardioLine: cardioByName.get(e.name ?? ''),
      modeLine: cardioByName.has(e.name ?? '') ? undefined : modeByName.get(e.name ?? ''),
    })),
    cardioReceipt,
    cardioHero,
  };
};

// ============================================================
// MAIN COMPONENT
// ============================================================

// ============================================================
// FINISH-LINE CHOREOGRAPHY TIMINGS (seconds)
// Headline hero count-up lands as the screen settles, then the stat cards
// stagger in (StatsGrid drives its own scoped stagger via startDelay), then a
// restrained spark puff punctuates the landing — only when the session had a PR.
// ============================================================
const HEADLINE_DELAY = 0.15;
const STATS_START = 0.5;
const EXERCISES_START = 0.78;
const SPARKS_DELAY = 1.0;

// Primary footer action — the single mint-fill CTA. Always "סיום": finishing is
// the user's default intent at the end of a workout. Kept extracted so the
// summary can re-point which action is primary without duplicating the
// press-feedback styling.
function PrimaryAction({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="start-workout-btn focus-ring">
      {label}
    </button>
  );
}

// Third-tier utility action (share / export / save-as-template). Quiet by
// design: no fill, no border — weight alone separates it from the primary CTA
// and the secondary repeat action. minHeight keeps the 44px touch target that
// the borderless look would otherwise lose. Tokens only, so both themes read.
const utilityActionStyle: React.CSSProperties = {
  flex: 1,
  minHeight: 44,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  padding: '0 8px',
  background: 'transparent',
  border: 'none',
  borderRadius: 'var(--radius-full)',
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  fontWeight: 600,
  letterSpacing: '-0.01em',
  color: 'var(--fs-muted)',
  cursor: 'pointer',
};

const WorkoutSummary: React.FC<WorkoutSummaryProps> = ({
  isOpen,
  session,
  onClose,
  onSaveAsTemplate,
  onRepeatWorkout,
  onViewProgress,
}) => {
  const [view, setView] = useState<'overview' | 'details'>('overview');
  const [workoutRating, setWorkoutRating] = useState<number | null>(null);
  const [isSharingCard, setIsSharingCard] = useState(false);
  const [cardFeedback, setCardFeedback] = useState<string | null>(null);
  const cardFeedbackTimerRef = useRef<number | null>(null);
  const { comparison, prsCount, prExercises, isFirstSession, streakMilestone } =
    useWorkoutSummaryData(isOpen, session);

  useEffect(
    () => () => {
      if (cardFeedbackTimerRef.current !== null) {
        window.clearTimeout(cardFeedbackTimerRef.current);
      }
    },
    []
  );

  const reduced = useReducedMotion();
  const isRTL = useIsRTL();
  const tabIdPrefix = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const mastheadRef = useRef<HTMLDivElement>(null);
  const headlineRef = useRef<HTMLSpanElement>(null);

  const stats = useMemo(() => computeStats(session), [session]);

  // Session XP — derived from the same stats the grid shows, so the number on
  // screen always reconciles with what the user can count themselves.
  const xp = useMemo(
    () =>
      computeWorkoutXp({
        totalVolumeKg: stats.totalVolume,
        completedSets: stats.totalSets,
        personalRecords: prsCount,
      }),
    [stats.totalVolume, stats.totalSets, prsCount]
  );

  // Award once per session on mount; derive the resulting level + progress.
  // isSessionCounted inside awardSessionXp guards re-opened summaries.
  const [xpTotal, setXpTotal] = useState<number>(() => getTotalXp());
  useEffect(() => {
    if (xp <= 0) return;
    setXpTotal(awardSessionXp(xp, session.id));
  }, [xp, session.id]);
  const { level, intoLevel, levelSpan } = useMemo(() => levelFromXp(xpTotal), [xpTotal]);

  const workedMuscles = useMemo(
    () =>
      Array.from(
        new Set(
          (session.exercises ?? [])
            .map((ex) => ex.targetMuscle || ex.muscleGroup || '')
            .filter((m) => m.length > 0)
        )
      ),
    [session]
  );

  const dateLabel = useMemo(() => {
    return new Date().toLocaleDateString('he-IL', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  }, []);

  const handleExportCSV = useCallback(() => {
    exportWorkoutHistoryCSV([session as WorkoutSession]);
  }, [session]);

  const handleRepeat = useCallback(() => {
    triggerHapticEffect('success');
    onRepeatWorkout?.();
    onClose();
  }, [onRepeatWorkout, onClose]);

  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    const current = sessionRef.current;
    if (!workoutRating || !current.id) return;
    const updated = { ...current, rating: workoutRating } as WorkoutSession;
    saveWorkoutSession(updated).catch((err) => {
      logger.workout.warn('Failed to save workout rating', err);
    });
  }, [workoutRating]);

  const handleShare = useCallback(async () => {
    if (!navigator.share) return;
    // Lead with the WIN when there is one — a PR count, a streak milestone, or
    // the session's standout best-set — instead of a bare receipt line. The
    // receipt (duration · volume · sets) always follows so the share still
    // carries the full numbers.
    const liftReceipt =
      stats.totalVolume > 0
        ? ` · ${stats.totalVolume.toLocaleString()} ק״ג · ${pluralizeHe(stats.totalSets, HE_NOUNS.set)}`
        : '';
    const receipt = `אימון · ${formatDuration(stats.durationSec)}${liftReceipt}${
      stats.cardioReceipt ? ` · ${stats.cardioReceipt}` : ''
    }`;

    let headline: string | null = null;
    if (prsCount > 0) {
      headline = `${prsCount} ${prsCount === 1 ? 'שיא חדש' : 'שיאים חדשים'}`;
    } else if (streakMilestone !== null) {
      headline = `${streakMilestone} ימי אימון ברצף`;
    } else {
      // Standout best-set from a PR exercise, else the heaviest best-set logged.
      const top =
        stats.exerciseStats.find((ex) => ex.name && prExercises.has(ex.name) && ex.bestSet) ??
        stats.exerciseStats
          .filter((ex) => ex.bestSet)
          .sort((a, b) => (b.bestSet?.weight ?? 0) - (a.bestSet?.weight ?? 0))[0];
      if (top?.bestSet && top.name) {
        headline = `${splitExerciseName(top.name).primary} · ${top.bestSet.weight} ק״ג × ${top.bestSet.reps}`;
      }
    }

    const text = headline ? `${headline}\n${receipt}` : receipt;
    try {
      await navigator.share({ title: 'סיכום אימון', text });
    } catch (err) {
      // User-cancelled shares also reject here; log at warn for diagnosability.
      logger.workout.warn('Failed to share workout summary', err);
    }
  }, [stats, prsCount, prExercises, streakMilestone]);

  const topLift = useMemo(() => {
    const candidate =
      stats.exerciseStats.find((ex) => ex.name && prExercises.has(ex.name) && ex.bestSet) ??
      stats.exerciseStats
        .filter((ex) => ex.bestSet && ex.name)
        .sort((a, b) => (b.bestSet?.weight ?? 0) - (a.bestSet?.weight ?? 0))[0];
    if (!candidate?.bestSet || !candidate.name) return null;
    return {
      exerciseName: splitExerciseName(candidate.name).primary,
      weight: candidate.bestSet.weight,
      reps: candidate.bestSet.reps,
    };
  }, [stats.exerciseStats, prExercises]);

  const shareCardTitle = useMemo(() => {
    const translated = Array.from(
      new Set(workedMuscles.map((m) => translateMuscle(m)).filter((m) => m && m !== 'אחר'))
    );
    if (translated.length > 0) return translated.slice(0, 2).join(' + ');
    if (stats.cardioHero) return 'אימון אירובי';
    return 'אימון כוח';
  }, [workedMuscles, stats.cardioHero]);

  const shareStats = useMemo<WorkoutShareStats>(
    () => ({
      totalVolume: stats.totalVolume,
      totalSets: stats.totalSets,
      durationSec: stats.durationSec,
      prsCount,
      title: shareCardTitle,
      exerciseCount: stats.exerciseCount,
      topLift,
      muscles: workedMuscles,
      date: session.endTime || session.startTime,
      hero: stats.totalVolume > 0 ? undefined : (stats.cardioHero ?? undefined),
    }),
    [
      stats.totalVolume,
      stats.totalSets,
      stats.durationSec,
      stats.exerciseCount,
      stats.cardioHero,
      prsCount,
      shareCardTitle,
      topLift,
      workedMuscles,
      session.endTime,
      session.startTime,
    ]
  );

  const showDownloadedFeedback = useCallback(() => {
    triggerHapticEffect('success');
    const message = 'כרטיס האימון נשמר כתמונה';
    showToast(message, 'success');
    setCardFeedback(message);
    if (cardFeedbackTimerRef.current !== null) {
      window.clearTimeout(cardFeedbackTimerRef.current);
    }
    cardFeedbackTimerRef.current = window.setTimeout(() => {
      setCardFeedback(null);
    }, 3500);
  }, []);

  // Image share (Strava/Hevy athletic card): share PNG natively when the OS
  // supports file sharing, otherwise trigger instant PNG download so desktop
  // and browsers without navigator.share always get the full share card.
  const handleShareCard = useCallback(async () => {
    if (isSharingCard) return;
    setIsSharingCard(true);
    try {
      const result = await shareOrDownloadWorkoutCard(shareStats);
      if (result === 'shared') {
        triggerHapticEffect('success');
        showToast('כרטיס האימון שותף בהצלחה', 'success');
        return;
      }
      if (result === 'downloaded') {
        showDownloadedFeedback();
        return;
      }
      if (result === 'cancelled') return;

      // Canvas unavailable fallback: try text share if supported, else inform user.
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await handleShare();
      } else {
        showToast('לא הצלחנו ליצור כרטיס תמונה כרגע. נסו שוב.', { variant: 'error' });
      }
    } finally {
      setIsSharingCard(false);
    }
  }, [isSharingCard, shareStats, showDownloadedFeedback, handleShare]);

  // Hero count-up: the giant PR number in the masthead rolls up and lands with
  // a settle pop as the screen settles. RAF-driven (no React re-render) and
  // RTL-neutral. useCountUp snaps to the final value under reduced m. Only
  // active when there's a PR to celebrate (otherwise the headline is text).
  // This is the SINGLE place the PR number animates — StatsGrid's PR cell
  // renders it static to avoid double-animating the same number.
  useCountUp(headlineRef, prsCount, {
    delay: HEADLINE_DELAY,
    duration: DUR.slow,
    pop: true,
    enabled: isOpen && prsCount > 0,
  });

  // Celebration haptics — gated through utils/haptics so the Settings toggle
  // owns them. A PR or first-ever session earns a success buzz; crossing a
  // streak milestone gets the dedicated streakMilestone pattern. Fires once per
  // open, only when there's something to celebrate.
  const hapticsFiredRef = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      hapticsFiredRef.current = false;
      return;
    }
    if (hapticsFiredRef.current) return;
    const hasCelebration = prsCount > 0 || isFirstSession || streakMilestone !== null;
    if (!hasCelebration) return;
    hapticsFiredRef.current = true;
    if (streakMilestone !== null) {
      vibratePattern([...HABIT_HAPTIC_PATTERNS.streakMilestone]);
    } else {
      triggerHapticEffect('success', 'medium');
    }
  }, [isOpen, prsCount, isFirstSession, streakMilestone]);

  // Restrained spark puff — fires from the hero number after the stat cards
  // have staggered in, for any celebratory moment (PR, first-ever session, or a
  // streak milestone crossing). Upward fan (240-300°) is vertically symmetric,
  // so RTL-neutral. Reduced motion / nothing to celebrate: skipped.
  //
  // A TRUE PR (prsCount > 0) is the one place lime celebration is earned: the
  // burst recolors to --fs-signal (lime). First-session / streak crossings keep
  // the default mint-family palette — lime stays exclusive to the PR moment.
  const isPrCelebration = prsCount > 0;
  const hasCelebration = isPrCelebration || isFirstSession || streakMilestone !== null;
  useEffect(() => {
    if (reduced || !isOpen || !hasCelebration) return;
    const cont = mastheadRef.current;
    if (!cont) return;
    const head = headlineRef.current;
    let originX = cont.clientWidth / 2;
    let originY = cont.clientHeight / 2;
    if (head) {
      const cr = cont.getBoundingClientRect();
      const hr = head.getBoundingClientRect();
      originX = hr.left - cr.left + hr.width / 2;
      originY = hr.top - cr.top + hr.height / 2;
    }
    // Resolve tokens at runtime (no hardcoded legacy hex) so the burst stays
    // on-brand in light, dark, and high-contrast modes. Only the PR moment gets lime.
    let prColors: string[] | undefined;
    if (isPrCelebration) {
      const computed = getComputedStyle(cont);
      const signal = computed.getPropertyValue('--fs-signal').trim();
      const lightInk = computed.getPropertyValue('--color-ink-on-dark').trim();
      const accent = computed.getPropertyValue('--fs-accent').trim();
      if (signal) prColors = [signal, lightInk || accent || signal, signal];
    }
    let burst: ReturnType<typeof fireSparks> = null;
    const timer = window.setTimeout(() => {
      burst = fireSparks(cont, {
        count: 18,
        ...(prColors ? { colors: prColors } : {}),
        originX,
        originY,
        angleMin: 240,
        angleMax: 300,
        minVelocity: 220,
        maxVelocity: 420,
        gravity: 700,
        duration: 1.1,
      });
    }, SPARKS_DELAY * 1000);
    return () => {
      window.clearTimeout(timer);
      burst?.kill();
    };
  }, [isOpen, hasCelebration, isPrCelebration, reduced]);

  return (
    <ModalOverlay
      isOpen={isOpen}
      onClose={onClose}
      variant="modal"
      zLevel="high"
      backdropOpacity={60}
      blur="md"
      trapFocus
      lockScroll
      closeOnBackdropClick
      closeOnEscape
      ariaLabel="סיכום אימון"
    >
      <m.div
        ref={rootRef}
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.94, opacity: 0 }}
        transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 300, damping: 30 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg lg:max-w-3xl overflow-hidden flex flex-col scale-pop-in"
        style={{
          background: 'var(--fs-bg)',
          border: '1px solid var(--fs-surface-2)',
          borderRadius: '24px 18px 24px 18px',
          boxShadow: 'var(--shadow-deep)',
          maxHeight: '90dvh',
        }}
      >
        {/* ── UNIFIED SCROLLABLE BODY (Hero + Tabs + Content + Secondary/Utility Actions) ──
            Keeping only the primary "סיום" dock pinned at the bottom gives ~680px of
            unobstructed viewport on 390×844 so the 4:5 Share Card Preview renders in full
            without squeezing or peeking under a fixed tab bar. */}
        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col"
          style={{ background: 'var(--fs-bg)' }}
        >
          {/* ── PREMIUM DARK MASTHEAD ── */}
          <div
            ref={mastheadRef}
            className="premium-dark-surface scrim-noise"
            style={{
              flexShrink: 0,
              position: 'relative',
              overflow: 'hidden',
              borderBottom: '1px solid rgba(255,255,255,0.08)',
              backgroundImage: isPrCelebration
                ? 'radial-gradient(ellipse 84% 72% at 50% 0%, color-mix(in srgb, var(--fs-signal) 16%, transparent) 0%, transparent 72%)'
                : 'radial-gradient(ellipse 84% 72% at 50% 0%, color-mix(in srgb, var(--fs-accent) 16%, transparent) 0%, transparent 72%)',
            }}
          >
            {/* Clean pill header row (replaces jarring dark-mode .chapter-break box) */}
            <div
              className="flex items-center justify-between gap-3 px-5 pt-4 pb-3"
              style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}
            >
              <div className="flex items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                  style={{
                    background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)',
                    color: 'var(--fs-accent)',
                    border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, transparent)',
                    fontFamily: 'var(--font-body)',
                  }}
                >
                  סיכום אימון
                </span>
                {isPrCelebration && (
                  <span
                    data-testid="summary-pr-badge"
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                    style={{
                      background: 'var(--fs-signal)',
                      color: 'var(--color-on-mustard)',
                      fontFamily: 'var(--font-body)',
                      boxShadow: '0 2px 12px color-mix(in srgb, var(--fs-signal) 34%, transparent)',
                    }}
                  >
                    <Trophy size={12} strokeWidth={2.5} aria-hidden="true" />
                    <span>{prsCount === 1 ? 'שיא אישי חדש' : `${prsCount} שיאים חדשים`}</span>
                  </span>
                )}
              </div>
              <span
                className="text-xs font-medium"
                style={{ color: 'rgba(255,255,255,0.68)', fontFamily: 'var(--font-body)' }}
              >
                {dateLabel}
              </span>
            </div>

            {/* Title area */}
            <div className="px-5 pt-5 pb-5">
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 44,
                  color: 'var(--color-ink-on-dark)',
                  lineHeight: 0.96,
                  letterSpacing: '-0.03em',
                  // RTL: the screen title starts at the reading start — the RIGHT
                  // edge. The PR number keeps its own dir="ltr" on the inner span,
                  // so digits stay LTR without dragging the heading.
                  textAlign: 'start',
                }}
              >
                {prsCount > 0 ? (
                  <>
                    <span
                      ref={headlineRef}
                      dir="ltr"
                      className="kinetic-number"
                      style={{
                        color: 'var(--fs-signal)',
                        fontVariantNumeric: 'tabular-nums',
                        fontSize: 56,
                        fontWeight: 700,
                        letterSpacing: '-0.023em',
                        display: 'inline-block',
                      }}
                    >
                      {prsCount}
                    </span>
                    <br />
                    <span style={{ fontSize: 22, color: 'rgba(var(--text-on-navy-rgb), 0.78)' }}>
                      {prsCount === 1 ? 'שיא חדש' : 'שיאים חדשים'}
                    </span>
                  </>
                ) : (
                  'אימון הושלם'
                )}
              </h2>

              {/* Subtitle */}
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 500,
                  letterSpacing: '-0.01em',
                  color: 'rgba(255,255,255,0.8)',
                  marginTop: 8,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {pluralizeHe(stats.exerciseCount, HE_NOUNS.exercise)} ·{' '}
                {pluralizeHe(stats.totalSets, HE_NOUNS.set)} ·{' '}
                {stats.totalVolume > 0 ? (
                  <>
                    <span dir="ltr" className="kinetic-number">
                      {stats.totalVolume.toLocaleString()}
                    </span>{' '}
                    ק״ג
                  </>
                ) : stats.totalReps > 0 ? (
                  pluralizeHe(stats.totalReps, HE_NOUNS.rep)
                ) : (
                  '—'
                )}{' '}
                · {stats.durationSec > 0 ? formatDuration(stats.durationSec) : '—'}
              </p>
            </div>
          </div>

          {/* ── VIEW TABS (WAI-ARIA tablist with roving tabindex & RTL arrow keys) ── */}
          <div
            className="tab-row"
            style={{ margin: '12px 20px 0', flexShrink: 0 }}
            role="tablist"
            aria-label="תצוגת סיכום אימון"
          >
            {(['overview', 'details'] as const).map((v, idx) => {
              const isSelected = view === v;
              return (
                <button
                  key={v}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`${tabIdPrefix}-tab-${v}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`${tabIdPrefix}-panel-${v}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setView(v)}
                  onKeyDown={(e) => {
                    const nextIdx = arrowKeyTargetIndex(e.key, isRTL, idx, 2);
                    if (nextIdx === null) return;
                    e.preventDefault();
                    const nextView = nextIdx === 0 ? 'overview' : 'details';
                    setView(nextView);
                    tabRefs.current[nextIdx]?.focus();
                  }}
                  className={`tab focus-ring${isSelected ? ' active' : ''}`}
                  style={{
                    minHeight: 44,
                    letterSpacing: '-0.01em',
                  }}
                >
                  {v === 'overview' ? 'סקירה' : 'פרטים'}
                </button>
              );
            })}
          </div>

          {/* ── CONTENT ── */}
          <div className="px-5 pt-5 pb-4" style={{ background: 'var(--fs-bg)' }}>
            <AnimatePresence mode="wait">
              {view === 'overview' ? (
                <m.div
                  key="overview"
                  id={`${tabIdPrefix}-panel-overview`}
                  role="tabpanel"
                  aria-labelledby={`${tabIdPrefix}-tab-overview`}
                  tabIndex={0}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduced ? 0 : 0.14 }}
                  className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start"
                >
                  <div className="flex flex-col gap-5 lg:col-span-7 min-w-0">
                    {/* Stats Grid */}
                    <StatsGrid
                      totalVolume={stats.totalVolume}
                      duration={stats.duration}
                      totalSets={stats.totalSets}
                      prsCount={prsCount}
                      caloriesBurned={session.caloriesBurned}
                      comparison={comparison}
                      startDelay={STATS_START}
                    />

                    {/* Session XP */}
                    {xp > 0 && (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                          padding: '14px 18px',
                          background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
                          border: '1px solid color-mix(in srgb, var(--fs-accent) 30%, transparent)',
                          borderRadius: 'var(--radius-card)',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 10,
                          }}
                        >
                          <span
                            style={{ color: 'var(--fs-accent-text)', display: 'inline-flex' }}
                            aria-hidden="true"
                          >
                            <Zap size={16} strokeWidth={2.5} />
                          </span>
                          <span
                            style={{
                              fontFamily: 'var(--font-display)',
                              fontWeight: 700,
                              fontSize: 18,
                              color: 'var(--fs-ink)',
                              letterSpacing: '-0.02em',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                            dir="ltr"
                          >
                            +{xp}
                          </span>
                          <span
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 13,
                              fontWeight: 600,
                              color: 'var(--fs-muted)',
                              letterSpacing: '-0.01em',
                            }}
                          >
                            XP נצברו
                          </span>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 10,
                          }}
                        >
                          <span
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 11,
                              fontWeight: 700,
                              color: 'var(--color-ink-on-accent)',
                              background: 'var(--fs-accent)',
                              borderRadius: 999,
                              padding: '1px 9px',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            דרגה {level}
                          </span>
                          <div
                            role="progressbar"
                            tabIndex={-1}
                            aria-valuenow={Math.round((intoLevel / levelSpan) * 100)}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={`התקדמות לדרגה ${level + 1}`}
                            style={{
                              flex: 1,
                              height: 5,
                              borderRadius: 999,
                              background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)',
                              overflow: 'hidden',
                            }}
                          >
                            <div
                              style={{
                                width: '100%',
                                height: '100%',
                                borderRadius: 999,
                                background: 'var(--fs-accent)',
                                transform: `scaleX(${Math.min(1, Math.max(0, intoLevel / levelSpan))})`,
                                transformOrigin: 'var(--progress-fill-origin-inline-start)',
                                transition: reduced
                                  ? 'none'
                                  : 'transform 0.6s cubic-bezier(0.22, 1, 0.36, 1)',
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Workout Rating */}
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 10,
                        padding: '16px',
                        background: 'var(--fs-surface)',
                        border: '1px solid var(--color-border)',
                        borderRadius: '20px 14px 20px 14px',
                        boxShadow: 'var(--elevation-1)',
                      }}
                    >
                      <span
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 12.5,
                          fontWeight: 700,
                          letterSpacing: '-0.01em',
                          color: 'var(--fs-muted)',
                          alignSelf: 'stretch',
                          textAlign: 'start',
                        }}
                      >
                        איך היה האימון?
                      </span>
                      <div className="flex items-center justify-center gap-2 w-full">
                        {[
                          { label: 'קשה מאוד', value: 1 },
                          { label: 'קשה', value: 2 },
                          { label: 'טוב', value: 3 },
                          { label: 'מעולה', value: 4 },
                          { label: 'אגדי', value: 5 },
                        ].map((r) => {
                          const selected = workoutRating === r.value;
                          return (
                            <button
                              key={r.value}
                              type="button"
                              onClick={() => setWorkoutRating(r.value)}
                              aria-label={r.label}
                              aria-pressed={selected}
                              title={r.label}
                              className="focus-ring flex-1 max-w-[56px] transition-[background-color,border-color,transform,color,box-shadow] duration-150 active:scale-95"
                              style={{
                                height: 48,
                                display: 'grid',
                                placeItems: 'center',
                                fontFamily: 'var(--font-display)',
                                fontSize: 19,
                                fontWeight: 700,
                                color: selected
                                  ? 'var(--color-ink-on-accent)'
                                  : 'var(--fs-heading)',
                                background: selected ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                                border: selected
                                  ? '1.5px solid var(--fs-accent)'
                                  : '1px solid var(--color-border)',
                                borderRadius: 14,
                                boxShadow: selected
                                  ? '0 4px 14px color-mix(in srgb, var(--fs-accent) 32%, transparent)'
                                  : 'none',
                                cursor: 'pointer',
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
                          className="px-3 py-1 rounded-full text-xs font-bold"
                          style={{
                            fontFamily: 'var(--font-body)',
                            background: 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
                            color: 'var(--fs-accent-text)',
                          }}
                        >
                          {
                            ['', 'קשה מאוד', 'קשה', 'אימון טוב!', 'אימון מעולה!', 'אימון אגדי!'][
                              workoutRating
                            ]
                          }
                        </span>
                      )}
                    </div>
                    {/* What the camera saw (only when the workout was filmed) */}
                    <CameraReviewCard startTime={session.startTime} endTime={session.endTime} />
                    {/* AI Post-Workout Debrief Card (opt-in, isolated by boundary) */}
                    {session.id && session.exercises && session.exercises.length > 0 && (
                      <DebriefErrorBoundary>
                        <WorkoutDebriefCard
                          session={session as WorkoutSession}
                          prNames={Array.from(prExercises)}
                        />
                      </DebriefErrorBoundary>
                    )}
                  </div>

                  {/* Desktop inline-end summary column (5/12): Muscle map, exercise highlights & live share card preview */}
                  <div className="flex flex-col gap-5 lg:col-span-5 min-w-0">
                    {workedMuscles.length > 0 && (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                          padding: '14px 16px',
                          background: 'var(--fs-surface)',
                          border: '1px solid var(--fs-surface-2)',
                          borderRadius: 'var(--radius-inset)',
                        }}
                      >
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            fontWeight: 600,
                            letterSpacing: '-0.01em',
                            color: 'var(--fs-muted)',
                            textAlign: 'start',
                          }}
                        >
                          שרירים שעבדו
                        </span>
                        <MuscleMap primary={workedMuscles} />
                      </div>
                    )}

                    {stats.exerciseStats.length > 0 && (
                      <SummaryExerciseList
                        exercises={stats.exerciseStats}
                        prExercises={prExercises}
                        maxItems={4}
                        startDelay={EXERCISES_START}
                      />
                    )}

                    {/* Optional expandable 4:5 Obsidian Share-Card Live Preview */}
                    <WorkoutSharePreview
                      shareStats={shareStats}
                      isSharing={isSharingCard}
                      onShareOrDownload={handleShareCard}
                      onDownloaded={showDownloadedFeedback}
                    />
                  </div>
                </m.div>
              ) : (
                <m.div
                  key="details"
                  id={`${tabIdPrefix}-panel-details`}
                  role="tabpanel"
                  aria-labelledby={`${tabIdPrefix}-tab-details`}
                  tabIndex={0}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduced ? 0 : 0.14 }}
                  className="flex flex-col gap-2"
                >
                  {stats.exerciseStats.map((ex, i) => {
                    const isPrRow = prExercises.has(ex.name ?? '');
                    return (
                      <m.div
                        key={ex.name ?? ''}
                        initial={reduced ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={reduced ? { duration: 0 } : { delay: i * 0.04 }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                          padding: '14px 16px',
                          background: isPrRow
                            ? 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))'
                            : 'var(--fs-surface)',
                          border: isPrRow
                            ? '1px solid color-mix(in srgb, var(--fs-accent) 44%, transparent)'
                            : '1px solid var(--color-border)',
                          borderRadius: '20px 14px 20px 14px',
                          boxShadow: 'var(--elevation-1)',
                        }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isPrRow && (
                            <CheckCircleIcon
                              size={16}
                              strokeWidth={2.5}
                              aria-hidden="true"
                              style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
                            />
                          )}
                          <span
                            className="truncate"
                            style={{
                              fontFamily: 'var(--font-display)',
                              fontWeight: 600,
                              fontSize: 15,
                              color: 'var(--fs-heading)',
                              letterSpacing: '-0.01em',
                            }}
                          >
                            {splitExerciseName(ex.name).primary}
                          </span>
                          {isPrRow && (
                            <span
                              className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold"
                              style={{
                                background: 'var(--fs-signal)',
                                color: 'var(--color-on-mustard)',
                                fontFamily: 'var(--font-body)',
                              }}
                            >
                              <Trophy size={10} strokeWidth={2.5} aria-hidden="true" />
                              שיא
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 12.5,
                              fontWeight: 500,
                              color: 'var(--fs-muted)',
                            }}
                          >
                            {pluralizeHe(ex.setsCompleted, HE_NOUNS.set)}
                          </span>
                          {ex.bestSet && (
                            <span
                              style={{
                                fontFamily: 'var(--font-body)',
                                fontSize: 13,
                                fontWeight: 700,
                                color: 'var(--fs-heading)',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              <span dir="ltr" className="kinetic-number">
                                {ex.bestSet.weight}
                              </span>{' '}
                              ק״ג ×{' '}
                              <span dir="ltr" className="kinetic-number">
                                {ex.bestSet.reps}
                              </span>
                            </span>
                          )}
                          {!ex.bestSet && ex.modeLine && (
                            <span
                              style={{
                                fontFamily: 'var(--font-body)',
                                fontSize: 13,
                                fontWeight: 700,
                                color: 'var(--fs-heading)',
                                fontVariantNumeric: 'tabular-nums',
                                unicodeBidi: 'isolate',
                              }}
                            >
                              {ex.modeLine}
                            </span>
                          )}
                        </div>
                      </m.div>
                    );
                  })}
                </m.div>
              )}
            </AnimatePresence>
          </div>

          {/* Secondary & utility actions scroll smoothly below content so the primary CTA stays compact */}
          <div
            className="flex flex-col gap-2 px-5 pt-2 pb-5"
            style={{ background: 'var(--fs-bg)' }}
          >
            {onViewProgress && (
              <button
                type="button"
                onClick={onViewProgress}
                className="cta-ghost focus-ring w-full"
              >
                צפו בהתקדמות
              </button>
            )}

            {onRepeatWorkout && (
              <button
                type="button"
                onClick={handleRepeat}
                className="cta-secondary focus-ring w-full"
              >
                <RotateCcw size={15} strokeWidth={2.5} aria-hidden="true" />
                חזרו על האימון
              </button>
            )}

            {/* Utilities — deliberately the quietest tier. These three are
                "maybe later" actions (share / export / keep as a template); the
                user's actual next step is one of the buttons above/below. Quiet
                text buttons keep them reachable (44px targets) without competing
                with the primary CTA. */}
            <div className="flex gap-1 pt-1">
              <button
                type="button"
                onClick={handleShareCard}
                disabled={isSharingCard}
                aria-label={canNativeShareCard() ? 'שיתוף כרטיס אימון' : 'שמירת כרטיס אימון כתמונה'}
                className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-transform whitespace-nowrap"
                style={{
                  ...utilityActionStyle,
                  color: cardFeedback ? 'var(--fs-accent-text)' : utilityActionStyle.color,
                  opacity: isSharingCard ? 0.6 : 1,
                }}
              >
                {cardFeedback ? (
                  <Check size={14} strokeWidth={2.4} aria-hidden="true" />
                ) : canNativeShareCard() ? (
                  <Share2 size={14} strokeWidth={2.2} aria-hidden="true" />
                ) : (
                  <Download size={14} strokeWidth={2.2} aria-hidden="true" />
                )}
                <span>{isSharingCard ? 'מכין כרטיס...' : 'שתפו כרטיס'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-transform whitespace-nowrap"
                style={utilityActionStyle}
              >
                ייצאו CSV
              </button>
              {onSaveAsTemplate && (
                <button
                  type="button"
                  onClick={() => {
                    // The handler may be async; a rejected promise must not become
                    // an unhandled rejection — surface it as the save-failure toast.
                    const result = onSaveAsTemplate();
                    Promise.resolve(result).catch(() => {
                      showToast('שמירת התבנית נכשלה. בדקו את החיבור ונסו שוב.', {
                        variant: 'error',
                      });
                    });
                  }}
                  className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-transform whitespace-nowrap"
                  style={utilityActionStyle}
                >
                  שמרו תבנית
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── COMPACT PINNED PRIMARY FOOTER ("סיום" always 1 tap away) ── */}
        <div
          className="flex flex-col gap-2 px-5 py-3.5"
          style={{
            background: 'var(--fs-bg)',
            borderTop: '0.5px solid var(--color-separator)',
            flexShrink: 0,
            paddingBottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
          }}
        >
          {cardFeedback && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold"
              style={{
                background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, transparent)',
                color: 'var(--fs-accent-text)',
                fontFamily: 'var(--font-body)',
              }}
            >
              <Check size={14} strokeWidth={2.5} aria-hidden="true" />
              <span>{cardFeedback}</span>
            </div>
          )}

          {/* Tier 1 — "סיום" owns the mint fill unconditionally. */}
          <PrimaryAction label="סיום" onClick={onClose} />
        </div>
      </m.div>
    </ModalOverlay>
  );
};

export default React.memo(WorkoutSummary);
