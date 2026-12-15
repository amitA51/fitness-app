/**
 * Pure body-weight trend analytics, EMA smoothing, rate-of-change grading, and BMI helpers.
 * Extracted from bodyStatsService.ts so pure math has zero IndexedDB/Supabase dependencies.
 */

export interface BodyWeightEntry {
  id: string;
  date: string;
  weight: number;
  notes?: string;
  createdAt: string;
  /** Bumped on every edit so last-writer-wins doesn't collapse to createdAt. */
  updatedAt?: string;
}

export interface WeightTrend {
  change: number;
  changePercent: number;
  direction: 'עלייה' | 'ירידה' | 'יציב';
  weeklyAvg: number;
  dataPoints: number;
}

export interface WeightEmaPoint {
  date: string;
  rawWeight: number;
  trendWeight: number;
  diff: number;
}

export type WeightRateGrade = 'good' | 'neutral' | 'attention';

export interface WeightRateOfChangeOptions {
  windowDays?: number;
  rangeDays?: number;
  weightGoal?: 'lose' | 'gain' | 'maintain';
}

export interface WeightRateOfChange {
  trendWeight: number | null;
  latestRaw: number | null;
  scaleVsTrendDiff: number | null;
  rolling7DayAvg: number | null;
  kgPerWeek: number | null;
  pctBwPerWeek: number | null;
  rangeDeltaKg: number | null;
  grade: WeightRateGrade;
}

const WEIGHT_DAY_MS = 24 * 60 * 60 * 1000;

const round1 = (value: number): number => Math.round(value * 10) / 10;
const round2 = (value: number): number => Math.round(value * 100) / 100;

function parseDateKeyUtcMs(dateKey: string): number {
  const parts = dateKey.slice(0, 10).split('-').map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day)
  ) {
    return Number.NaN;
  }
  return Date.UTC(year, month - 1, day);
}

function calendarDaysDiff(earlierDateKey: string, laterDateKey: string): number {
  const earlierMs = parseDateKeyUtcMs(earlierDateKey);
  const laterMs = parseDateKeyUtcMs(laterDateKey);
  if (!Number.isFinite(earlierMs) || !Number.isFinite(laterMs)) return 0;
  return Math.round((laterMs - earlierMs) / WEIGHT_DAY_MS);
}

/**
 * Newest weigh-in first: by date, then by the last write. Without the second key
 * two weigh-ins on the same day came back in primary-key (random UUID) order, so
 * "the latest weight" was a coin toss between them — and a Settings edit, which
 * updates today's entry, could lose to the older one it just replaced.
 */
export function compareWeighInsNewestFirst(a: BodyWeightEntry, b: BodyWeightEntry): number {
  return (
    b.date.localeCompare(a.date) ||
    (b.updatedAt ?? b.createdAt ?? '').localeCompare(a.updatedAt ?? a.createdAt ?? '')
  );
}

/**
 * Deduplicate same-day weigh-ins using `compareWeighInsNewestFirst` so each
 * calendar day (`YYYY-MM-DD`) keeps only its latest write, returned sorted
 * ascending by date.
 */
export function dedupeDailyWeights(entries: BodyWeightEntry[]): BodyWeightEntry[] {
  const byDay = new Map<string, BodyWeightEntry>();
  for (const entry of entries) {
    if (!entry.date || !Number.isFinite(entry.weight) || entry.weight <= 0) continue;
    const dayKey = entry.date.slice(0, 10);
    const existing = byDay.get(dayKey);
    if (!existing || compareWeighInsNewestFirst(entry, existing) < 0) {
      byDay.set(dayKey, entry);
    }
  }

  return Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, entry]) => entry);
}

/**
 * MacroFactor-style gap-aware exponential moving average over daily weigh-ins.
 * Uses `alpha_dt = 1 - Math.pow(1 - alpha, Math.max(1, deltaDays))` so missed
 * weigh-in days decay smoothly instead of freezing the trend line.
 */
