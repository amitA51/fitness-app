// ============================================================================
// COACH PLATFORM — session working-set RPE extraction (pure)
// ============================================================================
// Single source of truth shared by coachApiReaders (roster activity reads) and
// coachAnalyticsActivity (fatigue triage). Kept leaf-level so tests mocking
// coachApi never disrupt analytics fatigue math.

/**
 * Compute mean RPE across completed, non-warmup, non-skipped working sets in a
 * raw `workout_sessions.exercises` JSONB payload. Pure; returns null when no
 * working sets recorded a valid RPE.
 */
export function extractSessionAvgRpe(exercises: unknown): number | null {
  if (!Array.isArray(exercises)) return null;
  let sum = 0;
  let count = 0;
  for (const ex of exercises) {
    if (!ex || typeof ex !== 'object') continue;
    const sets = (ex as { sets?: unknown }).sets;
    if (!Array.isArray(sets)) continue;
    for (const set of sets) {
      if (!set || typeof set !== 'object') continue;
      const s = set as {
        rpe?: unknown;
        isWarmup?: unknown;
        isCompleted?: unknown;
        skipped?: unknown;
      };
      if (s.isWarmup === true || s.isCompleted === false || s.skipped === true) continue;
      if (typeof s.rpe === 'number' && Number.isFinite(s.rpe) && s.rpe > 0) {
        sum += s.rpe;
        count += 1;
      }
    }
  }
  return count > 0 ? sum / count : null;
}
