// ============================================================================
// Strong & Hevy CSV Workout Importer — Pure, Zero-Dependency Parser + Commit
// ============================================================================
// Dynamically imported only when the user selects a CSV file in Settings >
// Backup & Restore, keeping 0 B out of Settings and main bundles.
//
// Supports:
//  - Strong CSV (US comma & EU semicolon exports, kg & lb/lbs conversion,
//    quoted notes, W/F/D set-order tags, human duration strings like "1h 12m")
//  - Hevy CSV ("14 Dec 2025, 18:30" & ISO timestamps, weight_kg / weight_lbs,
//    warmup / dropset / failure set_type, exercise_notes, superset_id)

import { getBUILT_IN_EXERCISES } from '../../data/builtInExercises';
import { searchAliasesFor } from '../../data/exercises/searchAliases';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../types';
import { toLocalDateStr } from '../../utils/dateUtils';
import { setVolume } from '../../utils/workoutMath';
import { getAllWorkoutSessions, saveImportedWorkoutSessions } from '../sessionDb';

export type ExternalWorkoutSource = 'Strong' | 'Hevy';

export interface ExternalImportPreview {
  source: ExternalWorkoutSource;
  sessions: WorkoutSession[];
  totalSets: number;
  skippedRows: number;
  earliestDate: string | null;
  latestDate: string | null;
  sampleTitles: string[];
}

export interface ExternalImportCommitResult {
  imported: number;
  skippedDuplicates: number;
}

interface ParsedCsv {
  headers: string[];
  rows: string[][];
  delimiter: ',' | ';';
}

interface CatalogMatch {
  exerciseId: string;
  name: string;
  muscleGroup: string;
  defaultRestTime: number;
  tempo?: string;
}

interface CatalogEntryIndexed {
  exerciseId: string;
  fullName: string;
  englishName: string;
  hebrewName: string;
  muscleGroup: string;
  equipment: string;
  defaultRestTime: number;
  tempo?: string;
}

interface ExerciseAccumulator {
  rawName: string;
  match: CatalogMatch | null;
  sets: WorkoutSet[];
  noteLines: string[];
  noteSet: Set<string>;
}

interface SessionAccumulator {
  title: string;
  startDate: Date;
  endDate: Date | null;
  durationSec: number;
  workoutNoteLines: string[];
  workoutNoteSet: Set<string>;
  exercises: ExerciseAccumulator[];
  exerciseByKey: Map<string, ExerciseAccumulator>;
}

const LB_TO_KG = 0.45359237;
const MILES_TO_KM = 1.609344;
const MAX_SAMPLE_TITLES = 5;

const MONTH_INDEX: Readonly<Record<string, number>> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

// ----------------------------------------------------------------------------
// Deterministic hashing & UUID minting (passes Postgres `uuid` / isUuid)
// ----------------------------------------------------------------------------

