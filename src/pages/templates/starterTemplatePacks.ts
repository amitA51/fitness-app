// ============================================================================
// Curated Ready-Made Workout Split Starter Packs
// ============================================================================
// Five evidence-based, gym-ready Hebrew workout splits built strictly from
// canonical built-in catalog exercise names in `src/data/builtInExercises.ts`.
// Also provides pure muscle-coverage computation reused by CreateTemplateModal
// and StarterPacksSheet, plus duplicate-safe insertion into templateDb.

import {
  matchesMuscleFilter,
  resolveMuscleKey,
  translateMuscle,
} from '../../constants/muscleNames';
import { createWorkoutTemplate } from '../../services/templateDb';
import type { WorkoutTemplate, WorkoutTemplateExercise } from '../../types';
import { QUICK_MUSCLE_KEYS } from './constants';

const ARMS_HEBREW_MEMBERS = new Set(['ידיים', 'יד קדמית', 'יד אחורית']);

function exerciseMatchesCoarseGroup(
  exercise: { targetMuscle?: string; muscleGroup?: string },
  coarseKey: string
): boolean {
  if (matchesMuscleFilter(coarseKey, exercise)) return true;
  const rawKey = resolveMuscleKey(exercise);
  if (!rawKey) return false;
  const entryHe = translateMuscle(rawKey);
  const targetHe = translateMuscle(coarseKey);
  if (entryHe === targetHe) return true;
  if (coarseKey === 'Arms' && ARMS_HEBREW_MEMBERS.has(entryHe)) return true;
  return false;
}

export type StarterPackDifficulty = 'beginner' | 'intermediate' | 'advanced';

export const DIFFICULTY_LABELS: Readonly<Record<StarterPackDifficulty, string>> = {
  beginner: 'מתחילים',
  intermediate: 'בינוני',
  advanced: 'מתקדם',
};

export interface StarterPackExercise {
  /** Exact canonical bilingual name from `src/data/builtInExercises.ts`. */
  readonly exerciseName: string;
  /** Canonical English muscle group key matching the catalog (`Chest`, `Back`, ...). */
  readonly targetMuscle: string;
  readonly targetSets: number;
  readonly targetReps: number;
  readonly restSeconds: number;
}

export interface StarterPackWorkout {
  readonly id: string;
  readonly name: string;
  readonly focusLabel: string;
  readonly estimatedMinutes: number;
  readonly exercises: readonly StarterPackExercise[];
}

export interface StarterTemplatePack {
  readonly id: string;
  readonly title: string;
  readonly tagline: string;
  readonly difficulty: StarterPackDifficulty;
  readonly difficultyLabel: string;
  readonly daysPerWeek: number;
  readonly estimatedMinutesPerSession: number;
  readonly equipmentNote: string;
  readonly workouts: readonly StarterPackWorkout[];
}

export interface MuscleCoverageItem {
  readonly key: string;
  readonly label: string;
  readonly exerciseCount: number;
  readonly covered: boolean;
}

export interface AddStarterPackResult {
  readonly created: readonly WorkoutTemplate[];
  readonly skippedCount: number;
}

const ex = (
  exerciseName: string,
  targetMuscle: string,
  targetSets: number,
  targetReps: number,
  restSeconds: number
): StarterPackExercise => ({
  exerciseName,
  targetMuscle,
  targetSets,
  targetReps,
  restSeconds,
});

