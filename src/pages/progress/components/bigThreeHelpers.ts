import type { WorkoutSession } from '../../../types';
import type { BigThreeLift, StrengthTier } from '../../../utils/strengthStandards';
import type { Zone } from '../../../utils/zoneColor';
import { STRENGTH_STATUS_ZONE, buildExerciseProgress } from '../progressMetrics';

export interface BigThreeEntry {
  lift: BigThreeLift;
  name: string;
  short: string;
  currentE1RM: number;
  latestTopWeight: number;
  latestTopReps: number;
  delta: number;
  /** True below the trend minimum — the number exists but has no trend yet. */
  isNew: boolean;
  statusZone: Zone;
  sessionCount: number;
}

export interface CalculatorPrefill {
  weight?: number;
  reps?: number;
  exerciseName?: string;
}

/** Canonical aliases (case-insensitive substrings) for each of the big lifts. */
const BIG_THREE_ALIASES: Array<{ lift: BigThreeLift; short: string; pattern: RegExp }> = [
  { lift: 'squat', short: 'סקוואט', pattern: /squat|סקוואט/i },
  { lift: 'bench', short: 'לחיצת חזה', pattern: /bench press|לחיצת חזה|בנץ|בנך/i },
  { lift: 'deadlift', short: 'דדליפט', pattern: /deadlift|דדליפט/i },
];

function matchBigThree(rawName: string): { lift: BigThreeLift; short: string } | null {
  for (const alias of BIG_THREE_ALIASES) {
    if (alias.pattern.test(rawName)) {
      return { lift: alias.lift, short: alias.short };
    }
  }
  return null;
}

export function buildBigThreeEntries(sessions: WorkoutSession[]): BigThreeEntry[] {
  const progress = buildExerciseProgress(sessions);
  const found = new Map<BigThreeLift, BigThreeEntry>();

  for (const p of progress) {
    if (p.sessionCount === 0) continue;
    const matched = matchBigThree(p.exerciseName);
    if (!matched) continue;
    const prev = found.get(matched.lift);
    if (
      !prev ||
      p.sessionCount > prev.sessionCount ||
      (p.sessionCount === prev.sessionCount && p.currentE1RM > prev.currentE1RM)
    ) {
      found.set(matched.lift, {
        lift: matched.lift,
        name: p.exerciseName,
        short: matched.short,
        currentE1RM: p.currentE1RM,
        latestTopWeight: p.latestTopWeight,
        latestTopReps: p.latestTopReps,
        delta: p.deltaE1RM,
        isNew: p.status === 'new',
        statusZone: STRENGTH_STATUS_ZONE[p.status],
        sessionCount: p.sessionCount,
      });
    }
  }

  const ordered: BigThreeEntry[] = [];
  for (const alias of BIG_THREE_ALIASES) {
    const entry = found.get(alias.lift);
    if (entry) ordered.push(entry);
  }
  return ordered;
}

export function formatRatio(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

export function formatKg(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** Brand-only tier bar fill: deep brand teal for early tiers, vibrant brand mint for intermediate+. */
export function tierBarFill(tier: StrengthTier): string {
  return tier === 'beginner' || tier === 'novice' ? 'var(--fs-accent-2)' : 'var(--fs-accent)';
}

/** Text-safe tier color clearing WCAG AA in Fresh Steel light, Obsidian dark, and High Contrast. */
export function tierTextColor(tier: StrengthTier): string {
  return tier === 'beginner' || tier === 'novice' ? 'var(--fs-link)' : 'var(--fs-accent-text)';
}

/** Text-safe zone color clearing WCAG AA in Fresh Steel light, Obsidian dark, and High Contrast. */
export function zoneTextColor(zone: Zone): string {
  if (zone === 'good') return 'var(--fs-accent-text)';
  if (zone === 'attention') return 'var(--atmo-strength-text)';
  return 'var(--fs-muted)';
}
