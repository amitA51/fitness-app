// ActiveWorkout - Main workout component that composes everything
// This replaces the old 1295-line monolithic ActiveWorkout.tsx

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getProgramDayMetadata } from '../../data/bbtProgramMetadata';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { listMyAssignments } from '../../services/coach/assignmentService';
import { normalizeExerciseName } from '../../services/prService';
import { TRAINING_DAYS, getProgress } from '../../services/programProgressService';
import { ensurePersistentStorage } from '../../services/storagePersistence';
import { prepareTemplateForStart } from '../../services/supabaseSyncOrchestrator';
import type { ActiveExercise, PersonalItem, WorkoutSettings } from '../../types';
import { logger } from '../../utils/logger';
import { cn } from '../../utils/styles';
import { showToast } from '../ui/GlobalToast';

import { useWorkoutDerived, useWorkoutDispatch, useWorkoutState } from './core/WorkoutContext';
// Core
import { WorkoutProvider } from './core/WorkoutProvider';
import { type IntervalResult, intervalResultEntry } from './core/intervalTimer';
import type { SwapLibraryMeta } from './core/workoutTypes';

// Components
import DesktopExerciseRail from './components/DesktopExerciseRail';
import DraftConflictDialog from './components/DraftConflictDialog';
import ExerciseDisplay from './components/ExerciseDisplay';
import PRCelebrationBanner from './components/PRCelebrationBanner';
import ProgressBar from './components/ProgressBar';
import SupersetPicker from './components/SupersetPicker';
// Aria-live announcer for screen readers (set complete, rest start/end, PRs)
import WorkoutAriaLive from './components/WorkoutAriaLive';
import OverlayLoader from './components/ui/OverlayLoader';

// Hooks
import { useExerciseSuggestions } from './hooks/useExerciseSuggestions';
import { usePersonalRecords } from './hooks/usePersonalRecords';
import { usePreviousData } from './hooks/usePreviousData';
import { getWorkingSetIndex } from './hooks/usePreviousSetData';
import { useSupersetMode } from './hooks/useSupersetMode';
import { useSwipeNavigation } from './hooks/useSwipeNavigation';
import { useWorkoutSave } from './hooks/useWorkoutSave';
import {
  useAccessibilitySettings,
  useDisplaySettings,
  useWorkoutSettings,
} from './hooks/useWorkoutSettings';
import { formatTime } from './hooks/useWorkoutTimer';

// Extracted components
import PreWorkoutScreen from './states/PreWorkoutScreen';

// Extracted sub-components (AR-2)
import {
  WorkoutBottomBar,
  WorkoutHeaderSection,
  WorkoutOverlays,
  WorkoutSummaryView,
  useWorkoutEffects,
  useWorkoutHandlers,
} from './active';
import { usePreWorkoutIntent } from './active/usePreWorkoutIntent';
import { useWorkoutKeyboardShortcuts } from './active/useWorkoutKeyboardShortcuts';

// Lazy loaded components (heavy - only loaded when needed)
const ExerciseSelector = React.lazy(() => import('./ExerciseSelector'));
const QuickExerciseForm = React.lazy(() => import('./QuickExerciseForm'));
const WorkoutPlanScreen = React.lazy(() => import('./states/WorkoutPlanScreen'));

// ============================================================
// TYPES
// ============================================================

interface ActiveWorkoutProps {
  item: PersonalItem;
  onUpdate: (id: string, updates: Partial<PersonalItem>) => void;
  onExit: () => void;
}

// Note: ParticleExplosion and EmptyWorkoutState moved to separate files
// for better code organization and maintainability

// ============================================================
// MAIN WORKOUT CONTENT
// ============================================================

