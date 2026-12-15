// ============================================================================
// ExercisesPage — Standalone Exercise Library & How-To Guide Browser (/exercises)
// ============================================================================
// Fresh Steel (light) / Obsidian (dark) design tokens only.
// Hebrew RTL-first with LTR isolation for English subtitles and numbers.

import {
  AlertCircle,
  Camera,
  ChevronLeft,
  Clock3,
  Dumbbell,
  Play,
  RotateCcw,
  Search,
  SearchX,
  Trophy,
  X,
} from 'lucide-react';
import { memo, useCallback, useId, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MuscleMap } from '../components/fitness/MuscleMap';
import { ExerciseFormGuide } from '../components/formCheck/ExerciseFormGuide';
import PageHeader from '../components/ui/PageHeader';
import { Sheet } from '../components/ui/Sheet';
import { splitInstructionSteps } from '../components/workout/instructionSteps';
import { translateEquipment } from '../constants/equipmentNames';
import {
  levelRank,
  mechanicRank,
  preciseMuscleLabel,
  translateForce,
  translateLevel,
  translateMechanic,
} from '../constants/exerciseClassification';
import { matchesMuscleFilter, muscleLabel, translateMuscle } from '../constants/muscleNames';
import { useData } from '../contexts/DataContext';
import { getBUILT_IN_EXERCISES } from '../data/builtInExercises';
import { getExerciseImages } from '../data/exerciseImages';
import { searchAliasesFor } from '../data/exercises/searchAliases';
import { formCheckKindFor } from '../services/formCheck/moves';
import type { MoveKind } from '../services/formCheck/rules';
import type { PersonalExercise, WorkoutSession } from '../types';
import { fmtDate } from '../utils/dateUtils';
import { oneRepMax } from '../utils/workoutMath';

// ============================================================================
// Static catalog index (computed once at module load for sub-ms search)
// ============================================================================

type CatalogRecord = Omit<PersonalExercise, 'id' | 'createdAt'>;

