// ============================================================================
// AI Smart Workout Builder — real-catalog grounded workout generation
// ============================================================================
// Builds a complete workout plan strictly from the user's real exercise catalog
// (getPersonalExercises) so the model can NEVER hallucinate nonexistent names.
// Includes:
//   - Deterministic equipment & target-muscle catalog filtering (<= 42 rows, <= 1,800 chars)
//   - Online AI builder (mode: 'workout_builder', temperature: 0.2, AbortSignal)
//   - Strict JSON validation, bounds clamping, and automatic -20% deload scaling
//   - Deterministic offline/guest builder for instant zero-network workouts
//   - 1-tap persistence to IndexedDB + cloud sync via createWorkoutTemplate()
// ============================================================================

import { translateEquipment } from '../../constants/equipmentNames';
import { mechanicRank } from '../../constants/exerciseClassification';
import {
  matchesMuscleFilter,
  resolveMuscleKey,
  translateMuscle,
} from '../../constants/muscleNames';
import type { PersonalExercise, WorkoutTemplate, WorkoutTemplateExercise } from '../../types';
import { isCardioExercise } from '../../utils/cardio/session';
import { generateId } from '../../utils/id';
import { emitTemplatesChanged } from '../dataEvents';
import { getPersonalExercises } from '../exerciseDb';
import {
  type AthleteProfile,
  type EquipmentAccess,
  describeProfile,
} from '../intelligence/profile';
import { createWorkoutTemplate } from '../templateDb';
import type { TrainingLoadResult } from '../trainingLoadService';
import type { TopExerciseEntry } from './contextBuilder';
import { AIError, type ChatMessage, LocalFallbackProvider, getAIProvider } from './core';

// ----------------------------------------------------------------------------
// Public Types & Constants
// ----------------------------------------------------------------------------

export type WorkoutBuilderGoal = 'hypertrophy' | 'strength' | 'fat_loss' | 'quick_pump';
export type WorkoutBuilderDuration = 20 | 35 | 45 | 60;
export type WorkoutBuilderEquipment = EquipmentAccess;

export interface WorkoutBuilderInput {
  goal: WorkoutBuilderGoal;
  targetMuscles: string[];
  durationMinutes: WorkoutBuilderDuration;
  equipment: WorkoutBuilderEquipment;
  note?: string;
}

export interface GeneratedExercise {
  /** Real catalog entry (never hallucinated). */
  exercise: PersonalExercise;
  /** Index inside the filtered candidate catalog passed to the generator. */
  catalogIndex: number;
  exerciseId: string;
  exerciseName: string;
  targetMuscle: string;
  muscleGroup: string;
  targetSets: number;
  targetReps: number;
  restSeconds: number;
  targetWeight: number | null;
  note: string;
}

export interface GeneratedWorkoutPlan {
  name: string;
  description: string;
  rationale: string;
  exercises: GeneratedExercise[];
  estimatedMinutes: number;
  deloadApplied: boolean;
  source: 'ai' | 'offline';
  /** Raw model text passed to AiAnswerFooter for user reporting. */
  rawAnswer?: string;
  /** Short prompt summary passed to AiAnswerFooter. */
  promptSummary?: string;
}

export interface WorkoutBuilderContext {
  catalog?: PersonalExercise[];
  trainingLoad?: TrainingLoadResult | null;
  profile?: AthleteProfile | null;
  topExercises?: readonly TopExerciseEntry[];
  signal?: AbortSignal;
}

export interface FilteredWorkoutCatalog {
  candidates: PersonalExercise[];
  catalogText: string;
}

export const WORKOUT_BUILDER_NOTE_MAX_CHARS = 180;
export const MAX_CATALOG_CANDIDATES = 42;
export const MAX_CATALOG_CHARS = 1800;

export const STRENGTH_MUSCLE_KEYS = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core'] as const;

export const GOAL_LABELS_HE: Readonly<Record<WorkoutBuilderGoal, string>> = {
  hypertrophy: 'בניית שריר',
  strength: 'כוח',
  fat_loss: 'חיטוב ושריפה',
  quick_pump: 'אימון מהיר',
};

