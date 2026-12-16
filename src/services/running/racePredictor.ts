// ============================================================================
// Race Time Predictor (Riegel) & VDOT Training Pace Zones — pure running math.
// ============================================================================
// - Riegel formula: T2 = T1 * (D2 / D1)^1.06 across 1K, 5K, 10K, Half (21.1K),
//   and Marathon (42.2K).
// - Daniels–Gilbert VDOT estimation from distance (m) and duration (min):
//     v = D / t (m/min)
//     VO2(v) = -4.60 + 0.182258 * v + 0.000104 * v^2
//     %VO2max(t) = 0.8 + 0.1894393 * e^(-0.012778 * t) + 0.2989558 * e^(-0.1932605 * t)
//     VDOT = VO2(v) / %VO2max(t)
// - Training pace zones derived via equivalent 5K speed (aligned with paceBands.ts).
// - Cumulative per-km target pace split preview for any target race distance.

import type { WorkoutSession } from '../../types';
import { datedEfforts } from '../../utils/cardio/stats';
import { type PaceBandId, paceBandsFrom, paceReference } from './paceBands';

/** Standard Riegel fatigue exponent. */
export const RIEGEL_EXPONENT = 1.06;

/** Plausible bounds for calculator distance and duration inputs. */
export const MIN_PREDICTOR_KM = 0.4;
export const MAX_PREDICTOR_KM = 100;
export const MIN_PACE_SEC_PER_KM = 120; // 2:00/km (faster than 1K world record pace)
export const MAX_PACE_SEC_PER_KM = 1200; // 20:00/km

/** Default seed when the athlete has no recent runs in history (5 km in 25:00). */
export const DEFAULT_PACE_SEED = {
  distanceKm: 5,
  durationSec: 25 * 60,
} as const;

export type RaceDistanceId = '1k' | '5k' | '10k' | 'half' | 'marathon';

export interface RaceDistancePreset {
  id: RaceDistanceId;
  km: number;
  label: string;
  /** Compact km text rendered LTR (e.g. "21.1", "42.2"). */
  displayKm: string;
}

export const RACE_DISTANCES: readonly RaceDistancePreset[] = [
  { id: '1k', km: 1, label: '1 ק״מ', displayKm: '1' },
  { id: '5k', km: 5, label: '5 ק״מ', displayKm: '5' },
  { id: '10k', km: 10, label: '10 ק״מ', displayKm: '10' },
  { id: 'half', km: 21.0975, label: 'חצי מרתון', displayKm: '21.1' },
  { id: 'marathon', km: 42.195, label: 'מרתון', displayKm: '42.2' },
];

export interface RacePrediction {
  id: RaceDistanceId;
  label: string;
  distanceKm: number;
  displayKm: string;
  /** Predicted finish time, rounded seconds. */
  predictedSec: number;
  /** Target pace for this predicted finish, seconds per km. */
  paceSecPerKm: number;
  /** True when this distance matches the athlete's reference distance. */
  isReference: boolean;
}

export interface TrainingPaceZone {
  id: PaceBandId;
  label: string;
  /** Short physiological training purpose in natural Hebrew. */
  description: string;
  /** Faster edge of the zone, sec/km. */
  fastSec: number;
  /** Slower edge of the zone, sec/km. */
  slowSec: number;
  /** Semantic tone used for subtle indicator accenting. */
  tone: 'easy' | 'marathon' | 'threshold' | 'interval' | 'repetition';
}

export interface PaceSplitRow {
  /** Split distance marker in km (1, 2, 3... or exact finish distance such as 21.0975). */
  km: number;
  /** Clean display label for the marker (e.g. "1", "2", "21.1"). */
  markerLabel: string;
  /** Cumulative elapsed time at this marker, rounded seconds. */
  cumulativeSec: number;
  /** Time for this individual segment, rounded seconds. */
  segmentSec: number;
  /** Target pace per km for this segment, seconds per km. */
  paceSecPerKm: number;
  isHalfway: boolean;
  isFinish: boolean;
}

export interface PaceCalculatorSeed {
  distanceKm: number;
  durationSec: number;
  source: 'history' | 'default';
  date: string | null;
}

const ZONE_META: Readonly<
  Record<PaceBandId, { label: string; description: string; tone: TrainingPaceZone['tone'] }>
