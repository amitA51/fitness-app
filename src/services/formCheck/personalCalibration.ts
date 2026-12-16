// ============================================================================
// formCheck/personalCalibration — device-local per-exercise ROM & tempo memory.
// ----------------------------------------------------------------------------
// Learns the trainee's own lockout angle, bottom depth angle, and eccentric /
// concentric cadence across clean judged sets (>= 3 reps) using an exponential
// moving average (EMA). Seeds the analyser's rest baseline on Rep 1 so the
// camera adapts naturally to the user's real body proportions and gym angle.
// ============================================================================

import { safeJsonParseOr } from '../../utils/safeJson';
import type { MoveKind } from './rules';

export const FORM_CHECK_CALIBRATION_KEY = 'form_check_calibration_v1';

/** Minimum clean judged reps required before updating personal calibration. */
export const MIN_CALIBRATION_REPS = 3;
const EMA_ALPHA = 0.35;

export interface PersonalCalibration {
  readonly kind: MoveKind;
  /** Learned rest / lockout metric value (e.g. ~170 deg elbow on bench). */
  readonly restAngle: number;
  /** Learned typical bottom / extreme metric value (e.g. ~45 deg elbow on bench). */
  readonly bottomAngle: number;
  /** Learned typical eccentric phase duration (ms). */
  readonly typicalEccentricMs: number;
  /** Learned typical concentric phase duration (ms). */
  readonly typicalConcentricMs: number;
  /** Total clean sets folded into this personal baseline. */
  readonly samples: number;
  /** ISO timestamp of the most recent calibration update. */
  readonly updatedAt: string;
}

export interface SetCalibrationSample {
  readonly restAngle: number;
  readonly bottomAngle: number;
  readonly avgEccentricMs: number;
  readonly avgConcentricMs: number;
  readonly cleanReps: number;
}

type CalibrationStore = Partial<Record<MoveKind, PersonalCalibration>>;

const round1 = (n: number): number => Math.round(n * 10) / 10;

function isValidEntry(kind: string, raw: unknown): raw is PersonalCalibration {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  return (
    r.kind === kind &&
    typeof r.restAngle === 'number' &&
    Number.isFinite(r.restAngle) &&
    typeof r.bottomAngle === 'number' &&
    Number.isFinite(r.bottomAngle) &&
    typeof r.typicalEccentricMs === 'number' &&
    Number.isFinite(r.typicalEccentricMs) &&
    r.typicalEccentricMs >= 0 &&
    typeof r.typicalConcentricMs === 'number' &&
    Number.isFinite(r.typicalConcentricMs) &&
    r.typicalConcentricMs >= 0 &&
    typeof r.samples === 'number' &&
    Number.isFinite(r.samples) &&
    r.samples >= 1 &&
    typeof r.updatedAt === 'string' &&
    r.updatedAt.length > 0
  );
}

/** Read all valid saved per-exercise personal calibrations from localStorage. */
export function readAllCalibrations(): CalibrationStore {
  if (typeof localStorage === 'undefined') return {};
  let rawText: string | null = null;
  try {
    rawText = localStorage.getItem(FORM_CHECK_CALIBRATION_KEY);
  } catch {
    return {};
  }
  const parsed = safeJsonParseOr<Record<string, unknown>>(rawText, {});
  if (!parsed || typeof parsed !== 'object') return {};
  const out: CalibrationStore = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (isValidEntry(k, v)) {
      out[k as MoveKind] = v;
    }
  }
  return out;
}

/** Read the saved personal ROM & tempo calibration for a single movement family. */
export function readPersonalCalibration(kind: MoveKind): PersonalCalibration | null {
  return readAllCalibrations()[kind] ?? null;
}

function writeStore(store: CalibrationStore): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (Object.keys(store).length === 0) {
      localStorage.removeItem(FORM_CHECK_CALIBRATION_KEY);
    } else {
      localStorage.setItem(FORM_CHECK_CALIBRATION_KEY, JSON.stringify(store));
    }
  } catch {
    // Storage full or unavailable — keep app responsive without failing.
  }
}

/**
 * Blend a completed clean judged set (>= 3 clean reps) into the trainee's
 * personal calibration for `kind`. Returns the updated calibration or null if
 * the sample did not meet minimum quality requirements.
 */
export function recordSetCalibration(
  kind: MoveKind,
  sample: SetCalibrationSample | null | undefined,
  nowIso: string = new Date().toISOString()
): PersonalCalibration | null {
  if (!sample) return null;
  if (
    sample.cleanReps < MIN_CALIBRATION_REPS ||
    !Number.isFinite(sample.restAngle) ||
    !Number.isFinite(sample.bottomAngle) ||
    !Number.isFinite(sample.avgEccentricMs) ||
    !Number.isFinite(sample.avgConcentricMs)
  ) {
    return null;
  }

  const store = readAllCalibrations();
  const prev = store[kind];
  const blend = (oldVal: number, nextVal: number) => oldVal * (1 - EMA_ALPHA) + nextVal * EMA_ALPHA;

  const updated: PersonalCalibration = prev
    ? {
        kind,
        restAngle: round1(blend(prev.restAngle, sample.restAngle)),
        bottomAngle: round1(blend(prev.bottomAngle, sample.bottomAngle)),
        typicalEccentricMs: Math.round(blend(prev.typicalEccentricMs, sample.avgEccentricMs)),
        typicalConcentricMs: Math.round(blend(prev.typicalConcentricMs, sample.avgConcentricMs)),
        samples: prev.samples + 1,
        updatedAt: nowIso,
      }
    : {
        kind,
        restAngle: round1(sample.restAngle),
        bottomAngle: round1(sample.bottomAngle),
        typicalEccentricMs: Math.round(Math.max(0, sample.avgEccentricMs)),
        typicalConcentricMs: Math.round(Math.max(0, sample.avgConcentricMs)),
        samples: 1,
        updatedAt: nowIso,
      };

  writeStore({ ...store, [kind]: updated });
  return updated;
}

/** Clear personal calibration for a single exercise, or all exercises when omitted. */
export function clearPersonalCalibration(kind?: MoveKind): void {
  if (!kind) {
    writeStore({});
    return;
  }
  const store = readAllCalibrations();
  if (!(kind in store)) return;
  const next: CalibrationStore = { ...store };
  delete next[kind];
  writeStore(next);
}
