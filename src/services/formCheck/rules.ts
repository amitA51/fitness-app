// ============================================================================
// formCheck/rules — what the camera checks, how much counts as a fault, and
// what it says out loud. Pure data, no model calls: every judgement here is a
// number computed from the skeleton.
// ----------------------------------------------------------------------------
// Ported from IronM (github.com/thetahealth/ironm, Apache-2.0,
// ironm_agent/web/formcheck.js — RULES). Thresholds are IronM's; they mark
// most of them "empirical" (tuned on real video, not from a study), so treat a
// cue as a nudge, never as a verdict.
//
// Hebrew copy is gender-neutral on purpose: cues are noun phrases or
// infinitives ("ברכיים החוצה", "לרדת עמוק יותר") so they read right for every
// trainee without a gender setting.
// ============================================================================

/** The movement families the analyser knows how to count and judge. */
export type MoveKind =
  | 'squat'
  | 'jumpsquat'
  | 'pushup'
  | 'kneepush'
  | 'rdl'
  | 'deadlift'
  | 'goodmorning'
  | 'split'
  | 'bridge'
  | 'plank'
  | 'sideplank'
  | 'press'
  | 'raise'
  | 'shrugs'
  | 'curl'
  | 'dip'
  | 'overhead'
  | 'pullup'
  | 'row'
  | 'jacks'
  | 'calf'
  | 'lateral'
  | 'legraise'
  | 'bench'
  | 'bentrow'
  | 'kb'
  | 'slrdl'
  | 'hangraise'
  | 'upright'
  | 'fly'
  | 'kickback'
  | 'skull'
  | 'pulldown'
  | 'cablerow'
  | 'pushdown'
  | 'facepull'
  | 'chestfly'
  | 'legpress'
  | 'legext'
  | 'legcurl'
  | 'crunch'
  | 'wallsit'
  | 'hollowhold';

/** Where the phone must stand for this rule to be measurable. */
export type CameraView = 'side' | 'front' | 'any';

export type RuleId =
  | 'valgus'
  | 'depth'
  | 'lean'
  | 'heel'
  | 'sag'
  | 'pike'
  | 'shallowPush'
  | 'bar'
  | 'squatty'
  | 'splitDepth'
  | 'splitLean'
  | 'bridgeTop'
  | 'lockout'
  | 'arch'
  | 'shrug'
  | 'hipDrop'
  | 'shrugLow'
  | 'swing'
  | 'elbowDrift'
  | 'dipDeep'
  | 'armFwd'
  | 'chinUp'
  | 'hangLow'
  | 'rowTop'
  | 'feetOut'
  | 'armsUp'
  | 'calfLow'
  | 'sideKnee'
  | 'sideLean'
  | 'legLow'
  | 'legBend'
  | 'dropFast'
  | 'hipUp'
  | 'torsoRise'
  | 'rowShort'
  | 'kbArms'
  | 'hipOpen'
  | 'seesaw'
  | 'hangHalf'
  | 'hangSwing'
  | 'elbowHigh'
  | 'flyLow'
  | 'armSwing'
  | 'kickShort'
  | 'pullLean'
  | 'pullShort'
  | 'rowLean'
  | 'cableRowShort'
  | 'pushElbow'
  | 'pushShort'
  | 'faceLow'
  | 'faceShort'
  | 'flyBend'
  | 'flyShort'
  | 'legShallow'
  | 'legLock'
  | 'extShort'
  | 'curlShort'
  | 'curlHip'
  | 'crunchShort'
  | 'crunchFast'
  | 'wallHigh'
  | 'hollowArch';

export interface FormRule {
  readonly id: RuleId;
  readonly kinds: readonly MoveKind[];
  readonly view: CameraView;
  /** The problem, as shown on screen and in history. */
  readonly name: string;
  /** Spoken mid-set — at most three words, so it lands before the next rep. */
  readonly cue: string;
  /** Used in the end-of-set summary ("בחזרות 5 ו־6: לא עמוק"). */
  readonly short: string;
  /** Lower = said first. Things that can hurt come first. */
  readonly rank: number;
  readonly limit: number;
  /** Also a fault: this much more than the set's own first reps (curl swing). */
  readonly rise?: number;
  /** What is measured — shown in the report so the number is traceable. */
  readonly measure: string;
  /** When it counts as a fault. */
  readonly bad: string;
  /** The usual reason — why it happens. */
  readonly why: string;
  /** Concise actionable 1-sentence setup, mobility, or execution drill in gender-neutral Hebrew. */
  readonly fix: string;
}

