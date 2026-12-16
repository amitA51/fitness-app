// ============================================================================
// Active Workout Draft Reader — Zero-network, zero-reducer localStorage reader
// Keeps the Dashboard bundle lean (never imports WorkoutProvider / immer).
// ============================================================================

export const ACTIVE_WORKOUT_DRAFT_KEY = 'active_workout_v3_state';
export const WORKOUT_LIFECYCLE_EVENT = 'sparkos:workout-lifecycle';

const MAX_DISPLAY_ELAPSED_MS = 24 * 60 * 60 * 1000;
const FUTURE_SKEW_TOLERANCE_MS = 60 * 1000;

export interface ActiveWorkoutDraftSummary {
  workoutName: string;
  exerciseCount: number;
  completedSets: number;
  totalSets: number;
  startedAt: number | null;
  elapsedMinutes: number | null;
  templateId: string | null;
}

interface RawDraftSet {
  isCompleted?: unknown;
  completedAt?: unknown;
}

interface RawDraftExercise {
  sets?: unknown;
}

interface RawWorkoutDraft {
  finalized?: unknown;
  _completed?: unknown;
  exercises?: unknown;
  name?: unknown;
  title?: unknown;
  startTime?: unknown;
  startTimestamp?: unknown;
  totalPausedTime?: unknown;
  isPaused?: unknown;
  lastPauseTimestamp?: unknown;
  templateId?: unknown;
}

function parseTimestamp(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function isSetCompleted(set: RawDraftSet): boolean {
  if (set.isCompleted === true) return true;
  const completedAt = set.completedAt;
  if (completedAt === null || completedAt === undefined || completedAt === false) return false;
  if (typeof completedAt === 'string') return completedAt.trim().length > 0;
  if (typeof completedAt === 'number') return Number.isFinite(completedAt) && completedAt > 0;
  return Boolean(completedAt);
}

function computeElapsedMinutes(
  parsed: RawWorkoutDraft,
  startedAt: number | null,
  now: number
): number | null {
  if (startedAt === null) return null;
  if (startedAt > now + FUTURE_SKEW_TOLERANCE_MS) return null;

  const refTime =
    parsed.isPaused === true &&
    typeof parsed.lastPauseTimestamp === 'number' &&
    Number.isFinite(parsed.lastPauseTimestamp) &&
    parsed.lastPauseTimestamp >= startedAt
      ? parsed.lastPauseTimestamp
      : now;

  const pausedMs =
    typeof parsed.totalPausedTime === 'number' &&
    Number.isFinite(parsed.totalPausedTime) &&
    parsed.totalPausedTime > 0
      ? parsed.totalPausedTime
      : 0;

  const elapsedMs = Math.max(0, refTime - startedAt - pausedMs);
  if (elapsedMs > MAX_DISPLAY_ELAPSED_MS) return null;

  return Math.floor(elapsedMs / 60_000);
}

/**
 * Synchronously parse a raw JSON draft string from `active_workout_v3_state`.
 * Pure helper exported for direct unit testing.
 */
export function parseActiveWorkoutDraft(
  raw: string | null,
  now: number = Date.now()
): ActiveWorkoutDraftSummary | null {
  if (!raw) return null;

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!parsedUnknown || typeof parsedUnknown !== 'object' || Array.isArray(parsedUnknown)) {
    return null;
  }

  const parsed = parsedUnknown as RawWorkoutDraft;
  if (parsed.finalized === true || parsed._completed === true) {
    return null;
  }
  if (!Array.isArray(parsed.exercises) || parsed.exercises.length === 0) {
    return null;
  }

  const rawName =
    typeof parsed.name === 'string' && parsed.name.trim().length > 0
      ? parsed.name.trim()
      : typeof parsed.title === 'string' && parsed.title.trim().length > 0
        ? parsed.title.trim()
        : 'אימון פעיל';

  let completedSets = 0;
  let totalSets = 0;

  for (const entry of parsed.exercises) {
    if (!entry || typeof entry !== 'object') continue;
    const sets = (entry as RawDraftExercise).sets;
    if (!Array.isArray(sets)) continue;
    for (const rawSet of sets) {
      if (!rawSet || typeof rawSet !== 'object') continue;
      totalSets += 1;
      if (isSetCompleted(rawSet as RawDraftSet)) {
        completedSets += 1;
      }
    }
  }

  const startedAt = parseTimestamp(parsed.startTime) ?? parseTimestamp(parsed.startTimestamp);
  const elapsedMinutes = computeElapsedMinutes(parsed, startedAt, now);

  const templateId =
    typeof parsed.templateId === 'string' && parsed.templateId.trim().length > 0
      ? parsed.templateId.trim()
      : null;

  return {
    workoutName: rawName,
    exerciseCount: parsed.exercises.length,
    completedSets,
    totalSets,
    startedAt,
    elapsedMinutes,
    templateId,
  };
}

/**
 * Synchronously read the active workout draft from `localStorage`.
 * Returns `null` when storage is unavailable, empty, invalid, or finalized.
 */
export function readActiveWorkoutDraft(now: number = Date.now()): ActiveWorkoutDraftSummary | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return parseActiveWorkoutDraft(localStorage.getItem(ACTIVE_WORKOUT_DRAFT_KEY), now);
  } catch {
    return null;
  }
}

/**
 * Subscribe to cross-tab `storage` updates and in-tab `sparkos:workout-lifecycle`
 * events so the resume banner updates immediately when a workout starts, saves,
 * or resets.
 */
export function subscribeActiveWorkoutDraft(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === ACTIVE_WORKOUT_DRAFT_KEY) {
      onChange();
    }
  };

  window.addEventListener('storage', onStorage);
  window.addEventListener(WORKOUT_LIFECYCLE_EVENT, onChange);

  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(WORKOUT_LIFECYCLE_EVENT, onChange);
  };
}