interface CatalogItem {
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

interface LoggedSetRecord {
  readonly date: string;
  readonly weight: number;
  readonly reps: number;
  readonly duration: number;
  readonly rpe: number | null;
}

interface ExerciseHistorySummary {
  readonly bestWeighted: {
    readonly weight: number;
    readonly reps: number;
    readonly e1RM: number;
    readonly date: string;
  } | null;
  readonly bestReps: { readonly reps: number; readonly date: string } | null;
  readonly bestDuration: { readonly duration: number; readonly date: string } | null;
  readonly recentSets: readonly LoggedSetRecord[];
  readonly sessionCount: number;
}

const PAGE_SIZE = 36;
const HAS_HEBREW_RE = /[\u0590-\u05FF]/;

const MUSCLE_FILTER_CHIPS: ReadonlyArray<{ readonly key: string; readonly label: string }> = [
  { key: 'all', label: 'הכל' },
  { key: 'Chest', label: 'חזה' },
  { key: 'Back', label: 'גב' },
  { key: 'Legs', label: 'רגליים' },
  { key: 'Shoulders', label: 'כתפיים' },
  { key: 'Arms', label: 'ידיים' },
  { key: 'Core', label: 'בטן' },
];

const EQUIPMENT_FILTER_CHIPS: ReadonlyArray<{ readonly key: string; readonly label: string }> = [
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

const normalizeQuery = (value: string | undefined | null): string =>
  (value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('he');

function splitBilingualName(rawName: string): { hebrewName: string; englishName: string } {
  const trimmed = rawName.trim();
  if (!trimmed.includes('|')) {
    return { hebrewName: trimmed || 'תרגיל ללא שם', englishName: '' };
  }
  const [first = '', second = ''] = trimmed.split('|').map((part) => part.trim());
  const firstIsHe = HAS_HEBREW_RE.test(first);
  const secondIsHe = HAS_HEBREW_RE.test(second);
  if (firstIsHe && !secondIsHe) return { hebrewName: first, englishName: second };
  if (!firstIsHe && secondIsHe) return { hebrewName: second, englishName: first };
  return { hebrewName: first || trimmed, englishName: second };
}

function formatWeight(weight: number): string {
  return Number.isInteger(weight) ? String(weight) : String(Math.round(weight * 10) / 10);
}

function resolvePrimaryMusclesForMap(ex: CatalogRecord): string[] {
  const primary = ex.primaryMuscle?.trim().toLowerCase();
  if (primary === 'cardio') return [];
  if (primary) {
    return [PRIMARY_MUSCLE_MAP_ALIAS[primary] ?? ex.primaryMuscle!];
  }
  return ex.muscleGroup ? [ex.muscleGroup] : [];
}

const CATALOG_ITEMS: readonly CatalogItem[] = getBUILT_IN_EXERCISES('2026-01-01T00:00:00.000Z').map(
  (raw, index) => {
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
  }
);

const TOTAL_CAMERA_SUPPORTED = CATALOG_ITEMS.filter((item) => item.formCheckKind !== null).length;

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
function buildExerciseHistoryMap(
  sessions: ReadonlyArray<WorkoutSession>
): Map<string, ExerciseHistorySummary> {
  const completed = sessions
    .filter((session) => session.status === 'completed')
    .sort((a, b) => {
      const aTime = a.startTime || a.date || '';
      const bTime = b.startTime || b.date || '';
      return bTime.localeCompare(aTime);
    });

  const acc = new Map<
    string,
    {
      bestWeighted: ExerciseHistorySummary['bestWeighted'];
      bestReps: ExerciseHistorySummary['bestReps'];
      bestDuration: ExerciseHistorySummary['bestDuration'];
      recentSets: LoggedSetRecord[];
      sessionIds: Set<string>;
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
          bestReps: null,
          bestDuration: null,
          recentSets: [],
          sessionIds: new Set<string>(),
        };
        acc.set(catalogId, entry);
      }
      entry.sessionIds.add(session.id);

      // Iterate sets from last to first within this session (sessions are newest-first)
      // so recentSets captures the 3 most recently logged sets in recency order.
      for (let i = workingSets.length - 1; i >= 0; i--) {
        const set = workingSets[i]!;
        const legs =
          Array.isArray(set.segments) && set.segments.length > 0
            ? set.segments
            : [{ weight: set.weight, reps: set.reps }];

        let setTopWeight = 0;
        let setTopReps = 0;
        let setTopE1RM = 0;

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
    result.set(id, {
      bestWeighted: entry.bestWeighted,
      bestReps: entry.bestReps,
      bestDuration: entry.bestDuration,
      recentSets: entry.recentSets,
      sessionCount: entry.sessionIds.size,
    });
  }
  return result;
}

function resolveInitialMuscle(raw: string | null): string {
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

// ============================================================================
// Card Component
// ============================================================================

interface ExerciseLibraryCardProps {
  item: CatalogItem;
  history?: ExerciseHistorySummary;
  onSelect: (item: CatalogItem) => void;
}

const ExerciseLibraryCard = memo<ExerciseLibraryCardProps>(({ item, history, onSelect }) => {
  const hasCamera = item.formCheckKind !== null;

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className="group flex flex-col justify-between gap-3 p-4 h-full text-start w-full active:scale-[0.98] motion-reduce:active:scale-100 transition-transform duration-150 [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:border-[var(--color-border-strong)] motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2"
      style={{
        background: 'var(--fs-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-xl)',
        boxShadow: 'var(--elevation-1)',
        cursor: 'pointer',
        touchAction: 'manipulation',
      }}
    >
      <div className="flex flex-col gap-2.5 w-full min-w-0">
        {/* Title row */}
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            <h2
              className="m-0 leading-snug"
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: 16,
                letterSpacing: '-0.015em',
                color: 'var(--fs-ink)',
              }}
            >
              {item.hebrewName}
            </h2>
            {item.englishName && (
              <p
                className="m-0 mt-0.5 truncate"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12.5,
                  color: 'var(--fs-muted)',
                }}
              >
                <bdi dir="ltr" lang="en">
                  {item.englishName}
                </bdi>
              </p>
            )}
          </div>
          <ChevronLeft
            size={18}
            aria-hidden="true"
            className="shrink-0 mt-0.5 ltr:rotate-180"
            style={{ color: 'var(--fs-muted)' }}
          />
        </div>

        {/* Metadata chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold"
            style={{
              background: 'var(--fs-surface-2)',
              color: 'var(--fs-ink)',
              fontFamily: 'var(--font-body)',
            }}
          >
            {item.primaryMuscleLabel}
          </span>

          {item.equipmentLabel && (
            <span
              className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium"
              style={{
                background: 'transparent',
                border: '1px solid var(--color-border)',
                color: 'var(--fs-muted)',
                fontFamily: 'var(--font-body)',
              }}
            >
              {item.equipmentLabel}
            </span>
          )}

          {hasCamera && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
              style={{
                background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 34%, transparent)',
                color: 'var(--fs-accent-text)',
                fontFamily: 'var(--font-body)',
              }}
            >
              <Camera size={12} strokeWidth={2.25} aria-hidden="true" />
              <span>בדיקת מצלמה</span>
            </span>
          )}
        </div>
      </div>

      {/* Personal best strip (shown only when user has logged this exercise) */}
      {history && (history.bestWeighted || history.bestReps || history.bestDuration) && (
        <div
          className="flex items-center justify-between gap-2 pt-2.5 w-full"
          style={{ borderTop: '1px solid var(--color-separator)' }}
        >
          <span
            className="inline-flex items-center gap-1.5 text-xs font-semibold"
            style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
          >
            <Trophy
              size={13}
              strokeWidth={2.2}
              aria-hidden="true"
              style={{ color: 'var(--fs-accent-text)' }}
            />
            <span>שיא אישי</span>
          </span>

          <span
            className="inline-flex items-center gap-1.5 text-xs font-bold"
            style={{ color: 'var(--fs-ink)', fontFamily: 'var(--font-body)' }}
          >
            {history.bestWeighted ? (
              <>
                <span dir="ltr" className="kinetic-number">
                  {formatWeight(history.bestWeighted.weight)}×{history.bestWeighted.reps}
                </span>
                <span style={{ color: 'var(--fs-muted)', fontWeight: 500 }}>ק״ג</span>
                {Math.round(history.bestWeighted.e1RM) > history.bestWeighted.weight && (
                  <>
                    <span aria-hidden="true" style={{ color: 'var(--fs-muted)' }}>
                      ·
                    </span>
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{ color: 'var(--fs-accent-text)' }}
                    >
                      1RM {Math.round(history.bestWeighted.e1RM)}
                    </span>
                  </>
                )}
              </>
            ) : history.bestReps ? (
              <>
                <span dir="ltr" className="kinetic-number">
                  {history.bestReps.reps}
                </span>
                <span style={{ color: 'var(--fs-muted)', fontWeight: 500 }}>חזרות</span>
              </>
            ) : history.bestDuration ? (
              <>
                <span dir="ltr" className="kinetic-number">
                  {history.bestDuration.duration}
                </span>
                <span style={{ color: 'var(--fs-muted)', fontWeight: 500 }}>שנ׳</span>
              </>
            ) : null}
          </span>
        </div>
      )}
    </button>
  );
});

