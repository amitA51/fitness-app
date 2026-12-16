import { splitExerciseName } from '../../components/workout/core/exerciseDisplayName';
import { translateEquipment } from '../../constants/equipmentNames';
import {
  levelRank,
  mechanicRank,
  preciseMuscleLabel,
  translateForce,
  translateLevel,
  translateMechanic,
} from '../../constants/exerciseClassification';
import { matchesMuscleFilter, muscleLabel, translateMuscle } from '../../constants/muscleNames';
import { getBUILT_IN_EXERCISES } from '../../data/builtInExercises';
import { getExerciseImages } from '../../data/exerciseImages';
import { searchAliasesFor } from '../../data/exercises/searchAliases';
import { formCheckKindFor } from '../../services/formCheck/moves';
import type { MoveKind } from '../../services/formCheck/rules';
import type { PersonalExercise, WorkoutSession } from '../../types';
import { oneRepMax } from '../../utils/workoutMath';

export type CatalogRecord = Omit<PersonalExercise, 'id' | 'createdAt'>;

export interface CatalogItem {
  readonly id: string;
  readonly index: number;
  readonly raw: CatalogRecord;
  readonly name: string;
  readonly hebrewName: string;
  readonly englishName: string;
  readonly primaryMuscleLabel: string;
  readonly coarseMuscleLabel: string;
  readonly equipmentKey: string;
  readonly equipmentLabel: string;
  readonly formCheckKind: MoveKind | null;
  readonly images: readonly string[];
  readonly searchableText: string;
  readonly hebrewNorm: string;
  readonly englishNorm: string;
}

export interface LoggedSetRecord {
  readonly id: string;
  readonly date: string;
  readonly weight: number;
  readonly reps: number;
  readonly duration: number;
  readonly rpe: number | null;
}

export interface ExerciseProgressionPoint {
  readonly sessionId: string;
  readonly date: string;
  readonly e1RM: number;
  readonly bestWeight: number;
  readonly bestReps: number;
}

export interface ExerciseHistorySummary {
  readonly bestWeighted: {
    readonly weight: number;
    readonly reps: number;
    readonly e1RM: number;
    readonly date: string;
  } | null;
  readonly maxWeight: {
    readonly weight: number;
    readonly reps: number;
    readonly date: string;
  } | null;
  readonly bestReps: { readonly reps: number; readonly date: string } | null;
  readonly bestDuration: { readonly duration: number; readonly date: string } | null;
  readonly recentSets: readonly LoggedSetRecord[];
  readonly sessionCount: number;
  readonly totalSets: number;
  readonly progression: readonly ExerciseProgressionPoint[];
}

export const PAGE_SIZE = 36;
const MAX_PROGRESSION_POINTS = 16;
const HAS_HEBREW_RE = /[\u0590-\u05FF]/;

export const MUSCLE_FILTER_CHIPS: ReadonlyArray<{ readonly key: string; readonly label: string }> =
  [
    { key: 'all', label: 'הכל' },
    { key: 'Chest', label: 'חזה' },
    { key: 'Back', label: 'גב' },
    { key: 'Legs', label: 'רגליים' },
    { key: 'Shoulders', label: 'כתפיים' },
    { key: 'Arms', label: 'ידיים' },
    { key: 'Core', label: 'בטן' },
  ];

export const EQUIPMENT_FILTER_CHIPS: ReadonlyArray<{
  readonly key: string;
  readonly label: string;
}> = [
  { key: 'all', label: 'הכל' },
  { key: 'bodyweight', label: 'משקל גוף' },
  { key: 'barbell', label: 'מוט' },
  { key: 'dumbbell', label: 'משקולות' },
  { key: 'machine', label: 'מכונה' },
  { key: 'cable', label: 'כבל' },
  { key: 'kettlebell', label: 'קטלבל' },
];

/**
 * MuscleMap's KEY_TO_REGIONS recognizes 'quads' / 'abs' / 'back' / 'glutes'
 * rather than catalog granular keys like 'quadriceps' / 'abdominals' /
 * 'middle back' / 'abductors'. Translate those so every diagram highlights.
 */
const PRIMARY_MUSCLE_MAP_ALIAS: Readonly<Record<string, string>> = {
  quadriceps: 'quads',
  abdominals: 'abs',
  'middle back': 'back',
  abductors: 'glutes',
};

