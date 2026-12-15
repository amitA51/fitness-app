/**
 * Built-in Workout Templates
 *
 * Hardcoded Hebrew starter workout templates and the helper that converts them
 * into the app's `WorkoutTemplate` shape.
 */

import type { WorkoutTemplate } from '../types';

export interface BuiltInTemplateExercise {
  name: string;
  muscleGroup: string;
  targetSets: number;
  targetReps: number;
  targetRestTime: number;
}

export interface BuiltInWorkoutTemplate {
  id: string;
  name: string;
  description: string;
  exercises: BuiltInTemplateExercise[];
  muscleGroups: string[];
  icon: string;
}

/** The five gym templates the app shipped with (plus the core day). */
const originalTemplates = (): BuiltInWorkoutTemplate[] => [
  {
    id: 'builtin-full-body',
    name: 'אימון כללי',
    description: 'אימון גוף מלא - כל השרירים הגדולים',
    exercises: [
      {
        name: 'סקוואט | Back Squat',
        muscleGroup: 'Legs',
        targetSets: 4,
        targetReps: 8,
        targetRestTime: 120,
      },
      {
        name: 'לחיצת חזה | Bench Press',
        muscleGroup: 'Chest',
        targetSets: 4,
        targetReps: 8,
        targetRestTime: 120,
      },
      {
        name: 'מתח | Pull Up',
        muscleGroup: 'Back',
        targetSets: 4,
        targetReps: 8,
        targetRestTime: 90,
      },
      {
        name: 'לחיצת כתפיים | Overhead Press',
        muscleGroup: 'Shoulders',
        targetSets: 3,
        targetReps: 10,
        targetRestTime: 90,
      },
      {
        name: 'כפיפת מוט | Barbell Curl',
        muscleGroup: 'Biceps',
        targetSets: 3,
        targetReps: 12,
        targetRestTime: 60,
      },
      {
        name: 'פשיטת מרפקים בכבל | Tricep Pushdown',
        muscleGroup: 'Triceps',
        targetSets: 3,
        targetReps: 12,
        targetRestTime: 60,
      },
      {
        name: 'פלאנק | Plank',
        muscleGroup: 'Core',
        targetSets: 3,
        targetReps: 60,
        targetRestTime: 45,
      },
    ],
    muscleGroups: ['חזה', 'גב', 'רגליים', 'כתפיים', 'יד קדמית', 'יד אחורית', 'בטן'],
    icon: '§',
  },
  {
    id: 'builtin-chest-shoulders',
    name: 'חזה + כתפיים',
    description: 'דגש על חזה וכתפיים - פיתוח רוחב ועומק',
    exercises: [
      {
        name: 'לחיצת חזה | Bench Press',
        muscleGroup: 'Chest',
        targetSets: 4,
        targetReps: 8,
        targetRestTime: 120,
      },
      {
        name: 'לחיצת חזה בשיפוע חיובי | Incline Dumbbell Press',
        muscleGroup: 'Chest',
        targetSets: 3,
        targetReps: 10,
        targetRestTime: 90,
      },
      {
        name: 'פרפר בכבלים | Cable Fly',
        muscleGroup: 'Chest',
        targetSets: 3,
        targetReps: 12,
        targetRestTime: 60,
      },
      {
        name: 'לחיצת כתפיים | Overhead Press',
        muscleGroup: 'Shoulders',
        targetSets: 4,
        targetReps: 8,
        targetRestTime: 90,
      },
      {
        name: 'הרחקה לצדדים | Dumbbell Lateral Raise',
        muscleGroup: 'Shoulders',
        targetSets: 3,
        targetReps: 15,
        targetRestTime: 60,
      },
      {
        name: 'פרפר הפוך במכונה | Reverse Pec Deck',
        muscleGroup: 'Shoulders',
        targetSets: 3,
        targetReps: 12,
        targetRestTime: 60,
      },
    ],
    muscleGroups: ['חזה', 'כתפיים'],
    icon: '§',
  },
  {
    id: 'builtin-back-arms',
    name: 'גב + זרועות',
    description: 'רחב גבי ובידוד ידיים - מראה V',
    exercises: [
      {
        name: 'מתח | Pull Up',
        muscleGroup: 'Back',
        targetSets: 4,
        targetReps: 8,
        targetRestTime: 120,
      },
      {
        name: 'משיכת פולי עליון | Lat Pulldown',
        muscleGroup: 'Back',
        targetSets: 3,
        targetReps: 10,
        targetRestTime: 90,
      },
      {
        name: 'חתירה במוט | Barbell Row',
        muscleGroup: 'Back',
        targetSets: 4,
        targetReps: 8,
        targetRestTime: 90,
      },
      {
        name: 'משיכה לפנים | Face Pull',
        muscleGroup: 'Back',
        targetSets: 3,
        targetReps: 15,
        targetRestTime: 60,
      },
      {
        name: 'פשיטת מרפקים בכבל | Tricep Pushdown',
        muscleGroup: 'Triceps',
        targetSets: 3,
        targetReps: 12,
        targetRestTime: 60,
      },
      {
        name: 'כפיפת מוט | Barbell Curl',
        muscleGroup: 'Biceps',
        targetSets: 3,
        targetReps: 12,
        targetRestTime: 60,
      },
      {
        name: 'כפיפת פטישים | Hammer Curls',
        muscleGroup: 'Biceps',
        targetSets: 3,
        targetReps: 12,
        targetRestTime: 60,
      },
    ],
    muscleGroups: ['גב', 'יד קדמית', 'יד אחורית'],
    icon: '§',
  },
  {
    id: 'builtin-legs',
    name: 'רגליים',
    description: 'כל הרגל - ארבע ראשי, ירך אחורי וישבן',
    exercises: [
      {
        name: 'סקוואט | Back Squat',
        muscleGroup: 'Legs',
        targetSets: 4,
        targetReps: 8,
        targetRestTime: 120,
      },
      {
        name: 'דדליפט רומני | Romanian Deadlift (RDL)',
        muscleGroup: 'Legs',
        targetSets: 4,
        targetReps: 10,
        targetRestTime: 90,
      },
      {
        name: 'לחיצת רגליים | Leg Press',
        muscleGroup: 'Legs',
        targetSets: 3,
        targetReps: 12,
        targetRestTime: 90,
      },
      {
        name: 'פשיטת ברכיים | Leg Extension',
        muscleGroup: 'Legs',
        targetSets: 3,
        targetReps: 15,
        targetRestTime: 60,
      },
      {
        name: 'כפיפת ברכיים בשכיבה | Lying Leg Curl',
        muscleGroup: 'Legs',
        targetSets: 3,
        targetReps: 12,
        targetRestTime: 60,
      },
      {
        name: "היפ ת'ראסט | Hip Thrust",
        muscleGroup: 'Legs',
        targetSets: 3,
        targetReps: 12,
        targetRestTime: 90,
      },
      {
        name: 'הרמת עקבים | Calf Raise',
        muscleGroup: 'Legs',
        targetSets: 4,
        targetReps: 15,
        targetRestTime: 45,
      },
    ],
    muscleGroups: ['רגליים'],
    icon: '§',
  },
  {
    id: 'builtin-core',
    name: 'בטן + ליבה',
    description: 'חיזוק שרירי הליבה והבטן - יציבות ומראה',
    exercises: [
      {
        name: 'פלאנק | Plank',
        muscleGroup: 'Core',
        targetSets: 3,
        targetReps: 60,
        targetRestTime: 45,
      },
      {
        name: 'כפיפות בטן | Crunch',
        muscleGroup: 'Core',
        targetSets: 3,
        targetReps: 20,
        targetRestTime: 45,
      },
      {
        name: 'כפיפות בטן בכבל | Cable Crunch',
        muscleGroup: 'Core',
        targetSets: 3,
        targetReps: 15,
        targetRestTime: 60,
      },
      {
        name: 'הרמת רגליים בתלייה | Hanging Leg Raise',
        muscleGroup: 'Core',
        targetSets: 3,
        targetReps: 12,
        targetRestTime: 60,
      },
      {
        name: 'טוויסט רוסי | Russian Twist',
        muscleGroup: 'Core',
        targetSets: 3,
        targetReps: 20,
        targetRestTime: 45,
      },
      {
        name: 'פשיטת גב / סופרמן | Hyperextension',
        muscleGroup: 'Back',
        targetSets: 3,
        targetReps: 15,
        targetRestTime: 60,
      },
    ],
    muscleGroups: ['בטן'],
    icon: '§',
  },
];

