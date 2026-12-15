// ============================================================================
// SmartWorkoutBuilderSheet — AI + offline deterministic workout generator
// ============================================================================
// Compact 4-group chip selector (Goal, Target Muscles with fatigue badges,
// Duration, Equipment) + optional 1-line note -> grounded workout preview
// with 1-tap set adjustment/removal and direct save or save-and-start.
// Honors Fresh Steel / Obsidian / High-Contrast tokens, 44px touch targets,
// App Store 5.1.2(i) explicit consent ('workout_builder'), AbortController
// cancellation, and Google Play generative-AI reporting (AiAnswerFooter).
// ============================================================================

import { memo, useCallback, useEffect, useId, useMemo, useReducer, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useHapticFeedback } from '../../hooks/useHapticFeedback';
import { useIsRTL } from '../../hooks/useIsRTL';
import { isSupabaseConfigured, readStoredAuthSession } from '../../lib/supabase';
import { grantAiShareConsent, hasAiShareConsent } from '../../services/ai/aiConsent';
import { buildContext } from '../../services/ai/contextBuilder';
import { humanizeAIError } from '../../services/ai/errorMessages';
import {
  type WorkoutBuilderDuration,
  type WorkoutBuilderEquipment,
  type WorkoutBuilderGoal,
  buildOfflineSmartWorkout,
  buildSmartWorkout,
  isAiWorkoutBuilderAvailable,
  saveGeneratedWorkoutAsTemplate,
} from '../../services/ai/workoutBuilder';
import { getRecoveryLogsByDateRange } from '../../services/bodyStatsService';
import { getPersonalExercises } from '../../services/exerciseDb';
import { readAthleteProfile } from '../../services/intelligence/profile';
import { getWorkoutSessions } from '../../services/sessionDb';
import { resolveCurrentUserOrNull } from '../../services/supabaseAuth';
import { calculateTrainingLoad } from '../../services/trainingLoadService';
import type { PersonalExercise, WorkoutTemplate } from '../../types';
import { showToast } from '../ui/GlobalToast';
import { Sheet } from '../ui/Sheet';
import { BuilderConfigView } from './workoutBuilder/BuilderConfigView';
import { BuilderFooter } from './workoutBuilder/BuilderFooter';
import { BuilderPreviewView } from './workoutBuilder/BuilderPreviewView';
import {
  builderReducer,
  createInitialBuilderState,
  formatDateKey,
  isAbortLikeError,
  pickSuggestedMuscles,
  summarizeMuscleStatuses,
} from './workoutBuilder/builderHelpers';
import './ai-components.css';

export interface SmartWorkoutBuilderSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Optional callback fired after saving a template (before navigating/closing). */
  onTemplateSaved?: (template: WorkoutTemplate) => void;
}

