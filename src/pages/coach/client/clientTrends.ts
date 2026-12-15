// ============================================================================
// CLIENT 360 — pure trend transforms (Fresh Steel / Obsidian)
// ============================================================================

import type { GlowAreaPoint } from '../../../components/charts/GlowAreaChart';
import type { BodyMeasurement } from '../../../services/supabaseSyncMappers';
import type { BodyWeightEntry } from '../../../types';

/** Max points kept in the weight trend series (a focused recent window). */
const WEIGHT_TREND_LIMIT = 30;

/** Hebrew labels for the body-measurement fields (mirrors the trainee Body tab). */
const MEASUREMENT_LABELS: Record<string, string> = {
  chest: 'חזה',
  waist: 'מותניים',
  hips: 'אגן',
  biceps: 'זרוע',
  arms: 'זרועות',
  thighs: 'ירכיים',
  thigh: 'ירך',
  neck: 'צוואר',
  shoulders: 'כתפיים',
};

const KNOWN_ORDER = Object.keys(MEASUREMENT_LABELS);
const KNOWN_SET = new Set(KNOWN_ORDER);

/** Short DD/MM date label for chart axes (LTR-safe, no year to save width). */
function shortDateLabel(iso: string): string {
  const datePart = iso.includes('T') ? iso.slice(0, 10) : iso;
  const [, m, d] = datePart.split('-');
  if (m && d) return `${d}/${m}`;
  return datePart;
}

export function weightTrendPoints(weights: readonly BodyWeightEntry[]): GlowAreaPoint[] {
  const valid: BodyWeightEntry[] = [];
  for (const w of weights) {
    if (Number.isFinite(w.weight)) valid.push(w);
  }
  valid.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const recent = valid.slice(-WEIGHT_TREND_LIMIT);
  return recent.map((w) => ({ x: shortDateLabel(w.date), y: w.weight }));
}

export interface MeasurementDelta {
  key: string;
  labelHe: string;
  current: number;
  previous: number | null;
  delta: number | null;
  history: number[];
}

function isLowerBetter(key: string): boolean {
  return key === 'waist' || key === 'hips';
}

function fieldValue(m: BodyMeasurement, key: string): number | null {
  const v = m.measurements?.[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function measurementDeltas(measurements: readonly BodyMeasurement[]): MeasurementDelta[] {
  if (measurements.length === 0) return [];

  const asc = [...measurements].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );
  const latest = asc[asc.length - 1];
  if (!latest) return [];

  const latestKeySet = new Set<string>();
  const extraKeys: string[] = [];
  for (const k of Object.keys(latest.measurements ?? {})) {
    if (fieldValue(latest, k) === null) continue;
    latestKeySet.add(k);
    if (!KNOWN_SET.has(k)) extraKeys.push(k);
  }
  extraKeys.sort();

  const orderedKeys: string[] = [];
  for (const k of KNOWN_ORDER) {
    if (latestKeySet.has(k)) orderedKeys.push(k);
  }
  for (const k of extraKeys) orderedKeys.push(k);

  return orderedKeys.map((key) => {
    const history: number[] = [];
    for (const m of asc) {
      const val = fieldValue(m, key);
      if (val !== null) history.push(val);
    }
    const current = fieldValue(latest, key) as number;
    const previous = history.length > 1 ? (history[history.length - 2] as number) : null;
    const delta = previous !== null ? +(current - previous).toFixed(1) : null;
    return {
      key,
      labelHe: MEASUREMENT_LABELS[key] ?? key,
      current,
      previous,
      delta,
      history,
    };
  });
}

export function isImprovement(key: string, delta: number): boolean {
  return isLowerBetter(key) ? delta < 0 : delta > 0;
}

const VOLUME_WEEK_LABELS = ['לפני 3ש׳', 'לפני 2ש׳', 'שבוע שעבר', 'השבוע'];

export function volumeTrendPoints(volumeByWeek: readonly number[]): GlowAreaPoint[] {
  const n = volumeByWeek.length;
  return volumeByWeek.map((value, i) => {
    let label: string;
    if (n === VOLUME_WEEK_LABELS.length) {
      label = VOLUME_WEEK_LABELS[i] as string;
    } else {
      const fromEnd = n - 1 - i;
      label = fromEnd === 0 ? 'השבוע' : `לפני ${fromEnd}ש׳`;
    }
    return { x: label, y: Math.round(value) };
  });
}

export function trendRangeLabel(points: readonly GlowAreaPoint[], unit: string): string | null {
  const first = points[0];
  if (!first) return null;
  let min = first.y;
  let max = first.y;
  for (let i = 1; i < points.length; i++) {
    const y = points[i]!.y;
    if (y < min) min = y;
    if (y > max) max = y;
  }
  const fmt = (n: number) => n.toLocaleString('he-IL', { maximumFractionDigits: 1 });
  if (min === max) return `${fmt(min)} ${unit}`;
  return `בין ${fmt(min)} ל־${fmt(max)} ${unit}`;
}
