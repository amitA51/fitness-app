// ============================================================================
// Cardio activities — the one table every cardio surface reads.
// ============================================================================
// Each activity decides which fields the user is asked for, how its speed is
// written (pace per km for runners, km/h for riders, per 500 m on a rower, per
// 100 m in the pool), whether live GPS makes sense, and which discipline its
// numbers count toward (a treadmill walk is walking, not running).

import type { CardioActivity, RunType } from '../../types';

/** How an activity's speed is written. */
export type PaceStyle = 'per_km' | 'speed' | 'per_500m' | 'per_100m' | 'none';

/** The unit the user types distance in (stored as km either way). */
export type DistanceUnit = 'km' | 'm';

/** Which totals an effort counts toward. */
export type CardioDiscipline = 'running' | 'walking' | 'cycling' | 'rowing' | 'swimming' | 'other';

/** Where the activity sits in the picker. */
export type CardioGroup = 'run_walk' | 'ride_water' | 'studio' | 'games';

/** The picker's groups, in order, with their Hebrew headings. */
export const CARDIO_GROUPS: readonly { id: CardioGroup; title: string }[] = [
  { id: 'run_walk', title: 'ריצה והליכה' },
  { id: 'ride_water', title: 'אופניים ומים' },
  { id: 'studio', title: 'סטודיו וכוח' },
  { id: 'games', title: 'משחקים וספורט' },
];

/**
 * Whether the log form asks for a distance: up front ('main', a run), tucked
 * under "פרטים נוספים" ('optional', an elliptical or a SUP outing), or never
 * ('none' — a yoga class or a padel game has no distance worth typing).
 */
export type DistanceMode = 'main' | 'optional' | 'none';

export interface CardioActivityConfig {
  id: CardioActivity;
  /** Short Hebrew label for tiles and headings. */
  label: string;
  /**
   * Built-in catalog name ('עברית | English') this activity is logged under.
   * NEVER edit a shipped name: exerciseDb de-duplicates built-ins by name.
   */
  catalogName: string;
  paceStyle: PaceStyle;
  distanceUnit: DistanceUnit;
  /** Distance is a headline field (a run) rather than optional (elliptical). */
  distanceMatters: boolean;
  /** Where the log form asks for distance; `distanceMatters` is `distance === 'main'`. */
  distance: DistanceMode;
  /** Live GPS tracking makes sense (moving outdoors). */
  gps: boolean;
  /** Ask for treadmill incline. */
  incline: boolean;
  /** Ask for elevation gain. */
  elevation: boolean;
  /** Offer run types (easy / tempo / …). */
  runTypes: boolean;
  group: CardioGroup;
}

/** The fields of a sport logged by time and effort alone (yoga, padel, boxing). */
const NO_DISTANCE = {
  paceStyle: 'none',
  distanceUnit: 'km',
  distanceMatters: false,
  distance: 'none',
  gps: false,
  incline: false,
  elevation: false,
  runTypes: false,
} as const;

