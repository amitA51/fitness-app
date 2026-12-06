// ============================================================================
// SPARKOS FITNESS - per-exercise AI Q&A (ExerciseTutorial)
// Grounds the question in the user's own numbers and sends it through the
// provider in ./ai/core.
// ============================================================================

import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../types';
import { oneRepMax } from '../utils/workoutMath';
import { type ChatMessage, getAIProvider } from './ai/core';
import type { RecoveryLog } from './bodyStatsService';
import { type ExerciseProgressionData, calculateProgression } from './progressionService';
import {
  type MuscleRecoveryState,
  calculateTrainingLoad,
  mapTightAreaToMuscleGroup,
} from './trainingLoadService';

const MAX_GROUNDING_CHARS = 900;
const MAX_SYSTEM_PROMPT_CHARS = 3850;

const normalizeExerciseName = (name: string | null | undefined): string =>
  (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** Sanitize user-provided text before embedding in prompts. */
export function sanitizeForPrompt(input: string, maxLength = 100): string {
  return input
    .replace(/[\r\n\t]/g, ' ')
    .replace(/[^\p{L}\p{N}\p{Zs}\-_'"().,:;|·/%+״׳?!]/gu, '')
    .slice(0, maxLength)
    .trim();
}

export interface ExerciseGroundingOptions {
  recoveryLogs?: RecoveryLog[];
  equipment?: string | null;
  now?: Date;
}

interface MatchedExerciseSession {
  session: WorkoutSession;
  exercise: WorkoutExercise;
  workingSets: WorkoutSet[];
}

const MUSCLE_STATUS_HE: Record<MuscleRecoveryState['status'], string> = {
  fresh: 'רענן',
  trained: 'אומן לאחרונה',
  fatigued: 'עייף',
  neglected: 'לא אומן מעל שבוע',
};

function formatProgressionVerdict(data: ExerciseProgressionData): string {
  const topReason = data.reasons[0]?.short ?? data.reasons[0]?.message ?? '';
  let action: string;

  switch (data.recommendation) {
    case 'INCREASE_WEIGHT':
      action = `להעלות משקל ל-${data.suggestedWeight} ק״ג`;
      break;
    case 'INCREASE_REPS':
      action =
        data.suggestedReps !== null
          ? `להעלות ל-${data.suggestedReps} חזרות`
          : 'להוסיף חזרות באותו משקל';
      break;
    case 'DECREASE_WEIGHT':
      action =
        data.suggestedWeight > 0 ? `להוריד משקל ל-${data.suggestedWeight} ק״ג` : 'להפחית עומס';
      break;
    case 'DELOAD':
      action =
        data.suggestedWeight > 0 ? `דלואד ל-${data.suggestedWeight} ק״ג` : 'דלואד והורדת עומס';
      break;
    default:
      action =
        data.currentWeight > 0 ? `לשמור על ${data.currentWeight} ק״ג` : 'להישאר בעומס הנוכחי';
      break;
  }

  return topReason ? `${action} (${topReason})` : action;
}

function findMuscleState(
  muscleKey: string,
  muscles: readonly MuscleRecoveryState[]
): MuscleRecoveryState | null {
  const trimmed = muscleKey.trim();
  if (!trimmed) return null;
  const canonical = mapTightAreaToMuscleGroup(trimmed);
  return (
    muscles.find(
      (m) =>
        m.muscle.toLowerCase() === trimmed.toLowerCase() ||
        mapTightAreaToMuscleGroup(m.muscle) === canonical
    ) ?? null
  );
}

/**
 * Build a deterministic grounding brief for an exercise from the user's history:
 * normalized name match, last 3 sessions' working sets and RPE, `rpeTag === 'pain'`
 * flags, `calculateProgression()` verdict, and muscle recovery status.
 * Feeding these REAL numbers to the model — with an explicit "don't invent numbers"
 * instruction — keeps per-exercise Q&A grounded instead of hallucinated (AW-2).
 */
export function buildExerciseGrounding(
  exerciseName: string,
  sessions: WorkoutSession[],
  options: ExerciseGroundingOptions = {}
): string | undefined {
  const targetKey = normalizeExerciseName(exerciseName);
  if (!targetKey) return undefined;

  const completed = sessions
    .filter((s) => s.status === 'completed')
    .sort(
      (a, b) =>
        new Date(b.startTime).getTime() - new Date(a.startTime).getTime() ||
        b.date.localeCompare(a.date)
    );

  const matches: MatchedExerciseSession[] = [];

  for (const session of completed) {
    for (const exercise of session.exercises) {
      const candidateKey = normalizeExerciseName(exercise.exerciseName || exercise.name);
      if (candidateKey !== targetKey) continue;

      const workingSets = exercise.sets.filter(
        (set) =>
          set.isCompleted && !set.isWarmup && !set.skipped && (set.weight > 0 || set.reps > 0)
      );
      if (workingSets.length === 0) continue;

      matches.push({ session, exercise, workingSets });
      break;
    }
  }

  if (matches.length === 0) return undefined;

  const recentMatches = matches.slice(0, 3);
  const latest = recentMatches[0]!;

  // Best set & estimated 1RM from the most recent session
  let bestWeight = 0;
  let bestReps = 0;
  let best1RM = 0;
  for (const set of latest.workingSets) {
    if (set.weight > 0 && set.reps > 0) {
      const est = oneRepMax(set.weight, set.reps);
      if (est > best1RM) {
        best1RM = est;
        bestWeight = set.weight;
        bestReps = set.reps;
      }
    }
  }

  const parts: string[] = [];
  if (best1RM > 0) {
    parts.push(`אחרון: ${bestWeight} ק״ג x ${bestReps} · 1RM משוער ${best1RM} ק״ג`);
  } else {
    const topReps = Math.max(...latest.workingSets.map((s) => s.reps));
    parts.push(`אחרון: ${topReps} חזרות (משקל גוף)`);
  }

  // Last 3 sessions' sets, RPE, and pain markers
  const painDates: string[] = [];
  let painSetCount = 0;
  const sessionSummaries: string[] = [];

  for (const match of recentMatches) {
    const dateKey = match.session.date.slice(0, 10);
    const setsText = match.workingSets
      .slice(0, 5)
      .map((s) => (s.weight > 0 ? `${s.weight}x${s.reps}` : `${s.reps} חז׳`))
      .join(', ');
    const rpes = match.workingSets
      .map((s) => s.rpe)
      .filter((rpe): rpe is number => rpe !== null && rpe !== undefined && Number.isFinite(rpe));
    const avgRpe =
      rpes.length > 0
        ? Math.round((rpes.reduce((sum, r) => sum + r, 0) / rpes.length) * 10) / 10
        : null;
    const sessionPainSets = match.workingSets.filter((s) => s.rpeTag === 'pain');
    if (sessionPainSets.length > 0) {
      painSetCount += sessionPainSets.length;
      if (!painDates.includes(dateKey)) painDates.push(dateKey);
    }

    const rpeSuffix = avgRpe !== null ? ` (RPE ${avgRpe})` : '';
    const painSuffix = sessionPainSets.length > 0 ? ' (כאב)' : '';
    sessionSummaries.push(`${dateKey}: ${setsText}${rpeSuffix}${painSuffix}`);
  }

  parts.push(`אימונים אחרונים: ${sessionSummaries.join('; ')}`);

  if (painSetCount > 0) {
    parts.push(`אזהרת כאב: דווח כאב ב-${painSetCount} סטים (${painDates.join(', ')})`);
  }

  // Training load & muscle recovery
  const trainingLoad = calculateTrainingLoad(sessions, options.recoveryLogs ?? [], {
    now: options.now,
  });

  // Progression verdict
  const totalReps = latest.workingSets.reduce((sum, s) => sum + s.reps, 0);
  const avgReps = Math.max(1, Math.round(totalReps / latest.workingSets.length));
  const progression = calculateProgression({
    exerciseId: latest.exercise.exerciseId ?? '',
    exerciseName: latest.exercise.exerciseName || exerciseName,
    targetReps: avgReps,
    targetSets: Math.max(1, latest.workingSets.length),
    sessions,
    equipment: options.equipment,
    fatigueScore: trainingLoad.fatigueScore,
    recoveryScore: trainingLoad.hasRecoveryData ? trainingLoad.recoveryScore : null,
  });
  parts.push(`המלצת התקדמות: ${formatProgressionVerdict(progression)}`);

  // Muscle recovery status
  const muscleKey = latest.exercise.muscleGroup || latest.exercise.targetMuscle || '';
  const muscleState = findMuscleState(muscleKey, trainingLoad.muscles);
  if (muscleState) {
    const tightNote = muscleState.isTight ? ' ותפוס' : '';
    parts.push(
      `מצב שריר (${muscleState.muscle}): ${MUSCLE_STATUS_HE[muscleState.status]}${tightNote} · מוכנות ${muscleState.recoveryScore}/100`
    );
  }

  return parts.join(' | ').slice(0, MAX_GROUNDING_CHARS);
}

export async function askExerciseQuestion(
  exerciseName: string,
  question: string,
  options?: { grounding?: string; history?: ChatMessage[] }
): Promise<string> {
  const provider = getAIProvider();
  const safeName = sanitizeForPrompt(exerciseName);
  const safeQuestion = sanitizeForPrompt(question, 500);
  const safeGrounding = options?.grounding
    ? sanitizeForPrompt(options.grounding, MAX_GROUNDING_CHARS)
    : '';
  // Cap history to avoid unbounded token cost
  const cappedHistory = (options?.history ?? []).slice(-20);
  // Inject the deterministic numbers (when available) and forbid inventing any —
  // so a numeric answer is grounded in the user's real data, not fabricated (AW-2).
  const systemContent = (
    safeGrounding
      ? `תתייחס לשאלה שמתייחסת לתרגיל: ${safeName}. נתוני המשתמש (התבסס עליהם, אל תמציא מספרים אחרים): ${safeGrounding}. ענה קצר ומעשי.`
      : `תתייחס לשאלה שמתייחסת לתרגיל: ${safeName}. ענה קצר ומעשי. אל תמציא מספרים ספציפיים אם אין לך נתונים.`
  ).slice(0, MAX_SYSTEM_PROMPT_CHARS);
  const messages: ChatMessage[] = [
    { role: 'system', content: systemContent },
    ...cappedHistory,
    { role: 'user', content: safeQuestion },
  ];
  return provider.chat(messages);
}
