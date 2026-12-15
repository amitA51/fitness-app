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

import {
  AlertTriangle,
  BookmarkPlus,
  ChevronRight,
  Clock,
  Dumbbell,
  Loader2,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Zap,
} from 'lucide-react';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { translateEquipment } from '../../constants/equipmentNames';
import { translateMuscle } from '../../constants/muscleNames';
import { useHapticFeedback } from '../../hooks/useHapticFeedback';
import { useIsRTL } from '../../hooks/useIsRTL';
import { isSupabaseConfigured, readStoredAuthSession } from '../../lib/supabase';
import { grantAiShareConsent, hasAiShareConsent } from '../../services/ai/aiConsent';
import { buildContext } from '../../services/ai/contextBuilder';
import { AIError } from '../../services/ai/core';
import { humanizeAIError } from '../../services/ai/errorMessages';
import {
  EQUIPMENT_ACCESS_LABELS_HE,
  GOAL_LABELS_HE,
  type GeneratedWorkoutPlan,
  STRENGTH_MUSCLE_KEYS,
  WORKOUT_BUILDER_NOTE_MAX_CHARS,
  type WorkoutBuilderDuration,
  type WorkoutBuilderEquipment,
  type WorkoutBuilderGoal,
  buildOfflineSmartWorkout,
  buildSmartWorkout,
  estimateWorkoutMinutes,
  isAiWorkoutBuilderAvailable,
  saveGeneratedWorkoutAsTemplate,
} from '../../services/ai/workoutBuilder';
import { getRecoveryLogsByDateRange } from '../../services/bodyStatsService';
import { getPersonalExercises } from '../../services/exerciseDb';
import { type AthleteProfile, readAthleteProfile } from '../../services/intelligence/profile';
import { getWorkoutSessions } from '../../services/sessionDb';
import { resolveCurrentUserOrNull } from '../../services/supabaseAuth';
import {
  type MuscleRecoveryStatus,
  type TrainingLoadResult,
  calculateTrainingLoad,
} from '../../services/trainingLoadService';
import type { PersonalExercise, WorkoutTemplate } from '../../types';
import { showToast } from '../ui/GlobalToast';
import { Sheet } from '../ui/Sheet';
import { AiAnswerFooter } from './AiAnswerFooter';

// ----------------------------------------------------------------------------
// Constants & Consent Helpers
// ----------------------------------------------------------------------------

export interface SmartWorkoutBuilderSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Optional callback fired after saving a template (before navigating/closing). */
  onTemplateSaved?: (template: WorkoutTemplate) => void;
}

const GOAL_OPTIONS: readonly WorkoutBuilderGoal[] = [
  'hypertrophy',
  'strength',
  'fat_loss',
  'quick_pump',
];

const DURATION_OPTIONS: readonly WorkoutBuilderDuration[] = [20, 35, 45, 60];

const EQUIPMENT_OPTIONS: readonly WorkoutBuilderEquipment[] = [
  'gym',
  'home_full',
  'home_minimal',
  'bodyweight',
];

// Maps both English fine/coarse keys and Hebrew BODY_AREAS onto the 6 coarse
// strength chips so fatigue warnings stay accurate regardless of raw label language.
const MUSCLE_TO_COARSE: Readonly<Record<string, (typeof STRENGTH_MUSCLE_KEYS)[number]>> = {
  chest: 'Chest',
  חזה: 'Chest',
  back: 'Back',
  lats: 'Back',
  'middle back': 'Back',
  'lower back': 'Back',
  traps: 'Back',
  גב: 'Back',
  'גב עליון': 'Back',
  'גב תחתון': 'Back',
  legs: 'Legs',
  quadriceps: 'Legs',
  quads: 'Legs',
  hamstrings: 'Legs',
  glutes: 'Legs',
  calves: 'Legs',
  רגליים: 'Legs',
  'שרירי ארבע ראשי': 'Legs',
  'ירך אחורית': 'Legs',
  'מפרקי ירך': 'Legs',
  תאומים: 'Legs',
  אכילס: 'Legs',
  shoulders: 'Shoulders',
  כתפיים: 'Shoulders',
  arms: 'Arms',
  biceps: 'Arms',
  triceps: 'Arms',
  forearms: 'Arms',
  ידיים: 'Arms',
  ביצפס: 'Arms',
  טריצפס: 'Arms',
  אמות: 'Arms',
  core: 'Core',
  abs: 'Core',
  abdominals: 'Core',
  בטן: 'Core',
  ליבה: 'Core',
};