export const CARDIO_ACTIVITIES: readonly CardioActivityConfig[] = [
  {
    id: 'run',
    label: 'ריצה',
    catalogName: 'ריצה | Running',
    paceStyle: 'per_km',
    distanceUnit: 'km',
    distanceMatters: true,
    distance: 'main',
    gps: true,
    incline: false,
    elevation: true,
    runTypes: true,
    group: 'run_walk',
  },
  {
    id: 'walk',
    label: 'הליכה',
    catalogName: 'הליכה | Walking',
    paceStyle: 'per_km',
    distanceUnit: 'km',
    distanceMatters: true,
    distance: 'main',
    gps: true,
    incline: false,
    elevation: false,
    runTypes: false,
    group: 'run_walk',
  },
  {
    id: 'hike',
    label: 'טיול רגלי',
    catalogName: 'טיול רגלי | Hiking',
    paceStyle: 'per_km',
    distanceUnit: 'km',
    distanceMatters: true,
    distance: 'main',
    gps: true,
    incline: false,
    elevation: true,
    runTypes: false,
    group: 'run_walk',
  },
  {
    id: 'cycle',
    label: 'רכיבה',
    catalogName: 'רכיבת אופניים | Cycling',
    paceStyle: 'speed',
    distanceUnit: 'km',
    distanceMatters: true,
    distance: 'main',
    gps: true,
    incline: false,
    elevation: true,
    runTypes: false,
    group: 'ride_water',
  },
  {
    id: 'swim',
    label: 'שחייה',
    catalogName: 'שחייה | Swimming',
    paceStyle: 'per_100m',
    distanceUnit: 'm',
    distanceMatters: true,
    distance: 'main',
    gps: false,
    incline: false,
    elevation: false,
    runTypes: false,
    group: 'ride_water',
  },
  {
    id: 'treadmill',
    label: 'הליכון',
    catalogName: 'ריצה על מסילה | Treadmill Run',
    paceStyle: 'per_km',
    distanceUnit: 'km',
    distanceMatters: true,
    distance: 'main',
    gps: false,
    incline: true,
    elevation: false,
    runTypes: true,
    group: 'run_walk',
  },
  {
    id: 'indoor_cycle',
    label: 'אופני כושר',
    catalogName: 'אופני כושר | Stationary Bike',
    paceStyle: 'speed',
    distanceUnit: 'km',
    distanceMatters: false,
    distance: 'optional',
    gps: false,
    incline: false,
    elevation: false,
    runTypes: false,
    group: 'ride_water',
  },
  {
    id: 'row',
    label: 'חתירה',
    catalogName: 'מכונת חתירה | Rowing Machine',
    paceStyle: 'per_500m',
    distanceUnit: 'm',
    distanceMatters: true,
    distance: 'main',
    gps: false,
    incline: false,
    elevation: false,
    runTypes: false,
    group: 'ride_water',
  },
  {
    id: 'elliptical',
    label: 'אליפטיקל',
    catalogName: 'אליפטיקל | Elliptical',
    paceStyle: 'none',
    distanceUnit: 'km',
    distanceMatters: false,
    distance: 'optional',
    gps: false,
    incline: false,
    elevation: false,
    runTypes: false,
    group: 'run_walk',
  },
  {
    id: 'stairs',
    label: 'מדרגות',
    catalogName: 'מכונת מדרגות | Stair Climber',
    paceStyle: 'none',
    distanceUnit: 'km',
    distanceMatters: false,
    distance: 'none',
    gps: false,
    incline: false,
    elevation: false,
    runTypes: false,
    group: 'run_walk',
  },
  // Paddling: the distance is worth keeping when the watch has it, never required.
  {
    id: 'sup',
    label: 'סאפ',
    catalogName: 'גלישת סאפ | Stand Up Paddling',
    paceStyle: 'speed',
    distanceUnit: 'km',
    distanceMatters: false,
    distance: 'optional',
    gps: true,
    incline: false,
    elevation: false,
    runTypes: false,
    group: 'ride_water',
  },
  {
    id: 'kayak',
    label: 'קיאק',
    catalogName: 'קיאק | Kayaking',
    paceStyle: 'speed',
    distanceUnit: 'km',
    distanceMatters: false,
    distance: 'optional',
    gps: true,
    incline: false,
    elevation: false,
    runTypes: false,
    group: 'ride_water',
  },
  {
    id: 'surf',
    label: 'גלישה',
    catalogName: 'גלישת גלים | Surfing',
    group: 'ride_water',
    ...NO_DISTANCE,
  },
  // Studio classes and gym circuits: time and effort are the whole story.
  { id: 'yoga', label: 'יוגה', catalogName: 'יוגה | Yoga', group: 'studio', ...NO_DISTANCE },
  {
    id: 'pilates',
    label: 'פילאטיס',
    catalogName: 'פילאטיס | Pilates',
    group: 'studio',
    ...NO_DISTANCE,
  },
  {
    id: 'stretching',
    label: 'מתיחות ומוביליטי',
    catalogName: 'מתיחות ומוביליטי | Stretching & Mobility',
    group: 'studio',
    ...NO_DISTANCE,
  },
  {
    id: 'dance',
    label: 'ריקוד וזומבה',
    catalogName: 'ריקוד וזומבה | Dance & Zumba',
    group: 'studio',
    ...NO_DISTANCE,
  },
  {
    id: 'crossfit',
    label: 'קרוספיט ופונקציונלי',
    catalogName: 'קרוספיט ופונקציונלי | CrossFit & Functional',
    group: 'studio',
    ...NO_DISTANCE,
  },
  {
    id: 'hiit',
    label: 'HIIT',
    catalogName: 'אימון HIIT | HIIT Workout',
    paceStyle: 'none',
    distanceUnit: 'km',
    distanceMatters: false,
    distance: 'none',
    gps: false,
    incline: false,
    elevation: false,
    runTypes: false,
    group: 'studio',
  },
  {
    id: 'combat',
    label: 'אגרוף ולחימה',
    catalogName: 'אגרוף ואומנויות לחימה | Boxing & Martial Arts',
    group: 'studio',
    ...NO_DISTANCE,
  },
  {
    id: 'jump_rope',
    label: 'קפיצה בחבל',
    catalogName: 'קפיצה בחבל | Jump Rope',
    paceStyle: 'none',
    distanceUnit: 'km',
    distanceMatters: false,
    distance: 'none',
    gps: false,
    incline: false,
    elevation: false,
    runTypes: false,
    group: 'studio',
  },
  // Games and sports: a court has no distance worth typing.
  { id: 'padel', label: 'פאדל', catalogName: 'פאדל | Padel', group: 'games', ...NO_DISTANCE },
  { id: 'tennis', label: 'טניס', catalogName: 'טניס | Tennis', group: 'games', ...NO_DISTANCE },
  { id: 'soccer', label: 'כדורגל', catalogName: 'כדורגל | Soccer', group: 'games', ...NO_DISTANCE },
  {
    id: 'basketball',
    label: 'כדורסל',
    catalogName: 'כדורסל | Basketball',
    group: 'games',
    ...NO_DISTANCE,
  },
  {
    id: 'climbing',
    label: 'טיפוס',
    catalogName: 'טיפוס | Climbing',
    group: 'games',
    ...NO_DISTANCE,
  },
  // A ski day's distance includes the lifts, so it is optional and has no pace.
  {
    id: 'ski',
    label: 'סקי וסנובורד',
    catalogName: 'סקי וסנובורד | Ski & Snowboard',
    paceStyle: 'none',
    distanceUnit: 'km',
    distanceMatters: false,
    distance: 'optional',
    gps: false,
    incline: false,
    elevation: false,
    runTypes: false,
    group: 'games',
  },
  {
    id: 'other',
    label: 'אירובי אחר',
    catalogName: 'אירובי אחר | Other Cardio',
    paceStyle: 'none',
    distanceUnit: 'km',
    distanceMatters: false,
    distance: 'optional',
    gps: false,
    incline: false,
    elevation: false,
    runTypes: false,
    group: 'games',
  },
];

