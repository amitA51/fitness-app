// ============================================================================
// formCheck/moves — which of OUR exercises the camera can watch, and how to
// set the phone up for each movement family.
// ----------------------------------------------------------------------------
// Keyed by the English half of the catalog's bilingual "עברית | English" name
// (the same key exerciseImages uses). The list is explicit on purpose: a
// machine squat or a Smith press hides the joints behind the frame, and a
// wrong rep count is worse than no camera button. Families and thresholds come
// from IronM (github.com/thetahealth/ironm, Apache-2.0); the exercise list is
// ours.
// ============================================================================

import type { CameraView, MoveKind } from './rules';

const MOVE_BY_ENGLISH_NAME: Readonly<Record<string, MoveKind>> = {
  // Squat family — side view checks depth/lean/heels, front view checks knees.
  'Back Squat': 'squat',
  'Front Squat': 'squat',
  'Goblet Squat': 'squat',
  'Kettlebell Goblet Squat': 'squat',
  'Box Squat': 'squat',
  'Bodyweight Squat': 'squat',
  'Zercher Squat': 'squat',
  'Landmine Squat': 'squat',
  'Sandbag Squat': 'squat',
  'Dumbbell Sumo Squat': 'squat',
  'Double Kettlebell Front Squat': 'squat',
  'TRX Squat': 'squat',
  'Jump Squat': 'jumpsquat',
  // Push-ups
  'Push Up': 'pushup',
  'Incline Push-Up': 'pushup',
  'Diamond Push Up': 'pushup',
  'Banded Push-Up': 'pushup',
  'Plyo Push Up': 'pushup',
  'TRX Chest Press': 'pushup',
  // Hinges
  'Romanian Deadlift (RDL)': 'rdl',
  'Dumbbell Romanian Deadlift': 'rdl',
  Deadlift: 'deadlift',
  'Trap Bar Deadlift': 'deadlift',
  'Sumo Deadlift': 'deadlift',
  'Kettlebell Deadlift': 'deadlift',
  'Rack Pulls': 'deadlift',
  'Good Mornings': 'goodmorning',
  'Band Good Morning': 'goodmorning',
  'Single Leg RDL': 'slrdl',
  'Kettlebell Swing': 'kb',
  'Single-Arm Kettlebell Swing': 'kb',
  // Split squats & lunges (stationary only — walking lunges leave the frame)
  'Bulgarian Split Squat': 'split',
  'Goblet Bulgarian Split Squat': 'split',
  'Barbell Bulgarian Split Squat': 'split',
  'Glute-Focused Bulgarian Split Squat': 'split',
  'Split Squat': 'split',
  Lunges: 'split',
  'Reverse Lunge': 'split',
  'TRX Suspended Lunge': 'split',
  'Cossack Squat': 'lateral',
  // Bridges & thrusts
  'Glute Bridge': 'bridge',
  'Barbell Glute Bridge': 'bridge',
  'Single Leg Glute Bridge': 'bridge',
  'Banded Glute Bridge': 'bridge',
  'Frog Pump': 'bridge',
  'Hip Thrust': 'bridge',
  'Dumbbell Hip Thrust': 'bridge',
  'B-Stance Hip Thrust': 'bridge',
  'Single-Leg Hip Thrust': 'bridge',
  // Holds
  Plank: 'plank',
  'Side Plank': 'sideplank',
  'Copenhagen Plank': 'sideplank',
  // Overhead press
  'Overhead Press': 'press',
  'Dumbbell Shoulder Press': 'press',
  'Arnold Press': 'press',
  'Kettlebell Overhead Press': 'press',
  'Behind the Neck Press': 'press',
  'Push Press': 'press',
  // Raises & shrugs
  'Dumbbell Lateral Raise': 'raise',
  'Band Lateral Raise': 'raise',
  'Seated Lateral Raise': 'raise',
  'Front Raise': 'raise',
  'Dumbbell Shrug': 'shrugs',
  'Barbell Shrug': 'shrugs',
  'Trap Bar Shrug': 'shrugs',
  'Upright Row': 'upright',
  'EZ-Bar Upright Row': 'upright',
  'Bent Over Rear Delt Raise': 'fly',
  // Arms
  'Barbell Curl': 'curl',
  'EZ-Bar Curl': 'curl',
  'Hammer Curls': 'curl',
  'Zottman Curl': 'curl',
  'Reverse Curl': 'curl',
  'Band Bicep Curl': 'curl',
  'Cable Curl': 'curl',
  'Cable Rope Hammer Curl': 'curl',
  'Overhead Tricep Extension': 'overhead',
  'EZ-Bar Overhead Triceps Extension': 'overhead',
  'Overhead Cable Triceps Extension': 'overhead',
  'Tricep Kickback': 'kickback',
  Skullcrusher: 'skull',
  // Dips
  Dips: 'dip',
  'Bench Dips': 'dip',
  'Chest Dips': 'dip',
  'Weighted Dip': 'dip',
  'Band-Assisted Dip': 'dip',
  // Pulls
  'Pull Up': 'pullup',
  'Chin-Up': 'pullup',
  'Wide-Grip Pull-Up': 'pullup',
  'Band-Assisted Pull-Up': 'pullup',
  'Weighted Pull-Up': 'pullup',
  'Assisted Pull-Up Machine': 'pullup',
  'Inverted Row': 'row',
  'Table Row': 'row',
  'TRX Row': 'row',
  'Barbell Row': 'bentrow',
  'Pendlay Row': 'bentrow',
  'T-Bar Row': 'bentrow',
  'Single Arm Dumbbell Row': 'bentrow',
  'Chest-Supported Row': 'bentrow',
  'Kettlebell Row': 'bentrow',
  'Landmine Row': 'bentrow',
  'Meadows Row': 'bentrow',
  'Seal Row': 'bentrow',
  // Bench pressing
  'Bench Press': 'bench',
  'Dumbbell Press': 'bench',
  'Incline Dumbbell Press': 'bench',
  'Incline Barbell Press': 'bench',
  'Decline Bench Press': 'bench',
  'Close Grip Bench Press': 'bench',
  'Guillotine Press': 'bench',
  'JM Press': 'bench',
  'Floor Press': 'bench',
  'Dumbbell Floor Press': 'bench',
  // Lower-body accessories & conditioning
  'Calf Raise': 'calf',
  'Standing Dumbbell Calf Raise': 'calf',
  'Donkey Calf Raise': 'calf',
  'Lying Leg Raise': 'legraise',
  'Hanging Leg Raise': 'hangraise',
  'Hanging Knee Raise': 'hangraise',
  'Toes-to-Bar': 'hangraise',
  'Jumping Jacks': 'jacks',
};