export const SmartWorkoutBuilderSheet = memo(function SmartWorkoutBuilderSheet({
  isOpen,
  onClose,
  onTemplateSaved,
}: SmartWorkoutBuilderSheetProps) {
  const navigate = useNavigate();
  const haptics = useHapticFeedback();
  const isRTL = useIsRTL();
  const noteInputId = useId();
  const consentDescId = useId();

  const [state, dispatch] = useReducer(builderReducer, undefined, createInitialBuilderState);
  const {
    profile,
    goal,
    targetMuscles,
    durationMinutes,
    equipment,
    note,
    catalog,
    trainingLoad,
    topExercises,
    isSignedIn,
    consented,
    hydrating,
    generating,
    saving,
    error,
    plan,
  } = state;

  const abortRef = useRef<AbortController | null>(null);
  const userEditedMusclesRef = useRef(false);

  // Hydrate catalog, training load, athlete profile, and auth whenever the sheet opens.
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    userEditedMusclesRef.current = false;

    dispatch({
      type: 'HYDRATE_START',
      profile: readAthleteProfile(),
      consented: hasAiShareConsent('workout_builder'),
      isSignedIn: Boolean(isSupabaseConfigured() && readStoredAuthSession()?.user),
    });

    const today = new Date();
    const twoWeeksAgo = new Date(today);
    twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);

    Promise.all([
      getPersonalExercises().catch(() => [] as PersonalExercise[]),
      getWorkoutSessions(30).catch(() => []),
      getRecoveryLogsByDateRange(formatDateKey(twoWeeksAgo), formatDateKey(today)).catch(() => []),
      isSupabaseConfigured() ? resolveCurrentUserOrNull().catch(() => null) : Promise.resolve(null),
    ])
      .then(([exercises, sessions, recoveryLogs, resolvedUser]) => {
        if (cancelled) return;
        const load = calculateTrainingLoad(sessions, recoveryLogs);
        const ctx = buildContext(sessions, recoveryLogs);
        const suggestedMuscles = !userEditedMusclesRef.current
          ? pickSuggestedMuscles(summarizeMuscleStatuses(load))
          : null;
        dispatch({
          type: 'HYDRATE_DONE',
          catalog: exercises,
          trainingLoad: load,
          topExercises: ctx.topExercises ?? [],
          isSignedIn: Boolean(resolvedUser),
          suggestedMuscles,
        });
      })
      .finally(() => {
        if (!cancelled) dispatch({ type: 'HYDRATE_END' });
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Abort any in-flight AI request on unmount.
  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    []
  );

  const muscleStatuses = useMemo(() => summarizeMuscleStatuses(trainingLoad), [trainingLoad]);

  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  const canUseOnlineAi = isSignedIn && isOnline && isAiWorkoutBuilderAvailable();

  const handleClose = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    dispatch({ type: 'RESET_ON_CLOSE' });
    onClose();
  }, [onClose]);

  const handleSelectGoal = useCallback(
    (nextGoal: WorkoutBuilderGoal) => {
      haptics.selection();
      dispatch({ type: 'SET_GOAL', goal: nextGoal });
    },
    [haptics]
  );

  const toggleMuscle = useCallback(
    (key: string) => {
      haptics.selection();
      userEditedMusclesRef.current = true;
      dispatch({ type: 'TOGGLE_MUSCLE', key });
    },
    [haptics]
  );

  const handleSelectDuration = useCallback(
    (mins: WorkoutBuilderDuration) => {
      haptics.selection();
      dispatch({ type: 'SET_DURATION', durationMinutes: mins });
    },
    [haptics]
  );

  const handleSelectEquipment = useCallback(
    (opt: WorkoutBuilderEquipment) => {
      haptics.selection();
      dispatch({ type: 'SET_EQUIPMENT', equipment: opt });
    },
    [haptics]
  );

  const handleChangeNote = useCallback((value: string) => {
    dispatch({ type: 'SET_NOTE', note: value });
  }, []);

  const handleStopGeneration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    dispatch({ type: 'STOP_GENERATING' });
  }, []);

  const ensureCatalogLoaded = useCallback(async (): Promise<PersonalExercise[]> => {
    if (catalog.length > 0) return catalog;
    const loaded = await getPersonalExercises();
    dispatch({ type: 'SET_CATALOG', catalog: loaded });
    return loaded;
  }, [catalog]);

  const handleGenerateAi = useCallback(async () => {
    if (generating) return;
    haptics.selection();

    if (!consented) {
      grantAiShareConsent('workout_builder');
      dispatch({ type: 'SET_CONSENTED', consented: true });
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    dispatch({ type: 'START_GENERATING' });

    try {
      const activeCatalog = await ensureCatalogLoaded();
      if (!controller.signal.aborted) {
        const generated = await buildSmartWorkout(
          {
            goal,
            targetMuscles,
            durationMinutes,
            equipment,
            note: note.trim() || undefined,
          },
          {
            catalog: activeCatalog,
            trainingLoad,
            profile,
            topExercises,
            signal: controller.signal,
          }
        );

        if (!controller.signal.aborted) {
          dispatch({ type: 'SET_PLAN', plan: generated });
        }
      }
    } catch (err) {
      if (controller.signal.aborted || isAbortLikeError(err)) return;
      dispatch({ type: 'SET_ERROR', error: humanizeAIError(err) });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        dispatch({ type: 'STOP_GENERATING' });
      }
    }
  }, [
    consented,
    durationMinutes,
    ensureCatalogLoaded,
    equipment,
    generating,
    goal,
    haptics,
    note,
    profile,
    targetMuscles,
    topExercises,
    trainingLoad,
  ]);

  const handleGenerateOffline = useCallback(async () => {
    if (generating) return;
    haptics.selection();
    dispatch({ type: 'SET_ERROR', error: null });

    try {
      const activeCatalog = await ensureCatalogLoaded();
      const generated = buildOfflineSmartWorkout(
        {
          goal,
          targetMuscles,
          durationMinutes,
          equipment,
          note: note.trim() || undefined,
        },
        activeCatalog,
        trainingLoad
      );
      if (generated.exercises.length === 0) {
        dispatch({
          type: 'SET_ERROR',
          error: 'לא נמצאו תרגילים מתאימים לציוד ולשרירים שבחרתם. נסו להרחיב את הבחירה.',
        });
        return;
      }
      dispatch({ type: 'SET_PLAN', plan: generated });
    } catch {
      dispatch({ type: 'SET_ERROR', error: 'לא הצלחנו לבנות אימון מהספרייה. נסו שוב.' });
    }
  }, [
    durationMinutes,
    ensureCatalogLoaded,
    equipment,
    generating,
    goal,
    haptics,
    note,
    targetMuscles,
    trainingLoad,
  ]);

  const handleAdjustSets = useCallback(
    (exerciseId: string, delta: -1 | 1) => {
      haptics.selection();
      dispatch({ type: 'ADJUST_SETS', exerciseId, delta });
    },
    [haptics]
  );

  const handleRemoveExercise = useCallback(
    (exerciseId: string) => {
      haptics.selection();
      dispatch({ type: 'REMOVE_EXERCISE', exerciseId });
    },
    [haptics]
  );

  const handleBackToConfig = useCallback(() => {
    dispatch({ type: 'SET_PLAN', plan: null });
  }, []);

  const handleSave = useCallback(
    async (startImmediately: boolean) => {
      if (!plan || plan.exercises.length === 0 || saving) return;
      dispatch({ type: 'SET_SAVING', saving: true });
      try {
        const created = await saveGeneratedWorkoutAsTemplate(plan);
        onTemplateSaved?.(created);
        handleClose();
        if (startImmediately) {
          navigate(`/workout/${created.id}`);
        } else {
          showToast('התבנית נשמרה');
        }
      } catch {
        dispatch({ type: 'SET_ERROR', error: 'לא הצלחנו לשמור את התבנית. נסו שוב.' });
      } finally {
        dispatch({ type: 'SET_SAVING', saving: false });
      }
    },
    [handleClose, navigate, onTemplateSaved, plan, saving]
  );

  const footer = useMemo(
    () => (
      <BuilderFooter
        plan={plan}
        saving={saving}
        generating={generating}
        hydrating={hydrating}
        canUseOnlineAi={canUseOnlineAi}
        consented={consented}
        consentDescId={consentDescId}
        hasTargetMuscles={targetMuscles.length > 0}
        onSave={(startImmediately) => void handleSave(startImmediately)}
        onStopGeneration={handleStopGeneration}
        onGenerateAi={() => void handleGenerateAi()}
        onGenerateOffline={() => void handleGenerateOffline()}
      />
    ),
    [
      canUseOnlineAi,
      consentDescId,
      consented,
      generating,
      handleGenerateAi,
      handleGenerateOffline,
      handleSave,
      handleStopGeneration,
      hydrating,
      plan,
      saving,
      targetMuscles.length,
    ]
  );

  return (
    <Sheet
      isOpen={isOpen}
      onClose={handleClose}
      title={plan ? 'תצוגה מקדימה לאימון' : 'בניית אימון חכם'}
      ariaLabel={plan ? 'תצוגה מקדימה לאימון שנבנה' : 'בניית אימון חכם'}
      desktopSize="lg"
      footer={footer}
    >
      <div dir="rtl" className="space-y-5">
        {plan ? (
          <BuilderPreviewView
            plan={plan}
            isRTL={isRTL}
            error={error}
            onBackToConfig={handleBackToConfig}
            onAdjustSets={handleAdjustSets}
            onRemoveExercise={handleRemoveExercise}
          />
        ) : (
          <BuilderConfigView
            noteInputId={noteInputId}
            consentDescId={consentDescId}
            trainingLoad={trainingLoad}
            muscleStatuses={muscleStatuses}
            goal={goal}
            targetMuscles={targetMuscles}
            durationMinutes={durationMinutes}
            equipment={equipment}
            note={note}
            canUseOnlineAi={canUseOnlineAi}
            consented={consented}
            generating={generating}
            error={error}
            onSelectGoal={handleSelectGoal}
            onToggleMuscle={toggleMuscle}
            onSelectDuration={handleSelectDuration}
            onSelectEquipment={handleSelectEquipment}
            onChangeNote={handleChangeNote}
            onRetryAi={() => void handleGenerateAi()}
          />
        )}
      </div>
    </Sheet>
  );
});

export default SmartWorkoutBuilderSheet;