export const STARTER_TEMPLATE_PACKS: readonly StarterTemplatePack[] = [
  {
    id: 'pack-ppl-3d',
    title: 'Push / Pull / Legs',
    tagline: 'חלוקה קלאסית לדחיפה, משיכה ורגליים — נפח מאוזן לכל הגוף ב־3 אימונים.',
    difficulty: 'intermediate',
    difficultyLabel: DIFFICULTY_LABELS.intermediate,
    daysPerWeek: 3,
    estimatedMinutesPerSession: 55,
    equipmentNote: 'חדר כושר מלא',
    workouts: [
      {
        id: 'ppl-push',
        name: 'PPL · דחיפה (חזה, כתפיים ואחורית)',
        focusLabel: 'חזה · כתפיים · יד אחורית',
        estimatedMinutes: 55,
        exercises: [
          ex('לחיצת חזה | Bench Press', 'Chest', 4, 8, 120),
          ex('לחיצת חזה בשיפוע חיובי | Incline Dumbbell Press', 'Chest', 3, 10, 90),
          ex('לחיצת כתפיים | Overhead Press', 'Shoulders', 3, 8, 90),
          ex('הרחקה לצדדים | Dumbbell Lateral Raise', 'Shoulders', 3, 15, 60),
          ex('פרפר בכבלים | Cable Fly', 'Chest', 3, 12, 60),
          ex('פשיטת מרפקים בכבל | Tricep Pushdown', 'Triceps', 3, 12, 60),
        ],
      },
      {
        id: 'ppl-pull',
        name: 'PPL · משיכה (גב וקדמית)',
        focusLabel: 'גב · כתף אחורית · יד קדמית',
        estimatedMinutes: 55,
        exercises: [
          ex('מתח | Pull Up', 'Back', 4, 8, 120),
          ex('חתירה במוט | Barbell Row', 'Back', 4, 8, 120),
          ex('משיכת פולי עליון | Lat Pulldown', 'Back', 3, 10, 90),
          ex('משיכה לפנים | Face Pull', 'Back', 3, 15, 60),
          ex('כפיפת מוט | Barbell Curl', 'Biceps', 3, 10, 60),
          ex('כפיפת פטישים | Hammer Curls', 'Biceps', 3, 12, 60),
        ],
      },
      {
        id: 'ppl-legs',
        name: 'PPL · רגליים וליבה',
        focusLabel: 'ארבע ראשי · ירך אחורי · בטן',
        estimatedMinutes: 55,
        exercises: [
          ex('סקוואט | Back Squat', 'Legs', 4, 6, 150),
          ex('דדליפט רומני | Romanian Deadlift (RDL)', 'Legs', 3, 10, 90),
          ex('לחיצת רגליים | Leg Press', 'Legs', 3, 12, 90),
          ex('כפיפת ברכיים בישיבה | Seated Leg Curl', 'Legs', 3, 12, 60),
          ex('הרמת עקבים | Calf Raise', 'Legs', 4, 15, 45),
          ex('פלאנק | Plank', 'Core', 3, 45, 45),
        ],
      },
    ],
  },
  {
    id: 'pack-upper-lower-4d',
    title: 'Upper / Lower',
    tagline: 'ארבעה אימונים בשבוע — שני ימי כוח כבדים ושני ימי היפרטרופיה ממוקדים.',
    difficulty: 'advanced',
    difficultyLabel: DIFFICULTY_LABELS.advanced,
    daysPerWeek: 4,
    estimatedMinutesPerSession: 60,
    equipmentNote: 'חדר כושר מלא',
    workouts: [
      {
        id: 'ul-upper-strength',
        name: 'פלג עליון · כוח',
        focusLabel: 'חזה · גב · כתפיים · ידיים',
        estimatedMinutes: 60,
        exercises: [
          ex('לחיצת חזה | Bench Press', 'Chest', 4, 5, 150),
          ex('חתירה במוט | Barbell Row', 'Back', 4, 6, 120),
          ex('לחיצת כתפיים | Overhead Press', 'Shoulders', 3, 6, 120),
          ex('מתח | Pull Up', 'Back', 3, 8, 90),
          ex('לחיצה צרפתית | Skullcrusher', 'Triceps', 3, 10, 60),
          ex('כפיפת מוט | Barbell Curl', 'Biceps', 3, 10, 60),
        ],
      },
      {
        id: 'ul-lower-strength',
        name: 'פלג תחתון · כוח',
        focusLabel: 'סקוואט · ירך אחורי · ליבה',
        estimatedMinutes: 55,
        exercises: [
          ex('סקוואט | Back Squat', 'Legs', 4, 5, 150),
          ex('דדליפט רומני | Romanian Deadlift (RDL)', 'Legs', 4, 6, 120),
          ex('לחיצת רגליים | Leg Press', 'Legs', 3, 10, 90),
          ex('כפיפת ברכיים בשכיבה | Lying Leg Curl', 'Legs', 3, 10, 60),
          ex('הרמת עקבים | Calf Raise', 'Legs', 4, 12, 45),
          ex('הרמת רגליים בתלייה | Hanging Leg Raise', 'Core', 3, 12, 60),
        ],
      },
      {
        id: 'ul-upper-hypertrophy',
        name: 'פלג עליון · היפרטרופיה',
        focusLabel: 'נפח חזה · גב · כתף אמצעית',
        estimatedMinutes: 60,
        exercises: [
          ex('לחיצת חזה בשיפוע חיובי | Incline Dumbbell Press', 'Chest', 4, 10, 90),
          ex('משיכת פולי עליון | Lat Pulldown', 'Back', 4, 10, 90),
          ex('חתירה בכבל בישיבה - אחיזה צרה | Seated Cable Row Close Grip', 'Back', 3, 12, 75),
          ex('הרחקה לצדדים בכבל | Cable Lateral Raise', 'Shoulders', 4, 15, 60),
          ex('פרפר בכבלים | Cable Fly', 'Chest', 3, 12, 60),
          ex('פשיטה עם חבל | Rope Pushdown', 'Triceps', 3, 12, 60),
          ex('כפיפה בשיפוע חיובי | Incline Dumbbell Curl', 'Biceps', 3, 12, 60),
        ],
      },
      {
        id: 'ul-lower-hypertrophy',
        name: 'פלג תחתון · היפרטרופיה',
        focusLabel: 'ארבע ראשי · ישבן · בטן',
        estimatedMinutes: 55,
        exercises: [
          ex('האק סקוואט | Hack Squat', 'Legs', 4, 10, 90),
          ex('בולגריאן ספליט סקוואט | Bulgarian Split Squat', 'Legs', 3, 10, 90),
          ex('פשיטת ברכיים | Leg Extension', 'Legs', 3, 15, 60),
          ex('כפיפת ברכיים בישיבה | Seated Leg Curl', 'Legs', 3, 12, 60),
          ex("היפ ת'ראסט | Hip Thrust", 'Legs', 3, 12, 90),
          ex('כפיפות בטן בכבל | Cable Crunch', 'Core', 3, 15, 60),
        ],
      },
    ],
  },
  {
    id: 'pack-full-body-3d',
    title: 'Full Body קלאסי',
    tagline: 'שלושה אימוני גוף מלא מאוזנים (A / B / C) בתדירות גבוהה והתאוששות חכמה.',
    difficulty: 'beginner',
    difficultyLabel: DIFFICULTY_LABELS.beginner,
    daysPerWeek: 3,
    estimatedMinutesPerSession: 50,
    equipmentNote: 'חדר כושר מלא',
    workouts: [
      {
        id: 'fb-a',
        name: 'Full Body A · בסיס מאוזן',
        focusLabel: 'רגליים · חזה · גב · ליבה',
        estimatedMinutes: 50,
        exercises: [
          ex('סקוואט | Back Squat', 'Legs', 3, 8, 120),
          ex('לחיצת חזה | Bench Press', 'Chest', 3, 8, 120),
          ex('חתירה במוט | Barbell Row', 'Back', 3, 10, 90),
          ex('הרחקה לצדדים | Dumbbell Lateral Raise', 'Shoulders', 3, 12, 60),
          ex('כפיפת מוט | Barbell Curl', 'Biceps', 2, 12, 60),
          ex('פלאנק | Plank', 'Core', 3, 45, 45),
        ],
      },
      {
        id: 'fb-b',
        name: 'Full Body B · כוח ויציבה',
        focusLabel: 'ירך אחורי · כתפיים · גב · בטן',
        estimatedMinutes: 50,
        exercises: [
          ex('דדליפט רומני | Romanian Deadlift (RDL)', 'Legs', 3, 8, 120),
          ex('לחיצת כתפיים | Overhead Press', 'Shoulders', 3, 8, 90),
          ex('משיכת פולי עליון | Lat Pulldown', 'Back', 3, 10, 90),
          ex('לחיצת חזה בשיפוע חיובי | Incline Dumbbell Press', 'Chest', 3, 10, 90),
          ex('פשיטת מרפקים בכבל | Tricep Pushdown', 'Triceps', 2, 12, 60),
          ex('כפיפות בטן בכבל | Cable Crunch', 'Core', 3, 15, 60),
        ],
      },
      {
        id: 'fb-c',
        name: 'Full Body C · נפח ואיזון',
        focusLabel: 'רגליים · חזה · גב · זרועות',
        estimatedMinutes: 50,
        exercises: [
          ex('לחיצת רגליים | Leg Press', 'Legs', 3, 10, 90),
          ex('לחיצת חזה עם משקולות יד | Dumbbell Press', 'Chest', 3, 10, 90),
          ex('חתירה ביד אחת | Single Arm Dumbbell Row', 'Back', 3, 10, 75),
          ex('כפיפת ברכיים בישיבה | Seated Leg Curl', 'Legs', 3, 12, 60),
          ex('משיכה לפנים | Face Pull', 'Back', 3, 15, 60),
          ex('כפיפת פטישים | Hammer Curls', 'Biceps', 2, 12, 60),
        ],
      },
    ],
  },
  {
    id: 'pack-strength-5x5',
    title: 'כוח בסיסי 5×5',
    tagline: 'תוכנית כוח ליניארית על חמשת תרגילי המוט המרכזיים — מקסימום התקדמות, אפס רעש.',
    difficulty: 'intermediate',
    difficultyLabel: DIFFICULTY_LABELS.intermediate,
    daysPerWeek: 2,
    estimatedMinutesPerSession: 45,
    equipmentNote: 'מוט אולימפי וכלוב',
    workouts: [
      {
        id: 'str-5x5-a',
        name: 'כוח 5×5 · אימון A',
        focusLabel: 'סקוואט · לחיצת חזה · חתירה',
        estimatedMinutes: 45,
        exercises: [
          ex('סקוואט | Back Squat', 'Legs', 5, 5, 180),
          ex('לחיצת חזה | Bench Press', 'Chest', 5, 5, 180),
          ex('חתירה במוט | Barbell Row', 'Back', 5, 5, 150),
        ],
      },
      {
        id: 'str-5x5-b',
        name: 'כוח 5×5 · אימון B',
        focusLabel: 'סקוואט · לחיצת כתפיים · דדליפט',
        estimatedMinutes: 45,
        exercises: [
          ex('סקוואט | Back Squat', 'Legs', 5, 5, 180),
          ex('לחיצת כתפיים | Overhead Press', 'Shoulders', 5, 5, 180),
          ex('דדליפט | Deadlift', 'Back', 3, 5, 180),
        ],
      },
    ],
  },
  {
    id: 'pack-home-dumbbells-3d',
    title: 'אימון בית עם משקולות',
    tagline: 'חלוקת 3 ימים אפקטיבית לבית — משקולות יד ומשקל גוף בלבד, ללא מכונות.',
    difficulty: 'beginner',
    difficultyLabel: DIFFICULTY_LABELS.beginner,
    daysPerWeek: 3,
    estimatedMinutesPerSession: 40,
    equipmentNote: 'משקולות יד ומשקל גוף',
    workouts: [
      {
        id: 'home-db-push',
        name: 'בית · דחיפה וליבה',
        focusLabel: 'חזה · כתפיים · יד אחורית · בטן',
        estimatedMinutes: 40,
        exercises: [
          ex('לחיצת רצפה עם משקולות | Dumbbell Floor Press', 'Chest', 3, 10, 90),
          ex('שכיבות סמיכה | Push Up', 'Chest', 3, 12, 75),
          ex('לחיצת כתפיים עם משקולות | Dumbbell Shoulder Press', 'Shoulders', 3, 10, 75),
          ex('הרחקה לצדדים | Dumbbell Lateral Raise', 'Shoulders', 3, 15, 60),
          ex('פשיטת מרפקים מעל הראש | Overhead Tricep Extension', 'Triceps', 3, 12, 60),
          ex('פלאנק | Plank', 'Core', 3, 45, 45),
        ],
      },
      {
        id: 'home-db-pull',
        name: 'בית · משיכה וזרועות',
        focusLabel: 'גב · כתף אחורית · יד קדמית · בטן',
        estimatedMinutes: 40,
        exercises: [
          ex('חתירה ביד אחת | Single Arm Dumbbell Row', 'Back', 4, 10, 75),
          ex('הרחקה אחורית בהטיה | Bent Over Rear Delt Raise', 'Shoulders', 3, 15, 60),
          ex('סופרמן | Superman', 'Back', 3, 12, 45),
          ex('כפיפת פטישים | Hammer Curls', 'Biceps', 3, 12, 60),
          ex('כפיפת ריכוז | Concentration Curl', 'Biceps', 3, 12, 60),
          ex('באג מת | Dead Bug', 'Core', 3, 10, 45),
        ],
      },
      {
        id: 'home-db-legs',
        name: 'בית · רגליים וישבן',
        focusLabel: 'ארבע ראשי · ישבן · תאומים · ליבה',
        estimatedMinutes: 40,
        exercises: [
          ex('סקוואט גביע | Goblet Squat', 'Legs', 4, 10, 90),
          ex('דדליפט רומני עם משקולות | Dumbbell Romanian Deadlift', 'Legs', 3, 10, 90),
          ex('בולגריאן ספליט סקוואט | Bulgarian Split Squat', 'Legs', 3, 10, 90),
          ex('גשר ישבן | Glute Bridge', 'Legs', 3, 15, 60),
          ex('הרמת עקבים עם משקולות | Standing Dumbbell Calf Raise', 'Legs', 4, 15, 45),
          ex('פלאנק צד | Side Plank', 'Core', 3, 30, 45),
        ],
      },
    ],
  },
];