/** One row of a starter template: sets × reps (seconds for a hold) and rest. */
const row = (
  name: string,
  muscleGroup: string,
  targetSets: number,
  targetReps: number,
  targetRestTime: number
): BuiltInTemplateExercise => ({ name, muscleGroup, targetSets, targetReps, targetRestTime });

/**
 * Full-body A / B days for people who do not train in a gym, one pair per
 * onboarding equipment answer (services/trainingProfile TEMPLATE_FIT says which
 * answer each pair is for). Two or three days a week is full-body territory, so
 * each pair alternates A, B, A. Every name is a catalog exercise, matched
 * exactly (a test pins it). Rules the rows follow:
 *   - 10-15 reps, 3 sets: the beginner hypertrophy / general-fitness range;
 *   - a hold's "reps" are its seconds (plank 3 × 30), as the core day does;
 *   - the bodyweight pair uses the rung a beginner can do: push-ups with the
 *     hands on a table before push-ups from the floor, a split squat before
 *     any pistol, a row under a sturdy table as the pull;
 *   - the dumbbell pair assumes no bench (onboarding promises dumbbells only),
 *     so it presses from the floor; the bench pair uses the bench.
 * A and B estimate the same minutes, so the first pick is always day A.
 */
const homeTemplates = (): BuiltInWorkoutTemplate[] => [
  {
    id: 'builtin-home-full-a',
    name: 'גוף מלא עם ספסל א׳',
    description: 'משקולות יד וספסל - כל הגוף באימון אחד',
    exercises: [
      row('סקוואט גביע | Goblet Squat', 'Legs', 3, 10, 90),
      row('לחיצת חזה עם משקולות יד | Dumbbell Press', 'Chest', 3, 10, 90),
      row('חתירה ביד אחת | Single Arm Dumbbell Row', 'Back', 3, 10, 75),
      row('דדליפט רומני עם משקולות | Dumbbell Romanian Deadlift', 'Legs', 3, 10, 90),
      row('לחיצת כתפיים עם משקולות | Dumbbell Shoulder Press', 'Shoulders', 3, 10, 75),
      row('כפיפת פטישים | Hammer Curls', 'Biceps', 3, 12, 60),
      row('פלאנק | Plank', 'Core', 3, 30, 45),
    ],
    muscleGroups: ['רגליים', 'חזה', 'גב', 'כתפיים', 'יד קדמית', 'בטן'],
    icon: '§',
  },
  {
    id: 'builtin-home-full-b',
    name: 'גוף מלא עם ספסל ב׳',
    description: 'משקולות יד וספסל - מתחלף עם אימון א׳',
    exercises: [
      row('צעד וחצי / עלייה על מדרגה | Step Ups', 'Legs', 3, 10, 90),
      row('היפ ת׳ראסט עם משקולת | Dumbbell Hip Thrust', 'Legs', 3, 12, 90),
      row('שכיבות סמיכה | Push Up', 'Chest', 3, 10, 75),
      row('חתירה ביד אחת | Single Arm Dumbbell Row', 'Back', 3, 12, 75),
      row('הרחקה לצדדים | Dumbbell Lateral Raise', 'Shoulders', 3, 12, 60),
      row('פשיטת מרפקים מעל הראש | Overhead Tricep Extension', 'Triceps', 3, 12, 60),
      row('פלאנק צד | Side Plank', 'Core', 3, 30, 60),
    ],
    muscleGroups: ['רגליים', 'חזה', 'גב', 'כתפיים', 'יד אחורית', 'בטן'],
    icon: '§',
  },
  {
    id: 'builtin-home-minimal-a',
    name: 'גוף מלא עם משקולות א׳',
    description: 'זוג משקולות יד, בלי ספסל - כל הגוף באימון אחד',
    exercises: [
      row('סקוואט גביע | Goblet Squat', 'Legs', 3, 10, 90),
      row('לחיצת רצפה עם משקולות | Dumbbell Floor Press', 'Chest', 3, 10, 90),
      row('חתירה ביד אחת | Single Arm Dumbbell Row', 'Back', 3, 10, 75),
      row('דדליפט רומני עם משקולות | Dumbbell Romanian Deadlift', 'Legs', 3, 10, 90),
      row('לחיצת כתפיים עם משקולות | Dumbbell Shoulder Press', 'Shoulders', 3, 10, 75),
      row('כפיפת פטישים | Hammer Curls', 'Biceps', 3, 12, 60),
      row('פלאנק | Plank', 'Core', 3, 30, 45),
    ],
    muscleGroups: ['רגליים', 'חזה', 'גב', 'כתפיים', 'יד קדמית', 'בטן'],
    icon: '§',
  },
  {
    id: 'builtin-home-minimal-b',
    name: 'גוף מלא עם משקולות ב׳',
    description: 'זוג משקולות יד, בלי ספסל - מתחלף עם אימון א׳',
    exercises: [
      row('מכרעים הפוכים | Reverse Lunge', 'Legs', 3, 10, 90),
      row('שכיבות סמיכה | Push Up', 'Chest', 3, 10, 90),
      row('חתירה ביד אחת | Single Arm Dumbbell Row', 'Back', 3, 12, 75),
      row('גשר ישבן | Glute Bridge', 'Legs', 3, 15, 75),
      row('הרחקה לצדדים | Dumbbell Lateral Raise', 'Shoulders', 3, 12, 60),
      row('פשיטת מרפקים מעל הראש | Overhead Tricep Extension', 'Triceps', 3, 12, 60),
      row('באג מת | Dead Bug', 'Core', 3, 10, 60),
    ],
    muscleGroups: ['רגליים', 'חזה', 'גב', 'כתפיים', 'יד אחורית', 'בטן'],
    icon: '§',
  },
  {
    id: 'builtin-bodyweight-a',
    name: 'גוף מלא במשקל גוף א׳',
    description: 'בלי ציוד - רק רצפה, קיר ושולחן יציב',
    exercises: [
      row('סקוואט משקל גוף | Bodyweight Squat', 'Legs', 3, 15, 75),
      row('שכיבות סמיכה בשיפוע חיובי | Incline Push-Up', 'Chest', 3, 10, 75),
      row('חתירה מתחת לשולחן | Table Row', 'Back', 3, 10, 75),
      row('גשר ישבן | Glute Bridge', 'Legs', 3, 15, 60),
      row('סקוואט קיר | Wall Sit', 'Legs', 3, 30, 60),
      row('פלאנק | Plank', 'Core', 3, 30, 45),
      row('ציפור-כלב | Bird Dog', 'Core', 3, 10, 45),
    ],
    muscleGroups: ['רגליים', 'חזה', 'גב', 'בטן'],
    icon: '§',
  },
  {
    id: 'builtin-bodyweight-b',
    name: 'גוף מלא במשקל גוף ב׳',
    description: 'בלי ציוד - מתחלף עם אימון א׳',
    exercises: [
      row('מכרע סטטי | Split Squat', 'Legs', 3, 10, 75),
      row('שכיבות סמיכה בשיפוע חיובי | Incline Push-Up', 'Chest', 3, 12, 75),
      row('חתירה מתחת לשולחן | Table Row', 'Back', 3, 12, 75),
      row('גשר ישבן ברגל אחת | Single Leg Glute Bridge', 'Legs', 3, 10, 60),
      row('סופרמן | Superman', 'Back', 3, 12, 45),
      row('פלאנק צד | Side Plank', 'Core', 3, 20, 45),
      row('הרים מטפסים | Mountain Climbers', 'Cardio', 3, 20, 45),
    ],
    muscleGroups: ['רגליים', 'חזה', 'גב', 'בטן'],
    icon: '§',
  },
];