const normEnglish = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();
const normHebrew = (s: string): string => s.trim().replace(/\s+/g, ' ').replace(/['’׳]/g, '');

const MOVE_BY_ENGLISH_LOWER: Readonly<Record<string, MoveKind>> = Object.fromEntries(
  Object.entries(MOVE_BY_ENGLISH_NAME).map(([k, v]) => [normEnglish(k), v])
);

/** Exact Hebrew aliases for custom exercises without a catalog English half. */
const MOVE_BY_HEBREW_ALIAS: Readonly<Record<string, MoveKind>> = {
  // Squat
  סקוואט: 'squat',
  'סקוואט אחורי': 'squat',
  'סקוואט קדמי': 'squat',
  'סקוואט גביע': 'squat',
  'סקוואט משקל גוף': 'squat',
  'סקוואט סומו': 'squat',
  'סקוואט קופסה': 'squat',
  'סקוואט לספסל': 'squat',
  'סקוואט קפיצה': 'jumpsquat',
  'קפיצת סקוואט': 'jumpsquat',
  // Push-ups
  'שכיבות סמיכה': 'pushup',
  'שכיבת סמיכה': 'pushup',
  'שכיבות סמיכה יהלום': 'pushup',
  'שכיבות סמיכה בשיפוע': 'pushup',
  'שכיבות סמיכה בשיפוע חיובי': 'pushup',
  'שכיבות סמיכה על הברכיים': 'kneepush',
  'שכיבות סמיכה על ברכיים': 'kneepush',
  // Hinges
  'דדליפט רומני': 'rdl',
  'דדליפט רומני עם משקולות': 'rdl',
  דדליפט: 'deadlift',
  'דדליפט קלאסי': 'deadlift',
  'דדליפט סומו': 'deadlift',
  'דדליפט במוט משושה': 'deadlift',
  'דדליפט קטלבל': 'deadlift',
  'בוקר טוב': 'goodmorning',
  'גוד מורנינג': 'goodmorning',
  'דדליפט רומני ברגל אחת': 'slrdl',
  'דדליפט על רגל אחת': 'slrdl',
  'סווינג קטלבל': 'kb',
  'קטלבל סווינג': 'kb',
  'הנפת קטלבל': 'kb',
  // Split & lateral
  מכרעים: 'split',
  לאנגים: 'split',
  'מכרע סטטי': 'split',
  'מכרעים הפוכים': 'split',
  'בולגריאן ספליט סקוואט': 'split',
  'סקוואט בולגרי': 'split',
  'סקוואט קוזאק': 'lateral',
  'מכרע צידי': 'lateral',
  'מכרעים לצדדים': 'lateral',
  // Bridges & holds
  'גשר ישבן': 'bridge',
  'היפ תראסט': 'bridge',
  'דחיקת אגן': 'bridge',
  פלאנק: 'plank',
  'פלאנק קדמי': 'plank',
  'פלאנק צד': 'sideplank',
  'פלאנק צידי': 'sideplank',
  'פלאנק קופנהגן': 'sideplank',
  // Press, raises & shrugs
  'לחיצת כתפיים': 'press',
  'לחיצת כתפיים בעמידה': 'press',
  'לחיצת כתפיים עם משקולות': 'press',
  'לחיצת ארנולד': 'press',
  'הרחקה לצדדים': 'raise',
  'הרחקות לצדדים': 'raise',
  'הרמה לצדדים': 'raise',
  'הרמה לפנים': 'raise',
  שרוגים: 'shrugs',
  'הרמת כתפיים': 'shrugs',
  'משיכת כתפיים': 'shrugs',
  'חתירה אנכית': 'upright',
  'הרחקה אחורית בהטיה': 'fly',
  'פרפר אחורי בהטיה': 'fly',
  // Arms & dips
  'כפיפות מרפקים': 'curl',
  'כפיפת מרפקים': 'curl',
  'כפיפת מוט': 'curl',
  'כפיפות ידיים': 'curl',
  'כפיפת פטישים': 'curl',
  'כפיפות יד קדמית': 'curl',
  'פשיטת מרפקים מעל הראש': 'overhead',
  'פשיטה מעל הראש': 'overhead',
  קיקבק: 'kickback',
  'קיק-בק': 'kickback',
  'פשיטת מרפק לאחור': 'kickback',
  'לחיצה צרפתית': 'skull',
  מקבילים: 'dip',
  'מקבילים בין ספסלים': 'dip',
  'מקבילים לחזה': 'dip',
  // Pulls & bench
  מתח: 'pullup',
  'עליות מתח': 'pullup',
  'מתח באחיזה הפוכה': 'pullup',
  'מתח רחב': 'pullup',
  'חתירה הפוכה': 'row',
  'חתירה מתחת לשולחן': 'row',
  'חתירה במוט': 'bentrow',
  'חתירה בהטיה': 'bentrow',
  'חתירה ביד אחת': 'bentrow',
  'חתירה עם משקולת': 'bentrow',
  'חתירת פנדליי': 'bentrow',
  'חתירה עם קטלבל': 'bentrow',
  'לחיצת חזה': 'bench',
  'לחיצת חזה במוט': 'bench',
  'לחיצת חזה עם משקולות': 'bench',
  'לחיצת חזה בשיפוע': 'bench',
  'לחיצת חזה צרה': 'bench',
  'לחיצת רצפה': 'bench',
  // Lower accessories & conditioning
  'הרמת עקבים': 'calf',
  'הרמת תאומים': 'calf',
  'עליות תאומים': 'calf',
  'הרמת רגליים בשכיבה': 'legraise',
  'הרמת רגליים': 'legraise',
  'הרמת רגליים בתלייה': 'hangraise',
  'הרמת ברכיים בתלייה': 'hangraise',
  'רגליים למוט': 'hangraise',
  'קפיצות גק': 'jacks',
};

/** The movement family the camera can check for this exercise, or null. */
export function formCheckKindFor(name?: string | null): MoveKind | null {
  if (!name) return null;
  const idx = name.lastIndexOf('|');
  if (idx >= 0) {
    const english = normEnglish(name.slice(idx + 1));
    if (english) return MOVE_BY_ENGLISH_LOWER[english] ?? null;
    const hebrew = normHebrew(name.slice(0, idx));
    return MOVE_BY_HEBREW_ALIAS[hebrew] ?? null;
  }
  const trimmed = name.trim();
  if (!trimmed) return null;
  return (
    MOVE_BY_ENGLISH_LOWER[normEnglish(trimmed)] ?? MOVE_BY_HEBREW_ALIAS[normHebrew(trimmed)] ?? null
  );
}

/** How many of our catalog exercises the camera supports (for copy & tests). */
export const SUPPORTED_EXERCISE_COUNT = Object.keys(MOVE_BY_ENGLISH_NAME).length;

export interface KindSetup {
  /** Where the phone goes. 'any' = side or front, each checks different things. */
  readonly view: CameraView;
  /** Counted in seconds (plank) instead of reps. */
  readonly hold: boolean;
  /** Only the upper body has to be in frame. */
  readonly upperOnly: boolean;
  /** One line telling the trainee how to place the phone. */
  readonly tip: string;
}

const SIDE_FULL = 'להעמיד את הטלפון בגובה המותניים, 2–3 מטרים מהצד. כל הגוף צריך להיכנס לתמונה.';
const SIDE_LYING =
  'להעמיד את הטלפון על הרצפה, 2 מטרים מהצד. כל הגוף צריך להיכנס לתמונה — מהראש ועד כפות הרגליים.';
const FRONT_UPPER =
  'להעמיד את הטלפון מול הגוף, בגובה החזה. הראש, הכתפיים והידיים צריכים להיכנס לתמונה.';
const FRONT_FULL = 'להעמיד את הטלפון מול הגוף, 2–3 מטרים. כל הגוף צריך להיכנס לתמונה.';

export const KIND_SETUP: Readonly<Record<MoveKind, KindSetup>> = {
  squat: {
    view: 'any',
    hold: false,
    upperOnly: false,
    tip: 'מהצד הטלפון בודק עומק ונטייה; מלפנים — ברכיים. 2–3 מטרים, וכל הגוף בתמונה.',
  },
  jumpsquat: { view: 'any', hold: false, upperOnly: false, tip: FRONT_FULL },
  pushup: { view: 'side', hold: false, upperOnly: false, tip: SIDE_LYING },
  kneepush: { view: 'side', hold: false, upperOnly: false, tip: SIDE_LYING },
  rdl: { view: 'side', hold: false, upperOnly: false, tip: SIDE_FULL },
  deadlift: { view: 'side', hold: false, upperOnly: false, tip: SIDE_FULL },
  goodmorning: { view: 'side', hold: false, upperOnly: false, tip: SIDE_FULL },
  split: { view: 'side', hold: false, upperOnly: false, tip: SIDE_FULL },
  bridge: { view: 'side', hold: false, upperOnly: false, tip: SIDE_LYING },
  plank: { view: 'side', hold: true, upperOnly: false, tip: SIDE_LYING },
  sideplank: {
    view: 'any',
    hold: true,
    upperOnly: false,
    tip: 'להעמיד את הטלפון על הרצפה, 2 מטרים. כל הגוף צריך להיכנס לתמונה.',
  },
  press: { view: 'side', hold: false, upperOnly: false, tip: SIDE_FULL },
  raise: { view: 'front', hold: false, upperOnly: true, tip: FRONT_UPPER },
  shrugs: { view: 'front', hold: false, upperOnly: true, tip: FRONT_UPPER },
  curl: { view: 'side', hold: false, upperOnly: false, tip: SIDE_FULL },
  dip: { view: 'side', hold: false, upperOnly: false, tip: SIDE_FULL },
  overhead: { view: 'side', hold: false, upperOnly: false, tip: SIDE_FULL },
  pullup: {
    view: 'front',
    hold: false,
    upperOnly: true,
    tip: 'להעמיד את הטלפון מול המתח, נמוך ומוטה למעלה. הידיים על המוט והראש צריכים להיכנס לתמונה.',
  },
  row: { view: 'side', hold: false, upperOnly: false, tip: SIDE_LYING },
  jacks: { view: 'front', hold: false, upperOnly: false, tip: FRONT_FULL },
  calf: {
    view: 'side',
    hold: false,
    upperOnly: false,
    tip: 'להעמיד את הטלפון נמוך, 2 מטרים מהצד. הרגליים והעקבים צריכים להיראות היטב.',
  },
  lateral: { view: 'front', hold: false, upperOnly: false, tip: FRONT_FULL },
  legraise: { view: 'side', hold: false, upperOnly: false, tip: SIDE_LYING },
  bench: {
    view: 'side',
    hold: false,
    upperOnly: false,
    tip: 'להעמיד את הטלפון בגובה הספסל, 2 מטרים מהצד. הכתפיים, הידיים והאגן צריכים להיכנס לתמונה.',
  },
  bentrow: {
    view: 'side',
    hold: false,
    upperOnly: false,
    tip: 'להעמיד את הטלפון 2–3 מטרים מהצד. בחתירה ביד אחת — הצד של היד העובדת מול הטלפון.',
  },
  kb: { view: 'side', hold: false, upperOnly: false, tip: SIDE_FULL },
  slrdl: { view: 'side', hold: false, upperOnly: false, tip: SIDE_FULL },
  hangraise: {
    view: 'side',
    hold: false,
    upperOnly: false,
    tip: 'להעמיד את הטלפון 2–3 מטרים מהצד. כל הגוף, מהידיים על המוט ועד הרגליים, צריך להיכנס לתמונה.',
  },
  upright: { view: 'front', hold: false, upperOnly: false, tip: FRONT_FULL },
  fly: { view: 'side', hold: false, upperOnly: false, tip: SIDE_FULL },
  kickback: { view: 'side', hold: false, upperOnly: false, tip: SIDE_FULL },
  skull: {
    view: 'side',
    hold: false,
    upperOnly: false,
    tip: 'להעמיד את הטלפון בגובה הספסל, 2 מטרים מהצד. הכתפיים, הידיים והאגן צריכים להיכנס לתמונה.',
  },
};
