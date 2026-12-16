// ============================================================================
// SPARKOS FITNESS — Biomechanical Muscle Balance Analyzer (28-day rolling)
// ============================================================================
// Computes rolling 28-day completed working-set balance across 3 biomechanical
// axes:
//   1. Push vs Pull (חזה + כתפיים קדמיות + יד אחורית vs גב + יד קדמית + כתף אחורית)
//   2. Upper vs Lower (פלג גוף עליון vs רגליים + ישבן + תאומים)
//   3. Quad vs Posterior Chain (ארבע-ראשי vs המסטרינג + ישבן)
//
// Excludes non-completed sessions, warm-up sets, skipped sets, incomplete sets,
// and cardio efforts (`countsTowardMuscleWork`). Resolves granular primary
// muscle & push/pull force metadata from the built-in catalog when sessions
// store coarse muscle groups (e.g. "Legs", "Shoulders", "Arms").
// ============================================================================

import { resolveMuscleKey } from '../../constants/muscleNames';
import { getBUILT_IN_EXERCISES } from '../../data/builtInExercises';
import type { ExerciseForce, WorkoutExercise, WorkoutSession } from '../../types';
import { toLocalDateStr } from '../../utils/dateUtils';
import { countsTowardMuscleWork } from './shared';

export type BalanceAxisId = 'push_pull' | 'upper_lower' | 'quad_posterior';
export type BalanceStatus = 'balanced' | 'slight_bias' | 'needs_balance' | 'no_data';

export interface BalanceAxisSide {
  /** Concise Hebrew label for this side of the axis. */
  labelHe: string;
  /** Completed working sets in the rolling 28-day window. */
  sets: number;
  /** Share of this axis (0..100 integer). */
  sharePct: number;
  /** Deep-link route into `/exercises?muscle=...` for this side. */
  exerciseRoute: string;
  /** Action CTA label when this side is undertrained. */
  ctaLabelHe: string;
}

export interface MuscleBalanceAxis {
  id: BalanceAxisId;
  titleHe: string;
  sideA: BalanceAxisSide;
  sideB: BalanceAxisSide;
  /** Total working sets counted across both sides of this axis. */
  totalSets: number;
  /** Ratio of sideA / sideB (rounded to 2 decimals), or null when a side is 0. */
  ratio: number | null;
  /** Formatted ratio string for LTR display, e.g. "1.05:1", "12:0", or "0:8". */
  ratioLabel: string;
  status: BalanceStatus;
  /** Which side needs extra volume ('a' | 'b'), or null when balanced / no_data. */
  undertrainedSide: 'a' | 'b' | null;
}

export interface MuscleBalanceRecommendation {
  axisId: BalanceAxisId;
  route: string;
  ctaLabelHe: string;
  undertrainedLabelHe: string;
}

export interface MuscleBalanceReport {
  windowDays: number;
  /** Total completed strength sessions inspected inside the 28-day window. */
  sessionCount: number;
  /** Total completed working sets classified across all axes. */
  totalWorkingSets: number;
  /** True when at least one axis has logged working sets in the 28-day window. */
  hasData: boolean;
  /** The 3 canonical biomechanical axes in display order. */
  axes: readonly MuscleBalanceAxis[];
  /** Concise actionable Hebrew takeaway summarizing overall balance. */
  takeawayHe: string;
  /** One-tap deep link to the highest-priority undertrained side, or null if balanced. */
  recommendedAction: MuscleBalanceRecommendation | null;
}

export interface ComputeMuscleBalanceOptions {
  /** Rolling window length in calendar days (default 28). */
  windowDays?: number;
  /** Reference date (injectable for deterministic unit tests). */
  now?: Date;
}

export const BALANCE_WINDOW_DAYS = 28;
export const OPTIMAL_RATIO_MIN = 0.8;
export const OPTIMAL_RATIO_MAX = 1.25;
export const SLIGHT_BIAS_MIN = 0.6;
export const SLIGHT_BIAS_MAX = 1.6;