ExerciseLibraryCard.displayName = 'ExerciseLibraryCard';

// ============================================================================
// Detail Sheet Body
// ============================================================================

interface ExerciseDetailContentProps {
  item: CatalogItem;
  history?: ExerciseHistorySummary;
  sessionsError: string | null;
  onRetrySessions: () => void;
}

function ExerciseDetailContent({
  item,
  history,
  sessionsError,
  onRetrySessions,
}: ExerciseDetailContentProps) {
  const [failedImages, setFailedImages] = useState<ReadonlySet<number>>(() => new Set());

  const visibleImages = useMemo(
    () =>
      item.images
        .slice(0, 2)
        .map((src, idx) => ({ src, idx }))
        .filter(({ idx }) => !failedImages.has(idx)),
    [item.images, failedImages]
  );

  const instructionSteps = useMemo(() => {
    const steps = splitInstructionSteps(item.raw.tutorialText);
    if (steps.length > 0) return steps;
    return item.raw.notes ? [item.raw.notes] : [];
  }, [item.raw.tutorialText, item.raw.notes]);

  const primaryMapMuscles = useMemo(() => resolvePrimaryMusclesForMap(item.raw), [item.raw]);
  const secondaryMuscles = item.raw.secondaryMuscles ?? [];

  const secondaryLabels = useMemo(() => {
    const seen = new Set<string>([item.primaryMuscleLabel]);
    const list: string[] = [];
    for (const m of secondaryMuscles) {
      const translated = translateMuscle(m);
      if (translated && translated !== 'אחר' && !seen.has(translated)) {
        seen.add(translated);
        list.push(translated);
      }
    }
    return list;
  }, [secondaryMuscles, item.primaryMuscleLabel]);

  const mechanicLabel = translateMechanic(item.raw.mechanic);
  const forceLabel = translateForce(item.raw.force);
  const levelLabel = translateLevel(item.raw.level);
  const restSeconds = item.raw.defaultRestTime;

  return (
    <div className="flex flex-col gap-5" dir="rtl">
      {/* Subtitle & concise classification bar */}
      <div className="flex flex-col gap-2.5">
        {item.englishName && (
          <p
            className="m-0 text-sm"
            style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
          >
            <bdi dir="ltr" lang="en">
              {item.englishName}
            </bdi>
          </p>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold"
            style={{ background: 'var(--fs-surface-2)', color: 'var(--fs-ink)' }}
          >
            {item.primaryMuscleLabel}
          </span>
          {item.equipmentLabel && (
            <span
              className="inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold"
              style={{
                background: 'var(--fs-surface-2)',
                color: 'var(--fs-ink)',
              }}
            >
              {item.equipmentLabel}
            </span>
          )}
          {mechanicLabel && (
            <span
              className="inline-flex items-center rounded-full px-3 py-1 text-xs font-medium"
              style={{
                border: '1px solid var(--color-border)',
                color: 'var(--fs-muted)',
              }}
            >
              {mechanicLabel}
            </span>
          )}
          {forceLabel && (
            <span
              className="inline-flex items-center rounded-full px-3 py-1 text-xs font-medium"
              style={{
                border: '1px solid var(--color-border)',
                color: 'var(--fs-muted)',
              }}
            >
              {forceLabel}
            </span>
          )}
          {levelLabel && (
            <span
              className="inline-flex items-center rounded-full px-3 py-1 text-xs font-medium"
              style={{
                border: '1px solid var(--color-border)',
                color: 'var(--fs-muted)',
              }}
            >
              {levelLabel}
            </span>
          )}
          {typeof restSeconds === 'number' && restSeconds > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium"
              style={{
                border: '1px solid var(--color-border)',
                color: 'var(--fs-muted)',
              }}
            >
              <Clock3 size={12} aria-hidden="true" />
              <span>
                מנוחה{' '}
                <span dir="ltr" className="kinetic-number">
                  {restSeconds}
                </span>{' '}
                שנ׳
              </span>
            </span>
          )}
        </div>

        {item.raw.notes && (
          <p
            className="m-0 text-sm leading-relaxed"
            style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
          >
            {item.raw.notes}
          </p>
        )}
      </div>

      {/* Visual How-To Guide: Live 60fps kinematic guide for camera-supported moves */}
      {item.formCheckKind !== null ? (
        <ExerciseFormGuide kind={item.formCheckKind} mode="full" surface="card" hideHeader />
      ) : (
        instructionSteps.length > 0 && (
          <section
            aria-label="הנחיות ביצוע"
            className="flex flex-col gap-3 p-4"
            style={{
              background: 'var(--fs-surface-2)',
              borderRadius: 'var(--radius-xl)',
            }}
          >
            <h3
              className="m-0 text-sm font-bold"
              style={{ color: 'var(--fs-ink)', fontFamily: 'var(--font-display)' }}
            >
              איך לבצע נכון
            </h3>
            <ol className="m-0 p-0 list-none flex flex-col gap-2.5">
              {instructionSteps.map((step, i) => (
                <li
                  key={`${i}-${step}`}
                  className="flex items-start gap-2.5 text-sm leading-relaxed"
                  style={{ color: 'var(--fs-ink)', fontFamily: 'var(--font-body)' }}
                >
                  <span
                    dir="ltr"
                    className="kinetic-number inline-flex items-center justify-center shrink-0 rounded-full text-xs font-bold mt-0.5"
                    aria-hidden="true"
                    style={{
                      width: 22,
                      height: 22,
                      background: 'var(--fs-surface)',
                      color: 'var(--fs-accent-text)',
                    }}
                  >
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </section>
        )
      )}

      {/* Progressive-enhancement demonstration photos (when mapped and loaded) */}
      {visibleImages.length > 0 && (
        <section aria-label="תמונות הדגמה" className="flex flex-col gap-2.5">
          <h3
            className="m-0 text-sm font-bold"
            style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-display)' }}
          >
            תמונות הדגמה
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            {visibleImages.map(({ src, idx }) => (
              <div
                key={src}
                className="overflow-hidden"
                style={{
                  borderRadius: 'var(--radius-lg)',
                  border: '1px solid var(--color-border)',
                  background: 'var(--fs-surface-2)',
                }}
              >
                <img
                  src={src}
                  alt={
                    idx === 0
                      ? `${item.hebrewName} — תנוחת התחלה`
                      : `${item.hebrewName} — תנוחת סיום`
                  }
                  loading="lazy"
                  onError={() => setFailedImages((prev) => new Set(prev).add(idx))}
                  className="block w-full object-cover"
                  style={{ aspectRatio: '850 / 567' }}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Muscle Map section */}
      <section
        aria-label="שרירים בעבודה"
        className="flex flex-col gap-3 p-4"
        style={{
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-xl)',
        }}
      >
        <h3
          className="m-0 text-sm font-bold"
          style={{ color: 'var(--fs-ink)', fontFamily: 'var(--font-display)' }}
        >
          שרירים בעבודה
        </h3>

        <MuscleMap primary={primaryMapMuscles} secondary={secondaryMuscles} />

        <div
          className="flex flex-col gap-1.5 pt-2"
          style={{ borderTop: '1px solid var(--color-separator)' }}
        >
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--fs-ink)' }}>
            <span
              aria-hidden="true"
              className="inline-block rounded-full shrink-0"
              style={{ width: 9, height: 9, background: 'var(--fs-accent)' }}
            />
            <span style={{ color: 'var(--fs-muted)', fontWeight: 600 }}>שריר עיקרי:</span>
            <span className="font-semibold">{item.primaryMuscleLabel}</span>
          </div>

          {secondaryLabels.length > 0 && (
            <div className="flex items-start gap-2 text-xs" style={{ color: 'var(--fs-ink)' }}>
              <span
                aria-hidden="true"
                className="inline-block rounded-full shrink-0 mt-1"
                style={{
                  width: 9,
                  height: 9,
                  background: 'color-mix(in srgb, var(--fs-accent) 42%, var(--fs-surface-2))',
                }}
              />
              <span style={{ color: 'var(--fs-muted)', fontWeight: 600 }}>שרירים משניים:</span>
              <span className="font-medium">{secondaryLabels.join(', ')}</span>
            </div>
          )}
        </div>
      </section>

      {/* Personal History & Stats */}
      <section aria-label="ההיסטוריה שלכם בתרגיל" className="flex flex-col gap-3">
        <h3
          className="m-0 text-sm font-bold"
          style={{ color: 'var(--fs-ink)', fontFamily: 'var(--font-display)' }}
        >
          ההיסטוריה שלכם בתרגיל
        </h3>

        {sessionsError && !history ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 p-3.5"
            style={{
              background: 'var(--color-error-muted)',
              borderRadius: 'var(--radius-lg)',
              color: 'var(--fs-ink)',
            }}
          >
            <span className="inline-flex items-center gap-2 text-sm">
              <AlertCircle
                size={16}
                aria-hidden="true"
                style={{ color: 'var(--color-error)', flexShrink: 0 }}
              />
              <span>לא הצלחנו לטעון את ההיסטוריה כרגע.</span>
            </span>
            <button
              type="button"
              onClick={onRetrySessions}
              className="shrink-0 px-3 text-xs font-semibold rounded-full active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
              style={{
                minHeight: 44,
                background: 'var(--fs-surface)',
                color: 'var(--fs-ink)',
                border: '1px solid var(--color-border)',
                cursor: 'pointer',
              }}
            >
              נסו שוב
            </button>
          </div>
        ) : history && (history.bestWeighted || history.bestReps || history.bestDuration) ? (
          <div className="flex flex-col gap-3">
            {/* Compact 2-column KPI strip */}
            <div className="grid grid-cols-2 gap-2.5">
              <div
                className="flex flex-col gap-1 p-3.5"
                style={{
                  background: 'var(--fs-surface-2)',
                  borderRadius: 'var(--radius-lg)',
                }}
              >
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: 'var(--fs-muted)' }}
                >
                  <Trophy size={13} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />
                  <span>שיא אישי</span>
                </span>
                <strong
                  className="text-lg font-bold leading-tight"
                  style={{ color: 'var(--fs-ink)', fontFamily: 'var(--font-display)' }}
                >
                  {history.bestWeighted ? (
                    <>
                      <span dir="ltr" className="kinetic-number">
                        {formatWeight(history.bestWeighted.weight)}×{history.bestWeighted.reps}
                      </span>{' '}
                      <span className="text-xs font-medium" style={{ color: 'var(--fs-muted)' }}>
                        ק״ג
                      </span>
                    </>
                  ) : history.bestReps ? (
                    <>
                      <span dir="ltr" className="kinetic-number">
                        {history.bestReps.reps}
                      </span>{' '}
                      <span className="text-xs font-medium" style={{ color: 'var(--fs-muted)' }}>
                        חזרות
                      </span>
                    </>
                  ) : history.bestDuration ? (
                    <>
                      <span dir="ltr" className="kinetic-number">
                        {history.bestDuration.duration}
                      </span>{' '}
                      <span className="text-xs font-medium" style={{ color: 'var(--fs-muted)' }}>
                        שנ׳
                      </span>
                    </>
                  ) : null}
                </strong>
              </div>

              <div
                className="flex flex-col gap-1 p-3.5"
                style={{
                  background: 'var(--fs-surface-2)',
                  borderRadius: 'var(--radius-lg)',
                }}
              >
                <span className="text-xs font-semibold" style={{ color: 'var(--fs-muted)' }}>
                  {history.bestWeighted ? 'משוער 1RM' : 'אימונים שבוצעו'}
                </span>
                <strong
                  className="text-lg font-bold leading-tight"
                  style={{ color: 'var(--fs-accent-text)', fontFamily: 'var(--font-display)' }}
                >
                  {history.bestWeighted ? (
                    <>
                      <span dir="ltr" className="kinetic-number">
                        {Math.round(history.bestWeighted.e1RM)}
                      </span>{' '}
                      <span className="text-xs font-medium" style={{ color: 'var(--fs-muted)' }}>
                        ק״ג
                      </span>
                    </>
                  ) : (
                    <span dir="ltr" className="kinetic-number">
                      {history.sessionCount}
                    </span>
                  )}
                </strong>
              </div>
            </div>

            {/* Last 3 logged sets */}
            {history.recentSets.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold" style={{ color: 'var(--fs-muted)' }}>
                  הסטים האחרונים
                </span>
                <ul className="m-0 p-0 list-none flex flex-col gap-1.5">
                  {history.recentSets.map((set, idx) => (
                    <li
                      key={`${set.date}-${set.weight}-${set.reps}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm"
                      style={{
                        background: 'var(--fs-surface)',
                        border: '1px solid var(--color-border)',
                        borderRadius: 'var(--radius-md)',
                      }}
                    >
                      <span style={{ color: 'var(--fs-muted)', fontSize: 13 }}>
                        {fmtDate(set.date) || set.date}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-bold" style={{ color: 'var(--fs-ink)' }}>
                          {set.weight > 0 && set.reps > 0 ? (
                            <>
                              <span dir="ltr" className="kinetic-number">
                                {formatWeight(set.weight)}×{set.reps}
                              </span>{' '}
                              <span
                                className="text-xs font-medium"
                                style={{ color: 'var(--fs-muted)' }}
                              >
                                ק״ג
                              </span>
                            </>
                          ) : set.reps > 0 ? (
                            <>
                              <span dir="ltr" className="kinetic-number">
                                {set.reps}
                              </span>{' '}
                              <span
                                className="text-xs font-medium"
                                style={{ color: 'var(--fs-muted)' }}
                              >
                                חזרות
                              </span>
                            </>
                          ) : (
                            <>
                              <span dir="ltr" className="kinetic-number">
                                {set.duration}
                              </span>{' '}
                              <span
                                className="text-xs font-medium"
                                style={{ color: 'var(--fs-muted)' }}
                              >
                                שנ׳
                              </span>
                            </>
                          )}
                        </span>
                        {set.rpe !== null && (
                          <span
                            dir="ltr"
                            className="kinetic-number rounded-full px-2 py-0.5 text-xs font-semibold"
                            style={{
                              background: 'var(--fs-surface-2)',
                              color: 'var(--fs-muted)',
                            }}
                          >
                            RPE {set.rpe}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <div
            className="flex items-center gap-3 p-4"
            style={{
              background: 'var(--fs-surface-2)',
              borderRadius: 'var(--radius-lg)',
            }}
          >
            <span
              aria-hidden="true"
              className="inline-flex items-center justify-center shrink-0 rounded-full"
              style={{
                width: 36,
                height: 36,
                background: 'var(--fs-surface)',
                color: 'var(--fs-accent-text)',
              }}
            >
              <Dumbbell size={18} strokeWidth={2} />
            </span>
            <p
              className="m-0 text-sm leading-relaxed"
              style={{ color: 'var(--fs-ink)', fontFamily: 'var(--font-body)' }}
            >
              עדיין לא ביצעתם את התרגיל הזה — בואו נתחיל!
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

// ============================================================================
// Main Page Component
// ============================================================================

export function ExercisesPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { sessions, error: sessionsError, refreshData } = useData();

  const searchInputId = useId();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [searchQuery, setSearchQuery] = useState<string>(() => searchParams.get('q') ?? '');
  const [selectedMuscle, setSelectedMuscle] = useState<string>(() =>
    resolveInitialMuscle(searchParams.get('muscle'))
  );
  const [selectedEquipment, setSelectedEquipment] = useState<string>('all');
  const [cameraOnly, setCameraOnly] = useState<boolean>(
    () => searchParams.get('camera') === '1' || searchParams.get('camera') === 'true'
  );
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [selectedExercise, setSelectedExercise] = useState<CatalogItem | null>(null);

  const historyById = useMemo(() => buildExerciseHistoryMap(sessions), [sessions]);

  const filteredExercises = useMemo(() => {
    const query = normalizeQuery(searchQuery);

    const matches = CATALOG_ITEMS.filter((item) => {
      if (cameraOnly && item.formCheckKind === null) return false;
      if (!matchesMuscleFilter(selectedMuscle, item.raw)) return false;
      if (selectedEquipment !== 'all' && item.equipmentKey !== selectedEquipment) return false;
      if (query && !item.searchableText.includes(query)) return false;
      return true;
    });

    return matches.sort((a, b) => {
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
  }, [searchQuery, selectedMuscle, selectedEquipment, cameraOnly]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    selectedMuscle !== 'all' ||
    selectedEquipment !== 'all' ||
    cameraOnly;

  const visibleExercises = useMemo(
    () => filteredExercises.slice(0, visibleCount),
    [filteredExercises, visibleCount]
  );

  const remainingCount = Math.max(0, filteredExercises.length - visibleExercises.length);

  const handleSearchChange = useCallback((value: string) => {
    setSearchQuery(value);
    setVisibleCount(PAGE_SIZE);
  }, []);

  const handleMuscleChange = useCallback((muscleKey: string) => {
    setSelectedMuscle(muscleKey);
    setVisibleCount(PAGE_SIZE);
  }, []);

  const handleEquipmentChange = useCallback((equipmentKey: string) => {
    setSelectedEquipment(equipmentKey);
    setVisibleCount(PAGE_SIZE);
  }, []);

  const handleToggleCameraOnly = useCallback(() => {
    setCameraOnly((prev) => !prev);
    setVisibleCount(PAGE_SIZE);
  }, []);

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedMuscle('all');
    setSelectedEquipment('all');
    setCameraOnly(false);
    setVisibleCount(PAGE_SIZE);
  }, []);

  const handleCloseSheet = useCallback(() => {
    setSelectedExercise(null);
  }, []);

  const handleOpenFormLab = useCallback(
    (item: CatalogItem) => {
      setSelectedExercise(null);
      navigate(`/form-lab?exercise=${encodeURIComponent(item.name)}`);
    },
    [navigate]
  );

  const handleStartWorkout = useCallback(
    (item: CatalogItem) => {
      setSelectedExercise(null);
      navigate('/workout', { state: { exerciseName: item.name } });
    },
    [navigate]
  );

  const handleBrowseMuscleTemplates = useCallback(
    (item: CatalogItem) => {
      setSelectedExercise(null);
      navigate(`/templates?muscle=${encodeURIComponent(item.coarseMuscleLabel)}`);
    },
    [navigate]
  );

  const selectedHistory = selectedExercise ? historyById.get(selectedExercise.id) : undefined;

  const sheetFooter = selectedExercise ? (
    <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
      {selectedExercise.formCheckKind !== null ? (
        <>
          <button
            type="button"
            onClick={() => handleOpenFormLab(selectedExercise)}
            className="start-workout-btn flex-1 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2"
            style={{ minHeight: 48, fontSize: 15.5, paddingBlock: 12, paddingInline: 18 }}
          >
            <Camera size={18} strokeWidth={2.2} aria-hidden="true" />
            <span>בדיקת טכניקה במצלמה</span>
          </button>
          <button
            type="button"
            onClick={() => handleStartWorkout(selectedExercise)}
            className="cta-secondary flex-1 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2"
            style={{ minHeight: 48, fontSize: 15, paddingBlock: 12, paddingInline: 18 }}
          >
            <Play size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>התחלת אימון עם התרגיל</span>
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => handleStartWorkout(selectedExercise)}
            className="start-workout-btn flex-1 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2"
            style={{ minHeight: 48, fontSize: 15.5, paddingBlock: 12, paddingInline: 18 }}
          >
            <Play size={17} strokeWidth={2.2} aria-hidden="true" />
            <span>התחלת אימון עם התרגיל</span>
          </button>
          <button
            type="button"
            onClick={() => handleBrowseMuscleTemplates(selectedExercise)}
            className="cta-secondary flex-1 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2"
            style={{ minHeight: 48, fontSize: 15, paddingBlock: 12, paddingInline: 18 }}
          >
            <Dumbbell size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>תבניות לשריר הזה</span>
          </button>
        </>
      )}
    </div>
  ) : undefined;

  return (
    <div className="min-h-screen min-h-[100dvh]" style={{ background: 'var(--fs-bg)' }} dir="rtl">
      <PageHeader
        title="ספריית תרגילים"
        eyebrow={
          hasActiveFilters ? (
            <>
              <span dir="ltr" className="kinetic-number">
                {filteredExercises.length}
              </span>{' '}
              מתוך{' '}
              <span dir="ltr" className="kinetic-number">
                {CATALOG_ITEMS.length}
              </span>{' '}
              תרגילים
            </>
          ) : (
            <>
              <span dir="ltr" className="kinetic-number">
                {CATALOG_ITEMS.length}
              </span>{' '}
              תרגילים ·{' '}
              <span dir="ltr" className="kinetic-number">
                {TOTAL_CAMERA_SUPPORTED}
              </span>{' '}
              נתמכים במצלמה
            </>
          )
        }
      />

      <div className="page-shell page-shell--wide page-stack" style={{ paddingTop: 14 }}>
        {/* Search & Quick Filter Toolbar */}
        <section aria-label="חיפוש וסינון תרגילים" className="flex flex-col gap-3">
          {/* Search field with visible accessible label above */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={searchInputId}
              className="text-xs font-semibold"
              style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
            >
              חיפוש תרגיל
            </label>
            <div className="relative w-full">
              <Search
                size={17}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  insetInlineStart: 14,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--fs-muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                ref={searchInputRef}
                id={searchInputId}
                type="search"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                dir="auto"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="חיפוש לפי שם, שריר או ציוד..."
                className="w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                style={{
                  minHeight: 46,
                  paddingInlineStart: 42,
                  paddingInlineEnd: searchQuery ? 48 : 14,
                  background: 'var(--fs-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-lg)',
                  color: 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 15,
                  boxShadow: 'var(--elevation-1)',
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    handleSearchChange('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="ניקוי החיפוש"
                  className="inline-flex items-center justify-center active:scale-[0.98] motion-reduce:active:scale-100 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                  style={{
                    position: 'absolute',
                    insetInlineEnd: 2,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: 44,
                    height: 44,
                    borderRadius: 'var(--radius-md)',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--fs-muted)',
                    cursor: 'pointer',
                  }}
                >
                  <X size={17} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Dedicated Camera-Supported Toggle + Active Results Summary */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleToggleCameraOnly}
              aria-pressed={cameraOnly}
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2"
              style={{
                minHeight: 44,
                paddingInline: 16,
                borderRadius: 'var(--radius-full)',
                fontFamily: 'var(--font-body)',
                fontSize: 13.5,
                fontWeight: 600,
                cursor: 'pointer',
                background: cameraOnly
                  ? 'var(--fs-accent)'
                  : 'color-mix(in srgb, var(--fs-accent) 11%, var(--fs-surface))',
                color: cameraOnly ? 'var(--color-ink-on-accent)' : 'var(--fs-accent-text)',
                border: cameraOnly
                  ? '1px solid var(--fs-accent)'
                  : '1px solid color-mix(in srgb, var(--fs-accent) 36%, transparent)',
              }}
            >
              <Camera size={16} strokeWidth={2.2} aria-hidden="true" />
              <span>נתמך במצלמה</span>
              <span
                dir="ltr"
                className="kinetic-number rounded-full px-2 py-0.5 text-xs font-bold"
                style={{
                  background: cameraOnly
                    ? 'color-mix(in srgb, var(--color-ink-on-accent) 16%, transparent)'
                    : 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))',
                }}
              >
                {TOTAL_CAMERA_SUPPORTED}
              </span>
            </button>

            <div className="flex items-center gap-2">
              <p
                role="status"
                aria-live="polite"
                className="m-0 text-xs font-semibold"
                style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
              >
                <span dir="ltr" className="kinetic-number">
                  {filteredExercises.length}
                </span>{' '}
                {filteredExercises.length === 1 ? 'תרגיל תואם' : 'תרגילים תואמים'}
              </p>

              {hasActiveFilters && filteredExercises.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                  style={{
                    minHeight: 44,
                    paddingInline: 12,
                    borderRadius: 'var(--radius-full)',
                    background: 'transparent',
                    border: '1px solid var(--color-border)',
                    color: 'var(--fs-link)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>איפוס סינון</span>
                </button>
              )}
            </div>
          </div>

          {/* Muscle Group Quick Filter Strip */}
          <div
            role="group"
            aria-label="סינון לפי קבוצת שריר"
            className="scroll-fade-end flex items-center gap-2 overflow-x-auto sm:flex-wrap no-scrollbar pb-0.5"
          >
            {MUSCLE_FILTER_CHIPS.map((chip) => {
              const isSelected = selectedMuscle === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => handleMuscleChange(chip.key)}
                  aria-pressed={isSelected}
                  className="shrink-0 inline-flex items-center justify-center whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                  style={{
                    minHeight: 44,
                    paddingInline: 16,
                    borderRadius: 'var(--radius-full)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 13.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: isSelected ? 'var(--nav-pill-bg)' : 'var(--fs-surface)',
                    color: isSelected ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                    border: isSelected ? '1px solid transparent' : '1px solid var(--color-border)',
                  }}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {/* Equipment Quick Filter Strip */}
          <div
            role="group"
            aria-label="סינון לפי ציוד"
            className="scroll-fade-end flex items-center gap-2 overflow-x-auto sm:flex-wrap no-scrollbar pb-0.5"
          >
            {EQUIPMENT_FILTER_CHIPS.map((chip) => {
              const isSelected = selectedEquipment === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => handleEquipmentChange(chip.key)}
                  aria-pressed={isSelected}
                  className="shrink-0 inline-flex items-center justify-center whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                  style={{
                    minHeight: 44,
                    paddingInline: 14,
                    borderRadius: 'var(--radius-full)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: isSelected ? 'var(--nav-pill-bg)' : 'var(--fs-surface-2)',
                    color: isSelected ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                    border: isSelected ? '1px solid transparent' : '1px solid var(--color-border)',
                  }}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Results Grid or Empty State */}
        {filteredExercises.length === 0 ? (
          <section
            role="status"
            aria-label="אין תוצאות"
            className="fs-surface-card flex flex-col items-center text-center py-10 px-5 gap-4"
          >
            <span
              aria-hidden="true"
              className="inline-flex items-center justify-center rounded-full"
              style={{
                width: 56,
                height: 56,
                background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface-2))',
                color: 'var(--fs-accent-text)',
              }}
            >
              <SearchX size={26} strokeWidth={1.9} />
            </span>

            <div className="flex flex-col gap-1.5 max-w-[34ch]">
              <h2
                className="m-0 text-lg font-semibold"
                style={{
                  fontFamily: 'var(--font-display)',
                  color: 'var(--fs-heading)',
                  lineHeight: 1.25,
                }}
              >
                לא נמצאו תרגילים מתאימים
              </h2>
              <p
                className="m-0 text-sm leading-relaxed"
                style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
              >
                נסו לשנות את מילת החיפוש או לאפס את הסינון כדי לראות את כל התרגילים בספרייה.
              </p>
            </div>

            <button
              type="button"
              onClick={handleResetFilters}
              className="start-workout-btn sm:!w-auto whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2"
              style={{ minHeight: 48, paddingInline: 24, fontSize: 15 }}
            >
              <RotateCcw size={16} strokeWidth={2.2} aria-hidden="true" />
              <span>איפוס סינון</span>
            </button>
          </section>
        ) : (
          <div className="flex flex-col gap-4">
            <div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
              aria-label="רשימת תרגילים"
            >
              {visibleExercises.map((item) => (
                <ExerciseLibraryCard
                  key={item.id}
                  item={item}
                  history={historyById.get(item.id)}
                  onSelect={setSelectedExercise}
                />
              ))}
            </div>

            {remainingCount > 0 && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  className="cta-secondary sm:!w-auto whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2"
                  style={{ minHeight: 48, paddingInline: 28, fontSize: 15 }}
                >
                  <span>
                    הצגת עוד (
                    <span dir="ltr" className="kinetic-number">
                      {remainingCount}
                    </span>{' '}
                    נוספים)
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Interactive Exercise Detail Sheet */}
      <Sheet
        isOpen={Boolean(selectedExercise)}
        onClose={handleCloseSheet}
        title={selectedExercise?.hebrewName ?? ''}
        desktopMode="dialog"
        desktopSize="lg"
        footer={sheetFooter}
      >
        {selectedExercise && (
          <ExerciseDetailContent
            key={selectedExercise.id}
            item={selectedExercise}
            history={selectedHistory}
            sessionsError={sessionsError}
            onRetrySessions={() => {
              void refreshData();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

export default ExercisesPage;