export const EQUIPMENT_ACCESS_LABELS_HE: Readonly<Record<WorkoutBuilderEquipment, string>> = {
  gym: 'חדר כושר מלא',
  home_full: 'בית — מוט ומשקולות',
  home_minimal: 'בית — משקולות וגומיות',
  bodyweight: 'משקל גוף בלבד',
};

const MAX_EXERCISES_PER_PLAN = 10;
const MIN_SETS = 1;
const MAX_SETS = 6;
const MIN_REPS = 1;
const MAX_REPS = 30;
const MIN_REST_SEC = 30;
const MAX_REST_SEC = 240;
const MAX_WEIGHT_KG = 500;
const MAX_USER_PROMPT_CHARS = 3600;

// ----------------------------------------------------------------------------
// Equipment & Catalog Filtering
// ----------------------------------------------------------------------------

const EQUIPMENT_COMPATIBILITY: Readonly<Record<WorkoutBuilderEquipment, ReadonlySet<string>>> = {
  gym: new Set([
    'barbell',
    'dumbbell',
    'cable',
    'machine',
    'smith',
    'bodyweight',
    'kettlebell',
    'band',
    'ez_bar',
    'trap_bar',
    'landmine',
    'suspension',
    'plate',
    'ball',
    'sled',
    'battle_rope',
    'sandbag',
  ]),
  home_full: new Set([
    'barbell',
    'dumbbell',
    'bodyweight',
    'kettlebell',
    'band',
    'ez_bar',
    'trap_bar',
    'landmine',
    'suspension',
    'plate',
    'ball',
    'sandbag',
  ]),
  home_minimal: new Set(['dumbbell', 'bodyweight', 'kettlebell', 'band', 'suspension', 'ball']),
  bodyweight: new Set(['bodyweight']),
};

const NON_STRENGTH_CATEGORIES = new Set(['cardio', 'stretching', 'mobility', 'warmup']);

/** True when an exercise's required equipment is available for the chosen setup. */
export function isEquipmentCompatible(
  exerciseEquipment: string | undefined,
  access: WorkoutBuilderEquipment
): boolean {
  if (access === 'gym') return true;
  const normalized = (exerciseEquipment ?? '').trim().toLowerCase();
  if (!normalized) {
    // Unlabelled custom exercises are allowed in home setups, but bodyweight-only
    // stays strict so barbell/machine custom entries never slip in.
    return access !== 'bodyweight';
  }
  return EQUIPMENT_COMPATIBILITY[access].has(normalized);
}

function isStrengthCandidate(ex: PersonalExercise): boolean {
  if (!ex.name?.trim()) return false;
  if (isCardioExercise(ex)) return false;
  const muscle = resolveMuscleKey(ex).toLowerCase();
  if (muscle === 'cardio') return false;
  const cat = (ex.category ?? '').trim().toLowerCase();
  if (cat && NON_STRENGTH_CATEGORIES.has(cat)) return false;
  return true;
}

function normalizeTargetMuscles(muscles: string[]): string[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of muscles) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(trimmed);
  }
  return unique.length > 0 ? unique : [...STRENGTH_MUSCLE_KEYS];
}

function formatCatalogName(name: string): string {
  // Replace '|' inside bilingual catalog names ("לחיצת חזה | Bench Press")
  // so the pipe delimiter of idx|name|muscleGroup|mechanic|equipment stays unambiguous.
  const parts = name
    .split('|')
    .map((p) => p.trim())
    .filter(Boolean);
  const compact = parts[0] ?? name.trim();
  return compact.replace(/[|\r\n]+/g, ' ').slice(0, 28);
}

function formatCatalogLine(idx: number, ex: PersonalExercise): string {
  const name = formatCatalogName(ex.name ?? 'תרגיל');
  const muscle = (ex.muscleGroup || ex.targetMuscle || 'Other').replace(/[|\r\n]+/g, ' ').trim();
  const mechanic = ex.mechanic ?? 'compound';
  const equipment = (ex.equipment ?? 'bodyweight').replace(/[|\r\n]+/g, ' ').trim();
  return `${idx}|${name}|${muscle}|${mechanic}|${equipment}`;
}

