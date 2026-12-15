// ============================================================================
// Plateau & Deload Detector — pure deterministic strength-stall intelligence
// ============================================================================
// Combines per-exercise e1RM trajectories + RPE effort with systemic training
// load signals (fatigueScore, ACWR, recommendation, concurrent compound drops)
// so both UI surfaces and AI coaching prompts share one offline truth.
// ============================================================================

import type { WorkoutExercise, WorkoutSession } from '../../types';
import { oneRepMax } from '../../utils/workoutMath';
import { countsTowardMuscleWork } from '../analytics/shared';
import type { TrainingLoadResult } from '../trainingLoadService';

export interface StalledExercise {
  exerciseName: string;
  muscleGroup: string;
  status: 'stalled' | 'declining';
  severity: 'medium' | 'high';
  isCompound: boolean;
  sessionCount: number;
  spanDays: number;
  earliestE1RM: number;
  latestE1RM: number;
  e1rmChangePct: number;
  recentAvgRpe: number | null;
  rpeDelta: number | null;
  reason: string;
}

export interface PlateauAlert {
  kind: 'deload' | 'plateau';
  severity: 'medium' | 'high';
  title: string;
  summary: string;
  exerciseName?: string;
  reasons: string[];
}

export interface PlateauDetectionResult {
  stalledExercises: StalledExercise[];
  needsDeload: boolean;
  deloadReasons: string[];
  topAlert: PlateauAlert | null;
}

export interface PlateauDetectorOptions {
  now?: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_PLATEAU_SESSIONS = 4;
const MIN_PLATEAU_SPAN_DAYS = 21;
const STALL_CHANGE_MAX_PCT = 0.5;
const DECLINE_CHANGE_MAX_PCT = -2.0;
const HIGH_RPE_THRESHOLD = 8.5;
const DELOAD_FATIGUE_THRESHOLD = 60;
const DELOAD_ACWR_THRESHOLD = 1.45;
const DELOAD_DECLINING_COMPOUNDS = 2;
const EXERCISE_HISTORY_WINDOW_DAYS = 90;
const MAX_POINTS_PER_EXERCISE = 12;
const INACTIVE_EXERCISE_CUTOFF_DAYS = 45;

const ISOLATION_PATTERNS = [
  'curl',
  'extension',
  'raise',
  'fly',
  'flye',
  'kickback',
  'calf',
  'pushdown',
  'shrug',
  'wrist',
  'abductor',
  'adductor',
  'כפיפת מרפק',
  'כפיפת מוט',
  'כפיפת פטיש',
  'פשיטת מרפק',
  'פשיטת ברכיים',
  'כפיפת ברכיים',
  'הרחקה לצדדים',
  'הרמה לפנים',
  'פרפר',
  'תאומים',
  'קיק-בק',
  'שורש כף היד',
];

const COMPOUND_PATTERNS = [
  'squat',
  'deadlift',
  'rdl',
  'bench',
  'press',
  'row',
  'pull-up',
  'pullup',
  'pull up',
  'chin-up',
  'chinup',
  'chin up',
  'pulldown',
  'dip',
  'lunge',
  'hip thrust',
  'clean',
  'snatch',
  'thruster',
  'good morning',
  'סקוואט',
  'סקווט',
  'דדליפט',
  'דד ליפט',
  'לחיצת חזה',
  'לחיצת כתפיים',
  'לחיצת רגליים',
  'חתירה',
  'מתח',
  'משיכה עליונה',
  'מקבילים',
  'מכרע',
  'היפ תראסט',
  'בוקר טוב',
];

const round1 = (value: number): number => Math.round(value * 10) / 10;

const normalizeExerciseKey = (name: string | null | undefined): string =>
  (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

function parseDateKeyUtcMs(dateKey: string): number {
  const parts = dateKey.slice(0, 10).split('-').map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day)
  ) {
    return Number.NaN;
  }
  return Date.UTC(year, month - 1, day);
}

