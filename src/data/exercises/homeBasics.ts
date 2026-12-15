// ============================================================================
// Home basics — the beginner rungs a home or bodyweight trainee starts on
// ============================================================================
// The catalog had the push-up and the pistol but nothing in between: no
// hands-elevated push-up, no plain bodyweight squat, no split squat, no way to
// press dumbbells without a bench and no pull that needs nothing but furniture.
// The home and bodyweight starter templates (data/builtInWorkoutTemplates) are
// built on these, so a first session is one a beginner can actually finish.

import type { CatalogExercise } from './types';

export const HOME_BASICS_EXERCISES: CatalogExercise[] = [
  {
    name: 'שכיבות סמיכה בשיפוע חיובי | Incline Push-Up',
    muscleGroup: 'Chest',
    mechanic: 'compound',
    force: 'push',
    level: 'beginner',
    primaryMuscle: 'chest',
    category: 'strength',
    tempo: '2-0-1-0',
    defaultRestTime: 60,
    defaultSets: 3,
    notes: 'השלב שלפני שכיבות סמיכה מהרצפה. ככל שהידיים גבוהות יותר, התרגיל קל יותר.',
    tutorialText:
      'הניחו את הידיים על שולחן, ספה או מדרגה ברוחב הכתפיים, והתרחקו עד שהגוף ישר מהראש עד העקבים. הורידו את החזה אל המשטח ודחפו חזרה בלי לשקוע בגב.',
    secondaryMuscles: ['Triceps', 'Shoulders', 'Core'],
    equipment: 'bodyweight',
  },
  {
    name: 'סקוואט משקל גוף | Bodyweight Squat',
    muscleGroup: 'Legs',
    mechanic: 'compound',
    force: 'push',
    level: 'beginner',
    primaryMuscle: 'quadriceps',
    category: 'strength',
    tempo: '2-1-1-0',
    defaultRestTime: 60,
    defaultSets: 3,
    notes: 'הבסיס של כל סקוואט: לומדים עומק ויציבה לפני שמוסיפים משקל.',
    tutorialText:
      'עמדו ברוחב הכתפיים, כפות הרגליים פתוחות מעט החוצה. שלחו את הישבן אחורה ומטה עד שהירכיים מקבילות לרצפה, הברכיים בכיוון האצבעות, ועלו בדחיפה דרך כל כף הרגל.',
    secondaryMuscles: ['Glutes', 'Hamstrings'],
    equipment: 'bodyweight',
  },
  {
    name: 'מכרע סטטי | Split Squat',
    muscleGroup: 'Legs',
    mechanic: 'compound',
    force: 'push',
    level: 'beginner',
    primaryMuscle: 'quadriceps',
    category: 'strength',
    tempo: '2-1-1-0',
    defaultRestTime: 60,
    defaultSets: 3,
    notes: 'רגל אחת בכל פעם, בלי צעד ובלי קפיצה. השלב שלפני בולגרי וסקוואט אקדח.',
    tutorialText:
      'עמדו בצעד ארוך, רגל אחת קדימה ואחת מאחור, והישארו במקום לאורך כל הסט. הורידו את הברך האחורית כמעט עד הרצפה ודחפו דרך העקב הקדמי חזרה למעלה. סיימו את החזרות והחליפו רגל, ואם קשה לשמור על שיווי משקל, החזיקו קיר.',
    secondaryMuscles: ['Glutes', 'Hamstrings'],
    equipment: 'bodyweight',
  },
  {
    name: 'לחיצת רצפה עם משקולות | Dumbbell Floor Press',
    muscleGroup: 'Chest',
    mechanic: 'compound',
    force: 'push',
    level: 'beginner',
    primaryMuscle: 'chest',
    category: 'strength',
    tempo: '2-1-1-0',
    defaultRestTime: 90,
    defaultSets: 3,
    notes: 'לחיצת חזה בלי ספסל. הרצפה עוצרת את המרפקים ושומרת על הכתפיים.',
    tutorialText:
      'שכבו על הגב עם ברכיים כפופות ומשקולת בכל יד מעל החזה. הורידו עד שהמרפקים נוגעים קלות ברצפה, בזווית של כ-45 מעלות מהגוף, ודחפו חזרה למעלה.',
    secondaryMuscles: ['Triceps', 'Shoulders'],
    equipment: 'dumbbell',
  },
  {
    name: 'חתירה מתחת לשולחן | Table Row',
    muscleGroup: 'Back',
    mechanic: 'compound',
    force: 'pull',
    level: 'beginner',
    primaryMuscle: 'middle back',
    category: 'strength',
    tempo: '2-1-2-0',
    defaultRestTime: 75,
    defaultSets: 3,
    notes: 'משיכה בבית בלי ציוד. מאזנת את שכיבות הסמיכה ומחזקת את הגב העליון.',
    tutorialText:
      'בדקו קודם שהשולחן כבד ויציב ולא יתהפך. שכבו מתחתיו, אחזו בשפה ברוחב הכתפיים ומשכו את החזה אליה בגוף ישר. ככל שהרגליים קרובות יותר לשולחן, התרגיל קל יותר.',
    secondaryMuscles: ['Lats', 'Biceps', 'Core'],
    equipment: 'bodyweight',
  },
  {
    name: 'סופרמן | Superman',
    muscleGroup: 'Back',
    mechanic: 'isolation',
    force: 'pull',
    level: 'beginner',
    primaryMuscle: 'lower back',
    category: 'strength',
    tempo: '2-2-1-0',
    defaultRestTime: 45,
    defaultSets: 3,
    notes: 'מחזק את הגב התחתון והישבן על הרצפה, בלי ספסל ובלי ציוד.',
    tutorialText:
      'שכבו על הבטן עם ידיים מושטות קדימה. הרימו יחד ידיים, חזה ורגליים כמה סנטימטרים מהרצפה, החזיקו שתי שניות וחזרו לאט.',
    secondaryMuscles: ['Glutes', 'Hamstrings'],
    equipment: 'bodyweight',
  },
];
