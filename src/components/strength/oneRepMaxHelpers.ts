// ============================================================================
// oneRepMaxHelpers — pure input sanitization, formatting, stepping, and zone
// grouping helpers for OneRepMaxCalculatorSheet.
// ============================================================================

import {
  MAX_ESTIMATE_REPS,
  type RepMaxRow,
  type TrainingZoneId,
} from '../../utils/strengthStandards';
import { splitExerciseName } from '../workout/core/exerciseDisplayName';

export type RoundingStep = 0.5 | 2.5;

export const DEFAULT_WEIGHT_KG = 80;
export const DEFAULT_REPS = 5;
export const WEIGHT_STEP_KG = 2.5;
export const MAX_WEIGHT_KG = 600;
export const ROUNDING_STEPS: readonly RoundingStep[] = [0.5, 2.5] as const;

export const ZONE_ORDER: readonly TrainingZoneId[] = [
  'max_strength',
  'strength_hypertrophy',
  'hypertrophy',
  'endurance',
] as const;

export const ZONE_INDICATOR_COLOR: Record<TrainingZoneId, string> = {
  max_strength: 'var(--fs-accent)',
  strength_hypertrophy: 'var(--fs-accent)',
  hypertrophy: 'var(--fs-accent-2)',
  endurance: 'var(--fs-muted)',
};

export function sanitizeInitialWeight(value?: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.min(MAX_WEIGHT_KG, Math.round(value * 10) / 10)
    : DEFAULT_WEIGHT_KG;
}

export function sanitizeInitialReps(value?: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1
    ? Math.min(MAX_ESTIMATE_REPS, Math.floor(value))
    : DEFAULT_REPS;
}

export function formatKg(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function parsePositiveInput(raw: string): number {
  if (raw.trim() === '') return 0;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function stepWeightInput(prev: string, delta: number): string {
  const current = parsePositiveInput(prev);
  const next = Math.min(MAX_WEIGHT_KG, Math.max(0, Math.round((current + delta) * 10) / 10));
  return formatKg(next);
}

export function stepRepsInput(prev: string, delta: number): string {
  const current = Math.floor(parsePositiveInput(prev));
  const base = current < 1 ? 1 : current;
  const next = Math.min(MAX_ESTIMATE_REPS, Math.max(1, base + delta));
  return String(next);
}

export function groupRowsByZone(rows: readonly RepMaxRow[]): Map<TrainingZoneId, RepMaxRow[]> {
  const grouped = new Map<TrainingZoneId, RepMaxRow[]>();
  for (const zone of ZONE_ORDER) {
    grouped.set(zone, []);
  }
  for (const row of rows) {
    grouped.get(row.zone)?.push(row);
  }
  return grouped;
}

export function formatHeroTitle(exerciseName?: string): string {
  if (!exerciseName?.trim()) return '1RM משוער';
  return `1RM משוער · ${splitExerciseName(exerciseName).primary}`;
}
