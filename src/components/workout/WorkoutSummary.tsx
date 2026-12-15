// WorkoutSummary - Fresh Steel / Obsidian design language
// Orchestrates masthead, overview/details panels, share card, XP & finish choreography.

import { useReducedMotion } from '@/hooks/useReducedMotion';
import { computeWorkoutXp } from '@/utils/workoutXp';
import { AnimatePresence, m } from 'framer-motion';
import React, { useCallback, useEffect, useId, useMemo, useReducer, useRef } from 'react';
import { saveWorkoutSession } from '../../services/dataService';
import { exportWorkoutHistoryCSV } from '../../services/exportService';
import type { WorkoutSession } from '../../types';
import { triggerHapticEffect } from '../../utils/haptics';
import { logger } from '../../utils/logger';
import { type WorkoutShareStats, shareOrDownloadWorkoutCard } from '../../utils/workoutShareCard';
import { showToast } from '../ui/GlobalToast';
import { ModalOverlay } from '../ui/ModalOverlay';
import { SummaryFooterDock, SummarySecondaryActions } from './summary/SummaryActions';
import SummaryDetailsPanel from './summary/SummaryDetailsPanel';
import SummaryMasthead from './summary/SummaryMasthead';
import SummaryOverviewPanel from './summary/SummaryOverviewPanel';
import SummaryViewTabs, { type SummaryViewTab } from './summary/SummaryViewTabs';
import {
  buildShareCardTitle,
  buildSummaryShareText,
  extractWorkedMuscles,
} from './summary/summaryShareHelpers';
import { useSummaryCelebration } from './summary/useSummaryCelebration';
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

interface SummaryUiState {
  view: SummaryViewTab;
  workoutRating: number | null;
  isSharingCard: boolean;
  cardFeedback: string | null;
}

type SummaryUiAction =
  | { type: 'SET_VIEW'; view: SummaryViewTab }
  | { type: 'SET_RATING'; rating: number }
  | { type: 'SET_SHARING'; isSharingCard: boolean }
  | { type: 'SET_FEEDBACK'; cardFeedback: string | null };

const INITIAL_UI_STATE: SummaryUiState = {
  view: 'overview',
  workoutRating: null,
  isSharingCard: false,
  cardFeedback: null,
};

function summaryUiReducer(state: SummaryUiState, action: SummaryUiAction): SummaryUiState {
  switch (action.type) {
    case 'SET_VIEW':
      return { ...state, view: action.view };
    case 'SET_RATING':
      return { ...state, workoutRating: action.rating };
    case 'SET_SHARING':
      return { ...state, isSharingCard: action.isSharingCard };
    case 'SET_FEEDBACK':
      return { ...state, cardFeedback: action.cardFeedback };
  }
}

const STATS_START = 0.5;
const EXERCISES_START = 0.78;

const WorkoutSummary: React.FC<WorkoutSummaryProps> = ({
  isOpen,
  session,
  onClose,
  onSaveAsTemplate,
  onRepeatWorkout,
  onViewProgress,
}) => {
  const [ui, dispatchUi] = useReducer(summaryUiReducer, INITIAL_UI_STATE);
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
  const tabIdPrefix = useId();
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

  const { level, intoLevel, levelSpan, isPrCelebration } = useSummaryCelebration({
    isOpen,
    sessionId: session.id,
    xp,
    prsCount,
    isFirstSession,
    streakMilestone,
    reduced,
    mastheadRef,
    headlineRef,
  });

  const workedMuscles = useMemo(() => extractWorkedMuscles(session.exercises), [session.exercises]);

  const dateLabel = useMemo(
    () =>
      new Date().toLocaleDateString('he-IL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }),
    []
  );

  const handleSelectView = useCallback((view: SummaryViewTab) => {
    dispatchUi({ type: 'SET_VIEW', view });
  }, []);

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
      dispatchUi({ type: 'SET_RATING', rating });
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
    const text = buildSummaryShareText(stats, prsCount, streakMilestone, topLift);
    try {
      await navigator.share({ title: 'סיכום אימון', text });
    } catch (err) {
      logger.workout.warn('Failed to share workout summary', err);
    }
  }, [stats, prsCount, streakMilestone, topLift]);

  const shareCardTitle = useMemo(
    () => buildShareCardTitle(workedMuscles, stats.cardioHero),
    [workedMuscles, stats.cardioHero]
  );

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
    dispatchUi({ type: 'SET_FEEDBACK', cardFeedback: message });
    if (cardFeedbackTimerRef.current !== null) {
      window.clearTimeout(cardFeedbackTimerRef.current);
    }
    cardFeedbackTimerRef.current = window.setTimeout(() => {
      dispatchUi({ type: 'SET_FEEDBACK', cardFeedback: null });
    }, 3500);
  }, []);

  const handleShareCard = useCallback(async () => {
    if (ui.isSharingCard) return;
    dispatchUi({ type: 'SET_SHARING', isSharingCard: true });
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
      dispatchUi({ type: 'SET_SHARING', isSharingCard: false });
    }
  }, [ui.isSharingCard, shareStats, showDownloadedFeedback, handleShare]);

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

          <SummaryViewTabs
            tabIdPrefix={tabIdPrefix}
            view={ui.view}
            onSelectView={handleSelectView}
          />

          <div className="px-5 pt-5 pb-4 bg-[var(--fs-bg)]">
            <AnimatePresence mode="wait">
              {ui.view === 'overview' ? (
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
                  workoutRating={ui.workoutRating}
                  onRateWorkout={handleRateWorkout}
                  workedMuscles={workedMuscles}
                  shareStats={shareStats}
                  isSharingCard={ui.isSharingCard}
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
            {...(onViewProgress ? { onViewProgress } : {})}
            {...(onRepeatWorkout ? { onRepeatWorkout } : {})}
            onRepeat={handleRepeat}
            onShareCard={handleShareCard}
            isSharingCard={ui.isSharingCard}
            cardFeedback={ui.cardFeedback}
            onExportCSV={handleExportCSV}
            {...(onSaveAsTemplate ? { onSaveAsTemplate } : {})}
          />
        </div>

        <SummaryFooterDock cardFeedback={ui.cardFeedback} onClose={onClose} />
      </m.div>
    </ModalOverlay>
  );
};

export default React.memo(WorkoutSummary);
