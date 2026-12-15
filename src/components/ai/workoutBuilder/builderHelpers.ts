// ============================================================================
// builderHelpers — Pure helpers, constants & reducer for SmartWorkoutBuilderSheet
// ============================================================================

import { isSupabaseConfigured, readStoredAuthSession } from '../../../lib/supabase';
import { hasAiShareConsent } from '../../../services/ai/aiConsent';
import type { buildContext } from '../../../services/ai/contextBuilder';
import { AIError } from '../../../services/ai/core';
import {
  type GeneratedWorkoutPlan,
  STRENGTH_MUSCLE_KEYS,
  type WorkoutBuilderDuration,
  type WorkoutBuilderEquipment,
  type WorkoutBuilderGoal,
  estimateWorkoutMinutes,
} from '../../../services/ai/workoutBuilder';
import { type AthleteProfile, readAthleteProfile } from '../../../services/intelligence/profile';
import type {
  MuscleRecoveryStatus,
  TrainingLoadResult,
} from '../../../services/trainingLoadService';
import type { PersonalExercise } from '../../../types';

export const GOAL_OPTIONS: readonly WorkoutBuilderGoal[] = [
  'hypertrophy',
  'strength',
  'fat_loss',
  'quick_pump',
];

export const DURATION_OPTIONS: readonly WorkoutBuilderDuration[] = [20, 35, 45, 60];

export const EQUIPMENT_OPTIONS: readonly WorkoutBuilderEquipment[] = [
  'gym',
  'home_full',
  'home_minimal',
  'bodyweight',
];

export type MuscleStatusSummary = Record<
  string,
  { status: MuscleRecoveryStatus; isTight: boolean }
>;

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

export function isAbortLikeError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if ((err as { name?: string }).name === 'AbortError') return true;
  return err instanceof AIError && err.code === 'cancelled';
}

export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function inferInitialGoal(profile: AthleteProfile): WorkoutBuilderGoal {
  if (profile.primaryGoal === 'strength') return 'strength';
  if (profile.primaryGoal === 'weight_loss') return 'fat_loss';
  return 'hypertrophy';
}

