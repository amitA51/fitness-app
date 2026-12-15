// ============================================================================
// AI Plateau Analyzer & Automated Deload Template Prescription
// ============================================================================
// Pairs deterministic plateau/deload detection (`plateauDetector.ts`) with:
//   1) `streamPlateauAdvice(...)` — streams a structured Hebrew root-cause
//      breakdown & 2-week adjustment plan via ai-chat mode `'debrief'`.
//   2) `buildDeloadTemplateInput(sessions)` & `createDeloadTemplateFromRecent(sessions)`
//      — derives a -30% sets / -15% weight deload template from the user's most
//      recent strength session and persists it via `createWorkoutTemplate()`.

import { translateMuscle } from '../../constants/muscleNames';
import type { WorkoutSession, WorkoutTemplate, WorkoutTemplateExercise } from '../../types';
import { generateId } from '../../utils/id';
import { oneRepMax } from '../../utils/workoutMath';
import { countsTowardMuscleWork } from '../analytics/shared';
import {
  type PlateauAlert,
  type StalledExercise,
  detectPlateausAndDeload,
} from '../intelligence/plateauDetector';
import { createWorkoutTemplate } from '../templateDb';
import type { TrainingLoadResult } from '../trainingLoadService';
import { fitContext } from './config';
import { type AIMessage, streamAiChat } from './core';

const BRIEF_MAX_CHARS = 2400;
const DELOAD_SET_FACTOR = 0.7; // -30% working sets
const DELOAD_WEIGHT_FACTOR = 0.85; // -15% working load
const HE_DAY_MONTH_FORMAT = new Intl.DateTimeFormat('he-IL', {
  day: 'numeric',
  month: 'numeric',
});

export interface PlateauAdviceResult {
  text: string;
  /** Compact prompt context passed to AiAnswerFooter for reporting. */
  prompt: string;
}