export function computeWeightEmaSeries(entries: BodyWeightEntry[], alpha = 0.25): WeightEmaPoint[] {
  const daily = dedupeDailyWeights(entries);
  if (daily.length === 0) return [];

  const safeAlpha = Number.isFinite(alpha) ? Math.min(1, Math.max(0.01, alpha)) : 0.25;
  const first = daily[0]!;
  let ema = first.weight;
  let prevDate = first.date.slice(0, 10);

  const series: WeightEmaPoint[] = [
    {
      date: prevDate,
      rawWeight: round1(first.weight),
      trendWeight: round2(ema),
      diff: 0,
    },
  ];

  for (let i = 1; i < daily.length; i++) {
    const entry = daily[i]!;
    const currDate = entry.date.slice(0, 10);
    const deltaDays = Math.max(1, calendarDaysDiff(prevDate, currDate));
    const alphaDt = 1 - (1 - safeAlpha) ** deltaDays;
    ema = alphaDt * entry.weight + (1 - alphaDt) * ema;
    const trendWeight = round2(ema);
    series.push({
      date: currDate,
      rawWeight: round1(entry.weight),
      trendWeight,
      diff: round2(entry.weight - ema),
    });
    prevDate = currDate;
  }

  return series;
}

function gradeWeightRate(
  pctBwPerWeek: number | null,
  weightGoal?: 'lose' | 'gain' | 'maintain'
): WeightRateGrade {
  if (pctBwPerWeek === null || !weightGoal) return 'neutral';

  if (weightGoal === 'lose') {
    if (pctBwPerWeek <= -0.25 && pctBwPerWeek >= -1.0) return 'good';
    if (pctBwPerWeek > 0.25 || pctBwPerWeek < -1.25) return 'attention';
    return 'neutral';
  }

  if (weightGoal === 'gain') {
    if (pctBwPerWeek >= 0.2 && pctBwPerWeek <= 0.6) return 'good';
    if (pctBwPerWeek < -0.15 || pctBwPerWeek > 0.85) return 'attention';
    return 'neutral';
  }

  const absRate = Math.abs(pctBwPerWeek);
  if (absRate <= 0.25) return 'good';
  if (absRate > 0.5) return 'attention';
  return 'neutral';
}

function computeRolling7DayAvg(daily: BodyWeightEntry[], latestDate: string): number | null {
  let sum = 0;
  let count = 0;
  for (let i = daily.length - 1; i >= 0; i--) {
    const entry = daily[i]!;
    const diff = calendarDaysDiff(entry.date.slice(0, 10), latestDate);
    if (diff >= 0 && diff < 7) {
      sum += entry.weight;
      count++;
    } else if (diff >= 7) {
      break;
    }
  }
  return count > 0 ? round1(sum / count) : null;
}

/**
 * Compute MacroFactor-style smoothed trend weight, 7-day rolling average,
 * weekly rate of change (kg/wk and %BW/wk), range delta, and goal-aware grade.
 */