const BY_ID = new Map<CardioActivity, CardioActivityConfig>(
  CARDIO_ACTIVITIES.map((a) => [a.id, a])
);

/** Config of one activity; unknown ids fall back to "other". */
export function cardioActivityConfig(id: CardioActivity): CardioActivityConfig {
  return BY_ID.get(id) ?? (BY_ID.get('other') as CardioActivityConfig);
}

export function isCardioActivity(value: unknown): value is CardioActivity {
  return typeof value === 'string' && BY_ID.has(value as CardioActivity);
}

/** What a new user sees first, before they have a history of their own. */
export const DEFAULT_TOP_ACTIVITIES: readonly CardioActivity[] = [
  'run',
  'walk',
  'treadmill',
  'indoor_cycle',
  'swim',
  'yoga',
];

/**
 * The `n` activities to show first: the user's own, most logged first (ties
 * keep the more recent one first), padded with the defaults. `logged` is the
 * activity of every past effort, oldest first.
 */
export function mostUsedActivities(
  logged: readonly CardioActivity[],
  n = DEFAULT_TOP_ACTIVITIES.length
): CardioActivity[] {
  const counts = new Map<CardioActivity, { count: number; last: number }>();
  logged.forEach((a, i) => {
    counts.set(a, { count: (counts.get(a)?.count ?? 0) + 1, last: i });
  });
  const mine = [...counts.entries()]
    .sort(([, x], [, y]) => y.count - x.count || y.last - x.last)
    .map(([a]) => a);
  const out: CardioActivity[] = [];
  const seen = new Set<CardioActivity>();
  const appendUnique = (list: readonly CardioActivity[]) => {
    for (const a of list) {
      if (out.length >= n) return;
      if (!seen.has(a) && BY_ID.has(a)) {
        seen.add(a);
        out.push(a);
      }
    }
  };
  appendUnique(mine);
  appendUnique(DEFAULT_TOP_ACTIVITIES);
  return out;
}