/** Normalizes a template name for case/whitespace-insensitive duplicate checks. */
export function normalizeTemplateName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('he');
}

/**
 * Computes coarse muscle-group coverage across the 6 primary strength groups
 * (plus Cardio when present) for any list of exercises or starter pack workouts.
 */
export function computeMuscleCoverage(
  exercises: ReadonlyArray<{ targetMuscle?: string; muscleGroup?: string }>
): MuscleCoverageItem[] {
  const keys: string[] = [...QUICK_MUSCLE_KEYS];
  if (exercises.some((item) => exerciseMatchesCoarseGroup(item, 'Cardio'))) {
    keys.push('Cardio');
  }

  return keys.map((key) => {
    let count = 0;
    for (const item of exercises) {
      if (exerciseMatchesCoarseGroup(item, key)) {
        count += 1;
      }
    }
    return {
      key,
      label: translateMuscle(key),
      exerciseCount: count,
      covered: count > 0,
    };
  });
}

/** Computes aggregate muscle coverage across all workouts in a starter pack. */
export function computePackMuscleCoverage(pack: StarterTemplatePack): MuscleCoverageItem[] {
  const allExercises = pack.workouts.flatMap((workout) => workout.exercises);
  return computeMuscleCoverage(allExercises);
}

/** Counts how many workouts from a pack already exist in the user's library (by name). */
export function countExistingPackWorkouts(
  pack: StarterTemplatePack,
  existingTemplates: ReadonlyArray<Pick<WorkoutTemplate, 'name'>>
): number {
  const existingNames = new Set(existingTemplates.map((t) => normalizeTemplateName(t.name)));
  let existingCount = 0;
  for (const workout of pack.workouts) {
    if (existingNames.has(normalizeTemplateName(workout.name))) {
      existingCount += 1;
    }
  }
  return existingCount;
}

