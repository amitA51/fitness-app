// Camera form check: the trainee's last choices (voice mode, which camera),
// so the next set opens the way they left it. Device-local, user-scoped.
import { safeJsonParseOr } from '../../utils/safeJson';
import type { PoseModelQuality } from './poseModel';
import type { VoiceMode } from './voice';

export const FORM_CHECK_PREFS_KEY = 'form_check_prefs_v1';

export interface FormCheckPrefs {
  readonly voice: VoiceMode;
  /** Rear camera: a training partner films. */
  readonly rear: boolean;
  /**
   * When the camera sees the set end (racked, walked away, stood still), save
   * the set and start the rest timer by itself — no tap needed.
   */
  readonly autoFinish: boolean;
  /** Draw the live skeleton overlay on top of the camera feed. */
  readonly showSkeleton: boolean;
  /** Draw the live primary joint angle protractor arc and degree readout. */
  readonly showAngles: boolean;
  /** Show the mini exercise demonstration picture-in-picture card. */
  readonly showDemoPip: boolean;
  /** Project the translucent target-posture alignment ghost on the live camera canvas (opt-in). */
  readonly showGhost: boolean;
  /** Draw the live glowing bar-path / joint trajectory trail on the camera canvas (opt-in). */
  readonly showBarPath: boolean;
  /** Wait for steady framing and speak a 3-2-1 countdown before counting reps. */
  readonly handsFree: boolean;
  /** Pose detector precision: 'accurate' (full model, default) or 'fast' (lite model for older devices). */
  readonly poseQuality: PoseModelQuality;
}

const DEFAULTS: FormCheckPrefs = {
  voice: 'cue',
  rear: false,
  autoFinish: true,
  showSkeleton: true,
  showAngles: true,
  showDemoPip: true,
  showGhost: false,
  showBarPath: false,
  handsFree: false,
  poseQuality: 'accurate',
};
const VOICES: readonly VoiceMode[] = ['mute', 'count', 'cue'];
const QUALITIES: readonly PoseModelQuality[] = ['accurate', 'fast'];

export function readFormCheckPrefs(): FormCheckPrefs {
  if (typeof localStorage === 'undefined') return DEFAULTS;
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(FORM_CHECK_PREFS_KEY);
  } catch {
    return DEFAULTS;
  }
  const raw = safeJsonParseOr<Partial<FormCheckPrefs>>(stored, {});
  return {
    voice: raw.voice && VOICES.includes(raw.voice) ? raw.voice : DEFAULTS.voice,
    rear: typeof raw.rear === 'boolean' ? raw.rear : DEFAULTS.rear,
    autoFinish: typeof raw.autoFinish === 'boolean' ? raw.autoFinish : DEFAULTS.autoFinish,
    showSkeleton: typeof raw.showSkeleton === 'boolean' ? raw.showSkeleton : DEFAULTS.showSkeleton,
    showAngles: typeof raw.showAngles === 'boolean' ? raw.showAngles : DEFAULTS.showAngles,
    showDemoPip: typeof raw.showDemoPip === 'boolean' ? raw.showDemoPip : DEFAULTS.showDemoPip,
    showGhost: typeof raw.showGhost === 'boolean' ? raw.showGhost : DEFAULTS.showGhost,
    showBarPath: typeof raw.showBarPath === 'boolean' ? raw.showBarPath : DEFAULTS.showBarPath,
    handsFree: typeof raw.handsFree === 'boolean' ? raw.handsFree : DEFAULTS.handsFree,
    poseQuality:
      raw.poseQuality && QUALITIES.includes(raw.poseQuality)
        ? raw.poseQuality
        : DEFAULTS.poseQuality,
  };
}

export function saveFormCheckPrefs(prefs: Partial<FormCheckPrefs>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const merged: FormCheckPrefs = { ...readFormCheckPrefs(), ...prefs };
    localStorage.setItem(FORM_CHECK_PREFS_KEY, JSON.stringify(merged));
  } catch {
    // Storage full or blocked: the choice just won't be remembered.
  }
}