function fnv1a32(input: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function toHex8(value: number): string {
  return (value >>> 0).toString(16).padStart(8, '0');
}

/**
 * Derive a deterministic RFC-4122-shaped UUID (version 5 / variant 1) from a
 * seed string so repeated imports on any device yield the same valid Postgres
 * UUID without external crypto dependencies.
 */
function deterministicUuid(seed: string): string {
  const h1 = fnv1a32(`s1:${seed}`, 0x811c9dc5);
  const h2 = fnv1a32(`s2:${seed}`, 0x9e3779b9);
  const h3 = fnv1a32(`s3:${seed}`, 0x85ebca6b);
  const h4 = fnv1a32(`s4:${seed}`, 0xc2b2ae35);

  const hex = `${toHex8(h1)}${toHex8(h2)}${toHex8(h3)}${toHex8(h4)}`;
  const variantNibble = (8 + (Number.parseInt(hex[16] ?? '0', 16) & 0x3)).toString(16);

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `${variantNibble}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

/**
 * Deterministic deduplication fingerprint for a workout session:
 * `date + normalized title (first note line) + exerciseCount + rounded totalVolume`.
 */
export function computeSessionFingerprint(
  session: Pick<WorkoutSession, 'date' | 'notes' | 'exercises' | 'totalVolume'>
): string {
  const date = (session.date || '').trim();
  const firstNoteLine = (session.notes || '').split(/\r?\n/)[0]?.trim().toLowerCase() ?? '';
  const exerciseCount = Array.isArray(session.exercises) ? session.exercises.length : 0;
  const volume = Math.round(
    typeof session.totalVolume === 'number' && Number.isFinite(session.totalVolume)
      ? session.totalVolume
      : 0
  );
  return `${date}|${firstNoteLine}|${exerciseCount}|${volume}`;
}

// ----------------------------------------------------------------------------
// RFC-4180 CSV parser (BOM, CRLF/LF, quotes, "" escaping, EU `;` auto-detect)
// ----------------------------------------------------------------------------

function detectCsvDelimiter(text: string): ',' | ';' {
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes) {
      if (ch === '\n' || ch === '\r') {
        if (commas > 0 || semicolons > 0) break;
        continue;
      }
      if (ch === ',') commas++;
      else if (ch === ';') semicolons++;
    }
  }

  return semicolons > commas && semicolons >= 3 ? ';' : ',';
}

export function parseCsvText(rawCsv: string): ParsedCsv {
  const stripped = rawCsv.charCodeAt(0) === 0xfeff ? rawCsv.slice(1) : rawCsv;
  const delimiter = detectCsvDelimiter(stripped);

  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;

  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];

    if (inQuotes) {
      if (ch === '"') {
        if (stripped[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
      field = '';
      continue;
    }

    if (ch === delimiter) {
      row.push(field);
      field = '';
      fieldStarted = false;
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && stripped[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      fieldStarted = false;
      if (row.some((cell) => cell.trim().length > 0)) {
        records.push(row);
      }
      row = [];
      continue;
    }

    field += ch;
    if (ch !== ' ' && ch !== '\t') {
      fieldStarted = true;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim().length > 0)) {
      records.push(row);
    }
  }

  if (records.length === 0) {
    return { headers: [], rows: [], delimiter };
  }

  const [headers, ...rows] = records;
  if (!headers) {
    return { headers: [], rows: [], delimiter };
  }
  return {
    headers: headers.map((h) => h.trim()),
    rows,
    delimiter,
  };
}

// ----------------------------------------------------------------------------
// Value parsers (numbers, units, durations, dates)
// ----------------------------------------------------------------------------

function parseNumber(raw: string | undefined, allowDecimalComma: boolean): number | null {
  if (!raw) return null;
  let cleaned = raw.trim();
  if (!cleaned) return null;
  if (allowDecimalComma && /^-?\d+,\d+$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  }
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function roundToHalfKg(kg: number): number {
  return Math.round(kg * 2) / 2;
}

function roundWeightKg(kg: number): number {
  return Math.round(kg * 100) / 100;
}

function convertLbsToKg(lbs: number): number {
  return roundToHalfKg(Math.max(0, lbs) * LB_TO_KG);
}

function parseRpe(raw: string | undefined, allowDecimalComma: boolean): number | null {
  const n = parseNumber(raw, allowDecimalComma);
  if (n === null || n < 1 || n > 10) return null;
  return Math.round(n * 10) / 10;
}

/**
 * Parse Strong duration strings into seconds:
 * `"1h 12m"`, `"1h 15m 30s"`, `"45m"`, `"2700s"`, `"01:15:00"`, `"45:30"`, or plain seconds.
 */
export function parseStrongDuration(raw: string | undefined): number {
  if (!raw) return 0;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return 0;

  // Colon format: HH:MM:SS or MM:SS
  const colonMatch = /^(\d{1,3}):(\d{1,2})(?::(\d{1,2}))?$/.exec(trimmed);
  if (colonMatch) {
    const a = Number(colonMatch[1]);
    const b = Number(colonMatch[2]);
    const c = colonMatch[3] !== undefined ? Number(colonMatch[3]) : null;
    if (c !== null) return Math.max(0, a * 3600 + b * 60 + c);
    return Math.max(0, a * 60 + b);
  }

  // Unit tokens: "1h 12m", "45m", "2700s", "1hr 20min 10sec"
  let totalSec = 0;
  let matchedUnits = false;
  const unitRe = /(\d+(?:\.\d+)?)\s*(h(?:ours?|rs?)?|m(?:in(?:ute)?s?)?|s(?:ec(?:ond)?s?)?)\b/g;
  for (const match of trimmed.matchAll(unitRe)) {
    const val = Number(match[1]);
    const unit = match[2];
    if (!Number.isFinite(val) || !unit) continue;
    matchedUnits = true;
    if (unit.startsWith('h')) totalSec += val * 3600;
    else if (unit.startsWith('m')) totalSec += val * 60;
    else totalSec += val;
  }
  if (matchedUnits) return Math.max(0, Math.round(totalSec));

  // Plain numeric fallback (seconds)
  const plain = Number(trimmed);
  return Number.isFinite(plain) && plain > 0 ? Math.round(plain) : 0;
}

function adjust12Hour(hour: number, meridiem: string | undefined): number {
  if (!meridiem) return hour;
  const upper = meridiem.toUpperCase();
  if (upper === 'AM') return hour === 12 ? 0 : hour;
  if (upper === 'PM') return hour === 12 ? 12 : hour + 12;
  return hour;
}

function buildValidLocalDate(
  year: number,
  monthIdx: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0
): Date | null {
  if (
    year < 1970 ||
    year > 2100 ||
    monthIdx < 0 ||
    monthIdx > 11 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }
  const date = new Date(year, monthIdx, day, hour, minute, second);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== monthIdx ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

/**
 * Parse Strong & Hevy timestamp formats safely without UTC midnight drift on
 * timezone-less local timestamps:
 *  - `"14 Dec 2025, 18:30"` / `"14 December 2025, 6:30 PM"`
 *  - `"Dec 14, 2025, 18:30"`
 *  - `"2025-12-14 18:30:00"` / `"2025-12-14"`
 *  - `"2025-12-14T18:30:00Z"` / ISO with offset
 *  - `"14/12/2025 18:30"` / `"14.12.2025 18:30"`
 */
export function parseExternalDate(raw: string | undefined): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. Hevy "14 Dec 2025, 18:30" / "14 Dec 2025 18:30:00" / "14 Dec 2025, 6:30 PM"
  const dmyText =
    /^(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?)?$/i.exec(
      trimmed
    );
  if (dmyText) {
    const monthToken = dmyText[2]?.toLowerCase() ?? '';
    const monthIdx = MONTH_INDEX[monthToken];
    if (monthIdx === undefined) return null;
    const hour = dmyText[4] ? adjust12Hour(Number(dmyText[4]), dmyText[7]) : 0;
    return buildValidLocalDate(
      Number(dmyText[3]),
      monthIdx,
      Number(dmyText[1]),
      hour,
      dmyText[5] ? Number(dmyText[5]) : 0,
      dmyText[6] ? Number(dmyText[6]) : 0
    );
  }

  // 2. US Hevy/Strong "Dec 14, 2025, 18:30" / "Dec 14 2025, 6:30 PM"
  const mdyText =
    /^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?)?$/i.exec(
      trimmed
    );
  if (mdyText) {
    const monthToken = mdyText[1]?.toLowerCase() ?? '';
    const monthIdx = MONTH_INDEX[monthToken];
    if (monthIdx === undefined) return null;
    const hour = mdyText[4] ? adjust12Hour(Number(mdyText[4]), mdyText[7]) : 0;
    return buildValidLocalDate(
      Number(mdyText[3]),
      monthIdx,
      Number(mdyText[2]),
      hour,
      mdyText[5] ? Number(mdyText[5]) : 0,
      mdyText[6] ? Number(mdyText[6]) : 0
    );
  }

  // 3. Timezone-less ISO / Strong "YYYY-MM-DD HH:MM:SS" or "YYYY-MM-DD"
  const ymdLocal =
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?$/.exec(trimmed);
  if (ymdLocal) {
    return buildValidLocalDate(
      Number(ymdLocal[1]),
      Number(ymdLocal[2]) - 1,
      Number(ymdLocal[3]),
      ymdLocal[4] ? Number(ymdLocal[4]) : 0,
      ymdLocal[5] ? Number(ymdLocal[5]) : 0,
      ymdLocal[6] ? Number(ymdLocal[6]) : 0
    );
  }

  // 4. EU "DD/MM/YYYY HH:MM(:SS)" or "DD.MM.YYYY HH:MM(:SS)"
  const dmyNumeric =
    /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(trimmed);
  if (dmyNumeric) {
    return buildValidLocalDate(
      Number(dmyNumeric[3]),
      Number(dmyNumeric[2]) - 1,
      Number(dmyNumeric[1]),
      dmyNumeric[4] ? Number(dmyNumeric[4]) : 0,
      dmyNumeric[5] ? Number(dmyNumeric[5]) : 0,
      dmyNumeric[6] ? Number(dmyNumeric[6]) : 0
    );
  }

  // 5. Full ISO with explicit timezone (Z or +/-HH:MM) or JS-parseable fallback
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

// ----------------------------------------------------------------------------
// Exercise catalog matcher (English / Hebrew / Strong-Hevy equipment aliases)
// ----------------------------------------------------------------------------

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u05F3\u05F4\u2018\u2019\u201C\u201D'"]/g, '')
    .replace(/[-_/.,]+/g, ' ')
    .replace(/[^a-z0-9\u0590-\u05FF\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugifyId(value: string): string {
  const ascii = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (ascii.length > 0) return ascii;
  return toHex8(fnv1a32(value, 0x811c9dc5));
}

function normalizeEquipmentTag(rawTag: string): string {
  const tag = normalizeText(rawTag);
  if (tag.includes('smith')) return 'smith';
  if (tag.includes('ez bar') || tag.includes('ezbar')) return 'ez_bar';
  if (tag.includes('trap bar') || tag.includes('hex bar')) return 'trap_bar';
  if (tag.includes('barbell')) return 'barbell';
  if (tag.includes('dumbbell') || tag === 'db') return 'dumbbell';
  if (tag.includes('cable')) return 'cable';
  if (tag.includes('kettlebell') || tag === 'kb') return 'kettlebell';
  if (tag.includes('assisted')) return 'assisted';
  if (tag.includes('machine') || tag.includes('leverage')) return 'machine';
  if (tag.includes('bodyweight') || tag.includes('body weight')) return 'bodyweight';
  if (tag.includes('band')) return 'band';
  return tag;
}

/**
 * Curated mapping from Strong & Hevy canonical English names (optionally paired
 * with their parenthetical equipment tag via `base|equipment`) to the exact
 * English half of SparkOS's built-in exercise catalog.
 */
const EXTERNAL_TO_CATALOG_ENGLISH: Readonly<Record<string, string>> = {
  // Chest
  'bench press|barbell': 'Bench Press',
  'bench press': 'Bench Press',
  'bench press|dumbbell': 'Dumbbell Press',
  'bench press|machine': 'Chest Press Machine',
  'bench press|smith': 'Smith Machine Bench Press',
  'chest press|machine': 'Chest Press Machine',
  'incline bench press|barbell': 'Incline Barbell Press',
  'incline bench press|dumbbell': 'Incline Dumbbell Press',
  'incline bench press|smith': 'Smith Machine Incline Press',
  'incline bench press|machine': 'Incline Chest Press Machine',
  'incline chest press|machine': 'Incline Chest Press Machine',
  'decline bench press|barbell': 'Decline Bench Press',
  'decline bench press': 'Decline Bench Press',
  'chest fly|cable': 'Cable Fly',
  'chest fly|dumbbell': 'Dumbbell Fly',
  'chest fly|machine': 'Pec Deck',
  'butterfly|machine': 'Pec Deck',
  'butterfly pec deck': 'Pec Deck',
  'pec deck|machine': 'Pec Deck',
  'chest dip': 'Chest Dips',
  'chest dips': 'Chest Dips',
  'push up': 'Push Up',
  'push ups': 'Push Up',

  // Back
  'deadlift|barbell': 'Deadlift',
  deadlift: 'Deadlift',
  'conventional deadlift': 'Deadlift',
  'bent over row|barbell': 'Barbell Row',
  'bent over row': 'Barbell Row',
  'bent over row|dumbbell': 'Single Arm Dumbbell Row',
  'bent over one arm row|dumbbell': 'Single Arm Dumbbell Row',
  'single arm row|dumbbell': 'Single Arm Dumbbell Row',
  'one arm dumbbell row': 'Single Arm Dumbbell Row',
  'lat pulldown|cable': 'Lat Pulldown',
  'lat pulldown|machine': 'Lat Pulldown',
  'lat pulldown': 'Lat Pulldown',
  'seated row|cable': 'Seated Cable Row Close Grip',
  'seated cable row': 'Seated Cable Row Close Grip',
  'seated row|machine': 'Seated Row Machine',
  'pull up|assisted': 'Assisted Pull-Up Machine',
  'pull up|bodyweight': 'Pull Up',
  'pull up': 'Pull Up',
  'pull ups': 'Pull Up',
  'chin up': 'Chin-Up',
  'chin ups': 'Chin-Up',
  'face pull|cable': 'Face Pull',
  'face pull': 'Face Pull',
  'shrug|barbell': 'Barbell Shrug',
  'shrug|dumbbell': 'Dumbbell Shrug',
  't bar row': 'T-Bar Row',
  'chest supported row': 'Chest-Supported Row',

  // Legs
  'squat|barbell': 'Back Squat',
  squat: 'Back Squat',
  'back squat|barbell': 'Back Squat',
  'squat|smith': 'Smith Machine Squat',
  'squat|bodyweight': 'Bodyweight Squat',
  'front squat|barbell': 'Front Squat',
  'front squat': 'Front Squat',
  'goblet squat|dumbbell': 'Goblet Squat',
  'goblet squat|kettlebell': 'Goblet Squat',
  'goblet squat': 'Goblet Squat',
  'hack squat|machine': 'Hack Squat',
  'hack squat': 'Hack Squat',
  'leg press|machine': 'Leg Press',
  'leg press': 'Leg Press',
  'leg extension|machine': 'Leg Extension',
  'leg extension': 'Leg Extension',
  'lying leg curl|machine': 'Lying Leg Curl',
  'lying leg curl': 'Lying Leg Curl',
  'seated leg curl|machine': 'Seated Leg Curl',
  'seated leg curl': 'Seated Leg Curl',
  'standing leg curl|machine': 'Standing Leg Curl',
  'romanian deadlift|barbell': 'Romanian Deadlift (RDL)',
  'romanian deadlift': 'Romanian Deadlift (RDL)',
  rdl: 'Romanian Deadlift (RDL)',
  'romanian deadlift|dumbbell': 'Dumbbell Romanian Deadlift',
  'sumo deadlift|barbell': 'Sumo Deadlift',
  'sumo deadlift': 'Sumo Deadlift',
  'hip thrust|barbell': 'Hip Thrust',
  'hip thrust': 'Hip Thrust',
  'hip thrust|smith': 'Smith Machine Hip Thrust',
  'hip thrust|machine': 'Hip Thrust Machine',
  'hip thrust|dumbbell': 'Dumbbell Hip Thrust',
  'bulgarian split squat': 'Bulgarian Split Squat',
  'walking lunge': 'Walking Lunges',
  'walking lunges': 'Walking Lunges',
  lunge: 'Lunges',
  lunges: 'Lunges',
  'standing calf raise|machine': 'Calf Raise',
  'standing calf raise|dumbbell': 'Standing Dumbbell Calf Raise',
  'standing calf raise': 'Calf Raise',
  'calf raise': 'Calf Raise',
  'seated calf raise': 'Seated Calf Raise',

  // Shoulders
  'overhead press|barbell': 'Overhead Press',
  'overhead press': 'Overhead Press',
  'military press|barbell': 'Overhead Press',
  'military press': 'Overhead Press',
  'shoulder press|barbell': 'Overhead Press',
  'shoulder press|dumbbell': 'Dumbbell Shoulder Press',
  'overhead press|dumbbell': 'Dumbbell Shoulder Press',
  'seated overhead press|dumbbell': 'Dumbbell Shoulder Press',
  'shoulder press|machine': 'Machine Shoulder Press',
  'shoulder press|smith': 'Smith Machine Shoulder Press',
  'arnold press': 'Arnold Press',
  'lateral raise|dumbbell': 'Dumbbell Lateral Raise',
  'lateral raise': 'Dumbbell Lateral Raise',
  'lateral raise|cable': 'Cable Lateral Raise',
  'lateral raise|machine': 'Machine Lateral Raise',
  'front raise|dumbbell': 'Front Raise',
  'front raise': 'Front Raise',
  'reverse fly|machine': 'Reverse Pec Deck',
  'reverse fly|cable': 'Reverse Cable Fly',
  'rear delt reverse fly|machine': 'Reverse Pec Deck',
  'upright row|barbell': 'Upright Row',

  // Arms
  'bicep curl|barbell': 'Barbell Curl',
  'barbell bicep curl': 'Barbell Curl',
  'bicep curl|cable': 'Cable Curl',
  'bicep curl|ez_bar': 'EZ-Bar Curl',
  'ez bar bicep curl': 'EZ-Bar Curl',
  'hammer curl|dumbbell': 'Hammer Curls',
  'hammer curl': 'Hammer Curls',
  'hammer curls': 'Hammer Curls',
  'preacher curl|machine': 'Machine Preacher Curl',
  'preacher curl': 'Preacher Curl',
  'concentration curl': 'Concentration Curl',
  'incline curl|dumbbell': 'Incline Dumbbell Curl',
  'triceps pushdown|cable': 'Tricep Pushdown',
  'triceps pushdown': 'Tricep Pushdown',
  'tricep pushdown|cable': 'Tricep Pushdown',
  'tricep pushdown': 'Tricep Pushdown',
  'triceps rope pushdown': 'Rope Pushdown',
  'tricep rope pushdown': 'Rope Pushdown',
  'triceps extension|cable': 'Overhead Cable Triceps Extension',
  'overhead triceps extension|cable': 'Overhead Cable Triceps Extension',
  'triceps extension|dumbbell': 'Overhead Tricep Extension',
  'overhead triceps extension|dumbbell': 'Overhead Tricep Extension',
  'triceps extension|machine': 'Triceps Extension Machine',
  'skullcrusher|ez_bar': 'Skullcrusher',
  'skullcrusher|barbell': 'Skullcrusher',
  'skull crusher': 'Skullcrusher',
  'lying triceps extension': 'Skullcrusher',
  'triceps dip|assisted': 'Assisted Dip Machine',
  'dip|assisted': 'Assisted Dip Machine',
  'triceps dip': 'Dips',
  dip: 'Dips',
  dips: 'Dips',
  'close grip bench press': 'Close Grip Bench Press',

  // Core
  plank: 'Plank',
  'crunch|cable': 'Cable Crunch',
  'crunch|machine': 'Ab Crunch Machine',
  crunch: 'Crunch',
  crunches: 'Crunch',
  'ab wheel': 'Ab Wheel Rollout',
  'ab wheel rollout': 'Ab Wheel Rollout',
  'hanging leg raise': 'Hanging Leg Raise',
  'hanging knee raise': 'Hanging Knee Raise',
  'russian twist': 'Russian Twist',
};

interface CatalogIndex {
  byExact: Map<string, CatalogEntryIndexed>;
  byEnglish: Map<string, CatalogEntryIndexed>;
  byHebrew: Map<string, CatalogEntryIndexed>;
  byAlias: Map<string, CatalogEntryIndexed>;
}

let cachedCatalogIndex: CatalogIndex | null = null;

function getCatalogIndex(): CatalogIndex {
  if (cachedCatalogIndex) return cachedCatalogIndex;

  const byExact = new Map<string, CatalogEntryIndexed>();
  const byEnglish = new Map<string, CatalogEntryIndexed>();
  const byHebrew = new Map<string, CatalogEntryIndexed>();
  const byAlias = new Map<string, CatalogEntryIndexed>();

  for (const ex of getBUILT_IN_EXERCISES('')) {
    const fullName = ex.name?.trim();
    if (!fullName) continue;
    const pipeIdx = fullName.lastIndexOf('|');
    const hebrewName = pipeIdx >= 0 ? fullName.slice(0, pipeIdx).trim() : fullName;
    const englishName = pipeIdx >= 0 ? fullName.slice(pipeIdx + 1).trim() : fullName;

    const entry: CatalogEntryIndexed = {
      exerciseId: `builtin-${slugifyId(englishName || fullName)}`,
      fullName,
      englishName,
      hebrewName,
      muscleGroup: ex.muscleGroup || ex.targetMuscle || 'Other',
      equipment: normalizeEquipmentTag(ex.equipment ?? ''),
      defaultRestTime: ex.defaultRestTime ?? 90,
      ...(ex.tempo ? { tempo: ex.tempo } : {}),
    };

    const exactKey = normalizeText(fullName);
    if (exactKey && !byExact.has(exactKey)) byExact.set(exactKey, entry);

    const engKey = normalizeText(englishName);
    if (engKey && !byEnglish.has(engKey)) byEnglish.set(engKey, entry);

    const hebKey = normalizeText(hebrewName);
    if (hebKey && !byHebrew.has(hebKey)) byHebrew.set(hebKey, entry);

    for (const alias of searchAliasesFor(fullName)) {
      const aliasKey = normalizeText(alias);
      if (aliasKey && !byAlias.has(aliasKey)) byAlias.set(aliasKey, entry);
    }
  }

  cachedCatalogIndex = { byExact, byEnglish, byHebrew, byAlias };
  return cachedCatalogIndex;
}

function toCatalogMatch(entry: CatalogEntryIndexed): CatalogMatch {
  return {
    exerciseId: entry.exerciseId,
    name: entry.fullName,
    muscleGroup: entry.muscleGroup,
    defaultRestTime: entry.defaultRestTime,
    ...(entry.tempo ? { tempo: entry.tempo } : {}),
  };
}

function lookupEnglish(index: CatalogIndex, englishKey: string): CatalogEntryIndexed | undefined {
  const direct = index.byEnglish.get(englishKey);
  if (direct) return direct;
  if (englishKey.endsWith('s')) {
    const singular = index.byEnglish.get(englishKey.slice(0, -1));
    if (singular) return singular;
  } else {
    const plural = index.byEnglish.get(`${englishKey}s`);
    if (plural) return plural;
  }
  return undefined;
}

function matchBuiltInExercise(rawName: string): CatalogMatch | null {
  const trimmed = rawName.trim();
  if (!trimmed) return null;

  const index = getCatalogIndex();
  const normalizedFull = normalizeText(trimmed);

  // 1. Exact full / English / Hebrew match
  const direct =
    index.byExact.get(normalizedFull) ??
    index.byEnglish.get(normalizedFull) ??
    index.byHebrew.get(normalizedFull);
  if (direct) return toCatalogMatch(direct);

  // 2. Parse Strong/Hevy "Exercise Name (Equipment)" pattern
  const parenMatch = /^(.+?)\s*\(([^)]+)\)\s*$/.exec(trimmed);
  const baseRaw = parenMatch?.[1]?.trim() ?? trimmed;
  const equipRaw = parenMatch?.[2]?.trim() ?? '';
  const baseNorm = normalizeText(baseRaw);
  const equipNorm = equipRaw ? normalizeEquipmentTag(equipRaw) : '';

  // 3. Curated Strong/Hevy alias table (equipment-specific first, then base)
  const aliasTargets: string[] = [];
  if (equipNorm) aliasTargets.push(`${baseNorm}|${equipNorm}`);
  aliasTargets.push(normalizedFull);
  if (baseNorm !== normalizedFull) aliasTargets.push(baseNorm);

  for (const key of aliasTargets) {
    const targetEnglish = EXTERNAL_TO_CATALOG_ENGLISH[key];
    if (targetEnglish) {
      const hit = index.byEnglish.get(normalizeText(targetEnglish));
      if (hit) return toCatalogMatch(hit);
    }
  }

  // 4. Equipment-prefixed / suffixed combinations (e.g. "Fly (Dumbbell)" -> "Dumbbell Fly")
  if (equipNorm) {
    const equipWords: Record<string, string> = {
      barbell: 'barbell',
      dumbbell: 'dumbbell',
      cable: 'cable',
      machine: 'machine',
      smith: 'smith machine',
      bodyweight: 'bodyweight',
      kettlebell: 'kettlebell',
      band: 'band',
      ez_bar: 'ez bar',
      trap_bar: 'trap bar',
    };
    const equipWord = equipWords[equipNorm];
    if (equipWord) {
      const prefixed = lookupEnglish(index, `${equipWord} ${baseNorm}`);
      if (prefixed) return toCatalogMatch(prefixed);
      const suffixed = lookupEnglish(index, `${baseNorm} ${equipWord}`);
      if (suffixed) return toCatalogMatch(suffixed);
    }
  }

  // 5. Base name match (only when no conflicting equipment was specified, or equipment agrees)
  const baseHit = lookupEnglish(index, baseNorm) ?? index.byHebrew.get(baseNorm);
  if (baseHit && (!equipNorm || !baseHit.equipment || baseHit.equipment === equipNorm)) {
    return toCatalogMatch(baseHit);
  }

  // 6. Hebrew/slang search aliases (e.g. user logged "בנץ׳ פרס" in Strong/Hevy)
  const slangHit = index.byAlias.get(normalizedFull) ?? index.byAlias.get(baseNorm);
  if (slangHit) return toCatalogMatch(slangHit);

  return null;
}

// ----------------------------------------------------------------------------
// Format detection & session assembly
// ----------------------------------------------------------------------------

function buildHeaderIndex(headers: string[]): Map<string, number> {
  const map = new Map<string, number>();
  headers.forEach((header, idx) => {
    const key = header.trim().toLowerCase().replace(/\s+/g, ' ');
    if (key && !map.has(key)) map.set(key, idx);
  });
  return map;
}

function findColumn(headerMap: Map<string, number>, candidates: readonly string[]): number {
  for (const name of candidates) {
    const idx = headerMap.get(name);
    if (idx !== undefined) return idx;
  }
  return -1;
}

function detectSource(headerMap: Map<string, number>): ExternalWorkoutSource | null {
  if (headerMap.has('start_time') && headerMap.has('exercise_title')) {
    return 'Hevy';
  }
  if (
    headerMap.has('date') &&
    headerMap.has('exercise name') &&
    (headerMap.has('workout name') || headerMap.has('set order'))
  ) {
    return 'Strong';
  }
  return null;
}

function cell(row: string[], idx: number): string {
  return idx >= 0 && idx < row.length ? (row[idx] ?? '').trim() : '';
}

function addUniqueNote(lines: string[], seen: Set<string>, note: string): void {
  const trimmed = note.trim();
  if (!trimmed || seen.has(trimmed)) return;
  seen.add(trimmed);
  lines.push(trimmed);
}

function getOrCreateExercise(
  sessionAcc: SessionAccumulator,
  rawExerciseName: string
): ExerciseAccumulator {
  const key = normalizeText(rawExerciseName) || rawExerciseName.toLowerCase();
  const existing = sessionAcc.exerciseByKey.get(key);
  if (existing) return existing;

  const created: ExerciseAccumulator = {
    rawName: rawExerciseName,
    match: matchBuiltInExercise(rawExerciseName),
    sets: [],
    noteLines: [],
    noteSet: new Set(),
  };
  sessionAcc.exerciseByKey.set(key, created);
  sessionAcc.exercises.push(created);
  return created;
}

function buildSessionsFromAccumulators(accumulators: SessionAccumulator[]): {
  sessions: WorkoutSession[];
  sampleTitles: string[];
} {
  const sessionsWithTitles: { session: WorkoutSession; title: string }[] = [];

  for (const acc of accumulators) {
    const nonEmptyExercises = acc.exercises.filter((ex) => ex.sets.length > 0);
    if (nonEmptyExercises.length === 0) continue;

    const startTimeISO = acc.startDate.toISOString();
    const dateStr = toLocalDateStr(acc.startDate);

    // Derive duration in seconds: explicit duration / (end - start) / sum of set durations
    let durationSec = acc.durationSec;
    if (durationSec <= 0 && acc.endDate) {
      const diffSec = Math.round((acc.endDate.getTime() - acc.startDate.getTime()) / 1000);
      if (diffSec > 0) durationSec = diffSec;
    }
    if (durationSec <= 0) {
      const summedSetSec = nonEmptyExercises.reduce(
        (sum, ex) => sum + ex.sets.reduce((s, set) => s + (set.duration ?? 0), 0),
        0
      );
      if (summedSetSec > 0) durationSec = Math.round(summedSetSec);
    }

    const endDate = acc.endDate ?? new Date(acc.startDate.getTime() + durationSec * 1000);
    const endTimeISO = endDate.toISOString();

    const workoutExercises: WorkoutExercise[] = nonEmptyExercises.map((ex, exIndex) => {
      const displayName = ex.match ? ex.match.name : ex.rawName;
      const muscle = ex.match ? ex.match.muscleGroup : 'Other';
      const exerciseId = ex.match ? ex.match.exerciseId : `imported-${slugifyId(ex.rawName)}`;

      const sets: WorkoutSet[] = ex.sets.map((set, setIndex) => ({
        ...set,
        setNumber: setIndex + 1,
        isCompleted: true,
        completedAt: endTimeISO,
      }));

      return {
        id: `ex-${exIndex + 1}-${slugifyId(displayName)}`,
        exerciseId,
        exerciseName: displayName,
        name: displayName,
        targetMuscle: muscle,
        muscleGroup: muscle,
        sets,
        notes: ex.noteLines.join('\n'),
        restSeconds: ex.match ? ex.match.defaultRestTime : 90,
        isCompleted: true,
        order: exIndex,
        ...(ex.match?.tempo ? { tempo: ex.match.tempo } : {}),
      };
    });

    const rawVolume = workoutExercises.reduce(
      (sum, ex) => sum + ex.sets.reduce((setSum, set) => setSum + setVolume(set), 0),
      0
    );
    const totalVolume = Math.round(rawVolume * 100) / 100;

    // Collect canonical muscle groups (prefer real muscles; fall back to ['Other'] if all custom)
    const knownMuscles: string[] = [];
    const seenMuscles = new Set<string>();
    for (const ex of workoutExercises) {
      const m = ex.targetMuscle.trim();
      if (m && m !== 'Other' && !seenMuscles.has(m)) {
        seenMuscles.add(m);
        knownMuscles.push(m);
      }
    }
    const muscleGroups = knownMuscles.length > 0 ? knownMuscles : ['Other'];

    // Store title on line 1 of notes (plus workout notes on subsequent lines) so
    // the fingerprint matches identically when read back from IndexedDB.
    const noteParts: string[] = [];
    if (acc.title) noteParts.push(acc.title);
    for (const line of acc.workoutNoteLines) {
      if (line !== acc.title) noteParts.push(line);
    }
    const notes = noteParts.join('\n');

    const estCalories = Math.min(1500, Math.round(totalVolume * 0.04 + (durationSec / 60) * 5));

    const fingerprint = computeSessionFingerprint({
      date: dateStr,
      notes,
      exercises: workoutExercises,
      totalVolume,
    });
    const sessionId = deterministicUuid(fingerprint);

    const finalizedExercises = workoutExercises.map((ex, exIndex) => ({
      ...ex,
      id: `${sessionId}-ex-${exIndex + 1}`,
      sets: ex.sets.map((set, setIndex) => ({
        ...set,
        id: `${sessionId}-ex-${exIndex + 1}-s-${setIndex + 1}`,
      })),
    }));

    const session: WorkoutSession = {
      id: sessionId,
      userId: 'local_user',
      date: dateStr,
      startTime: startTimeISO,
      endTime: endTimeISO,
      duration: durationSec,
      status: 'completed',
      templateId: null,
      notes,
      rating: null,
      totalVolume,
      caloriesBurned: estCalories > 0 ? estCalories : null,
      muscleGroups,
      exercises: finalizedExercises,
      createdAt: endTimeISO,
      updatedAt: endTimeISO,
    };

    sessionsWithTitles.push({
      session,
      title: acc.title || finalizedExercises[0]?.exerciseName || '',
    });
  }

  // Sort newest first (matches getAllWorkoutSessions ordering)
  sessionsWithTitles.sort(
    (a, b) => new Date(b.session.startTime).getTime() - new Date(a.session.startTime).getTime()
  );

  const sampleTitles: string[] = [];
  const seenTitles = new Set<string>();
  for (const item of sessionsWithTitles) {
    if (item.title && !seenTitles.has(item.title)) {
      seenTitles.add(item.title);
      sampleTitles.push(item.title);
      if (sampleTitles.length >= MAX_SAMPLE_TITLES) break;
    }
  }

  return {
    sessions: sessionsWithTitles.map((item) => item.session),
    sampleTitles,
  };
}

function parseStrongRows(
  headerMap: Map<string, number>,
  rows: string[][],
  allowDecimalComma: boolean
): { accumulators: SessionAccumulator[]; skippedRows: number } {
  const colDate = findColumn(headerMap, ['date']);
  const colWorkoutName = findColumn(headerMap, ['workout name']);
  const colDuration = findColumn(headerMap, ['duration', 'workout duration']);
  const colExercise = findColumn(headerMap, ['exercise name']);
  const colSetOrder = findColumn(headerMap, ['set order']);
  const colWeight = findColumn(headerMap, ['weight', 'weight (kg)', 'weight (lbs)', 'weight (lb)']);
  const colWeightUnit = findColumn(headerMap, ['weight unit']);
  const colReps = findColumn(headerMap, ['reps']);
  const colDistance = findColumn(headerMap, [
    'distance',
    'distance (km)',
    'distance (mi)',
    'distance (m)',
  ]);
  const colDistanceUnit = findColumn(headerMap, ['distance unit']);
  const colSeconds = findColumn(headerMap, ['seconds', 'duration (s)', 'duration (sec)']);
  const colNotes = findColumn(headerMap, ['notes', 'exercise notes']);
  const colWorkoutNotes = findColumn(headerMap, ['workout notes']);
  const colRpe = findColumn(headerMap, ['rpe']);

  const headerWeightIsLbs = headerMap.has('weight (lbs)') || headerMap.has('weight (lb)');
  const headerDistanceIsMiles = headerMap.has('distance (mi)');
  const headerDistanceIsMeters = headerMap.has('distance (m)');

  const sessionMap = new Map<string, SessionAccumulator>();
  const accumulators: SessionAccumulator[] = [];
  let skippedRows = 0;

  for (const row of rows) {
    const rawDate = cell(row, colDate);
    const exerciseName = cell(row, colExercise);
    const setOrderRaw = cell(row, colSetOrder);
    const setOrderLower = setOrderRaw.toLowerCase();

    if (!rawDate || !exerciseName) {
      skippedRows++;
      continue;
    }

    // Non-set marker rows in Strong exports
    if (setOrderLower === 'rest timer' || setOrderLower === 'note') {
      skippedRows++;
      continue;
    }

    const startDate = parseExternalDate(rawDate);
    if (!startDate) {
      skippedRows++;
      continue;
    }

    const rawWeight = parseNumber(cell(row, colWeight), allowDecimalComma);
    const rawReps = parseNumber(cell(row, colReps), allowDecimalComma);
    const rawDistance = parseNumber(cell(row, colDistance), allowDecimalComma);
    const rawSeconds = parseNumber(cell(row, colSeconds), allowDecimalComma);

    const hasWeight = rawWeight !== null && rawWeight > 0;
    const hasReps = rawReps !== null && rawReps > 0;
    const hasDistance = rawDistance !== null && rawDistance > 0;
    const hasSeconds = rawSeconds !== null && rawSeconds > 0;

    if (!hasWeight && !hasReps && !hasDistance && !hasSeconds) {
      skippedRows++;
      continue;
    }

    const workoutName = cell(row, colWorkoutName);
    const sessionKey = `${startDate.toISOString()}\0${workoutName.toLowerCase()}`;
    let sessionAcc = sessionMap.get(sessionKey);
    if (!sessionAcc) {
      sessionAcc = {
        title: workoutName,
        startDate,
        endDate: null,
        durationSec: parseStrongDuration(cell(row, colDuration)),
        workoutNoteLines: [],
        workoutNoteSet: new Set(),
        exercises: [],
        exerciseByKey: new Map(),
      };
      sessionMap.set(sessionKey, sessionAcc);
      accumulators.push(sessionAcc);
    } else if (sessionAcc.durationSec <= 0) {
      sessionAcc.durationSec = parseStrongDuration(cell(row, colDuration));
    }

    addUniqueNote(
      sessionAcc.workoutNoteLines,
      sessionAcc.workoutNoteSet,
      cell(row, colWorkoutNotes)
    );

    const exerciseAcc = getOrCreateExercise(sessionAcc, exerciseName);
    const rowNotes = cell(row, colNotes);

    const weightUnit = cell(row, colWeightUnit).toLowerCase();
    const isLbs = weightUnit === 'lb' || weightUnit === 'lbs' || (!weightUnit && headerWeightIsLbs);
    const weight = hasWeight ? (isLbs ? convertLbsToKg(rawWeight) : roundWeightKg(rawWeight)) : 0;
    const reps = hasReps ? Math.round(rawReps) : 0;

    let distanceKm: number | undefined;
    if (hasDistance) {
      const distUnit = cell(row, colDistanceUnit).toLowerCase();
      if (distUnit === 'mi' || distUnit === 'miles' || (!distUnit && headerDistanceIsMiles)) {
        distanceKm = Math.round(rawDistance * MILES_TO_KM * 1000) / 1000;
      } else if (
        distUnit === 'm' ||
        distUnit === 'meters' ||
        (!distUnit && headerDistanceIsMeters)
      ) {
        distanceKm = Math.round((rawDistance / 1000) * 1000) / 1000;
      } else {
        distanceKm = Math.round(rawDistance * 1000) / 1000;
      }
    }

    const isWarmup = setOrderLower === 'w' || setOrderLower === 'warmup';
    const isFailure = setOrderLower === 'f' || setOrderLower === 'failure';
    const isDropSet =
      setOrderLower === 'd' || setOrderLower === 'drop' || setOrderLower === 'dropset';

    const set: WorkoutSet = {
      id: '',
      setNumber: exerciseAcc.sets.length + 1,
      reps,
      weight,
      rpe: parseRpe(cell(row, colRpe), allowDecimalComma),
      isWarmup,
      isCompleted: true,
      notes: rowNotes,
      completedAt: null,
      ...(hasSeconds ? { duration: Math.round(rawSeconds) } : {}),
      ...(distanceKm !== undefined ? { distanceKm } : {}),
      ...(isFailure ? { isFailure: true } : {}),
      ...(isDropSet ? { isDropSet: true } : {}),
    };

    exerciseAcc.sets.push(set);
  }

  return { accumulators, skippedRows };
}

function parseHevyRows(
  headerMap: Map<string, number>,
  rows: string[][],
  allowDecimalComma: boolean
): { accumulators: SessionAccumulator[]; skippedRows: number } {
  const colTitle = findColumn(headerMap, ['title']);
  const colStart = findColumn(headerMap, ['start_time']);
  const colEnd = findColumn(headerMap, ['end_time']);
  const colDescription = findColumn(headerMap, ['description']);
  const colExercise = findColumn(headerMap, ['exercise_title']);
  const colExerciseNotes = findColumn(headerMap, ['exercise_notes']);
  const colSetType = findColumn(headerMap, ['set_type']);
  const colWeightKg = findColumn(headerMap, ['weight_kg']);
  const colWeightLbs = findColumn(headerMap, ['weight_lbs']);
  const colReps = findColumn(headerMap, ['reps']);
  const colDistanceKm = findColumn(headerMap, ['distance_km']);
  const colDistanceMiles = findColumn(headerMap, ['distance_miles']);
  const colDurationSec = findColumn(headerMap, ['duration_seconds']);
  const colRpe = findColumn(headerMap, ['rpe']);

  const sessionMap = new Map<string, SessionAccumulator>();
  const accumulators: SessionAccumulator[] = [];
  let skippedRows = 0;

  for (const row of rows) {
    const rawStart = cell(row, colStart);
    const exerciseTitle = cell(row, colExercise);
    if (!rawStart || !exerciseTitle) {
      skippedRows++;
      continue;
    }

    const startDate = parseExternalDate(rawStart);
    if (!startDate) {
      skippedRows++;
      continue;
    }

    const rawWeightKg = parseNumber(cell(row, colWeightKg), allowDecimalComma);
    const rawWeightLbs = parseNumber(cell(row, colWeightLbs), allowDecimalComma);
    const rawReps = parseNumber(cell(row, colReps), allowDecimalComma);
    const rawDistKm = parseNumber(cell(row, colDistanceKm), allowDecimalComma);
    const rawDistMiles = parseNumber(cell(row, colDistanceMiles), allowDecimalComma);
    const rawDurationSec = parseNumber(cell(row, colDurationSec), allowDecimalComma);

    const hasWeight =
      (rawWeightKg !== null && rawWeightKg > 0) || (rawWeightLbs !== null && rawWeightLbs > 0);
    const hasReps = rawReps !== null && rawReps > 0;
    const hasDistance =
      (rawDistKm !== null && rawDistKm > 0) || (rawDistMiles !== null && rawDistMiles > 0);
    const hasDuration = rawDurationSec !== null && rawDurationSec > 0;

    if (!hasWeight && !hasReps && !hasDistance && !hasDuration) {
      skippedRows++;
      continue;
    }

    const title = cell(row, colTitle);
    const endDate = parseExternalDate(cell(row, colEnd));
    const sessionKey = `${startDate.toISOString()}\0${title.toLowerCase()}`;

    let sessionAcc = sessionMap.get(sessionKey);
    if (!sessionAcc) {
      const durationSec =
        endDate && endDate.getTime() >= startDate.getTime()
          ? Math.round((endDate.getTime() - startDate.getTime()) / 1000)
          : 0;
      sessionAcc = {
        title,
        startDate,
        endDate: endDate && endDate.getTime() >= startDate.getTime() ? endDate : null,
        durationSec,
        workoutNoteLines: [],
        workoutNoteSet: new Set(),
        exercises: [],
        exerciseByKey: new Map(),
      };
      sessionMap.set(sessionKey, sessionAcc);
      accumulators.push(sessionAcc);
    }

    addUniqueNote(
      sessionAcc.workoutNoteLines,
      sessionAcc.workoutNoteSet,
      cell(row, colDescription)
    );

    const exerciseAcc = getOrCreateExercise(sessionAcc, exerciseTitle);
    addUniqueNote(exerciseAcc.noteLines, exerciseAcc.noteSet, cell(row, colExerciseNotes));

    let weight = 0;
    if (rawWeightKg !== null && rawWeightKg > 0) {
      weight = roundWeightKg(rawWeightKg);
    } else if (rawWeightLbs !== null && rawWeightLbs > 0) {
      weight = convertLbsToKg(rawWeightLbs);
    }

    let distanceKm: number | undefined;
    if (rawDistKm !== null && rawDistKm > 0) {
      distanceKm = Math.round(rawDistKm * 1000) / 1000;
    } else if (rawDistMiles !== null && rawDistMiles > 0) {
      distanceKm = Math.round(rawDistMiles * MILES_TO_KM * 1000) / 1000;
    }

    const setType = cell(row, colSetType).toLowerCase();
    const isWarmup = setType === 'warmup';
    const isDropSet = setType === 'dropset' || setType === 'drop';
    const isFailure = setType === 'failure';

    const set: WorkoutSet = {
      id: '',
      setNumber: exerciseAcc.sets.length + 1,
      reps: hasReps ? Math.round(rawReps) : 0,
      weight,
      rpe: parseRpe(cell(row, colRpe), allowDecimalComma),
      isWarmup,
      isCompleted: true,
      notes: '',
      completedAt: null,
      ...(hasDuration ? { duration: Math.round(rawDurationSec) } : {}),
      ...(distanceKm !== undefined ? { distanceKm } : {}),
      ...(isDropSet ? { isDropSet: true } : {}),
      ...(isFailure ? { isFailure: true } : {}),
    };

    exerciseAcc.sets.push(set);
  }

  return { accumulators, skippedRows };
}

// ----------------------------------------------------------------------------
// Public API
// ----------------------------------------------------------------------------

/**
 * Parse a Strong or Hevy CSV workout export into canonical SparkOS sessions.
 * Throws a clear Hebrew Error if the file is empty, unrecognized, or yields 0
 * valid workouts.
 */
export function parseStrongOrHevyCsv(csvText: string): ExternalImportPreview {
  if (!csvText || !csvText.trim()) {
    throw new Error('קובץ ה-CSV ריק ואינו מכיל אימונים לייבוא.');
  }

  const { headers, rows, delimiter } = parseCsvText(csvText);
  if (headers.length === 0) {
    throw new Error('קובץ ה-CSV ריק ואינו מכיל אימונים לייבוא.');
  }

  const headerMap = buildHeaderIndex(headers);
  const source = detectSource(headerMap);
  if (!source) {
    throw new Error('פורמט קובץ ה-CSV אינו מזוהה. יש לבחור קובץ שיוצא מאפליקציית Strong או Hevy.');
  }

  if (rows.length === 0) {
    throw new Error(`קובץ ה-${source} אינו מכיל שורות אימונים לייבוא.`);
  }

  const allowDecimalComma = delimiter === ';';
  const { accumulators, skippedRows } =
    source === 'Strong'
      ? parseStrongRows(headerMap, rows, allowDecimalComma)
      : parseHevyRows(headerMap, rows, allowDecimalComma);

  const { sessions, sampleTitles } = buildSessionsFromAccumulators(accumulators);
  if (sessions.length === 0) {
    throw new Error(`לא נמצאו אימונים תקינים לייבוא בקובץ ה-${source}.`);
  }

  let totalSets = 0;
  let earliestDate: string | null = null;
  let latestDate: string | null = null;

  for (const session of sessions) {
    for (const ex of session.exercises) {
      totalSets += ex.sets.length;
    }
    if (session.date) {
      if (earliestDate === null || session.date < earliestDate) earliestDate = session.date;
      if (latestDate === null || session.date > latestDate) latestDate = session.date;
    }
  }

  return {
    source,
    sessions,
    totalSets,
    skippedRows,
    earliestDate,
    latestDate,
    sampleTitles,
  };
}

/**
 * Persist parsed external workout sessions into IndexedDB (and cloud sync batch
 * / offline queue via `saveImportedWorkoutSessions`), skipping any session that
 * already exists by ID or deterministic fingerprint.
 */
export async function commitExternalWorkoutImport(
  sessions: WorkoutSession[]
): Promise<ExternalImportCommitResult> {
  if (sessions.length === 0) {
    return { imported: 0, skippedDuplicates: 0 };
  }

  const existingSessions = await getAllWorkoutSessions();
  const seenIds = new Set<string>();
  const seenFingerprints = new Set<string>();

  for (const session of existingSessions) {
    if (session.id) seenIds.add(session.id);
    seenFingerprints.add(computeSessionFingerprint(session));
  }

  const toInsert: WorkoutSession[] = [];
  let skippedDuplicates = 0;

  for (const session of sessions) {
    const fp = computeSessionFingerprint(session);
    if ((session.id && seenIds.has(session.id)) || seenFingerprints.has(fp)) {
      skippedDuplicates++;
      continue;
    }
    if (session.id) seenIds.add(session.id);
    seenFingerprints.add(fp);
    toInsert.push(session);
  }

  if (toInsert.length > 0) {
    await saveImportedWorkoutSessions(toInsert);
  }

  return {
    imported: toInsert.length,
    skippedDuplicates,
  };
}