/**
 * Built-in catalog names that are logged as cardio. The activity's own
 * `catalogName` plus older built-ins that map onto an activity.
 */
const CATALOG_NAMES: ReadonlyMap<string, CardioActivity> = new Map<string, CardioActivity>([
  ...CARDIO_ACTIVITIES.map((a) => [a.catalogName, a.id] as [string, CardioActivity]),
  ['הליכה בשיפוע | Incline Walk', 'treadmill'],
  ['אינטרוולים בריצה | Running Intervals', 'run'],
]);

const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** Same names, matched case- and spacing-insensitively ("ריצה | running"). */
export const CATALOG_NAME_TO_ACTIVITY = {
  get(name: string): CardioActivity | undefined {
    return NORMALIZED.get(normalizeName(name));
  },
  has(name: string): boolean {
    return NORMALIZED.has(normalizeName(name));
  },
} as const;

const NORMALIZED = new Map<string, CardioActivity>(
  [...CATALOG_NAMES].map(([name, activity]) => [normalizeName(name), activity])
);

/** Runner's names for a run's intent. */
export const RUN_TYPE_LABELS: Readonly<Record<RunType, string>> = {
  easy: 'קלה',
  tempo: 'טמפו',
  intervals: 'אינטרוולים',
  long: 'ארוכה',
  recovery: 'התאוששות',
  race: 'מרוץ',
};

export const RUN_TYPES: readonly RunType[] = [
  'easy',
  'tempo',
  'intervals',
  'long',
  'recovery',
  'race',
];

/** Treadmill below this speed is walking (the ACSM walking equation's range). */
export const TREADMILL_WALK_MAX_KMH = 7;

/**
 * Discipline of one effort. A treadmill effort is running or walking by its
 * speed; without a distance it is assumed to be a run (the common case).
 */
export function cardioDiscipline(
  activity: CardioActivity,
  speedKmh: number | null
): CardioDiscipline {
  switch (activity) {
    case 'run':
      return 'running';
    case 'treadmill':
      return speedKmh !== null && speedKmh < TREADMILL_WALK_MAX_KMH ? 'walking' : 'running';
    case 'walk':
    case 'hike':
      return 'walking';
    case 'cycle':
    case 'indoor_cycle':
      return 'cycling';
    case 'row':
      return 'rowing';
    case 'swim':
      return 'swimming';
    default:
      return 'other';
  }
}

/** Hebrew name of each discipline, for totals and headings. */
export const CARDIO_DISCIPLINE_LABELS: Readonly<Record<CardioDiscipline, string>> = {
  running: 'ריצה',
  walking: 'הליכה',
  cycling: 'רכיבה',
  rowing: 'חתירה',
  swimming: 'שחייה',
  other: 'אירובי אחר',
};

/** Display order of per-discipline totals — the common disciplines first. */
export const CARDIO_DISCIPLINE_ORDER: readonly CardioDiscipline[] = [
  'running',
  'walking',
  'cycling',
  'rowing',
  'swimming',
  'other',
];
