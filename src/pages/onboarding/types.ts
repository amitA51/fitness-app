import type { EquipmentAccess } from '../../services/intelligence/profile';
import type { TrainingInterest } from '../../services/trainingProfile';

/**
 * Everything onboarding asks, and — the rule for this file — what in the app
 * READS each answer. A previous round deleted eleven fields here because
 * nothing read them (equipment, preferredWorkoutDays, restBetweenSets, role,
 * workoutDuration, preferredTime, preferCompound, includeCardio,
 * trackNutrition, dailyCalorieGoal, unitSystem). A field earns its place only
 * with a consumer, so each one below names it:
 *
 * - `persona`         who-are-you. 'invited' + `inviteCode` routes the finish to
 *                     `/join?code=`; 'coach' writes localStorage `coach_intent`
 *                     (read by the request-a-coach-account funnel) and skips the
 *                     trainee questions. Coach STATUS stays server-assigned.
 * - `primaryGoal`     weightGoal in Settings, the AI profile line, the
 *                     first-workout matcher.
 * - `trainingInterests` home row order (`leadsWithCardio`) and the matcher
 *                     (cardio-only users start with a cardio session).
 * - `experienceLevel` the AI "ניסיון" line, the matcher (beginner = full body).
 * - `daysPerWeek`     the declared weekly target (`getDeclaredDaysPerWeek`) and
 *                     the matcher (2–3 days = full body, 4+ = split day).
 * - `sessionMinutes`  the matcher (template length vs the time the user has).
 * - `equipment`       the matcher (gym templates are not offered to a home or
 *                     bodyweight trainee); `normalizeProfile` reads it.
 * - `name` / `weight` / `height`  the profile; weight feeds every workout's
 *                     calorie estimate. Age is NOT asked: the age gate collects
 *                     a date of birth right after onboarding.
 * - `gender` / `age`  not asked here; carried so an older draft or a Settings
 *                     value round-trips through the same payload.
 */
export interface OnboardingData {
  persona: 'solo' | 'invited' | 'coach' | '';
  inviteCode: string;
  name: string;
  gender: 'male' | 'female' | 'other' | '';
  age: number | '';
  height: number | '';
  weight: number | '';
  primaryGoal: 'strength' | 'muscle' | 'endurance' | 'weight_loss' | 'general' | '';
  experienceLevel: 'beginner' | 'intermediate' | 'advanced' | '';
  trainingInterests: TrainingInterest[];
  daysPerWeek: number | '';
  sessionMinutes: number | '';
  equipment: EquipmentAccess | '';
}

export const DEFAULT_ONBOARDING: OnboardingData = {
  persona: '',
  inviteCode: '',
  name: '',
  gender: '',
  age: '',
  height: '',
  weight: '',
  primaryGoal: '',
  experienceLevel: '',
  trainingInterests: [],
  daysPerWeek: '',
  sessionMinutes: '',
  equipment: '',
};

export interface OnboardingProps {
  onComplete: (data: OnboardingData) => void;
  /**
   * Called when the user skips onboarding. Receives the partial wizard data so
   * any fields already typed (name, weight, …) can still be persisted —
   * honoring the skip dialog's promise that it can be completed later.
   */
  onSkip: (data: OnboardingData) => void;
  /**
   * The coach this account already joined (an invite accepted before
   * onboarding, or an existing link on this account). Set: the who-are-you
   * question is answered, the screen says who they are linked to, and the
   * flow ends on /my-coach. AppRouter decides it before the flow mounts.
   */
  joinedCoach?: JoinedCoach | null;
}

/** What onboarding knows about a coach the account is already linked to. */
export interface JoinedCoach {
  /** Public name for "מחוברים ל...", or null when it could not be read. */
  name: string | null;
  /** The coach already planned a workout or program for this trainee. */
  hasPlan: boolean;
}

export type OnboardingStepId =
  | 'who'
  | 'goals'
  | 'interests'
  | 'schedule'
  | 'equipment'
  | 'about'
  | 'first-workout';

/** A wizard step is just its id — each step component owns its own header. */
export interface OnboardingStep {
  id: OnboardingStepId;
}

/**
 * The trainee flow: six questions, then the first workout. The last screen is a
 * real workout to start, not a recap — the old recap displayed values nobody
 * chose and both its buttons went to `'/'`.
 */
export const STEPS: OnboardingStep[] = [
  { id: 'who' },
  { id: 'goals' },
  { id: 'interests' },
  { id: 'schedule' },
  { id: 'equipment' },
  { id: 'about' },
  { id: 'first-workout' },
];

/**
 * A coach-to-be answers who-are-you and their name, then lands on home. The
 * trainee questions would feed a first workout a coach did not come for.
 */
export const COACH_STEPS: OnboardingStep[] = [{ id: 'who' }, { id: 'about' }];

/**
 * A trainee with an invite code answers the questions, then goes to /join to
 * accept the invite — their coach sets the program, so there is no
 * first-workout screen to compete with joining.
 */
export const INVITED_STEPS: OnboardingStep[] = STEPS.filter((s) => s.id !== 'first-workout');

/**
 * Already linked to a coach, who has planned nothing yet (the usual case right
 * after an invite is accepted): the invite answered who-are-you, so that
 * question goes. The rest stays, ending on a first workout, because until the
 * coach sends a plan the trainee has nothing else to start with.
 */
export const JOINED_STEPS: OnboardingStep[] = STEPS.filter((s) => s.id !== 'who');

/**
 * Already linked, and the coach has planned training: the coach answers what
 * to train, so only the name (and the optional weight and height the coach
 * sees) is asked.
 */
export const JOINED_PLANNED_STEPS: OnboardingStep[] = [{ id: 'about' }];

export function stepsFor(
  data: Pick<OnboardingData, 'persona' | 'inviteCode'>,
  joined?: JoinedCoach | null
): OnboardingStep[] {
  if (joined) return joined.hasPlan ? JOINED_PLANNED_STEPS : JOINED_STEPS;
  if (data.persona === 'coach') return COACH_STEPS;
  if (data.persona === 'invited' && data.inviteCode.trim() !== '') return INVITED_STEPS;
  return STEPS;
}
