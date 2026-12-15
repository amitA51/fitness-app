// ============================================================================
// Running load — how much, how hard, how fast it is growing.
// ============================================================================
// Everything the coach needs to judge the week: kilometres per week, this
// week against the last four (the ramp), how much of the running was easy,
// the long-run share, and how recent the last run and the last hard run were.
// Pure; takes `now`.

import type { WorkoutSession } from '../../types';
import { longRunSpike } from '../../utils/cardio/math';
import { type DatedEffort, datedEfforts, weeklyCardio } from '../../utils/cardio/stats';
import { type PaceBand, type PaceEffort, paceEffort } from './paceBands';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Shares of HRmax for a run's average heart rate. Easy is ≤ ~75–80% (talk
 * test, Seiler zone 1–2 edge); Daniels' threshold is 88–92%.
 */
export const EASY_HR_CEILING = 0.8;
const STEADY_HR_CEILING = 0.87;
const THRESHOLD_HR_CEILING = 0.93;

/** One run with how hard it was. */
export interface ClassifiedRun extends DatedEffort {
  secPerKm: number | null;
  /** From heart rate when there is one, else from pace against the bands. */
  intensity: PaceEffort | null;
}

/** 4-zone mileage ramp-rate & ACWR safety verdict. */
export type RunningSafetyZone = 'under' | 'optimal' | 'caution' | 'danger';

export interface RunningLoad {
  /** Runs (and treadmill runs) of the last 28 days, oldest first. */
  recentRuns: ClassifiedRun[];
  /** Kilometres per Sunday week, oldest → newest, the current week last. */
  weeklyKm: number[];
  thisWeekKm: number;
  /**
   * Mean weekly km over the four rolling weeks before the last 7 days (days
   * 8–35); null with no running in them.
   */
  priorFourWeekAvgKm: number | null;
  /**
   * Active-week-adjusted baseline over days 8–35: divides prior 4-week km by
   * `Math.max(1, activePriorWeeks)` so cold-start runners with 1–2 active weeks
   * are not penalized by empty pre-history weeks.
   */
  activePriorAvgKm: number | null;
  /** How many of those four rolling weeks had any running. */
  activePriorWeeks: number;
  /**
   * Last 7 days against that average, as a fraction (0.3 = 30% more). Null
   * without a baseline. Informational: week-to-week change is a weak injury
   * signal (Nielsen 2014, Frandsen 2025); single-run jumps matter more.
   */
  rampFraction: number | null;
  /** Acute:Chronic Workload Ratio (`kmLast7Days / activePriorAvgKm`), rounded to 2 decimals. */
  acwr: number | null;
  /** Calendar week-over-week change (`thisWeekKm` vs previous Sunday week), whole percent. */
  weekOverWeekPct: number | null;
  /** Largest single-run jump (>10%) in the last 7 days vs prior 30-day longest run, whole percent. */
  longestRunJumpPct: number | null;
  /** Conservative 10%-rule weekly ceiling (`1.10 × activePriorAvgKm`), rounded to 0.1 km. */
  safeNextWeekCapKm: number | null;
  /** Safety verdict combining ACWR, week-over-week ramp, and single-run jump; null without baseline. */
  safetyZone: RunningSafetyZone | null;
  runsLast7Days: number;
  kmLast7Days: number;
  /** Share of last-28-day running time that was easy; null when nothing was classifiable. */
  easyShare: number | null;
  longestLast28Km: number | null;
  /** Medians of the last 28 days' runs; null without runs. */
  medianRunKm: number | null;
  medianRunMin: number | null;
  medianPaceSecPerKm: number | null;
  /** Calendar days (local) since the last run; 0 = today. */
  daysSinceLastRun: number | null;
  daysSinceHardRun: number | null;
  /**
   * Calendar days since the last long run: 75+ minutes, or clearly longer than
   * this runner's usual run (longRunThresholdKm: 1.2x the median, at least 5 km).
   */
  daysSinceLongRun: number | null;
}

