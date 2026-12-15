import { getWeightGoalFromOnboarding } from '../appOnboarding';
import type { OnboardingData } from '../pages/OnboardingFlow';
import { safeJsonParse } from '../utils/safeJson';

const USER_PROFILE_KEY = 'user_profile';
const WORKOUT_PREFS_KEY = 'workout_prefs';
const ONBOARDING_COMPLETED_KEY = 'onboarding_completed';
const ONBOARDING_DATA_KEY = 'onboarding_data';

/**
 * Ensures `user_profile` and `workout_prefs` exist once onboarding is complete,
 * backfilling from `onboarding_data` when a device synced or migrated without
 * writing the derived keys yet. Never overwrites existing user-edited keys.
 */
export function ensureOnboardingProfileSeeded(): void {
  try {
    if (localStorage.getItem(ONBOARDING_COMPLETED_KEY) !== 'true') return;
    const data = safeJsonParse<OnboardingData>(localStorage.getItem(ONBOARDING_DATA_KEY));
    if (!data) return;

    if (localStorage.getItem(USER_PROFILE_KEY) === null) {
      localStorage.setItem(
        USER_PROFILE_KEY,
        JSON.stringify({
          name: data.name,
          age: data.age,
          height: data.height,
          weight: data.weight,
          gender: data.gender,
          weightGoal: getWeightGoalFromOnboarding(data.primaryGoal),
        })
      );
    }

    if (localStorage.getItem(WORKOUT_PREFS_KEY) === null) {
      localStorage.setItem(
        WORKOUT_PREFS_KEY,
        JSON.stringify({
          autoStartRest: true,
          hapticsEnabled: true,
        })
      );
    }
  } catch {
    // Storage unavailable (private browsing / quota) — skip best-effort seed.
  }
}
