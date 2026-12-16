// Pure helpers, mode definitions, and persistence utilities for PreWorkoutScreen.

import { Calendar, HeartPulse, LayoutGrid, TrendingUp } from 'lucide-react';
import { translateMuscle } from '../../../constants/muscleNames';
import type {
  LastWorkoutSummary,
  MuscleGroupLastTrained,
} from '../../../services/analyticsService';
import { readAthleteProfile } from '../../../services/intelligence/profile';
import { readRunningGoal } from '../../../services/running/goals';
import type { CardioActivity, WorkoutSession, WorkoutTemplate } from '../../../types';
import type { CardioDiscipline } from '../../../utils/cardio/activities';
import { cardioPace } from '../../../utils/cardio/format';
import { estimateCardioCalories } from '../../../utils/cardio/math';
import { datedEfforts } from '../../../utils/cardio/stats';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';
import type { AtmoTone } from '../../atmospheric/types';

export type LaunchMode = 'strength' | 'run' | 'ride' | 'walk';
export type CardioLaunchMode = Exclude<LaunchMode, 'strength'>;

export interface ModeConfig {
  id: LaunchMode;
  label: string;
  tone: AtmoTone;
  cardioActivity?: CardioActivity;
  discipline?: CardioDiscipline;
  defaultKm: number;
  minKm: number;
  maxKm: number;
  stepKm: number;
  ctaVerb: string;
}

export interface CardioBaseline {
  avgSecPerKm: number;
  sampleCount: number;
}

export const MODE_CONFIGS: readonly ModeConfig[] = [
  {
    id: 'strength',
    label: 'כוח',
    tone: 'strength',
    defaultKm: 0,
    minKm: 0,
    maxKm: 0,
    stepKm: 0,
    ctaVerb: 'התחלת אימון',
  },
  {
    id: 'run',
    label: 'ריצה',
    tone: 'cardio',
    cardioActivity: 'run',
    discipline: 'running',
    defaultKm: 5,
    minKm: 1,
    maxKm: 21,
    stepKm: 0.5,
    ctaVerb: 'התחלת ריצה',
  },
  {
    id: 'ride',
    label: 'רכיבה',
    tone: 'water',
    cardioActivity: 'cycle',
    discipline: 'cycling',
    defaultKm: 15,
    minKm: 5,
    maxKm: 60,
    stepKm: 2.5,
    ctaVerb: 'התחלת רכיבה',
  },
  {
    id: 'walk',
    label: 'הליכה',
    tone: 'nutrition',
    cardioActivity: 'walk',
    discipline: 'walking',
    defaultKm: 4,
    minKm: 1,
    maxKm: 15,
    stepKm: 0.5,
    ctaVerb: 'התחלת הליכה',
  },
] as const;

export const REST_PRESETS = [60, 90, 120, 180] as const;
const CARDIO_TARGET_STORAGE_KEY = 'cardio_target_distance_v1';
/** Compendium of Physical Activities (code 02050): moderate-to-vigorous resistance training. */
export const STRENGTH_MET = 5.0;

export const QUICK_TILES = [
  {
    label: 'תוכנית 12 שבועות',
    sub: 'מסלול מובנה',
    to: '/program',
    Icon: Calendar,
  },
  {
    label: 'אירובי חי',
    sub: 'ריצה ורכיבה',
    to: '/cardio',
    Icon: HeartPulse,
  },
  {
    label: 'ספריית תבניות',
    sub: 'ניהול ויצירה',
    to: '/templates',
    Icon: LayoutGrid,
  },
  {
    label: 'היסטוריה ושיאים',
    sub: 'גרפים ומעקב',
    to: '/progress',
    Icon: TrendingUp,
  },
] as const;

const MUSCLE_SUGGESTIONS: Record<string, string> = {
  Chest: 'חזה',
  Back: 'גב',
  Shoulders: 'כתפיים',
  Biceps: 'יד קדמית',
  Triceps: 'יד אחורית',
  Quadriceps: 'ארבע ראשי',
  Hamstrings: 'מיתרי הירך',
  Glutes: 'ישבן',
  Calves: 'תאומים',
  Abs: 'בטן',
  Core: 'בטן',
};

export const muscleHe = (raw: string | undefined): string =>
  translateMuscle(raw) || (raw ? (MUSCLE_SUGGESTIONS[raw] ?? raw) : '');

export function formatRestClock(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const mVal = Math.floor(safe / 60);
  const sVal = safe % 60;
  return `${mVal}:${String(sVal).padStart(2, '0')}`;
}

export function nextRestPreset(currentSec: number): number {
  const next = REST_PRESETS.find((preset) => preset > currentSec);
  return next ?? REST_PRESETS[0];
}