function scoreExerciseForCatalog(
  ex: PersonalExercise,
  experienceLevel: AthleteProfile['experienceLevel']
): number {
  let score = 0;
  // Compounds first, isolations second
  score += (2 - mechanicRank(ex.mechanic)) * 20;
  // Match user skill level so beginners don't get flooded with expert lifts
  if (experienceLevel === 'beginner') {
    if (ex.level === 'beginner') score += 18;
    else if (ex.level === 'expert') score -= 25;
  } else if (experienceLevel === 'intermediate') {
    if (ex.level !== 'expert') score += 8;
  }
  if (ex.isFavorite) score += 12;
  if ((ex.useCount ?? 0) > 0) score += Math.min(10, ex.useCount ?? 0);
  return score;
}

/**
 * Deterministically filter and serialize the personal exercise catalog for the
 * workout builder. Balances across all selected muscle groups via round-robin
 * selection and strictly enforces <= 42 items and <= 1,800 serialized chars.
 */
export function filterWorkoutCatalog(
  catalog: readonly PersonalExercise[],
  input: Pick<WorkoutBuilderInput, 'targetMuscles' | 'equipment'>,
  profile?: AthleteProfile | null
): FilteredWorkoutCatalog {
  const targets = normalizeTargetMuscles(input.targetMuscles);
  const experience = profile?.experienceLevel ?? null;

  const scoredEligible: Array<{ ex: PersonalExercise; score: number }> = [];
  for (const ex of catalog) {
    if (isStrengthCandidate(ex) && isEquipmentCompatible(ex.equipment, input.equipment)) {
      scoredEligible.push({ ex, score: scoreExerciseForCatalog(ex, experience) });
    }
  }

  // Bucket exercises per requested muscle group so no single muscle crowds out others.
  const buckets = new Map<string, PersonalExercise[]>();
  for (const muscle of targets) {
    const matched = scoredEligible
      .filter((entry) => matchesMuscleFilter(muscle, entry.ex))
      .sort((a, b) => b.score - a.score || (a.ex.name ?? '').localeCompare(b.ex.name ?? ''))
      .map((entry) => entry.ex);
    buckets.set(muscle, matched);
  }

  // Round-robin pick across buckets up to MAX_CATALOG_CANDIDATES.
  const ordered: PersonalExercise[] = [];
  const seenIds = new Set<string>();
  const cursors = new Map<string, number>(targets.map((m) => [m, 0]));
  let progressed = true;

  while (ordered.length < MAX_CATALOG_CANDIDATES && progressed) {
    progressed = false;
    for (const muscle of targets) {
      if (ordered.length >= MAX_CATALOG_CANDIDATES) break;
      const list = buckets.get(muscle) ?? [];
      let idx = cursors.get(muscle) ?? 0;
      while (idx < list.length) {
        const candidate = list[idx];
        idx += 1;
        if (candidate && !seenIds.has(candidate.id)) {
          seenIds.add(candidate.id);
          ordered.push(candidate);
          progressed = true;
          break;
        }
      }
      cursors.set(muscle, idx);
    }
  }

  // Enforce the <= 1,800 char budget while preserving exact 0..N-1 indexing.
  const candidates: PersonalExercise[] = [];
  const lines: string[] = [];
  let charCount = 0;

  for (const ex of ordered) {
    const line = formatCatalogLine(candidates.length, ex);
    const addedLen = lines.length === 0 ? line.length : line.length + 1;
    if (charCount + addedLen > MAX_CATALOG_CHARS) break;
    candidates.push(ex);
    lines.push(line);
    charCount += addedLen;
  }

  return {
    candidates,
    catalogText: lines.join('\n'),
  };
}