export const RULES: readonly FormRule[] = [
  // ---- Squat ----
  {
    id: 'valgus',
    kinds: ['squat', 'jumpsquat'],
    view: 'front',
    name: 'ברכיים קורסות פנימה',
    cue: 'ברכיים החוצה',
    short: 'ברכיים פנימה',
    rank: 1,
    // Relative to the trainee's own standing stance: in a wide stance the
    // knees are narrower than the ankles even standing tall (0.6 on video),
    // so IronM's absolute 0.95 called every wide squat "knees in".
    limit: 0.85,
    measure:
      'בזמן הירידה: המרחק בין הברכיים ביחס למרחק בין הקרסוליים, לעומת אותו יחס בעמידה (4 פריימים ברצף)',
    bad: 'הברכיים מתקרבות זו לזו ביותר מ־15% לעומת העמידה',
    why: 'שרירי הישבן הצדדיים לא עובדים, או שהמשקל כבד מדי',
    fix: 'לדחוף את הברכיים לכיוון האצבעות החיצוניות לאורך כל הירידה והעלייה.',
  },
  {
    id: 'depth',
    kinds: ['squat'],
    view: 'side',
    name: 'ירידה לא מספיק עמוקה',
    cue: 'עמוק יותר',
    short: 'לא עמוק',
    rank: 2,
    // IronM: 0.06. On real side-on video a squat to parallel read 0.01–0.08
    // (MediaPipe reads deep knee bends straighter than they are): 0.10 only
    // flags squats clearly above parallel.
    limit: 0.1,
    measure: 'בנקודה הנמוכה: כמה מפרק הירך גבוה מהברך, ביחס לאורך הרגל',
    bad: 'מפרק הירך גבוה מהברך ביותר מ־10% מאורך הרגל',
    why: 'חוסר גמישות בקרסול או בירך, או משקל כבד מדי',
    fix: 'לעמוד מעט רחב יותר, לסובב בהונות מעט החוצה ולהוריד את האגן בין העקבים.',
  },
  {
    id: 'lean',
    kinds: ['squat'],
    view: 'side',
    name: 'נטייה קדימה מוגזמת',
    cue: 'חזה למעלה',
    short: 'נטייה קדימה',
    rank: 3,
    limit: 50,
    measure: 'בנקודה הנמוכה: הזווית בין קו כתף–ירך לאנך',
    bad: 'יותר מ־50°',
    why: 'הבטן לא מחזיקה, מרכז הכובד קדימה, או משקל כבד מדי',
    fix: 'לנעוץ מבט קדימה, לאסוף את הבטן לפני הירידה ולשמור את בית החזה פתוח.',
  },
  {
    id: 'heel',
    kinds: ['squat'],
    view: 'side',
    name: 'עקבים מתרוממים',
    cue: 'עקבים לרצפה',
    short: 'עקבים באוויר',
    rank: 4,
    limit: 0.08,
    measure: 'כמה העקב עלה לעומת העמידה, ביחס לאורך הרגל (4 פריימים ברצף)',
    bad: 'יותר מ־8% מאורך הרגל',
    why: 'חוסר גמישות בקרסול, או מרכז כובד קדימה מדי',
    fix: 'לחלק משקל שווה על כל כף הרגל או להניח פלטה דקה מתחת לעקבים לשיפור הטווח.',
  },
  // ---- Push-ups, planks: one straight line ----
  {
    id: 'sag',
    kinds: ['pushup', 'kneepush', 'plank', 'row'],
    view: 'side',
    name: 'גב תחתון שוקע',
    cue: 'בטן אסופה',
    short: 'גב שוקע',
    rank: 1,
    limit: 15,
    measure: 'כמה קו כתף–ירך–קרסול רחוק מקו ישר, כשהאגן מתחת לקו (4 פריימים ברצף)',
    bad: 'סטייה של 15° ומעלה',
    why: 'הבטן והישבן לא מכווצים, או שהכוח נגמר',
    fix: 'לכווץ את הישבן ולאסוף את הטבור פנימה כדי לשמור על קו ישר מהכתפיים ועד הקרסוליים.',
  },
  {
    id: 'pike',
    kinds: ['pushup', 'kneepush', 'plank'],
    view: 'side',
    name: 'אגן גבוה מדי',
    cue: 'אגן למטה',
    short: 'אגן גבוה',
    rank: 2,
    limit: 15,
    measure: 'כמה קו כתף–ירך–קרסול רחוק מקו ישר, כשהאגן מעל הקו (4 פריימים ברצף)',
    bad: 'סטייה של 15° ומעלה',
    why: 'חיסכון במאמץ, או בטן שלא מחזיקה',
    fix: 'להוריד את האגן עד שיתיישר בקו אחד עם הכתפיים והקרסוליים.',
  },
  {
    id: 'shallowPush',
    kinds: ['pushup', 'kneepush'],
    view: 'side',
    name: 'ירידה חלקית',
    cue: 'חזה לרצפה',
    short: 'לא עד למטה',
    rank: 3,
    limit: 100,
    measure: 'זווית המרפק בנקודה הנמוכה',
    bad: 'המרפק לא התכופף אל מתחת ל־100°',
    why: 'חוסר כוח, או מהירות על חשבון הטווח',
    fix: 'להוריד את החזה בשליטה עד סנטימטרים ספורים מהרצפה עם מרפקים בזווית של כ־45 מעלות מהגוף.',
  },
  // ---- Deadlifts ----
  {
    id: 'bar',
    kinds: ['rdl', 'deadlift'],
    view: 'side',
    name: 'המוט רחוק מהגוף',
    cue: 'מוט צמוד לרגליים',
    short: 'מוט רחוק',
    rank: 1,
    limit: 0.3,
    measure:
      'בחצי התחתון של התנועה: המרחק האופקי בין שורש כף היד לקו הרגל באותו גובה, ביחס לאורך הרגל (4 פריימים ברצף)',
    bad: 'יותר מ־30% מאורך הרגל',
    why: 'הגב הרחב לא מכווץ, המוט בורח קדימה ומעמיס על הגב התחתון',
    fix: 'להדק את בתי השחי לאחור ולהחליק את המוט צמוד לשוקיים ולירכיים לאורך כל התנועה.',
  },
  {
    id: 'squatty',
    kinds: ['rdl', 'goodmorning', 'kb'],
    view: 'side',
    name: 'ברכיים מתכופפות מדי',
    cue: 'ישבן אחורה',
    short: 'יותר מדי ברך',
    rank: 2,
    // IronM: 125. MediaPipe reads a 120–150° knee ~10° more bent than it is.
    limit: 110,
    measure: 'זווית הברך בנקודה הנמוכה',
    bad: 'הברך מתכופפת אל מתחת ל־110° — התרגיל הופך לסקוואט',
    why: 'הקיפול לא מגיע מהירך',
    fix: 'לשמור על כיפוף קל וקבוע בברכיים ולדחוף את האגן אחורה לכיוון הקיר.',
  },
  // ---- Split squats, lunges ----
  {
    id: 'splitDepth',
    kinds: ['split'],
    view: 'side',
    name: 'ירידה לא מספיק עמוקה',
    cue: 'עוד קצת למטה',
    short: 'לא עמוק',
    rank: 1,
    // IronM measured hip-above-knee height; on video that flagged lunges with
    // the back knee near the floor (the front shin leans forward, so the thigh
    // isn't level). The front-knee angle doesn't care about shin lean.
    limit: 115,
    measure: 'בנקודה הנמוכה: זווית הברך הקדמית',
    bad: 'הברך הקדמית לא מתכופפת אל מתחת ל־115°',
    why: 'צעד קצר מדי, או חשש מכאב בברך',
    fix: 'להאריך מעט את הצעד ולהוריד את הברך האחורית ישר למטה לעבר הרצפה.',
  },
  {
    id: 'splitLean',
    kinds: ['split'],
    view: 'side',
    name: 'נטייה קדימה מוגזמת',
    cue: 'גב זקוף',
    short: 'נטייה קדימה',
    rank: 2,
    limit: 35,
    measure: 'בנקודה הנמוכה: הזווית בין קו כתף–ירך לאנך',
    bad: 'יותר מ־35°',
    why: 'הבטן לא מחזיקה, או שהגוף נופל קדימה',
    fix: 'להרים את בית החזה, לאסוף את שרירי הבטן ולרדת אנכית בין שתי כפות הרגליים.',
  },
  // ---- Glute bridge, hip thrust ----
  {
    id: 'bridgeTop',
    kinds: ['bridge'],
    view: 'side',
    name: 'לא עד למעלה',
    cue: 'אגן גבוה יותר',
    short: 'לא עד למעלה',
    rank: 1,
    limit: 170,
    measure: 'זווית כתף–ירך–ברך בנקודה העליונה',
    bad: 'פחות מ־170°',
    why: 'הישבן לא עובד, או משקל כבד מדי',
    fix: 'לדחוף דרך העקבים ולכווץ את הישבן בשיא עד שנוצר קו ישר בין הכתפיים לברכיים.',
  },
  // ---- Overhead press ----
  {
    id: 'lockout',
    kinds: ['press'],
    view: 'side',
    name: 'בלי נעילה למעלה',
    cue: 'ידיים ישרות למעלה',
    short: 'בלי נעילה',
    rank: 2,
    limit: 160,
    measure: 'זווית המרפק בנקודה העליונה',
    bad: 'פחות מ־160°',
    why: 'משקל כבד, או חוסר גמישות בכתף',
    fix: 'לדחוף את הידיים עד ליישור מלא מעל הראש ולהכניס את הראש קלות בין הזרועות.',
  },
  {
    id: 'arch',
    kinds: ['press', 'overhead'],
    view: 'side',
    name: 'קשת בגב התחתון',
    cue: 'בטן אסופה',
    short: 'קשת בגב',
    rank: 1,
    limit: 15,
    measure: 'כמה הכתפיים נוטות אחורה מעבר לאגן — זווית מהאנך (4 פריימים ברצף)',
    bad: 'יותר מ־15°',
    why: 'משקל כבד מדי, והגב התחתון מפצה',
    fix: 'לכווץ את הישבן והבטן ולהוריד את הצלעות התחתונות לפני תחילת הדחיפה.',
  },
  // ---- Lateral / front raise ----
  {
    id: 'shrug',
    kinds: ['raise'],
    view: 'front',
    name: 'כתפיים עולות לאוזניים',
    cue: 'כתפיים למטה',
    short: 'כתפיים עולות',
    rank: 1,
    // On video a clean raise to shoulder height already reads 0.72–0.76
    // (the shoulder point rises with the arm); IronM's 0.8 fired every rep.
    limit: 0.62,
    rise: 0.1,
    measure: 'המרחק אוזן–כתף בשיא ההרמה לעומת עמידה רפויה, ולעומת שלוש ההרמות הראשונות בסט',
    bad: 'מתקצר אל מתחת ל־62%, או יותר מ־10% מתחת לשלוש ההרמות הראשונות',
    why: 'משקל כבד מדי, והטרפז לוקח את העבודה',
    fix: 'להוריד את השכמות למטה לפני ההרמה ולהוביל את התנועה הצדה מהמרפקים.',
  },
  {
    id: 'hipDrop',
    kinds: ['sideplank'],
    view: 'any',
    name: 'אגן שוקע',
    cue: 'אגן למעלה',
    short: 'אגן שוקע',
    rank: 1,
    limit: 15,
    measure: 'כמה קו כתף–ירך–קרסול רחוק מקו ישר, כשהאגן נופל לכיוון הרצפה (4 פריימים ברצף)',
    bad: 'סטייה של 15° ומעלה',
    why: 'הצד של הבטן והישבן לא מחזיקים, או שהכוח נגמר',
    fix: 'לדחוף את האמה אל הרצפה ולהרים את צד האגן התחתון עד לקו ישר.',
  },
  {
    id: 'shrugLow',
    kinds: ['shrugs'],
    view: 'front',
    name: 'הרמה חלקית',
    cue: 'גבוה יותר',
    short: 'לא עד למעלה',
    rank: 1,
    limit: 0.75,
    measure: 'המרחק אוזן–כתף בשיא, לעומת עמידה רפויה',
    bad: 'נשאר מעל 75%',
    why: 'משקל כבד, או מהירות על חשבון הטווח',
    fix: 'להרים את הכתפיים ישר מעלה לכיוון האוזניים ולהחזיק כיווץ לשנייה בראש התנועה.',
  },
  // ---- Curls ----
  {
    id: 'swing',
    kinds: ['curl'],
    view: 'side',
    name: 'תנופה מהגוף',
    cue: 'גוף יציב',
    short: 'תנופה',
    rank: 1,
    limit: 30,
    rise: 8,
    measure: 'טווח התנודה של קו כתף–ירך לאורך החזרה, לעומת שלוש החזרות הראשונות בסט',
    bad: 'יותר מ־8° מעבר לשלוש החזרות הראשונות, או יותר מ־30° בכל מקרה',
    why: 'משקל כבד מדי, והגוף זורק את המשקולת',
    fix: 'לעמוד עם ברכיים רכות ובטן אסופה, ולהוריד מעט משקל כדי למנוע תנופה מהגב.',
  },
  {
    id: 'elbowDrift',
    kinds: ['curl'],
    view: 'side',
    name: 'מרפקים בורחים קדימה',
    cue: 'מרפקים צמודים',
    short: 'מרפקים קדימה',
    rank: 2,
    limit: 30,
    measure: 'הזווית בין הזרוע העליונה לאנך (4 פריימים ברצף)',
    bad: 'יותר מ־30°',
    why: 'הכתף הקדמית עוזרת להרים, או משקל כבד מדי',
    fix: 'לקבע את המרפקים צמודים לצדי הגוף ולהרים רק את האמות לכיוון הכתפיים.',
  },
  // ---- Dips, overhead triceps ----
  {
    id: 'dipDeep',
    kinds: ['dip'],
    view: 'side',
    name: 'ירידה עמוקה מדי',
    cue: 'לא עמוק מדי',
    short: 'עמוק מדי',
    rank: 1,
    limit: 0.15,
    measure: 'כמה הכתף נמוכה מהמרפק, ביחס לאורך הזרוע העליונה (4 פריימים ברצף)',
    bad: 'יותר מ־15% מאורך הזרוע',
    why: 'עומס גדול על קדמת הכתף',
    fix: 'לעצור את הירידה כשהכתפיים בקו המרפקים ולשמור את השכמות דחופות מטה.',
  },
  {
    id: 'armFwd',
    kinds: ['overhead'],
    view: 'side',
    name: 'זרועות נופלות קדימה',
    cue: 'מרפקים ליד האוזניים',
    short: 'זרועות קדימה',
    rank: 2,
    limit: 30,
    measure: 'הזווית בין הזרוע העליונה לאנך (4 פריימים ברצף)',
    bad: 'יותר מ־30°',
    why: 'חוסר גמישות בכתף, או משקל כבד מדי',
    fix: 'לקבע את הזרועות העליונות זקופות ליד האוזניים ולכופף רק את המרפקים.',
  },
  // ---- Pull-ups ----
  {
    id: 'chinUp',
    kinds: ['pullup'],
    view: 'front',
    name: 'חצי תנועה',
    cue: 'סנטר מעל המוט',
    short: 'סנטר לא עבר',
    rank: 1,
    limit: 0,
    measure: 'בשיא: גובה הפה לעומת גובה הידיים',
    bad: 'הפה לא עבר את גובה הידיים',
    why: 'חוסר כוח, או מהירות על חשבון הטווח',
    fix: 'למשוך את המרפקים למטה לכיוון הצלעות עד שהסנטר עובר בבירור מעל המוט.',
  },
  {
    id: 'hangLow',
    kinds: ['pullup'],
    view: 'front',
    name: 'בלי יישור למטה',
    cue: 'ידיים ישרות למטה',
    short: 'בלי יישור',
    rank: 2,
    limit: 150,
    measure: 'זווית המרפקים לפני תחילת המשיכה',
    bad: 'פחות מ־150°',
    why: 'חוסר כוח, או מהירות על חשבון הטווח',
    fix: 'לרדת בכל חזרה עד ליישור מלא של המרפקים ותלייה מבוקרת לפני המשיכה הבאה.',
  },
  {
    id: 'rowTop',
    kinds: ['row'],
    view: 'side',
    name: 'משיכה חלקית',
    cue: 'חזה למוט',
    short: 'לא עד המוט',
    rank: 2,
    limit: 90,
    measure: 'זווית המרפק בשיא',
    bad: 'המרפק לא התכופף אל מתחת ל־90°',
    why: 'הגב לא עובד — רק הידיים מושכות',
    fix: 'למשוך את המרפקים לאחור ולקרב את השכמות עד שהחזה נוגע או מתקרב מאוד למוט.',
  },
  // ---- Jumping jacks ----
  {
    id: 'feetOut',
    kinds: ['jacks'],
    view: 'front',
    name: 'רגליים לא נפתחות',
    cue: 'רגליים לרוחב',
    short: 'רגליים צרות',
    rank: 1,
    limit: 1.3,
    measure: 'המרחק בין הקרסוליים ביחס לרוחב הכתפיים, בשיא הפתיחה',
    bad: 'פחות מפי 1.3 מרוחב הכתפיים',
    why: 'עייפות, או קצב מהיר מדי',
    fix: 'לפתוח את כפות הרגליים רחב יותר מרוחב הכתפיים בכל קפיצה בקצב אחיד.',
  },
  {
    id: 'armsUp',
    kinds: ['jacks'],
    view: 'front',
    name: 'ידיים לא מעל הראש',
    cue: 'ידיים למעלה',
    short: 'ידיים נמוכות',
    rank: 2,
    limit: 0.6,
    measure: 'כמה שורש כף היד גבוה מהכתף, ביחס לאורך היד',
    bad: 'פחות מ־60% מאורך היד',
    why: 'עייפות, או קצב מהיר מדי',
    fix: 'להרים את הידיים בקשת רחבה עד למגע קל מעל הראש בכל חזרה.',
  },
  // ---- Calf raise ----
  {
    id: 'calfLow',
    kinds: ['calf'],
    view: 'side',
    name: 'טווח קטן',
    cue: 'גבוה על הבהונות',
    short: 'טווח קטן',
    rank: 1,
    limit: 0.05,
    measure: 'בשיא: כמה העקב עלה לעומת העמידה, ביחס לאורך הרגל',
    bad: 'פחות מ־5% מאורך הרגל',
    why: 'מהירות על חשבון הטווח, או משקל כבד מדי',
    fix: 'לעלות עד המקסימום על כריות כף הרגל, להחזיק שנייה למעלה ולרדת בשליטה.',
  },
  // ---- Cossack / lateral lunge ----
  {
    id: 'sideKnee',
    kinds: ['lateral'],
    view: 'front',
    name: 'ברך קורסת פנימה',
    cue: 'ברך החוצה',
    short: 'ברך פנימה',
    rank: 1,
    limit: 0.15,
    measure: 'בנקודה הנמוכה: כמה הברך הכפופה פנימה מהקרסול, ביחס לאורך השוק',
    bad: 'יותר מ־15% מאורך השוק',
    why: 'שרירי הישבן הצדדיים לא עובדים, או משקל כבד מדי',
    fix: 'לדחוף את הברך הכפופה החוצה בקו אחד עם אצבעות כף הרגל לאורך הירידה.',
  },
  {
    id: 'sideLean',
    kinds: ['lateral'],
    view: 'front',
    name: 'נטייה קדימה מוגזמת',
    cue: 'חזה למעלה',
    short: 'נטייה קדימה',
    rank: 2,
    limit: 0.75,
    measure: 'בנקודה הנמוכה: גובה פלג הגוף העליון בתמונה לעומת עמידה זקופה',
    bad: 'פחות מ־75% (בערך 40° נטייה ומעלה)',
    why: 'חוסר גמישות בירך ובמקרבים, או בטן שלא מחזיקה',
    fix: 'לשמור את בית החזה פתוח ולהעביר משקל אחורה אל העקב של הרגל הכפופה.',
  },
  // ---- Leg raises ----
  {
    id: 'legLow',
    kinds: ['legraise'],
    view: 'side',
    name: 'רגליים לא מספיק גבוה',
    cue: 'רגליים גבוה יותר',
    short: 'רגליים נמוכות',
    rank: 1,
    limit: 110,
    measure: 'בשיא: זווית כתף–ירך–קרסול',
    bad: 'לא ירדה אל מתחת ל־110° (הרגליים פחות מ־70° מהרצפה)',
    why: 'חוסר כוח בבטן, או מהירות על חשבון הטווח',
    fix: 'להצמיד את הגב התחתון למזרן ולהרים את הרגליים עד כמעט אנך מעל האגן.',
  },
  {
    id: 'legBend',
    kinds: ['legraise'],
    view: 'side',
    name: 'ברכיים מתכופפות',
    cue: 'רגליים ישרות',
    short: 'ברכיים כפופות',
    rank: 2,
    limit: 140,
    measure: 'זווית ירך–ברך–קרסול בזמן ההרמה (4 פריימים ברצף)',
    bad: 'פחות מ־140°',
    why: 'חוסר כוח בבטן — כיפוף הברך מקל',
    fix: 'לנעול בעדינות את הברכיים ולהאריך את קצות האצבעות קדימה לאורך כל ההרמה.',
  },
  // ---- Bench, skull crushers ----
  {
    id: 'dropFast',
    kinds: ['bench', 'skull'],
    view: 'side',
    name: 'הורדה מהירה מדי',
    cue: 'לאט למטה',
    short: 'מהר מדי',
    rank: 1,
    limit: 0.3,
    measure: 'הזמן מתחילת הירידה ועד הנקודה הנמוכה',
    bad: 'פחות מ־0.3 שניות (הורדה מבוקרת לוקחת בדרך כלל חצי שנייה ומעלה)',
    why: 'ניסיון להשתמש בקפיצה מהחזה כדי לדחוף',
    fix: 'להוריד את המשקל בשליטה במשך כשתי שניות ולעצור קלות לפני הדחיפה מעלה.',
  },
  {
    id: 'hipUp',
    kinds: ['bench'],
    view: 'side',
    name: 'ישבן מתרומם מהספסל',
    cue: 'ישבן על הספסל',
    short: 'ישבן באוויר',
    rank: 2,
    limit: 0.1,
    measure: 'כמה האגן עלה לעומת השכיבה לפני הסט, ביחס לאורך הגו (4 פריימים ברצף)',
    bad: 'יותר מ־10% מאורך הגו',
    why: 'משקל כבד מדי — הרגליים והגב התחתון עוזרים לדחוף',
    fix: 'לנעוץ את כפות הרגליים ברצפה ולשמור על הישבן במגע רציף עם הספסל.',
  },
  // ---- Bent-over rows, rear-delt fly ----
  {
    id: 'torsoRise',
    kinds: ['bentrow', 'fly'],
    view: 'side',
    name: 'תנופה מפלג הגוף העליון',
    cue: 'גב יציב',
    short: 'גב זז',
    rank: 1,
    limit: 15,
    measure: 'כמה זווית קו כתף–ירך השתנתה במהלך החזרה',
    bad: 'שינוי של יותר מ־15°',
    why: 'משקל כבד מדי — הגוף זורק את המשקל למעלה',
    fix: 'לקבע את זווית הגב לפני המשיכה ולאסוף את הבטן כדי למנוע תנופה מהאגן.',
  },
  {
    id: 'rowShort',
    kinds: ['bentrow'],
    view: 'side',
    name: 'משיכה חלקית',
    cue: 'למשוך עד הסוף',
    short: 'לא עד הסוף',
    rank: 2,
    limit: 100,
    measure: 'זווית המרפק בשיא',
    bad: 'המרפק לא התכופף אל מתחת ל־100°',
    why: 'משקל כבד, או מהירות על חשבון הטווח',
    fix: 'להוביל את המרפקים אחורה לכיוון המותניים ולהחזיק כיווץ בשכמות לרגע בשיא.',
  },
  // ---- Kettlebell swing ----
  {
    id: 'kbArms',
    kinds: ['kb'],
    view: 'side',
    name: 'הרמה עם הידיים',
    cue: 'דחיפה מהאגן',
    short: 'ידיים מרימות',
    rank: 2,
    limit: 160,
    measure: 'זווית הירך ברגע שהקטלבל בגובה החזה',
    bad: 'הירך עוד לא ישרה (פחות מ־160°)',
    why: 'האגן לא דוחף — הידיים והכתפיים מרימים את המשקל',
    fix: 'לשחרר את הכתפיים ולדחוף את האגן קדימה בעוצמה כדי שהמשקולת תעלה מכוח הירכיים.',
  },
  // ---- Single-leg RDL ----
  {
    id: 'hipOpen',
    kinds: ['slrdl'],
    view: 'side',
    name: 'אגן נפתח הצידה',
    cue: 'אגן ישר',
    short: 'אגן נפתח',
    rank: 1,
    limit: 0.15,
    measure: 'בנקודה הנמוכה: הפרש הגובה בין שני צדי האגן, ביחס לאורך הגו',
    bad: 'יותר מ־15% מאורך הגו',
    why: 'הצד של הרגל האחורית עולה והגוף מסתובב',
    fix: 'לסובב את צד האגן של הרגל האחורית מעט כלפי הרצפה כך ששתי עצמות האגן מקבילות.',
  },
  {
    id: 'seesaw',
    kinds: ['slrdl'],
    view: 'side',
    name: 'רגל אחורית נמוכה',
    cue: 'רגל אחורית למעלה',
    short: 'רגל נמוכה',
    rank: 2,
    limit: 150,
    measure: 'בנקודה הנמוכה: זווית כתף–ירך–קרסול של הרגל האחורית',
    bad: 'פחות מ־150° — הרגל והגב לא בקו אחד',
    why: 'כיפוף מהגב במקום קיפול מהירך',
    fix: 'לדמיין קו ישר מהראש ועד העקב האחורי ולהרים את הרגל האחורית במקביל לירידת הגו.',
  },
  // ---- Hanging leg raise ----
  {
    id: 'hangHalf',
    kinds: ['hangraise'],
    view: 'side',
    name: 'הרמה חלקית',
    cue: 'רגליים גבוה יותר',
    short: 'לא עד למעלה',
    rank: 1,
    limit: 100,
    measure: 'בשיא: זווית כתף–ירך–ברך',
    bad: 'לא ירדה אל מתחת ל־100° (הירכיים לא הגיעו לקו הרצפה)',
    why: 'חוסר כוח בבטן, או מהירות על חשבון הטווח',
    fix: 'לגלגל את האגן קלות מעלה בשיא ההרמה כדי שהרגליים יגיעו לפחות לקו מקביל לרצפה.',
  },
  {
    id: 'hangSwing',
    kinds: ['hangraise'],
    view: 'side',
    name: 'נדנוד של הגוף',
    cue: 'בלי נדנוד',
    short: 'נדנוד',
    rank: 2,
    limit: 25,
    measure: 'כמה זווית קו כתף–ירך השתנתה במהלך החזרה',
    bad: 'שינוי של יותר מ־25°',
    why: 'הנדנוד זורק את הרגליים במקום הבטן',
    fix: 'לעצור לרגע בתחתית כל חזרה ולאסוף את הבטן לפני שמתחילים את ההרמה הבאה.',
  },
  // ---- Upright row ----
  {
    id: 'elbowHigh',
    kinds: ['upright'],
    view: 'front',
    name: 'מרפקים מעל הכתפיים',
    cue: 'מרפקים עד הכתף',
    short: 'מרפקים גבוהים',
    rank: 1,
    limit: 0.1,
    measure: 'כמה המרפק גבוה מהכתף, ביחס לאורך הזרוע העליונה (4 פריימים ברצף)',
    bad: 'יותר מ־10% מאורך הזרוע',
    why: 'משיכה גבוהה מדי לוחצת על מפרק הכתף',
    fix: 'לעצור את המשיכה כשהמרפקים מגיעים לגובה הכתפיים ולהימנע מאחיזה צרה מדי.',
  },
  // ---- Rear-delt fly ----
  {
    id: 'flyLow',
    kinds: ['fly'],
    view: 'side',
    name: 'פתיחה חלקית',
    cue: 'לפתוח רחב יותר',
    short: 'פתיחה חלקית',
    rank: 2,
    limit: 0.2,
    measure: 'בשיא: כמה שורש כף היד נמוך מהכתף, ביחס לאורך היד',
    bad: 'יותר מ־20% מאורך היד',
    why: 'משקל כבד, או מהירות על חשבון הטווח',
    fix: 'להוריד מעט משקל ולהרחיק את הידיים הצדה עד שיתיישרו בקו הכתפיים.',
  },
  // ---- Kickbacks, skull crushers ----
  {
    id: 'armSwing',
    kinds: ['kickback', 'skull'],
    view: 'side',
    name: 'הזרוע העליונה זזה',
    cue: 'זרוע עליונה יציבה',
    short: 'זרוע זזה',
    rank: 1,
    limit: 20,
    measure: 'כמה זווית הזרוע העליונה השתנתה במהלך החזרה',
    bad: 'שינוי של יותר מ־20°',
    why: 'משקל כבד מדי — הכתף זורקת את המשקל',
    fix: 'להצמיד את המרפקים למקום קבוע ולהזיז רק את האמות בקצב מבוקר.',
  },
  {
    id: 'kickShort',
    kinds: ['kickback'],
    view: 'side',
    name: 'בלי יישור מלא',
    cue: 'יד ישרה לגמרי',
    short: 'בלי יישור',
    rank: 2,
    limit: 155,
    measure: 'זווית המרפק בשיא היישור',
    bad: 'פחות מ־155°',
    why: 'משקל כבד, או מהירות על חשבון הטווח',
    fix: 'ליישר את המרפק עד הסוף לאחור ולהחזיק כיווץ של היד האחורית לשנייה.',
  },
  // ---- Lat pulldown ----
  {
    id: 'pullLean',
    kinds: ['pulldown'],
    view: 'side',
    name: 'נטייה אחורה מוגזמת',
    cue: 'גב זקוף',
    short: 'נטייה אחורה',
    rank: 1,
    limit: 30,
    measure: 'זווית קו כתף–ירך מהאנך בזמן המשיכה (4 פריימים ברצף)',
    bad: 'נטייה של יותר מ־30° לאחור',
    why: 'משקל כבד מדי — משקל הגוף מושך את המוט במקום הגב הרחב',
    fix: 'להוריד מעט משקל, לקבע את הירכיים מתחת לכרית ולהישען רק כ־15 מעלות לאחור.',
  },
  {
    id: 'pullShort',
    kinds: ['pulldown'],
    view: 'side',
    name: 'משיכה חלקית',
    cue: 'מרפקים למטה',
    short: 'משיכה קצרה',
    rank: 2,
    limit: 105,
    measure: 'זווית המרפק בנקודה הנמוכה של המשיכה',
    bad: 'המרפק לא ירד אל מתחת ל־105° ולא עבר את קו הכתף',
    why: 'הגב לא ננעל למטה, או שהמשקל כבד מדי',
    fix: 'למשוך את המרפקים למטה לכיוון הצלעות עד שהמוט מגיע לקו החזה העליון.',
  },
  // ---- Seated cable row ----
  {
    id: 'rowLean',
    kinds: ['cablerow'],
    view: 'side',
    name: 'נדנוד מוגזם של הגו',
    cue: 'גב יציב',
    short: 'נדנוד בגו',
    rank: 1,
    limit: 25,
    measure: 'טווח התנודה של קו כתף–ירך לאורך החזרה',
    bad: 'תנודה של יותר מ־25° לאורך החזרה',
    why: 'תנופה מהגב התחתון במקום משיכה נקייה מהשכמות',
    fix: 'לשמור על בית חזה מורם וגב ניטרלי ולקרב שכמות זו לזו בלי להישען אחורה.',
  },
  {
    id: 'cableRowShort',
    kinds: ['cablerow'],
    view: 'side',
    name: 'משיכה חלקית',
    cue: 'מרפקים אחורה',
    short: 'לא עד הגוף',
    rank: 2,
    limit: 105,
    measure: 'זווית המרפק בשיא המשיכה',
    bad: 'המרפק לא התכופף אל מתחת ל־105° ולא עבר מאחורי הגו',
    why: 'רק הידיים עובדות בלי סגירה מלאה של השכמות',
    fix: 'להוביל את המשיכה מהמרפקים לאחור ולעצור לרגע כשהידיות מגיעות לצלעות.',
  },
  // ---- Tricep pushdown ----
  {
    id: 'pushElbow',
    kinds: ['pushdown'],
    view: 'side',
    name: 'מרפקים זזים קדימה',
    cue: 'מרפקים צמודים',
    short: 'מרפקים זזים',
    rank: 1,
    limit: 25,
    measure: 'הזווית של הזרוע העליונה מהאנך בזמן הדחיפה (4 פריימים ברצף)',
    bad: 'תזוזה של יותר מ־25° בזרוע העליונה',
    why: 'הכתפיים והחזה עוזרים לדחוף במקום לבודד את היד האחורית',
    fix: 'להצמיד את המרפקים לצדי הגוף ולהזיז רק את האמה סביב ציר המרפק.',
  },
  {
    id: 'pushShort',
    kinds: ['pushdown'],
    view: 'side',
    name: 'בלי יישור מלא למטה',
    cue: 'ליישר עד הסוף',
    short: 'בלי יישור',
    rank: 2,
    limit: 155,
    measure: 'זווית המרפק בשיא הדחיפה למטה',
    bad: 'פחות מ־155° — היד האחורית לא ננעלת בתחתית',
    why: 'משקל כבד מדי, או קצב מהיר על חשבון סיום התנועה',
    fix: 'ללחוץ עד ליישור מלא של המרפקים בתחתית ולהחזיק כיווץ קצר של שריר היד האחורית.',
  },
  // ---- Face pull ----
  {
    id: 'faceLow',
    kinds: ['facepull'],
    view: 'side',
    name: 'מרפקים נופלים למטה',
    cue: 'מרפקים גבוהים',
    short: 'מרפקים נמוכים',
    rank: 1,
    limit: 0.18,
    measure: 'כמה המרפק נמוך מקו הכתף בזמן המשיכה, ביחס לאורך הזרוע (4 פריימים ברצף)',
    bad: 'המרפק יורד ביותר מ־18% מאורך הזרוע מתחת לכתף',
    why: 'התנועה הופכת לחתירה רגילה במקום עבודה על הכתף האחורית',
    fix: 'לשמור על המרפקים בגובה הכתפיים לאורך כל המשיכה ולפתוח אותם החוצה.',
  },
  {
    id: 'faceShort',
    kinds: ['facepull'],
    view: 'side',
    name: 'משיכה קצרה מדי',
    cue: 'למשוך לאוזניים',
    short: 'משיכה קצרה',
    rank: 2,
    limit: 110,
    measure: 'זווית המרפק וקרבת הידיים לקו הפנים בשיא המשיכה',
    bad: 'המרפק לא נסגר אל מתחת ל־110° והידיים לא הגיעו לקו הפנים',
    why: 'משקל כבד מדי מונע סיבוב חיצוני מלא של הכתף',
    fix: 'למשוך את קצות החבל אל צדי האוזניים ולסובב את האגודלים לאחור בסיום.',
  },
  // ---- Chest fly ----
  {
    id: 'flyBend',
    kinds: ['chestfly'],
    view: 'front',
    name: 'מרפקים מתכופפים כמו לחיצה',
    cue: 'ידיים פתוחות',
    short: 'כיפוף יתר',
    rank: 1,
    limit: 105,
    measure: 'זווית המרפק במהלך סגירת הזרועות (4 פריימים ברצף)',
    bad: 'המרפק מתכופף אל מתחת ל־105° והתנועה הופכת ללחיצה',
    why: 'משקל כבד מדי גורם לכופף מרפקים כדי לקצר את המנוף',
    fix: 'לשמור על כיפוף קל וקבוע במרפקים כאילו מחבקים עץ רחב לאורך כל החזרה.',
  },
  {
    id: 'flyShort',
    kinds: ['chestfly'],
    view: 'front',
    name: 'סגירה חלקית',
    cue: 'לקרב ידיים',
    short: 'סגירה חלקית',
    rank: 2,
    limit: 0.75,
    measure: 'המרחק בין שורשי כף היד בשיא הסגירה ביחס לרוחב הכתפיים',
    bad: 'הידיים נשארות רחוקות יותר מ־75% מרוחב הכתפיים',
    why: 'טווח חלקי שמפספס את שיא הכיווץ במרכז החזה',
    fix: 'לקרב את שורשי כף היד עד מול מרכז החזה ולהחזיק כיווץ לשנייה לפני הפתיחה.',
  },
  // ---- Leg press ----
  {
    id: 'legShallow',
    kinds: ['legpress'],
    view: 'side',
    name: 'ירידה חלקית מדי',
    cue: 'עוד קצת עומק',
    short: 'טווח קצר',
    rank: 1,
    limit: 100,
    measure: 'זווית הברך בנקודה העמוקה ביותר',
    bad: 'הברך לא מתכופפת אל מתחת ל־100°',
    why: 'משקל כבד מדי, או עצירה מוקדמת לפני עבודה מלאה של הארבע־ראשי',
    fix: 'להוריד את המשטח בשליטה עד שהברכיים מגיעות לזווית של 90 מעלות בלי לנתק את הגב התחתון.',
  },
  {
    id: 'legLock',
    kinds: ['legpress'],
    view: 'side',
    name: 'נעילה חדה של הברכיים',
    cue: 'לא לנעול ברכיים',
    short: 'נעילת ברכיים',
    rank: 2,
    limit: 174,
    measure: 'זווית הברך בשיא הדחיפה (4 פריימים ברצף או בין חזרות)',
    bad: 'יישור חד מעבר ל־174° בעומס מלא',
    why: 'נעילה חזקה מדי מעבירה עומס מיותר למפרק הברך',
    fix: 'לעצור את הדחיפה מעט לפני נעילה מלאה ולשמור על מתח רציף בשרירי הרגליים.',
  },
  // ---- Leg extension ----
  {
    id: 'extShort',
    kinds: ['legext'],
    view: 'side',
    name: 'פשיטה חלקית למעלה',
    cue: 'ליישר עד למעלה',
    short: 'פשיטה חלקית',
    rank: 1,
    limit: 155,
    measure: 'זווית הברך בשיא ההרמה',
    bad: 'פחות מ־155° — הברך לא מתיישרת עד הסוף',
    why: 'משקל כבד מדי, או תנופה שלא מסיימת את הכיווץ',
    fix: 'להרים את הכרית בשליטה עד ליישור כמעט מלא ולהחזיק כיווץ קצר בראש התנועה.',
  },
  // ---- Leg curl ----
  {
    id: 'curlHip',
    kinds: ['legcurl'],
    view: 'side',
    name: 'אגן מתרומם מהכרית',
    cue: 'אגן צמוד לכרית',
    short: 'אגן מתרומם',
    rank: 1,
    limit: 0.12,
    measure: 'כמה האגן עלה לעומת עמדת ההתחלה, ביחס לאורך הגו (4 פריימים ברצף)',
    bad: 'התרוממות של יותר מ־12% מאורך הגו',
    why: 'הגב התחתון מפצה כדי להרים משקל כבד מדי',
    fix: 'לדחוף את האגן בעדינות אל הכרית ולאחוז היטב בידיות לאורך כל הכפיפה.',
  },
  {
    id: 'curlShort',
    kinds: ['legcurl'],
    view: 'side',
    name: 'כפיפה חלקית',
    cue: 'עקבים לישבן',
    short: 'כפיפה קצרה',
    rank: 2,
    limit: 100,
    measure: 'זווית הברך בשיא הכפיפה',
    bad: 'הברך לא מתכופפת אל מתחת ל־100°',
    why: 'משקל כבד מדי מונע עבודה מלאה של מיתרי הירך',
    fix: 'להוריד מעט משקל ולכופף את העקבים עד מעבר ל־90 מעלות בקצב מבוקר.',
  },
  // ---- Crunch ----
  {
    id: 'crunchShort',
    kinds: ['crunch'],
    view: 'side',
    name: 'כפיפה קטנה מדי',
    cue: 'שכמות מהמזרן',
    short: 'טווח קטן',
    rank: 1,
    limit: 115,
    measure: 'זווית כתף–ירך–ברך בשיא הכפיפה',
    bad: 'הגו לא מתכופף אל מתחת ל־115°',
    why: 'משיכה מהצוואר במקום גלגול אמיתי של בית החזה לעבר האגן',
    fix: 'לנשוף בעלייה, לנתק את השכמות מהמזרן ולקרב את הצלעות אל האגן בלי למשוך את הראש.',
  },
  {
    id: 'crunchFast',
    kinds: ['crunch'],
    view: 'side',
    name: 'ירידה מהירה עם תנופה',
    cue: 'לרדת בשליטה',
    short: 'מהר מדי',
    rank: 2,
    limit: 0.35,
    measure: 'הזמן משיא הכפיפה ועד החזרה למזרן',
    bad: 'פחות מ־0.35 שניות בירידה',
    why: 'נפילה חופשית למזרן מבטלת את העבודה האקסצנטרית בבטן',
    fix: 'להחזיר את הגב למזרן לאט חוליה אחר חוליה ולשמור על מתח קל בבטן.',
  },
  // ---- Wall sit ----
  {
    id: 'wallHigh',
    kinds: ['wallsit'],
    view: 'side',
    name: 'אגן גבוה מדי',
    cue: 'לרדת ל־90 מעלות',
    short: 'גבוה מדי',
    rank: 1,
    limit: 110,
    measure: 'זווית הברך בזמן ההחזקה (4 פריימים ברצף)',
    bad: 'זווית הברך נשארת מעל 110° במקום ישיבה של כ־90°',
    why: 'עייפות בארבע־ראשי גורמת להחליק מעלה על הקיר',
    fix: 'להחליק עם הגב מטה עד שהירכיים מקבילות לרצפה והברכיים בדיוק מעל הקרסוליים.',
  },
  // ---- Hollow hold ----
  {
    id: 'hollowArch',
    kinds: ['hollowhold'],
    view: 'side',
    name: 'גב תחתון מתקשת',
    cue: 'גב צמוד למזרן',
    short: 'גב מתקשת',
    rank: 1,
    limit: 14,
    measure: 'הסטייה מקו הגו–אגן כאשר הגב התחתון מתרומם מהרצפה (4 פריימים ברצף)',
    bad: 'קשת של יותר מ־14° בגב התחתון',
    why: 'הרגליים נמוכות מדי ביחס ליכולת ההחזקה של הבטן',
    fix: 'להרים מעט את הרגליים או לכופף ברכיים קלות כדי לשמור את הגב התחתון לחוץ למזרן.',
  },
];

