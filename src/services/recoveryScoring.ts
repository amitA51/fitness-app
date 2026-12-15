/**
 * Pure recovery scoring model and body-area constants.
 * Extracted from bodyStatsService.ts so readiness/scoring consumers need no DB imports.
 */

export interface RecoveryLog {
  id: string;
  date: string; // YYYY-MM-DD
  createdAt: string; // ISO timestamp
  /** Bumped on every edit so last-writer-wins doesn't collapse to createdAt. */
  updatedAt?: string;

  // Sleep
  sleepHours: number;
  sleepQuality: 1 | 2 | 3 | 4 | 5; // 1=terrible, 5=great

  // Body
  sorenessLevel: 1 | 2 | 3 | 4 | 5; // 1=very sore, 5=fresh
  energyLevel: 1 | 2 | 3 | 4 | 5; // 1=exhausted, 5=energized
  stressLevel: 1 | 2 | 3 | 4 | 5; // 1=very stressed, 5=calm

  // Tightness
  tightAreas: string[]; // body part names

  // Optional
  notes?: string;
  sessionId?: string; // reference to workout session

  // Computed
  overallScore?: number; // 0-100, computed from components
}

export interface RecoveryScore {
  overall: number; // 0-100
  sleep: number; // 0-100
  soreness: number; // 0-100
  energy: number; // 0-100
  stress: number; // 0-100
  label: 'poor' | 'fair' | 'good' | 'excellent';
}

// Legacy alias for backwards compatibility
export type LegacyRecoveryScore = RecoveryScore & {
  score: number;
  sleepScore: number;
  sorenessScore: number;
  energyScore: number;
  stressScore: number;
};

function mapSleepHoursToScore(hours: number): number {
  // Clamp to a sane window so garbage/typo input (e.g. 80h, negative from synced
  // data) can't silently produce a perfect or inverted sub-score (RN-4/RN-5).
  const h = Math.min(16, Math.max(0, Number.isFinite(hours) ? hours : 0));
  // Intentional floor of 20 (not 0): this is a sleep-QUALITY curve, where even
  // a short night leaves some baseline recovery. The composite can still reach
  // the 'poor' band because the Likert components (soreness/energy/stress) zero out.
  if (h <= 5) return 20;
  if (h <= 6) return 20 + (h - 5) * 20;
  if (h <= 7) return 40 + (h - 6) * 20;
  if (h <= 8) return 60 + (h - 7) * 20;
  if (h <= 9) return 80 + (h - 8) * 20;
  return 100;
}

function getScoreLabel(score: number): RecoveryScore['label'] {
  if (score <= 25) return 'poor';
  if (score <= 50) return 'fair';
  if (score <= 75) return 'good';
  return 'excellent';
}

function getScoreColor(overall: number): string {
  if (overall <= 25) return 'var(--color-error-fg)';
  if (overall <= 50) return 'var(--fs-warn)';
  if (overall <= 75) return 'var(--fs-muted)';
  return 'var(--fs-accent-text)';
}

export function calculateRecoveryScore(log: RecoveryLog): RecoveryScore {
  // Likert 1-5 inputs map to a TRUE 0-100 scale ((level-1)/4*100) so the worst
  // day can actually reach the 'poor' band. Previously level*20 floored every
  // component at 20, so 'overall' never dropped below ~15 even though the
  // poor/fair/good/excellent labels were calibrated for a full 0-100 range (RN-1).
  // Inputs are clamped so out-of-range synced data can't push a component past
  // 100 or below 0 (RN-4).
  const clampLevel = (n: number): number => Math.min(5, Math.max(1, Number.isFinite(n) ? n : 1));
  const levelToScore = (level: number): number => ((clampLevel(level) - 1) / 4) * 100;

  const rawSleepScore = mapSleepHoursToScore(log.sleepHours);
  // Weighted additive sleep score (60% duration + 40% quality) so a neutral day
  // (6–7h + 3/5 quality) scores ~48–56 instead of plunging below RECOVERY_BANDS.LOW
  // (45) and triggering false deloads.
  const sleep = Math.round(rawSleepScore * 0.6 + levelToScore(log.sleepQuality) * 0.4);
  const soreness = levelToScore(log.sorenessLevel);
  const energy = levelToScore(log.energyLevel);
  const stress = levelToScore(log.stressLevel);

  const overall = Math.round(sleep * 0.3 + soreness * 0.25 + energy * 0.25 + stress * 0.2);

  return {
    overall,
    sleep,
    soreness,
    energy,
    stress,
    label: getScoreLabel(overall),
  };
}

// Backwards compatibility: returns score with color property
export function getLegacyRecoveryScore(log: RecoveryLog): {
  score: number;
  sleepScore: number;
  sorenessScore: number;
  energyScore: number;
  stressScore: number;
  label: string;
  color: string;
} {
  const result = calculateRecoveryScore(log);
  const labelMap: Record<RecoveryScore['label'], string> = {
    poor: 'גרועה',
    fair: 'חלשה',
    good: 'בינונית',
    excellent: 'טובה',
  };
  return {
    score: result.overall,
    sleepScore: result.sleep,
    sorenessScore: result.soreness,
    energyScore: result.energy,
    stressScore: result.stress,
    label: labelMap[result.label],
    color: getScoreColor(result.overall),
  };
}

export const BODY_AREAS: string[] = [
  'צוואר',
  'כתפיים',
  'גב עליון',
  'גב תחתון',
  'חזה',
  'ביצפס',
  'טריצפס',
  'אמות',
  'בטן',
  'מפרקי ירך',
  'שרירי ארבע ראשי',
  'ירך אחורית',
  'תאומים',
  'אכילס',
];

// Alias for backwards compatibility
export const TIGHTNESS_AREAS = BODY_AREAS;
