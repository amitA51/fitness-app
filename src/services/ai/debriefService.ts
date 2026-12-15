// ============================================================================
// AI Debrief Service — Post-Workout Strength Debrief & Weekly Performance Debrief
// ============================================================================
// Builds compact deterministic briefs (<2,500 chars) grounded in real session
// metrics, training load, PRs, and plateau detection, streams via ai-chat
// mode 'debrief', and caches results in sessionStorage under prefixes
// registered in userScopedLocalData.ts (`workout_debrief_v1:` / `weekly_debrief_v1:`).

import { translateMuscle } from '../../constants/muscleNames';
import {
  progressAnswer,
  strengthSnapshot,
  summarizeWeeklyVolume,
} from '../../pages/progress/progressMetrics';
import type { WorkoutExercise, WorkoutSession } from '../../types';
import { completedSetsVolume, oneRepMax } from '../../utils/workoutMath';
import { countsTowardMuscleWork } from '../analytics/shared';
import type { RecoveryLog } from '../bodyStatsService';
import { checksDuring, reviewChecks, reviewLines } from '../formCheck/workoutReview';
import {
  type PlateauDetectionResult,
  detectPlateausAndDeload,
} from '../intelligence/plateauDetector';
import { type TrainingLoadResult, calculateTrainingLoad } from '../trainingLoadService';
import { describeCardioForPrompt } from './cardioContext';
import { fitContext } from './config';
import { buildContext } from './contextBuilder';
import { type AIMessage, streamAiChat } from './core';

export const WORKOUT_DEBRIEF_CACHE_PREFIX = 'workout_debrief_v1:';
export const WEEKLY_DEBRIEF_CACHE_PREFIX = 'weekly_debrief_v1:';

const BRIEF_MAX_CHARS = 2400;
const EN_INT_FORMAT = new Intl.NumberFormat('en-US');

export interface CachedDebrief {
  text: string;
  /** Compact brief sent to the model (passed to AiAnswerFooter for reporting). */
  prompt: string;
  createdAt: string;
}

export interface WorkoutDebriefOptions {
  prNames?: readonly string[];
  /**
   * What the camera measured during the workout, one line per exercise
   * (formCheck/workoutReview). Read from the device when omitted.
   */
  cameraLines?: readonly string[];
}

/**
 * Lines of the camera review saved on this device during `session`. The
 * exercise name is the only typed text in them, so only it is sanitized (the
 * rest is our own wording and numbers, whose "·" and "—" sanitize would strip).
 */
export function cameraLinesFor(session: Pick<WorkoutSession, 'startTime' | 'endTime'>): string[] {
  const reviews = reviewChecks(checksDuring(session.startTime, session.endTime));
  return reviewLines(reviews.map((r) => ({ ...r, exercise: sanitize(r.exercise, 40) })));
}

export interface WeeklyDebriefOptions {
  recoveryLogs?: RecoveryLog[];
  trainingLoad?: TrainingLoadResult | null;
  weekKey?: string;
  now?: Date;
}