// ----------------------------------------------------------------------------
// Bounds, Math & Parsing Helpers
// ----------------------------------------------------------------------------

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value === 'boolean' || value === null || value === undefined) return fallback;
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function clampWeight(value: unknown): number | null {
  if (typeof value === 'boolean' || value === null || value === undefined || value === '') {
    return null;
  }
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value.trim())
        : Number.NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  const clamped = Math.min(MAX_WEIGHT_KG, n);
  return Math.round(clamped * 2) / 2;
}

function applyDeloadSets(sets: number, isDeload: boolean): number {
  if (!isDeload) return sets;
  return Math.max(MIN_SETS, Math.round(sets * 0.8));
}

export function estimateWorkoutMinutes(
  exercises: readonly Pick<GeneratedExercise, 'targetSets' | 'restSeconds'>[]
): number {
  if (exercises.length === 0) return 0;
  let totalSets = 0;
  let totalRestSeconds = 0;
  for (const ex of exercises) {
    totalSets += ex.targetSets;
    totalRestSeconds += Math.max(0, ex.targetSets - 1) * ex.restSeconds;
  }
  const avgSetSeconds = 45;
  const transitionSeconds = exercises.length * 60;
  return Math.max(
    10,
    Math.round((totalSets * avgSetSeconds + totalRestSeconds + transitionSeconds) / 60)
  );
}

function sanitizeNoteText(raw: string | undefined, maxLen: number): string {
  if (!raw) return '';
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const cleaned = fenced?.[1]
    ? fenced[1].trim()
    : trimmed
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const slice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;

  try {
    return JSON.parse(slice);
  } catch {
    throw new AIError('bad_response', 'AI workout builder response was not valid JSON');
  }
}

function defaultWorkoutName(input: WorkoutBuilderInput): string {
  const goalLabel = GOAL_LABELS_HE[input.goal];
  const muscles = normalizeTargetMuscles(input.targetMuscles);
  if (muscles.length >= 5) {
    return `אימון כל הגוף — ${goalLabel}`;
  }
  const muscleLabels = muscles.slice(0, 3).map((m) => translateMuscle(m));
  return `אימון ${muscleLabels.join(' ו')} — ${goalLabel}`;
}

function goalDefaults(
  goal: WorkoutBuilderGoal,
  mechanic: PersonalExercise['mechanic']
): { sets: number; reps: number; rest: number } {
  const isCompound = mechanic !== 'isolation';
  switch (goal) {
    case 'strength':
      return isCompound ? { sets: 4, reps: 5, rest: 150 } : { sets: 3, reps: 8, rest: 90 };
    case 'hypertrophy':
      return isCompound ? { sets: 4, reps: 10, rest: 90 } : { sets: 3, reps: 12, rest: 60 };
    case 'fat_loss':
      return isCompound ? { sets: 3, reps: 12, rest: 60 } : { sets: 3, reps: 15, rest: 45 };
    case 'quick_pump':
      return isCompound ? { sets: 3, reps: 12, rest: 45 } : { sets: 3, reps: 15, rest: 45 };
  }
}

/**
 * Strictly parse & validate a raw LLM JSON string against the real candidate
 * catalog. Drops hallucinated/out-of-range/duplicate catalogIndex entries,
 * clamps sets/reps/rest, and applies automatic -20% deload scaling when needed.
 */
