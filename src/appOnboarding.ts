import type { OnboardingData } from './pages/OnboardingFlow';
import type { JoinedCoach } from './pages/onboarding/types';
import { markWelcomeSeen } from './services/guidanceService';
import { mirrorLocalKey } from './services/localStateMirror';
import { safeJsonParse } from './utils/safeJson';

// ============================================================================
// HELPER FUNCTIONS (defined outside App — no hooks)
// ============================================================================

// First-action deep link chosen from the data just collected.
// Everyone lands on home (FirstRunHero) — a guided "what to do next" surface —
// instead of a blank /workout which many users found confusing. The onboarding
// end screen overrides this with the matched first workout when the user taps
// "התחילו עכשיו".
const TRAINEE_FIRST_ACTION = '/';

/**
 * localStorage flag set when the user answered "אני מאמן/ת". It records an
 * INTENT only — coach status is assigned by the app owner on the server
 * (supabase/migrations/20260828000000_admin_coach_assignment.sql) — and is read
 * by the request-a-coach-account funnel.
 */
export const COACH_INTENT_KEY = 'coach_intent';

/**
 * Where a trainee who already joined a coach ends onboarding. "המאמן שלי" names
 * the coach, holds the plan, the messages and the weekly check-in, so it is the
 * screen that shows the link is real. Home would open on the first-run hero,
 * which offers a template of its own and competes with the coach.
 */
export const JOINED_FIRST_ACTION = '/my-coach';

/**
 * The route a freshly-onboarded user should land on so onboarding ends in a
 * real first action instead of a static recap. A trainee already linked to a
 * coach goes to `/my-coach`. A trainee who typed a coach's invite code goes to
 * `/join?code=` (JoinPage reads `code`) to accept it; every other user lands on
 * the home FirstRunHero. Coach surfaces are reached via the server-assigned
 * role, never from onboarding.
 */
export function postOnboardingDestination(
  data: OnboardingData,
  joined: JoinedCoach | null = null
): string {
  if (joined) return JOINED_FIRST_ACTION;
  const code = data.persona === 'invited' ? data.inviteCode.trim() : '';
  if (code) return `/join?code=${encodeURIComponent(code)}`;
  return TRAINEE_FIRST_ACTION;
}

/**
 * Record (or clear) the coach intent from the who-are-you answer. An
 * unanswered question leaves any earlier answer alone; picking a trainee
 * persona on a re-run clears it.
 */
function writeCoachIntent(persona: OnboardingData['persona']): void {
  if (persona === 'coach') localStorage.setItem(COACH_INTENT_KEY, 'true');
  else if (persona !== '') localStorage.removeItem(COACH_INTENT_KEY);
}

/**
 * Pre-seed the browser path so that when the app's BrowserRouter mounts (right
 * after onboarding flips `onboardingDone`), it reads this location and lands on
 * the user's first action. Best-effort: a History API failure simply leaves the
 * default landing route, never blocking the finish.
 */
export function setPostOnboardingPath(path: string): void {
  try {
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState(null, '', path);
    }
  } catch {
    /* best-effort — fall back to the default landing route */
  }
}

export function getWeightGoalFromOnboarding(goal: string): string {
  switch (goal) {
    case 'strength':
    case 'muscle':
      return 'עלייה במסה';
    case 'weight_loss':
      return 'ירידה במשקל';
    default:
      return 'שמירה על משקל';
  }
}

// NOTE: there is deliberately no getActivityLevelFromOnboarding() any more.
// It mapped an EXPERIENCE self-report onto an ACTIVITY-VOLUME multiplier
// ('advanced' -> 'פעיל מאוד' -> 1.725), which is a category error even when the
// user answers: an experienced lifter who trains once a week is not very
// active. Its `default` branch additionally returned 'פעיל מתון' (1.55) for the
// empty case, so a user who answered nothing about activity was recorded as
// moderately active and every calorie target was built on it.
// activityLevel now has exactly one source: the user picking it directly in
// Settings › פרטים אישיים › רמת פעילות.

