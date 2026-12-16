// ============================================================================
// formCheck/exerciseClassifier — bilingual Hebrew + English exercise &
// variation classifier covering all 43 movement families.
// ----------------------------------------------------------------------------
// Resolves exact catalog English names and Hebrew aliases first, rejects
// non-camera cardio/outdoor/stretching/locomotion activities, and infers the
// best biomechanical MoveKind plus variation modifiers for custom gym lifts.
// ============================================================================

import { lookupExactMove } from './moves';
import type { MoveKind } from './rules';

export type VariationModifier =
  | 'incline'
  | 'decline'
  | 'single_arm'
  | 'single_leg'
  | 'cable'
  | 'machine'
  | 'smith'
  | 'sumo'
  | 'wide'
  | 'narrow'
  | 'paused'
  | 'tempo'
  | 'band'
  | 'kettlebell'
  | 'dumbbell'
  | 'barbell'
  | 'seated'
  | 'standing';

export const MODIFIER_LABEL_HE: Readonly<Record<VariationModifier, string>> = {
  incline: 'שיפוע חיובי',
  decline: 'שיפוע שלילי',
  single_arm: 'יד אחת',
  single_leg: 'רגל אחת',
  cable: 'כבל',
  machine: 'מכונה',
  smith: 'סמית׳',
  sumo: 'סומו',
  wide: 'אחיזה רחבה',
  narrow: 'אחיזה צרה',
  paused: 'עם עצירה',
  tempo: 'טמפו',
  band: 'גומייה',
  kettlebell: 'קטלבל',
  dumbbell: 'משקולות יד',
  barbell: 'מוט',
  seated: 'בישיבה',
  standing: 'בעמידה',
};

export interface ExerciseClassification {
  readonly kind: MoveKind;
  readonly confidence: 'exact' | 'alias' | 'inferred';
  readonly modifiers: readonly VariationModifier[];
  readonly customCueHe: string | null;
}