function isAbortLikeError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if ((err as { name?: string }).name === 'AbortError') return true;
  return err instanceof AIError && err.code === 'cancelled';
}

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function inferInitialGoal(profile: AthleteProfile): WorkoutBuilderGoal {
  if (profile.primaryGoal === 'strength') return 'strength';
  if (profile.primaryGoal === 'weight_loss') return 'fat_loss';
  return 'hypertrophy';
}

function summarizeMuscleStatuses(
  load: TrainingLoadResult | null
): Record<string, { status: MuscleRecoveryStatus; isTight: boolean }> {
  const result: Record<string, { status: MuscleRecoveryStatus; isTight: boolean }> = {};
  if (!load) return result;

  const severity: Record<MuscleRecoveryStatus, number> = {
    fatigued: 3,
    trained: 2,
    neglected: 1,
    fresh: 0,
  };

  for (const m of load.muscles) {
    const coarse = MUSCLE_TO_COARSE[m.muscle.trim().toLowerCase()];
    if (!coarse) continue;
    const prev = result[coarse];
    if (!prev || severity[m.status] > severity[prev.status] || (m.isTight && !prev.isTight)) {
      result[coarse] = { status: m.status, isTight: m.isTight || Boolean(prev?.isTight) };
    }
  }
  return result;
}

function pickSuggestedMuscles(
  statusMap: Record<string, { status: MuscleRecoveryStatus; isTight: boolean }>
): string[] {
  const neglected: string[] = [];
  const fresh: string[] = [];
  const untracked: string[] = [];

  for (const key of STRENGTH_MUSCLE_KEYS) {
    const info = statusMap[key];
    if (!info) {
      untracked.push(key);
    } else if (info.status === 'neglected' && !info.isTight) {
      neglected.push(key);
    } else if (info.status === 'fresh' && !info.isTight) {
      fresh.push(key);
    }
  }

  const ordered = [...neglected, ...fresh, ...untracked];
  if (ordered.length >= 2) {
    return ordered.slice(0, 3);
  }
  return ['Chest', 'Back', 'Legs'];
}