const sanitize = (input: string | null | undefined, max = 60): string =>
  (input ?? '')
    .replace(/[\r\n\t]/g, ' ')
    .replace(/[^\p{L}\p{N}\p{Zs}\-_'"״׳()./%]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

const normalizeKey = (name: string | null | undefined): string =>
  (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

const round1 = (value: number): number => Math.round(value * 10) / 10;

/** Snap a deloaded working weight down/nearest to a loadable gym increment. */
function snapDeloadWeight(weight: number): number {
  if (!Number.isFinite(weight) || weight <= 0) return 0;
  const scaled = weight * DELOAD_WEIGHT_FACTOR;
  if (weight >= 5) {
    const snapped = Math.round(scaled / 2.5) * 2.5;
    return Math.max(2.5, Math.min(weight, snapped));
  }
  return Math.max(0.5, Math.round(scaled * 2) / 2);
}

function sessionTimestamp(session: WorkoutSession): number {
  const t = new Date(session.startTime).getTime();
  if (!Number.isNaN(t)) return t;
  const d = new Date(session.date).getTime();
  return Number.isNaN(d) ? 0 : d;
}

/**
 * Find the matching StalledExercise entry for a plateau alert (when present).
 */
export function findStalledExerciseForAlert(
  alert: PlateauAlert,
  sessions: readonly WorkoutSession[],
  trainingLoad: TrainingLoadResult
): StalledExercise | null {
  if (!alert.exerciseName) return null;
  const detection = detectPlateausAndDeload(sessions, trainingLoad);
  const targetKey = normalizeKey(alert.exerciseName);
  return (
    detection.stalledExercises.find((item) => normalizeKey(item.exerciseName) === targetKey) ?? null
  );
}

/**
 * Build a compact (<2,500 chars) deterministic brief describing a plateau or
 * deload trigger alongside recent exercise/load metrics.
 */
export function buildPlateauBrief(
  alert: PlateauAlert,
  sessions: readonly WorkoutSession[],
  trainingLoad: TrainingLoadResult
): string {
  const detection = detectPlateausAndDeload(sessions, trainingLoad);
  const lines: string[] = [
    alert.kind === 'deload'
      ? '--- התראת עומס ודלואד (חישוב מתמטי) ---'
      : '--- התראת פלאטו בכוח (חישוב מתמטי) ---',
    `סוג: ${alert.kind} | חומרה: ${alert.severity}`,
    `כותרת: ${sanitize(alert.title, 80)}`,
    `תקציר: ${sanitize(alert.summary, 140)}`,
  ];

  if (alert.reasons.length > 0) {
    lines.push(`סיבות מזוהות: ${alert.reasons.map((r) => sanitize(r, 120)).join(' ; ')}.`);
  }

  lines.push(
    `מדדי עומס ומוכנות: מוכנות ${trainingLoad.readinessScore}/100 (${trainingLoad.readinessLabel}) | עייפות ${trainingLoad.fatigueScore}/100 | ACWR ${trainingLoad.acuteChronicRatio} | נפח שבועי ${Math.round(trainingLoad.weeklyVolume)} ק״ג (שינוי ${trainingLoad.volumeChangePercent}%) | RPE ממוצע: ${trainingLoad.averageRPE ?? 'לא דווח'} | המלצה: ${trainingLoad.recommendation} | גורם מגביל: ${trainingLoad.primaryConstraint}.`
  );

  if (trainingLoad.hasRecoveryData && trainingLoad.recoveryScore !== null) {
    lines.push(`ציון התאוששות אחרון: ${trainingLoad.recoveryScore}/100.`);
  }

  const fatiguedMuscles = trainingLoad.muscles
    .filter((m) => m.status === 'fatigued' || m.isTight)
    .slice(0, 5);
  if (fatiguedMuscles.length > 0) {
    lines.push(
      `שרירים עייפים/תפוסים: ${fatiguedMuscles
        .map(
          (m) =>
            `${translateMuscle(m.muscle)} (מוכנות ${m.recoveryScore}/100${m.isTight ? ', תפוס' : ''})`
        )
        .join(' · ')}.`
    );
  }

  // Exercise-specific trajectory when addressing a lift plateau.
  if (alert.exerciseName) {
    const targetKey = normalizeKey(alert.exerciseName);
    const stalled = detection.stalledExercises.find(
      (item) => normalizeKey(item.exerciseName) === targetKey
    );
    if (stalled) {
      lines.push(
        `נתוני תרגיל תקוע (${sanitize(stalled.exerciseName)}): שריר ${translateMuscle(stalled.muscleGroup)} | ${stalled.sessionCount} אימונים ב-${stalled.spanDays} ימים | 1RM מ-${stalled.earliestE1RM} ל-${stalled.latestE1RM} ק״ג (${stalled.e1rmChangePct}%) | RPE אחרון ${stalled.recentAvgRpe ?? 'לא דווח'} | שינוי RPE ${stalled.rpeDelta ?? 'לא ידוע'}.`
      );
    }

    const completedSorted = sessions
      .filter((s) => s.status === 'completed')
      .sort((a, b) => b.date.localeCompare(a.date));
    const recentMatchingSessions: string[] = [];

    for (const s of completedSorted) {
      if (recentMatchingSessions.length >= 6) break;
      const ex = s.exercises.find((e) => normalizeKey(e.exerciseName || e.name) === targetKey);
      if (!ex) continue;
      let workingCount = 0;
      let bestWeight = 0;
      let bestReps = 0;
      let best1RM = 0;
      let rpeSum = 0;
      let rpeCount = 0;
      let hasPain = false;
      for (const set of ex.sets) {
        if (!set.isCompleted || set.isWarmup || set.skipped) continue;
        workingCount += 1;
        if (set.weight > 0 && set.reps > 0) {
          const est = oneRepMax(set.weight, set.reps);
          if (est > best1RM) {
            best1RM = est;
            bestWeight = set.weight;
            bestReps = set.reps;
          }
        }
        if (typeof set.rpe === 'number' && Number.isFinite(set.rpe)) {
          rpeSum += set.rpe;
          rpeCount += 1;
        }
        if (set.rpeTag === 'pain') hasPain = true;
      }
      if (workingCount === 0) continue;
      const avgRpe = rpeCount > 0 ? round1(rpeSum / rpeCount) : null;
      recentMatchingSessions.push(
        `• ${s.date}: ${workingCount} סטים | שיא ${bestWeight}×${bestReps} (1RM=${best1RM})${avgRpe !== null ? ` | RPE ${avgRpe}` : ''}${hasPain ? ' | דווח כאב' : ''}`
      );
    }

    if (recentMatchingSessions.length > 0) {
      lines.push('היסטוריה אחרונה של התרגיל (מהחדש לישן):', ...recentMatchingSessions);
    }
  } else if (detection.stalledExercises.length > 0) {
    lines.push(
      `תרגילים תקועים/בירידה: ${detection.stalledExercises
        .slice(0, 4)
        .map((e) => `${sanitize(e.exerciseName)} (${e.e1rmChangePct}% ב-${e.sessionCount} אימונים)`)
        .join(', ')}.`
    );
  }

  return fitContext(lines.join('\n'), BRIEF_MAX_CHARS);
}

const PLATEAU_USER_PROMPT = [
  'נתחו את הפלאטו והציעו פתרון מעשי ב-2 חלקים ברורים עם הכותרות הבאות בדיוק (בשורה נפרדת לכל כותרת):',
  'ניתוח גורם סביר',
  'תוכנית פעולה לשבועיים הקרובים',
  'התייחסו להבחנה בין נפח, עצימות, התאוששות ותזונה רק על בסיס הנתונים שסופקו. כתבו בגוף שני רבים, קצר וחד, עם הנחיות קונקרטיות לסטים/חזרות/עומס. בלי הקדמות ובלי אימוג׳ים.',
].join('\n');

const DELOAD_USER_PROMPT = [
  'בנו הנחיית דלואד מותאמת ב-2 חלקים ברורים עם הכותרות הבאות בדיוק (בשורה נפרדת לכל כותרת):',
  'למה מומלץ דלואד עכשיו',
  'תוכנית פעולה לשבועיים הקרובים',
  'פרטו איך להוריד עומס בשבוע 1 (-30% סטים, -15% משקל, RPE 6 עד 7) ואיך לחזור בהדרגה בשבוע 2. כתבו בגוף שני רבים, קצר וחד, מבוסס רק על הנתונים שסופקו. בלי הקדמות ובלי אימוג׳ים.',
].join('\n');

/**
 * Stream a structured root-cause breakdown & 2-week plateau/deload intervention
 * plan via `streamAiChat(..., { mode: 'debrief', signal })`.
 */
export async function streamPlateauAdvice(
  alert: PlateauAlert,
  sessions: readonly WorkoutSession[],
  trainingLoad: TrainingLoadResult,
  onDelta: (chunk: string) => void,
  signal?: AbortSignal
): Promise<PlateauAdviceResult> {
  const brief = buildPlateauBrief(alert, sessions, trainingLoad);
  const messages: AIMessage[] = [
    { role: 'system', content: brief },
    {
      role: 'user',
      content: alert.kind === 'deload' ? DELOAD_USER_PROMPT : PLATEAU_USER_PROMPT,
    },
  ];

  const safeOnDelta = (chunk: string) => {
    if (!signal?.aborted) onDelta(chunk);
  };
  const fullText = await streamAiChat(messages, safeOnDelta, {
    mode: 'debrief',
    signal,
  });

  return {
    text: fullText.trim(),
    prompt: brief,
  };
}

// ----------------------------------------------------------------------------
// Pure Deload Template Builder + Persistence Helper
// ----------------------------------------------------------------------------

/**
 * Pure helper deriving a -30% sets / -15% weight deload `WorkoutTemplate` input
 * from the user's most recent completed strength session. Returns null when no
 * completed strength session with exercises exists.
 */
export function buildDeloadTemplateInput(
  sessions: readonly WorkoutSession[],
  now: Date = new Date()
): Omit<WorkoutTemplate, 'id' | 'createdAt'> | null {
  let source: WorkoutSession | null = null;
  let sourceTs = Number.NEGATIVE_INFINITY;

  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    const hasStrength = (session.exercises ?? []).some(
      (ex) => countsTowardMuscleWork(ex) && (ex.sets?.length ?? 0) > 0
    );
    if (!hasStrength) continue;
    const ts = sessionTimestamp(session);
    if (source === null || ts > sourceTs || (ts === sourceTs && session.date > source.date)) {
      source = session;
      sourceTs = ts;
    }
  }

  if (!source) return null;

  const strengthExercises = source.exercises.filter(
    (ex) => countsTowardMuscleWork(ex) && (ex.sets?.length ?? 0) > 0
  );
  if (strengthExercises.length === 0) return null;

  const muscleGroupSet = new Set<string>();
  const templateExercises: WorkoutTemplateExercise[] = strengthExercises.map((ex, idx) => {
    const workingSets: typeof ex.sets = [];
    const fallbackSets: typeof ex.sets = [];
    for (const s of ex.sets) {
      if (s.isWarmup || s.skipped) continue;
      fallbackSets.push(s);
      if (s.isCompleted) workingSets.push(s);
    }
    const basis = workingSets.length > 0 ? workingSets : fallbackSets;

    const baseSetCount = Math.max(1, basis.length);
    const targetSets = Math.max(1, Math.round(baseSetCount * DELOAD_SET_FACTOR));

    let maxWeight = 0;
    let repsSum = 0;
    let repsCount = 0;
    for (const s of basis) {
      if (Number.isFinite(s.weight) && s.weight > maxWeight) maxWeight = s.weight;
      if (Number.isFinite(s.reps) && s.reps > 0) {
        repsSum += s.reps;
        repsCount += 1;
      }
    }
    const deloadWeight = maxWeight > 0 ? snapDeloadWeight(maxWeight) : null;
    const avgReps = repsCount > 0 ? Math.min(30, Math.max(1, Math.round(repsSum / repsCount))) : 8;

    const name = (ex.exerciseName || ex.name || 'תרגיל').trim();
    const muscle = ex.muscleGroup || ex.targetMuscle || 'Other';
    const resolvedGroup = ex.muscleGroup || muscle;
    const resolvedTarget = ex.targetMuscle || muscle;
    if (resolvedGroup || resolvedTarget) muscleGroupSet.add(resolvedGroup || resolvedTarget);

    return {
      id: generateId('deload-ex'),
      exerciseId: ex.exerciseId || ex.id,
      exerciseName: name,
      name,
      targetMuscle: resolvedTarget,
      muscleGroup: resolvedGroup,
      targetSets,
      targetReps: avgReps,
      targetWeight: deloadWeight,
      restSeconds: ex.restSeconds || ex.targetRestTime || 90,
      order: idx,
      notes: 'דלואד: -30% סטים, -15% משקל, שמירה על טכניקה נקייה (RPE 6 עד 7)',
      sets: Array.from({ length: targetSets }, () => ({
        reps: avgReps,
        weight: deloadWeight ?? 0,
      })),
    };
  });

  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const dateTag = HE_DAY_MONTH_FORMAT.format(safeNow);
  return {
    name: `אימון דלואד (${dateTag})`,
    description:
      'תבנית דלואד אוטומטית מהאימון האחרון: הפחתה של 30% בסטים ו-15% במשקל להפחתת עייפות.',
    exercises: templateExercises,
    updatedAt: safeNow.toISOString(),
    lastUsed: null,
    timesUsed: 0,
    isFavorite: false,
    muscleGroups: Array.from(muscleGroupSet),
  };
}

/**
 * Create and persist a -30% sets / -15% weight deload template derived from
 * the user's most recent completed strength session via `createWorkoutTemplate()`.
 */
export async function createDeloadTemplateFromRecent(
  sessions: readonly WorkoutSession[]
): Promise<WorkoutTemplate> {
  const input = buildDeloadTemplateInput(sessions);
  if (!input) {
    throw new Error('אין אימון כוח אחרון ליצירת תבנית דלואד');
  }
  return createWorkoutTemplate(input);
}