export const WorkoutContent: React.FC<{
  item: PersonalItem;
  onUpdate: (id: string, updates: Partial<PersonalItem>) => void;
  onExit: () => void;
  initialTemplateId?: string;
}> = ({ item, onExit, initialTemplateId }) => {
  const state = useWorkoutState();
  const dispatch = useWorkoutDispatch();
  const derived = useWorkoutDerived();
  const isDesktop = useIsDesktop();
  const navigate = useNavigate();
  const location = useLocation();

  // Track whether the user started a fresh workout and wants the selector. The
  // intent is persisted (see usePreWorkoutIntent) so it SURVIVES remounts of both
  // WorkoutContent and WorkoutProvider, and is spent the moment the workout truly
  // starts, the user dismisses the sheet, or the user leaves the workout route.
  const [preWorkoutScreenShown, setPreWorkoutScreenShown] = usePreWorkoutIntent();

  // Clear the persisted pre-workout intent as soon as the workout actually has
  // exercises (currentExercise is truthy). From that point we have left the
  // empty fresh-start window, so the safety-net effect must never re-open the
  // selector again — clearing the flag guarantees the persisted intent only
  // lives during the empty pre-workout window and cannot leak mid-workout or
  // into a later session.
  useEffect(() => {
    if (derived.currentExercise && preWorkoutScreenShown) {
      setPreWorkoutScreenShown(false);
    }
  }, [derived.currentExercise, preWorkoutScreenShown, setPreWorkoutScreenShown]);

  // Empty-start deep-link: the dashboard "אימון ריק" choice navigates here with
  // { startEmpty: true } to skip the PreWorkout welcome and open the exercise
  // selector directly — its label promises "add exercises as you go", so a second
  // "התחל אימון" tap is friction. Mirrors PreWorkoutScreen.onStartWorkout exactly.
  // One-shot on arrival; no-ops when a workout is already in progress; the nav
  // state is cleared first so a later remount/back-nav can't re-open the selector.
  // biome-ignore lint/correctness/useExhaustiveDependencies: one-shot on arrival
  useEffect(() => {
    if (!(location.state as { startEmpty?: boolean } | null)?.startEmpty) return;
    navigate(location.pathname, { replace: true, state: null });
    if (derived.currentExercise) return;
    dispatch({ type: 'SET_MODAL_STATE', payload: { modal: 'goal', isOpen: false } });
    dispatch({ type: 'SET_MODAL_STATE', payload: { modal: 'warmup', isOpen: false } });
    setPreWorkoutScreenShown(true);
    dispatch({ type: 'OPEN_SELECTOR' });
  }, []);

  // Inline coach injection for the workout surface: the most recent coach-assigned
  // program (kind === 'program' with a templateId). Sourced from Supabase, so it
  // degrades gracefully offline/guest (stays null, card simply isn't rendered).
  const [coachProgram, setCoachProgram] = useState<{
    id: string;
    title: string | null;
    templateId: string;
  } | null>(null);
  const [startingCoachProgram, setStartingCoachProgram] = useState(false);

  // Inline built-in-program injection: read synchronously via lazy initializer
  // (no extra mount-time useEffect render pass). Read-only from localStorage
  // progress (never enrolls); stays null for trainees not in an active program.
  const [programDay] = useState<{
    title: string;
    subtitle: string;
  } | null>(() => {
    const progress = getProgress();
    if (!progress || progress.status !== 'active') return null;
    const dayType = TRAINING_DAYS[progress.currentDayIndex] ?? 'Upper';
    const day = getProgramDayMetadata(progress.currentWeek, dayType);
    if (!day) return null;
    return {
      title: `שבוע ${progress.currentWeek} · ${day.dayHe}`,
      subtitle: `${day.exerciseCount} תרגילים · ${day.blockHe}`,
    };
  });
  const [startingProgram, setStartingProgram] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const assignments = await listMyAssignments();
        const program = assignments.find((a) => a.kind === 'program' && a.templateId);
        if (cancelled || !program || !program.templateId) return;
        setCoachProgram({ id: program.id, title: program.title, templateId: program.templateId });
      } catch (err) {
        // Offline/guest: no coach card. Log for visibility, never surface to the user here.
        logger.workout?.warn?.('coach program assignment load failed', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Local state
  const [showFinishConfirm, setShowFinishConfirm] = useState(false);
  const [finishIntent, setFinishIntent] = useState<'finish' | 'cancel'>('finish');

  // Draft-vs-template conflict: the user explicitly asked to start a template
  // but a restored unfinished draft already populated the reducer (the
  // template-load effect bails when exercises exist). Captured ONCE at mount —
  // the user must choose between resuming the draft and starting fresh,
  // instead of the draft silently hijacking the requested program.
  const [showDraftConflict, setShowDraftConflict] = useState(
    () => !!initialTemplateId && state.exercises.length > 0
  );
  const handleResumeDraft = useCallback(() => setShowDraftConflict(false), []);
  const handleStartNewFromTemplate = useCallback(() => {
    // Discard the draft in place; with exercises empty again, the
    // template-load effect in useWorkoutEffects fires and loads the program.
    dispatch({ type: 'RESET_ACTIVE_WORKOUT' });
    setShowDraftConflict(false);
  }, [dispatch]);

  // PR celebration dismiss (auto-fired by the banner after ~2.5s).
  const handleDismissPRCelebration = useCallback(
    () => dispatch({ type: 'HIDE_PR_CELEBRATION' }),
    [dispatch]
  );

  // Optional pre-workout planning table. `planningMode` gates a full-screen
  // planning step; `planDraft` holds the exercises picked in the selector that
  // seed it. Both are transient UI state — nothing is committed to the reducer
  // until the trainee taps "התחל אימון" (which dispatches SET_EXERCISES).
  const [planningMode, setPlanningMode] = useState(false);
  const [planDraft, setPlanDraft] = useState<ActiveExercise[]>([]);

  // Dismissing the picker with nothing picked SPENDS the pre-workout intent.
  // Watched as a true→false edge rather than a standing condition, and read after
  // the commit, which is what lets it tell the three closes apart in one place:
  // a confirm lands ADD_EXERCISES in the same batch (exercises are no longer
  // empty), "תכננו מראש" lands planningMode in the same batch, and a real
  // dismissal lands neither. Without this the flag stayed '1' in sessionStorage,
  // so the next remount of this component — provider hydration, a route bounce —
  // read the intent back out and re-opened the sheet the user had just closed.
  const selectorWasOpenRef = useRef(false);
  useEffect(() => {
    const wasOpen = selectorWasOpenRef.current;
    selectorWasOpenRef.current = state.showExerciseSelector;
    if (!wasOpen || state.showExerciseSelector) return;
    if (state.exercises.length === 0 && !planningMode && preWorkoutScreenShown) {
      setPreWorkoutScreenShown(false);
    }
  }, [
    state.showExerciseSelector,
    state.exercises.length,
    planningMode,
    preWorkoutScreenShown,
    setPreWorkoutScreenShown,
  ]);

  // Track pending setTimeout IDs to clear on unmount (prevent dispatch-after-unmount)
  const pendingTimeouts = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Settings — memoized to keep stable reference for memo'd children
  const workoutSettings: Partial<WorkoutSettings> = useMemo(
    () => state.appSettings?.workoutSettings || {},
    [state.appSettings?.workoutSettings]
  );

  // Extract primitives passed as props so child memo() is not broken by
  // the workoutSettings object reference changing on every state tick.
  const enableQuickWeightButtons = workoutSettings.enableQuickWeightButtons ?? true;
  const enableQuickRepsButtons = workoutSettings.enableQuickRepsButtons ?? true;

  // Save/finish flow (summary state + confirm-finish handler) lives in a hook.
  const {
    showSummary,
    completedSession,
    isSaving,
    saveError,
    setSaveError,
    shortSessionAsk,
    resolveShortSession,
    handleConfirmFinish,
  } = useWorkoutSave({
    state,
    dispatch,
    workoutSettings,
    finishIntent,
    setShowFinishConfirm,
    item,
    onExit,
    templateId: initialTemplateId,
  });

  // ── Back-button guard ─────────────────────────────────────────────────
  // A stray hardware-Back / swipe-back must not silently tear down a live
  // session. While exercises exist we keep a same-URL sentinel entry on the
  // history stack: pressing Back pops the sentinel (the /workout route — and
  // this component — stay mounted), and we convert the gesture into the
  // existing discard-confirm dialog while re-arming the sentinel.
  const hasLiveSession = state.exercises.length > 0 && !showSummary;
  useEffect(() => {
    if (!hasLiveSession) return undefined;
    window.history.pushState({ fsWorkoutGuard: true }, '');
    const onPopState = () => {
      window.history.pushState({ fsWorkoutGuard: true }, '');
      setFinishIntent('cancel');
      setShowFinishConfirm(true);
    };
    // Tab close / refresh — native confirm (session state is auto-persisted,
    // but the user should still know they're leaving mid-workout).
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('beforeunload', onBeforeUnload);
      // Consume the sentinel so post-workout navigation isn't one entry
      // behind. Skipped when the router already moved on (state isn't ours).
      if ((window.history.state as { fsWorkoutGuard?: boolean } | null)?.fsWorkoutGuard) {
        window.history.back();
      }
    };
  }, [hasLiveSession]);

  // Ask browser for durable IndexedDB storage once a live workout begins
  // (covers free start, template launch, coach program, and BBT program).
  const persistentStorageAskedRef = useRef(false);
  useEffect(() => {
    if (!hasLiveSession || persistentStorageAskedRef.current) return;
    persistentStorageAskedRef.current = true;
    void ensurePersistentStorage();
  }, [hasLiveSession]);
  // Superset creation via picker bottom sheet + remove handler.
  const {
    supersetPickerOpen,
    supersetAnchorId,
    openSupersetPicker,
    closeSupersetPicker,
    confirmSuperset,
    handleRemoveSuperset,
  } = useSupersetMode({
    dispatch,
    defaultRestTime: workoutSettings.defaultRestTime,
  });

  // Shared 5-minute cached previous working sets for NumpadOverlay history/presets.
  const { previousSets: currentPreviousSets } = usePreviousData(derived.currentExercise?.name);

  // Exercise name suggestions + personal exercise library (loaded once on mount).
  const { nameSuggestions, personalExerciseLibrary } = useExerciseSuggestions();

  // Template-loaded exercises carry no equipment of their own. Resolve it from the
  // library by NAME (live ids are minted fresh every workout), so the progression
  // chip steps a dumbbell by 2 kg instead of a barbell's 2.5, and the tutorial's
  // equipment badge is not blank for them.
  const liveExerciseName = derived.currentExercise?.name;
  const currentOwnEquipment = derived.currentExercise?.equipment;
  const currentEquipment = useMemo(() => {
    if (currentOwnEquipment) return currentOwnEquipment;
    const key = normalizeExerciseName(liveExerciseName);
    if (!key) return undefined;
    const match = personalExerciseLibrary.find((pe) => normalizeExerciseName(pe.name) === key);
    return match?.equipment || undefined;
  }, [currentOwnEquipment, liveExerciseName, personalExerciseLibrary]);

  // PR tracking
  const { getPRForExercise } = usePersonalRecords(state.exercises, state.currentExerciseIndex);

  // Interval-timer result → a finished HIIT entry in this workout.
  const handleLogInterval = useCallback(
    (result: IntervalResult) => {
      dispatch({ type: 'LOG_INTERVAL_RESULT', payload: intervalResultEntry(result) });
      showToast('הטיימר נשמר באימון', { variant: 'success' });
    },
    [dispatch]
  );

  // Celebration System

  // Settings hooks (WakeLock ownership is consolidated in WorkoutProvider)
  const { announceSetComplete } = useWorkoutSettings();
  const displaySettings = useDisplaySettings();

  // Stabilize display setting primitives so child memo() holds when the
  // settings object reference changes but values are identical.
  const showGhostValues = displaySettings.showGhostValues;
  const showVolumePreview = displaySettings.showVolumePreview;

  // Apply accessibility settings (this hook has side effects that apply to document)
  useAccessibilitySettings();

  // All side effects (announcements, template loading, start flow, water reminder)
  useWorkoutEffects({
    dispatch,
    exercises: state.exercises,
    currentExerciseIndex: state.currentExerciseIndex,
    workoutSettings,
    showGoalSelector: state.showGoalSelector,
    showWarmup: state.showWarmup,
    showCooldown: state.showCooldown,
    showExerciseSelector: state.showExerciseSelector,
    showQuickForm: state.showQuickForm,
    initialTemplateId,
    preWorkoutScreenShown,
    completedSetsCount: derived.completedSetsCount,
    currentExercise: derived.currentExercise,
    announceSetComplete,
    pendingTimeouts,
  });

  // Stable nextSetHint string for InlineRestTimer (Hebrew kicker).
  const nextSetHint = useMemo(() => {
    if (derived.activeSetIndex >= 0) {
      return `הסט הבא · ${String(derived.activeSetIndex + 1).padStart(2, '0')}`;
    }
    return undefined;
  }, [derived.activeSetIndex]);

  // Planned weight/reps for the upcoming set — rendered as a dir="ltr" numeric
  // chip in the rest timer so the user previews exactly what's next. Read from
  // the active set; 0 means "not yet planned" and the chip is omitted.
  const nextSetTargets = useMemo(() => {
    if (derived.activeSetIndex < 0) return undefined;
    const nextSet = derived.currentExercise?.sets?.[derived.activeSetIndex];
    if (!nextSet) return undefined;
    return { weight: nextSet.weight ?? 0, reps: nextSet.reps ?? 0 };
  }, [derived.activeSetIndex, derived.currentExercise]);

  // PR info for current exercise — Hebrew-first with LRI/PDI number isolation
  // so it always reads "שיא 120 ק״ג" cleanly in RTL (never "ק״ג 120 :PR").
  const prInfo = useMemo(() => {
    if (!derived.currentExercise) return '';
    const pr = getPRForExercise(derived.currentExercise.name ?? '');
    if (!pr) return '';
    return `שיא \u2066${pr.maxWeight}\u2069 ק״ג`;
  }, [derived.currentExercise, getPRForExercise]);

  // Workout stats for confirm dialog — computed lazily ONLY when the finish
  // confirmation sheet is actually open so normal set-logging never allocates it.
  const workoutStats = useMemo(() => {
    if (!showFinishConfirm) {
      return {
        completedSets: 0,
        totalVolume: 0,
        duration: '00:00',
        pendingSets: 0,
      };
    }
    const elapsed = Math.floor((Date.now() - state.startTimestamp - state.totalPausedTime) / 1000);
    // Non-warmup sets with data entered but never checked — the session
    // builder silently drops them, so the confirm dialog warns first.
    const pendingSets = state.exercises.reduce(
      (sum, ex) =>
        sum +
        (ex.sets ?? []).filter(
          (s) => !s.completedAt && !s.isWarmup && ((s.weight ?? 0) > 0 || (s.reps ?? 0) > 0)
        ).length,
      0
    );
    return {
      completedSets: derived.completedSetsCount,
      totalVolume: derived.totalVolume,
      duration: formatTime(elapsed),
      pendingSets,
    };
  }, [
    showFinishConfirm,
    state.startTimestamp,
    state.totalPausedTime,
    state.exercises,
    derived.completedSetsCount,
    derived.totalVolume,
  ]);

  // All dispatch-wrapper handlers extracted to a hook for brevity.
  const currentExerciseName = derived.currentExercise?.name || '';
  const {
    handleUpdateSet,
    handleCompleteSet,
    handleAddSet,
    handleOpenNumpad,
    handleUndoSet,
    handleSkipSet,
    handleUpdateSetSegments,
    handleUpdateRPE,
    handleUpdateRpeTag,
    handleToggleTechnique,
    handleAddWarmupRamp,
    handleOpenPlateCalc,
    handleClosePlateCalc,
    handleUpdateNotes,
    handleEditSet,
    handleEditSetInList,
    handleDeleteSet,
    handleRenameExercise,
    handleTogglePause,
    handleFinishRequest,
    handleDiscardRequest,
    handleChangeExercise,
    handleNextExercise,
    handleOpenDrawer,
    handleCloseDrawer,
    handleCloseSelector,
    handleAddExercise,
    handleAddExercises,
    handleSkipRest,
    handleAddRestTime,
    handleNumpadInput,
    handleNumpadSetValue,
    handleNumpadDelete,
    handleNumpadSubmit,
    handleNumpadSubmitAdvance,
    handleNumpadClear,
    handleCloseNumpad,
    handleCloseSettings,
    handleUpdateSetting,
    handleOpenSettings,
    handleOpenTutorial,
    handleReorderExercises,
    handleSelectExerciseFromList,
    handleRemoveExercise,
    handleOpenQuickForm,
    handleCloseQuickForm,
    handleCancelFinish,
    handleCooldownFromFinish,
    handleCloseGoalSelector,
    handleWarmupComplete,
    handleWarmupSkip,
    handleCooldownComplete,
    handleCooldownSkip,
    handleCloseTutorial,
    handleOpenSelector,
    handleGoalSelect,
  } = useWorkoutHandlers({
    currentExerciseIndex: state.currentExerciseIndex,
    exercisesLength: state.exercises.length,
    exercises: state.exercises,
    personalExerciseLibrary,
    workoutSettings,
    currentExerciseName,
    setFinishIntent,
    setShowFinishConfirm,
    setSaveError,
    pendingTimeouts,
  });

  // Guard against accidental rapid double-tap / shortcut-plus-click double logging
  // while keeping single-tap set logging instantaneous (0ms delay).
  // Also auto-commits visible ghost weight/reps from last session when the lifter
  // taps "סיום סט" directly without re-typing, so logged volume & next-set carry
  // match what was shown on screen (Hevy/Strong behavior).
  const COMPLETE_SET_COOLDOWN_MS = 650;
  const lastCompleteSetAtRef = useRef(0);
  const handleGuardedCompleteSet = useCallback(() => {
    const now = Date.now();
    if (now - lastCompleteSetAtRef.current < COMPLETE_SET_COOLDOWN_MS) return;
    lastCompleteSetAtRef.current = now;

    const curEx = derived.currentExercise;
    const curSet = derived.currentSet;
    if (
      showGhostValues &&
      curEx &&
      curSet &&
      !curSet.isWarmup &&
      curEx.trackingType !== 'cardio' &&
      !curEx.isTimed &&
      currentPreviousSets &&
      currentPreviousSets.length > 0
    ) {
      const workingIdx = getWorkingSetIndex(curEx.sets ?? [], derived.activeSetIndex);
      const prevMatch =
        workingIdx >= 0
          ? (currentPreviousSets[workingIdx] ?? currentPreviousSets[currentPreviousSets.length - 1])
          : undefined;
      if (prevMatch) {
        if ((curSet.weight ?? 0) === 0 && (prevMatch.weight ?? 0) > 0) {
          dispatch({ type: 'UPDATE_SET', payload: { field: 'weight', value: prevMatch.weight } });
        }
        if ((curSet.reps ?? 0) === 0 && (prevMatch.reps ?? 0) > 0) {
          dispatch({ type: 'UPDATE_SET', payload: { field: 'reps', value: prevMatch.reps } });
        }
      }
    }

    handleCompleteSet();
  }, [
    handleCompleteSet,
    showGhostValues,
    derived.currentExercise,
    derived.currentSet,
    derived.activeSetIndex,
    currentPreviousSets,
    dispatch,
  ]);

  const handleChangeDefaultRestTime = useCallback(
    (seconds: number) => {
      handleUpdateSetting('defaultRestTime', seconds);
    },
    [handleUpdateSetting]
  );

  // Seed PlateCalculatorOverlay from the active set's visible display weight:
  // explicit weight > visible ghost weight from last session > last completed set > 60 kg.
  const plateCalcInitialWeight = useMemo(() => {
    const curSet = derived.currentSet;
    if (curSet && (curSet.weight ?? 0) > 0) {
      return curSet.weight;
    }
    const curEx = derived.currentExercise;
    if (
      showGhostValues &&
      curEx &&
      curSet &&
      !curSet.isWarmup &&
      currentPreviousSets &&
      currentPreviousSets.length > 0
    ) {
      const workingIdx = getWorkingSetIndex(curEx.sets ?? [], derived.activeSetIndex);
      const prevMatch =
        workingIdx >= 0
          ? (currentPreviousSets[workingIdx] ?? currentPreviousSets[currentPreviousSets.length - 1])
          : undefined;
      if (prevMatch && (prevMatch.weight ?? 0) > 0) {
        return prevMatch.weight;
      }
    }
    const lastLoaded = curEx?.sets
      ?.slice()
      .reverse()
      .find((s) => (s.weight ?? 0) > 0);
    return lastLoaded?.weight || 60;
  }, [
    derived.currentSet,
    derived.currentExercise,
    derived.activeSetIndex,
    showGhostValues,
    currentPreviousSets,
  ]);

  // "התחל סט הבא" from the rest timer: skip rest AND open the weight entry for
  // the next set in one tap, removing the skip-then-find-input step.
  const handleStartNextSet = useCallback(() => {
    handleSkipRest();
    handleOpenNumpad('weight');
  }, [handleSkipRest, handleOpenNumpad]);

  // Direct SET_REST_TIME dispatch for rest-timer presets and manual launcher.
  const handleSetRestTime = useCallback(
    (seconds: number) => {
      dispatch({ type: 'SET_REST_TIME', payload: seconds });
    },
    [dispatch]
  );

  const handleStartManualRestTimer = useCallback(() => {
    const restSec =
      derived.currentExercise?.targetRestTime || workoutSettings.defaultRestTime || 90;
    dispatch({ type: 'SET_REST_TIME', payload: Math.max(15, restSec) });
  }, [dispatch, derived.currentExercise?.targetRestTime, workoutSettings.defaultRestTime]);

  // Plate calculator apply CTA writes the loaded barbell weight directly into the active set.
  const handleApplyPlateWeight = useCallback(
    (weight: number) => {
      handleUpdateSet('weight', weight);
      handleClosePlateCalc();
    },
    [handleUpdateSet, handleClosePlateCalc]
  );

  const handleOpenPlateCalcFromNumpad = useCallback(() => {
    handleCloseNumpad();
    handleOpenPlateCalc();
  }, [handleCloseNumpad, handleOpenPlateCalc]);

  // Locate the most recently completed non-warmup set (for zero-detour post-set
  // RPE/RIR quick-rating inside InlineRestTimer, including across superset hops).
  const lastCompletedWorkingSet = useMemo(() => {
    let best: {
      exerciseIndex: number;
      setIndex: number;
      completedAt: string;
      rpe: number | null;
    } | null = null;
    for (let exIdx = 0; exIdx < state.exercises.length; exIdx++) {
      const sets = state.exercises[exIdx]?.sets ?? [];
      for (let setIdx = 0; setIdx < sets.length; setIdx++) {
        const s = sets[setIdx];
        if (!s || !s.completedAt || s.isWarmup || s.skipped) continue;
        if (!best || s.completedAt > best.completedAt) {
          best = {
            exerciseIndex: exIdx,
            setIndex: setIdx,
            completedAt: s.completedAt,
            rpe: s.rpe ?? null,
          };
        }
      }
    }
    return best;
  }, [state.exercises]);

  const handleRateLastCompletedSet = useCallback(
    (rpe: number | null) => {
      if (!lastCompletedWorkingSet) return;
      handleEditSetInList(lastCompletedWorkingSet.exerciseIndex, lastCompletedWorkingSet.setIndex, {
        rpe,
      });
    },
    [lastCompletedWorkingSet, handleEditSetInList]
  );

  // When inside a superset, surface the upcoming superset exercise name in the
  // rest timer ("הבא בסופרסט: ..."). Because COMPLETE_SET already advances
  // currentExerciseIndex to the next superset member, currentExercise IS the
  // upcoming superset move while resting.
  const supersetNextExerciseName = useMemo(() => {
    const cur = derived.currentExercise;
    if (!cur?.id || state.supersetGroups.length === 0) return undefined;
    const inGroup = state.supersetGroups.some((g) => g.exercises.includes(cur.id));
    if (!inGroup) return undefined;
    const hasOpenSet = (cur.sets ?? []).some((s) => !s.completedAt);
    return hasOpenSet ? cur.name : undefined;
  }, [derived.currentExercise, state.supersetGroups]);

  // Live mobile telemetry counts (working sets + current exercise volume).
  const { completedWorkingSets, totalWorkingSets, currentExerciseVolume } = useMemo(() => {
    let done = 0;
    let total = 0;
    for (const ex of state.exercises) {
      for (const s of ex.sets ?? []) {
        if (s.isWarmup || s.skipped) continue;
        total += 1;
        if (s.completedAt) done += 1;
      }
    }
    const exVol = (derived.currentExercise?.sets ?? []).reduce(
      (sum, s) =>
        s.completedAt && !s.isWarmup && !s.skipped ? sum + (s.weight || 0) * (s.reps || 0) : sum,
      0
    );
    return { completedWorkingSets: done, totalWorkingSets: total, currentExerciseVolume: exVol };
  }, [state.exercises, derived.currentExercise?.sets]);

  // Numpad context & history props (WS-CRIT-06) — only computed while numpad is open.
  const numpadContext = useMemo(() => {
    if (!state.numpad.isOpen || !state.numpad.target) {
      return {
        exerciseName: undefined,
        previousValue: undefined,
        lastWorkoutValue: undefined,
        currentValue: undefined,
        recentValues: undefined,
      };
    }
    const field = state.numpad.target;
    const sets = derived.currentExercise?.sets ?? [];
    const curSet = derived.currentSet;
    const currentValue = field === 'reps' ? curSet?.reps || 0 : curSet?.weight || 0;

    // Prior set in the current exercise (prefer previous working set if current is working).
    let previousValue: number | undefined;
    for (let i = derived.activeSetIndex - 1; i >= 0; i--) {
      const candidate = sets[i];
      if (!candidate || (!curSet?.isWarmup && candidate.isWarmup)) continue;
      const val = field === 'reps' ? candidate.reps : candidate.weight;
      if (typeof val === 'number' && val > 0) {
        previousValue = val;
        break;
      }
    }

    // Matching working set from the previous workout session.
    const workingIdx = curSet?.isWarmup ? -1 : getWorkingSetIndex(sets, derived.activeSetIndex);
    const lastPrevSet = workingIdx >= 0 ? currentPreviousSets?.[workingIdx] : undefined;
    const rawLast = lastPrevSet
      ? field === 'reps'
        ? lastPrevSet.reps
        : lastPrevSet.weight
      : undefined;
    const lastWorkoutValue = typeof rawLast === 'number' && rawLast > 0 ? rawLast : undefined;

    // Exercise-specific recent positive values (current session + prior session).
    const recentSet = new Set<number>();
    for (const s of sets) {
      if (s.isWarmup) continue;
      const val = field === 'reps' ? s.reps : s.weight;
      if (typeof val === 'number' && val > 0) recentSet.add(val);
    }
    for (const s of currentPreviousSets ?? []) {
      if (s.isWarmup) continue;
      const val = field === 'reps' ? s.reps : s.weight;
      if (typeof val === 'number' && val > 0) recentSet.add(val);
    }

    return {
      exerciseName: derived.currentExercise?.name,
      previousValue,
      lastWorkoutValue,
      currentValue,
      recentValues: recentSet.size > 0 ? Array.from(recentSet).slice(0, 6) : undefined,
    };
  }, [
    state.numpad.isOpen,
    state.numpad.target,
    derived.currentExercise,
    derived.currentSet,
    derived.activeSetIndex,
    currentPreviousSets,
  ]);

  // Mid-workout movement swap — replace the live exercise with a chosen
  // alternative from its "חלופות" sheet. Session-scoped: only the live exercise
  // changes (the persistent, next-time swap stays the Program-page swap). The
  // reducer keeps the prescription intact and re-lists the previous movement as
  // an alternative so the user can swap back. Selection haptic fires in the sheet.
  const handleSwapExercise = useCallback(
    (exerciseId: string, newName: string, libraryMeta?: SwapLibraryMeta) => {
      dispatch({ type: 'SWAP_EXERCISE', payload: { exerciseId, newName, libraryMeta } });
    },
    [dispatch]
  );

  // Horizontal swipe navigation between exercises (pointer-based, RTL-aware).
  const { handleSwipePointerDown, handleSwipePointerMove, handleSwipePointerEnd } =
    useSwipeNavigation({
      currentExerciseIndex: state.currentExerciseIndex,
      exercisesLength: state.exercises.length,
      onChangeExercise: handleChangeExercise,
    });

  const hasBlockingWorkoutOverlay =
    state.numpad.isOpen ||
    state.showExerciseSelector ||
    state.showQuickForm ||
    state.showSettings ||
    state.showPlateCalc ||
    state.showTutorial ||
    state.isDrawerOpen ||
    showFinishConfirm ||
    supersetPickerOpen;

  useWorkoutKeyboardShortcuts({
    enabled: isDesktop && hasLiveSession && !hasBlockingWorkoutOverlay,
    currentExerciseIndex: state.currentExerciseIndex,
    exercisesLength: state.exercises.length,
    onCompleteSet: handleGuardedCompleteSet,
    onChangeExercise: handleChangeExercise,
    onOpenSelector: handleOpenSelector,
  });

  const handleDeleteCurrentExerciseSet = useCallback(
    (setIndex: number) => handleDeleteSet(state.currentExerciseIndex, setIndex),
    [handleDeleteSet, state.currentExerciseIndex]
  );

  const totalSetsInWorkout = useMemo(
    () => state.exercises.reduce((sum, ex) => sum + (ex.sets?.length ?? 0), 0),
    [state.exercises]
  );

  const startCoachProgramRef = useRef<(() => Promise<void>) | null>(null);
  const handleStartCoachProgram = useCallback(async () => {
    if (!coachProgram || startingCoachProgram) return;
    const { templateId } = coachProgram;
    setStartingCoachProgram(true);
    try {
      await prepareTemplateForStart(templateId);
      navigate(`/workout/${templateId}`);
    } catch (err) {
      logger.workout?.error?.('failed to start coach program', err);
      setStartingCoachProgram(false);
      showToast('לא הצלחנו לטעון את האימון. בדקו את החיבור ונסו שוב.', {
        variant: 'error',
        duration: 8000,
        action: {
          label: 'נסו שוב',
          onClick: () => {
            void startCoachProgramRef.current?.();
          },
        },
      });
    }
  }, [coachProgram, startingCoachProgram, navigate]);

  useEffect(() => {
    startCoachProgramRef.current = handleStartCoachProgram;
  }, [handleStartCoachProgram]);

  // Materialize the built-in program's current day into the hidden runner
  // template and navigate to it. Mirrors Program.tsx's handleStart so both entry
  // points behave identically (same progress pointer, same reconcile-on-save).
  const handleStartProgram = async () => {
    if (!programDay || startingProgram) return;
    setStartingProgram(true);
    // Best-effort durability ask before a multi-week commitment; never blocks.
    void ensurePersistentStorage();
    try {
      // The actual exercise prescriptions are only needed after this explicit
      // start action. Keeping this dynamic prevents normal free/template
      // workouts from even scheduling the generated BBT catalog.
      const { startProgramDay } = await import('../../services/programCatalogService');
      const id = await startProgramDay();
      if (id) navigate(`/workout/${id}`);
      else setStartingProgram(false);
    } catch (err) {
      logger.workout?.error?.('failed to start program day', err);
      setStartingProgram(false);
    }
  };

  // If showing summary
  if (showSummary && completedSession) {
    return <WorkoutSummaryView completedSession={completedSession} onExit={onExit} />;
  }

  // Optional pre-workout planning table. Gated before the empty-state branch so
  // it owns the screen while the draft is uncommitted (the reducer still has no
  // exercises at this point — the draft lives entirely in WorkoutPlanScreen).
  if (planningMode) {
    return (
      <React.Suspense fallback={<OverlayLoader />}>
        <WorkoutPlanScreen
          initialExercises={planDraft}
          defaultSets={workoutSettings.defaultSets ?? 3}
          weightIncrement={workoutSettings.weightIncrementAmount ?? 2.5}
          goal={workoutSettings.defaultWorkoutGoal}
          oledMode={!!workoutSettings.oledMode}
          showGhostValues={showGhostValues}
          onStart={(exercises) => {
            dispatch({ type: 'SET_EXERCISES', payload: exercises });
            dispatch({ type: 'CHANGE_EXERCISE', payload: 0 });
            setPlanningMode(false);
            setPlanDraft([]);
          }}
          onCancel={() => {
            // Back to exercise selection: drop the draft and reopen the selector.
            setPlanningMode(false);
            setPlanDraft([]);
            dispatch({ type: 'OPEN_SELECTOR' });
          }}
        />
      </React.Suspense>
    );
  }

  // If no current exercise OR exercise has no name, show PreWorkoutScreen for initial welcome
  if (!derived.currentExercise || !derived.currentExercise.name?.trim()) {
    return (
      <>
        {/* PreWorkoutScreen is rendered OUTSIDE Suspense so it always stays
            mounted. Previously it shared one Suspense boundary with the lazy
            ExerciseSelector: pressing "התחל אימון" set showExerciseSelector,
            which mounted the lazy selector and SUSPENDED the shared boundary —
            replacing the whole subtree (including this welcome screen) with the
            blank fallback until the chunk resolved. On any delay/abort that read
            as "nothing happened / the library never opened". Keeping the welcome
            screen out of Suspense, and giving the lazy overlays their own
            boundary with a transparent fallback, makes the selector overlay
            reliably on top the moment its chunk is ready. */}
        <PreWorkoutScreen
          oledMode={!!workoutSettings.oledMode}
          defaultRestTime={workoutSettings.defaultRestTime ?? 90}
          onChangeDefaultRestTime={handleChangeDefaultRestTime}
          coachProgramTitle={coachProgram?.title ?? null}
          hasCoachProgram={!!coachProgram}
          isStartingCoachProgram={startingCoachProgram}
          onStartCoachProgram={handleStartCoachProgram}
          hasProgram={!!programDay}
          programTitle={programDay?.title ?? null}
          programSubtitle={programDay?.subtitle ?? null}
          isStartingProgram={startingProgram}
          onStartProgram={handleStartProgram}
          onStartWorkout={() => {
            // Mark that the welcome screen was shown. Clear any stuck flow modals
            // (goal/warmup can linger on if a prior session left them set) so the
            // selector isn't blocked, then open it for the empty-start path.
            dispatch({ type: 'SET_MODAL_STATE', payload: { modal: 'goal', isOpen: false } });
            dispatch({ type: 'SET_MODAL_STATE', payload: { modal: 'warmup', isOpen: false } });
            setPreWorkoutScreenShown(true);
            dispatch({ type: 'OPEN_SELECTOR' });
          }}
          onCancel={() => {
            // User explicitly cancelled — clear the persisted pre-workout intent
            // so the selector can't reopen on a future mount, close any open
            // modals, then exit.
            setPreWorkoutScreenShown(false);
            dispatch({ type: 'CLOSE_SELECTOR' });
            dispatch({ type: 'CLOSE_QUICK_FORM' });
            dispatch({ type: 'TOGGLE_SETTINGS', payload: false });
            setShowFinishConfirm(false);
            onExit();
          }}
          onSelectTemplate={(templateId: string) => {
            // SPA navigation (preserves app state) — the route remounts the
            // workout with this template via initialTemplateId. Previously this
            // did a full page reload (window.location.href), losing state.
            navigate(`/workout/${templateId}`);
          }}
        />

        {/* Lazy overlays get their OWN Suspense with a transparent fallback so a
            still-loading chunk can never blank the welcome screen behind them. */}
        {(state.showExerciseSelector || state.showQuickForm) && (
          <React.Suspense fallback={null}>
            {state.showExerciseSelector && (
              <ExerciseSelector
                isOpen={true}
                onSelect={(ex) => dispatch({ type: 'ADD_EXERCISE', payload: ex })}
                onSelectMany={(exs) => dispatch({ type: 'ADD_EXERCISES', payload: exs })}
                onClose={() => dispatch({ type: 'CLOSE_SELECTOR' })}
                onCreateNew={() => dispatch({ type: 'OPEN_QUICK_FORM' })}
                goal={workoutSettings.defaultWorkoutGoal}
                onPlanRequested={(exercises) => {
                  // Hand the picks to the planning table instead of starting now.
                  setPlanDraft(exercises);
                  setPlanningMode(true);
                  dispatch({ type: 'CLOSE_SELECTOR' });
                }}
              />
            )}

            {state.showQuickForm && (
              <QuickExerciseForm
                onAdd={(ex) => dispatch({ type: 'ADD_EXERCISE', payload: ex })}
                onClose={() => dispatch({ type: 'CLOSE_QUICK_FORM' })}
              />
            )}
          </React.Suspense>
        )}
      </>
    );
  }

  // Main workout UI
  return (
    <div
      className={cn(
        'relative flex flex-col h-screen h-[100dvh] font-sans transition-colors duration-500'
      )}
      style={{
        background: 'var(--fs-bg)',
        color: 'var(--fs-ink)',
      }}
    >
      {/* Progress Bar */}
      <ProgressBar progress={derived.progressPercent} />

      {/* Screen-reader announcements for workout events */}
      <WorkoutAriaLive />

      {/* PR celebration — compact lime banner (the one earned use of
          --fs-signal). Visual only: WorkoutAriaLive owns the SR announcement.
          Honors the user's celebration-intensity setting ('off' hides it). */}
      {(workoutSettings.prCelebrationIntensity ?? 'full') !== 'off' && (
        <PRCelebrationBanner pr={state.showPRCelebration} onDismiss={handleDismissPRCelebration} />
      )}

      {/* Restored-draft vs requested-template conflict */}
      <DraftConflictDialog
        isOpen={showDraftConflict}
        onResume={handleResumeDraft}
        onStartNew={handleStartNewFromTemplate}
      />

      {/* Main Content - Fresh Steel Compact Layout */}
      <div className="relative z-10 flex flex-col flex-1 min-h-0 overflow-hidden">
        {/* Header (pinned) */}
        <WorkoutHeaderSection
          startTimestamp={state.startTimestamp}
          totalPausedTime={state.totalPausedTime}
          isPaused={state.isPaused}
          onFinish={handleFinishRequest}
          onDiscard={handleDiscardRequest}
          onOpenSettings={handleOpenSettings}
          onOpenTutorial={handleOpenTutorial}
          onTogglePause={handleTogglePause}
          isSaving={isSaving}
          restTimerActive={state.restTimer.active}
          restTimerEndTime={state.restTimer.endTime}
          restTimerTotalTime={state.restTimer.totalTime}
          onSkipRest={handleSkipRest}
          onAddRestTime={handleAddRestTime}
          onSetRestTime={handleSetRestTime}
          onStartRestTimer={handleStartManualRestTimer}
          onStartNextSet={handleStartNextSet}
          nextSetHint={nextSetHint}
          nextSetWeight={nextSetTargets?.weight}
          nextSetReps={nextSetTargets?.reps}
          supersetNextExerciseName={supersetNextExerciseName}
          lastCompletedSetRpe={lastCompletedWorkingSet?.rpe ?? null}
          onRateLastSet={lastCompletedWorkingSet ? handleRateLastCompletedSet : undefined}
          showVolumePreview={showVolumePreview}
          totalVolume={derived.totalVolume}
          completedWorkingSets={completedWorkingSets}
          totalWorkingSets={totalWorkingSets}
          currentExerciseVolume={currentExerciseVolume}
        />

        {/* Middle: desktop exercise rail + exercise card & live sets */}
        <div
          className="flex-1 min-h-0 flex items-stretch w-full max-w-[1360px] mx-auto"
          onPointerDown={isDesktop ? undefined : handleSwipePointerDown}
          onPointerMove={isDesktop ? undefined : handleSwipePointerMove}
          onPointerUp={isDesktop ? undefined : handleSwipePointerEnd}
          onPointerCancel={isDesktop ? undefined : handleSwipePointerEnd}
          style={{ touchAction: 'pan-y', overscrollBehavior: 'contain', overflow: 'hidden' }}
        >
          <DesktopExerciseRail
            exercises={state.exercises}
            currentExerciseIndex={state.currentExerciseIndex}
            totalVolume={derived.totalVolume}
            completedSetsCount={derived.completedSetsCount}
            totalSetsCount={totalSetsInWorkout}
            supersetGroups={state.supersetGroups}
            onSelectExercise={handleChangeExercise}
            onAddExercise={handleOpenSelector}
            onReorderExercises={handleReorderExercises}
            onRemoveExercise={handleRemoveExercise}
          />
          <ExerciseDisplay
            exercise={derived.currentExercise}
            displaySetIndex={derived.activeSetIndex}
            currentSet={derived.currentSet}
            prInfo={prInfo}
            onUpdateSet={handleUpdateSet}
            onCompleteSet={handleGuardedCompleteSet}
            onAddSet={handleAddSet}
            onNextExercise={handleNextExercise}
            hasNextExercise={state.currentExerciseIndex < state.exercises.length - 1}
            onOpenNumpad={handleOpenNumpad}
            onRenameExercise={handleRenameExercise}
            onEditSet={handleEditSet}
            nameSuggestions={nameSuggestions}
            onUpdateRPE={handleUpdateRPE}
            onUpdateRpeTag={handleUpdateRpeTag}
            onUndo={handleUndoSet}
            onSkipSet={handleSkipSet}
            onUpdateSetSegments={handleUpdateSetSegments}
            showGhostValues={showGhostValues}
            showVolumePreview={showVolumePreview}
            enableQuickWeightButtons={enableQuickWeightButtons}
            enableQuickRepsButtons={enableQuickRepsButtons}
            weightIncrement={workoutSettings.weightIncrementAmount ?? 2.5}
            supersetGroups={state.supersetGroups}
            onCreateSuperset={openSupersetPicker}
            onRemoveSuperset={handleRemoveSuperset}
            onToggleTechnique={handleToggleTechnique}
            onAddWarmupRamp={handleAddWarmupRamp}
            onOpenPlateCalc={handleOpenPlateCalc}
            onSwapExercise={handleSwapExercise}
            onOpenAICoach={handleOpenTutorial}
            equipment={currentEquipment}
            onLogInterval={handleLogInterval}
            onDeleteSet={handleDeleteCurrentExerciseSet}
          />
        </div>

        {/* ── BOTTOM SECTION (spec §6) — pinned, never scrolls ── */}
        <WorkoutBottomBar
          exercises={state.exercises}
          currentExerciseIndex={state.currentExerciseIndex}
          onChangeExercise={handleChangeExercise}
          onOpenDrawer={handleOpenDrawer}
          onAddExercise={handleOpenSelector}
          onCompleteSet={handleGuardedCompleteSet}
          onFinishWorkout={handleFinishRequest}
          supersetGroups={state.supersetGroups}
          isPaused={state.isPaused}
          onTogglePause={handleTogglePause}
        />
      </div>

      {/* === OVERLAYS === */}
      <WorkoutOverlays
        numpad={state.numpad}
        onNumpadInput={handleNumpadInput}
        onNumpadSetValue={handleNumpadSetValue}
        onNumpadDelete={handleNumpadDelete}
        onNumpadSubmit={handleNumpadSubmit}
        onNumpadSubmitAdvance={handleNumpadSubmitAdvance}
        onNumpadClear={handleNumpadClear}
        onCloseNumpad={handleCloseNumpad}
        numpadExerciseName={numpadContext.exerciseName}
        numpadPreviousValue={numpadContext.previousValue}
        numpadLastWorkoutValue={numpadContext.lastWorkoutValue}
        numpadCurrentValue={numpadContext.currentValue}
        numpadRecentValues={numpadContext.recentValues}
        numpadEquipment={currentEquipment}
        onOpenPlateCalcFromNumpad={handleOpenPlateCalcFromNumpad}
        showPlateCalc={state.showPlateCalc}
        onClosePlateCalc={handleClosePlateCalc}
        currentSetWeight={plateCalcInitialWeight}
        onApplyPlateWeight={handleApplyPlateWeight}
        showFinishConfirm={showFinishConfirm}
        finishIntent={finishIntent}
        workoutStats={workoutStats}
        onConfirmFinish={handleConfirmFinish}
        onCancelFinish={handleCancelFinish}
        onCooldownFromFinish={handleCooldownFromFinish}
        isSaving={isSaving}
        saveError={saveError}
        shortSessionAsk={shortSessionAsk}
        onResolveShortSession={resolveShortSession}
        showSettings={state.showSettings}
        workoutSettings={workoutSettings}
        onCloseSettings={handleCloseSettings}
        onUpdateSetting={handleUpdateSetting}
        isDrawerOpen={state.isDrawerOpen}
        exercises={state.exercises}
        currentExerciseIndex={state.currentExerciseIndex}
        onReorderExercises={handleReorderExercises}
        onSelectExerciseFromList={handleSelectExerciseFromList}
        onRemoveExercise={handleRemoveExercise}
        onEditSetInList={handleEditSetInList}
        onDeleteSet={handleDeleteSet}
        onCloseDrawer={handleCloseDrawer}
        supersetGroups={state.supersetGroups}
        onCreateSupersetGroup={confirmSuperset}
        showExerciseSelector={state.showExerciseSelector}
        onAddExercise={handleAddExercise}
        onAddExercises={handleAddExercises}
        onCloseSelector={handleCloseSelector}
        onOpenQuickForm={handleOpenQuickForm}
        defaultWorkoutGoal={workoutSettings.defaultWorkoutGoal}
        showQuickForm={state.showQuickForm}
        onCloseQuickForm={handleCloseQuickForm}
        showGoalSelector={state.showGoalSelector}
        onGoalSelect={handleGoalSelect}
        onCloseGoalSelector={handleCloseGoalSelector}
        showWarmup={state.showWarmup}
        showCooldown={state.showCooldown}
        onWarmupComplete={handleWarmupComplete}
        onWarmupSkip={handleWarmupSkip}
        onCooldownComplete={handleCooldownComplete}
        onCooldownSkip={handleCooldownSkip}
        showTutorial={state.showTutorial}
        tutorialExercise={state.tutorialExercise}
        tutorialCustomNotes={
          (derived.currentExercise?.programExtras?.coachingNote ??
            derived.currentExercise?.programExtras?.notes) as string | undefined
        }
        tutorialPrimaryMuscle={
          // Prefer the classified prime mover: the muscle map can highlight
          // "גב רחב" precisely, where the coarse group lights up the whole back.
          derived.currentExercise?.primaryMuscle ??
          derived.currentExercise?.targetMuscle ??
          derived.currentExercise?.muscleGroup
        }
        tutorialSecondaryMuscles={derived.currentExercise?.secondaryMuscles}
        tutorialMechanic={derived.currentExercise?.mechanic}
        tutorialForce={derived.currentExercise?.force}
        tutorialLevel={derived.currentExercise?.level}
        tutorialEquipment={currentEquipment}
        tutorialInstructions={
          derived.currentExercise?.tutorialText ?? derived.currentExercise?.instructions
        }
        tutorialNote={derived.currentSet?.notes}
        onSaveTutorialNote={handleUpdateNotes}
        onCloseTutorial={handleCloseTutorial}
      />

      {/* Superset picker — anchored on the exercise whose chip was tapped */}
      {supersetPickerOpen && (
        <SupersetPicker
          isOpen={supersetPickerOpen}
          exercises={state.exercises}
          anchorExerciseId={supersetAnchorId}
          existingGroups={state.supersetGroups}
          onConfirm={confirmSuperset}
          onClose={closeSupersetPicker}
        />
      )}
    </div>
  );
};

// ============================================================
// MAIN EXPORT
// ============================================================

/**
 * ActiveWorkout - Main workout component
 * Uses the new modular architecture with:
 * - WorkoutProvider for state management
 * - Isolated timer rendering (no parent re-renders)
 * - onPointerDown for instant button response
 * - Split overlays for better performance
 */
const ActiveWorkout: React.FC<ActiveWorkoutProps> = ({ item, onUpdate, onExit }) => {
  return (
    <WorkoutProvider
      item={item}
      onUpdate={onUpdate as (id: string, updates: Record<string, unknown>) => void}
      onExit={onExit}
    >
      <WorkoutContent item={item} onUpdate={onUpdate} onExit={onExit} />
    </WorkoutProvider>
  );
};

export default ActiveWorkout;