function intensityOf(
  run: DatedEffort,
  bands: readonly PaceBand[] | null,
  hrMax: number | null
): PaceEffort | null {
  if (run.avgHr && hrMax) {
    const share = run.avgHr / hrMax;
    if (share < EASY_HR_CEILING) return 'easy';
    if (share < STEADY_HR_CEILING) return 'steady';
    if (share < THRESHOLD_HR_CEILING) return 'threshold';
    return 'hard';
  }
  if (run.runType === 'easy' || run.runType === 'recovery' || run.runType === 'long') return 'easy';
  if (run.runType === 'tempo') return 'threshold';
  if (run.runType === 'intervals' || run.runType === 'race') return 'hard';
  if (bands && run.distanceKm > 0 && run.durationSec > 0) {
    return paceEffort(run.durationSec / run.distanceKm, bands);
  }
  return null;
}

/** A run this long (minutes) is a long run whatever its distance. */
const LONG_RUN_MIN_MIN = 75;

/**
 * The distance that makes a run "long" for this runner: 20% past the usual
 * run, and at least 5 km. One rule for both the coach that prescribes the long
 * run and the count that notices it was done — otherwise a prescribed long run
 * would not register, and the next one would be prescribed right away.
 */
export function longRunThresholdKm(medianRunKm: number | null): number {
  return Math.max(5, (medianRunKm ?? 0) * 1.2);
}

const median = (xs: readonly number[]): number | null => {
  if (xs.length === 0) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
};

/** Whole local calendar days between a run and now (yesterday 20:00 → 1 at 08:00). */
export function calendarDaysAgo(atMs: number, now: Date): number {
  const at = new Date(atMs);
  const startOfAt = new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((startOfNow - startOfAt) / DAY_MS);
}

