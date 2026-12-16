// ============================================================================
// formCheck/moves — which of OUR exercises the camera can watch, and how to
// set the phone up for each movement family.
// ----------------------------------------------------------------------------
// Keyed by the English half of the catalog's bilingual "עברית | English" name
// (the same key exerciseImages uses), with Hebrew aliases and a bilingual
// fallback classifier for custom gym variations. Non-stationary cardio,
// outdoor sports, stretching, carries, and locomotion stay excluded.
// ============================================================================

import { classifyExercise } from './exerciseClassifier';
import type { CameraView, MoveKind } from './rules';

const MOVE_BY_ENGLISH_NAME: Readonly<Record<string, MoveKind>> = {
  // Squat family — side view checks depth/lean/heels, front view checks knees.
  'Back Squat': 'squat',
  'Front Squat': 'squat',
  'Goblet Squat': 'squat',
  'Hack Squat': 'squat',
  'Sissy Squat': 'squat',
  'Kettlebell Goblet Squat': 'squat',
  'Kettlebell Thruster': 'squat',
  'Box Squat': 'squat',
  'Bodyweight Squat': 'squat',
  'Zercher Squat': 'squat',
  'Landmine Squat': 'squat',
  'Sandbag Squat': 'squat',
  'Dumbbell Sumo Squat': 'squat',
  'Double Kettlebell Front Squat': 'squat',
  'Smith Machine Squat': 'squat',
  'Pendulum Squat': 'squat',
  'Belt Squat': 'squat',
  'Pistol Squat': 'squat',
  'TRX Squat': 'squat',
  'Wall Ball': 'squat',
  'Jump Squat': 'jumpsquat',
  'Box Jump': 'jumpsquat',
  'Tuck Jump': 'jumpsquat',
  'Depth Jump': 'jumpsquat',
  Burpee: 'jumpsquat',

  // Push-ups
  'Push Up': 'pushup',
  'Incline Push-Up': 'pushup',
  'Diamond Push Up': 'pushup',
  'Banded Push-Up': 'pushup',
  'Plyo Push Up': 'pushup',
  'Pike Push-Up': 'pushup',
  'Archer Push-Up': 'pushup',
  'TRX Chest Press': 'pushup',

  // Hinges & kettlebell ballistics
  'Romanian Deadlift (RDL)': 'rdl',
  'Dumbbell Romanian Deadlift': 'rdl',
  'Cable Pull-Through': 'rdl',
  Deadlift: 'deadlift',
  'Trap Bar Deadlift': 'deadlift',
  'Sumo Deadlift': 'deadlift',
  'Kettlebell Deadlift': 'deadlift',
  'Rack Pulls': 'deadlift',
  'Power Clean': 'deadlift',
  'Power Snatch': 'deadlift',
  'Sandbag Clean': 'deadlift',
  'Sandbag Shouldering': 'deadlift',
  'Good Mornings': 'goodmorning',
  'Band Good Morning': 'goodmorning',
  Hyperextension: 'goodmorning',
  '45-Degree Hip Extension': 'goodmorning',
  'Kettlebell Windmill': 'goodmorning',
  'Single Leg RDL': 'slrdl',
  'Kettlebell Swing': 'kb',
  'Single-Arm Kettlebell Swing': 'kb',
  'Kettlebell Clean': 'kb',
  'Kettlebell Snatch': 'kb',
  'Medicine Ball Slam': 'kb',

  // Split squats, lunges & lateral lower-body
  'Bulgarian Split Squat': 'split',
  'Goblet Bulgarian Split Squat': 'split',
  'Barbell Bulgarian Split Squat': 'split',
  'Glute-Focused Bulgarian Split Squat': 'split',
  'Smith Machine Bulgarian Split Squat': 'split',
  'Split Squat': 'split',
  Lunges: 'split',
  'Reverse Lunge': 'split',
  'Curtsy Lunge': 'split',
  'Step Ups': 'split',
  'Split Jump': 'split',
  'TRX Suspended Lunge': 'split',
  'Cossack Squat': 'lateral',
  'Standing Hip Abduction': 'lateral',
  'Cable Hip Abduction': 'lateral',
  'Hip Abductor Machine': 'lateral',
  'Hip Adductor Machine': 'lateral',
  'Fire Hydrant': 'lateral',
  'Skater Jump': 'lateral',
  'Band Clamshell': 'lateral',

  // Bridges & hip thrusts
  'Glute Bridge': 'bridge',
  'Barbell Glute Bridge': 'bridge',
  'Single Leg Glute Bridge': 'bridge',
  'Banded Glute Bridge': 'bridge',
  'Frog Pump': 'bridge',
  'Hip Thrust': 'bridge',
  'Dumbbell Hip Thrust': 'bridge',
  'B-Stance Hip Thrust': 'bridge',
  'Single-Leg Hip Thrust': 'bridge',
  'Smith Machine Hip Thrust': 'bridge',
  'Hip Thrust Machine': 'bridge',
  'Reverse Hyperextension': 'bridge',
  'Donkey Kick': 'bridge',
  'Cable Kickback': 'bridge',
  'Glute Kickback Machine': 'bridge',

  // Lower-body machines (V4)
  'Leg Press': 'legpress',
  'Single Leg Press': 'legpress',
  'Leg Extension': 'legext',
  'Lying Leg Curl': 'legcurl',
  'Seated Leg Curl': 'legcurl',
  'Standing Leg Curl': 'legcurl',
  'Glute-Ham Raise': 'legcurl',
  'Nordic Hamstring Curl': 'legcurl',
  'TRX Hamstring Curl': 'legcurl',

  // Static holds (planks, wall sit, hollow body)
  Plank: 'plank',
  'Plank Shoulder Tap': 'plank',
  'Ab Wheel Rollout': 'plank',
  'Bird Dog': 'plank',
  'Mountain Climbers': 'plank',
  'Wall Handstand Hold': 'plank',
  'Side Plank': 'sideplank',
  'Copenhagen Plank': 'sideplank',
  'Dumbbell Side Bend': 'sideplank',
  'Wall Sit': 'wallsit',
  'Hollow Body Hold': 'hollowhold',
  'L-Sit': 'hollowhold',
  'Tuck Front Lever': 'hollowhold',
  Superman: 'hollowhold',

  // Overhead press
  'Overhead Press': 'press',
  'Dumbbell Shoulder Press': 'press',
  'Machine Shoulder Press': 'press',
  'Smith Machine Shoulder Press': 'press',
  'Arnold Press': 'press',
  'Kettlebell Overhead Press': 'press',
  'Behind the Neck Press': 'press',
  'Push Press': 'press',
  'Clean and Jerk': 'press',
  'Landmine Press': 'press',
  'Single-Arm Landmine Press': 'press',
  'Handstand Push-Up': 'press',
  'Turkish Get-Up': 'press',

  // Raises, shrugs, rear delts & face pulls
  'Dumbbell Lateral Raise': 'raise',
  'Cable Lateral Raise': 'raise',
  'Band Lateral Raise': 'raise',
  'Seated Lateral Raise': 'raise',
  'Machine Lateral Raise': 'raise',
  'Front Raise': 'raise',
  'Incline Y-Raise': 'raise',
  'TRX Y-Raise': 'raise',
  'Kettlebell Halo': 'raise',
  'Dumbbell Shrug': 'shrugs',
  'Barbell Shrug': 'shrugs',
  'Trap Bar Shrug': 'shrugs',
  'Upright Row': 'upright',
  'EZ-Bar Upright Row': 'upright',
  'High Pull': 'upright',
  'Bent Over Rear Delt Raise': 'fly',
  'Reverse Pec Deck': 'fly',
  'Reverse Cable Fly': 'fly',
  'Band Pull-Apart': 'fly',
  'Face Pull': 'facepull',
  'Band Face Pull': 'facepull',

  // Arms: biceps & triceps
  'Barbell Curl': 'curl',
  'EZ-Bar Curl': 'curl',
  'EZ-Bar Drag Curl': 'curl',
  'Hammer Curls': 'curl',
  'Preacher Curl': 'curl',
  'Machine Preacher Curl': 'curl',
  'Incline Dumbbell Curl': 'curl',
  'Concentration Curl': 'curl',
  'Spider Curl': 'curl',
  'Zottman Curl': 'curl',
  'Reverse Curl': 'curl',
  'Band Bicep Curl': 'curl',
  'Cable Curl': 'curl',
  'Bayesian Cable Curl': 'curl',
  'Cable Rope Hammer Curl': 'curl',
  'Wrist Curls': 'curl',
  'Reverse Wrist Curl': 'curl',
  '21s': 'curl',
  'Tricep Pushdown': 'pushdown',
  'Rope Pushdown': 'pushdown',
  'Single Arm Pushdown': 'pushdown',
  'Band Tricep Pushdown': 'pushdown',
  'Triceps Extension Machine': 'pushdown',
  'Overhead Tricep Extension': 'overhead',
  'EZ-Bar Overhead Triceps Extension': 'overhead',
  'Overhead Cable Triceps Extension': 'overhead',
  'Tricep Kickback': 'kickback',
  Skullcrusher: 'skull',
  'Dumbbell Pullover': 'skull',

  // Dips
  Dips: 'dip',
  'Bench Dips': 'dip',
  'Chest Dips': 'dip',
  'Weighted Dip': 'dip',
  'Negative Dip': 'dip',
  'Band-Assisted Dip': 'dip',
  'Assisted Dip Machine': 'dip',

  // Vertical pulls: pull-ups & lat pulldowns
  'Pull Up': 'pullup',
  'Chin-Up': 'pullup',
  'Wide-Grip Pull-Up': 'pullup',
  'Band-Assisted Pull-Up': 'pullup',
  'Weighted Pull-Up': 'pullup',
  'Negative Pull-Up': 'pullup',
  'Scapular Pull-Up': 'pullup',
  'Assisted Pull-Up Machine': 'pullup',
  'Muscle-Up': 'pullup',
  'Dead Hang': 'pullup',
  'Lat Pulldown': 'pulldown',
  'V-Bar Pulldown': 'pulldown',
  'Straight Arm Pulldown': 'pulldown',
  'Reverse Grip Pulldown': 'pulldown',
  'Neutral-Grip Lat Pulldown': 'pulldown',

  // Horizontal pulls: inverted, bent-over, and cable/machine rows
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
  'Seated Cable Row Close Grip': 'cablerow',
  'Seated Cable Row Wide Grip': 'cablerow',
  'Single Arm Cable Row': 'cablerow',
  'Seated Row Machine': 'cablerow',
  'Band Row': 'cablerow',
  Woodchoppers: 'cablerow',

  // Chest pressing & flies
  'Bench Press': 'bench',
  'Dumbbell Press': 'bench',
  'Incline Dumbbell Press': 'bench',
  'Incline Barbell Press': 'bench',
  'Decline Bench Press': 'bench',
  'Close Grip Bench Press': 'bench',
  'Guillotine Press': 'bench',
  'Svend Press': 'bench',
  'JM Press': 'bench',
  'Floor Press': 'bench',
  'Dumbbell Floor Press': 'bench',
  'Hammer Strength Chest Press': 'bench',
  'Chest Press Machine': 'bench',
  'Incline Chest Press Machine': 'bench',
  'Smith Machine Bench Press': 'bench',
  'Smith Machine Incline Press': 'bench',
  'Medicine Ball Chest Pass': 'bench',
  'Pallof Press': 'bench',
  'Cable Fly': 'chestfly',
  'High Cable Crossover': 'chestfly',
  'Low Cable Crossover': 'chestfly',
  'Pec Deck': 'chestfly',
  'Dumbbell Fly': 'chestfly',
  'Incline Dumbbell Fly': 'chestfly',

  // Lower-body accessories, core reps & conditioning
  'Calf Raise': 'calf',
  'Seated Calf Raise': 'calf',
  'Leg Press Calf Raise': 'calf',
  'Standing Dumbbell Calf Raise': 'calf',
  'Donkey Calf Raise': 'calf',
  'Smith Machine Calf Raise': 'calf',
  'Tibialis Raise': 'calf',
  'Pogo Hops': 'calf',
  'Lying Leg Raise': 'legraise',
  'Dragon Flag': 'legraise',
  'Hanging Leg Raise': 'hangraise',
  'Hanging Knee Raise': 'hangraise',
  'Toes-to-Bar': 'hangraise',
  'Hanging Windshield Wiper': 'hangraise',
  Crunch: 'crunch',
  'Cable Crunch': 'crunch',
  'Bicycle Crunch': 'crunch',
  'Reverse Crunch': 'crunch',
  'Ab Crunch Machine': 'crunch',
  'Russian Twist': 'crunch',
  'Medicine Ball Russian Twist': 'crunch',
  'Dead Bug': 'crunch',
  'TRX Pike': 'crunch',
  'Landmine Rotation': 'crunch',
  'Rotational Medicine Ball Throw': 'crunch',
  'Jumping Jacks': 'jacks',
};