function calendarDaysDiff(earlierDateKey: string, laterDateKey: string): number {
  const earlierMs = parseDateKeyUtcMs(earlierDateKey);
  const laterMs = parseDateKeyUtcMs(laterDateKey);
  if (!Number.isFinite(earlierMs) || !Number.isFinite(laterMs)) return 0;
  return Math.round((laterMs - earlierMs) / DAY_MS);
}

function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Heuristic classifier for multi-joint compound lifts (Hebrew & English names). */
export function isCompoundLiftName(name: string): boolean {
  const normalized = normalizeExerciseKey(name);
  if (!normalized) return false;
  if (ISOLATION_PATTERNS.some((pattern) => normalized.includes(pattern))) {
    return false;
  }
  return COMPOUND_PATTERNS.some((pattern) => normalized.includes(pattern));
}

interface DayPerformancePoint {
  date: string;
  e1RM: number;
  avgRpe: number | null;
}

interface ExerciseTracker {
  displayName: string;
  muscleGroup: string;
  byDate: Map<string, DayPerformancePoint>;
}

function extractExerciseDayPoint(exercise: WorkoutExercise): {
  e1RM: number;
  avgRpe: number | null;
} | null {
  let best1RM = 0;
  let rpeSum = 0;
  let rpeCount = 0;

  for (const set of exercise.sets) {
    if (!set.isCompleted || set.isWarmup || set.skipped) continue;
    if (set.weight > 0 && set.reps > 0) {
      const est = oneRepMax(set.weight, set.reps);
      if (est > best1RM) best1RM = est;
    }
    if (set.rpe !== null && set.rpe !== undefined && Number.isFinite(set.rpe)) {
      rpeSum += set.rpe;
      rpeCount += 1;
    }
  }

  if (best1RM <= 0) return null;
  return {
    e1RM: best1RM,
    avgRpe: rpeCount > 0 ? round1(rpeSum / rpeCount) : null,
  };
}

function computeRpeDelta(points: readonly DayPerformancePoint[]): number | null {
  const rpes: number[] = [];
  for (const p of points) {
    if (p.avgRpe !== null) rpes.push(p.avgRpe);
  }
  if (rpes.length < 2) return null;
  const mid = Math.floor(rpes.length / 2);
  let olderSum = 0;
  for (let i = 0; i < mid; i++) olderSum += rpes[i]!;
  let recentSum = 0;
  for (let i = mid; i < rpes.length; i++) recentSum += rpes[i]!;
  const olderAvg = olderSum / mid;
  const recentAvg = recentSum / (rpes.length - mid);
  return round1(recentAvg - olderAvg);
}

function formatStalledReason(params: {
  status: 'stalled' | 'declining';
  e1rmChangePct: number;
  sessionCount: number;
  spanDays: number;
  recentAvgRpe: number | null;
}): string {
  const { status, e1rmChangePct, sessionCount, spanDays, recentAvgRpe } = params;
  const highRpe = recentAvgRpe !== null && recentAvgRpe >= HIGH_RPE_THRESHOLD;

  if (status === 'declining') {
    const dropPct = Math.abs(e1rmChangePct);
    return highRpe
      ? `ירידה של ${dropPct}% ב-1RM משוער על פני ${sessionCount} אימונים (${spanDays} ימים) תחת מאמץ גבוה (RPE ${recentAvgRpe.toFixed(1)})`
      : `ירידה של ${dropPct}% ב-1RM משוער על פני ${sessionCount} אימונים (${spanDays} ימים)`;
  }

  const signedPct = `${e1rmChangePct > 0 ? '+' : ''}${e1rmChangePct}%`;
  return highRpe
    ? `ללא התקדמות ב-1RM משוער (${signedPct}) ב-${sessionCount} אימונים (${spanDays} ימים) למרות מאמץ גבוה (RPE ${recentAvgRpe.toFixed(1)})`
    : `עצירה בהתקדמות ב-1RM משוער (${signedPct}) לאורך ${sessionCount} אימונים (${spanDays} ימים)`;
}