/** Share percentages matching 0.8:1 (44.4%) and 1.25:1 (55.6%) on a 0..100 opposing bar. */
export const OPTIMAL_BAND_START_PCT = 44.4;
export const OPTIMAL_BAND_WIDTH_PCT = 11.2;

export const BALANCE_STATUS_LABEL_HE: Readonly<Record<BalanceStatus, string>> = {
  balanced: 'מאוזן',
  slight_bias: 'הטיה קלה',
  needs_balance: 'דורש איזון',
  no_data: 'ללא נתונים',
};

interface CatalogBalanceMeta {
  muscleGroup?: string;
  primaryMuscle?: string;
  force?: ExerciseForce;
}

type ExerciseWithClassification = WorkoutExercise & {
  primaryMuscle?: string;
  force?: ExerciseForce;
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const REAR_DELT_PULL_PATTERNS = [
  'rear delt',
  'reverse fly',
  'reverse cable fly',
  'reverse pec',
  'pec deck reverse',
  'face pull',
  'upright row',
  'כתף אחורית',
  'פרפר הפוך',
  'הרחקה אופקית',
  'משיכה לפנים',
  'פייס פול',
  'חתירה אנכית',
];

const LATERAL_DELT_PATTERNS = ['lateral raise', 'הרחקה לצדדים', 'כתף אמצעית'];

const FRONT_PUSH_SHOULDER_PATTERNS = [
  'overhead',
  'shoulder press',
  'arnold',
  'military press',
  'front raise',
  'push press',
  'behind the neck',
  'לחיצת כתפיים',
  'לחיצת ארנולד',
  'הרמה לפנים',
  'כתף קדמית',
  'כתפיים קדמיות',
  'לחיצה מאחורי העורף',
];

const TRICEP_PATTERNS = [
  'tricep',
  'pushdown',
  'skullcrusher',
  'skull crusher',
  'kickback',
  'overhead extension',
  'french press',
  'close grip',
  'close-grip',
  'dip',
  'פשיטת מרפק',
  'יד אחורית',
  'טריצפס',
  'מקבילים',
  'קיק-בק',
];

const BICEP_PATTERNS = [
  'bicep',
  'curl',
  'hammer',
  'preacher',
  'concentration',
  'כפיפת מרפק',
  'כפיפת מוט',
  'כפיפת פטיש',
  'יד קדמית',
  'ביצפס',
];

const POSTERIOR_LEG_PATTERNS = [
  'rdl',
  'romanian',
  'stiff leg',
  'stiff-leg',
  'sumo deadlift',
  'deadlift',
  'hamstring',
  'leg curl',
  'nordic',
  'glute',
  'hip thrust',
  'good morning',
  'hyperextension',
  'back extension',
  'kickback',
  'pull through',
  'pull-through',
  'דדליפט',
  'דד ליפט',
  'כפיפת ברכיים',
  'ירך אחורית',
  'מיתרי הירך',
  'המסטרינג',
  'היפ תראסט',
  'ישבן',
  'בוקר טוב',
];

const QUAD_LEG_PATTERNS = [
  'squat',
  'leg press',
  'leg extension',
  'hack squat',
  'sissy',
  'bulgarian',
  'split squat',
  'lunge',
  'step up',
  'step-up',
  'quad',
  'סקוואט',
  'סקווט',
  'לחיצת רגליים',
  'פשיטת ברכיים',
  'מכרע',
  'לאנג׳',
  'ארבע ראשי',
  'ארבע-ראשי',
];

const CALF_PATTERNS = ['calf', 'calves', 'soleus', 'תאומים', 'שריר הסוליה'];

const CHEST_KEYS = new Set(['chest', 'pectorals', 'pecs', 'חזה']);
const BACK_KEYS = new Set([
  'back',
  'lats',
  'traps',
  'middle back',
  'upper back',
  'lower back',
  'lowerback',
  'rhomboids',
  'גב',
  'גב רחב',
  'גב עליון',
  'גב אמצעי',
  'גב תחתון',
  'טרפזים',
]);
const SHOULDER_KEYS = new Set([
  'shoulders',
  'delts',
  'deltoids',
  'front delts',
  'side delts',
  'rear delts',
  'כתפיים',
  'כתף קדמית',
  'כתפיים קדמיות',
  'כתף אמצעית',
  'כתף אחורית',
]);
const TRICEP_KEYS = new Set(['triceps', 'יד אחורית', 'טריצפס']);
const BICEP_KEYS = new Set(['biceps', 'brachialis', 'forearms', 'יד קדמית', 'ביצפס', 'אמות']);
const ARMS_KEYS = new Set(['arms', 'ידיים']);
const QUAD_KEYS = new Set(['quads', 'quadriceps', 'ארבע ראשי', 'ארבע-ראשי', 'שרירי ארבע ראשי']);
const POSTERIOR_KEYS = new Set([
  'hamstrings',
  'glutes',
  'abductors',
  'מיתרי הירך',
  'ירך אחורית',
  'המסטרינג',
  'ישבן',
]);
const CALF_KEYS = new Set(['calves', 'soleus', 'תאומים', 'שריר הסוליה']);
const LOWER_KEYS = new Set([
  'legs',
  'quads',
  'quadriceps',
  'hamstrings',
  'glutes',
  'calves',
  'soleus',
  'adductors',
  'abductors',
  'hip flexors',
  'רגליים',
  'ארבע ראשי',
  'ארבע-ראשי',
  'שרירי ארבע ראשי',
  'מיתרי הירך',
  'ירך אחורית',
  'המסטרינג',
  'ישבן',
  'תאומים',
  'מקרבי הירך',
  'מרחיקי הירך',
]);

let catalogBalanceCache: Map<string, CatalogBalanceMeta> | null = null;

function getCatalogBalanceMap(): Map<string, CatalogBalanceMeta> {
  if (catalogBalanceCache) return catalogBalanceCache;
  const map = new Map<string, CatalogBalanceMeta>();

  for (const entry of getBUILT_IN_EXERCISES('')) {
    const rawName = entry.name?.trim();
    if (!rawName) continue;
    const meta: CatalogBalanceMeta = {
      ...(entry.muscleGroup !== undefined ? { muscleGroup: entry.muscleGroup } : {}),
      ...(entry.primaryMuscle !== undefined ? { primaryMuscle: entry.primaryMuscle } : {}),
      ...(entry.force !== undefined ? { force: entry.force } : {}),
    };
    map.set(rawName.toLowerCase(), meta);

    const pipeIdx = rawName.indexOf('|');
    if (pipeIdx !== -1) {
      const hePart = rawName.slice(0, pipeIdx).trim().toLowerCase();
      const enPart = rawName
        .slice(pipeIdx + 1)
        .trim()
        .toLowerCase();
      if (hePart && !map.has(hePart)) map.set(hePart, meta);
      if (enPart && !map.has(enPart)) map.set(enPart, meta);
    }
  }

  catalogBalanceCache = map;
  return map;
}

function lookupCatalogMeta(ex: WorkoutExercise): CatalogBalanceMeta | undefined {
  const map = getCatalogBalanceMap();
  const candidates = [ex.exerciseName, ex.name];
  for (const raw of candidates) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    const direct = map.get(trimmed.toLowerCase());
    if (direct) return direct;
    const pipeIdx = trimmed.indexOf('|');
    if (pipeIdx !== -1) {
      const enPart = trimmed
        .slice(pipeIdx + 1)
        .trim()
        .toLowerCase();
      const hePart = trimmed.slice(0, pipeIdx).trim().toLowerCase();
      if (enPart && map.has(enPart)) return map.get(enPart);
      if (hePart && map.has(hePart)) return map.get(hePart);
    }
  }
  return undefined;
}