export function clampDistance(value: number, cfg: ModeConfig): number {
  const clamped = Math.min(cfg.maxKm, Math.max(cfg.minKm, value));
  if (cfg.stepKm <= 0) return clamped;
  const snapped = Math.round(clamped / cfg.stepKm) * cfg.stepKm;
  return Math.round(Math.min(cfg.maxKm, Math.max(cfg.minKm, snapped)) * 10) / 10;
}

export function loadSavedDistanceGoals(): Record<CardioLaunchMode, number> {
  const runCfg = MODE_CONFIGS.find((c) => c.id === 'run')!;
  const rideCfg = MODE_CONFIGS.find((c) => c.id === 'ride')!;
  const walkCfg = MODE_CONFIGS.find((c) => c.id === 'walk')!;

  const goalKm = readRunningGoal()?.distanceKm;
  const defaults: Record<CardioLaunchMode, number> = {
    run: goalKm && Number.isFinite(goalKm) ? clampDistance(goalKm, runCfg) : runCfg.defaultKm,
    ride: rideCfg.defaultKm,
    walk: walkCfg.defaultKm,
  };

  try {
    const raw = localStorage.getItem(CARDIO_TARGET_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<CardioLaunchMode, unknown>>;
    return {
      run:
        typeof parsed.run === 'number' && Number.isFinite(parsed.run)
          ? clampDistance(parsed.run, runCfg)
          : defaults.run,
      ride:
        typeof parsed.ride === 'number' && Number.isFinite(parsed.ride)
          ? clampDistance(parsed.ride, rideCfg)
          : defaults.ride,
      walk:
        typeof parsed.walk === 'number' && Number.isFinite(parsed.walk)
          ? clampDistance(parsed.walk, walkCfg)
          : defaults.walk,
    };
  } catch {
    return defaults;
  }
}

export function persistDistanceGoals(goals: Record<CardioLaunchMode, number>): void {
  try {
    localStorage.setItem(CARDIO_TARGET_STORAGE_KEY, JSON.stringify(goals));
  } catch {
    // Storage unavailable or full — keep in-memory selection.
  }
}

export function countTemplateSets(template: WorkoutTemplate): number {
  return (template.exercises ?? []).reduce(
    (sum, ex) => sum + (ex.sets?.length || ex.targetSets || 3),
    0
  );
}

export function estimateTemplateMinutes(template: WorkoutTemplate, restSec: number): number {
  const totalSets = countTemplateSets(template);
  if (totalSets === 0) return 35;
  const secPerSet = 45 + Math.max(30, restSec);
  return Math.max(15, Math.round((totalSets * secPerSet) / 60 / 5) * 5);
}

function parseLastUsedMs(lastUsed: string | null | undefined): number | null {
  if (!lastUsed) return null;
  const ms = new Date(lastUsed).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Pick the next template due in rotation for solo training:
 * - Returns `0` when fewer than 2 templates exist.
 * - Prefers playable templates (with exercises) when mixed with empty drafts.
 * - If 2+ playable templates are starred, rotates within those favorites.
 * - Prefers never-used templates first once at least one template has been used.
 * - Otherwise picks the template with the oldest `lastUsed` relative to `nowMs`.
 */
export function pickNextRotationTemplateIndex(
  templates: readonly WorkoutTemplate[],
  nowMs: number = Date.now()
): number {
  if (templates.length <= 1) return 0;

  const indexed = templates.map((template, index) => ({
    index,
    template,
    hasExercises: (template.exercises?.length ?? 0) > 0,
    lastUsedMs: parseLastUsedMs(template.lastUsed),
  }));

  const playable = indexed.filter((item) => item.hasExercises);
  const basePool = playable.length > 0 ? playable : indexed;
  const firstBase = basePool[0];
  if (basePool.length <= 1 || !firstBase) return firstBase?.index ?? 0;

  const favPool = basePool.filter((item) => item.template.isFavorite);
  const pool = favPool.length >= 2 ? favPool : basePool;
  const firstInPool = pool[0];
  if (!firstInPool) return 0;

  const used = pool.filter(
    (item): item is (typeof pool)[number] & { lastUsedMs: number } => item.lastUsedMs !== null
  );
  if (used.length === 0) {
    return firstInPool.index;
  }

  const neverUsed = pool.find((item) => item.lastUsedMs === null);
  if (neverUsed) {
    return neverUsed.index;
  }

  const [firstUsed, ...restUsed] = used;
  if (!firstUsed) return firstInPool.index;

  let bestIdx = firstUsed.index;
  let maxAgeMs = nowMs - firstUsed.lastUsedMs;
  for (const item of restUsed) {
    const ageMs = nowMs - item.lastUsedMs;
    if (ageMs > maxAgeMs) {
      maxAgeMs = ageMs;
      bestIdx = item.index;
    }
  }
  return bestIdx;
}

export function computeCardioBaselines(
  sessions: readonly WorkoutSession[]
): Record<CardioLaunchMode, CardioBaseline | null> {
  const efforts = datedEfforts(sessions);
  const forDiscipline = (discipline: CardioDiscipline, minKm: number): CardioBaseline | null => {
    const matching = efforts
      .filter((e) => e.discipline === discipline && e.distanceKm >= minKm && e.durationSec > 0)
      .slice(-5);
    if (matching.length === 0) return null;
    const totalSec = matching.reduce((sum, e) => sum + e.durationSec, 0);
    const totalKm = matching.reduce((sum, e) => sum + e.distanceKm, 0);
    if (totalKm <= 0 || totalSec <= 0) return null;
    return {
      avgSecPerKm: totalSec / totalKm,
      sampleCount: matching.length,
    };
  };

  return {
    run: forDiscipline('running', 0.5),
    ride: forDiscipline('cycling', 1),
    walk: forDiscipline('walking', 0.5),
  };
}

export function formatDaysAgoHe(diffDays: number): string {
  if (diffDays <= 0) return 'בוצע היום';
  if (diffDays === 1) return 'אימון אחרון אתמול';
  if (diffDays === 2) return 'לפני יומיים';
  if (diffDays < 7) return `לפני ${diffDays} ימים`;
  const weeks = Math.floor(diffDays / 7);
  if (weeks === 1) return 'לפני שבוע';
  if (weeks === 2) return 'לפני שבועיים';
  return `לפני ${weeks} שבועות`;
}

export interface RippleState {
  key: number;
  x: string;
  y: string;
  tone: AtmoTone;
}

export interface PreWorkoutState {
  mode: LaunchMode;
  ripple: RippleState | null;
  templates: WorkoutTemplate[];
  selectedTemplateIdx: number;
  recommendedTemplateIdx: number | null;
  restOverride: { base: number; value: number } | null;
  distanceGoals: Record<CardioLaunchMode, number>;
  recentMuscles: MuscleGroupLastTrained[];
  lastWorkout: LastWorkoutSummary | null;
  workoutStreak: number;
  cardioBaselines: Record<CardioLaunchMode, CardioBaseline | null>;
  bodyWeightKg: number | null;
}

export type PreWorkoutAction =
  | { type: 'SET_MODE'; mode: LaunchMode; ripple: RippleState | null }
  | { type: 'CLEAR_RIPPLE' }
  | { type: 'SET_TEMPLATE_IDX'; idx: number }
  | { type: 'STEP_TEMPLATE'; delta: -1 | 1 }
  | { type: 'SET_REST_OVERRIDE'; base: number; value: number }
  | { type: 'SET_DISTANCE_GOAL'; mode: CardioLaunchMode; value: number }
  | {
      type: 'HYDRATE_HISTORY';
      templates: WorkoutTemplate[];
      recentMuscles: MuscleGroupLastTrained[];
      lastWorkout: LastWorkoutSummary | null;
      cardioBaselines: Record<CardioLaunchMode, CardioBaseline | null>;
      workoutStreak: number;
      bodyWeightKg: number | null;
    };

export function createInitialPreWorkoutState(): PreWorkoutState {
  return {
    mode: 'strength',
    ripple: null,
    templates: [],
    selectedTemplateIdx: 0,
    recommendedTemplateIdx: null,
    restOverride: null,
    distanceGoals: loadSavedDistanceGoals(),
    recentMuscles: [],
    lastWorkout: null,
    workoutStreak: 0,
    cardioBaselines: { run: null, ride: null, walk: null },
    bodyWeightKg: readAthleteProfile().weightKg,
  };
}

export function preWorkoutReducer(
  state: PreWorkoutState,
  action: PreWorkoutAction
): PreWorkoutState {
  switch (action.type) {
    case 'SET_MODE':
      return { ...state, mode: action.mode, ripple: action.ripple };
    case 'CLEAR_RIPPLE':
      return { ...state, ripple: null };
    case 'SET_TEMPLATE_IDX':
      return { ...state, selectedTemplateIdx: action.idx };
    case 'STEP_TEMPLATE': {
      const len = state.templates.length;
      if (len <= 1) return state;
      return {
        ...state,
        selectedTemplateIdx: (state.selectedTemplateIdx + action.delta + len) % len,
      };
    }
    case 'SET_REST_OVERRIDE':
      return { ...state, restOverride: { base: action.base, value: action.value } };
    case 'SET_DISTANCE_GOAL': {
      const updated = { ...state.distanceGoals, [action.mode]: action.value };
      persistDistanceGoals(updated);
      return { ...state, distanceGoals: updated };
    }
    case 'HYDRATE_HISTORY': {
      const nextIdx = pickNextRotationTemplateIndex(action.templates);
      return {
        ...state,
        templates: action.templates,
        selectedTemplateIdx: nextIdx,
        recommendedTemplateIdx: action.templates.length >= 2 ? nextIdx : null,
        recentMuscles: action.recentMuscles,
        lastWorkout: action.lastWorkout,
        cardioBaselines: action.cardioBaselines,
        workoutStreak: action.workoutStreak,
        bodyWeightKg: action.bodyWeightKg ?? state.bodyWeightKg,
      };
    }
  }
}

export function buildPreWorkoutSuggestion(params: {
  mode: LaunchMode;
  modeCfg: ModeConfig;
  workoutStreak: number;
  recentMuscles: readonly MuscleGroupLastTrained[];
  activeTemplate: WorkoutTemplate | null;
}): { title: string; subtitle: string } {
  const { mode, modeCfg, workoutStreak, recentMuscles, activeTemplate } = params;
  if (mode !== 'strength') {
    const streakCopy =
      workoutStreak === 1
        ? 'יום אחד ברצף · שמרו על קצב יציב.'
        : workoutStreak > 1
          ? `רצף של ${workoutStreak} ימים · שמרו על קצב יציב.`
          : 'שעון ומעקב מרחק יהיו זמינים מיד עם ההתחלה.';
    return { title: `מוכנים ל${modeCfg.label}`, subtitle: streakCopy };
  }
  const neglected = recentMuscles.find((rm) => rm.daysSince >= 3);
  if (neglected) {
    return {
      title: `מוכנים לאימון ${muscleHe(neglected.muscle)}`,
      subtitle: `עברו ${neglected.daysSince} ימים מאז האימון האחרון — השרירים התאוששו.`,
    };
  }
  return {
    title: 'מוכנים לאימון כוח',
    subtitle: activeTemplate
      ? `${activeTemplate.name} · ${pluralizeHe(activeTemplate.exercises?.length || 0, HE_NOUNS.exercise)} מוכנים לדרך.`
      : 'בחרו תבנית מוכנה או התחילו אימון חופשי.',
  };
}

export function computeHeroPreviewMetrics(params: {
  mode: LaunchMode;
  modeCfg: ModeConfig;
  activeTemplate: WorkoutTemplate | null;
  restSec: number;
  bodyWeightKg: number | null;
  distanceGoals: Record<CardioLaunchMode, number>;
  cardioBaselines: Record<CardioLaunchMode, CardioBaseline | null>;
}) {
  const { mode, modeCfg, activeTemplate, restSec, bodyWeightKg, distanceGoals, cardioBaselines } =
    params;
  const strengthEstMin = activeTemplate ? estimateTemplateMinutes(activeTemplate, restSec) : 45;
  const currentKm = mode === 'strength' ? 0 : distanceGoals[mode];
  const currentCardioBaseline = mode === 'strength' ? null : cardioBaselines[mode];
  const cardioEstSec =
    mode !== 'strength' && currentCardioBaseline
      ? Math.round(currentKm * currentCardioBaseline.avgSecPerKm)
      : null;

  return {
    hasCardioBaseline: Boolean(currentCardioBaseline),
    strengthProgress: Math.min(100, Math.max(20, Math.round((strengthEstMin / 75) * 100))),
    cardioProgress:
      mode === 'strength'
        ? 0
        : Math.min(
            100,
            Math.max(
              12,
              Math.round(((currentKm - modeCfg.minKm) / (modeCfg.maxKm - modeCfg.minKm || 1)) * 100)
            )
          ),
    strengthEstMin,
    strengthExCount: activeTemplate?.exercises?.length ?? 0,
    strengthSetsCount: activeTemplate ? countTemplateSets(activeTemplate) : 0,
    strengthEstKcal:
      bodyWeightKg && activeTemplate
        ? Math.round(STRENGTH_MET * bodyWeightKg * (strengthEstMin / 60))
        : null,
    currentKm,
    cardioPaceDisplay:
      mode !== 'strength' && cardioEstSec !== null && modeCfg.cardioActivity
        ? cardioPace(modeCfg.cardioActivity, currentKm, cardioEstSec)
        : null,
    cardioEstMinutes: cardioEstSec !== null ? Math.max(1, Math.round(cardioEstSec / 60)) : null,
    cardioEstKcal:
      mode !== 'strength' && cardioEstSec !== null && modeCfg.cardioActivity
        ? estimateCardioCalories({
            activity: modeCfg.cardioActivity,
            durationSec: cardioEstSec,
            distanceKm: currentKm,
            weightKg: bodyWeightKg,
          })
        : null,
  };
}