export interface BuiltInTemplateRelease {
  /** Stable release id, oldest first. Recorded per library once offered. */
  id: string;
  templates: BuiltInWorkoutTemplate[];
}

/**
 * The built-in templates grouped by the release that shipped them, oldest
 * first — the same scheme data/builtInExercises uses for exercises, for the
 * same reason: services/dataService tops a library up one release at a time,
 * so a new release reaches existing users and a template the user deleted or
 * renamed is not put back. Append new releases; never move a shipped template
 * into a newer one, and never rename a shipped template (copies are found by
 * name).
 */
export const getBuiltInWorkoutTemplateReleases = (): BuiltInTemplateRelease[] => [
  { id: 'original', templates: originalTemplates() },
  { id: '2026-10-home', templates: homeTemplates() },
];

export const getBuiltInWorkoutTemplates = (): BuiltInWorkoutTemplate[] =>
  getBuiltInWorkoutTemplateReleases().flatMap((release) => release.templates);

// Convert built-in template to WorkoutTemplate format
export const convertBuiltInToWorkoutTemplate = (
  builtin: BuiltInWorkoutTemplate
): WorkoutTemplate => {
  const nowIso = new Date().toISOString();
  return {
    id: builtin.id,
    name: builtin.name,
    description: builtin.description,
    exercises: builtin.exercises.map((ex, index) => ({
      id: `builtin-${builtin.id}-${index}`,
      exerciseId: ex.name,
      exerciseName: ex.name,
      targetMuscle: ex.muscleGroup,
      targetSets: ex.targetSets,
      targetReps: ex.targetReps,
      targetWeight: null,
      restSeconds: ex.targetRestTime,
      order: index,
      notes: '',
      name: ex.name,
      muscleGroup: ex.muscleGroup,
      targetRestTime: ex.targetRestTime,
      sets: Array.from({ length: ex.targetSets }, () => ({
        reps: ex.targetReps,
        weight: 0,
      })),
    })),
    createdAt: nowIso,
    updatedAt: nowIso,
    lastUsed: null,
    timesUsed: 0,
    isFavorite: false,
    muscleGroups: builtin.muscleGroups,
    isBuiltin: true,
  };
};
