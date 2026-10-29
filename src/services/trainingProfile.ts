// ============================================================================
// Training profile — what onboarding learned about HOW the user trains, and the
// pure rules that turn those answers into behaviour.
// ============================================================================
//
// The answers live on the persisted `onboarding_data` payload (the same store
// `services/intelligence/profile.ts` already reads experience / goal / equipment
// from), so there is one source and no second key to drift. This module only
// READS and validates them, and owns the rules every consumer shares:
//
//   - `getTrainingInterests()` / `leadsWithCardio()` — home leads with the
//     running row when the user does cardio and no strength training.
//   - `getDeclaredDaysPerWeek()` — the sessions/week the user said they train,
//     a declared weekly target for `utils/trainingWeek.weeklyTarget`.
//   - `pickFirstWorkout()` — the first workout onboarding ends on.
// ============================================================================

import type { BuiltInWorkoutTemplate } from '../data/builtInWorkoutTemplates';
import type { CardioActivity } from '../types';
import { safeJsonParse } from '../utils/safeJson';
import type { EquipmentAccess, ExperienceLevel, PrimaryGoal } from './intelligence/profile';

export type TrainingInterest =
  | 'strength'
  | 'running'
  | 'walking'
  | 'cycling'
  | 'swimming'
  | 'hiit'
  | 'yoga'
  | 'ball';

/** Every interest, in the order the onboarding chips show them. */
export const TRAINING_INTERESTS: readonly TrainingInterest[] = [
  'strength',
  'running',
  'walking',
  'cycling',
  'swimming',
  'hiit',
  'yoga',
  'ball',
];

export const DAYS_PER_WEEK_OPTIONS = [2, 3, 4, 5, 6] as const;
/** 75 stands for "75 or more". */
export const SESSION_MINUTES_OPTIONS = [30, 45, 60, 75] as const;

/** The equipment answers onboarding offers (a subset of `EquipmentAccess`). */
export const ONBOARDING_EQUIPMENT: readonly EquipmentAccess[] = [
  'gym',
  'home_minimal',
  'bodyweight',
];

/** Cardio interests and the live-tracker activity each one opens, in priority order. */
const CARDIO_INTEREST_ACTIVITY: readonly (readonly [TrainingInterest, CardioActivity])[] = [
  ['running', 'run'],
  ['walking', 'walk'],
  ['cycling', 'cycle'],
  ['swimming', 'swim'],
];

export interface TrainingProfile {
  interests: TrainingInterest[];
  daysPerWeek: number | null;
  sessionMinutes: number | null;
}

/** The persisted shape this module reads — every field optional, nothing trusted. */
interface StoredTrainingAnswers {
  trainingInterests?: unknown;
  daysPerWeek?: unknown;
  sessionMinutes?: unknown;
}

const isInterest = (v: unknown): v is TrainingInterest =>
  typeof v === 'string' && (TRAINING_INTERESTS as readonly string[]).includes(v);

const pickOption = (v: unknown, options: readonly number[]): number | null =>
  typeof v === 'number' && options.includes(v) ? v : null;

/** Pure validation of a stored payload (unit-tested without localStorage). */
export function normalizeTrainingProfile(raw: StoredTrainingAnswers | null): TrainingProfile {
  const list = Array.isArray(raw?.trainingInterests) ? raw.trainingInterests : [];
  // Dedupe and keep the canonical chip order, whatever order they were tapped in.
  const interests = TRAINING_INTERESTS.filter((id) => list.some((v) => v === id && isInterest(v)));
  return {
    interests,
    daysPerWeek: pickOption(raw?.daysPerWeek, DAYS_PER_WEEK_OPTIONS),
    sessionMinutes: pickOption(raw?.sessionMinutes, SESSION_MINUTES_OPTIONS),
  };
}

/** Read the training answers from `onboarding_data`. Safe outside a browser. */
export function readTrainingProfile(): TrainingProfile {
  if (typeof localStorage === 'undefined') return normalizeTrainingProfile(null);
  return normalizeTrainingProfile(
    safeJsonParse<StoredTrainingAnswers>(localStorage.getItem('onboarding_data')) ?? null
  );
}