export function saveOnboardingData(data: OnboardingData) {
  localStorage.setItem('onboarding_data', JSON.stringify(data));
  localStorage.setItem('onboarding_completed', 'true');
  mirrorLocalKey('onboarding_data');
  writeCoachIntent(data.persona);
  // The finished flow already ends on its own first action (the first workout,
  // or /join for an invited trainee). The four-page welcome guide auto-opened on
  // top of that screen and told the user to go home and pick a template, so a
  // completed onboarding counts as having seen it. Settings can still re-open it.
  markWelcomeSeen();
  // Spread-merge onto any existing profile/prefs so re-running onboarding never
  // clobbers fields the user edited in Settings that onboarding doesn't cover.
  const existingProfile =
    safeJsonParse<Record<string, unknown>>(localStorage.getItem('user_profile')) ?? {};
  localStorage.setItem(
    'user_profile',
    JSON.stringify({
      ...existingProfile,
      name: data.name,
      age: data.age,
      height: data.height,
      weight: data.weight,
      gender: data.gender,
      weightGoal: getWeightGoalFromOnboarding(data.primaryGoal),
      // activityLevel is intentionally absent: onboarding never asks about
      // activity volume, so it has nothing truthful to write here.
    })
  );
  mirrorLocalKey('user_profile');
  const existingPrefs =
    safeJsonParse<Record<string, unknown>>(localStorage.getItem('workout_prefs')) ?? {};
  // Defaults first, existing user prefs second so re-running onboarding never
  // overwrites explicit user toggles (e.g. autoStartRest / hapticsEnabled).
  localStorage.setItem(
    'workout_prefs',
    JSON.stringify({
      autoStartRest: true,
      hapticsEnabled: true,
      ...existingPrefs,
    })
  );
  mirrorLocalKey('workout_prefs');
}

// A wizard field counts as "filled" when it's neither the empty-string sentinel
// (the OnboardingData default for unset text/number/select fields) nor null.
function isFilled(value: unknown): boolean {
  return value !== '' && value !== null && value !== undefined;
}

// Persist only the fields the user actually filled in before skipping. Unlike
// saveOnboardingData this never writes empty sentinels into the saved profile,
// so a half-completed wizard yields a partial — but truthful — profile that the
// user can finish in Settings later (the skip dialog's promise).
export function savePartialOnboardingData(data: OnboardingData, joined: JoinedCoach | null = null) {
  // Keep the raw draft so re-entering onboarding / hydration can resume it.
  // It also carries the training answers (interests, days, length, equipment)
  // that services/trainingProfile and normalizeProfile read.
  localStorage.setItem('onboarding_data', JSON.stringify(data));
  mirrorLocalKey('onboarding_data');
  writeCoachIntent(data.persona);
  // A skip that still lands on /join (invite code typed) or on /my-coach (coach
  // already joined) must not open the welcome guide over that screen either. A
  // plain skip lands on home, where the guide is still the help this user has
  // not had.
  if (postOnboardingDestination(data, joined) !== TRAINEE_FIRST_ACTION) markWelcomeSeen();

  const profile: Record<string, unknown> = {};
  if (isFilled(data.name)) profile.name = data.name;
  if (isFilled(data.age)) profile.age = data.age;
  if (isFilled(data.height)) profile.height = data.height;
  if (isFilled(data.weight)) profile.weight = data.weight;
  if (isFilled(data.gender)) profile.gender = data.gender;
  if (isFilled(data.primaryGoal)) {
    profile.weightGoal = getWeightGoalFromOnboarding(data.primaryGoal);
  }
  // No activityLevel here either. This path was already the honest one for the
  // EMPTY case (it wrote only when experienceLevel was filled), but the
  // experience -> activity derivation it used was wrong whether or not the user
  // answered, so the whole write is gone rather than guarded.

  // Merge onto any existing profile so we never clobber previously saved values
  // with nothing — immutable build, single write.
  if (Object.keys(profile).length > 0) {
    const existing = safeJsonParse<Record<string, unknown>>(localStorage.getItem('user_profile'));
    localStorage.setItem('user_profile', JSON.stringify({ ...(existing ?? {}), ...profile }));
    mirrorLocalKey('user_profile');
  }
}
