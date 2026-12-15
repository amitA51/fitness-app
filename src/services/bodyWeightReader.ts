// ============================================================================
// Body weight — ONE rule for the whole app.
//
// The latest weigh-in IS the body weight. The profile weight (`user_profile.
// weight`, typed in onboarding or Settings) is only the fallback for a user who
// has never weighed in. Anything that needs a body weight for a calculation —
// calorie target, calories burned, BMI — asks getBodyWeightKg().
//
// The two used to be separate stores nothing reconciled: after a few weigh-ins
// the calorie target was still computed from the onboarding weight. Both
// directions are now closed:
//   • Settings -> weigh-in: editing the weight records today's weigh-in
//     (recordWeighInFromProfile), so Progress shows it.
//   • weigh-in -> profile: bodyStatsService writes the latest weigh-in back into
//     `user_profile.weight` (syncProfileWeightToLatest), so the readers that
//     read the profile synchronously see it too.
// ============================================================================

import { todayStr } from '../utils/dateUtils';
import { logger } from '../utils/logger';
import {
  type BodyWeightEntry,
  addBodyWeight,
  compareWeighInsNewestFirst,
  getBodyWeightsByDateRange,
  getLatestWeight,
  updateBodyWeight,
} from './bodyStatsService';
import { readAthleteProfile } from './intelligence/profile';

/** The band Settings' weight row accepts (ProfileSection NumberInput min/max). */
export const PROFILE_WEIGHT_MIN_KG = 30;
export const PROFILE_WEIGHT_MAX_KG = 300;

const isPositiveNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0;

/** Precedence, as a pure function: latest weigh-in, else profile weight, else null. */
export function resolveBodyWeightKg(
  latestWeighInKg: number | null | undefined,
  profileWeightKg: number | null | undefined
): number | null {
  if (isPositiveNumber(latestWeighInKg)) return latestWeighInKg;
  if (isPositiveNumber(profileWeightKg)) return profileWeightKg;
  return null;
}

/**
 * The user's body weight in kg, or null when there is neither a weigh-in nor a
 * profile weight (callers then show nothing rather than guess). Never throws.
 */
export async function getBodyWeightKg(): Promise<number | null> {
  let latest: number | null = null;
  try {
    latest = (await getLatestWeight())?.weight ?? null;
  } catch (err) {
    logger.db.warn('bodyWeightReader: latest weigh-in unavailable', err);
  }
  return resolveBodyWeightKg(latest, readAthleteProfile().weightKg);
}

/**
 * Whether a value typed into Settings' weight row is a weight worth recording.
 * The row autosaves while the user types, so "8" on the way to "80" must not
 * become a weigh-in.
 */
export function isRecordableProfileWeight(v: unknown): v is number {
  return isPositiveNumber(v) && v >= PROFILE_WEIGHT_MIN_KG && v <= PROFILE_WEIGHT_MAX_KG;
}

/**
 * Record a weight typed in Settings as the weigh-in for `date` (today by
 * default): update that day's weigh-in when there is one, otherwise add one.
 * Updating rather than adding means repeated edits on one day leave ONE entry
 * in the Progress history, not one per keystroke pause.
 */
export async function recordWeighInFromProfile(
  weightKg: number,
  date: string = todayStr()
): Promise<void> {
  if (!isRecordableProfileWeight(weightKg)) return;
  const sameDay: BodyWeightEntry[] = await getBodyWeightsByDateRange(date, date);
  let current: BodyWeightEntry | undefined;
  for (const entry of sameDay) {
    if (!current || compareWeighInsNewestFirst(entry, current) < 0) {
      current = entry;
    }
  }
  if (!current) {
    await addBodyWeight({ date, weight: weightKg });
    return;
  }
  if (current.weight === weightKg) return;
  await updateBodyWeight({ ...current, weight: weightKg });
}