export const normalizeQuery = (value: string | undefined | null): string =>
  (value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('he');

export function splitBilingualName(rawName: string): { hebrewName: string; englishName: string } {
  const { primary, secondary } = splitExerciseName(rawName);
  if (!secondary) {
    return { hebrewName: primary, englishName: '' };
  }
  const primaryIsHe = HAS_HEBREW_RE.test(primary);
  const secondaryIsHe = HAS_HEBREW_RE.test(secondary);
  if (!primaryIsHe && secondaryIsHe) {
    return { hebrewName: secondary, englishName: primary };
  }
  return { hebrewName: primary, englishName: secondary };
}

export function formatWeight(weight: number): string {
  return Number.isInteger(weight) ? String(weight) : String(Math.round(weight * 10) / 10);
}

export function resolvePrimaryMusclesForMap(ex: CatalogRecord): string[] {
  const primary = ex.primaryMuscle?.trim().toLowerCase();
  if (primary === 'cardio') return [];
  if (primary && ex.primaryMuscle) {
    return [PRIMARY_MUSCLE_MAP_ALIAS[primary] ?? ex.primaryMuscle];
  }
  return ex.muscleGroup ? [ex.muscleGroup] : [];
}

export const CATALOG_ITEMS: readonly CatalogItem[] = getBUILT_IN_EXERCISES(
  '2026-01-01T00:00:00.000Z'
).map((raw, index) => {
  const name = raw.name?.trim() || 'תרגיל ללא שם';
  const { hebrewName, englishName } = splitBilingualName(name);
  const primaryMuscleLabel = preciseMuscleLabel(raw);
  const coarseMuscleLabel = muscleLabel(raw);
  const equipmentKey = (raw.equipment ?? '').trim().toLowerCase();
  const equipmentLabel = translateEquipment(raw.equipment);
  const formCheckKind = formCheckKindFor(name);
  const images = getExerciseImages(name);

  const searchableText = normalizeQuery(
    [
      name,
      hebrewName,
      englishName,
      ...searchAliasesFor(name),
      raw.muscleGroup,
      raw.primaryMuscle,
      primaryMuscleLabel,
      coarseMuscleLabel,
      equipmentKey,
      equipmentLabel,
      translateMechanic(raw.mechanic),
      translateForce(raw.force),
      translateLevel(raw.level),
      raw.notes,
    ]
      .filter(Boolean)
      .join(' ')
  );

  return {
    id: `catalog-${index}`,
    index,
    raw,
    name,
    hebrewName,
    englishName,
    primaryMuscleLabel,
    coarseMuscleLabel,
    equipmentKey,
    equipmentLabel,
    formCheckKind,
    images,
    searchableText,
    hebrewNorm: normalizeQuery(hebrewName),
    englishNorm: normalizeQuery(englishName),
  };
});

export const TOTAL_CAMERA_SUPPORTED = CATALOG_ITEMS.filter(
  (item) => item.formCheckKind !== null
).length;

/**
 * Lookup index from full bilingual name, English half, or Hebrew half to the
 * canonical catalog item id so session logs match regardless of format.
 */
const CATALOG_ID_BY_NAME: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const item of CATALOG_ITEMS) {
    map.set(normalizeQuery(item.name), item.id);
  }
  for (const item of CATALOG_ITEMS) {
    if (item.englishNorm && !map.has(item.englishNorm)) {
      map.set(item.englishNorm, item.id);
    }
  }
  for (const item of CATALOG_ITEMS) {
    if (item.hebrewNorm && !map.has(item.hebrewNorm)) {
      map.set(item.hebrewNorm, item.id);
    }
  }
  return map;
})();

function resolveCatalogId(rawExerciseName: string | undefined): string | null {
  if (!rawExerciseName) return null;
  const full = normalizeQuery(rawExerciseName);
  const direct = CATALOG_ID_BY_NAME.get(full);
  if (direct) return direct;
  const { hebrewName, englishName } = splitBilingualName(rawExerciseName);
  if (englishName) {
    const byEn = CATALOG_ID_BY_NAME.get(normalizeQuery(englishName));
    if (byEn) return byEn;
  }
  if (hebrewName) {
    const byHe = CATALOG_ID_BY_NAME.get(normalizeQuery(hebrewName));
    if (byHe) return byHe;
  }
  return null;
}

/**
 * Single O(N) pass over completed workout sessions producing each exercise's
 * personal best set, estimated 1RM, and 3 most recent completed working sets.
 */