export function computeWeightRateOfChange(
  entries: BodyWeightEntry[],
  options: WeightRateOfChangeOptions = {}
): WeightRateOfChange {
  const { windowDays = 14, rangeDays, weightGoal } = options;
  const daily = dedupeDailyWeights(entries);
  if (daily.length === 0) {
    return {
      trendWeight: null,
      latestRaw: null,
      scaleVsTrendDiff: null,
      rolling7DayAvg: null,
      kgPerWeek: null,
      pctBwPerWeek: null,
      rangeDeltaKg: null,
      grade: 'neutral',
    };
  }

  const emaSeries = computeWeightEmaSeries(daily);
  const latestPoint = emaSeries[emaSeries.length - 1]!;
  const latestDate = latestPoint.date;

  const rolling7DayAvg = computeRolling7DayAvg(daily, latestDate) ?? round1(latestPoint.rawWeight);

  // Pick the earliest EMA point inside `windowDays` when it spans at least 3 days;
  // otherwise fall back to the nearest point just prior to the window (up to 3x window)
  // so sparse weigh-in habits still produce a stable weekly rate without 1-day noise.
  const effectiveWindow = Math.max(3, windowDays);
  const inWindowFirst = emaSeries.find(
    (point) => calendarDaysDiff(point.date, latestDate) <= effectiveWindow
  );
  let anchor: WeightEmaPoint | undefined;
  if (inWindowFirst && calendarDaysDiff(inWindowFirst.date, latestDate) >= 3) {
    anchor = inWindowFirst;
  } else {
    const maxFallbackDays = Math.max(effectiveWindow * 3, 42);
    for (let i = emaSeries.length - 2; i >= 0; i--) {
      const candidate = emaSeries[i]!;
      const span = calendarDaysDiff(candidate.date, latestDate);
      if (span >= 3 && span <= maxFallbackDays) {
        anchor = candidate;
        break;
      }
    }
  }

  let kgPerWeek: number | null = null;
  let pctBwPerWeek: number | null = null;
  if (anchor) {
    const spanDays = calendarDaysDiff(anchor.date, latestDate);
    if (spanDays >= 3) {
      const rawKgPerWeek = ((latestPoint.trendWeight - anchor.trendWeight) / spanDays) * 7;
      kgPerWeek = round2(rawKgPerWeek);
      pctBwPerWeek =
        anchor.trendWeight > 0 ? round2((rawKgPerWeek / anchor.trendWeight) * 100) : null;
    }
  }

  const rangeSlice =
    typeof rangeDays === 'number' && rangeDays > 0
      ? emaSeries.filter((point) => {
          const diff = calendarDaysDiff(point.date, latestDate);
          return diff >= 0 && diff <= rangeDays;
        })
      : emaSeries;
  const rangeFirst = rangeSlice[0];
  const rangeLast = rangeSlice[rangeSlice.length - 1];
  const rangeDeltaKg =
    rangeSlice.length >= 2 && rangeFirst && rangeLast
      ? round1(rangeLast.trendWeight - rangeFirst.trendWeight)
      : null;

  return {
    trendWeight: round1(latestPoint.trendWeight),
    latestRaw: round1(latestPoint.rawWeight),
    scaleVsTrendDiff: round1(latestPoint.rawWeight - latestPoint.trendWeight),
    rolling7DayAvg,
    kgPerWeek,
    pctBwPerWeek,
    rangeDeltaKg,
    grade: gradeWeightRate(pctBwPerWeek, weightGoal),
  };
}

export function calculateWeightTrend(entries: BodyWeightEntry[]): WeightTrend {
  const daily = dedupeDailyWeights(entries);
  if (daily.length < 2) {
    return {
      change: 0,
      changePercent: 0,
      direction: 'יציב',
      weeklyAvg: daily[0]?.weight ?? 0,
      dataPoints: daily.length,
    };
  }
  const latestEntry = daily[daily.length - 1]!;
  const earliestEntry = daily[0]!;
  const latest = latestEntry.weight;
  const earliest = earliestEntry.weight;
  const change = round1(latest - earliest);
  const changePercent = earliest === 0 ? 0 : Math.round((change / earliest) * 1000) / 10;

  // True 7-calendar-day rolling average anchored to the latest weigh-in date
  // (previously averaged the entire 365-day slice).
  const latestDateKey = latestEntry.date.slice(0, 10);
  const weeklyAvg = computeRolling7DayAvg(daily, latestDateKey) ?? round1(latest);
  const direction: WeightTrend['direction'] =
    Math.abs(change) < 0.3 ? 'יציב' : change > 0 ? 'עלייה' : 'ירידה';
  return { change, changePercent, direction, weeklyAvg, dataPoints: daily.length };
}

export function calculateBMI(weightKg: number, heightCm: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(heightCm) || weightKg <= 0 || heightCm <= 0) {
    return 0;
  }
  const heightM = heightCm / 100;
  return Math.round((weightKg / (heightM * heightM)) * 10) / 10;
}

export function getBMICategory(bmi: number): { label: string; color: string } {
  if (bmi < 18.5) return { label: 'תת משקל', color: 'var(--fs-muted)' };
  if (bmi < 25) return { label: 'משקל תקין', color: 'var(--fs-accent-text)' };
  if (bmi < 30) return { label: 'עודף משקל', color: 'var(--fs-warn)' };
  return { label: 'השמנה', color: 'var(--color-error-fg)' };
}