export function runningLoad(
  sessions: readonly WorkoutSession[],
  options: { bands: readonly PaceBand[] | null; hrMax: number | null; now?: Date }
): RunningLoad {
  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const runs = datedEfforts(sessions).filter((e) => e.discipline === 'running' && e.at <= nowMs);

  const classify = (run: DatedEffort): ClassifiedRun => ({
    ...run,
    secPerKm: run.distanceKm > 0 && run.durationSec > 0 ? run.durationSec / run.distanceKm : null,
    intensity: intensityOf(run, options.bands, options.hrMax),
  });

  const recentRuns: ClassifiedRun[] = [];
  const last7: ClassifiedRun[] = [];
  let kmLast7Days = 0;
  let easySec = 0;
  let classifiedSec = 0;
  const runKms: number[] = [];
  const runMins: number[] = [];
  const runPaces: number[] = [];
  let longest: number | null = null;
  const priorBlocks = [0, 0, 0, 0];

  for (const r of runs) {
    const ageMs = nowMs - r.at;
    const ageDays = ageMs / DAY_MS;

    // Rolling, not calendar weeks: the last 7 days are compared with the four
    // 7-day blocks right before them, so no run is counted on both sides.
    if (ageDays > 7 && ageDays <= 35) {
      const block = Math.min(3, Math.floor((ageDays - 7) / 7));
      priorBlocks[block] = (priorBlocks[block] ?? 0) + r.distanceKm;
    }

    if (ageMs <= 28 * DAY_MS) {
      const classified = classify(r);
      recentRuns.push(classified);

      if (ageMs <= 7 * DAY_MS) {
        last7.push(classified);
        kmLast7Days += classified.distanceKm;
      }
      if (classified.intensity) {
        classifiedSec += classified.durationSec;
        if (classified.intensity === 'easy') easySec += classified.durationSec;
      }
      if (classified.distanceKm > 0) {
        runKms.push(classified.distanceKm);
        if (longest === null || classified.distanceKm > longest) longest = classified.distanceKm;
      }
      if (classified.durationSec > 0) {
        runMins.push(classified.durationSec / 60);
      }
      if (classified.secPerKm !== null) {
        runPaces.push(classified.secPerKm);
      }
    }
  }

  const weeks = weeklyCardio(sessions, 5, now, 'running');
  const weeklyKm = weeks.map((w) => w.distanceKm);
  const thisWeekKm = weeklyKm[weeklyKm.length - 1] ?? 0;

  let priorTotal = 0;
  let activePriorWeeks = 0;
  for (const km of priorBlocks) {
    priorTotal += km;
    if (km > 0) activePriorWeeks += 1;
  }
  const priorFourWeekAvgKm = priorTotal > 0 ? priorTotal / 4 : null;
  const activePriorAvgKm = priorTotal > 0 ? priorTotal / Math.max(1, activePriorWeeks) : null;
  const rampFraction = priorFourWeekAvgKm !== null ? kmLast7Days / priorFourWeekAvgKm - 1 : null;

  const acwr =
    activePriorAvgKm !== null && activePriorAvgKm > 0
      ? Math.round((kmLast7Days / activePriorAvgKm) * 100) / 100
      : null;

  const lastWeekKm = weeklyKm.length >= 2 ? (weeklyKm[weeklyKm.length - 2] ?? 0) : 0;
  const weekOverWeekPct =
    lastWeekKm > 0 ? Math.round(((thisWeekKm - lastWeekKm) / lastWeekKm) * 100) : null;

  let longestRunJumpPct: number | null = null;
  for (const r of last7) {
    if (r.distanceKm <= 0) continue;
    const priorFrom = r.at - 30 * DAY_MS;
    let longestPrior: number | null = null;
    for (const prev of runs) {
      if (prev.at >= r.at) break;
      if (prev.at < priorFrom || prev.distanceKm <= 0) continue;
      if (longestPrior === null || prev.distanceKm > longestPrior) longestPrior = prev.distanceKm;
    }
    const spike = longRunSpike(r.distanceKm, longestPrior);
    if (spike !== null) {
      const pct = Math.round(spike * 100);
      if (longestRunJumpPct === null || pct > longestRunJumpPct) longestRunJumpPct = pct;
    }
  }

  const safeNextWeekCapKm =
    activePriorAvgKm !== null ? Math.round(activePriorAvgKm * 1.1 * 10) / 10 : null;

  let safetyZone: RunningSafetyZone | null = null;
  if (acwr !== null) {
    if (acwr > 1.5 || (longestRunJumpPct !== null && longestRunJumpPct > 30)) {
      safetyZone = 'danger';
    } else if (
      acwr > 1.25 ||
      (weekOverWeekPct !== null && weekOverWeekPct > 15) ||
      (longestRunJumpPct !== null && longestRunJumpPct > 10)
    ) {
      safetyZone = 'caution';
    } else if (acwr < 0.8) {
      safetyZone = 'under';
    } else {
      safetyZone = 'optimal';
    }
  }

  const medianRunKm = median(runKms);
  const medianRunMin = median(runMins);
  const medianPaceSecPerKm = median(runPaces);
  const longKm = longRunThresholdKm(medianRunKm);
  const isLong = (run: DatedEffort) =>
    run.durationSec >= LONG_RUN_MIN_MIN * 60 || run.distanceKm >= longKm;

  let daysSinceLastRun: number | null = null;
  let daysSinceHardRun: number | null = null;
  let daysSinceLongRun: number | null = null;

  for (let i = runs.length - 1; i >= 0; i--) {
    const run = runs[i];
    if (!run) continue;
    if (daysSinceLastRun === null) {
      daysSinceLastRun = calendarDaysAgo(run.at, now);
    }
    if (daysSinceHardRun === null) {
      const intensity = intensityOf(run, options.bands, options.hrMax);
      if (intensity === 'threshold' || intensity === 'hard') {
        daysSinceHardRun = calendarDaysAgo(run.at, now);
      }
    }
    if (daysSinceLongRun === null && isLong(run)) {
      daysSinceLongRun = calendarDaysAgo(run.at, now);
    }
    if (daysSinceLastRun !== null && daysSinceHardRun !== null && daysSinceLongRun !== null) {
      break;
    }
  }

  return {
    recentRuns,
    weeklyKm,
    thisWeekKm,
    priorFourWeekAvgKm,
    activePriorAvgKm,
    activePriorWeeks,
    rampFraction,
    acwr,
    weekOverWeekPct,
    longestRunJumpPct,
    safeNextWeekCapKm,
    safetyZone,
    runsLast7Days: last7.length,
    kmLast7Days,
    easyShare: classifiedSec > 0 ? easySec / classifiedSec : null,
    longestLast28Km: longest,
    medianRunKm,
    medianRunMin,
    medianPaceSecPerKm,
    daysSinceLastRun,
    daysSinceHardRun,
    daysSinceLongRun,
  };
}
