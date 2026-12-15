// WorkoutSummary - Fresh Steel / Obsidian design language
// Orchestrates masthead, overview/details panels, share card, XP & finish choreography.

import { useCountUp } from '@/hooks/useCountUp';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { fireSparks } from '@/lib/gsapSparks';
import { DUR } from '@/lib/motionTokens';
import { levelFromXp } from '@/utils/workoutLevels';
import { computeWorkoutXp } from '@/utils/workoutXp';
import { awardSessionXp, getTotalXp, isSessionCounted } from '@/utils/xpStore';
import { AnimatePresence, m } from 'framer-motion';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { translateMuscle } from '../../constants/muscleNames';
import { HABIT_HAPTIC_PATTERNS } from '../../hooks/useHaptics';
import { useIsRTL } from '../../hooks/useIsRTL';
import { arrowKeyTargetIndex } from '../../pages/progress/components/SegmentedControl';
import { saveWorkoutSession } from '../../services/dataService';
import { exportWorkoutHistoryCSV } from '../../services/exportService';
import type { WorkoutSession } from '../../types';
import { triggerHapticEffect, vibratePattern } from '../../utils/haptics';
import { logger } from '../../utils/logger';
import { HE_NOUNS, pluralizeHe } from '../../utils/pluralizeHe';
import { formatDuration } from '../../utils/workoutFormatters';
import { type WorkoutShareStats, shareOrDownloadWorkoutCard } from '../../utils/workoutShareCard';
import { showToast } from '../ui/GlobalToast';
import { ModalOverlay } from '../ui/ModalOverlay';
import { SummaryFooterDock, SummarySecondaryActions } from './summary/SummaryActions';
import SummaryDetailsPanel from './summary/SummaryDetailsPanel';
import SummaryMasthead from './summary/SummaryMasthead';
import SummaryOverviewPanel from './summary/SummaryOverviewPanel';
import { useWorkoutSummaryData } from './summary/useWorkoutSummaryData';
import { computeSummaryStats, findTopLift } from './summary/workoutSummaryStats';

interface WorkoutSummaryProps {
  isOpen: boolean;
  session: Partial<WorkoutSession>;
  onClose: () => void;
  onSaveAsTemplate?: () => void;
  onRepeatWorkout?: () => void;
  onViewProgress?: () => void;
}