> = {
  easy: {
    label: 'ריצה קלה',
    description: 'התאוששות, ריצות נפח ובניית בסיס אירובי',
    tone: 'easy',
  },
  marathon: {
    label: 'קצב מרתון',
    description: 'קצב יציב ומבוקר לפיתוח סבולת ממושכת',
    tone: 'marathon',
  },
  threshold: {
    label: 'סף אנאירובי',
    description: 'ריצות טמפו לשיפור סבולת מהירות ופינוי לקטט',
    tone: 'threshold',
  },
  interval: {
    label: 'אינטרוולים VO2max',
    description: 'מקטעים של 3 עד 5 דקות לשיפור צריכת החמצן',
    tone: 'interval',
  },
  repetition: {
    label: 'חזרות מהירות',
    description: 'חזרות קצרות לחידוד מהירות וכלכלת ריצה',
    tone: 'repetition',
  },
};

function isPositiveFinite(n: number): boolean {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

/**
 * Predicts equivalent finish time in seconds for `targetKm` from a known
 * effort (`knownKm`, `knownSec`) using the Riegel formula:
 * `T2 = T1 * (D2 / D1)^1.06`.
 */
export function predictRiegelTimeSec(
  knownSec: number,
  knownKm: number,
  targetKm: number
): number | null {
  if (!isPositiveFinite(knownSec) || !isPositiveFinite(knownKm) || !isPositiveFinite(targetKm)) {
    return null;
  }
  if (
    knownKm < MIN_PREDICTOR_KM ||
    knownKm > MAX_PREDICTOR_KM ||
    targetKm < MIN_PREDICTOR_KM ||
    targetKm > MAX_PREDICTOR_KM
  ) {
    return null;
  }
  const pace = knownSec / knownKm;
  if (pace < MIN_PACE_SEC_PER_KM || pace > MAX_PACE_SEC_PER_KM) return null;
  return knownSec * (targetKm / knownKm) ** RIEGEL_EXPONENT;
}

/**
 * Estimates Jack Daniels' VDOT from a reference distance (km) and finish time (sec).
 * Returns null if the effort is outside plausible running bounds.
 */
export function estimateVdot(distanceKm: number, durationSec: number): number | null {
  if (!isPositiveFinite(distanceKm) || !isPositiveFinite(durationSec)) return null;
  if (distanceKm < MIN_PREDICTOR_KM || distanceKm > MAX_PREDICTOR_KM) return null;
  const pace = durationSec / distanceKm;
  if (pace < MIN_PACE_SEC_PER_KM || pace > MAX_PACE_SEC_PER_KM) return null;

  const meters = distanceKm * 1000;
  const minutes = durationSec / 60;
  const velocity = meters / minutes; // m/min

  const vo2 = -4.6 + 0.182258 * velocity + 0.000104 * velocity * velocity;
  const pctMax =
    0.8 + 0.1894393 * Math.exp(-0.012778 * minutes) + 0.2989558 * Math.exp(-0.1932605 * minutes);
  if (!Number.isFinite(vo2) || !Number.isFinite(pctMax) || pctMax <= 0) return null;

  const vdot = vo2 / pctMax;
  if (!Number.isFinite(vdot) || vdot < 15 || vdot > 95) return null;
  return Math.round(vdot * 10) / 10;
}

/**
 * Predicts equivalent race finish times & paces across all standard distances
 * (1K, 5K, 10K, Half Marathon, Marathon).
 */
export function predictAllRaceTimes(referenceKm: number, referenceSec: number): RacePrediction[] {
  const probe = predictRiegelTimeSec(referenceSec, referenceKm, 5);
  if (probe === null) return [];

  const predictions: RacePrediction[] = [];
  for (const preset of RACE_DISTANCES) {
    const isRef = Math.abs(preset.km - referenceKm) < 0.05;
    const rawSec = isRef
      ? referenceSec
      : predictRiegelTimeSec(referenceSec, referenceKm, preset.km);
    if (rawSec === null) continue;
    const predictedSec = Math.round(rawSec);
    predictions.push({
      id: preset.id,
      label: preset.label,
      distanceKm: preset.km,
      displayKm: preset.displayKm,
      predictedSec,
      paceSecPerKm: predictedSec / preset.km,
      isReference: isRef,
    });
  }
  return predictions;
}

/**
 * Computes the five VDOT-calibrated training pace zones from any reference
 * distance & finish time. Uses the Riegel equivalent 5K time so bands stay
 * 100% consistent with `paceBandsFrom` across the Running Coach.
 */
export function computeTrainingPaceZones(
  referenceKm: number,
  referenceSec: number
): TrainingPaceZone[] {
  const fiveKSec =
    Math.abs(referenceKm - 5) < 0.01
      ? isPositiveFinite(referenceSec) &&
        referenceSec / referenceKm >= MIN_PACE_SEC_PER_KM &&
        referenceSec / referenceKm <= MAX_PACE_SEC_PER_KM
        ? referenceSec
        : null
      : predictRiegelTimeSec(referenceSec, referenceKm, 5);

  if (fiveKSec === null) return [];
  const bands = paceBandsFrom(fiveKSec);

  return bands.map((band) => {
    const meta = ZONE_META[band.id];
    return {
      id: band.id,
      label: meta.label,
      description: meta.description,
      fastSec: band.fastSec,
      slowSec: band.slowSec,
      tone: meta.tone,
    };
  });
}

function formatMarkerKm(km: number): string {
  if (Math.abs(km - 21.0975) < 0.01) return '21.1';
  if (Math.abs(km - 42.195) < 0.01) return '42.2';
  return String(Number(km.toFixed(2)));
}

/**
 * Generates even-pace per-km cumulative split targets from 1K through Finish
 * for a chosen target race distance and goal time.
 */
export function buildPaceSplits(targetKm: number, goalSec: number): PaceSplitRow[] {
  if (!isPositiveFinite(targetKm) || !isPositiveFinite(goalSec)) return [];
  if (targetKm < MIN_PREDICTOR_KM || targetKm > MAX_PREDICTOR_KM) return [];
  const paceSecPerKm = goalSec / targetKm;
  if (paceSecPerKm < MIN_PACE_SEC_PER_KM || paceSecPerKm > MAX_PACE_SEC_PER_KM) return [];

  const rows: PaceSplitRow[] = [];
  const wholeKms = Math.floor(targetKm);
  const remainderKm = targetKm - wholeKms;
  const hasFractionalFinish = remainderKm > 0.02;
  const halfwayRowKm = targetKm >= 4 ? Math.round(targetKm / 2) : -1;

  let prevCumulative = 0;

  for (let km = 1; km <= wholeKms; km++) {
    const isFinish = !hasFractionalFinish && km === wholeKms;
    const cumulativeSec = isFinish ? Math.round(goalSec) : Math.round(km * paceSecPerKm);
    const segmentSec = Math.max(1, cumulativeSec - prevCumulative);
    const isHalfway = !isFinish && km === halfwayRowKm;
    rows.push({
      km,
      markerLabel: String(km),
      cumulativeSec,
      segmentSec,
      paceSecPerKm,
      isHalfway,
      isFinish,
    });
    prevCumulative = cumulativeSec;
  }

  if (hasFractionalFinish || wholeKms === 0) {
    const cumulativeSec = Math.round(goalSec);
    const segmentSec = Math.max(1, cumulativeSec - prevCumulative);
    rows.push({
      km: targetKm,
      markerLabel: formatMarkerKm(targetKm),
      cumulativeSec,
      segmentSec,
      paceSecPerKm,
      isHalfway: false,
      isFinish: true,
    });
  }

  return rows;
}

/** Matches a distance to one of the standard race presets (within 50m), or null. */
export function matchRacePreset(km: number): RaceDistanceId | null {
  const hit = RACE_DISTANCES.find((d) => Math.abs(d.km - km) < 0.05);
  return hit ? hit.id : null;
}

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Resolves the calculator's initial reference effort:
 * 1. Best recent validated run from `paceReference` (3–21.1 km, last 90 days).
 * 2. Fallback: fastest recent completed run >= 1 km in the last 90 days.
 * 3. Default: 5 km in 25:00 (5:00/km).
 */
export function resolveInitialPaceSeed(
  sessions: readonly WorkoutSession[],
  now: Date = new Date()
): PaceCalculatorSeed {
  const ref = paceReference(sessions, now);
  if (ref && predictRiegelTimeSec(ref.durationSec, ref.distanceKm, 5) !== null) {
    return {
      distanceKm: Math.round(ref.distanceKm * 100) / 100,
      durationSec: Math.round(ref.durationSec),
      source: 'history',
      date: ref.date,
    };
  }

  const nowMs = now.getTime();
  const fromMs = nowMs - NINETY_DAYS_MS;
  let best: { distanceKm: number; durationSec: number; date: string; fiveK: number } | null = null;

  for (const e of datedEfforts(sessions)) {
    if (e.discipline !== 'running' || e.at < fromMs || e.at > nowMs || e.distanceKm < 1) continue;
    const fiveK = predictRiegelTimeSec(e.durationSec, e.distanceKm, 5);
    if (fiveK === null) continue;
    if (best === null || fiveK < best.fiveK) {
      best = {
        distanceKm: Math.round(e.distanceKm * 100) / 100,
        durationSec: Math.round(e.durationSec),
        date: e.date,
        fiveK,
      };
    }
  }

  if (best) {
    return {
      distanceKm: best.distanceKm,
      durationSec: best.durationSec,
      source: 'history',
      date: best.date,
    };
  }

  return {
    distanceKm: DEFAULT_PACE_SEED.distanceKm,
    durationSec: DEFAULT_PACE_SEED.durationSec,
    source: 'default',
    date: null,
  };
}
