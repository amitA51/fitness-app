// ============================================================================
// AI data sharing — the user's explicit OK before the first question
// ============================================================================
// An answer is written by an outside AI service, so the user's data leaves the
// app. App Store guideline 5.1.2(i) asks for clear disclosure and explicit
// permission before personal data goes to a third-party AI. Each kind of data
// gets its own OK, because each disclosure names what is sent:
//   exercise        — the question, the exercise and its recent numbers (in-workout Q&A)
//   running         — the runs: distances, times, pace, heart rate and the goal
//   nutrition       — the free-text meal description typed by the user for macro estimation
//   coach           — workout history, load, recovery and profile for the AI Coach hub
//   workout_builder — profile, equipment, fatigue and exercise catalog for workout generation
//   exercise_swap   — current exercise, swap reason, fatigue and candidate catalog
//   debrief         — workout or weekly performance summary for AI debriefs

export type AiConsentScope =
  | 'exercise'
  | 'running'
  | 'nutrition'
  | 'coach'
  | 'workout_builder'
  | 'exercise_swap'
  | 'debrief';

/** Backward-compatible alias for `AiConsentScope`. */
export type AiShareScope = AiConsentScope;

const CONSENT_KEYS: Readonly<Record<AiConsentScope, string>> = {
  exercise: 'ai_share_consent_v1',
  running: 'ai_share_consent_running_v1',
  nutrition: 'ai_share_consent_nutrition_v1',
  coach: 'sparkos_ai_consent_coach',
  workout_builder: 'sparkos_ai_consent_workout_builder',
  exercise_swap: 'sparkos_ai_consent_exercise_swap',
  debrief: 'sparkos_ai_consent_debrief',
};

export function hasAiShareConsent(scope: AiConsentScope = 'exercise'): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(CONSENT_KEYS[scope]) !== null;
  } catch {
    return false;
  }
}

export function grantAiShareConsent(
  scope: AiConsentScope = 'exercise',
  now: Date = new Date()
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const iso = Number.isNaN(now.getTime()) ? new Date().toISOString() : now.toISOString();
    localStorage.setItem(CONSENT_KEYS[scope], iso);
  } catch {
    // Private mode without storage: the panel simply asks again next time.
  }
}
