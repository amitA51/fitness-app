// Camera form check: the trainee's last choices (voice mode, which camera),
// so the next set opens the way they left it. Device-local, user-scoped.
import { safeJsonParseOr } from '../../utils/safeJson';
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
}

const DEFAULTS: FormCheckPrefs = { voice: 'cue', rear: false, autoFinish: true };
const VOICES: readonly VoiceMode[] = ['mute', 'count', 'cue'];

export function readFormCheckPrefs(): FormCheckPrefs {
  if (typeof localStorage === 'undefined') return DEFAULTS;
  const raw = safeJsonParseOr<Partial<FormCheckPrefs>>(
    localStorage.getItem(FORM_CHECK_PREFS_KEY),
    {}
  );
  return {
    voice: raw.voice && VOICES.includes(raw.voice) ? raw.voice : DEFAULTS.voice,
    rear: typeof raw.rear === 'boolean' ? raw.rear : DEFAULTS.rear,
    autoFinish: typeof raw.autoFinish === 'boolean' ? raw.autoFinish : DEFAULTS.autoFinish,
  };
}

export function saveFormCheckPrefs(prefs: FormCheckPrefs): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(FORM_CHECK_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage full or blocked: the choice just won't be remembered.
  }
}
