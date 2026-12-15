// ============================================================================
// CLIENT PROGRESS REPORT — pure metric helpers (Fresh Steel / Obsidian)
// ============================================================================

import { type CardioPeriodTotal, summarizeCardio } from '../../../services/coach/coachAnalytics';
import type { NutritionLog, PersonalRecordRow } from '../../../services/supabaseSyncMappers';
import type { BodyWeightEntry, CardioActivity, WorkoutSession } from '../../../types';
import type { Assignment } from '../../../types/coach';
import { CARDIO_DISCIPLINE_LABELS, type CardioDiscipline } from '../../../utils/cardio/activities';
import { type ValueWithUnit, cardioDistance, formatClock } from '../../../utils/cardio/format';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';

export const REPORT_RANGE_OPTIONS = [30, 60, 90] as const;
export type ReportDays = (typeof REPORT_RANGE_OPTIONS)[number];

export interface ReportRange {
  from: string;
  to: string;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

export function toLocalDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function buildReportRange(days = 30, now: Date = new Date()): ReportRange {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  return { from: toLocalDateKey(from), to: toLocalDateKey(now) };
}

export function isInRange(date: string | null | undefined, range: ReportRange): boolean {
  if (!date) return false;
  const key = date.slice(0, 10);
  return key >= range.from && key <= range.to;
}

export interface TrainingSummary {
  sessionCount: number;
  totalVolume: number;
}

export function computeTrainingSummary(
  sessions: readonly WorkoutSession[],
  range: ReportRange
): TrainingSummary {
  let sessionCount = 0;
  let totalVolume = 0;
  for (const s of sessions) {
    if (!isInRange(s.date || s.startTime, range)) continue;
    sessionCount += 1;
    totalVolume += Number.isFinite(s.totalVolume) ? s.totalVolume : 0;
  }
  return { sessionCount, totalVolume };
}

export function computeCardioSummary(
  sessions: readonly WorkoutSession[],
  range: ReportRange
): CardioPeriodTotal[] {
  return summarizeCardio(sessions, (e) => isInRange(e.date, range));
}

interface DisciplineCopy {
  unitOf: CardioActivity;
  noun: { one: string; many: string; oneWord: string };
}

const DISCIPLINE_COPY: Record<CardioDiscipline, DisciplineCopy> = {
  running: { unitOf: 'run', noun: { one: 'ריצה', many: 'ריצות', oneWord: 'אחת' } },
  walking: { unitOf: 'walk', noun: { one: 'הליכה', many: 'הליכות', oneWord: 'אחת' } },
  cycling: { unitOf: 'cycle', noun: { one: 'רכיבה', many: 'רכיבות', oneWord: 'אחת' } },
  rowing: { unitOf: 'row', noun: HE_NOUNS.workout },
  swimming: { unitOf: 'swim', noun: HE_NOUNS.workout },
  other: { unitOf: 'other', noun: HE_NOUNS.workout },
};

export interface CardioTotalParts {
  label: string;
  distance: ValueWithUnit | null;
  countText: string;
  clock: string | null;
}

export function cardioTotalParts(total: CardioPeriodTotal): CardioTotalParts {
  const copy = DISCIPLINE_COPY[total.discipline];
  const counted = pluralizeHe(total.count, copy.noun);
  return {
    label: CARDIO_DISCIPLINE_LABELS[total.discipline],
    distance: cardioDistance(copy.unitOf, total.distanceKm),
    countText: total.count === 1 ? `ב${counted}` : `ב־${counted}`,
    clock: total.durationSec > 0 ? formatClock(total.durationSec) : null,
  };
}

export function cardioTotalText(total: CardioPeriodTotal): string {
  const p = cardioTotalParts(total);
  const lead = p.distance ? `${p.distance.value} ${p.distance.unit}` : (p.clock ?? '');
  const time = p.distance && p.clock ? ` · ${p.clock}` : '';
  return `${p.label}: ${lead} ${p.countText}${time}`;
}

export interface WeightTrend {
  startWeight: number;
  endWeight: number;
  delta: number;
  values: number[];
}

export function computeWeightTrend(
  weights: readonly BodyWeightEntry[],
  range: ReportRange
): WeightTrend | null {
  const inRange: BodyWeightEntry[] = [];
  for (const w of weights) {
    if (isInRange(w.date, range) && Number.isFinite(w.weight)) inRange.push(w);
  }
  inRange.sort((a, b) => a.date.slice(0, 10).localeCompare(b.date.slice(0, 10)));
  const first = inRange[0];
  const last = inRange[inRange.length - 1];
  if (first === undefined || last === undefined) return null;
  const values = inRange.map((w) => w.weight);
  const startWeight = first.weight;
  const endWeight = last.weight;
  return {
    startWeight,
    endWeight,
    delta: Math.round((endWeight - startWeight) * 10) / 10,
    values,
  };
}

export function filterPRsInRange(
  prs: readonly PersonalRecordRow[],
  range: ReportRange
): PersonalRecordRow[] {
  return prs.filter((p) => isInRange(p.date, range));
}

export interface NutritionSummary {
  daysLogged: number;
  avgCalories: number | null;
  targetCalories: number | null;
}

export function computeNutritionSummary(
  logs: readonly NutritionLog[],
  range: ReportRange,
  targetCalories: number | null
): NutritionSummary {
  let daysLogged = 0;
  let calCount = 0;
  let calSum = 0;
  for (const log of logs) {
    if (!isInRange(log.date, range)) continue;
    daysLogged += 1;
    if (typeof log.calories === 'number' && Number.isFinite(log.calories)) {
      calCount += 1;
      calSum += log.calories;
    }
  }
  const avgCalories = calCount > 0 ? Math.round(calSum / calCount) : null;
  return { daysLogged, avgCalories, targetCalories };
}

export function findCalorieTarget(assignments: readonly Assignment[]): number | null {
  for (const a of assignments) {
    if (a.kind === 'nutrition_target' && a.status === 'active') {
      const cal = a.payload?.calories;
      if (typeof cal === 'number' && Number.isFinite(cal)) return cal;
    }
  }
  return null;
}

export interface ShareSummaryInput {
  clientName: string;
  days: number;
  training: TrainingSummary;
  weightTrend: WeightTrend | null;
  prCount: number;
  nutrition?: NutritionSummary;
  cardio?: readonly CardioPeriodTotal[];
}

export function buildShareSummary(input: ShareSummaryInput): string {
  const { clientName, days, training, weightTrend, prCount, nutrition } = input;
  const lines: string[] = [`סיכום ${days} ימים — ${clientName}`];
  lines.push(`אימונים: ${training.sessionCount}`);
  if (training.totalVolume > 0) {
    lines.push(`נפח כולל: ${Math.round(training.totalVolume).toLocaleString('he-IL')} ק״ג`);
  }
  for (const total of input.cardio ?? []) lines.push(cardioTotalText(total));
  if (weightTrend) {
    const sign = weightTrend.delta > 0 ? '+' : '';
    lines.push(`שינוי משקל: ${sign}${weightTrend.delta} ק״ג`);
  }
  if (prCount > 0) lines.push(`שיאים אישיים: ${prCount}`);
  if (nutrition && nutrition.daysLogged > 0) {
    const avg =
      nutrition.avgCalories === null ? '—' : nutrition.avgCalories.toLocaleString('he-IL');
    lines.push(`תיעוד תזונה: ${nutrition.daysLogged} ימים · ממוצע ${avg} קק״ל`);
  }
  return lines.join('\n');
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

export function sparklinePoints(values: readonly number[], width: number, height: number): string {
  const only = values[0];
  if (only === undefined) return '';
  const pad = 4;
  let min = only;
  let max = only;
  for (let i = 1; i < values.length; i++) {
    const v = values[i]!;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  const span = max - min;
  const series = values.length === 1 ? [only, only] : values;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const stepX = innerW / (series.length - 1);
  return series
    .map((v, i) => {
      const x = pad + i * stepX;
      const y = span === 0 ? height / 2 : pad + innerH * (1 - (v - min) / span);
      return `${round1(x)},${round1(y)}`;
    })
    .join(' ');
}