export function parseWorkoutBuilderResponse(
  raw: string,
  candidates: readonly PersonalExercise[],
  input: WorkoutBuilderInput,
  trainingLoad?: TrainingLoadResult | null
): GeneratedWorkoutPlan {
  const parsed = extractJsonObject(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AIError('bad_response', 'AI workout builder response must be a JSON object');
  }

  const record = parsed as Record<string, unknown>;
  const rawExercises = Array.isArray(record.exercises) ? record.exercises : [];
  const deloadApplied = trainingLoad?.recommendation === 'deload';

  const seenIds = new Set<string>();
  const exercises: GeneratedExercise[] = [];

  for (const entry of rawExercises) {
    if (exercises.length >= MAX_EXERCISES_PER_PLAN) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;

    const rawIndex = item.catalogIndex;
    const catalogIndex =
      typeof rawIndex === 'number'
        ? rawIndex
        : typeof rawIndex === 'string' && rawIndex.trim() !== ''
          ? Number(rawIndex)
          : Number.NaN;

    if (!Number.isInteger(catalogIndex) || catalogIndex < 0 || catalogIndex >= candidates.length) {
      // Strictly reject hallucinated or out-of-range indices.
      continue;
    }

    const realExercise = candidates[catalogIndex];
    if (!realExercise || seenIds.has(realExercise.id)) continue;
    seenIds.add(realExercise.id);

    const defaults = goalDefaults(input.goal, realExercise.mechanic);
    const baseSets = clampInt(item.targetSets, MIN_SETS, MAX_SETS, defaults.sets);
    const targetSets = applyDeloadSets(baseSets, deloadApplied);
    const targetReps = clampInt(item.targetReps, MIN_REPS, MAX_REPS, defaults.reps);
    const restSeconds = clampInt(item.restSeconds, MIN_REST_SEC, MAX_REST_SEC, defaults.rest);
    const targetWeight = clampWeight(item.targetWeight);
    const note = typeof item.note === 'string' ? sanitizeNoteText(item.note, 120) : '';

    const resolvedMuscle =
      realExercise.targetMuscle?.trim() || realExercise.muscleGroup?.trim() || 'Other';
    const resolvedGroup =
      realExercise.muscleGroup?.trim() || realExercise.targetMuscle?.trim() || 'Other';

    exercises.push({
      exercise: realExercise,
      catalogIndex,
      exerciseId: realExercise.id,
      exerciseName: realExercise.name?.trim() || 'תרגיל',
      targetMuscle: resolvedMuscle,
      muscleGroup: resolvedGroup,
      targetSets,
      targetReps,
      restSeconds,
      targetWeight,
      note,
    });
  }

  if (exercises.length === 0) {
    throw new AIError('bad_response', 'No valid catalog exercises returned by AI workout builder');
  }

  const name =
    typeof record.name === 'string' && record.name.trim().length > 0
      ? sanitizeNoteText(record.name, 70)
      : defaultWorkoutName(input);

  const description =
    typeof record.description === 'string' && record.description.trim().length > 0
      ? sanitizeNoteText(record.description, 160)
      : `אימון ${GOAL_LABELS_HE[input.goal]} ל־${input.durationMinutes} דק׳ (${EQUIPMENT_ACCESS_LABELS_HE[input.equipment]}).`;

  const rawRationale =
    typeof record.rationale === 'string' ? sanitizeNoteText(record.rationale, 320) : '';
  const deloadSuffix = deloadApplied
    ? ' הופחת נפח הסטים בכ־20% (דלואד) בהתאם למדד העומס וההתאוששות.'
    : '';
  const rationale = rawRationale
    ? deloadApplied && !rawRationale.includes('דלואד') && !rawRationale.includes('20%')
      ? `${rawRationale}${deloadSuffix}`
      : rawRationale
    : `נבחרו תרגילים מאוזנים מהספרייה בהתאם למטרה, לציוד ולזמן האימון.${deloadSuffix}`;

  return {
    name,
    description,
    rationale,
    exercises,
    estimatedMinutes: estimateWorkoutMinutes(exercises),
    deloadApplied,
    source: 'ai',
    rawAnswer: raw,
  };
}

// ----------------------------------------------------------------------------
// AI Prompt Construction & Provider Execution
// ----------------------------------------------------------------------------
// The immutable workout_builder system prompt & json_object mode live
// server-side in supabase/functions/ai-chat/index.ts (MODE_CONFIGS).