/** What the user said they train. Empty = not answered (keep the default home order). */
export function getTrainingInterests(): TrainingInterest[] {
  return readTrainingProfile().interests;
}

/**
 * The sessions/week the user declared in onboarding, or null when unanswered.
 * Shaped for `weeklyTarget(sessions, declared)`: a declared number beats the
 * inferred median, and null keeps the honest "no denominator" behaviour.
 */
export function getDeclaredDaysPerWeek(): number | null {
  return readTrainingProfile().daysPerWeek;
}

/**
 * True when home should lead with the running/cardio row instead of strength:
 * the user does at least one cardio activity and did NOT pick strength. An
 * unanswered question (empty list) keeps today's strength-first order.
 */
export function leadsWithCardio(interests: readonly TrainingInterest[]): boolean {
  if (interests.includes('strength')) return false;
  return CARDIO_INTEREST_ACTIVITY.some(([interest]) => interests.includes(interest));
}

// ----------------------------------------------------------------------------
// First workout matcher
// ----------------------------------------------------------------------------

export interface FirstWorkoutAnswers {
  primaryGoal: PrimaryGoal | '';
  experienceLevel: ExperienceLevel | '';
  equipment: EquipmentAccess | '';
  daysPerWeek: number | '';
  sessionMinutes: number | '';
  trainingInterests: readonly TrainingInterest[];
}

export type FirstWorkoutPick =
  | {
      kind: 'template';
      /** The BUILT-IN id (stable). Stored copies get their own id — resolve it before routing. */
      builtinId: string;
      name: string;
      exerciseCount: number;
      minutes: number;
    }
  | { kind: 'cardio'; activity: CardioActivity };

type TemplateShape = 'full' | 'split' | 'core';

interface TemplateFit {
  equipment: readonly EquipmentAccess[];
  shape: TemplateShape;
}

/**
 * What each built-in template needs and what kind of day it is. The templates
 * carry no equipment field, so it is declared here; a test pins that every
 * built-in id has an entry, so a new template cannot silently fall through,
 * and that each template uses only gear its answers have.
 * `equipment` lists the onboarding answers the template is OFFERED to as a
 * first workout, which is narrower than "could be done with": the bench pair
 * is not offered to someone with dumbbells only, and a gym-goer is not handed
 * a bodyweight day. The core day is gym-only: it has a cable crunch, a hanging
 * leg raise and a back-extension bench in it.
 */
export const TEMPLATE_FIT: Readonly<Record<string, TemplateFit>> = {
  'builtin-full-body': { equipment: ['gym'], shape: 'full' },
  'builtin-chest-shoulders': { equipment: ['gym'], shape: 'split' },
  'builtin-back-arms': { equipment: ['gym'], shape: 'split' },
  'builtin-legs': { equipment: ['gym'], shape: 'split' },
  'builtin-core': { equipment: ['gym'], shape: 'core' },
  'builtin-home-full-a': { equipment: ['home_full'], shape: 'full' },
  'builtin-home-full-b': { equipment: ['home_full'], shape: 'full' },
  'builtin-home-minimal-a': { equipment: ['home_minimal'], shape: 'full' },
  'builtin-home-minimal-b': { equipment: ['home_minimal'], shape: 'full' },
  'builtin-bodyweight-a': { equipment: ['bodyweight'], shape: 'full' },
  'builtin-bodyweight-b': { equipment: ['bodyweight'], shape: 'full' },
};

const UNKNOWN_FIT: TemplateFit = { equipment: ['gym'], shape: 'split' };

/**
 * Minutes for a template — the SAME formula the template editor prints
 * (`CreateTemplateModal` estimatedMinutes): 45s per set, the rest between sets,
 * and a minute per exercise to move between stations. Kept identical so the
 * onboarding card and the template screen never disagree.
 */
export function estimateTemplateMinutes(template: BuiltInWorkoutTemplate): number {
  if (template.exercises.length === 0) return 0;
  const totalSets = template.exercises.reduce((sum, ex) => sum + ex.targetSets, 0);
  const totalRest = template.exercises.reduce(
    (sum, ex) => sum + (ex.targetSets - 1) * ex.targetRestTime,
    0
  );
  const transition = template.exercises.length * 60;
  return Math.round((totalSets * 45 + totalRest + transition) / 60);
}

