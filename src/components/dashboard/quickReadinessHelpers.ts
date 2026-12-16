import type { RecoveryLog } from '../../services/recoveryScoring';
import { toLocalDateStr } from '../../utils/dateUtils';

export type ReadinessRating = 1 | 2 | 3 | 4 | 5;

export const SLEEP_PRESETS: readonly number[] = [5.5, 6.5, 7.5, 8.5];
export const SLEEP_MIN = 4;
export const SLEEP_MAX = 12;
export const SLEEP_STEP = 0.5;
export const RATINGS: readonly ReadinessRating[] = [1, 2, 3, 4, 5];

export const ENERGY_LABELS: readonly string[] = ['מותש', 'נמוכה', 'בינונית', 'טובה', 'גבוהה'];
export const SORENESS_LABELS: readonly string[] = ['כואב מאוד', 'תפוס', 'בסדר', 'טובה', 'רענן'];
export const STRESS_LABELS: readonly string[] = ['לחץ גבוה', 'לחוץ', 'מאוזן', 'רגוע', 'רגוע מאוד'];

export interface QuickReadinessDraft {
  sleepHours: number;
  energyLevel: ReadinessRating;
  sorenessLevel: ReadinessRating;
  stressLevel: ReadinessRating;
}

/**
 * Derive a realistic 1–5 sleep-quality rating from duration so the quick
 * check-in stays under 3 seconds while matching `calculateRecoveryScore`.
 */
export function deriveSleepQuality(sleepHours: number): ReadinessRating {
  if (sleepHours <= 5) return 1;
  if (sleepHours <= 6) return 2;
  if (sleepHours <= 7) return 3;
  if (sleepHours <= 8) return 4;
  return 5;
}

export function clampSleepHours(value: number): number {
  const snapped = Math.round(value * 2) / 2;
  return Math.min(SLEEP_MAX, Math.max(SLEEP_MIN, snapped));
}

export function createInitialDraft(
  initialLog: RecoveryLog | null | undefined
): QuickReadinessDraft {
  if (!initialLog) {
    return {
      sleepHours: 7.5,
      energyLevel: 3,
      sorenessLevel: 3,
      stressLevel: 3,
    };
  }
  return {
    sleepHours: clampSleepHours(initialLog.sleepHours || 7.5),
    energyLevel: initialLog.energyLevel,
    sorenessLevel: initialLog.sorenessLevel,
    stressLevel: initialLog.stressLevel,
  };
}

export function buildPreviewLog(
  draft: QuickReadinessDraft,
  initialLog: RecoveryLog | null | undefined
): RecoveryLog {
  const sleepQuality =
    initialLog && initialLog.sleepHours === draft.sleepHours
      ? initialLog.sleepQuality
      : deriveSleepQuality(draft.sleepHours);
  return {
    id: initialLog?.id ?? 'preview',
    date: initialLog?.date ?? toLocalDateStr(new Date()),
    createdAt: initialLog?.createdAt ?? '',
    sleepHours: draft.sleepHours,
    sleepQuality,
    sorenessLevel: draft.sorenessLevel,
    energyLevel: draft.energyLevel,
    stressLevel: draft.stressLevel,
    tightAreas: initialLog?.tightAreas ?? [],
  };
}