function callWithAbortGuard(promise: Promise<string>, signal?: AbortSignal): Promise<string> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new AIError('cancelled', 'Workout generation cancelled'));
  }

  return new Promise<string>((resolve, reject) => {
    const onAbort = () => reject(new AIError('cancelled', 'Workout generation cancelled'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function buildUserPrompt(
  input: WorkoutBuilderInput,
  catalogText: string,
  context?: WorkoutBuilderContext
): { userContent: string; promptSummary: string } {
  const targets = normalizeTargetMuscles(input.targetMuscles);
  const musclesHe = targets.map((m) => translateMuscle(m)).join(', ');
  const goalHe = GOAL_LABELS_HE[input.goal];
  const equipHe = EQUIPMENT_ACCESS_LABELS_HE[input.equipment];
  const note = sanitizeNoteText(input.note, WORKOUT_BUILDER_NOTE_MAX_CHARS);

  const lines: string[] = [
    `מטרה: ${goalHe} (${input.goal})`,
    `שרירי מטרה: ${musclesHe}`,
    `משך יעד: ${input.durationMinutes} דק׳`,
    `ציוד זמין: ${equipHe} (${input.equipment})`,
  ];

  if (note) {
    lines.push(`הערת מתאמן: ${note}`);
  }

  if (context?.profile) {
    lines.push(`פרופיל: ${describeProfile(context.profile)}`);
  }

  if (context?.trainingLoad) {
    const tl = context.trainingLoad;
    lines.push(
      `עומס ומוכנות: מוכנות ${tl.readinessScore}/100 | עייפות ${tl.fatigueScore}/100 | המלצה: ${tl.recommendation}`
    );
    const fatigued: string[] = [];
    for (const m of tl.muscles) {
      if (m.status === 'fatigued' || m.isTight) {
        fatigued.push(translateMuscle(m.muscle));
        if (fatigued.length >= 4) break;
      }
    }
    if (fatigued.length > 0) {
      lines.push(`שרירים עייפים/תפוסים: ${fatigued.join(', ')}`);
    }
  }

  if (context?.topExercises && context.topExercises.length > 0) {
    const weights = context.topExercises
      .slice(0, 5)
      .map((t) => `${formatCatalogName(t.exerciseName)}: ${t.lastWeight} ק״ג × ${t.lastReps}`)
      .join(' | ');
    lines.push(`משקלי עבודה אחרונים: ${weights}`);
  }

  lines.push('קטלוג תרגילים זמינים (idx|name|muscleGroup|mechanic|equipment):');
  const header = lines.join('\n');
  const remaining = Math.max(200, MAX_USER_PROMPT_CHARS - header.length - 1);
  const userContent = `${header}\n${catalogText.slice(0, remaining)}`;
  const promptSummary = `${goalHe} · ${musclesHe} · ${input.durationMinutes} דק׳ · ${equipHe}`;

  return { userContent, promptSummary };
}

/** True when a real remote AI provider (not the local rule-based fallback) is active. */
export function isAiWorkoutBuilderAvailable(): boolean {
  const provider = getAIProvider();
  return !(provider instanceof LocalFallbackProvider) && provider.isAvailable();
}

/**
 * Generate a grounded smart workout plan using the remote AI provider.
 * Strictly maps every catalogIndex back to a real PersonalExercise, clamps all
 * numeric bounds, and auto-deloads volume by -20% when trainingLoad recommends deload.
 */
export async function buildSmartWorkout(
  input: WorkoutBuilderInput,
  context: WorkoutBuilderContext = {}
): Promise<GeneratedWorkoutPlan> {
  if (context.signal?.aborted) {
    throw new AIError('cancelled', 'Workout generation cancelled');
  }

  const provider = getAIProvider();
  if (provider instanceof LocalFallbackProvider || !provider.isAvailable()) {
    throw new AIError('config_error', 'Remote AI provider is not configured');
  }

  const catalog = context.catalog ?? (await getPersonalExercises());
  if (context.signal?.aborted) {
    throw new AIError('cancelled', 'Workout generation cancelled');
  }
  const { candidates, catalogText } = filterWorkoutCatalog(catalog, input, context.profile);

  if (candidates.length === 0) {
    throw new AIError('bad_response', 'No matching catalog exercises for the selected filters');
  }

  const { userContent, promptSummary } = buildUserPrompt(input, catalogText, context);
  const messages: ChatMessage[] = [{ role: 'user', content: userContent }];

  const rawAnswer = await callWithAbortGuard(
    provider.chat(messages, {
      mode: 'workout_builder',
      temperature: 0.2,
      ...(context.signal ? { signal: context.signal } : {}),
    }),
    context.signal
  );

  const plan = parseWorkoutBuilderResponse(rawAnswer, candidates, input, context.trainingLoad);
  return {
    ...plan,
    promptSummary,
  };
}

// ----------------------------------------------------------------------------
// Deterministic Offline / Guest Fallback Builder
// ----------------------------------------------------------------------------

function targetExerciseCountForDuration(duration: WorkoutBuilderDuration): number {
  switch (duration) {
    case 20:
      return 4;
    case 35:
      return 5;
    case 45:
      return 6;
    case 60:
      return 7;
  }
}

/**
 * Pure deterministic offline/guest smart workout generator.
 * Picks balanced compounds + isolations strictly from the real catalog matching
 * duration, equipment, target muscles, and deload status.
 */
export function buildOfflineSmartWorkout(
  input: WorkoutBuilderInput,
  catalog: readonly PersonalExercise[],
  trainingLoad?: TrainingLoadResult | null
): GeneratedWorkoutPlan {
  const targets = normalizeTargetMuscles(input.targetMuscles);
  const { candidates } = filterWorkoutCatalog(catalog, input);
  const targetCount = Math.min(
    candidates.length,
    targetExerciseCountForDuration(input.durationMinutes)
  );
  const deloadApplied = trainingLoad?.recommendation === 'deload';

  // Index candidates by their catalog position so every pick carries its real catalogIndex.
  const indexed = candidates.map((exercise, catalogIndex) => ({ exercise, catalogIndex }));
  const picked: Array<{ exercise: PersonalExercise; catalogIndex: number }> = [];
  const usedIds = new Set<string>();

  const tryPick = (
    predicate: (entry: { exercise: PersonalExercise; catalogIndex: number }) => boolean
  ): boolean => {
    const match = indexed.find((entry) => !usedIds.has(entry.exercise.id) && predicate(entry));
    if (!match) return false;
    usedIds.add(match.exercise.id);
    picked.push(match);
    return true;
  };

  // Pass 1: one primary compound per target muscle group.
  for (const muscle of targets) {
    if (picked.length >= targetCount) break;
    const pickedCompound = tryPick(
      (e) => matchesMuscleFilter(muscle, e.exercise) && e.exercise.mechanic !== 'isolation'
    );
    if (!pickedCompound) {
      tryPick((e) => matchesMuscleFilter(muscle, e.exercise));
    }
  }

  // Pass 2: add complementary isolations / secondary compounds round-robin.
  let round = 0;
  while (picked.length < targetCount && round < 4) {
    const preferIsolation = round % 2 === 0;
    let addedInRound = false;
    for (const muscle of targets) {
      if (picked.length >= targetCount) break;
      const added =
        tryPick(
          (e) =>
            matchesMuscleFilter(muscle, e.exercise) &&
            (preferIsolation
              ? e.exercise.mechanic === 'isolation'
              : e.exercise.mechanic !== 'isolation')
        ) || tryPick((e) => matchesMuscleFilter(muscle, e.exercise));
      if (added) addedInRound = true;
    }
    if (!addedInRound) break;
    round += 1;
  }

  // Pass 3: if still below targetCount (narrow single-muscle selection), top up from remaining candidates.
  while (picked.length < targetCount) {
    if (!tryPick(() => true)) break;
  }

  // Order final list: compounds first, isolations second.
  picked.sort((a, b) => mechanicRank(a.exercise.mechanic) - mechanicRank(b.exercise.mechanic));

  const exercises: GeneratedExercise[] = picked.map(({ exercise, catalogIndex }) => {
    const defaults = goalDefaults(input.goal, exercise.mechanic);
    const durationAdjustedSets =
      input.durationMinutes === 20 ? Math.min(3, defaults.sets) : defaults.sets;
    const clampedSets = clampInt(durationAdjustedSets, MIN_SETS, MAX_SETS, defaults.sets);
    const targetSets = applyDeloadSets(clampedSets, deloadApplied);
    const targetReps = clampInt(defaults.reps, MIN_REPS, MAX_REPS, defaults.reps);
    const restSeconds = clampInt(defaults.rest, MIN_REST_SEC, MAX_REST_SEC, defaults.rest);
    const resolvedMuscle = exercise.targetMuscle?.trim() || exercise.muscleGroup?.trim() || 'Other';
    const resolvedGroup = exercise.muscleGroup?.trim() || exercise.targetMuscle?.trim() || 'Other';
    const equipLabel = translateEquipment(exercise.equipment);

    return {
      exercise,
      catalogIndex,
      exerciseId: exercise.id,
      exerciseName: exercise.name?.trim() || 'תרגיל',
      targetMuscle: resolvedMuscle,
      muscleGroup: resolvedGroup,
      targetSets,
      targetReps,
      restSeconds,
      targetWeight: null,
      note:
        exercise.mechanic === 'isolation'
          ? `בידוד ממוקד${equipLabel ? ` (${equipLabel})` : ''} בשליטה מלאה.`
          : `תרגיל בסיס מורכב${equipLabel ? ` (${equipLabel})` : ''}, שמרו על טכניקה נקייה.`,
    };
  });

  const musclesHe = targets
    .slice(0, 3)
    .map((m) => translateMuscle(m))
    .join(', ');
  const goalHe = GOAL_LABELS_HE[input.goal];
  const equipHe = EQUIPMENT_ACCESS_LABELS_HE[input.equipment];
  const deloadNote = deloadApplied ? ' נפח הסטים הופחת בכ־20% (דלואד) בהתאם לעומס המצטבר.' : '';

  return {
    name: defaultWorkoutName(input),
    description: `אימון ${goalHe} ל־${input.durationMinutes} דק׳ (${equipHe}).`,
    rationale: `תוכנית מאוזנת מתוך הספרייה (תרגילים מורכבים תחילה ובידוד לסיום) עבור ${musclesHe} למשך כ־${input.durationMinutes} דק׳.${deloadNote}`,
    exercises,
    estimatedMinutes: estimateWorkoutMinutes(exercises),
    deloadApplied,
    source: 'offline',
  };
}

// ----------------------------------------------------------------------------
// Template Persistence
// ----------------------------------------------------------------------------

/**
 * Save a generated workout plan into the user's real template store via
 * createWorkoutTemplate() and broadcast the update so UI lists refresh.
 */
export async function saveGeneratedWorkoutAsTemplate(
  plan: GeneratedWorkoutPlan
): Promise<WorkoutTemplate> {
  const now = new Date().toISOString();

  const muscleGroupSet = new Set<string>();
  const exercises: WorkoutTemplateExercise[] = plan.exercises.map((item, order) => {
    const group = item.muscleGroup || item.targetMuscle;
    if (group?.trim()) muscleGroupSet.add(group);
    return {
      id: crypto.randomUUID?.() || generateId('tmpl-ex'),
      exerciseId: item.exerciseId,
      exerciseName: item.exerciseName,
      targetMuscle: item.targetMuscle,
      muscleGroup: item.muscleGroup,
      targetSets: item.targetSets,
      targetReps: item.targetReps,
      targetWeight: item.targetWeight,
      restSeconds: item.restSeconds,
      targetRestTime: item.restSeconds,
      order,
      notes: item.note,
      sets: Array.from({ length: item.targetSets }, () => ({
        reps: item.targetReps,
        weight: item.targetWeight ?? 0,
      })),
    };
  });

  const created = await createWorkoutTemplate({
    name: plan.name.trim() || 'אימון חכם',
    description: plan.description.trim(),
    exercises,
    muscleGroups: Array.from(muscleGroupSet),
    updatedAt: now,
    lastUsed: null,
    timesUsed: 0,
    isFavorite: false,
  });

  emitTemplatesChanged();
  return created;
}