const normalizeText = (raw: string): string =>
  raw
    .trim()
    .replace(/['’׳`]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .toLowerCase();

/** Extract equipment, stance, grip, angle, and tempo variation modifiers. */
export function extractVariationModifiers(name: string): readonly VariationModifier[] {
  const s = normalizeText(name);
  if (!s) return [];
  const mods: VariationModifier[] = [];

  const withoutDecline = s.replace(/שיפוע\s*שלילי/g, '');
  const withoutLatWide = s.replace(/גב\s*רחב/g, '');

  if (/\bincline\b/.test(s) || /שיפוע\s*חיובי/.test(s) || /בשיפוע/.test(withoutDecline)) {
    mods.push('incline');
  }
  if (/\bdecline\b/.test(s) || /שיפוע\s*שלילי/.test(s)) {
    mods.push('decline');
  }
  if (/\b(single[\s-]?arm|one[\s-]?arm|1[\s-]?arm)\b/.test(s) || /ביד\s*אחת|יד\s*אחת/.test(s)) {
    mods.push('single_arm');
  }
  if (
    /\b(single[\s-]?leg|one[\s-]?leg|1[\s-]?leg|pistol|b[\s-]?stance)\b/.test(s) ||
    /ברגל\s*אחת|רגל\s*אחת|עמידת\s*b|אקדח/.test(s)
  ) {
    mods.push('single_leg');
  }
  if (
    /\b(cable|pulley|crossover|rope\s+pushdown|rope\s+curl|rope\s+hammer)\b/.test(s) ||
    /בכבל|כבלים|כבל|פולי|בחבל|עם\s*חבל/.test(s)
  ) {
    mods.push('cable');
  }
  if (
    /\b(machine|pec\s*deck|hammer\s*strength|hack\s*squat|pendulum\s*squat|leg\s*press|leg\s*extension|leg\s*curl)\b/.test(
      s
    ) ||
    /במכונה|מכונת|מכונה|האמר/.test(s)
  ) {
    mods.push('machine');
  }
  if (/\bsmith\b/.test(s) || /בסמית|סמית/.test(s)) {
    mods.push('smith');
  }
  if (/\bsumo\b/.test(s) || /סומו/.test(s)) {
    mods.push('sumo');
  }
  if (
    /\b(wide[\s-]?grip|wide[\s-]?stance|wide)\b/.test(s) ||
    /אחיזה\s*רחבה|עמידה\s*רחבה|רחבה|מקבילים\s*רחב|מתח\s*רחב/.test(withoutLatWide)
  ) {
    mods.push('wide');
  }
  if (
    /\b(close[\s-]?grip|narrow[\s-]?grip|narrow|diamond|v[\s-]?bar)\b/.test(s) ||
    /אחיזה\s*צרה|עמידה\s*צרה|חזה\s*צרה|יהלום|במשולש/.test(s)
  ) {
    mods.push('narrow');
  }
  if (/\b(paused|pause)\b/.test(s) || /עם\s*עצירה|עצירה\s*בתחתית|השהיה|פאוזה/.test(s)) {
    mods.push('paused');
  }
  if (
    /\b(tempo|slow|eccentric|negative)\b/.test(s) ||
    /טמפו|איטי|אקסצנטרי|שלילי/.test(withoutDecline)
  ) {
    mods.push('tempo');
  }
  if (/\b(band|banded|resistance\s*band)\b/.test(s) || /בגומייה|עם\s*גומייה|גומייה|גומיה/.test(s)) {
    mods.push('band');
  }
  if (/\b(kettlebell|kb)\b/.test(s) || /קטלבל/.test(s)) {
    mods.push('kettlebell');
  }
  if (
    /\b(dumbbell|dumbbells|db)\b/.test(s) ||
    /משקולות\s*יד|משקולת\s*יד|עם\s*משקולות|עם\s*משקולת/.test(s)
  ) {
    mods.push('dumbbell');
  }
  if (
    /\b(barbell|ez[\s-]?bar|trap\s*bar|bb)\b/.test(s) ||
    /במוט|מוט\s*ez|מוט\s*משושה|מוט\s*אולימפי|כפיפת\s*מוט/.test(s)
  ) {
    mods.push('barbell');
  }
  if (/\bseated\b/.test(s) || /בישיבה/.test(s)) {
    mods.push('seated');
  }
  if (/\bstanding\b/.test(s) || /בעמידה/.test(s)) {
    mods.push('standing');
  }

  return mods;
}

/** Explicit non-camera activities (cardio, sports, stretches, carries, locomotion). */
const EXCLUDED_PATTERNS: readonly RegExp[] = [
  // Cardio machines, outdoor sports, classes
  /\b(running|treadmill|walking|incline\s*walk|hiking|cycling|stationary\s*bike|elliptical|stair\s*climber|rowing\s*machine|running\s*intervals|hiit|other\s*cardio|jump\s*rope)\b/,
  /\b(swimming|swim|soccer|basketball|tennis|padel|yoga|pilates|dance|zumba|crossfit|boxing|martial\s*arts|stand\s*up\s*paddling|kayaking|surfing|ski|snowboard|climbing)\b/,
  /ריצה|מסילה|הליכה|טיול\s*רגלי|רכיבת\s*אופניים|אופני\s*כושר|שחייה|שחיה|אליפטיקל|מכונת\s*מדרגות|מכונת\s*חתירה|קפיצה\s*בחבל|אינטרוולים|אירובי\s*אחר|אימון\s*hiit/,
  /כדורגל|כדורסל|טניס|פאדל|יוגה|פילאטיס|ריקוד|זומבה|קרוספיט|אגרוף|אומנויות\s*לחימה|גלישת\s*סאפ|קיאק|גלישת\s*גלים|סקי|סנובורד|טיפוס/,
  // Stretching, mobility, foam rolling
  /\b(stretch|stretching|mobility|foam\s*roll|pigeon\s*stretch|couch\s*stretch|downward\s*dog|cobra\s*stretch|childs?\s*pose|forward\s*fold|cat[\s-]?cow|spinal\s*twist|leg\s*swings|arm\s*circles|inchworm|open\s*book|90\/90|hip\s*switch|shoulder\s*dislocate)\b/,
  /מתיחה|מתיחת|מתיחות|מוביליטי|גליל\s*עיסוי|פום\s*רולר|תנוחת\s*יונה|כלב\s*מביט|תנוחת\s*ילד|חתול-?פרה|סיבובי\s*ידיים|נדנוד\s*רגל|תולעת|פתיחת\s*ספר|סיבובי\s*90|העברת\s*גומייה/,
  // Non-stationary locomotion, carries, sleds, battle ropes, breathing
  /\b(walking\s*lunge|monster\s*walk|band\s*walk|farmers?\s*walk|farmer\s*carry|suitcase\s*carry|overhead\s*carry|rack\s*carry|bear\s*hug\s*carry|bear\s*crawl|sled\s*(push|drag|forward|backward)|broad\s*jump|lateral\s*bound|battle\s*rope|stomach\s*vacuum)\b/,
  /בהליכה|הליכת\s*חקלאי|הליכת\s*מונסטר|הליכה\s*צידית|נשיאת\s*מזוודה|נשיאת\s*מלצר|נשיאה\s*קדמית|נשיאת\s*שק|זחילת\s*דוב|מזחלת|קפיצה\s*לרוחק|ניתורים\s*לצד|בחבלים|ואקום/,
];

export function isExcludedActivity(name: string): boolean {
  const s = normalizeText(name);
  if (!s) return true;
  return EXCLUDED_PATTERNS.some((re) => re.test(s));
}

interface KeywordRule {
  readonly kind: MoveKind;
  readonly weight: number;
  readonly pattern: RegExp;
}

/**
 * Weighted bilingual rules covering all 43 families.
 * Specific multi-word patterns carry higher weights (8–12) than broad family
 * keywords (3–5) so compound variations like "Bulgarian Split Squat" beat "Squat".
 */
const KEYWORD_RULES: readonly KeywordRule[] = [
  // ---- Holds ----
  { kind: 'wallsit', weight: 12, pattern: /\bwall\s*sit\b|סקוואט\s*קיר|ישיבת\s*קיר/ },
  {
    kind: 'hollowhold',
    weight: 12,
    pattern:
      /\b(hollow\s*body|hollow\s*hold|l[\s-]?sit|front\s*lever)\b|החזקת\s*סירה|הולו\s*הולד|החזקת\s*l|פרונט\s*לבר/,
  },
  {
    kind: 'sideplank',
    weight: 11,
    pattern:
      /\b(side\s*plank|copenhagen\s*plank|side\s*bend)\b|פלאנק\s*צד|פלאנק\s*צידי|פלאנק\s*קופנהגן|כפיפת\s*צד/,
  },
  {
    kind: 'plank',
    weight: 9,
    pattern:
      /\b(plank|ab\s*wheel|rollout|bird\s*dog|mountain\s*climber|handstand\s*hold)\b|פלאנק|גלגלת\s*בטן|ציפור-?כלב|הרים\s*מטפסים|עמידת\s*ידיים\s*מול\s*קיר/,
  },

  // ---- New lower-body machine families ----
  {
    kind: 'legpress',
    weight: 12,
    pattern: /\bleg\s*press\b|לחיצת\s*רגליים|לג\s*פרס/,
  },
  {
    kind: 'legext',
    weight: 12,
    pattern: /\bleg\s*ext(ension)?\b|פשיטת\s*ברכיים|פשיטת\s*רגליים|לג\s*אקסטנשן/,
  },
  {
    kind: 'legcurl',
    weight: 12,
    pattern:
      /\b(leg\s*curl|hamstring\s*curl|nordic\s*hamstring|glute[\s-]?ham\s*raise)\b|כפיפת\s*ברכיים|כפיפת\s*רגליים|כפיפה\s*נורדית|גלוט-?האם|לג\s*קרל/,
  },

  // ---- New upper-body cable/machine families ----
  {
    kind: 'pulldown',
    weight: 11,
    pattern:
      /\b(lat\s*pulldown|pulldown|pull[\s-]?down)\b|פולי\s*עליון|משיכת\s*פולי|פולדאון|פול-?אובר\s*בכבל/,
  },
  {
    kind: 'facepull',
    weight: 12,
    pattern: /\bface\s*pull\b|פייס\s*פול|משיכה\s*לפנים/,
  },
  {
    kind: 'pushdown',
    weight: 11,
    pattern:
      /\b(triceps?\s*pushdown|rope\s*pushdown|pushdown|push[\s-]?down|triceps?\s*extension\s*machine)\b|פושדאון|פשיטת\s*מרפק(?:ים)?.*(?:בכבל|בחבל|בפולי|במכונה|בגומייה)|פשיטה\s*עם\s*חבל/,
  },
  {
    kind: 'cablerow',
    weight: 10,
    pattern:
      /\b(seated\s*(cable\s*)?row|cable\s*row|seated\s*row\s*machine|band\s*row|woodchopper)\b|חתירה\s*(?:בכבל|בישיבה|במכונה|בגומייה)|חתירה.*(?:בכבל|במכונה|בישיבה)|חוטב\s*עצים/,
  },
  {
    kind: 'fly',
    weight: 11,
    pattern:
      /\b(reverse\s*pec\s*deck|reverse\s*(cable\s*)?fly|rear\s*delt|band\s*pull[\s-]?apart)\b|פרפר\s*הפוך|פרפר\s*אחורי|הרחקה\s*אחורית|הרחקה\s*אופקית\s*בכבל|פתיחת\s*גומייה|כתף\s*אחורית/,
  },
  {
    kind: 'chestfly',
    weight: 10,
    pattern:
      /\b(chest\s*fly|cable\s*fly|cable\s*crossover|pec\s*deck|dumbbell\s*fly|incline\s*dumbbell\s*fly|machine\s*fly)\b|פרפר\s*(?:בכבל|במכונה|עם\s*משקולות|בשיפוע|לחזה)|קרוס\s*אובר|פרפר/,
  },

  // ---- Core rep families ----
  {
    kind: 'hangraise',
    weight: 11,
    pattern:
      /\b(hanging\s*(leg|knee)\s*raise|toes[\s-]?to[\s-]?bar|windshield\s*wiper)\b|הרמת\s*(?:רגליים|ברכיים)\s*בתלייה|רגליים\s*למוט|מגבים\s*בתלייה/,
  },
  {
    kind: 'legraise',
    weight: 10,
    pattern: /\b(lying\s*leg\s*raise|leg\s*raise|dragon\s*flag)\b|הרמת\s*רגליים|דרקון\s*פלאג/,
  },
  {
    kind: 'crunch',
    weight: 10,
    pattern:
      /\b(crunch|sit[\s-]?up|russian\s*twist|dead\s*bug|trx\s*pike|landmine\s*rotation|rotational\s*medicine\s*ball\s*throw)\b|כפיפות\s*בטן|כפיפת\s*בטן|טוויסט\s*רוסי|באג\s*מת|פייק\s*ברצועות|סיבוב\s*לנדמיין|זריקה\s*סיבובית/,
  },

  // ---- Legs: squats, lunges, hinges, bridges, calves ----
  {
    kind: 'jumpsquat',
    weight: 11,
    pattern:
      /\b(jump\s*squat|squat\s*jump|box\s*jump|tuck\s*jump|depth\s*jump|burpee)\b|סקוואט\s*קפיצה|קפיצת\s*סקוואט|קפיצה\s*לקופסה|קפיצת\s*ברכיים|קפיצת\s*עומק|ברפי/,
  },
  {
    kind: 'lateral',
    weight: 11,
    pattern:
      /\b(cossack|lateral\s*lunge|side\s*lunge|hip\s*abduct|hip\s*adduct|fire\s*hydrant|skater\s*jump|clamshell)\b|סקוואט\s*קוזאק|מכרע\s*צידי|מכרעים\s*לצדדים|הרחקת\s*ירך|קירוב\s*ירך|ברז\s*כיבוי|קפיצות\s*מחליק|צדפה/,
  },
  {
    kind: 'split',
    weight: 10,
    pattern:
      /\b(bulgarian|split\s*squat|split\s*jump|reverse\s*lunge|curtsy\s*lunge|step\s*up|lunge)\b|בולגריאן|סקוואט\s*בולגרי|מכרע|לאנג|עלייה\s*על\s*מדרגה|קפיצות\s*פיסוק/,
  },
  {
    kind: 'calf',
    weight: 10,
    pattern:
      /\b(calf\s*raise|tibialis\s*raise|pogo\s*hop)\b|הרמת\s*עקבים|הרמת\s*תאומים|עליות\s*תאומים|קדמת\s*השוק|ניתורי\s*קרסול/,
  },
  {
    kind: 'squat',
    weight: 7,
    pattern: /\b(squat|thruster|wall\s*ball)\b|סקוואט|תראסטר|וול\s*בול/,
  },
  {
    kind: 'slrdl',
    weight: 12,
    pattern:
      /\b(single[\s-]?leg\s*(rdl|romanian|deadlift)|one[\s-]?leg\s*(rdl|deadlift))\b|דדליפט.*(?:ברגל\s*אחת|רגל\s*אחת)/,
  },
  {
    kind: 'rdl',
    weight: 10,
    pattern:
      /\b(romanian\s*deadlift|stiff[\s-]?leg\s*deadlift|rdl|pull[\s-]?through)\b|דדליפט\s*רומני|פול-?תרו/,
  },
  {
    kind: 'goodmorning',
    weight: 10,
    pattern:
      /\b(good\s*morning|hyperextension|hip\s*extension|back\s*extension|windmill)\b|בוקר\s*טוב|גוד\s*מורנינג|פשיטת\s*גב|פשיטת\s*ירך|וינדמיל/,
  },
  {
    kind: 'kb',
    weight: 10,
    pattern:
      /\b(kettlebell\s*(swing|clean|snatch)|kb\s*swing|medicine\s*ball\s*slam)\b|סווינג\s*קטלבל|קטלבל\s*סווינג|הנפת\s*קטלבל|קלין\s*קטלבל|סנאץ\s*קטלבל|הטחת\s*כדור/,
  },
  {
    kind: 'deadlift',
    weight: 8,
    pattern:
      /\b(deadlift|rack\s*pull|power\s*clean|power\s*snatch|sandbag\s*clean|sandbag\s*shouldering)\b|דדליפט|ראק-?פול|נטילה|חטיפה|הנפת\s*שק|שק\s*חול\s*לכתף/,
  },
  {
    kind: 'bridge',
    weight: 10,
    pattern:
      /\b(hip\s*thrust|glute\s*bridge|frog\s*pump|donkey\s*kick|glute\s*kickback|cable\s*kickback|reverse\s*hyper)\b|היפ\s*תראסט|גשר\s*ישבן|דחיפת\s*ירך|דחיקת\s*אגן|שאיבות\s*צפרדע|בעיטת\s*חמור|בעיטה\s*אחורית|קיקבק\s*ישבן|רוורס\s*היפר/,
  },

  // ---- Push-ups, presses, bench, dips ----
  {
    kind: 'kneepush',
    weight: 12,
    pattern: /\b(knee\s*push[\s-]?up|kneeling\s*push[\s-]?up)\b|שכיבות\s*סמיכה\s*על\s*(?:ה)?ברכיים/,
  },
  {
    kind: 'press',
    weight: 11,
    pattern:
      /\b(handstand\s*push[\s-]?up|overhead\s*press|shoulder\s*press|arnold\s*press|military\s*press|behind\s*the\s*neck\s*press|push\s*press|landmine\s*press|clean\s*and\s*jerk|turkish\s*get[\s-]?up)\b|לחיצת\s*כתפיים|לחיצת\s*ארנולד|לחיצה\s*מאחורי\s*העורף|פוש\s*פרס|לחיצת\s*לנדמיין|עמידת\s*ידיים|נטילה\s*ודחיקה|טורקיש\s*גט/,
  },
  {
    kind: 'pushup',
    weight: 9,
    pattern:
      /\b(push[\s-]?up|trx\s*chest\s*press)\b|שכיבות\s*סמיכה|שכיבת\s*סמיכה|חזה\s*ברצועות\s*trx/,
  },
  {
    kind: 'bench',
    weight: 9,
    pattern:
      /\b(bench\s*press|chest\s*press|floor\s*press|incline\s*(dumbbell|barbell|smith|chest)?\s*press|decline\s*(bench|chest)?\s*press|dumbbell\s*press|guillotine\s*press|svend\s*press|jm\s*press|pallof\s*press|chest\s*pass)\b|לחיצת\s*חזה|לחיצת\s*רצפה|לחיצת\s*גיליוטינה|לחיצת\s*סבנד|לחיצת\s*jm|לחיצת\s*פאלוף|מסירת\s*חזה/,
  },
  {
    kind: 'dip',
    weight: 10,
    pattern: /\b(dips?|weighted\s*dip|bench\s*dip|chest\s*dip|assisted\s*dip)\b|מקבילים/,
  },

  // ---- Shoulders: raises, shrugs, upright ----
  {
    kind: 'raise',
    weight: 9,
    pattern:
      /\b(lateral\s*raise|front\s*raise|y[\s-]?raise|kettlebell\s*halo)\b|הרחקה\s*לצדדים|הרחקות\s*לצדדים|הרמה\s*לצדדים|הרמה\s*לפנים|הרמת\s*y|הילה\s*עם\s*קטלבל/,
  },
  {
    kind: 'shrugs',
    weight: 10,
    pattern: /\bshrugs?\b|שרוגים|הרמת\s*כתפיים|משיכת\s*כתפיים/,
  },
  {
    kind: 'upright',
    weight: 10,
    pattern: /\b(upright\s*row|high\s*pull)\b|חתירה\s*אנכית|משיכה\s*גבוהה/,
  },

  // ---- Pulls: pullups, inverted rows, bent rows ----
  {
    kind: 'pullup',
    weight: 10,
    pattern:
      /\b(pull[\s-]?up|chin[\s-]?up|muscle[\s-]?up|dead\s*hang)\b|עליות\s*מתח|עליית\s*כוח|מתח(?:\s|$)|דד\s*הנג|תלייה\s*על\s*מתח/,
  },
  {
    kind: 'row',
    weight: 10,
    pattern:
      /\b(inverted\s*row|table\s*row|trx\s*row|bodyweight\s*row)\b|חתירה\s*הפוכה|חתירה\s*מתחת\s*לשולחן|חתירה\s*ברצועות\s*trx/,
  },
  {
    kind: 'bentrow',
    weight: 8,
    pattern:
      /\b(barbell\s*row|dumbbell\s*row|pendlay\s*row|t[\s-]?bar\s*row|meadows\s*row|seal\s*row|chest[\s-]?supported\s*row|landmine\s*row|kettlebell\s*row|bent[\s-]?over\s*row)\b|חתירה\s*(?:במוט|בהטיה|ביד\s*אחת|עם\s*משקולת|עם\s*קטלבל|בטי-?בר|עם\s*תמיכת\s*חזה)|חתירת\s*(?:פנדליי|מדוז|כלב\s*ים|לנדמיין)/,
  },

  // ---- Arms: curls, overhead triceps, kickbacks, skullcrushers ----
  {
    kind: 'overhead',
    weight: 11,
    pattern:
      /\b(overhead\s*(cable\s*)?triceps?\s*ext|french\s*press)\b|פשיטת\s*מרפק(?:ים)?\s*מעל\s*הראש|פשיטה\s*מעל\s*הראש/,
  },
  {
    kind: 'kickback',
    weight: 11,
    pattern: /\btriceps?\s*kickback\b|פשיטת\s*מרפק(?:ים)?\s*לאחור|קיק-?בק(?!\s*ישבן)/,
  },
  {
    kind: 'skull',
    weight: 11,
    pattern:
      /\b(skull\s*crusher|lying\s*triceps?\s*ext|dumbbell\s*pullover)\b|לחיצה\s*צרפתית|פול-?אובר(?!\s*בכבל)/,
  },
  {
    kind: 'curl',
    weight: 8,
    pattern:
      /\b(biceps?\s*curl|barbell\s*curl|dumbbell\s*curl|hammer\s*curl|preacher\s*curl|concentration\s*curl|spider\s*curl|zottman\s*curl|bayesian.*curl|cable\s*curl|ez[\s-]?bar.*curl|drag\s*curl|reverse\s*curl|21s)\b|כפיפת\s*מרפק|כפיפות\s*מרפק|כפיפת\s*מוט|כפיפות\s*ידיים|כפיפת\s*פטישים|כפיפות\s*יד\s*קדמית|כיסא\s*כומר|כפיפת\s*ריכוז|כפיפת\s*עכביש|כפיפת\s*זוטמן|כפיפת\s*בייזיאן|כפיפת\s*גרירה/,
  },

  // ---- Conditioning ----
  { kind: 'jacks', weight: 10, pattern: /\bjumping\s*jacks?\b|קפיצות\s*גק/ },

  // ---- Generic fallbacks (low weight) ----
  { kind: 'cablerow', weight: 4, pattern: /\brow\b|חתירה/ },
  { kind: 'pushdown', weight: 4, pattern: /\btriceps?\s*ext(ension)?\b|פשיטת\s*מרפק|יד\s*אחורית/ },
  { kind: 'curl', weight: 4, pattern: /\bcurl\b|יד\s*קדמית/ },
  { kind: 'hollowhold', weight: 4, pattern: /\bsuperman\b|סופרמן/ },
];

/** Muscle-group tie-breaker when keywords don't match strongly enough on their own. */
function inferFromMuscleGroup(s: string, muscleGroup?: string): MoveKind | null {
  if (!muscleGroup) return null;
  const mg = muscleGroup.trim().toLowerCase();
  const isPress = /\bpress\b|לחיצ/.test(s);
  const isPull = /\bpull\b|משיכ/.test(s);
  const isCurl = /\bcurl\b|כפיפ/.test(s);
  const isFly = /\bfly\b|פרפר/.test(s);

  if (mg === 'chest') {
    if (isFly) return 'chestfly';
    if (isPress) return 'bench';
  }
  if (mg === 'shoulders') {
    if (isFly) return 'fly';
    if (isPress) return 'press';
  }
  if (mg === 'legs') {
    if (isPress) return 'legpress';
    if (isCurl) return 'legcurl';
  }
  if (mg === 'back') {
    if (isPull) return 'pulldown';
  }
  if (mg === 'biceps' && isCurl) return 'curl';
  if (mg === 'triceps' && (isPress || /ext|פשיט/.test(s))) return 'pushdown';
  if (mg === 'core' && isCurl) return 'crunch';
  return null;
}

/** Build a contextual Hebrew coaching tip when variation modifiers apply. */
function buildCustomCueHe(modifiers: readonly VariationModifier[]): string | null {
  if (modifiers.includes('single_arm')) {
    return 'למקם את הצד העובד מול המצלמה לשמירה על מעקב רציף.';
  }
  if (modifiers.includes('single_leg')) {
    return 'לצלם מהצד של הרגל העובדת כדי לעקוב בצורה מדויקת אחרי הברך והאגן.';
  }
  if (modifiers.includes('paused')) {
    return 'להחזיק עצירה נקייה בתחתית ללא הקפצה.';
  }
  if (modifiers.includes('tempo')) {
    return 'לשמור על קצב ירידה איטי ומבוקר לאורך כל החזרה.';
  }
  if (modifiers.includes('sumo')) {
    return 'לצלם מלפנים או באלכסון כדי לבדוק יציבות ברכיים בעמידה רחבה.';
  }
  if (modifiers.includes('incline') || modifiers.includes('decline')) {
    return 'לצלם מהצד כדי לראות את זווית המרפקים והשיפוע.';
  }
  if (modifiers.includes('cable')) {
    return 'אפשר לצלם גם פלג גוף עליון בלבד — המצלמה תעקוב אחרי הידיים והכתפיים.';
  }
  if (modifiers.includes('smith')) {
    return 'למקם את הטלפון מעט באלכסון כדי שעמודי המכשיר לא יסתירו את המפרקים.';
  }
  if (modifiers.includes('machine')) {
    return 'אפשר לצלם גם את האזור העובד בלבד מהצד או באלכסון.';
  }
  if (modifiers.includes('band')) {
    return 'לשמור על מתח רציף בגומייה ולהימנע מחזרה מהירה מדי.';
  }
  if (modifiers.includes('wide')) {
    return 'לוודא שכל רוחב הידיים והמרפקים נכנס לתמונה לפני תחילת הסט.';
  }
  if (modifiers.includes('narrow')) {
    return 'לצלם מהצד כדי לראות בבירור את תנועת המרפקים הצמודים לגוף.';
  }
  return null;
}

/** Infer a MoveKind using weighted bilingual keywords, or null if unmatched/excluded. */
export function inferExerciseKind(
  name?: string | null,
  opts?: { muscleGroup?: string }
): MoveKind | null {
  if (!name) return null;
  const s = normalizeText(name);
  if (!s || isExcludedActivity(s)) return null;

  let bestKind: MoveKind | null = null;
  let bestScore = 0;

  for (const rule of KEYWORD_RULES) {
    if (rule.pattern.test(s) && rule.weight > bestScore) {
      bestScore = rule.weight;
      bestKind = rule.kind;
    }
  }

  // Disambiguate generic cable/machine/bent-over rows when both "row" and "cable"/"machine"/"seated" appear.
  if (bestKind === 'bentrow' && /\b(cable|seated|machine)\b|בכבל|בישיבה|במכונה/.test(s)) {
    bestKind = 'cablerow';
  }
  // Disambiguate triceps pushdown vs overhead vs skullcrusher when "extension" appears with cable/rope.
  if (bestKind === 'pushdown' && /\boverhead\b|מעל\s*הראש/.test(s)) {
    bestKind = 'overhead';
  }
  // Disambiguate cable fly vs rear-delt reverse fly.
  if (bestKind === 'chestfly' && /\b(reverse|rear)\b|הפוך|אחורי/.test(s)) {
    bestKind = 'fly';
  }

  if (bestKind) return bestKind;
  return inferFromMuscleGroup(s, opts?.muscleGroup);
}

/**
 * Full bilingual exercise & variation classifier.
 * 1. Exact English catalog name or Hebrew alias (`confidence: 'exact' | 'alias'`)
 * 2. Rejects explicit non-camera sports, cardio machines, stretches, carries
 * 3. Weighted bilingual keyword inference across all 43 families (`confidence: 'inferred'`)
 */
export function classifyExercise(
  name?: string | null,
  opts?: { muscleGroup?: string }
): ExerciseClassification | null {
  if (!name || !name.trim()) return null;

  const exact = lookupExactMove(name);
  if (exact) {
    const modifiers = extractVariationModifiers(name);
    return {
      kind: exact.kind,
      confidence: exact.confidence,
      modifiers,
      customCueHe: buildCustomCueHe(modifiers),
    };
  }

  if (isExcludedActivity(name)) return null;

  const inferred = inferExerciseKind(name, opts);
  if (!inferred) return null;

  const modifiers = extractVariationModifiers(name);
  return {
    kind: inferred,
    confidence: 'inferred',
    modifiers,
    customCueHe: buildCustomCueHe(modifiers),
  };
}