export function buildExerciseHistoryMap(
  sessions: ReadonlyArray<WorkoutSession>
): Map<string, ExerciseHistorySummary> {
  const completed: WorkoutSession[] = [];
  for (const session of sessions) {
    if (session.status === 'completed') {
      completed.push(session);
    }
  }
  completed.sort((a, b) => {
    const aTime = a.startTime || a.date || '';
    const bTime = b.startTime || b.date || '';
    return bTime.localeCompare(aTime);
  });

  const acc = new Map<
    string,
    {
      bestWeighted: ExerciseHistorySummary['bestWeighted'];
      maxWeight: ExerciseHistorySummary['maxWeight'];
      bestReps: ExerciseHistorySummary['bestReps'];
      bestDuration: ExerciseHistorySummary['bestDuration'];
      recentSets: LoggedSetRecord[];
      sessionIds: Set<string>;
      totalSets: number;
      sessionBestById: Map<string, ExerciseProgressionPoint>;
    }
  >();

  for (const session of completed) {
    const date = session.date || session.startTime?.slice(0, 10) || '';
    for (const exercise of session.exercises ?? []) {
      const catalogId = resolveCatalogId(exercise.exerciseName || exercise.name);
      if (!catalogId) continue;

      const workingSets = (exercise.sets ?? []).filter(
        (set) => set.isCompleted && !set.isWarmup && !set.skipped
      );
      if (workingSets.length === 0) continue;

      let entry = acc.get(catalogId);
      if (!entry) {
        entry = {
          bestWeighted: null,
          maxWeight: null,
          bestReps: null,
          bestDuration: null,
          recentSets: [],
          sessionIds: new Set<string>(),
          totalSets: 0,
          sessionBestById: new Map<string, ExerciseProgressionPoint>(),
        };
        acc.set(catalogId, entry);
      }
      entry.sessionIds.add(session.id);

      // Iterate sets from last to first within this session (sessions are newest-first)
      // so recentSets captures the 3 most recently logged sets in recency order.
      for (let i = workingSets.length - 1; i >= 0; i--) {
        const set = workingSets[i];
        if (!set) continue;
        const legs =
          Array.isArray(set.segments) && set.segments.length > 0
            ? set.segments
            : [{ weight: set.weight, reps: set.reps }];

        let setTopWeight = 0;
        let setTopReps = 0;
        let setTopE1RM = 0;
        let setHeaviestWeight = 0;
        let setHeaviestReps = 0;

        for (const leg of legs) {
          const w = typeof leg.weight === 'number' && Number.isFinite(leg.weight) ? leg.weight : 0;
          const r = typeof leg.reps === 'number' && Number.isFinite(leg.reps) ? leg.reps : 0;
          if (w > 0 && r > 0) {
            const e1RM = oneRepMax(w, r);
            if (e1RM > setTopE1RM || (e1RM === setTopE1RM && w > setTopWeight)) {
              setTopWeight = w;
              setTopReps = r;
              setTopE1RM = e1RM;
            }
            if (w > setHeaviestWeight || (w === setHeaviestWeight && r > setHeaviestReps)) {
              setHeaviestWeight = w;
              setHeaviestReps = r;
            }
          }
        }

        const duration =
          typeof set.duration === 'number' && Number.isFinite(set.duration) && set.duration > 0
            ? Math.round(set.duration)
            : 0;
        const rawReps =
          typeof set.reps === 'number' && Number.isFinite(set.reps) && set.reps > 0 ? set.reps : 0;
        const rawWeight =
          typeof set.weight === 'number' && Number.isFinite(set.weight) && set.weight > 0
            ? set.weight
            : 0;

        if (setTopE1RM > 0 || rawReps > 0 || duration > 0) {
          entry.totalSets += 1;
        }

        if (setHeaviestWeight > 0) {
          const currentMax = entry.maxWeight;
          if (
            !currentMax ||
            setHeaviestWeight > currentMax.weight ||
            (setHeaviestWeight === currentMax.weight && setHeaviestReps > currentMax.reps)
          ) {
            entry.maxWeight = {
              weight: setHeaviestWeight,
              reps: setHeaviestReps,
              date,
            };
          }
        }

        if (setTopE1RM > 0) {
          const current = entry.bestWeighted;
          if (
            !current ||
            setTopE1RM > current.e1RM ||
            (setTopE1RM === current.e1RM && setTopWeight > current.weight)
          ) {
            entry.bestWeighted = {
              weight: setTopWeight,
              reps: setTopReps,
              e1RM: setTopE1RM,
              date,
            };
          }

          const existingPoint = entry.sessionBestById.get(session.id);
          if (
            !existingPoint ||
            setTopE1RM > existingPoint.e1RM ||
            (setTopE1RM === existingPoint.e1RM && setTopWeight > existingPoint.bestWeight)
          ) {
            entry.sessionBestById.set(session.id, {
              sessionId: session.id,
              date,
              e1RM: setTopE1RM,
              bestWeight: setTopWeight,
              bestReps: setTopReps,
            });
          }
        } else if (rawReps > 0) {
          if (!entry.bestReps || rawReps > entry.bestReps.reps) {
            entry.bestReps = { reps: rawReps, date };
          }
        } else if (duration > 0) {
          if (!entry.bestDuration || duration > entry.bestDuration.duration) {
            entry.bestDuration = { duration, date };
          }
        }

        if (entry.recentSets.length < 3 && (setTopE1RM > 0 || rawReps > 0 || duration > 0)) {
          entry.recentSets.push({
            id: `${session.id}-${exercise.id || catalogId}-${set.id || i}`,
            date,
            weight: setTopWeight || rawWeight,
            reps: setTopReps || rawReps,
            duration,
            rpe: typeof set.rpe === 'number' ? set.rpe : null,
          });
        }
      }
    }
  }

  const result = new Map<string, ExerciseHistorySummary>();
  for (const [id, entry] of acc) {
    const progressionNewest = Array.from(entry.sessionBestById.values()).slice(
      0,
      MAX_PROGRESSION_POINTS
    );
    progressionNewest.reverse();

    result.set(id, {
      bestWeighted: entry.bestWeighted,
      maxWeight: entry.maxWeight,
      bestReps: entry.bestReps,
      bestDuration: entry.bestDuration,
      recentSets: entry.recentSets,
      sessionCount: entry.sessionIds.size,
      totalSets: entry.totalSets,
      progression: progressionNewest,
    });
  }
  return result;
}