/** Builds a `createWorkoutTemplate` payload from a curated starter workout. */
export function buildStarterWorkoutPayload(
  pack: StarterTemplatePack,
  workout: StarterPackWorkout
): Omit<WorkoutTemplate, 'id' | 'createdAt'> {
  const exercises: WorkoutTemplateExercise[] = workout.exercises.map((item, index) => ({
    id: crypto.randomUUID(),
    exerciseId: item.exerciseName,
    exerciseName: item.exerciseName,
    name: item.exerciseName,
    targetMuscle: item.targetMuscle,
    muscleGroup: item.targetMuscle,
    targetSets: item.targetSets,
    targetReps: item.targetReps,
    targetWeight: null,
    restSeconds: item.restSeconds,
    targetRestTime: item.restSeconds,
    order: index,
    notes: '',
    sets: Array.from({ length: item.targetSets }, () => ({
      reps: item.targetReps,
      weight: 0,
    })),
  }));

  const muscleGroups: string[] = [];
  for (const entry of computeMuscleCoverage(workout.exercises)) {
    if (entry.covered) muscleGroups.push(entry.label);
  }

  return {
    name: workout.name,
    description: `${pack.title} · ${workout.focusLabel}`,
    exercises,
    muscleGroups,
    updatedAt: new Date().toISOString(),
    lastUsed: null,
    timesUsed: 0,
    isFavorite: false,
  };
}

/**
 * Adds all workouts from a starter pack into `templateDb`, safely skipping any
 * template whose normalized name already exists in the user's library.
 */
export async function addStarterPackToTemplates(
  pack: StarterTemplatePack,
  existingTemplates: ReadonlyArray<Pick<WorkoutTemplate, 'name'>>,
  createFn: (
    data: Omit<WorkoutTemplate, 'id' | 'createdAt'>
  ) => Promise<WorkoutTemplate> = createWorkoutTemplate
): Promise<AddStarterPackResult> {
  const existingNames = new Set(existingTemplates.map((t) => normalizeTemplateName(t.name)));
  const created: WorkoutTemplate[] = [];
  let skippedCount = 0;

  for (const workout of pack.workouts) {
    const normalized = normalizeTemplateName(workout.name);
    if (existingNames.has(normalized)) {
      skippedCount += 1;
      continue;
    }
    const payload = buildStarterWorkoutPayload(pack, workout);
    const saved = await createFn(payload);
    created.push(saved);
    existingNames.add(normalized);
  }

  return { created, skippedCount };
}