/** Does the user want a full-body day rather than one day of a split? */
function wantsFullBody(a: FirstWorkoutAnswers): boolean {
  if (a.experienceLevel === 'beginner') return true;
  // Two or three days a week is full-body territory; a split needs 4+.
  if (a.daysPerWeek === '' || a.daysPerWeek <= 3) return true;
  return a.primaryGoal !== 'strength' && a.primaryGoal !== 'muscle';
}

/**
 * Lower is better. The weights are ordered on purpose:
 * - the right KIND of day (full body vs one split day) is worth 10;
 * - a core-only day is not a whole session for a gym-goer (+15), unless the
 *   user does yoga / pilates and no strength or HIIT (-15, so core then wins);
 * - session length only breaks ties among days of the right kind: half a
 *   point per minute over the user's time, a quarter per minute under. A
 *   50-minute full body for someone with 30 minutes still beats an abs-only
 *   day — they can stop early; they cannot make an abs day a full workout.
 */
function templateScore(template: BuiltInWorkoutTemplate, a: FirstWorkoutAnswers): number {
  const fit = TEMPLATE_FIT[template.id] ?? UNKNOWN_FIT;
  const minutes = estimateTemplateMinutes(template);
  let score = 0;

  if (a.sessionMinutes !== '') {
    score += Math.max(0, minutes - a.sessionMinutes) * 0.5;
    score += Math.max(0, a.sessionMinutes - minutes) * 0.25;
  }

  if (fit.shape === 'core') {
    const interests = a.trainingInterests;
    const mindBody =
      interests.includes('yoga') && !interests.includes('strength') && !interests.includes('hiit');
    score += mindBody ? -15 : 15;
  }

  if (wantsFullBody(a)) {
    if (fit.shape === 'full') score -= 10;
  } else if (fit.shape === 'split') {
    score -= 10;
    // Strength is built on the squat; hypertrophy splits classically open on chest.
    if (a.primaryGoal === 'strength' && template.id === 'builtin-legs') score -= 2;
    if (a.primaryGoal === 'muscle' && template.id === 'builtin-chest-shoulders') score -= 2;
  }
  return score;
}

/**
 * The first workout onboarding ends on. Pure: answers + template list in,
 * one pick out (null only when there is nothing to pick from).
 *
 * 1. Cardio-only users (a cardio interest, no strength) get their first cardio
 *    activity — a strength template would be the wrong first session.
 * 2. Otherwise: built-in templates offered to the user's equipment answer (an
 *    unanswered one counts as the gym, which is what it always got; all of
 *    them if none fits), scored on session length and full-body vs split,
 *    lowest wins, ties keep the list order.
 */
export function pickFirstWorkout(
  answers: FirstWorkoutAnswers,
  templates: readonly BuiltInWorkoutTemplate[]
): FirstWorkoutPick | null {
  if (leadsWithCardio(answers.trainingInterests)) {
    const cardio = CARDIO_INTEREST_ACTIVITY.find(([interest]) =>
      answers.trainingInterests.includes(interest)
    );
    if (cardio) return { kind: 'cardio', activity: cardio[1] };
  }

  if (templates.length === 0) return null;
  // A skipped "where do you train" must not hand out a bench or bodyweight day
  // on a guess: it keeps the gym pool it had before home templates existed.
  const equipment: EquipmentAccess = answers.equipment === '' ? 'gym' : answers.equipment;
  const allowed = templates.filter((t) =>
    (TEMPLATE_FIT[t.id] ?? UNKNOWN_FIT).equipment.includes(equipment)
  );
  const pool = allowed.length > 0 ? allowed : templates;

  let best = pool[0] as BuiltInWorkoutTemplate;
  let bestScore = templateScore(best, answers);
  for (const t of pool.slice(1)) {
    const s = templateScore(t, answers);
    if (s < bestScore) {
      best = t;
      bestScore = s;
    }
  }
  return {
    kind: 'template',
    builtinId: best.id,
    name: best.name,
    exerciseCount: best.exercises.length,
    minutes: estimateTemplateMinutes(best),
  };
}