export function resolveInitialMuscle(raw: string | null): string {
  if (!raw) return 'all';
  const trimmed = raw.trim();
  if (!trimmed) return 'all';
  const lower = trimmed.toLowerCase();
  const translated = translateMuscle(trimmed);
  for (const chip of MUSCLE_FILTER_CHIPS) {
    if (chip.key.toLowerCase() === lower || chip.label === translated) {
      return chip.key;
    }
  }
  return 'all';
}

export function filterAndSortCatalog(
  searchQuery: string,
  selectedMuscle: string,
  selectedEquipment: string,
  cameraOnly: boolean,
  performedIds?: ReadonlySet<string> | ReadonlyMap<string, ExerciseHistorySummary> | null
): CatalogItem[] {
  const query = normalizeQuery(searchQuery);

  const matches: CatalogItem[] = [];
  for (const item of CATALOG_ITEMS) {
    if (cameraOnly && item.formCheckKind === null) continue;
    if (performedIds && !performedIds.has(item.id)) continue;
    if (!matchesMuscleFilter(selectedMuscle, item.raw)) continue;
    if (selectedEquipment !== 'all' && item.equipmentKey !== selectedEquipment) continue;
    if (query && !item.searchableText.includes(query)) continue;
    matches.push(item);
  }

  matches.sort((a, b) => {
    if (query) {
      const aStarts = a.hebrewNorm.startsWith(query) || a.englishNorm.startsWith(query);
      const bStarts = b.hebrewNorm.startsWith(query) || b.englishNorm.startsWith(query);
      if (aStarts !== bStarts) return aStarts ? -1 : 1;
    }

    const byMechanic = mechanicRank(a.raw.mechanic) - mechanicRank(b.raw.mechanic);
    if (byMechanic !== 0) return byMechanic;

    const aCam = a.formCheckKind !== null ? 0 : 1;
    const bCam = b.formCheckKind !== null ? 0 : 1;
    if (aCam !== bCam) return aCam - bCam;

    const byLevel = levelRank(a.raw.level) - levelRank(b.raw.level);
    if (byLevel !== 0) return byLevel;

    return a.index - b.index;
  });

  return matches;
}