function resolveSessionDateKey(session: WorkoutSession): string | null {
  const raw = session.date?.trim().slice(0, 10);
  if (raw && ISO_DATE_RE.test(raw)) return raw;
  if (session.startTime) {
    const d = new Date(session.startTime);
    if (!Number.isNaN(d.getTime())) return toLocalDateStr(d);
  }
  return null;
}

function matchesAny(haystack: string, patterns: readonly string[]): boolean {
  return patterns.some((p) => haystack.includes(p));
}

export interface ExerciseBalanceBuckets {
  pushPull: 'push' | 'pull' | null;
  upperLower: 'upper' | 'lower' | null;
  quadPosterior: 'quads' | 'posterior' | null;
  coarseUpperGroup: 'chest' | 'back' | null;
}

/** Classify a single strength exercise onto the 3 biomechanical balance axes. */
export function classifyExerciseBalance(rawExercise: WorkoutExercise): ExerciseBalanceBuckets {
  const ex = rawExercise as ExerciseWithClassification;
  const catalog = lookupCatalogMeta(ex);
  const nameLower = (ex.exerciseName || ex.name || '').trim().toLowerCase();
  const rawMuscle = (resolveMuscleKey(ex) || catalog?.muscleGroup || '').trim().toLowerCase();
  const primaryLower = (ex.primaryMuscle || catalog?.primaryMuscle || '').trim().toLowerCase();
  const force = ex.force ?? catalog?.force;

  let pushPull: 'push' | 'pull' | null = null;
  let upperLower: 'upper' | 'lower' | null = null;
  let quadPosterior: 'quads' | 'posterior' | null = null;
  let coarseUpperGroup: 'chest' | 'back' | null = null;

  // 1. Chest
  if (CHEST_KEYS.has(rawMuscle) || CHEST_KEYS.has(primaryLower)) {
    return {
      pushPull: 'push',
      upperLower: 'upper',
      quadPosterior: null,
      coarseUpperGroup: 'chest',
    };
  }

  // 2. Triceps
  if (TRICEP_KEYS.has(rawMuscle) || TRICEP_KEYS.has(primaryLower)) {
    return {
      pushPull: 'push',
      upperLower: 'upper',
      quadPosterior: null,
      coarseUpperGroup: 'chest',
    };
  }

  // 3. Biceps / Forearms
  if (BICEP_KEYS.has(rawMuscle) || BICEP_KEYS.has(primaryLower)) {
    return {
      pushPull: 'pull',
      upperLower: 'upper',
      quadPosterior: null,
      coarseUpperGroup: 'back',
    };
  }

  // 4. Coarse Arms
  if (ARMS_KEYS.has(rawMuscle)) {
    upperLower = 'upper';
    if (matchesAny(nameLower, TRICEP_PATTERNS)) {
      pushPull = 'push';
      coarseUpperGroup = 'chest';
    } else if (matchesAny(nameLower, BICEP_PATTERNS)) {
      pushPull = 'pull';
      coarseUpperGroup = 'back';
    }
    return { pushPull, upperLower, quadPosterior, coarseUpperGroup };
  }

  // 5. Shoulders (front/pressing -> push, rear/face-pull -> pull, lateral -> upper only)
  if (SHOULDER_KEYS.has(rawMuscle) || SHOULDER_KEYS.has(primaryLower)) {
    upperLower = 'upper';
    if (
      rawMuscle === 'rear delts' ||
      rawMuscle === 'כתף אחורית' ||
      matchesAny(nameLower, REAR_DELT_PULL_PATTERNS)
    ) {
      pushPull = 'pull';
      coarseUpperGroup = 'back';
    } else if (
      rawMuscle === 'front delts' ||
      rawMuscle === 'כתף קדמית' ||
      rawMuscle === 'כתפיים קדמיות' ||
      matchesAny(nameLower, FRONT_PUSH_SHOULDER_PATTERNS)
    ) {
      pushPull = 'push';
      coarseUpperGroup = 'chest';
    } else if (
      rawMuscle === 'side delts' ||
      rawMuscle === 'כתף אמצעית' ||
      matchesAny(nameLower, LATERAL_DELT_PATTERNS)
    ) {
      pushPull = null;
    } else if (force === 'pull') {
      pushPull = 'pull';
      coarseUpperGroup = 'back';
    } else {
      pushPull = 'push';
      coarseUpperGroup = 'chest';
    }
    return { pushPull, upperLower, quadPosterior, coarseUpperGroup };
  }

  // 6. Back (note: Romanian / Sumo Deadlift are classified under Legs below)
  if (BACK_KEYS.has(rawMuscle) || BACK_KEYS.has(primaryLower)) {
    return {
      pushPull: 'pull',
      upperLower: 'upper',
      quadPosterior: null,
      coarseUpperGroup: 'back',
    };
  }

  // 7. Lower body (Legs / Quads / Hamstrings / Glutes / Calves)
  if (LOWER_KEYS.has(rawMuscle) || LOWER_KEYS.has(primaryLower)) {
    upperLower = 'lower';

    if (
      CALF_KEYS.has(rawMuscle) ||
      CALF_KEYS.has(primaryLower) ||
      matchesAny(nameLower, CALF_PATTERNS)
    ) {
      quadPosterior = null;
    } else if (
      POSTERIOR_KEYS.has(rawMuscle) ||
      POSTERIOR_KEYS.has(primaryLower) ||
      matchesAny(nameLower, POSTERIOR_LEG_PATTERNS)
    ) {
      quadPosterior = 'posterior';
    } else if (
      QUAD_KEYS.has(rawMuscle) ||
      QUAD_KEYS.has(primaryLower) ||
      matchesAny(nameLower, QUAD_LEG_PATTERNS)
    ) {
      quadPosterior = 'quads';
    }

    return { pushPull: null, upperLower, quadPosterior, coarseUpperGroup: null };
  }

  return { pushPull: null, upperLower: null, quadPosterior: null, coarseUpperGroup: null };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildAxis(params: {
  id: BalanceAxisId;
  titleHe: string;
  sideALabelHe: string;
  sideBLabelHe: string;
  sideASets: number;
  sideBSets: number;
  sideARoute: string;
  sideBRoute: string;
  sideACtaHe: string;
  sideBCtaHe: string;
}): MuscleBalanceAxis {
  const {
    id,
    titleHe,
    sideALabelHe,
    sideBLabelHe,
    sideASets,
    sideBSets,
    sideARoute,
    sideBRoute,
    sideACtaHe,
    sideBCtaHe,
  } = params;

  const totalSets = sideASets + sideBSets;

  if (totalSets <= 0) {
    return {
      id,
      titleHe,
      sideA: {
        labelHe: sideALabelHe,
        sets: 0,
        sharePct: 50,
        exerciseRoute: sideARoute,
        ctaLabelHe: sideACtaHe,
      },
      sideB: {
        labelHe: sideBLabelHe,
        sets: 0,
        sharePct: 50,
        exerciseRoute: sideBRoute,
        ctaLabelHe: sideBCtaHe,
      },
      totalSets: 0,
      ratio: null,
      ratioLabel: 'ללא נתונים',
      status: 'no_data',
      undertrainedSide: null,
    };
  }

  const sideAPct = Math.round((sideASets / totalSets) * 100);
  const sideBPct = 100 - sideAPct;

  let ratio: number | null = null;
  let ratioLabel: string;
  let status: BalanceStatus;
  let undertrainedSide: 'a' | 'b' | null = null;

  if (sideASets > 0 && sideBSets > 0) {
    ratio = round2(sideASets / sideBSets);
    ratioLabel = `${ratio.toFixed(2)}:1`;
    if (ratio >= OPTIMAL_RATIO_MIN && ratio <= OPTIMAL_RATIO_MAX) {
      status = 'balanced';
      undertrainedSide = null;
    } else if (
      (ratio >= SLIGHT_BIAS_MIN && ratio < OPTIMAL_RATIO_MIN) ||
      (ratio > OPTIMAL_RATIO_MAX && ratio <= SLIGHT_BIAS_MAX)
    ) {
      status = 'slight_bias';
      undertrainedSide = ratio > 1 ? 'b' : 'a';
    } else {
      status = 'needs_balance';
      undertrainedSide = ratio > 1 ? 'b' : 'a';
    }
  } else if (sideBSets === 0) {
    ratioLabel = `${sideASets}:0`;
    status = sideASets >= 4 ? 'needs_balance' : 'slight_bias';
    undertrainedSide = 'b';
  } else {
    ratioLabel = `0:${sideBSets}`;
    status = sideBSets >= 4 ? 'needs_balance' : 'slight_bias';
    undertrainedSide = 'a';
  }

  return {
    id,
    titleHe,
    sideA: {
      labelHe: sideALabelHe,
      sets: sideASets,
      sharePct: sideAPct,
      exerciseRoute: sideARoute,
      ctaLabelHe: sideACtaHe,
    },
    sideB: {
      labelHe: sideBLabelHe,
      sets: sideBSets,
      sharePct: sideBPct,
      exerciseRoute: sideBRoute,
      ctaLabelHe: sideBCtaHe,
    },
    totalSets,
    ratio,
    ratioLabel,
    status,
    undertrainedSide,
  };
}

function severityRank(status: BalanceStatus): number {
  if (status === 'needs_balance') return 2;
  if (status === 'slight_bias') return 1;
  return 0;
}

function deviationFromBalanced(axis: MuscleBalanceAxis): number {
  if (axis.ratio === null) {
    return axis.totalSets > 0 ? 10 + axis.totalSets : 0;
  }
  return axis.ratio >= 1 ? axis.ratio : 1 / Math.max(0.01, axis.ratio);
}

function buildTakeawayAndAction(axes: readonly MuscleBalanceAxis[]): {
  takeawayHe: string;
  recommendedAction: MuscleBalanceRecommendation | null;
} {
  const activeAxes = axes.filter((a) => a.status !== 'no_data');
  if (activeAxes.length === 0) {
    return {
      takeawayHe:
        'השלימו אימוני כוח כדי לנתח את איזון הדחיפה, המשיכה והרגליים ב-28 הימים האחרונים.',
      recommendedAction: null,
    };
  }

  let priorityAxis: MuscleBalanceAxis | null = null;
  for (const axis of activeAxes) {
    if (axis.undertrainedSide === null) continue;
    if (!priorityAxis) {
      priorityAxis = axis;
      continue;
    }
    const rankDiff = severityRank(axis.status) - severityRank(priorityAxis.status);
    if (
      rankDiff > 0 ||
      (rankDiff === 0 && deviationFromBalanced(axis) > deviationFromBalanced(priorityAxis))
    ) {
      priorityAxis = axis;
    }
  }

  if (!priorityAxis || priorityAxis.undertrainedSide === null) {
    return {
      takeawayHe:
        'איזון שרירים מצוין ב-28 הימים האחרונים. יחסי העבודה נמצאים בטווח האופטימלי ותומכים בהתקדמות יציבה.',
      recommendedAction: null,
    };
  }

  const weakSide = priorityAxis.undertrainedSide === 'a' ? priorityAxis.sideA : priorityAxis.sideB;
  const strongSide =
    priorityAxis.undertrainedSide === 'a' ? priorityAxis.sideB : priorityAxis.sideA;
  const gapSets = Math.max(2, Math.min(8, Math.round((strongSide.sets - weakSide.sets) * 0.4)));
  const isStrongBias = priorityAxis.status === 'needs_balance';

  const takeawayHe = isStrongBias
    ? `עומס גבוה משמעותית ב${strongSide.labelHe} לעומת ${weakSide.labelHe}. מומלץ להוסיף כ-${gapSets} סטים ל${weakSide.labelHe} בשבוע הקרוב.`
    : `הטיה קלה לטובת ${strongSide.labelHe} מול ${weakSide.labelHe}. הוספת ${gapSets} סטים ל${weakSide.labelHe} תאזן את החלוקה.`;

  return {
    takeawayHe,
    recommendedAction: {
      axisId: priorityAxis.id,
      route: weakSide.exerciseRoute,
      ctaLabelHe: weakSide.ctaLabelHe,
      undertrainedLabelHe: weakSide.labelHe,
    },
  };
}

/**
 * Compute rolling 28-day biomechanical working-set balance across Push/Pull,
 * Upper/Lower, and Quad/Posterior Chain.
 */
export function computeMuscleBalance(
  sessions: readonly WorkoutSession[],
  options: ComputeMuscleBalanceOptions = {}
): MuscleBalanceReport {
  const windowDays = Math.max(7, Math.round(options.windowDays ?? BALANCE_WINDOW_DAYS));
  const now = options.now ?? new Date();
  const todayKey = toLocalDateStr(now);

  const startDate = new Date(now);
  startDate.setDate(startDate.getDate() - (windowDays - 1));
  const startKey = toLocalDateStr(startDate);

  let sessionCount = 0;
  let totalWorkingSets = 0;

  let pushSets = 0;
  let pullSets = 0;
  let upperSets = 0;
  let lowerSets = 0;
  let quadSets = 0;
  let posteriorSets = 0;
  let chestSideSets = 0;
  let backSideSets = 0;

  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    const dateKey = resolveSessionDateKey(session);
    if (!dateKey || dateKey < startKey || dateKey > todayKey) continue;

    let sessionCounted = false;

    for (const exercise of session.exercises ?? []) {
      if (!countsTowardMuscleWork(exercise)) continue;

      let workingSets = 0;
      for (const set of exercise.sets ?? []) {
        if (set.isCompleted && !set.isWarmup && !set.skipped) {
          workingSets += 1;
        }
      }
      if (workingSets <= 0) continue;

      sessionCounted = true;
      totalWorkingSets += workingSets;

      const buckets = classifyExerciseBalance(exercise);
      if (buckets.pushPull === 'push') pushSets += workingSets;
      else if (buckets.pushPull === 'pull') pullSets += workingSets;

      if (buckets.upperLower === 'upper') upperSets += workingSets;
      else if (buckets.upperLower === 'lower') lowerSets += workingSets;

      if (buckets.quadPosterior === 'quads') quadSets += workingSets;
      else if (buckets.quadPosterior === 'posterior') posteriorSets += workingSets;

      if (buckets.coarseUpperGroup === 'chest') chestSideSets += workingSets;
      else if (buckets.coarseUpperGroup === 'back') backSideSets += workingSets;
    }

    if (sessionCounted) {
      sessionCount += 1;
    }
  }

  const upperWeakMuscle = backSideSets <= chestSideSets ? 'Back' : 'Chest';

  const axes: readonly MuscleBalanceAxis[] = [
    buildAxis({
      id: 'push_pull',
      titleHe: 'דחיפה מול משיכה',
      sideALabelHe: 'דחיפה',
      sideBLabelHe: 'משיכה',
      sideASets: pushSets,
      sideBSets: pullSets,
      sideARoute: '/exercises?muscle=Chest',
      sideBRoute: '/exercises?muscle=Back',
      sideACtaHe: 'לתרגילי חזה ודחיפה',
      sideBCtaHe: 'לתרגילי גב ומשיכה',
    }),
    buildAxis({
      id: 'upper_lower',
      titleHe: 'פלג גוף עליון מול תחתון',
      sideALabelHe: 'פלג גוף עליון',
      sideBLabelHe: 'פלג גוף תחתון',
      sideASets: upperSets,
      sideBSets: lowerSets,
      sideARoute: `/exercises?muscle=${upperWeakMuscle}`,
      sideBRoute: '/exercises?muscle=Legs',
      sideACtaHe: 'לתרגילי פלג גוף עליון',
      sideBCtaHe: 'לתרגילי רגליים',
    }),
    buildAxis({
      id: 'quad_posterior',
      titleHe: 'קדמת הרגל מול שרשרת אחורית',
      sideALabelHe: 'קדמת הרגל',
      sideBLabelHe: 'שרשרת אחורית',
      sideASets: quadSets,
      sideBSets: posteriorSets,
      sideARoute: `/exercises?muscle=Legs&q=${encodeURIComponent('ארבע ראשי')}`,
      sideBRoute: `/exercises?muscle=Legs&q=${encodeURIComponent('מיתרי הירך')}`,
      sideACtaHe: 'לתרגילי ארבע-ראשי',
      sideBCtaHe: 'לתרגילי שרשרת אחורית',
    }),
  ];

  const hasData = axes.some((a) => a.totalSets > 0);
  const { takeawayHe, recommendedAction } = buildTakeawayAndAction(axes);

  return {
    windowDays,
    sessionCount,
    totalWorkingSets,
    hasData,
    axes,
    takeawayHe,
    recommendedAction,
  };
}
