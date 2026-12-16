// ============================================================================
// programDaySummary — pure volume & estimated duration helper for ProgramDayCard
// ============================================================================

import type { BbtExercise } from '../../services/programCatalogService';

export interface ProgramDayVolumeSummary {
  readonly exerciseCount: number;
  readonly totalSets: number;
  readonly estimatedMinutes: number;
}

/**
 * Compute working-set volume and a crisp 5-minute rounded duration estimate
 * (~2.5 min per working set + ~1.5 min setup/transition per exercise).
 */
export function summarizeProgramDayVolume(
  exercises: readonly Pick<BbtExercise, 'workingSets'>[]
): ProgramDayVolumeSummary {
  const exerciseCount = exercises.length;
  const totalSets = exercises.reduce(
    (sum, ex) => sum + (Number.isFinite(ex.workingSets) ? Math.max(0, ex.workingSets) : 0),
    0
  );
  const rawMinutes = totalSets * 2.5 + exerciseCount * 1.5;
  const estimatedMinutes =
    exerciseCount > 0 && totalSets > 0 ? Math.max(5, Math.round(rawMinutes / 5) * 5) : 0;

  return { exerciseCount, totalSets, estimatedMinutes };
}
