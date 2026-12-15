// ============================================================================
// Running HR Analytics — 28-day empirical time-in-zone, 80/20 polarization,
// and 90-day Aerobic Efficiency Factor (EF = speed m/min / avgHr).
// ============================================================================
// Pure, `now`-injectable deterministic analytics built over `datedEfforts` and
// `hrZones` (`utils/cardio`). Prefers per-km split HR when recorded (e.g.
// Strava detail or GPS watch splits), falling back to duration-weighted
// session average HR.

import type { WorkoutSession } from '../../types';
import { type HrZone, type HrZoneNumber, hrZoneOf, hrZones } from '../../utils/cardio/math';
import { datedEfforts } from '../../utils/cardio/stats';

const DAY_MS = 24 * 60 * 60 * 1000;
const ZONE_NUMBERS: readonly HrZoneNumber[] = [1, 2, 3, 4, 5];

export interface HrZoneBucket {
  zone: HrZoneNumber;
  seconds: number;
  minutes: number;
  /** Fraction of total classified HR time (0..1). */
  share: number;
  /** Rounded percentage of total classified HR time (0..100). */
  pct: number;
}

export type PolarizationStatus = 'polarized' | 'grey_zone_heavy' | 'too_hard' | 'insufficient_data';

export interface HrZoneDistribution {
  windowDays: number;
  zones: HrZoneBucket[];
  totalClassifiedSec: number;
  runsWithHr: number;
  /** Runs whose time-in-zone came from per-km splits rather than a single session average. */
  runsFromSplits: number;
  /** Zones 1–2 (easy aerobic base). */
  easySec: number;
  easyPct: number;
  /** Zone 3 (moderate "grey zone"). */
  greyZoneSec: number;
  greyZonePct: number;
  /** Zones 4–5 (threshold & VO2max high intensity). */
  hardSec: number;
  hardPct: number;
  polarizationStatus: PolarizationStatus;
  /** Actionable Hebrew feedback summarizing 80/20 balance. */
  feedbackHe: string;
}

export interface HrZoneDistributionOptions {
  hrMax: number;
  restingHr?: number | null;
  now?: Date;
  windowDays?: number;
}

export interface AerobicEfficiencyPoint {
  sessionId: string;
  date: string;
  at: number;
  /** Speed in metres/min divided by average heart rate (bpm), rounded to 2 decimals. */
  ef: number;
  speedMPerMin: number;
  avgHr: number;
  distanceKm: number;
}

export type EfficiencyTrend = 'improving' | 'stable' | 'declining' | 'insufficient';

export interface AerobicEfficiencySummary {
  windowDays: number;
  points: AerobicEfficiencyPoint[];
  latestEf: number | null;
  avgEf: number | null;
  /** Signed % change comparing the recent half of runs against the earlier half (null when < 4 runs). */
  trendDeltaPct: number | null;
  trend: EfficiencyTrend;
}

