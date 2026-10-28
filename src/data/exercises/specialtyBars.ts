// ============================================================================
// Specialty bars — EZ-bar, trap bar, landmine
// ============================================================================
// Three bars found in nearly every Israeli gym, each chosen for a joint-friendly
// reason: the EZ-bar's angled grip spares the wrists, the trap bar keeps the
// load in line with the body, and the landmine's arc is kind to shoulders. They
// were previously either missing or filed under plain `barbell`, so filtering by
// the bar you are standing next to found nothing.

import type { CatalogExercise } from './types';

export const SPECIALTY_BAR_EXERCISES: CatalogExercise[] = [
  // --------------------------------------------------------------- EZ-bar
  // The EZ-bar curl and the skullcrusher already exist (the skullcrusher is now
  // tagged `ez_bar`, which is how it is done in practice). These add what is
  // done with the bar beyond them, rather than an EZ copy of every barbell lift.
  {
    name: 'פשיטת מרפקים מעל הראש במוט EZ | EZ-Bar Overhead Triceps Extension',
    muscleGroup: 'Triceps',
    mechanic: 'isolation',
    force: 'push',
    level: 'intermediate',
    primaryMuscle: 'triceps',
    category: 'strength',
    tempo: '3-0-1-0',
    defaultRestTime: 75,
    defaultSets: 3,
    notes: 'מותח את הראש הארוך של היד האחורית - החלק שלחיצות לא מגיעות אליו.',
    tutorialText:
      'בישיבה עם גב צמוד למשענת, המוט מעל הראש בידיים ישרות. הורידו אותו מאחורי הראש במרפקים מכוונים קדימה, ופשטו חזרה.',
    secondaryMuscles: ['Core'],
    equipment: 'ez_bar',
  },
  {
    name: 'כפיפת גרירה במוט EZ | EZ-Bar Drag Curl',
    muscleGroup: 'Biceps',
    mechanic: 'isolation',
    force: 'pull',
    level: 'intermediate',
    primaryMuscle: 'biceps',
    category: 'strength',
    tempo: '2-1-2-0',
    defaultRestTime: 60,
    defaultSets: 3,
    notes: 'המרפקים נעים אחורה, כך שהכתף הקדמית לא עוזרת והיד הקדמית עובדת לבד.',
    tutorialText:
      'אחזו את המוט ברוחב כתפיים. גררו אותו צמוד לגוף עד החזה התחתון כשהמרפקים זזים אחורה, ורדו לאט באותו מסלול.',
    secondaryMuscles: ['Forearms'],
    equipment: 'ez_bar',
  },
  {
    name: 'חתירה אנכית במוט EZ | EZ-Bar Upright Row',
    muscleGroup: 'Shoulders',
    mechanic: 'compound',
    force: 'pull',
    level: 'intermediate',
    primaryMuscle: 'traps',
    category: 'strength',
    tempo: '2-1-2-0',
    defaultRestTime: 75,
    defaultSets: 3,
    notes: 'כתף צידית וטרפזים, והאחיזה המעוקלת נוחה יותר לכתף ממוט ישר.',
    tutorialText:
      'אחיזה ברוחב כתפיים. משכו את המוט לאורך הגוף עד גובה החזה התחתון, מרפקים מובילים, ורדו בשליטה.',
    secondaryMuscles: ['Shoulders', 'Biceps'],
    equipment: 'ez_bar',
  },

  // ------------------------------------------------------------- Trap bar
  {
    name: 'דדליפט במוט משושה | Trap Bar Deadlift',
    muscleGroup: 'Legs',
    mechanic: 'compound',
    force: 'pull',
    level: 'beginner',
    primaryMuscle: 'quadriceps',
    category: 'strength',
    tempo: '2-0-1-1',
    defaultRestTime: 150,
    defaultSets: 4,
    notes: 'הדדליפט הידידותי ביותר לגב - המשקל בצדי הגוף ולא מולו.',
    tutorialText:
      'עמדו במרכז המוט, אחזו בידיות בצדדים. גב ישר וחזה גבוה, דחפו את הרצפה ועמדו עד נעילת ירך מלאה.',
    secondaryMuscles: ['Glutes', 'Hamstrings', 'Traps', 'Grip'],
    equipment: 'trap_bar',
  },
  {
    name: 'הליכת חקלאי במוט משושה | Trap Bar Farmer Carry',
    muscleGroup: 'Back',
    mechanic: 'compound',
    force: 'static',
    level: 'beginner',
    primaryMuscle: 'forearms',
    category: 'strength',
    tempo: 'steady',
    defaultRestTime: 90,
    defaultSets: 3,
    notes: 'נשיאה כבדה יותר מעם משקולות יד - בונה אחיזה, טרפזים ויציבות גו.',
    tutorialText:
      'הרימו את המוט כמו בדדליפט. הלכו בצעדים קצרים ויציבים, כתפיים למטה וגו זקוף, למרחק או לזמן שנקבע.',
    secondaryMuscles: ['Traps', 'Core', 'Grip'],
    equipment: 'trap_bar',
    isTimed: true,
  },
  {
    name: 'שרוגים במוט משושה | Trap Bar Shrug',
    muscleGroup: 'Back',
    mechanic: 'isolation',
    force: 'pull',
    level: 'beginner',
    primaryMuscle: 'traps',
    category: 'strength',
    tempo: '1-2-1-0',
    defaultRestTime: 60,
    defaultSets: 3,
    notes: 'טרפזים עליונים, והאחיזה הניטרלית מאפשרת להעמיס בלי שהמוט ישפשף את הירכיים.',
    tutorialText:
      'עמדו עם המוט בידיים ישרות. הרימו את הכתפיים ישר למעלה לכיוון האוזניים, החזיקו שנייה ורדו לאט.',
    secondaryMuscles: ['Grip'],
    equipment: 'trap_bar',
  },

  // ------------------------------------------------------------- Landmine
  {
    name: 'חתירת לנדמיין | Landmine Row',
    muscleGroup: 'Back',
    mechanic: 'compound',
    force: 'pull',
    level: 'beginner',
    primaryMuscle: 'middle back',
    category: 'strength',
    tempo: '2-1-1-0',
    defaultRestTime: 90,
    defaultSets: 4,
    notes: 'חתירה כבדה בזווית נוחה לגב התחתון - קרובה לטי-בר בכל חדר כושר.',
    tutorialText:
      'עמדו מעל המוט, אחיזה במשולש מתחת לקצה. בהטיה עם גב ישר, משכו את הקצה אל הבטן ורדו בשליטה.',
    secondaryMuscles: ['Lats', 'Biceps'],
    equipment: 'landmine',
  },
  {
    name: 'סקוואט לנדמיין | Landmine Squat',
    muscleGroup: 'Legs',
    mechanic: 'compound',
    force: 'push',
    level: 'beginner',
    primaryMuscle: 'quadriceps',
    category: 'strength',
    tempo: '3-1-1-0',
    defaultRestTime: 90,
    defaultSets: 3,
    notes: 'הקשת של המוט מלמדת לשבת אחורה עם גו זקוף - מצוין ללימוד סקוואט.',
    tutorialText:
      'החזיקו את קצה המוט בשתי ידיים מול החזה. רדו לסקוואט עמוק כשהמשקל נשען קדימה, ועלו בדחיפה דרך העקבים.',
    secondaryMuscles: ['Glutes', 'Core'],
    equipment: 'landmine',
  },
  {
    name: 'סיבוב לנדמיין | Landmine Rotation',
    muscleGroup: 'Core',
    mechanic: 'compound',
    force: 'push',
    level: 'intermediate',
    primaryMuscle: 'abdominals',
    category: 'strength',
    tempo: '2-0-2-0',
    defaultRestTime: 60,
    defaultSets: 3,
    notes: 'כוח סיבובי לספורטאים - מעביר כוח מהרגליים דרך הגו לידיים.',
    tutorialText:
      'החזיקו את קצה המוט בידיים ישרות מעל הראש. הורידו אותו בקשת לצד הירך תוך סיבוב רגל אחורית, וחזרו לצד השני.',
    secondaryMuscles: ['Obliques', 'Shoulders'],
    equipment: 'landmine',
  },
  {
    name: 'לחיצת לנדמיין ביד אחת | Single-Arm Landmine Press',
    muscleGroup: 'Shoulders',
    mechanic: 'compound',
    force: 'push',
    level: 'beginner',
    primaryMuscle: 'shoulders',
    category: 'strength',
    tempo: '2-0-1-0',
    defaultRestTime: 75,
    defaultSets: 3,
    notes: 'לחיצה בזווית שמתאימה גם לכתף רגישה, ומחייבת ייצוב גו.',
    tutorialText:
      'בעמידה מפוצלת, קצה המוט בגובה הכתף. לחצו קדימה ולמעלה עד יד ישרה, בלי להטות את הגו לאחור.',
    secondaryMuscles: ['Triceps', 'Chest', 'Core'],
    equipment: 'landmine',
  },
];