// ----------------------------------------------------------------------------
// Component
// ----------------------------------------------------------------------------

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

  const [profile, setProfile] = useState<AthleteProfile>(() => readAthleteProfile());
  const [goal, setGoal] = useState<WorkoutBuilderGoal>(() =>
    inferInitialGoal(readAthleteProfile())
  );
  const [targetMuscles, setTargetMuscles] = useState<string[]>(['Chest', 'Back', 'Legs']);
  const [durationMinutes, setDurationMinutes] = useState<WorkoutBuilderDuration>(45);
  const [equipment, setEquipment] = useState<WorkoutBuilderEquipment>(
    () => readAthleteProfile().equipment ?? 'gym'
  );
  const [note, setNote] = useState('');

  const [catalog, setCatalog] = useState<PersonalExercise[]>([]);
  const [trainingLoad, setTrainingLoad] = useState<TrainingLoadResult | null>(null);
  const [topExercises, setTopExercises] = useState<ReturnType<typeof buildContext>['topExercises']>(
    []
  );
  const [isSignedIn, setIsSignedIn] = useState<boolean>(() =>
    Boolean(isSupabaseConfigured() && readStoredAuthSession()?.user)
  );
  const [consented, setConsented] = useState<boolean>(() => hasAiShareConsent('workout_builder'));
  const [hydrating, setHydrating] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<GeneratedWorkoutPlan | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const userEditedMusclesRef = useRef(false);

  // Hydrate catalog, training load, athlete profile, and auth whenever the sheet opens.
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    userEditedMusclesRef.current = false;

    const freshProfile = readAthleteProfile();
    setProfile(freshProfile);
    setGoal(inferInitialGoal(freshProfile));
    setEquipment(freshProfile.equipment ?? 'gym');
    setConsented(hasAiShareConsent('workout_builder'));
    setIsSignedIn(Boolean(isSupabaseConfigured() && readStoredAuthSession()?.user));
    setHydrating(true);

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
        setCatalog(exercises);
        if (resolvedUser) setIsSignedIn(true);

        const load = calculateTrainingLoad(sessions, recoveryLogs);
        setTrainingLoad(load);
        const ctx = buildContext(sessions, recoveryLogs);
        setTopExercises(ctx.topExercises ?? []);

        if (!userEditedMusclesRef.current) {
          const statuses = summarizeMuscleStatuses(load);
          setTargetMuscles(pickSuggestedMuscles(statuses));
        }
      })
      .finally(() => {
        if (!cancelled) setHydrating(false);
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
    setGenerating(false);
    setError(null);
    setPlan(null);
    setNote('');
    onClose();
  }, [onClose]);

  const toggleMuscle = useCallback(
    (key: string) => {
      haptics.selection();
      userEditedMusclesRef.current = true;
      setTargetMuscles((prev) => {
        if (prev.includes(key)) {
          // Keep at least one muscle selected so the builder always has a valid target.
          return prev.length > 1 ? prev.filter((m) => m !== key) : prev;
        }
        return [...prev, key];
      });
    },
    [haptics]
  );

  const handleStopGeneration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setGenerating(false);
  }, []);

  const ensureCatalogLoaded = useCallback(async (): Promise<PersonalExercise[]> => {
    if (catalog.length > 0) return catalog;
    const loaded = await getPersonalExercises();
    setCatalog(loaded);
    return loaded;
  }, [catalog]);

  const handleGenerateAi = useCallback(async () => {
    if (generating) return;
    haptics.selection();

    if (!consented) {
      grantAiShareConsent('workout_builder');
      setConsented(true);
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setGenerating(true);
    setError(null);

    try {
      const activeCatalog = await ensureCatalogLoaded();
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

      if (controller.signal.aborted) return;
      setPlan(generated);
    } catch (err) {
      if (controller.signal.aborted || isAbortLikeError(err)) return;
      setError(humanizeAIError(err));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setGenerating(false);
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
    setError(null);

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
        setError('לא נמצאו תרגילים מתאימים לציוד ולשרירים שבחרתם. נסו להרחיב את הבחירה.');
        return;
      }
      setPlan(generated);
    } catch {
      setError('לא הצלחנו לבנות אימון מהספרייה. נסו שוב.');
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
      setPlan((prev) => {
        if (!prev) return prev;
        const nextExercises = prev.exercises.map((ex) => {
          if (ex.exerciseId !== exerciseId) return ex;
          const nextSets = Math.min(6, Math.max(1, ex.targetSets + delta));
          return { ...ex, targetSets: nextSets };
        });
        return {
          ...prev,
          exercises: nextExercises,
          estimatedMinutes: estimateWorkoutMinutes(nextExercises),
        };
      });
    },
    [haptics]
  );

  const handleRemoveExercise = useCallback(
    (exerciseId: string) => {
      haptics.selection();
      setPlan((prev) => {
        if (!prev) return prev;
        const nextExercises = prev.exercises.filter((ex) => ex.exerciseId !== exerciseId);
        return {
          ...prev,
          exercises: nextExercises,
          estimatedMinutes: estimateWorkoutMinutes(nextExercises),
        };
      });
    },
    [haptics]
  );

  const handleSave = useCallback(
    async (startImmediately: boolean) => {
      if (!plan || plan.exercises.length === 0 || saving) return;
      setSaving(true);
      setError(null);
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
        setError('לא הצלחנו לשמור את התבנית. נסו שוב.');
      } finally {
        setSaving(false);
      }
    },
    [handleClose, navigate, onTemplateSaved, plan, saving]
  );

  // --------------------------------------------------------------------------
  // Sticky Footer
  // --------------------------------------------------------------------------

  const footer = plan ? (
    <div className="flex flex-col gap-2" dir="rtl">
      <button
        type="button"
        disabled={saving || plan.exercises.length === 0}
        onClick={() => void handleSave(true)}
        className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-ui disabled:opacity-45 disabled:cursor-not-allowed"
        style={{
          borderRadius: 'var(--radius-full)',
          background: 'var(--btn-primary-bg)',
          color: 'var(--btn-primary-text)',
          border: 'none',
          fontFamily: 'var(--font-body)',
          fontSize: 15,
          fontWeight: 700,
          cursor: saving || plan.exercises.length === 0 ? 'not-allowed' : 'pointer',
          paddingInline: 18,
        }}
      >
        {saving ? (
          <Loader2
            size={17}
            className="animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : (
          <Play size={16} aria-hidden="true" />
        )}
        שמירה והתחלת אימון
      </button>

      <button
        type="button"
        disabled={saving || plan.exercises.length === 0}
        onClick={() => void handleSave(false)}
        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-ui disabled:opacity-45 disabled:cursor-not-allowed"
        style={{
          borderRadius: 'var(--radius-full)',
          background: 'transparent',
          color: 'var(--fs-heading)',
          border: '1px solid var(--color-border-strong)',
          fontFamily: 'var(--font-body)',
          fontSize: 14,
          fontWeight: 600,
          cursor: saving || plan.exercises.length === 0 ? 'not-allowed' : 'pointer',
          paddingInline: 16,
        }}
      >
        <BookmarkPlus size={16} aria-hidden="true" />
        שמירה כתבנית בלבד
      </button>
    </div>
  ) : (
    <div className="flex flex-col gap-2" dir="rtl">
      {generating ? (
        <button
          type="button"
          onClick={handleStopGeneration}
          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-ui"
          style={{
            borderRadius: 'var(--radius-full)',
            background: 'var(--color-error-muted)',
            color: 'var(--color-error-fg)',
            border: '1px solid var(--color-error)',
            fontFamily: 'var(--font-body)',
            fontSize: 15,
            fontWeight: 700,
            cursor: 'pointer',
            paddingInline: 18,
          }}
        >
          <Square size={15} aria-hidden="true" />
          עצירה
        </button>
      ) : canUseOnlineAi ? (
        <>
          <button
            type="button"
            disabled={hydrating || targetMuscles.length === 0}
            aria-describedby={consented ? undefined : consentDescId}
            onClick={() => void handleGenerateAi()}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-ui disabled:opacity-45 disabled:cursor-not-allowed"
            style={{
              borderRadius: 'var(--radius-full)',
              background: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-text)',
              border: 'none',
              fontFamily: 'var(--font-body)',
              fontSize: 15,
              fontWeight: 700,
              cursor: hydrating ? 'wait' : 'pointer',
              paddingInline: 18,
            }}
          >
            <Sparkles size={17} aria-hidden="true" />
            {consented ? 'בניית אימון עם AI' : 'אישור ובניית אימון עם AI'}
          </button>

          <button
            type="button"
            disabled={hydrating || targetMuscles.length === 0}
            onClick={() => void handleGenerateOffline()}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-ui disabled:opacity-45 disabled:cursor-not-allowed"
            style={{
              borderRadius: 'var(--radius-full)',
              background: 'transparent',
              color: 'var(--fs-heading)',
              border: '1px solid var(--color-border-strong)',
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              fontWeight: 600,
              cursor: hydrating ? 'wait' : 'pointer',
              paddingInline: 16,
            }}
          >
            <Zap size={16} aria-hidden="true" />
            בנייה מהירה ללא חיבור
          </button>
        </>
      ) : (
        <button
          type="button"
          disabled={hydrating || targetMuscles.length === 0}
          onClick={() => void handleGenerateOffline()}
          className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-ui disabled:opacity-45 disabled:cursor-not-allowed"
          style={{
            borderRadius: 'var(--radius-full)',
            background: 'var(--btn-primary-bg)',
            color: 'var(--btn-primary-text)',
            border: 'none',
            fontFamily: 'var(--font-body)',
            fontSize: 15,
            fontWeight: 700,
            cursor: hydrating ? 'wait' : 'pointer',
            paddingInline: 18,
          }}
        >
          <Zap size={17} aria-hidden="true" />
          בנייה מהירה ללא חיבור
        </button>
      )}
    </div>
  );

  // --------------------------------------------------------------------------
  // Render
  // --------------------------------------------------------------------------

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
          // ================================================================
          // PREVIEW VIEW
          // ================================================================
          <>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setPlan(null);
                  setError(null);
                }}
                className="inline-flex items-center gap-1 min-h-[44px] focus-ring transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
                style={{
                  background: 'transparent',
                  border: 'none',
                  paddingInline: 4,
                  color: 'var(--fs-link)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  style={{ transform: isRTL ? undefined : 'rotate(180deg)' }}
                />
                חזרה להגדרות
              </button>

              <div className="flex items-center gap-2">
                <span
                  className="inline-flex items-center gap-1"
                  style={{
                    padding: '4px 10px',
                    borderRadius: 'var(--radius-full)',
                    background: 'var(--fs-surface-2)',
                    color: 'var(--fs-accent-text)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  {plan.source === 'ai' ? (
                    <Sparkles size={13} aria-hidden="true" />
                  ) : (
                    <Zap size={13} aria-hidden="true" />
                  )}
                  {plan.source === 'ai' ? 'נבנה ב-AI' : 'נבנה מהספרייה'}
                </span>

                <span
                  className="inline-flex items-center gap-1"
                  style={{
                    padding: '4px 10px',
                    borderRadius: 'var(--radius-full)',
                    background: 'var(--fs-surface-2)',
                    color: 'var(--fs-muted)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  <Clock size={13} aria-hidden="true" />
                  <span className="kinetic-number" dir="ltr">
                    ~{plan.estimatedMinutes}
                  </span>{' '}
                  דק׳
                </span>
              </div>
            </div>

            {/* Workout title + rationale */}
            <div
              style={{
                background: 'var(--fs-surface-2)',
                borderRadius: 'var(--radius-lg)',
                padding: '14px 16px',
                border: '1px solid var(--color-border)',
              }}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <h3
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 18,
                    fontWeight: 700,
                    color: 'var(--fs-heading)',
                    margin: 0,
                    textAlign: 'start',
                  }}
                >
                  {plan.name}
                </h3>
                {plan.deloadApplied && (
                  <span
                    style={{
                      padding: '2px 8px',
                      borderRadius: 'var(--radius-full)',
                      background: 'var(--color-warning-muted)',
                      color: 'var(--fs-ink)',
                      border: '1px solid var(--fs-warn)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 11,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    דלואד{' '}
                    <span className="kinetic-number" dir="ltr">
                      -20%
                    </span>
                  </span>
                )}
              </div>
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13.5,
                  lineHeight: 1.5,
                  color: 'var(--fs-muted)',
                  margin: 0,
                  textAlign: 'start',
                }}
              >
                {plan.rationale}
              </p>
            </div>

            {/* Exercise list with 1-tap set adjust & remove */}
            {plan.exercises.length === 0 ? (
              <div
                className="text-center py-6 px-4 space-y-2"
                style={{
                  background: 'var(--fs-surface-2)',
                  borderRadius: 'var(--radius-lg)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <p
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 14,
                    color: 'var(--fs-muted)',
                    margin: 0,
                  }}
                >
                  הוסרו כל התרגילים מהתוכנית. חזרו להגדרות כדי לבנות מחדש.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {plan.exercises.map((item, idx) => {
                  const equipHe = translateEquipment(item.exercise.equipment);
                  const muscleHe = translateMuscle(item.muscleGroup || item.targetMuscle);
                  return (
                    <div
                      key={item.exerciseId}
                      style={{
                        background: 'var(--fs-surface-2)',
                        borderRadius: 'var(--radius-lg)',
                        padding: '12px 14px',
                        border: '1px solid var(--color-border)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 text-start">
                          <div className="flex items-center gap-2">
                            <span
                              className="kinetic-number inline-flex items-center justify-center shrink-0"
                              dir="ltr"
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: 'var(--radius-full)',
                                background: 'var(--fs-surface)',
                                border: '1px solid var(--color-border)',
                                fontSize: 12,
                                fontWeight: 700,
                                color: 'var(--fs-accent-text)',
                              }}
                            >
                              {idx + 1}
                            </span>
                            <span
                              style={{
                                fontFamily: 'var(--font-body)',
                                fontSize: 15,
                                fontWeight: 700,
                                color: 'var(--fs-ink)',
                              }}
                            >
                              <bdi>{item.exerciseName}</bdi>
                            </span>
                          </div>

                          <div
                            className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1"
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 12,
                              color: 'var(--fs-muted)',
                            }}
                          >
                            <span>{muscleHe}</span>
                            {equipHe && <span>· {equipHe}</span>}
                            <span>
                              ·{' '}
                              <span
                                className="kinetic-number"
                                dir="ltr"
                                style={{ fontWeight: 700 }}
                              >
                                {item.targetSets}×{item.targetReps}
                              </span>{' '}
                              ·{' '}
                              <span className="kinetic-number" dir="ltr">
                                {item.restSeconds}
                              </span>{' '}
                              שנ׳
                            </span>
                            {item.targetWeight !== null && (
                              <span>
                                ·{' '}
                                <span className="kinetic-number" dir="ltr">
                                  {item.targetWeight}
                                </span>{' '}
                                ק״ג
                              </span>
                            )}
                          </div>

                          {item.note && (
                            <p
                              style={{
                                fontFamily: 'var(--font-body)',
                                fontSize: 12,
                                color: 'var(--fs-muted)',
                                margin: '4px 0 0',
                                lineHeight: 1.4,
                              }}
                            >
                              {item.note}
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveExercise(item.exerciseId)}
                          aria-label={`הסרת ${item.exerciseName}`}
                          className="inline-flex items-center justify-center shrink-0 focus-ring transition-transform duration-150 active:scale-[0.96] motion-reduce:active:scale-100"
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: 'var(--radius-md)',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--fs-muted)',
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>

                      {/* 1-tap sets adjuster */}
                      <div
                        className="flex items-center justify-between gap-2 mt-2.5 pt-2"
                        style={{ borderTop: '0.5px solid var(--color-separator)' }}
                      >
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12.5,
                            fontWeight: 600,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          מספר סטים
                        </span>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={item.targetSets <= 1}
                            onClick={() => handleAdjustSets(item.exerciseId, -1)}
                            aria-label={`הפחתת סט ל${item.exerciseName}`}
                            className="inline-flex items-center justify-center focus-ring transition-transform duration-150 active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40 disabled:active:scale-100"
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 'var(--radius-md)',
                              background: 'var(--fs-surface)',
                              border: '1px solid var(--color-border)',
                              color: 'var(--fs-ink)',
                              cursor: item.targetSets <= 1 ? 'not-allowed' : 'pointer',
                            }}
                          >
                            <Minus size={15} aria-hidden="true" />
                          </button>
                          <span
                            className="kinetic-number text-center"
                            dir="ltr"
                            style={{
                              minWidth: 28,
                              fontFamily: 'var(--font-mono)',
                              fontSize: 14,
                              fontWeight: 700,
                              color: 'var(--fs-ink)',
                            }}
                          >
                            {item.targetSets}
                          </span>
                          <button
                            type="button"
                            disabled={item.targetSets >= 6}
                            onClick={() => handleAdjustSets(item.exerciseId, 1)}
                            aria-label={`הוספת סט ל${item.exerciseName}`}
                            className="inline-flex items-center justify-center focus-ring transition-transform duration-150 active:scale-[0.96] motion-reduce:active:scale-100 disabled:opacity-40 disabled:active:scale-100"
                            style={{
                              width: 44,
                              height: 44,
                              borderRadius: 'var(--radius-md)',
                              background: 'var(--fs-surface)',
                              border: '1px solid var(--color-border)',
                              color: 'var(--fs-ink)',
                              cursor: item.targetSets >= 6 ? 'not-allowed' : 'pointer',
                            }}
                          >
                            <Plus size={15} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {error && (
              <p
                role="alert"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  color: 'var(--color-error-fg)',
                  margin: 0,
                  textAlign: 'start',
                }}
              >
                {error}
              </p>
            )}

            {plan.source === 'ai' && plan.rawAnswer && (
              <AiAnswerFooter
                key={plan.rawAnswer}
                surface="workout_builder"
                subject={plan.name}
                question={plan.promptSummary ?? plan.name}
                answer={plan.rawAnswer}
              />
            )}
          </>
        ) : (
          // ================================================================
          // CONFIGURATION VIEW (4 CHIP GROUPS + NOTE)
          // ================================================================
          <>
            {trainingLoad?.recommendation === 'deload' && (
              <div
                role="status"
                className="flex items-start gap-2.5"
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-lg)',
                  background: 'var(--color-warning-muted)',
                  border: '1px solid color-mix(in srgb, var(--fs-warn) 42%, var(--color-border))',
                  color: 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  lineHeight: 1.45,
                  textAlign: 'start',
                }}
              >
                <AlertTriangle
                  size={16}
                  aria-hidden="true"
                  style={{ color: 'var(--fs-warn)', flexShrink: 0, marginTop: 2 }}
                />
                <span>
                  מדד העומס מצביע על עייפות מצטברת — נפח הסטים יופחת אוטומטית בכ־
                  <span className="kinetic-number" dir="ltr">
                    20%
                  </span>{' '}
                  (דלואד) כדי לשמור על התאוששות.
                </span>
              </div>
            )}

            {/* 1. Goal */}
            <section aria-label="מטרת האימון" className="space-y-2">
              <div
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 700,
                  color: 'var(--fs-heading)',
                  textAlign: 'start',
                }}
              >
                מטרה
              </div>
              <div role="group" aria-label="בחירת מטרה" className="grid grid-cols-2 gap-2">
                {GOAL_OPTIONS.map((opt) => {
                  const selected = goal === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        haptics.selection();
                        setGoal(opt);
                      }}
                      className="min-h-[44px] px-3 py-2 text-center focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-ui"
                      style={{
                        borderRadius: 'var(--radius-md)',
                        background: selected ? 'var(--nav-pill-bg)' : 'var(--fs-surface-2)',
                        color: selected ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                        border: selected
                          ? '1px solid var(--fs-edge)'
                          : '1px solid var(--color-border)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 14,
                        fontWeight: selected ? 700 : 600,
                        cursor: 'pointer',
                      }}
                    >
                      {GOAL_LABELS_HE[opt]}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. Target Muscles */}
            <section aria-label="קבוצות שריר" className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    fontWeight: 700,
                    color: 'var(--fs-heading)',
                  }}
                >
                  קבוצות שריר
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 12,
                    color: 'var(--fs-muted)',
                  }}
                >
                  נבחרו אוטומטית לפי התאוששות
                </span>
              </div>
              <div role="group" aria-label="בחירת קבוצות שריר" className="grid grid-cols-3 gap-2">
                {STRENGTH_MUSCLE_KEYS.map((key) => {
                  const selected = targetMuscles.includes(key);
                  const statusInfo = muscleStatuses[key];
                  const isFatigued =
                    statusInfo?.status === 'fatigued' || Boolean(statusInfo?.isTight);
                  const isNeglected = statusInfo?.status === 'neglected' && !isFatigued;
                  const label = translateMuscle(key);

                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={selected}
                      aria-label={isFatigued ? `${label} — עייף` : label}
                      onClick={() => toggleMuscle(key)}
                      className="min-h-[44px] px-2.5 py-2 flex flex-col items-center justify-center gap-0.5 focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-ui"
                      style={{
                        borderRadius: 'var(--radius-md)',
                        background: selected ? 'var(--nav-pill-bg)' : 'var(--fs-surface-2)',
                        color: selected ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                        border: selected
                          ? '1px solid var(--fs-edge)'
                          : isFatigued
                            ? '1px solid var(--fs-warn)'
                            : '1px solid var(--color-border)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 13.5,
                        fontWeight: selected ? 700 : 600,
                        cursor: 'pointer',
                      }}
                    >
                      <span>{label}</span>
                      {isFatigued && (
                        <span
                          className="inline-flex items-center gap-0.5"
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: selected ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                          }}
                        >
                          <AlertTriangle
                            size={10}
                            aria-hidden="true"
                            style={{ color: selected ? 'var(--nav-pill-text)' : 'var(--fs-warn)' }}
                          />
                          עייף
                        </span>
                      )}
                      {!isFatigued && isNeglected && (
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            color: selected ? 'var(--nav-pill-text)' : 'var(--fs-accent-text)',
                          }}
                        >
                          רענן
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 3. Duration */}
            <section aria-label="משך האימון" className="space-y-2">
              <div
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 700,
                  color: 'var(--fs-heading)',
                  textAlign: 'start',
                }}
              >
                משך האימון
              </div>
              <div role="group" aria-label="בחירת משך אימון" className="grid grid-cols-4 gap-2">
                {DURATION_OPTIONS.map((mins) => {
                  const selected = durationMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        haptics.selection();
                        setDurationMinutes(mins);
                      }}
                      className="min-h-[44px] px-2 py-2 text-center focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-ui"
                      style={{
                        borderRadius: 'var(--radius-md)',
                        background: selected ? 'var(--nav-pill-bg)' : 'var(--fs-surface-2)',
                        color: selected ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                        border: selected
                          ? '1px solid var(--fs-edge)'
                          : '1px solid var(--color-border)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 13.5,
                        fontWeight: selected ? 700 : 600,
                        cursor: 'pointer',
                      }}
                    >
                      <span className="kinetic-number" dir="ltr">
                        {mins}
                      </span>{' '}
                      דק׳
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 4. Equipment */}
            <section aria-label="ציוד זמין" className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Dumbbell size={14} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    fontWeight: 700,
                    color: 'var(--fs-heading)',
                  }}
                >
                  ציוד זמין
                </span>
              </div>
              <div role="group" aria-label="בחירת ציוד זמין" className="grid grid-cols-2 gap-2">
                {EQUIPMENT_OPTIONS.map((opt) => {
                  const selected = equipment === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        haptics.selection();
                        setEquipment(opt);
                      }}
                      className="min-h-[44px] px-3 py-2 text-center focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-ui"
                      style={{
                        borderRadius: 'var(--radius-md)',
                        background: selected ? 'var(--nav-pill-bg)' : 'var(--fs-surface-2)',
                        color: selected ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                        border: selected
                          ? '1px solid var(--fs-edge)'
                          : '1px solid var(--color-border)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 13,
                        fontWeight: selected ? 700 : 600,
                        cursor: 'pointer',
                      }}
                    >
                      {EQUIPMENT_ACCESS_LABELS_HE[opt]}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Optional 1-line note */}
            <section className="space-y-1.5">
              <label
                htmlFor={noteInputId}
                style={{
                  display: 'block',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 700,
                  color: 'var(--fs-heading)',
                  textAlign: 'start',
                }}
              >
                הערה או מגבלה (אופציונלי)
              </label>
              <input
                id={noteInputId}
                type="text"
                dir="auto"
                maxLength={WORKOUT_BUILDER_NOTE_MAX_CHARS}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="לדוגמה: בלי לחץ על הברכיים"
                className="w-full min-h-[44px] focus-ring"
                style={{
                  paddingInline: 14,
                  paddingBlock: 10,
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                }}
              />
            </section>

            {/* Consent disclosure (App Store 5.1.2(i)) when online AI is ready */}
            {canUseOnlineAi && !consented && (
              <p
                id={consentDescId}
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 12.5,
                  lineHeight: 1.5,
                  color: 'var(--fs-muted)',
                  margin: 0,
                  textAlign: 'start',
                }}
              >
                כדי לבנות אימון עם AI, המטרה, השרירים שבחרתם, הציוד, מדד העומס וההערה נשלחים לשירות
                בינה מלאכותית חיצוני. השם והמייל שלכם לא נשלחים.
              </p>
            )}

            {!canUseOnlineAi && (
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12.5,
                  lineHeight: 1.5,
                  color: 'var(--fs-muted)',
                  margin: 0,
                  textAlign: 'start',
                }}
              >
                בנייה מהירה מהספרייה עובדת מיד גם בלי חיבור או חשבון, ובוחרת תרגילים מאוזנים
                שמתאימים לציוד ולזמן שלכם.
              </p>
            )}

            {/* Loading state */}
            {generating && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2.5"
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13.5,
                  fontWeight: 600,
                }}
              >
                <Loader2
                  size={17}
                  className="animate-spin motion-reduce:animate-none"
                  style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
                  aria-hidden="true"
                />
                בונים עבורכם תוכנית אימון מתוך הספרייה…
              </div>
            )}

            {/* Error state with Retry */}
            {error && !generating && (
              <div
                role="alert"
                className="flex flex-col gap-2"
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-error-muted)',
                  border: '1px solid var(--color-error)',
                  textAlign: 'start',
                }}
              >
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    color: 'var(--color-error-fg)',
                    fontWeight: 600,
                  }}
                >
                  {error}
                </span>
                {canUseOnlineAi && (
                  <button
                    type="button"
                    onClick={() => void handleGenerateAi()}
                    className="inline-flex items-center gap-1.5 self-start min-h-[44px] focus-ring transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
                    style={{
                      background: 'transparent',
                      border: 'none',
                      paddingInline: 2,
                      color: 'var(--fs-link)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    נסו שוב
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
});

export default SmartWorkoutBuilderSheet;