const normEnglish = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();
const normHebrew = (s: string): string =>
  s.trim().replace(/\s+/g, ' ').replace(/['’׳]/g, '').toLowerCase();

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
  'סקוואט בסמית': 'squat',
  'סקוואט אקדח': 'squat',
  'סקוואט האק': 'squat',
  'האק סקוואט': 'squat',
  'סקוואט מטוטלת': 'squat',
  'בלט סקוואט': 'squat',
  'סיסי סקוואט': 'squat',
  'סקוואט זרכר': 'squat',
  'סקוואט לנדמיין': 'squat',
  'סקוואט קפיצה': 'jumpsquat',
  'קפיצת סקוואט': 'jumpsquat',
  'קפיצה לקופסה': 'jumpsquat',
  ברפי: 'jumpsquat',

  // Push-ups
  'שכיבות סמיכה': 'pushup',
  'שכיבת סמיכה': 'pushup',
  'שכיבות סמיכה יהלום': 'pushup',
  'שכיבות סמיכה בשיפוע': 'pushup',
  'שכיבות סמיכה בשיפוע חיובי': 'pushup',
  'שכיבות סמיכה פייק': 'pushup',
  'שכיבות סמיכה קשת': 'pushup',
  'שכיבות סמיכה נפיצות': 'pushup',
  'שכיבות סמיכה על הברכיים': 'kneepush',
  'שכיבות סמיכה על ברכיים': 'kneepush',

  // Hinges & ballistics
  'דדליפט רומני': 'rdl',
  'דדליפט רומני עם משקולות': 'rdl',
  'פול-תרו בכבל': 'rdl',
  דדליפט: 'deadlift',
  'דדליפט קלאסי': 'deadlift',
  'דדליפט סומו': 'deadlift',
  'דדליפט במוט משושה': 'deadlift',
  'דדליפט קטלבל': 'deadlift',
  'ראק פולס': 'deadlift',
  'בוקר טוב': 'goodmorning',
  'גוד מורנינג': 'goodmorning',
  'פשיטת גב': 'goodmorning',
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
  'מכרע קרטסי': 'split',
  'עלייה על מדרגה': 'split',
  'בולגריאן ספליט סקוואט': 'split',
  'סקוואט בולגרי': 'split',
  'סקוואט קוזאק': 'lateral',
  'מכרע צידי': 'lateral',
  'מכרעים לצדדים': 'lateral',
  'הרחקת ירך במכונה': 'lateral',
  'קירוב ירך במכונה': 'lateral',

  // Bridges & hip thrusts
  'גשר ישבן': 'bridge',
  'היפ תראסט': 'bridge',
  'היפ תראסט במכונה': 'bridge',
  'היפ תראסט בסמית': 'bridge',
  'דחיקת אגן': 'bridge',
  'דחיפת ירך': 'bridge',
  'דחיקת ירך': 'bridge',
  'בעיטה אחורית בכבל': 'bridge',
  'בעיטת חמור': 'bridge',

  // Lower-body machines (V4)
  'לחיצת רגליים': 'legpress',
  'לחיצת רגליים ברגל אחת': 'legpress',
  'לג פרס': 'legpress',
  'פשיטת ברכיים': 'legext',
  'פשיטת ברכיים במכונה': 'legext',
  'לג אקסטנשן': 'legext',
  'כפיפת ברכיים': 'legcurl',
  'כפיפת ברכיים בשכיבה': 'legcurl',
  'כפיפת ברכיים בישיבה': 'legcurl',
  'כפיפת ברכיים בעמידה': 'legcurl',
  'לג קרל': 'legcurl',
  'כפיפה נורדית': 'legcurl',

  // Holds
  פלאנק: 'plank',
  'פלאנק קדמי': 'plank',
  'גלגלת בטן': 'plank',
  'פלאנק צד': 'sideplank',
  'פלאנק צידי': 'sideplank',
  'פלאנק קופנהגן': 'sideplank',
  'ישיבת קיר': 'wallsit',
  'סקוואט קיר': 'wallsit',
  'החזקת סירה': 'hollowhold',
  'הולו הולד': 'hollowhold',
  'החזקת L': 'hollowhold',

  // Press, raises, shrugs & face pull
  'לחיצת כתפיים': 'press',
  'לחיצת כתפיים בעמידה': 'press',
  'לחיצת כתפיים עם משקולות': 'press',
  'לחיצת כתפיים במכונה': 'press',
  'לחיצת כתפיים בסמית': 'press',
  'לחיצת ארנולד': 'press',
  'פוש פרס': 'press',
  'לחיצת לנדמיין': 'press',
  'הרחקה לצדדים': 'raise',
  'הרחקות לצדדים': 'raise',
  'הרחקה לצדדים בכבל': 'raise',
  'הרחקה לצדדים במכונה': 'raise',
  'הרמה לצדדים': 'raise',
  'הרמה לפנים': 'raise',
  שרוגים: 'shrugs',
  'הרמת כתפיים': 'shrugs',
  'משיכת כתפיים': 'shrugs',
  'חתירה אנכית': 'upright',
  'משיכה גבוהה': 'upright',
  'הרחקה אחורית בהטיה': 'fly',
  'פרפר אחורי בהטיה': 'fly',
  'פרפר הפוך במכונה': 'fly',
  'הרחקה אופקית בכבל': 'fly',
  'פתיחת גומייה': 'fly',
  'פייס פול': 'facepull',
  'משיכה לפנים': 'facepull',
  'משיכה לפנים בכבל': 'facepull',
  'משיכה לפנים בגומייה': 'facepull',

  // Arms & dips
  'כפיפות מרפקים': 'curl',
  'כפיפת מרפקים': 'curl',
  'כפיפת מרפקים בכבל': 'curl',
  'כפיפת מוט': 'curl',
  'כפיפות ידיים': 'curl',
  'כפיפת פטישים': 'curl',
  'כפיפת פטישים בחבל': 'curl',
  'כפיפות יד קדמית': 'curl',
  'כפיפה בכיסא כומר': 'curl',
  'כפיפת ריכוז': 'curl',
  'כפיפת עכביש': 'curl',
  'כפיפת זוטמן': 'curl',
  'כפיפת בייזיאן': 'curl',
  'פשיטת מרפקים בכבל': 'pushdown',
  'פשיטת מרפקים עם חבל': 'pushdown',
  'פשיטה עם חבל': 'pushdown',
  פושדאון: 'pushdown',
  'פושדאון בחבל': 'pushdown',
  'פשיטת מרפקים ביד אחת בכבל': 'pushdown',
  'פשיטת מרפקים במכונה': 'pushdown',
  'פשיטת מרפקים בגומייה': 'pushdown',
  'פשיטת מרפקים מעל הראש': 'overhead',
  'פשיטת מרפקים מעל הראש בכבל': 'overhead',
  'פשיטה מעל הראש': 'overhead',
  קיקבק: 'kickback',
  'קיק-בק': 'kickback',
  'פשיטת מרפק לאחור': 'kickback',
  'לחיצה צרפתית': 'skull',
  'פול-אובר': 'skull',
  מקבילים: 'dip',
  'מקבילים בין ספסלים': 'dip',
  'מקבילים לחזה': 'dip',
  'מקבילים רחב': 'dip',
  'מקבילים עם משקל': 'dip',

  // Vertical & horizontal pulls
  מתח: 'pullup',
  'עליות מתח': 'pullup',
  'מתח באחיזה הפוכה': 'pullup',
  'מתח רחב': 'pullup',
  'מתח עם משקל': 'pullup',
  'עליית כוח': 'pullup',
  'דד הנג': 'pullup',
  'תלייה על מתח': 'pullup',
  'פולי עליון': 'pulldown',
  'משיכת פולי': 'pulldown',
  'משיכת פולי עליון': 'pulldown',
  'משיכת פולי עליון במשולש': 'pulldown',
  'משיכת פולי באחיזה הפוכה': 'pulldown',
  'משיכת פולי באחיזה ניטרלית': 'pulldown',
  'פול-אובר בכבל': 'pulldown',
  'חתירה הפוכה': 'row',
  'חתירה מתחת לשולחן': 'row',
  'חתירה ברצועות TRX': 'row',
  'חתירה במוט': 'bentrow',
  'חתירה בהטיה': 'bentrow',
  'חתירה ביד אחת': 'bentrow',
  'חתירה עם משקולת': 'bentrow',
  'חתירת פנדליי': 'bentrow',
  'חתירה בטי-בר': 'bentrow',
  'חתירה עם תמיכת חזה': 'bentrow',
  'חתירה עם קטלבל': 'bentrow',
  'חתירה בישיבה': 'cablerow',
  'חתירה בכבל': 'cablerow',
  'חתירה בכבל בישיבה': 'cablerow',
  'חתירה בכבל ביד אחת': 'cablerow',
  'חתירה במכונה': 'cablerow',
  'חתירה במכונה בישיבה': 'cablerow',
  'חתירה בגומייה': 'cablerow',

  // Chest pressing & flies
  'לחיצת חזה': 'bench',
  'לחיצת חזה במוט': 'bench',
  'לחיצת חזה עם משקולות': 'bench',
  'לחיצת חזה בשיפוע': 'bench',
  'לחיצת חזה בשיפוע חיובי': 'bench',
  'לחיצת חזה בשיפוע שלילי': 'bench',
  'לחיצת חזה צרה': 'bench',
  'לחיצת חזה במכונה': 'bench',
  'לחיצת חזה בסמית': 'bench',
  'לחיצת חזה במכונת האמר': 'bench',
  'לחיצת רצפה': 'bench',
  'פרפר בכבל': 'chestfly',
  'פרפר בכבלים': 'chestfly',
  'פרפר במכונה': 'chestfly',
  'פרפר עם משקולות': 'chestfly',
  'פרפר בשיפוע חיובי': 'chestfly',
  'קרוס אובר': 'chestfly',

  // Lower accessories, core reps & conditioning
  'הרמת עקבים': 'calf',
  'הרמת עקבים בישיבה': 'calf',
  'הרמת תאומים': 'calf',
  'עליות תאומים': 'calf',
  'הרמת רגליים בשכיבה': 'legraise',
  'הרמת רגליים': 'legraise',
  'הרמת רגליים בתלייה': 'hangraise',
  'הרמת ברכיים בתלייה': 'hangraise',
  'רגליים למוט': 'hangraise',
  'כפיפות בטן': 'crunch',
  'כפיפות בטן בכבל': 'crunch',
  'כפיפות בטן במכונה': 'crunch',
  'כפיפות בטן אופניים': 'crunch',
  'כפיפות בטן הפוכות': 'crunch',
  'טוויסט רוסי': 'crunch',
  'באג מת': 'crunch',
  'קפיצות גק': 'jacks',
};

const MOVE_BY_HEBREW_NORM: Readonly<Record<string, MoveKind>> = Object.fromEntries(
  Object.entries(MOVE_BY_HEBREW_ALIAS).map(([k, v]) => [normHebrew(k), v])
);

export interface ExactMoveMatch {
  readonly kind: MoveKind;
  readonly confidence: 'exact' | 'alias';
}

/** Exact English catalog or Hebrew alias lookup (no fuzzy inference). */
export function lookupExactMove(name?: string | null): ExactMoveMatch | null {
  if (!name) return null;
  const idx = name.lastIndexOf('|');
  if (idx >= 0) {
    const english = normEnglish(name.slice(idx + 1));
    if (english) {
      const hit = MOVE_BY_ENGLISH_LOWER[english];
      if (hit) return { kind: hit, confidence: 'exact' };
    }
    const hebrew = normHebrew(name.slice(0, idx));
    if (hebrew) {
      const hit = MOVE_BY_HEBREW_NORM[hebrew];
      if (hit) return { kind: hit, confidence: 'alias' };
    }
    return null;
  }
  const trimmed = name.trim();
  if (!trimmed) return null;
  const engHit = MOVE_BY_ENGLISH_LOWER[normEnglish(trimmed)];
  if (engHit) return { kind: engHit, confidence: 'exact' };
  const hebHit = MOVE_BY_HEBREW_NORM[normHebrew(trimmed)];
  if (hebHit) return { kind: hebHit, confidence: 'alias' };
  return null;
}

/** The movement family the camera can check for this exercise, or null. */
export function formCheckKindFor(name?: string | null): MoveKind | null {
  if (!name) return null;
  const exact = lookupExactMove(name);
  if (exact) return exact.kind;
  return classifyExercise(name)?.kind ?? null;
}

/** How many of our catalog exercises the camera supports (for copy & tests). */
export const SUPPORTED_EXERCISE_COUNT = Object.keys(MOVE_BY_ENGLISH_NAME).length;

export interface KindSetup {
  /** Where the phone goes. 'any' = side or front, each checks different things. */
  readonly view: CameraView;
  /** Counted in seconds (plank, wall sit, hollow hold) instead of reps. */
  readonly hold: boolean;
  /** Only the upper body has to be in frame. */
  readonly upperOnly: boolean;
  /** Which body region must stay in frame for reliable joint tracking. */
  readonly partialBody: 'upper' | 'lower' | 'full';
  /** One line telling the trainee how to place the phone. */
  readonly tip: string;
}

const SIDE_FULL = 'להעמיד את הטלפון בגובה המותניים, 2–3 מטרים מהצד. כל הגוף צריך להיכנס לתמונה.';
const SIDE_LYING =
  'להעמיד את הטלפון על הרצפה, 2 מטרים מהצד. כל הגוף צריך להיכנס לתמונה — מהראש ועד כפות הרגליים.';
const FRONT_UPPER =
  'להעמיד את הטלפון מול הגוף, בגובה החזה. אפשר לצלם פלג גוף עליון בלבד — הראש, הכתפיים והידיים בתמונה.';
const SIDE_UPPER =
  'להעמיד את הטלפון בגובה החזה, 1.5–2 מטרים מהצד. אפשר לצלם פלג גוף עליון בלבד — הכתפיים, המרפקים והאגן בתמונה.';
const SIDE_LOWER =
  'להעמיד את הטלפון נמוך, 1.5–2 מטרים מהצד. אפשר לצלם פלג גוף תחתון בלבד — הירך, הברך והקרסול בתמונה.';
const FRONT_FULL = 'להעמיד את הטלפון מול הגוף, 2–3 מטרים. כל הגוף צריך להיכנס לתמונה.';

export const KIND_SETUP: Readonly<Record<MoveKind, KindSetup>> = {
  squat: {
    view: 'any',
    hold: false,
    upperOnly: false,
    partialBody: 'full',
    tip: 'מהצד הטלפון בודק עומק ונטייה; מלפנים — ברכיים. 2–3 מטרים, וכל הגוף בתמונה.',
  },
  jumpsquat: { view: 'any', hold: false, upperOnly: false, partialBody: 'full', tip: FRONT_FULL },
  pushup: { view: 'side', hold: false, upperOnly: false, partialBody: 'full', tip: SIDE_LYING },
  kneepush: { view: 'side', hold: false, upperOnly: false, partialBody: 'full', tip: SIDE_LYING },
  rdl: { view: 'side', hold: false, upperOnly: false, partialBody: 'full', tip: SIDE_FULL },
  deadlift: { view: 'side', hold: false, upperOnly: false, partialBody: 'full', tip: SIDE_FULL },
  goodmorning: { view: 'side', hold: false, upperOnly: false, partialBody: 'full', tip: SIDE_FULL },
  split: { view: 'side', hold: false, upperOnly: false, partialBody: 'full', tip: SIDE_FULL },
  bridge: { view: 'side', hold: false, upperOnly: false, partialBody: 'full', tip: SIDE_LYING },
  plank: { view: 'side', hold: true, upperOnly: false, partialBody: 'full', tip: SIDE_LYING },
  sideplank: {
    view: 'any',
    hold: true,
    upperOnly: false,
    partialBody: 'full',
    tip: 'להעמיד את הטלפון על הרצפה, 2 מטרים. כל הגוף צריך להיכנס לתמונה.',
  },
  press: {
    view: 'side',
    hold: false,
    upperOnly: false,
    partialBody: 'upper',
    tip: 'להעמיד את הטלפון בגובה המותניים, 2 מטרים מהצד. אפשר לצלם פלג גוף עליון עד האגן, כולל ידיים מעל הראש.',
  },
  raise: { view: 'front', hold: false, upperOnly: true, partialBody: 'upper', tip: FRONT_UPPER },
  shrugs: { view: 'front', hold: false, upperOnly: true, partialBody: 'upper', tip: FRONT_UPPER },
  curl: { view: 'side', hold: false, upperOnly: false, partialBody: 'upper', tip: SIDE_UPPER },
  dip: { view: 'side', hold: false, upperOnly: false, partialBody: 'upper', tip: SIDE_UPPER },
  overhead: { view: 'side', hold: false, upperOnly: false, partialBody: 'upper', tip: SIDE_UPPER },
  pullup: {
    view: 'front',
    hold: false,
    upperOnly: true,
    partialBody: 'upper',
    tip: 'להעמיד את הטלפון מול המתח, נמוך ומוטה למעלה. מספיק שפלג הגוף העליון והידיים על המוט בתמונה.',
  },
  row: { view: 'side', hold: false, upperOnly: false, partialBody: 'full', tip: SIDE_LYING },
  jacks: { view: 'front', hold: false, upperOnly: false, partialBody: 'full', tip: FRONT_FULL },
  calf: {
    view: 'side',
    hold: false,
    upperOnly: false,
    partialBody: 'lower',
    tip: 'להעמיד את הטלפון נמוך, 2 מטרים מהצד. מספיק שהרגליים והעקבים ייראו היטב בתמונה.',
  },
  lateral: { view: 'front', hold: false, upperOnly: false, partialBody: 'full', tip: FRONT_FULL },
  legraise: { view: 'side', hold: false, upperOnly: false, partialBody: 'full', tip: SIDE_LYING },
  bench: {
    view: 'side',
    hold: false,
    upperOnly: false,
    partialBody: 'upper',
    tip: 'להעמיד את הטלפון בגובה הספסל, 2 מטרים מהצד. הכתפיים, הידיים והאגן צריכים להיכנס לתמונה.',
  },
  bentrow: {
    view: 'side',
    hold: false,
    upperOnly: false,
    partialBody: 'upper',
    tip: 'להעמיד את הטלפון 2 מטרים מהצד — אפשר לצלם מפלג הגוף העליון ועד האגן. בחתירה ביד אחת — הצד העובד מול הטלפון.',
  },
  kb: { view: 'side', hold: false, upperOnly: false, partialBody: 'full', tip: SIDE_FULL },
  slrdl: { view: 'side', hold: false, upperOnly: false, partialBody: 'full', tip: SIDE_FULL },
  hangraise: {
    view: 'side',
    hold: false,
    upperOnly: false,
    partialBody: 'full',
    tip: 'להעמיד את הטלפון 2–3 מטרים מהצד. כל הגוף, מהידיים על המוט ועד הרגליים, צריך להיכנס לתמונה.',
  },
  upright: {
    view: 'front',
    hold: false,
    upperOnly: false,
    partialBody: 'upper',
    tip: FRONT_UPPER,
  },
  fly: { view: 'side', hold: false, upperOnly: false, partialBody: 'upper', tip: SIDE_UPPER },
  kickback: { view: 'side', hold: false, upperOnly: false, partialBody: 'upper', tip: SIDE_UPPER },
  skull: {
    view: 'side',
    hold: false,
    upperOnly: false,
    partialBody: 'upper',
    tip: 'להעמיד את הטלפון בגובה הספסל, 2 מטרים מהצד. הכתפיים, הידיים והאגן צריכים להיכנס לתמונה.',
  },
  // ---- New V4 families (11) ----
  pulldown: {
    view: 'side',
    hold: false,
    upperOnly: true,
    partialBody: 'upper',
    tip: 'להעמיד את הטלפון 1.5–2 מטרים מהצד בגובה הכתפיים. אפשר לצלם פלג גוף עליון בלבד — מהידיים למעלה ועד האגן.',
  },
  cablerow: {
    view: 'side',
    hold: false,
    upperOnly: true,
    partialBody: 'upper',
    tip: 'להעמיד את הטלפון 1.5–2 מטרים מהצד בגובה המושב. מספיק שפלג הגוף העליון והזרועות בתמונה.',
  },
  pushdown: {
    view: 'side',
    hold: false,
    upperOnly: true,
    partialBody: 'upper',
    tip: 'להעמיד את הטלפון 1.5 מטרים מהצד בגובה המרפקים. אפשר לצלם פלג גוף עליון בלבד.',
  },
  facepull: {
    view: 'side',
    hold: false,
    upperOnly: true,
    partialBody: 'upper',
    tip: 'להעמיד את הטלפון 1.5 מטרים מהצד בגובה הכתפיים. אפשר לצלם פלג גוף עליון בלבד — כתפיים, מרפקים וידיים בתמונה.',
  },
  chestfly: {
    view: 'front',
    hold: false,
    upperOnly: true,
    partialBody: 'upper',
    tip: 'להעמיד את הטלפון מול הגוף בגובה החזה. אפשר לצלם פלג גוף עליון בלבד כשהזרועות הפתוחות נכנסות לתמונה.',
  },
  legpress: {
    view: 'side',
    hold: false,
    upperOnly: false,
    partialBody: 'lower',
    tip: SIDE_LOWER,
  },
  legext: {
    view: 'side',
    hold: false,
    upperOnly: false,
    partialBody: 'lower',
    tip: SIDE_LOWER,
  },
  legcurl: {
    view: 'side',
    hold: false,
    upperOnly: false,
    partialBody: 'lower',
    tip: 'להעמיד את הטלפון בגובה המיטה או המושב, 1.5–2 מטרים מהצד. מספיק שהאגן, הברך והקרסול בתמונה.',
  },
  crunch: {
    view: 'side',
    hold: false,
    upperOnly: false,
    partialBody: 'full',
    tip: 'להעמיד את הטלפון נמוך על הרצפה, 2 מטרים מהצד. הגב, האגן והברכיים הכפופות צריכים להיראות בתמונה.',
  },
  wallsit: {
    view: 'side',
    hold: true,
    upperOnly: false,
    partialBody: 'lower',
    tip: 'להעמיד את הטלפון נמוך, 2 מטרים מהצד. מספיק שהגב מול הקיר, האגן, הברכיים והקרסוליים בתמונה.',
  },
  hollowhold: {
    view: 'side',
    hold: true,
    upperOnly: false,
    partialBody: 'full',
    tip: SIDE_LYING,
  },
};
