// ============================================================================
// Sports and classes — the activities /cardio logs, as catalog exercises
// ============================================================================
// Batch 47 taught the cardio screens yoga, padel, boxing and the rest, but the
// catalog had no entry for them, so they could be logged from /cardio and NOT
// added as an exercise inside a workout. Each name here is the activity's
// `catalogName` in utils/cardio/activities.ts, character for character: that
// table maps the name back to the activity, so the exercise asks for minutes
// and effort instead of kg x reps. NEVER edit a shipped name.

import type { CatalogExercise } from './types';

/** Fields every sport shares: one effort, logged by time, nothing pressed or pulled. */
const SPORT = {
  muscleGroup: 'Cardio',
  mechanic: 'compound',
  primaryMuscle: 'cardio',
  tempo: 'steady',
  defaultRestTime: 0,
  defaultSets: 1,
  trackingType: 'cardio',
  equipment: 'bodyweight',
} as const;

export const SPORT_EXERCISES: CatalogExercise[] = [
  // ------------------------------------------------------------ studio classes
  {
    ...SPORT,
    name: 'יוגה | Yoga',
    cardioActivity: 'yoga',
    level: 'beginner',
    category: 'flexibility',
    notes: 'שיעור או תרגול עצמי: גמישות, יציבה ונשימה, וגם לא מעט כוח.',
    tutorialText:
      'רשמו את משך התרגול ואת תחושת המאמץ בסופו. בתרגול דינמי כמו ויניאסה המאמץ גבוה יותר, ובתרגול רך הוא נמוך.',
    secondaryMuscles: ['Core', 'Hamstrings', 'Shoulders'],
  },
  {
    ...SPORT,
    name: 'פילאטיס | Pilates',
    cardioActivity: 'pilates',
    level: 'beginner',
    category: 'flexibility',
    notes: 'חיזוק הליבה ושליטה בתנועה, על מזרן או על מכשיר רפורמר.',
    tutorialText:
      'רשמו את משך השיעור ואת תחושת המאמץ. שיעור רפורמר עם התנגדות כבדה מרגיש לרוב קשה יותר משיעור מזרן.',
    secondaryMuscles: ['Core', 'Glutes'],
  },
  {
    ...SPORT,
    name: 'מתיחות ומוביליטי | Stretching & Mobility',
    cardioActivity: 'stretching',
    level: 'beginner',
    category: 'flexibility',
    notes: 'סשן שלם של מתיחות או מוביליטי, ליום מנוחה או לסוף אימון.',
    tutorialText:
      'רשמו כמה זמן נמשך הסשן כולו. למתיחה אחת בתוך אימון, בחרו את המתיחה עצמה מהספרייה.',
    secondaryMuscles: ['Hamstrings', 'Shoulders'],
  },
  {
    ...SPORT,
    name: 'ריקוד וזומבה | Dance & Zumba',
    cardioActivity: 'dance',
    level: 'beginner',
    category: 'cardio',
    notes: 'אירובי בקצב של מוזיקה. מעלה דופק בלי להרגיש כמו אימון.',
    tutorialText:
      'רשמו את משך השיעור ואת תחושת המאמץ. שיעור זומבה רצוף הוא לרוב מאמץ בינוני עד גבוה.',
    secondaryMuscles: ['Quads', 'Calves', 'Core'],
  },
  {
    ...SPORT,
    name: 'קרוספיט ופונקציונלי | CrossFit & Functional',
    cardioActivity: 'crossfit',
    level: 'intermediate',
    category: 'cardio',
    tempo: 'interval',
    notes: 'שיעור שמשלב כוח וקרדיו בקצב גבוה: אימון היום, מעגל או אימון פונקציונלי.',
    tutorialText:
      'רשמו את משך השיעור כולו ואת תחושת המאמץ. כדי לעקוב גם אחרי המשקלים, הוסיפו לאימון את התרגילים עצמם.',
    secondaryMuscles: ['Quads', 'Glutes', 'Shoulders', 'Core'],
  },
  {
    ...SPORT,
    name: 'אגרוף ואומנויות לחימה | Boxing & Martial Arts',
    cardioActivity: 'combat',
    level: 'intermediate',
    category: 'cardio',
    tempo: 'interval',
    notes: 'אגרוף, קיקבוקס, קרב מגע ודומיהם: דופק גבוה, כתפיים וליבה.',
    tutorialText: 'רשמו את משך האימון ואת תחושת המאמץ. סבבים על שק או ספארינג הם לרוב מאמץ גבוה.',
    secondaryMuscles: ['Shoulders', 'Core', 'Calves'],
  },

  // ----------------------------------------------------------- water and snow
  {
    ...SPORT,
    name: 'גלישת סאפ | Stand Up Paddling',
    cardioActivity: 'sup',
    level: 'beginner',
    category: 'cardio',
    notes: 'חתירה בעמידה על גלשן: שיווי משקל, ליבה וגב.',
    tutorialText:
      'רשמו את משך היציאה, ואם השעון מדד מרחק, גם אותו. מים פתוחים ורוח נגדית מעלים את המאמץ.',
    secondaryMuscles: ['Core', 'Lats', 'Shoulders'],
  },
  {
    ...SPORT,
    name: 'קיאק | Kayaking',
    cardioActivity: 'kayak',
    level: 'beginner',
    category: 'cardio',
    notes: 'חתירה בישיבה: עבודה רציפה של גב, כתפיים וליבה.',
    tutorialText:
      'רשמו את משך היציאה, ואם השעון מדד מרחק, גם אותו. חתירה נגד זרם או רוח מעלה את המאמץ.',
    secondaryMuscles: ['Lats', 'Shoulders', 'Core'],
  },
  {
    ...SPORT,
    name: 'גלישת גלים | Surfing',
    cardioActivity: 'surf',
    level: 'intermediate',
    category: 'cardio',
    notes: 'חתירה, קימה מהירה ושיווי משקל. רוב הזמן חותרים, לא גולשים.',
    tutorialText:
      'רשמו את כל הזמן במים ואת תחושת המאמץ. ים גבוה עם הרבה חתירה החוצה מרגיש קשה יותר.',
    secondaryMuscles: ['Shoulders', 'Lats', 'Core'],
  },
  {
    ...SPORT,
    name: 'סקי וסנובורד | Ski & Snowboard',
    cardioActivity: 'ski',
    level: 'intermediate',
    category: 'cardio',
    notes: 'יום על השלג: ירכיים, ישבן ושיווי משקל, עם מנוחות ברכבל.',
    tutorialText:
      'רשמו את זמן הגלישה בפועל ואת תחושת המאמץ. המרחק שהשעון מודד כולל גם את הרכבל, ולכן הוא לא חובה.',
    secondaryMuscles: ['Quads', 'Glutes', 'Core'],
  },

  // ------------------------------------------------------------ games and sport
  {
    ...SPORT,
    name: 'פאדל | Padel',
    cardioActivity: 'padel',
    level: 'beginner',
    category: 'cardio',
    notes: 'משחק מחבטים בזוגות: זינוקים קצרים, שינויי כיוון והרבה זמן על המגרש.',
    tutorialText:
      'רשמו את משך המשחק ואת תחושת המאמץ. משחק תחרותי מרגיש קשה יותר ממשחק חברתי, גם באותו זמן.',
    secondaryMuscles: ['Quads', 'Calves', 'Shoulders'],
  },
  {
    ...SPORT,
    name: 'טניס | Tennis',
    cardioActivity: 'tennis',
    level: 'beginner',
    category: 'cardio',
    notes: 'משחק מחבטים: זינוקים, עצירות ותנועה מתמדת לצדדים.',
    tutorialText: 'רשמו את משך המשחק ואת תחושת המאמץ. בזוגות המאמץ נמוך יותר מאשר ביחידים.',
    secondaryMuscles: ['Quads', 'Calves', 'Shoulders'],
  },
  {
    ...SPORT,
    name: 'כדורגל | Soccer',
    cardioActivity: 'soccer',
    level: 'beginner',
    category: 'cardio',
    notes: 'משחק קבוצתי של ריצה לסירוגין: הליכה, ספרינט ושוב.',
    tutorialText:
      'רשמו את משך המשחק בלי ההפסקות הארוכות, ואת תחושת המאמץ. משחק על מגרש מלא קשה יותר מקט-רגל.',
    secondaryMuscles: ['Quads', 'Hamstrings', 'Calves'],
  },
  {
    ...SPORT,
    name: 'כדורסל | Basketball',
    cardioActivity: 'basketball',
    level: 'beginner',
    category: 'cardio',
    notes: 'משחק קבוצתי של קפיצות, זינוקים ועצירות חדות.',
    tutorialText: 'רשמו את משך המשחק ואת תחושת המאמץ. משחק על כל המגרש קשה יותר ממשחק על סל אחד.',
    secondaryMuscles: ['Quads', 'Calves', 'Core'],
  },
  {
    ...SPORT,
    name: 'טיפוס | Climbing',
    cardioActivity: 'climbing',
    level: 'beginner',
    category: 'cardio',
    notes: 'טיפוס קיר או בולדרינג: אחיזה, גב וליבה, עם הרבה מנוחות קצרות.',
    tutorialText:
      'רשמו את כל הזמן בקיר, כולל המנוחות בין המסלולים, ואת תחושת המאמץ. מסלול קשה מרגיש כמאמץ גבוה גם כשהדופק לא גבוה.',
    secondaryMuscles: ['Lats', 'Biceps', 'Core'],
  },
];
