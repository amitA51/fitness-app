// ============================================================================
// Search aliases — the words Israelis actually type
// ============================================================================
// Library search matches the stored name, muscle, equipment and notes. A lifter
// looking for the bench press types "בנץ׳", for the leg press "לג פרס", for the
// biceps curl "בייספס" — gym-floor transliterations that appear in no catalog
// name, so the search came back empty. Shipped names can never be edited (the
// seeder de-duplicates built-ins by name, so a rename re-seeds a duplicate), and
// the exercise type has no alias field, so the aliases live here, keyed by the
// English half of the catalog name, and are applied at search time. That also
// makes them work for libraries seeded long before this file existed.

/** English catalog name -> extra search terms (Hebrew slang, abbreviations, common misspellings). */
const SEARCH_ALIASES: Record<string, readonly string[]> = {
  'Bench Press': ['בנץ׳ פרס', "בנץ' פרס", 'בנץ פרס', 'ספסל'],
  'Incline Dumbbell Press': ['אינקליין', 'שיפוע'],
  'Incline Barbell Press': ['אינקליין', 'בנץ׳ שיפוע'],
  'Decline Bench Press': ['דקליין'],
  'Cable Fly': ['קרוסאובר', 'קרוס אובר', 'פלאי'],
  'High Cable Crossover': ['קרוסאובר', 'קרוס אובר'],
  'Low Cable Crossover': ['קרוסאובר', 'קרוס אובר'],
  'Pec Deck': ['פק דק', 'בטרפליי'],
  'Push Up': ['פוש אפ', 'שכיבות שמיכה'],
  'Pull Up': ['פול אפ', 'עליות מתח'],
  'Chin-Up': ['צ׳ין אפ', "צ'ין אפ", 'צין אפ'],
  'Lat Pulldown': ['לט פולדאון', 'פולדאון', 'לאט'],
  'Seated Cable Row Close Grip': ['פולי תחתון', 'רואינג'],
  'Seated Cable Row Wide Grip': ['פולי תחתון', 'רואינג'],
  'Barbell Row': ['רואינג', 'בנט אובר'],
  Deadlift: ['הרמה מתה', 'דד ליפט'],
  'Romanian Deadlift (RDL)': ['רומני', 'אר די אל'],
  'Back Squat': ['סקווט', 'כריעה'],
  'Leg Press': ['לג פרס'],
  'Leg Extension': ['לג אקסטנשן', 'אקסטנשן'],
  'Lying Leg Curl': ['לג קרל'],
  'Seated Leg Curl': ['לג קרל'],
  'Hip Thrust': ['היפ טראסט', 'היפ תראסט', 'ת׳ראסט'],
  'Calf Raise': ['תאומים', 'קאף'],
  'Overhead Press': ['מיליטרי פרס', 'לחיצה צבאית', 'OHP'],
  'Dumbbell Lateral Raise': ['לטרל רייז', 'הרחקות', 'צדדיות'],
  'Tricep Pushdown': ['פושדאון', 'טרייספס'],
  'Rope Pushdown': ['פושדאון', 'טרייספס'],
  Skullcrusher: ['סקאל קראשר'],
  'Barbell Curl': ['בייספס', 'קרל', 'כפיפת מרפקים'],
  'Hammer Curls': ['האמר'],
  Dips: ['דיפס'],
  'Chest Dips': ['דיפס'],
  'Barbell Shrug': ['שראגס'],
  'Dumbbell Shrug': ['שראגס'],
  Plank: ['פלנק'],
  'Face Pull': ['פייס פול'],
  Burpee: ['ברפיז', 'בורפי'],
  'Bulgarian Split Squat': ['בולגרי', 'בולגרית'],
  'Good Mornings': ['גוד מורנינג'],
  Lunges: ['לאנג׳', 'לאנג׳ים', 'לנג׳'],
  'Kettlebell Swing': ['קטלבל סווינג'],
  'Hanging Leg Raise': ['הרמות רגליים'],
  'Trap Bar Deadlift': ['הקס בר', 'טראפ בר'],
  'TRX Row': ['טי אר אקס'],
};

/**
 * Hebrew geresh / gershayim and their ASCII look-alikes. Phone keyboards type
 * the ASCII apostrophe, while catalog names use either, so "ת'ראסט" missed
 * "ת׳ראסט" and vice versa.
 */
const swapPunctuation = (text: string): string[] => {
  const variants: string[] = [];
  if (/[\u05F3\u05F4]/.test(text))
    variants.push(text.replace(/\u05F3/g, "'").replace(/\u05F4/g, '"'));
  if (/['"]/.test(text)) variants.push(text.replace(/'/g, '\u05F3').replace(/"/g, '\u05F4'));
  return variants;
};

const englishOf = (name: string): string => name.slice(name.lastIndexOf('|') + 1).trim();

const SEARCH_ALIAS_MAP: ReadonlyMap<string, readonly string[]> = new Map(
  Object.entries(SEARCH_ALIASES)
);

/** Every English name that carries aliases (exported so a test can prove none is orphaned). */
export const SEARCH_ALIAS_KEYS: readonly string[] = Array.from(SEARCH_ALIAS_MAP.keys());

/**
 * Extra text a search should match for an exercise: its slang aliases plus the
 * name with geresh and apostrophe swapped. Empty for unknown names (user-created
 * exercises still match on their own name).
 */
export const searchAliasesFor = (name?: string | null): string[] => {
  if (!name) return [];
  return [...(SEARCH_ALIAS_MAP.get(englishOf(name)) ?? []), ...swapPunctuation(name)];
};