export interface AerobicEfficiencyOptions {
  now?: Date;
  windowDays?: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round1 = (n: number): number => Math.round(n * 10) / 10;

function classifyZone(hr: number, zones: readonly HrZone[]): HrZoneNumber | null {
  if (!Number.isFinite(hr) || hr <= 0 || zones.length === 0) return null;
  const hit = hrZoneOf(hr, zones);
  if (hit !== null) return hit;
  // Valid recorded HR below Zone 1 lower bound (e.g. easy jog / cooldown) maps to Zone 1.
  return 1;
}

function polarizationFeedback(
  status: PolarizationStatus,
  easyPct: number,
  greyZonePct: number
): string {
  switch (status) {
    case 'insufficient_data':
      return 'רשמו או סנכרנו ריצות עם נתוני דופק כדי לראות את חלוקת הזמן באזורי הדופק.';
    case 'polarized':
      return `איזון מצוין (${easyPct}% קל): שומרים על עקרון 80/20 לבניית סיבולת בלי שחיקה.`;
    case 'grey_zone_heavy':
      return `${greyZonePct}% מהזמן באזור 3 (האזור האפור). האטו את הריצות הקלות כדי להרוויח יותר מההתאוששות ומהאימונים המהירים.`;
    case 'too_hard':
      return `רק ${easyPct}% מהזמן בריצה קלה (אזורים 1–2). הוסיפו נפח קל בקצב שיחה כדי להקטין עייפות וסיכון לפציעה.`;
  }
}

/**
 * Aggregate empirical time-in-zone across HR Zones 1–5 over the last `windowDays`
 * (default 28 days) of running efforts, plus 80/20 polarization analysis.
 */
export function computeHrZoneDistribution(
  sessions: readonly WorkoutSession[],
  options: HrZoneDistributionOptions
): HrZoneDistribution {
  const { hrMax, restingHr = null, now = new Date(), windowDays = 28 } = options;
  const safeWindowDays = Number.isFinite(windowDays) && windowDays > 0 ? windowDays : 28;
  const zones = Number.isFinite(hrMax) && hrMax > 0 ? hrZones(hrMax, restingHr) : [];
  const nowMs = now.getTime();
  const fromMs = nowMs - safeWindowDays * DAY_MS;

  const secByZone: Record<HrZoneNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let runsWithHr = 0;
  let runsFromSplits = 0;

  if (zones.length > 0) {
    for (const run of datedEfforts(sessions)) {
      if (run.discipline !== 'running' || run.at < fromMs || run.at > nowMs) continue;

      let contributedFromSplits = false;
      for (const split of run.splits) {
        const splitHr = split.avgHr;
        if (
          typeof splitHr !== 'number' ||
          !Number.isFinite(splitHr) ||
          splitHr <= 0 ||
          !Number.isFinite(split.seconds) ||
          split.seconds <= 0
        ) {
          continue;
        }
        const z = classifyZone(splitHr, zones);
        if (z !== null) {
          secByZone[z] += split.seconds;
          contributedFromSplits = true;
        }
      }

      if (contributedFromSplits) {
        runsWithHr += 1;
        runsFromSplits += 1;
      } else if (run.avgHr && run.avgHr > 0 && run.durationSec > 0) {
        const z = classifyZone(run.avgHr, zones);
        if (z !== null) {
          secByZone[z] += run.durationSec;
          runsWithHr += 1;
        }
      }
    }
  }

  const totalClassifiedSec = ZONE_NUMBERS.reduce((sum, z) => sum + secByZone[z], 0);
  const buckets: HrZoneBucket[] = ZONE_NUMBERS.map((zone) => {
    const seconds = Math.round(secByZone[zone]);
    const share = totalClassifiedSec > 0 ? seconds / totalClassifiedSec : 0;
    return {
      zone,
      seconds,
      minutes: Math.round(seconds / 60),
      share,
      pct: Math.round(share * 100),
    };
  });

  const easySec = Math.round(secByZone[1] + secByZone[2]);
  const greyZoneSec = Math.round(secByZone[3]);
  const hardSec = Math.round(secByZone[4] + secByZone[5]);

  const easyPct = totalClassifiedSec > 0 ? Math.round((easySec / totalClassifiedSec) * 100) : 0;
  const greyZonePct =
    totalClassifiedSec > 0 ? Math.round((greyZoneSec / totalClassifiedSec) * 100) : 0;
  const hardPct = totalClassifiedSec > 0 ? Math.round((hardSec / totalClassifiedSec) * 100) : 0;

  let polarizationStatus: PolarizationStatus = 'insufficient_data';
  if (totalClassifiedSec > 0) {
    if (easyPct >= 75 && greyZonePct <= 20) {
      polarizationStatus = 'polarized';
    } else if (greyZonePct > 20 && greyZonePct >= hardPct) {
      polarizationStatus = 'grey_zone_heavy';
    } else if (easyPct < 70) {
      polarizationStatus = 'too_hard';
    } else {
      polarizationStatus = 'polarized';
    }
  }

  return {
    windowDays: safeWindowDays,
    zones: buckets,
    totalClassifiedSec,
    runsWithHr,
    runsFromSplits,
    easySec,
    easyPct,
    greyZoneSec,
    greyZonePct,
    hardSec,
    hardPct,
    polarizationStatus,
    feedbackHe: polarizationFeedback(polarizationStatus, easyPct, greyZonePct),
  };
}

/**
 * Compute Aerobic Efficiency Factor (`EF = speed [m/min] / avgHr [bpm]`) across
 * steady running sessions over the last `windowDays` (default 90 days). Higher
 * EF at a similar effort signals improving aerobic fitness (faster pace per beat).
 */
export function computeAerobicEfficiency(
  sessions: readonly WorkoutSession[],
  options: AerobicEfficiencyOptions = {}
): AerobicEfficiencySummary {
  const { now = new Date(), windowDays = 90 } = options;
  const safeWindowDays = Number.isFinite(windowDays) && windowDays > 0 ? windowDays : 90;
  const nowMs = now.getTime();
  const fromMs = nowMs - safeWindowDays * DAY_MS;

  const points: AerobicEfficiencyPoint[] = [];
  let efSum = 0;

  for (const run of datedEfforts(sessions)) {
    const avgHr = run.avgHr;
    if (
      run.discipline !== 'running' ||
      run.at < fromMs ||
      run.at > nowMs ||
      run.runType === 'intervals' ||
      run.distanceKm < 1 ||
      run.durationSec < 300 ||
      avgHr === null ||
      !Number.isFinite(avgHr) ||
      avgHr < 80 ||
      avgHr > 230
    ) {
      continue;
    }
    const minutes = run.durationSec / 60;
    const speedMPerMin = (run.distanceKm * 1000) / minutes;
    const ef = round2(speedMPerMin / avgHr);
    efSum += ef;
    points.push({
      sessionId: run.sessionId,
      date: run.date,
      at: run.at,
      ef,
      speedMPerMin: round1(speedMPerMin),
      avgHr,
      distanceKm: run.distanceKm,
    });
  }

  const lastPoint = points[points.length - 1];
  if (!lastPoint) {
    return {
      windowDays: safeWindowDays,
      points: [],
      latestEf: null,
      avgEf: null,
      trendDeltaPct: null,
      trend: 'insufficient',
    };
  }

  const latestEf = lastPoint.ef;
  const avgEf = round2(efSum / points.length);

  let trendDeltaPct: number | null = null;
  let trend: EfficiencyTrend = 'insufficient';

  if (points.length >= 4) {
    const mid = Math.floor(points.length / 2);
    let earlierSum = 0;
    let recentSum = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (!p) continue;
      if (i < mid) earlierSum += p.ef;
      else recentSum += p.ef;
    }
    const earlierMean = earlierSum / mid;
    const recentMean = recentSum / (points.length - mid);
    if (earlierMean > 0) {
      trendDeltaPct = round1(((recentMean - earlierMean) / earlierMean) * 100);
      if (trendDeltaPct >= 2) trend = 'improving';
      else if (trendDeltaPct <= -2) trend = 'declining';
      else trend = 'stable';
    }
  }

  return {
    windowDays: safeWindowDays,
    points,
    latestEf,
    avgEf,
    trendDeltaPct,
    trend,
  };
}