export const RULE: Readonly<Record<RuleId, FormRule>> = Object.fromEntries(
  RULES.map((r) => [r.id, r])
) as Record<RuleId, FormRule>;

const BY_RANK: readonly RuleId[] = [...RULES].sort((a, b) => a.rank - b.rank).map((r) => r.id);

/** Highest-priority rule first. */
export function byRank(ids: readonly RuleId[]): RuleId[] {
  return [...ids].sort((a, b) => RULE[a].rank - RULE[b].rank);
}

/** "5, 6 ו־7" — Hebrew list join. */
export function joinHe(items: readonly (string | number)[]): string {
  const parts = items.map(String);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} ו־${parts[parts.length - 1]}`;
}

/**
 * One-line set summary: "8 חזרות. בחזרות 5 ו־6: לא עמוק". Only the most
 * important fault is named — a list of six problems helps nobody mid-workout.
 */
export function summary(
  reps: number,
  faultsByRep: readonly (readonly RuleId[])[],
  judged = true,
  unclear = 0
): string {
  if (!reps) return '';
  const count = reps === 1 ? 'חזרה אחת' : `${reps} חזרות`;
  if (!judged) return `${count} — ספירה בלבד, הטכניקה לא נבדקה`;
  const top = BY_RANK.find((id) => faultsByRep.some((f) => f.includes(id)));
  // A rep partly out of view was not judged: never present it as "good".
  const unseen =
    unclear > 0
      ? ` (${unclear === 1 ? 'חזרה אחת לא נראתה טוב' : `${unclear} חזרות לא נראו טוב`})`
      : '';
  if (!top) return unclear > 0 ? `${count}, בלי הערות${unseen}` : `${count}, כולן טובות`;
  const which = faultsByRep.map((f, k) => (f.includes(top) ? k + 1 : 0)).filter(Boolean);
  const where = which.length === 1 ? `בחזרה ${which[0]}` : `בחזרות ${joinHe(which)}`;
  return `${count}. ${where}: ${RULE[top].short}${unseen}`;
}

/** Plank summary: "45 שניות. גב שוקע: 2 פעמים". */
export function holdSummary(seconds: number, counts: Partial<Record<RuleId, number>>): string {
  const bad = Object.entries(counts)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([id, n]) => `${RULE[id as RuleId].short}: ${n === 1 ? 'פעם אחת' : `${n} פעמים`}`);
  return `${seconds} שניות${bad.length ? `. ${bad.join(', ')}` : ' בתנוחה טובה'}`;
}

export type BonePair = readonly [number, number];

const LEG_JOINTS = [23, 24, 25, 26, 27, 28] as const;
const LEG_BONES: readonly BonePair[] = [
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];
const TORSO_JOINTS = [11, 12, 23, 24] as const;
const TORSO_BONES: readonly BonePair[] = [
  [11, 23],
  [12, 24],
];
const ARM_JOINTS = [11, 12, 13, 14, 15, 16] as const;
const ARM_BONES: readonly BonePair[] = [
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
];
const UPPER_ARM_JOINTS = [11, 12, 13, 14] as const;
const UPPER_ARM_BONES: readonly BonePair[] = [
  [11, 13],
  [12, 14],
];
const FOOT_JOINTS = [27, 28, 29, 30, 31, 32] as const;
const FOOT_BONES: readonly BonePair[] = [
  [27, 29],
  [29, 31],
  [28, 30],
  [30, 32],
];
const LINE_JOINTS = [11, 12, 23, 24, 27, 28] as const;
const LINE_BONES: readonly BonePair[] = [
  [11, 23],
  [23, 25],
  [25, 27],
  [12, 24],
  [24, 26],
  [26, 28],
];
const HIP_HINGE_JOINTS = [11, 12, 23, 24, 25, 26] as const;
const HIP_HINGE_BONES: readonly BonePair[] = [
  [11, 23],
  [23, 25],
  [12, 24],
  [24, 26],
];

/** MediaPipe landmark indices involved in each fault, for live skeleton highlighting. */
export const FAULT_JOINTS: Readonly<Record<RuleId, readonly number[]>> = {
  valgus: LEG_JOINTS,
  depth: [23, 24, 25, 26],
  lean: TORSO_JOINTS,
  heel: FOOT_JOINTS,
  sag: LINE_JOINTS,
  pike: LINE_JOINTS,
  shallowPush: ARM_JOINTS,
  bar: [15, 16, 23, 24, 25, 26, 27, 28],
  squatty: LEG_JOINTS,
  splitDepth: LEG_JOINTS,
  splitLean: TORSO_JOINTS,
  bridgeTop: HIP_HINGE_JOINTS,
  lockout: ARM_JOINTS,
  arch: TORSO_JOINTS,
  shrug: [7, 8, 11, 12],
  hipDrop: LINE_JOINTS,
  shrugLow: [7, 8, 11, 12],
  swing: TORSO_JOINTS,
  elbowDrift: UPPER_ARM_JOINTS,
  dipDeep: UPPER_ARM_JOINTS,
  armFwd: UPPER_ARM_JOINTS,
  chinUp: [9, 10, 15, 16],
  hangLow: ARM_JOINTS,
  rowTop: ARM_JOINTS,
  feetOut: LEG_JOINTS,
  armsUp: ARM_JOINTS,
  calfLow: FOOT_JOINTS,
  sideKnee: LEG_JOINTS,
  sideLean: TORSO_JOINTS,
  legLow: LINE_JOINTS,
  legBend: LEG_JOINTS,
  dropFast: ARM_JOINTS,
  hipUp: TORSO_JOINTS,
  torsoRise: TORSO_JOINTS,
  rowShort: ARM_JOINTS,
  kbArms: HIP_HINGE_JOINTS,
  hipOpen: [23, 24],
  seesaw: LINE_JOINTS,
  hangHalf: HIP_HINGE_JOINTS,
  hangSwing: TORSO_JOINTS,
  elbowHigh: UPPER_ARM_JOINTS,
  flyLow: ARM_JOINTS,
  armSwing: UPPER_ARM_JOINTS,
  kickShort: ARM_JOINTS,
  pullLean: TORSO_JOINTS,
  pullShort: ARM_JOINTS,
  rowLean: TORSO_JOINTS,
  cableRowShort: ARM_JOINTS,
  pushElbow: UPPER_ARM_JOINTS,
  pushShort: ARM_JOINTS,
  faceLow: UPPER_ARM_JOINTS,
  faceShort: ARM_JOINTS,
  flyBend: ARM_JOINTS,
  flyShort: ARM_JOINTS,
  legShallow: LEG_JOINTS,
  legLock: LEG_JOINTS,
  extShort: LEG_JOINTS,
  curlShort: LEG_JOINTS,
  curlHip: HIP_HINGE_JOINTS,
  crunchShort: HIP_HINGE_JOINTS,
  crunchFast: TORSO_JOINTS,
  wallHigh: LEG_JOINTS,
  hollowArch: LINE_JOINTS,
};

/** Skeleton segments highlighted in real time when a fault triggers. */
export const FAULT_BONES: Readonly<Record<RuleId, readonly BonePair[]>> = {
  valgus: LEG_BONES,
  depth: [
    [23, 25],
    [24, 26],
  ],
  lean: TORSO_BONES,
  heel: FOOT_BONES,
  sag: LINE_BONES,
  pike: LINE_BONES,
  shallowPush: ARM_BONES,
  bar: [[13, 15], [14, 16], ...LEG_BONES],
  squatty: LEG_BONES,
  splitDepth: LEG_BONES,
  splitLean: TORSO_BONES,
  bridgeTop: HIP_HINGE_BONES,
  lockout: ARM_BONES,
  arch: TORSO_BONES,
  shrug: [
    [11, 12],
    [11, 13],
    [12, 14],
  ],
  hipDrop: LINE_BONES,
  shrugLow: [[11, 12]],
  swing: TORSO_BONES,
  elbowDrift: UPPER_ARM_BONES,
  dipDeep: UPPER_ARM_BONES,
  armFwd: UPPER_ARM_BONES,
  chinUp: [
    [13, 15],
    [14, 16],
  ],
  hangLow: ARM_BONES,
  rowTop: ARM_BONES,
  feetOut: LEG_BONES,
  armsUp: ARM_BONES,
  calfLow: FOOT_BONES,
  sideKnee: LEG_BONES,
  sideLean: TORSO_BONES,
  legLow: LINE_BONES,
  legBend: LEG_BONES,
  dropFast: ARM_BONES,
  hipUp: [...TORSO_BONES, [23, 24]],
  torsoRise: TORSO_BONES,
  rowShort: ARM_BONES,
  kbArms: HIP_HINGE_BONES,
  hipOpen: [[23, 24], ...TORSO_BONES],
  seesaw: LINE_BONES,
  hangHalf: HIP_HINGE_BONES,
  hangSwing: TORSO_BONES,
  elbowHigh: UPPER_ARM_BONES,
  flyLow: ARM_BONES,
  armSwing: UPPER_ARM_BONES,
  kickShort: ARM_BONES,
  pullLean: TORSO_BONES,
  pullShort: ARM_BONES,
  rowLean: TORSO_BONES,
  cableRowShort: ARM_BONES,
  pushElbow: UPPER_ARM_BONES,
  pushShort: ARM_BONES,
  faceLow: UPPER_ARM_BONES,
  faceShort: ARM_BONES,
  flyBend: ARM_BONES,
  flyShort: ARM_BONES,
  legShallow: LEG_BONES,
  legLock: LEG_BONES,
  extShort: LEG_BONES,
  curlShort: LEG_BONES,
  curlHip: [...TORSO_BONES, [23, 24]],
  crunchShort: HIP_HINGE_BONES,
  crunchFast: TORSO_BONES,
  wallHigh: LEG_BONES,
  hollowArch: LINE_BONES,
};

/** Directional correction vector drawn as an arrow on the faulty joint in live video. */
export interface FaultVector {
  readonly joint: 'hip' | 'knee' | 'shoulder' | 'elbow' | 'wrist' | 'ankle' | 'torso';
  /** Normalized horizontal component: +1 = outward/back, -1 = inward/close. */
  readonly dx: number;
  /** Normalized vertical component: +1 = push down, -1 = lift up. */
  readonly dy: number;
  /** Draw arrows symmetrically on both left and right joints when true. */
  readonly bilateral?: boolean;
  /** Short Hebrew directional label rendered next to the vector arrow. */
  readonly labelHe: string;
}

const DIAG = Math.SQRT1_2;

/** Normalized directional correction vector for every rule. */
export const FAULT_VECTOR: Readonly<Record<RuleId, FaultVector>> = {
  valgus: { joint: 'knee', dx: 1, dy: 0, bilateral: true, labelHe: 'ברכיים החוצה' },
  depth: { joint: 'hip', dx: 0, dy: 1, labelHe: 'אגן למטה' },
  lean: { joint: 'torso', dx: DIAG, dy: -DIAG, labelHe: 'חזה למעלה' },
  heel: { joint: 'ankle', dx: 0, dy: 1, labelHe: 'עקבים לרצפה' },
  sag: { joint: 'hip', dx: 0, dy: -1, labelHe: 'אגן למעלה' },
  pike: { joint: 'hip', dx: 0, dy: 1, labelHe: 'אגן למטה' },
  shallowPush: { joint: 'torso', dx: 0, dy: 1, labelHe: 'חזה למטה' },
  bar: { joint: 'wrist', dx: -1, dy: 0, labelHe: 'מוט צמוד' },
  squatty: { joint: 'hip', dx: 1, dy: 0, labelHe: 'אגן אחורה' },
  splitDepth: { joint: 'hip', dx: 0, dy: 1, labelHe: 'אגן למטה' },
  splitLean: { joint: 'torso', dx: DIAG, dy: -DIAG, labelHe: 'גו זקוף' },
  bridgeTop: { joint: 'hip', dx: 0, dy: -1, labelHe: 'אגן למעלה' },
  lockout: { joint: 'wrist', dx: 0, dy: -1, labelHe: 'ידיים למעלה' },
  arch: { joint: 'torso', dx: -1, dy: 0, labelHe: 'צלעות פנימה' },
  shrug: { joint: 'shoulder', dx: 0, dy: 1, bilateral: true, labelHe: 'כתפיים למטה' },
  hipDrop: { joint: 'hip', dx: 0, dy: -1, labelHe: 'אגן למעלה' },
  shrugLow: { joint: 'shoulder', dx: 0, dy: -1, bilateral: true, labelHe: 'כתפיים למעלה' },
  swing: { joint: 'torso', dx: -1, dy: 0, labelHe: 'גו יציב' },
  elbowDrift: { joint: 'elbow', dx: 1, dy: 0, labelHe: 'מרפקים אחורה' },
  dipDeep: { joint: 'shoulder', dx: 0, dy: -1, labelHe: 'עצירה מוקדמת' },
  armFwd: { joint: 'elbow', dx: 1, dy: 0, labelHe: 'מרפקים אחורה' },
  chinUp: { joint: 'shoulder', dx: 0, dy: -1, bilateral: true, labelHe: 'משיכה גבוהה' },
  hangLow: { joint: 'elbow', dx: 0, dy: 1, bilateral: true, labelHe: 'יישור למטה' },
  rowTop: { joint: 'torso', dx: 0, dy: -1, labelHe: 'חזה למוט' },
  feetOut: { joint: 'ankle', dx: 1, dy: 0, bilateral: true, labelHe: 'רגליים החוצה' },
  armsUp: { joint: 'wrist', dx: 0, dy: -1, bilateral: true, labelHe: 'ידיים למעלה' },
  calfLow: { joint: 'ankle', dx: 0, dy: -1, labelHe: 'עקבים למעלה' },
  sideKnee: { joint: 'knee', dx: 1, dy: 0, labelHe: 'ברך החוצה' },
  sideLean: { joint: 'torso', dx: 0, dy: -1, labelHe: 'חזה למעלה' },
  legLow: { joint: 'ankle', dx: 0, dy: -1, labelHe: 'רגליים למעלה' },
  legBend: { joint: 'knee', dx: 1, dy: 0, labelHe: 'ליישר ברכיים' },
  dropFast: { joint: 'wrist', dx: 0, dy: -1, labelHe: 'הורדה איטית' },
  hipUp: { joint: 'hip', dx: 0, dy: 1, labelHe: 'ישבן לספסל' },
  torsoRise: { joint: 'torso', dx: 0, dy: 1, labelHe: 'גו קבוע' },
  rowShort: { joint: 'elbow', dx: 0, dy: -1, labelHe: 'מרפקים למעלה' },
  kbArms: { joint: 'hip', dx: -1, dy: 0, labelHe: 'דחיפת אגן' },
  hipOpen: { joint: 'hip', dx: 0, dy: 1, labelHe: 'אגן מאוזן' },
  seesaw: { joint: 'ankle', dx: 0, dy: -1, labelHe: 'רגל אחורית למעלה' },
  hangHalf: { joint: 'knee', dx: 0, dy: -1, labelHe: 'רגליים למעלה' },
  hangSwing: { joint: 'hip', dx: -1, dy: 0, labelHe: 'בלי נדנוד' },
  elbowHigh: { joint: 'elbow', dx: 0, dy: 1, bilateral: true, labelHe: 'מרפקים עד הכתף' },
  flyLow: { joint: 'wrist', dx: 0, dy: -1, labelHe: 'פתיחה גבוהה' },
  armSwing: { joint: 'elbow', dx: 0, dy: 1, labelHe: 'זרוע יציבה' },
  kickShort: { joint: 'wrist', dx: 1, dy: 0, labelHe: 'יישור לאחור' },
  pullLean: { joint: 'torso', dx: -1, dy: 0, labelHe: 'גו זקוף' },
  pullShort: { joint: 'elbow', dx: 0, dy: 1, labelHe: 'מרפקים למטה' },
  rowLean: { joint: 'torso', dx: -1, dy: 0, labelHe: 'גו יציב' },
  cableRowShort: { joint: 'elbow', dx: 1, dy: 0, labelHe: 'מרפקים אחורה' },
  pushElbow: { joint: 'elbow', dx: 1, dy: 0, labelHe: 'מרפקים צמודים' },
  pushShort: { joint: 'wrist', dx: 0, dy: 1, labelHe: 'יישור למטה' },
  faceLow: { joint: 'elbow', dx: 0, dy: -1, labelHe: 'מרפקים למעלה' },
  faceShort: { joint: 'wrist', dx: 1, dy: 0, labelHe: 'ידיים לאוזניים' },
  flyBend: { joint: 'elbow', dx: 1, dy: 0, bilateral: true, labelHe: 'ידיים פתוחות' },
  flyShort: { joint: 'wrist', dx: -1, dy: 0, bilateral: true, labelHe: 'לקרב ידיים' },
  legShallow: { joint: 'knee', dx: -1, dy: 0, labelHe: 'עוד עומק' },
  legLock: { joint: 'knee', dx: 0, dy: 1, labelHe: 'ברך רכה' },
  extShort: { joint: 'ankle', dx: 0, dy: -1, labelHe: 'ליישר למעלה' },
  curlShort: { joint: 'ankle', dx: 1, dy: 0, labelHe: 'עקבים לישבן' },
  curlHip: { joint: 'hip', dx: 0, dy: 1, labelHe: 'אגן לכרית' },
  crunchShort: { joint: 'shoulder', dx: 0, dy: -1, labelHe: 'שכמות למעלה' },
  crunchFast: { joint: 'shoulder', dx: 0, dy: -1, labelHe: 'ירידה איטית' },
  wallHigh: { joint: 'hip', dx: 0, dy: 1, labelHe: 'אגן למטה' },
  hollowArch: { joint: 'hip', dx: 0, dy: 1, labelHe: 'גב למזרן' },
};

export interface PrimaryAngleJoints {
  readonly nameHe: string;
  /** [a, vertex, c] MediaPipe indices on the left side. */
  readonly left: readonly [number, number, number];
  /** [a, vertex, c] MediaPipe indices on the right side. */
  readonly right: readonly [number, number, number];
}

const KNEE_ANGLE: PrimaryAngleJoints = {
  nameHe: 'ברך',
  left: [23, 25, 27],
  right: [24, 26, 28],
};
const ELBOW_ANGLE: PrimaryAngleJoints = {
  nameHe: 'מרפק',
  left: [11, 13, 15],
  right: [12, 14, 16],
};
const HIP_ANGLE: PrimaryAngleJoints = {
  nameHe: 'ירך',
  left: [11, 23, 25],
  right: [12, 24, 26],
};
const SHOULDER_ANGLE: PrimaryAngleJoints = {
  nameHe: 'כתף',
  left: [23, 11, 13],
  right: [24, 12, 14],
};
const BODY_LINE_ANGLE: PrimaryAngleJoints = {
  nameHe: 'קו גוף',
  left: [11, 23, 27],
  right: [12, 24, 28],
};

/** Primary joint angle triple per movement family for the live protractor arc. */
export const PRIMARY_ANGLE_JOINTS: Readonly<Record<MoveKind, PrimaryAngleJoints>> = {
  squat: KNEE_ANGLE,
  jumpsquat: KNEE_ANGLE,
  pushup: ELBOW_ANGLE,
  kneepush: ELBOW_ANGLE,
  rdl: HIP_ANGLE,
  deadlift: HIP_ANGLE,
  goodmorning: HIP_ANGLE,
  split: KNEE_ANGLE,
  bridge: HIP_ANGLE,
  plank: BODY_LINE_ANGLE,
  sideplank: BODY_LINE_ANGLE,
  press: ELBOW_ANGLE,
  raise: SHOULDER_ANGLE,
  shrugs: {
    nameHe: 'כתף',
    left: [7, 11, 12],
    right: [8, 12, 11],
  },
  curl: ELBOW_ANGLE,
  dip: ELBOW_ANGLE,
  overhead: ELBOW_ANGLE,
  pullup: ELBOW_ANGLE,
  row: ELBOW_ANGLE,
  jacks: SHOULDER_ANGLE,
  calf: {
    nameHe: 'קרסול',
    left: [25, 27, 31],
    right: [26, 28, 32],
  },
  lateral: KNEE_ANGLE,
  legraise: {
    nameHe: 'ירך',
    left: [11, 23, 27],
    right: [12, 24, 28],
  },
  bench: ELBOW_ANGLE,
  bentrow: ELBOW_ANGLE,
  kb: HIP_ANGLE,
  slrdl: HIP_ANGLE,
  hangraise: HIP_ANGLE,
  upright: ELBOW_ANGLE,
  fly: SHOULDER_ANGLE,
  kickback: ELBOW_ANGLE,
  skull: ELBOW_ANGLE,
  pulldown: ELBOW_ANGLE,
  cablerow: ELBOW_ANGLE,
  pushdown: ELBOW_ANGLE,
  facepull: ELBOW_ANGLE,
  chestfly: SHOULDER_ANGLE,
  legpress: KNEE_ANGLE,
  legext: KNEE_ANGLE,
  legcurl: KNEE_ANGLE,
  crunch: HIP_ANGLE,
  wallsit: KNEE_ANGLE,
  hollowhold: HIP_ANGLE,
};