export function summarizeMuscleStatuses(load: TrainingLoadResult | null): MuscleStatusSummary {
  const result: MuscleStatusSummary = {};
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

export function pickSuggestedMuscles(statusMap: MuscleStatusSummary): string[] {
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

export type TopExercises = ReturnType<typeof buildContext>['topExercises'];

export interface BuilderState {
  profile: AthleteProfile;
  goal: WorkoutBuilderGoal;
  targetMuscles: string[];
  durationMinutes: WorkoutBuilderDuration;
  equipment: WorkoutBuilderEquipment;
  note: string;
  catalog: PersonalExercise[];
  trainingLoad: TrainingLoadResult | null;
  topExercises: TopExercises;
  isSignedIn: boolean;
  consented: boolean;
  hydrating: boolean;
  generating: boolean;
  saving: boolean;
  error: string | null;
  plan: GeneratedWorkoutPlan | null;
}

export type BuilderAction =
  | {
      type: 'HYDRATE_START';
      profile: AthleteProfile;
      consented: boolean;
      isSignedIn: boolean;
    }
  | {
      type: 'HYDRATE_DONE';
      catalog: PersonalExercise[];
      trainingLoad: TrainingLoadResult;
      topExercises: TopExercises;
      isSignedIn: boolean;
      suggestedMuscles: string[] | null;
    }
  | { type: 'HYDRATE_END' }
  | { type: 'SET_GOAL'; goal: WorkoutBuilderGoal }
  | { type: 'TOGGLE_MUSCLE'; key: string }
  | { type: 'SET_DURATION'; durationMinutes: WorkoutBuilderDuration }
  | { type: 'SET_EQUIPMENT'; equipment: WorkoutBuilderEquipment }
  | { type: 'SET_NOTE'; note: string }
  | { type: 'SET_CATALOG'; catalog: PersonalExercise[] }
  | { type: 'SET_CONSENTED'; consented: boolean }
  | { type: 'START_GENERATING' }
  | { type: 'STOP_GENERATING' }
  | { type: 'SET_PLAN'; plan: GeneratedWorkoutPlan | null }
  | { type: 'SET_ERROR'; error: string | null }
  | { type: 'SET_SAVING'; saving: boolean }
  | { type: 'ADJUST_SETS'; exerciseId: string; delta: -1 | 1 }
  | { type: 'REMOVE_EXERCISE'; exerciseId: string }
  | { type: 'RESET_ON_CLOSE' };

export function createInitialBuilderState(): BuilderState {
  const initialProfile = readAthleteProfile();
  return {
    profile: initialProfile,
    goal: inferInitialGoal(initialProfile),
    targetMuscles: ['Chest', 'Back', 'Legs'],
    durationMinutes: 45,
    equipment: initialProfile.equipment ?? 'gym',
    note: '',
    catalog: [],
    trainingLoad: null,
    topExercises: [],
    isSignedIn: Boolean(isSupabaseConfigured() && readStoredAuthSession()?.user),
    consented: hasAiShareConsent('workout_builder'),
    hydrating: false,
    generating: false,
    saving: false,
    error: null,
    plan: null,
  };
}

export function builderReducer(state: BuilderState, action: BuilderAction): BuilderState {
  switch (action.type) {
    case 'HYDRATE_START':
      return {
        ...state,
        profile: action.profile,
        goal: inferInitialGoal(action.profile),
        equipment: action.profile.equipment ?? 'gym',
        consented: action.consented,
        isSignedIn: action.isSignedIn,
        hydrating: true,
      };
    case 'HYDRATE_DONE':
      return {
        ...state,
        catalog: action.catalog,
        trainingLoad: action.trainingLoad,
        topExercises: action.topExercises,
        isSignedIn: action.isSignedIn ? true : state.isSignedIn,
        targetMuscles: action.suggestedMuscles ?? state.targetMuscles,
      };
    case 'HYDRATE_END':
      return { ...state, hydrating: false };
    case 'SET_GOAL':
      return { ...state, goal: action.goal };
    case 'TOGGLE_MUSCLE': {
      const exists = state.targetMuscles.includes(action.key);
      if (exists) {
        if (state.targetMuscles.length <= 1) return state;
        return {
          ...state,
          targetMuscles: state.targetMuscles.filter((m) => m !== action.key),
        };
      }
      return { ...state, targetMuscles: [...state.targetMuscles, action.key] };
    }
    case 'SET_DURATION':
      return { ...state, durationMinutes: action.durationMinutes };
    case 'SET_EQUIPMENT':
      return { ...state, equipment: action.equipment };
    case 'SET_NOTE':
      return { ...state, note: action.note };
    case 'SET_CATALOG':
      return { ...state, catalog: action.catalog };
    case 'SET_CONSENTED':
      return { ...state, consented: action.consented };
    case 'START_GENERATING':
      return { ...state, generating: true, error: null };
    case 'STOP_GENERATING':
      return { ...state, generating: false };
    case 'SET_PLAN':
      return { ...state, plan: action.plan, error: null };
    case 'SET_ERROR':
      return { ...state, error: action.error };
    case 'SET_SAVING':
      return { ...state, saving: action.saving, error: action.saving ? null : state.error };
    case 'ADJUST_SETS': {
      if (!state.plan) return state;
      const nextExercises = state.plan.exercises.map((ex) => {
        if (ex.exerciseId !== action.exerciseId) return ex;
        const nextSets = Math.min(6, Math.max(1, ex.targetSets + action.delta));
        return { ...ex, targetSets: nextSets };
      });
      return {
        ...state,
        plan: {
          ...state.plan,
          exercises: nextExercises,
          estimatedMinutes: estimateWorkoutMinutes(nextExercises),
        },
      };
    }
    case 'REMOVE_EXERCISE': {
      if (!state.plan) return state;
      const nextExercises = state.plan.exercises.filter(
        (ex) => ex.exerciseId !== action.exerciseId
      );
      return {
        ...state,
        plan: {
          ...state.plan,
          exercises: nextExercises,
          estimatedMinutes: estimateWorkoutMinutes(nextExercises),
        },
      };
    }
    case 'RESET_ON_CLOSE':
      return {
        ...state,
        generating: false,
        error: null,
        plan: null,
        note: '',
      };
    default:
      return state;
  }
}