const HEADLINE_DELAY = 0.15;
const STATS_START = 0.5;
const EXERCISES_START = 0.78;
const SPARKS_DELAY = 1.0;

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

  const stats = useMemo(() => computeSummaryStats(session), [session]);

  const xp = useMemo(
    () =>
      computeWorkoutXp({
        totalVolumeKg: stats.totalVolume,
        completedSets: stats.totalSets,
        personalRecords: prsCount,
      }),
    [stats.totalVolume, stats.totalSets, prsCount]
  );

  // Snapshot pre-award XP once at mount, derive cumulative XP inline during render,
  // and persist idempotently in the effect (no setState-in-effect derivation).
  const [xpBaseline] = useState(() => ({
    total: getTotalXp(),
    alreadyCounted: isSessionCounted(session.id),
  }));
  useEffect(() => {
    if (xp > 0) {
      awardSessionXp(xp, session.id);
    }
  }, [xp, session.id]);
  const xpTotal = xpBaseline.alreadyCounted ? xpBaseline.total : xpBaseline.total + xp;
  const { level, intoLevel, levelSpan } = useMemo(() => levelFromXp(xpTotal), [xpTotal]);

  const workedMuscles = useMemo(() => {
    const set = new Set<string>();
    for (const ex of session.exercises ?? []) {
      const muscle = ex.targetMuscle || ex.muscleGroup || '';
      if (muscle.length > 0) set.add(muscle);
    }
    return Array.from(set);
  }, [session.exercises]);

  const dateLabel = useMemo(
    () =>
      new Date().toLocaleDateString('he-IL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }),
    []
  );

  const handleExportCSV = useCallback(() => {
    exportWorkoutHistoryCSV([session as WorkoutSession]);
  }, [session]);

  const handleRepeat = useCallback(() => {
    triggerHapticEffect('success');
    onRepeatWorkout?.();
    onClose();
  }, [onRepeatWorkout, onClose]);

  const handleRateWorkout = useCallback(
    (rating: number) => {
      setWorkoutRating(rating);
      if (!session.id) return;
      const updated = { ...session, rating } as WorkoutSession;
      saveWorkoutSession(updated).catch((err) => {
        logger.workout.warn('Failed to save workout rating', err);
      });
    },
    [session]
  );

  const topLift = useMemo(
    () => findTopLift(stats.exerciseStats, prExercises),
    [stats.exerciseStats, prExercises]
  );

  const handleShare = useCallback(async () => {
    if (!navigator.share) return;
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
    } else if (topLift) {
      headline = `${topLift.exerciseName} · ${topLift.weight} ק״ג × ${topLift.reps}`;
    }

    const text = headline ? `${headline}\n${receipt}` : receipt;
    try {
      await navigator.share({ title: 'סיכום אימון', text });
    } catch (err) {
      logger.workout.warn('Failed to share workout summary', err);
    }
  }, [stats, prsCount, streakMilestone, topLift]);

  const shareCardTitle = useMemo(() => {
    const translated = new Set<string>();
    for (const muscle of workedMuscles) {
      const label = translateMuscle(muscle);
      if (label && label !== 'אחר') translated.add(label);
    }
    if (translated.size > 0) return Array.from(translated).slice(0, 2).join(' + ');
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

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await handleShare();
      } else {
        showToast('לא הצלחנו ליצור כרטיס תמונה כרגע. נסו שוב.', { variant: 'error' });
      }
    } finally {
      setIsSharingCard(false);
    }
  }, [isSharingCard, shareStats, showDownloadedFeedback, handleShare]);

  useCountUp(headlineRef, prsCount, {
    delay: HEADLINE_DELAY,
    duration: DUR.slow,
    pop: true,
    enabled: isOpen && prsCount > 0,
  });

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
        className="w-full max-w-lg lg:max-w-3xl overflow-hidden flex flex-col scale-pop-in bg-[var(--fs-bg)] border border-[var(--fs-surface-2)]"
        style={{
          borderRadius: '24px 18px 24px 18px',
          boxShadow: 'var(--shadow-deep)',
          maxHeight: '90dvh',
        }}
      >
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col bg-[var(--fs-bg)]">
          <SummaryMasthead
            mastheadRef={mastheadRef}
            headlineRef={headlineRef}
            isPrCelebration={isPrCelebration}
            prsCount={prsCount}
            dateLabel={dateLabel}
            stats={stats}
          />

          <div className="tab-row mx-5 mt-3 shrink-0" role="tablist" aria-label="תצוגת סיכום אימון">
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
                  className={`tab focus-ring min-h-[44px] tracking-[-0.01em]${isSelected ? ' active' : ''}`}
                >
                  {v === 'overview' ? 'סקירה' : 'פרטים'}
                </button>
              );
            })}
          </div>

          <div className="px-5 pt-5 pb-4 bg-[var(--fs-bg)]">
            <AnimatePresence mode="wait">
              {view === 'overview' ? (
                <SummaryOverviewPanel
                  panelId={`${tabIdPrefix}-panel-overview`}
                  labelledById={`${tabIdPrefix}-tab-overview`}
                  reduced={reduced}
                  stats={stats}
                  prsCount={prsCount}
                  prExercises={prExercises}
                  session={session}
                  comparison={comparison}
                  statsStartDelay={STATS_START}
                  exercisesStartDelay={EXERCISES_START}
                  xp={xp}
                  level={level}
                  intoLevel={intoLevel}
                  levelSpan={levelSpan}
                  workoutRating={workoutRating}
                  onRateWorkout={handleRateWorkout}
                  workedMuscles={workedMuscles}
                  shareStats={shareStats}
                  isSharingCard={isSharingCard}
                  onShareCard={handleShareCard}
                  onDownloadedFeedback={showDownloadedFeedback}
                />
              ) : (
                <SummaryDetailsPanel
                  panelId={`${tabIdPrefix}-panel-details`}
                  labelledById={`${tabIdPrefix}-tab-details`}
                  reduced={reduced}
                  exerciseStats={stats.exerciseStats}
                  prExercises={prExercises}
                />
              )}
            </AnimatePresence>
          </div>

          <SummarySecondaryActions
            onViewProgress={onViewProgress}
            onRepeatWorkout={onRepeatWorkout}
            onRepeat={handleRepeat}
            onShareCard={handleShareCard}
            isSharingCard={isSharingCard}
            cardFeedback={cardFeedback}
            onExportCSV={handleExportCSV}
            onSaveAsTemplate={onSaveAsTemplate}
          />
        </div>

        <SummaryFooterDock cardFeedback={cardFeedback} onClose={onClose} />
      </m.div>
    </ModalOverlay>
  );
};

export default React.memo(WorkoutSummary);