/**
 * Pure deterministic detector for exercise-level strength plateaus and systemic
 * deload triggers. Combines per-exercise e1RM + RPE trajectories (>= 4 sessions
 * spanning >= 21 days) with `TrainingLoadResult` fatigue/ACWR signals.
 */
export function detectPlateausAndDeload(
  sessions: readonly WorkoutSession[],
  trainingLoad: TrainingLoadResult,
  options: PlateauDetectorOptions = {}
): PlateauDetectionResult {
  const completed = sessions
    .filter((session) => session.status === 'completed' && Boolean(session.date))
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    );

  const latestCompletedDate = completed[completed.length - 1]?.date.slice(0, 10) ?? null;
  const anchorDateKey = options.now ? formatLocalDateKey(options.now) : latestCompletedDate;

  const trackers = new Map<string, ExerciseTracker>();

  for (const session of completed) {
    const dayKey = session.date.slice(0, 10);
    for (const exercise of session.exercises) {
      if (!countsTowardMuscleWork(exercise)) continue;
      const rawName = (exercise.exerciseName || exercise.name || '').trim();
      const key = normalizeExerciseKey(rawName);
      if (!key) continue;

      const perf = extractExerciseDayPoint(exercise);
      if (!perf) continue;

      let tracker = trackers.get(key);
      if (!tracker) {
        tracker = {
          displayName: rawName,
          muscleGroup: exercise.muscleGroup || exercise.targetMuscle || '',
          byDate: new Map<string, DayPerformancePoint>(),
        };
        trackers.set(key, tracker);
      } else {
        // Keep the latest casing/muscle label seen chronologically.
        tracker.displayName = rawName;
        if (exercise.muscleGroup || exercise.targetMuscle) {
          tracker.muscleGroup = exercise.muscleGroup || exercise.targetMuscle;
        }
      }

      const existing = tracker.byDate.get(dayKey);
      if (!existing || perf.e1RM > existing.e1RM) {
        tracker.byDate.set(dayKey, {
          date: dayKey,
          e1RM: perf.e1RM,
          avgRpe: perf.avgRpe ?? existing?.avgRpe ?? null,
        });
      }
    }
  }

  const stalledExercises: StalledExercise[] = [];

  for (const tracker of trackers.values()) {
    const allPoints = Array.from(tracker.byDate.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    const latestPoint = allPoints[allPoints.length - 1];
    if (!latestPoint) continue;

    if (
      anchorDateKey &&
      calendarDaysDiff(latestPoint.date, anchorDateKey) > INACTIVE_EXERCISE_CUTOFF_DAYS
    ) {
      continue;
    }

    const recentPoints = allPoints
      .filter(
        (point) => calendarDaysDiff(point.date, latestPoint.date) <= EXERCISE_HISTORY_WINDOW_DAYS
      )
      .slice(-MAX_POINTS_PER_EXERCISE);

    if (recentPoints.length < MIN_PLATEAU_SESSIONS) continue;

    const earliestPoint = recentPoints[0]!;
    const spanDays = calendarDaysDiff(earliestPoint.date, latestPoint.date);
    if (spanDays < MIN_PLATEAU_SPAN_DAYS) continue;
    if (earliestPoint.e1RM <= 0) continue;

    const e1rmChangePct = round1(
      ((latestPoint.e1RM - earliestPoint.e1RM) / earliestPoint.e1RM) * 100
    );
    let recentRpeSum = 0;
    let recentRpeCount = 0;
    const rpeStart = Math.max(0, recentPoints.length - 3);
    for (let i = rpeStart; i < recentPoints.length; i++) {
      const rpe = recentPoints[i]!.avgRpe;
      if (rpe !== null) {
        recentRpeSum += rpe;
        recentRpeCount++;
      }
    }
    const recentAvgRpe = recentRpeCount > 0 ? round1(recentRpeSum / recentRpeCount) : null;
    const rpeDelta = computeRpeDelta(recentPoints);

    const isHighRpe = recentAvgRpe !== null && recentAvgRpe >= HIGH_RPE_THRESHOLD;
    const isDeclining = e1rmChangePct <= DECLINE_CHANGE_MAX_PCT || (e1rmChangePct < 0 && isHighRpe);
    const isStalled = !isDeclining && e1rmChangePct <= STALL_CHANGE_MAX_PCT;

    if (!isDeclining && !isStalled) continue;

    const status: StalledExercise['status'] = isDeclining ? 'declining' : 'stalled';
    const severity: StalledExercise['severity'] =
      isDeclining || isHighRpe || (rpeDelta !== null && rpeDelta >= 0.5 && (recentAvgRpe ?? 0) >= 8)
        ? 'high'
        : 'medium';
    const isCompound = isCompoundLiftName(tracker.displayName);

    stalledExercises.push({
      exerciseName: tracker.displayName,
      muscleGroup: tracker.muscleGroup,
      status,
      severity,
      isCompound,
      sessionCount: recentPoints.length,
      spanDays,
      earliestE1RM: earliestPoint.e1RM,
      latestE1RM: latestPoint.e1RM,
      e1rmChangePct,
      recentAvgRpe,
      rpeDelta,
      reason: formatStalledReason({
        status,
        e1rmChangePct,
        sessionCount: recentPoints.length,
        spanDays,
        recentAvgRpe,
      }),
    });
  }

  stalledExercises.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'declining' ? -1 : 1;
    if (a.severity !== b.severity) return a.severity === 'high' ? -1 : 1;
    if (a.isCompound !== b.isCompound) return a.isCompound ? -1 : 1;
    if (b.sessionCount !== a.sessionCount) return b.sessionCount - a.sessionCount;
    return a.e1rmChangePct - b.e1rmChangePct;
  });

  const deloadReasons: string[] = [];

  if (trainingLoad.recommendation === 'rest') {
    deloadReasons.push('המוכנות נמוכה מאוד והעומס המצטבר מחייב מנוחה או שבוע דלואד');
  } else if (trainingLoad.recommendation === 'deload') {
    deloadReasons.push('מדד העומס וההתאוששות ממליץ על שבוע דלואד להפחתת עייפות');
  }

  if (trainingLoad.fatigueScore >= DELOAD_FATIGUE_THRESHOLD) {
    deloadReasons.push(`ציון עייפות גבוה (${trainingLoad.fatigueScore}/100) מצביע על עומס מצטבר`);
  }

  if (trainingLoad.acuteChronicRatio > DELOAD_ACWR_THRESHOLD) {
    deloadReasons.push(
      `קפיצה חדה בעומס השבועי (יחס ACWR של ${trainingLoad.acuteChronicRatio}, מעל ${DELOAD_ACWR_THRESHOLD})`
    );
  }

  const decliningCompounds = stalledExercises.filter(
    (item) => item.status === 'declining' && item.isCompound
  );
  if (decliningCompounds.length >= DELOAD_DECLINING_COMPOUNDS) {
    deloadReasons.push(
      `ירידה בביצועים ב-${decliningCompounds.length} תרגילי בסיס במקביל — סימן לעייפות מערכתית`
    );
  }

  const needsDeload = deloadReasons.length > 0;
  let topAlert: PlateauAlert | null = null;

  if (needsDeload) {
    topAlert = {
      kind: 'deload',
      severity: 'high',
      title:
        trainingLoad.recommendation === 'rest' ? 'נדרשת מנוחה והורדת עומס' : 'מומלץ שבוע דלואד',
      summary: deloadReasons[0] ?? 'עומס מצטבר גבוה — מומלץ להוריד עומס השבוע.',
      reasons: deloadReasons,
    };
  } else if (stalledExercises.length > 0) {
    const top = stalledExercises[0]!;
    topAlert = {
      kind: 'plateau',
      severity: top.severity,
      title:
        top.status === 'declining'
          ? `ירידה בביצועים ב-${top.exerciseName}`
          : `תקיעה מתמשכת ב-${top.exerciseName}`,
      summary: top.reason,
      exerciseName: top.exerciseName,
      reasons: [top.reason],
    };
  }

  return {
    stalledExercises,
    needsDeload,
    deloadReasons,
    topAlert,
  };
}