const sanitize = (input: string | null | undefined, max = 56): string =>
  (input ?? '')
    .replace(/[\r\n\t]/g, ' ')
    .replace(/[^\p{L}\p{N}\p{Zs}\-_'"״׳()./%]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

const normalizeKey = (name: string | null | undefined): string =>
  (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

const round1 = (value: number): number => Math.round(value * 10) / 10;

// ----------------------------------------------------------------------------
// Cache keys & sessionStorage persistence
// ----------------------------------------------------------------------------

export interface WorkoutDebriefCacheKeyInput {
  id: string;
  updatedAt?: string | null;
  endTime?: string | null;
}

export function workoutDebriefCacheKey(session: WorkoutDebriefCacheKeyInput): string {
  return `${WORKOUT_DEBRIEF_CACHE_PREFIX}${session.id}:${session.updatedAt ?? session.endTime ?? ''}`;
}

export function getIsoWeekKey(date: Date = new Date()): string {
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const utc = new Date(Date.UTC(safeDate.getFullYear(), safeDate.getMonth(), safeDate.getDate()));
  const dayNum = utc.getUTCDay() || 7; // Monday = 1 .. Sunday = 7
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum); // Nearest Thursday determines ISO week-year
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function weeklyDebriefCacheKey(weekKey: string): string {
  return `${WEEKLY_DEBRIEF_CACHE_PREFIX}${weekKey}`;
}

function readCachedEntry(key: string): CachedDebrief | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsedUnknown: unknown = JSON.parse(raw);
    if (!parsedUnknown || typeof parsedUnknown !== 'object' || Array.isArray(parsedUnknown)) {
      return null;
    }
    const parsed = parsedUnknown as Partial<CachedDebrief>;
    if (typeof parsed.text === 'string' && parsed.text.trim().length > 0) {
      return {
        text: parsed.text,
        prompt: typeof parsed.prompt === 'string' ? parsed.prompt : '',
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedEntry(key: string, entry: CachedDebrief): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // Storage full or unavailable in private mode — skip caching silently.
  }
}

function removeCachedEntry(key: string): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Ignore storage failures.
  }
}

export function getCachedWorkoutDebrief(
  session: WorkoutDebriefCacheKeyInput
): CachedDebrief | null {
  return readCachedEntry(workoutDebriefCacheKey(session));
}

export function clearCachedWorkoutDebrief(session: WorkoutDebriefCacheKeyInput): void {
  removeCachedEntry(workoutDebriefCacheKey(session));
}

export function getCachedWeeklyDebrief(weekKey: string = getIsoWeekKey()): CachedDebrief | null {
  return readCachedEntry(weeklyDebriefCacheKey(weekKey));
}

export function clearCachedWeeklyDebrief(weekKey: string = getIsoWeekKey()): void {
  removeCachedEntry(weeklyDebriefCacheKey(weekKey));
}

// ----------------------------------------------------------------------------
// Deterministic Brief Builders (<2,500 chars)
// ----------------------------------------------------------------------------

interface ExerciseSummary {
  name: string;
  muscleHe: string;
  muscleKey: string;
  workingSets: number;
  volume: number;
  topWeight: number;
  topReps: number;
  best1RM: number;
  avgRpe: number | null;
  highRpeSets: number;
  failureSets: number;
  painSets: number;
}

function summarizeExercise(exercise: WorkoutExercise): ExerciseSummary {
  let workingSetsCount = 0;
  let topWeight = 0;
  let topReps = 0;
  let best1RM = 0;
  let rpeSum = 0;
  let rpeCount = 0;
  let highRpeSets = 0;
  let failureSets = 0;
  let painSets = 0;

  for (const set of exercise.sets ?? []) {
    if (!set.isCompleted || set.isWarmup || set.skipped) continue;
    workingSetsCount += 1;
    if (set.weight > 0 && set.reps > 0) {
      const est = oneRepMax(set.weight, set.reps);
      if (est > best1RM) {
        best1RM = est;
        topWeight = set.weight;
        topReps = set.reps;
      }
    }
    if (typeof set.rpe === 'number' && Number.isFinite(set.rpe)) {
      rpeSum += set.rpe;
      rpeCount += 1;
      if (set.rpe >= 9) highRpeSets += 1;
    }
    if (set.isFailure || set.rpeTag === 'near-failure') failureSets += 1;
    if (set.rpeTag === 'pain') painSets += 1;
  }

  const muscleKey = exercise.muscleGroup || exercise.targetMuscle || '';
  return {
    name: sanitize(exercise.exerciseName || exercise.name || 'תרגיל'),
    muscleHe: translateMuscle(muscleKey),
    muscleKey,
    workingSets: workingSetsCount,
    volume: completedSetsVolume(exercise.sets),
    topWeight,
    topReps,
    best1RM,
    avgRpe: rpeCount > 0 ? round1(rpeSum / rpeCount) : null,
    highRpeSets,
    failureSets,
    painSets,
  };
}

function calcSessionWorkingVolume(session: WorkoutSession): number {
  const fromSets = (session.exercises ?? []).reduce(
    (sum, ex) => sum + completedSetsVolume(ex.sets),
    0
  );
  if (fromSets > 0) return fromSets;
  return Number.isFinite(session.totalVolume) ? session.totalVolume : 0;
}

/**
 * Build a compact (<2,500 chars) deterministic Hebrew brief of a completed
 * strength session for `mode: 'debrief'`.
 */
export function buildWorkoutDebriefBrief(
  session: WorkoutSession,
  previousSession?: WorkoutSession | null,
  trainingLoad?: TrainingLoadResult | null,
  options?: WorkoutDebriefOptions
): string {
  const summaries: ExerciseSummary[] = [];
  let totalWorkingSets = 0;
  let rpeSum = 0;
  let rpeCount = 0;
  const painExercises: ExerciseSummary[] = [];
  const hardExercises: ExerciseSummary[] = [];

  for (const ex of session.exercises ?? []) {
    if (!countsTowardMuscleWork(ex) && (ex.sets?.length ?? 0) === 0) continue;
    const summary = summarizeExercise(ex);
    if (summary.workingSets === 0) continue;
    summaries.push(summary);
    totalWorkingSets += summary.workingSets;
    if (summary.avgRpe !== null) {
      rpeSum += summary.avgRpe;
      rpeCount += 1;
    }
    if (summary.painSets > 0) painExercises.push(summary);
    if (summary.highRpeSets > 0 || summary.failureSets > 0) hardExercises.push(summary);
  }

  const prevByName = new Map<string, ExerciseSummary>();
  if (previousSession) {
    for (const ex of previousSession.exercises ?? []) {
      const s = summarizeExercise(ex);
      if (s.workingSets > 0) {
        prevByName.set(normalizeKey(ex.exerciseName || ex.name), s);
      }
    }
  }

  const totalVolume = calcSessionWorkingVolume(session);
  const durationMin = session.duration > 0 ? Math.round(session.duration / 60) : 0;
  const sessionAvgRpe = rpeCount > 0 ? round1(rpeSum / rpeCount) : null;

  const lines: string[] = ['--- נתוני האימון שהסתיים (חישוב מתמטי) ---'];
  const headerParts = [
    `תאריך: ${session.date || (session.startTime ?? '').slice(0, 10)}`,
    durationMin > 0 ? `משך: ${durationMin} דק׳` : null,
    `תרגילים: ${summaries.length}`,
    `סטים עובדים: ${totalWorkingSets}`,
    `נפח כולל: ${EN_INT_FORMAT.format(Math.round(totalVolume))} ק״ג`,
    sessionAvgRpe !== null ? `RPE ממוצע: ${sessionAvgRpe}` : null,
    session.rating ? `דירוג מתאמן: ${session.rating}/5` : null,
  ].filter(Boolean);
  lines.push(headerParts.join(' | '));

  if (previousSession) {
    const prevVolume = calcSessionWorkingVolume(previousSession);
    if (prevVolume > 0) {
      const deltaPct = Math.round(((totalVolume - prevVolume) / prevVolume) * 100);
      const sign = deltaPct > 0 ? '+' : '';
      lines.push(
        `השוואה לאימון הקודם (${previousSession.date}): שינוי נפח ${sign}${deltaPct}% (${Math.round(totalVolume)} מול ${Math.round(prevVolume)} ק״ג).`
      );
    }
  }

  // PRs — explicit list if passed, plus any lift beating the matched previous session e1RM.
  const prList: string[] = [];
  if (options?.prNames && options.prNames.length > 0) {
    for (const name of options.prNames) {
      const clean = sanitize(name);
      if (clean) prList.push(clean);
    }
  } else if (previousSession) {
    for (const s of summaries) {
      const prev = prevByName.get(normalizeKey(s.name));
      if (prev && prev.best1RM > 0 && s.best1RM > prev.best1RM) {
        prList.push(`${s.name} (1RM ${prev.best1RM} -> ${s.best1RM} ק״ג)`);
      }
    }
  }
  if (prList.length > 0) {
    lines.push(`שיאים/שיפורים בולטים: ${prList.slice(0, 5).join(', ')}.`);
  }

  // Per-exercise breakdown (capped at 10 exercises for budget tightness).
  if (summaries.length > 0) {
    lines.push('פירוט תרגילים:');
    for (const s of summaries.slice(0, 10)) {
      const prev = prevByName.get(normalizeKey(s.name));
      const parts = [`• ${s.name} (${s.muscleHe}): ${s.workingSets} סטים`];
      if (s.topWeight > 0 && s.topReps > 0) {
        parts.push(`סט שיא ${s.topWeight} ק״ג × ${s.topReps} (1RM=${s.best1RM})`);
      }
      if (s.avgRpe !== null) parts.push(`RPE ${s.avgRpe}`);
      if (prev && prev.best1RM > 0) {
        const diff = round1(s.best1RM - prev.best1RM);
        if (Math.abs(diff) >= 0.5) {
          parts.push(`מול קודם ${diff > 0 ? '+' : ''}${diff} ק״ג 1RM`);
        }
      }
      lines.push(parts.join(' | '));
    }
  }

  // Camera form check: measured reps and technique, when the trainee filmed.
  const camera = options?.cameraLines ?? [];
  if (camera.length > 0) {
    lines.push('בדיקת מצלמה (נמדד בזמן האימון):');
    for (const line of camera.slice(0, 8)) lines.push(line.replace(/\s+/g, ' ').slice(0, 260));
  }

  // High-RPE / failure / pain flags
  if (painExercises.length > 0) {
    lines.push(
      `התראת כאב שדווחה בסטים: ${painExercises.map((s) => `${s.name} (${s.painSets} סטים)`).join(', ')}.`
    );
  }
  if (hardExercises.length > 0) {
    lines.push(
      `סטים בעצימות גבוהה מאוד (RPE 9+ / כשל): ${hardExercises
        .slice(0, 5)
        .map((s) => s.name)
        .join(', ')}.`
    );
  }

  // Worked muscles fatigue & readiness from trainingLoad
  if (trainingLoad) {
    const workedKeys = new Set(summaries.map((s) => s.muscleKey.toLowerCase()).filter(Boolean));
    const relevantMuscles = trainingLoad.muscles.filter(
      (m) => workedKeys.has(m.muscle.toLowerCase()) || m.status === 'fatigued' || m.isTight
    );
    lines.push(
      `מוכנות ועומס כללי: מוכנות ${trainingLoad.readinessScore}/100 | עייפות ${trainingLoad.fatigueScore}/100 | המלצת עומס: ${trainingLoad.recommendation}.`
    );
    if (relevantMuscles.length > 0) {
      lines.push(
        `עייפות שרירים שעבדו: ${relevantMuscles
          .slice(0, 6)
          .map(
            (m) =>
              `${translateMuscle(m.muscle)} (${m.status}, מוכנות ${m.recoveryScore}/100${m.isTight ? ', תפוס' : ''})`
          )
          .join(' · ')}.`
      );
    }
  }

  if (session.notes?.trim()) {
    lines.push(`הערת מתאמן: ${sanitize(session.notes, 120)}`);
  }

  return fitContext(lines.join('\n'), BRIEF_MAX_CHARS);
}

/**
 * Build a compact (<2,500 chars) deterministic Hebrew weekly brief synthesizing
 * `buildContext()`, `calculateTrainingLoad()`, `summarizeWeeklyVolume()`,
 * `progressAnswer()`, and `detectPlateausAndDeload()`.
 */
export function buildWeeklyDebriefBrief(
  sessions: WorkoutSession[],
  options?: WeeklyDebriefOptions
): string {
  const now = options?.now ?? new Date();
  const recoveryLogs = options?.recoveryLogs ?? [];
  const trainingLoad =
    options?.trainingLoad ?? calculateTrainingLoad(sessions, recoveryLogs, { now });
  const context = buildContext(sessions, recoveryLogs, undefined, { now });
  const completed = sessions.filter((s) => s.status === 'completed');
  const weekly = summarizeWeeklyVolume(completed, now.getTime());
  const snapshot = strengthSnapshot(completed, 4, now);
  const answer = progressAnswer(snapshot);
  const plateauResult: PlateauDetectionResult = detectPlateausAndDeload(sessions, trainingLoad, {
    now,
  });
  const weekKey = options?.weekKey ?? getIsoWeekKey(now);

  const lines: string[] = [`--- סיכום שבועי (${weekKey}, חישוב מתמטי) ---`];

  const volChange =
    weekly.changePct !== null
      ? `${weekly.changePct > 0 ? '+' : ''}${weekly.changePct}%`
      : 'אין השוואה';
  lines.push(
    `השבוע: ${weekly.count} אימונים (שבוע קודם: ${weekly.prevCount}) | נפח: ${Math.round(weekly.volume)} ק״ג (${volChange}) | זמן אימון: ${weekly.timeMin} דק׳ | רצף: ${context.streakDays} ימים.`
  );

  lines.push(
    `עומס ומוכנות: מוכנות ${trainingLoad.readinessScore}/100 (${trainingLoad.readinessLabel}) | עייפות ${trainingLoad.fatigueScore}/100 | ACWR ${trainingLoad.acuteChronicRatio} | RPE ממוצע: ${trainingLoad.averageRPE ?? 'לא דווח'} | המלצה: ${trainingLoad.recommendation} | גורם מגביל: ${trainingLoad.primaryConstraint}.`
  );

  if (trainingLoad.hasRecoveryData && trainingLoad.recoveryScore !== null) {
    lines.push(`ציון התאוששות אחרון: ${trainingLoad.recoveryScore}/100.`);
  }

  if (answer) {
    if (answer.kind === 'progressing') {
      lines.push(
        `מגמת כוח (4 שבועות): התקדמות — ${sanitize(answer.exerciseName)} עלה ב-+${answer.deltaKg} ק״ג 1RM.`
      );
    } else {
      lines.push(
        `מגמת כוח (4 שבועות): עצירה ב-${sanitize(answer.exerciseName)} (${answer.deltaKg} ק״ג 1RM מול 4 שבועות קודמים).`
      );
    }
  }

  if (context.topExercises && context.topExercises.length > 0) {
    lines.push('תרגילים מובילים:');
    for (const ex of context.topExercises.slice(0, 5)) {
      const pctStr =
        ex.progressPercent !== null
          ? `${ex.progressPercent > 0 ? '+' : ''}${ex.progressPercent}%`
          : 'חדש';
      lines.push(
        `• ${sanitize(ex.exerciseName)}: 1RM=${ex.currentEst1RM} ק״ג | אחרון ${ex.lastWeight}×${ex.lastReps} | שינוי ${pctStr}`
      );
    }
  }

  if (plateauResult.needsDeload) {
    lines.push(`התראת דלואד: ${plateauResult.deloadReasons.slice(0, 2).join(' ; ')}.`);
  }
  if (plateauResult.stalledExercises.length > 0) {
    lines.push(
      `תרגילים תקועים/בירידה: ${plateauResult.stalledExercises
        .slice(0, 3)
        .map((e) => `${sanitize(e.exerciseName)} (${e.e1rmChangePct}% ב-${e.sessionCount} אימונים)`)
        .join(', ')}.`
    );
  }

  const fatigued: string[] = [];
  for (const m of context.muscleRecovery) {
    if (m.status === 'fatigued') {
      fatigued.push(translateMuscle(m.muscle));
      if (fatigued.length >= 4) break;
    }
  }
  const neglected = context.neglectedMuscles.slice(0, 4).map(translateMuscle);
  if (fatigued.length > 0) lines.push(`שרירים עייפים: ${fatigued.join(', ')}.`);
  if (neglected.length > 0) lines.push(`שרירים מוזנחים השבוע: ${neglected.join(', ')}.`);

  const cardioBlock = describeCardioForPrompt(context.cardio);
  if (cardioBlock) {
    lines.push(cardioBlock);
  }

  return fitContext(lines.join('\n'), BRIEF_MAX_CHARS);
}

// ----------------------------------------------------------------------------
// Streaming Debrief Functions
// ----------------------------------------------------------------------------

const WORKOUT_DEBRIEF_USER_PROMPT = [
  'נתחו את האימון שהסתיים ב-3 חלקים קצרים וחדים עם הכותרות הבאות בדיוק (בשורה נפרדת לכל כותרת):',
  'מה עבד מעולה',
  'נקודת תשומת לב',
  'יעד לאימון הבא',
  'כתבו 1 עד 2 משפטים קצרים בכל חלק, בגוף שני רבים, עם יעד מספרי קונקרטי (ק״ג או חזרות) המבוסס רק על הנתונים שסופקו. בלי הקדמות ובלי אימוג׳ים.',
].join('\n');

/** Added when the camera filmed: technique feedback, from its numbers only. */
const CAMERA_DEBRIEF_PROMPT =
  'יש גם נתוני בדיקת מצלמה: שלבו בחלקים הרלוונטיים הערה אחת על הטכניקה (מה היה טוב ומה לתקן) לפי המספרים שלה בלבד, בלי להמציא.';

const WEEKLY_DEBRIEF_USER_PROMPT = [
  'סכמו את שבוע האימונים ב-5 נקודות קצרות וחדות בעברית (גוף שני רבים, בלי הקדמות ובלי אימוג׳ים):',
  '- 2 הישגים או מגמות חיוביות מהנתונים',
  '- 1 עד 2 נקודות תשומת לב (עייפות, פלאטו, שרירים מוזנחים או עומס)',
  '- מיקוד מעשי וברור אחד לשבוע הבא (כולל המלצת דלואד אם זוהתה)',
  'התבססו אך ורק על המספרים שסופקו.',
].join('\n');

/**
 * Stream a post-workout AI strength debrief into 3 concise Hebrew sections
 * and cache the finished result in sessionStorage under `workout_debrief_v1:...`.
 */
export async function streamWorkoutDebrief(
  session: WorkoutSession,
  previousSession: WorkoutSession | null | undefined,
  trainingLoad: TrainingLoadResult | null | undefined,
  onDelta: (chunk: string) => void,
  signal?: AbortSignal,
  options?: WorkoutDebriefOptions
): Promise<CachedDebrief> {
  const cameraLines = options?.cameraLines ?? cameraLinesFor(session);
  const brief = buildWorkoutDebriefBrief(session, previousSession, trainingLoad, {
    ...options,
    cameraLines,
  });
  const ask =
    cameraLines.length > 0
      ? `${WORKOUT_DEBRIEF_USER_PROMPT}\n${CAMERA_DEBRIEF_PROMPT}`
      : WORKOUT_DEBRIEF_USER_PROMPT;
  const messages: AIMessage[] = [
    { role: 'system', content: brief },
    { role: 'user', content: ask },
  ];

  const safeOnDelta = (chunk: string) => {
    if (!signal?.aborted) onDelta(chunk);
  };
  const fullText = await streamAiChat(messages, safeOnDelta, {
    mode: 'debrief',
    signal,
  });

  const entry: CachedDebrief = {
    text: fullText.trim(),
    prompt: brief,
    createdAt: new Date().toISOString(),
  };

  if (entry.text && !signal?.aborted) {
    writeCachedEntry(workoutDebriefCacheKey(session), entry);
  }

  return entry;
}

/**
 * Stream a weekly AI performance debrief and cache it per ISO week in
 * sessionStorage under `weekly_debrief_v1:${weekKey}`.
 */
export async function streamWeeklyDebrief(
  sessions: WorkoutSession[],
  onDelta: (chunk: string) => void,
  signal?: AbortSignal,
  options?: WeeklyDebriefOptions
): Promise<CachedDebrief> {
  const now = options?.now ?? new Date();
  const weekKey = options?.weekKey ?? getIsoWeekKey(now);
  const brief = buildWeeklyDebriefBrief(sessions, { ...options, weekKey, now });
  const messages: AIMessage[] = [
    { role: 'system', content: brief },
    { role: 'user', content: WEEKLY_DEBRIEF_USER_PROMPT },
  ];

  const safeOnDelta = (chunk: string) => {
    if (!signal?.aborted) onDelta(chunk);
  };
  const fullText = await streamAiChat(messages, safeOnDelta, {
    mode: 'debrief',
    signal,
  });

  const entry: CachedDebrief = {
    text: fullText.trim(),
    prompt: brief,
    createdAt: new Date().toISOString(),
  };

  if (entry.text && !signal?.aborted) {
    writeCachedEntry(weeklyDebriefCacheKey(weekKey), entry);
  }

  return entry;
}
