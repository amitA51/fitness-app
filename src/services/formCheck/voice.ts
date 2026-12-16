// ============================================================================
// formCheck/voice — what the camera says out loud, and when.
// ----------------------------------------------------------------------------
// Ported from IronM (github.com/thetahealth/ironm, Apache-2.0,
// ironm_agent/web/formcheck.js — createVoice / createSpeaker), in Hebrew.
// Three modes: 'mute' (silent), 'count' (rep numbers only), 'cue' (numbers +
// corrections). Spoken form cues are rate-limited per rule (12s cooldown,
// max 2 per set) and globally spaced (3.5s) so repeated faults never spam;
// rep numbers and set summaries are always spoken; holds announce every 10 s.
// ============================================================================

import type { FormEvent, SetEvent } from './analyser';
import { RULE, type RuleId } from './rules';

export type VoiceMode = 'mute' | 'count' | 'cue';
export type Speak = (text: string, urgent?: boolean) => void;

/** Minimum gap before speaking the same form correction again (even across clean reps). */
export const RULE_COOLDOWN_MS = 12_000;
/** Maximum times a single form correction may be spoken within one set. */
export const MAX_SPOKEN_PER_RULE_PER_SET = 2;
/** Minimum gap between any two spoken form corrections (even different rules). */
export const MIN_CUE_GAP_MS = 3_500;

export interface VoiceOptions {
  readonly now?: () => number;
  readonly ruleCooldownMs?: number;
  readonly maxPerRulePerSet?: number;
  readonly minCueGapMs?: number;
}

const defaultNow = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

// Counting is feminine in Hebrew ("אחת, שתיים, שלוש…"). TTS engines read
// digits inconsistently, so spell the first twenty out.
const COUNT_WORDS: readonly string[] = [
  'אפס',
  'אחת',
  'שתיים',
  'שלוש',
  'ארבע',
  'חמש',
  'שש',
  'שבע',
  'שמונה',
  'תשע',
  'עשר',
  'אחת עשרה',
  'שתים עשרה',
  'שלוש עשרה',
  'ארבע עשרה',
  'חמש עשרה',
  'שש עשרה',
  'שבע עשרה',
  'שמונה עשרה',
  'תשע עשרה',
  'עשרים',
];

export function countWord(n: number): string {
  return COUNT_WORDS[n] ?? String(n);
}

/** The set's summary — or, when it went on after a pause, the total of both parts. */
export function totalText(e: SetEvent, carried: number): string {
  if (carried <= 0) return e.text;
  const total = carried + (e.mode === 'hold' ? e.seconds : e.reps);
  return `סך הכול ${total} ${e.mode === 'hold' ? 'שניות' : 'חזרות'} בסט`;
}

const COUNTDOWN_WORDS: Readonly<Record<3 | 2 | 1 | 0, string>> = {
  3: 'שלוש',
  2: 'שתיים',
  1: 'אחת',
  0: 'מתחילים',
};

export interface Voice {
  mode: VoiceMode;
  /** Already counted before a pause: rep numbers and seconds go on from it. */
  offset: number;
  hear(events: readonly FormEvent[]): void;
  /** Say a line that is not an analyser event (the rest countdown). Silent when muted. */
  say(text: string, urgent?: boolean): void;
  /** Speak a hands-free countdown step (3, 2, 1, 0 = "מתחילים") with interrupt. Silent when muted. */
  countdown(n: 3 | 2 | 1 | 0): void;
}

export function createVoice(speak: Speak, initial: VoiceMode = 'cue', opts?: VoiceOptions): Voice {
  const now = opts?.now ?? defaultNow;
  const ruleCooldownMs = opts?.ruleCooldownMs ?? RULE_COOLDOWN_MS;
  const maxPerRulePerSet = opts?.maxPerRulePerSet ?? MAX_SPOKEN_PER_RULE_PER_SET;
  const minCueGapMs = opts?.minCueGapMs ?? MIN_CUE_GAP_MS;

  let mode: VoiceMode = initial;
  let offset = 0;
  let saidThisRep = false;
  const lastSpokenAt = new Map<RuleId, number>();
  const spokenCount = new Map<RuleId, number>();
  let lastAnyCueAt: number | null = null;

  const resetSetLimits = () => {
    saidThisRep = false;
    lastSpokenAt.clear();
    spokenCount.clear();
    lastAnyCueAt = null;
  };

  const canSpeakRule = (id: RuleId, t: number): boolean => {
    if (mode !== 'cue') return false;
    if ((spokenCount.get(id) ?? 0) >= maxPerRulePerSet) return false;
    const prevRuleAt = lastSpokenAt.get(id);
    if (prevRuleAt !== undefined && t - prevRuleAt < ruleCooldownMs) return false;
    if (lastAnyCueAt !== null && t - lastAnyCueAt < minCueGapMs) return false;
    return true;
  };

  const recordSpokenRule = (id: RuleId, t: number) => {
    spokenCount.set(id, (spokenCount.get(id) ?? 0) + 1);
    lastSpokenAt.set(id, t);
    lastAnyCueAt = t;
  };

  // Cues and summaries are "urgent": a rep number must not cut them off.
  const say = (text: string, urgent = false) => {
    if (mode !== 'mute' && text) speak(text, urgent);
  };
  return {
    get mode() {
      return mode;
    },
    set mode(m: VoiceMode) {
      mode = m;
    },
    get offset() {
      return offset;
    },
    set offset(n: number) {
      offset = n;
    },
    say,
    countdown(n) {
      if (mode === 'mute') return;
      say(COUNTDOWN_WORDS[n], true);
    },
    hear(events) {
      for (const e of events) {
        if (e.type === 'start') {
          resetSetLimits();
          say('יאללה, מתחילים');
        } else if (e.type === 'cue') {
          const t = now();
          if (canSpeakRule(e.id, t)) {
            recordSpokenRule(e.id, t);
            say(RULE[e.id].cue, true);
            saidThisRep = true;
          }
        } else if (e.type === 'tick') {
          const seconds = offset + e.seconds;
          if (seconds % 10 === 0) say(`${seconds} שניות`);
        } else if (e.type === 'rep') {
          const top = e.faults[0] ?? null;
          const n = offset + e.n;
          const t = now();
          if (top && !saidThisRep && canSpeakRule(top, t)) {
            recordSpokenRule(top, t);
            say(`${countWord(n)}, ${RULE[top].cue}`, true);
          } else {
            say(countWord(n));
          }
          saidThisRep = false;
        } else if (e.type === 'set') {
          say(totalText(e, offset), true);
          resetSetLimits();
        }
      }
    },
  };
}

export interface SpeechLike {
  readonly speaking: boolean;
  cancel(): void;
  speak(u: SpeechSynthesisUtterance): void;
  getVoices(): SpeechSynthesisVoice[];
}

/**
 * Hebrew speech queue. A new line normally replaces an unfinished one (so
 * speech never lags behind the set), while an active urgent cue holds at most
 * one latest non-urgent line (overwritten if newer reps arrive) and plays it
 * on completion instead of piling utterances into speechSynthesis's FIFO queue.
 */
export function createSpeaker(
  synth: SpeechLike,
  Utter: new (text: string) => SpeechSynthesisUtterance
): Speak {
  let urgentBusy = false;
  let current = 0;
  let pendingNormal: string | null = null;

  const speakNow = (text: string, urgent: boolean) => {
    const u = new Utter(text);
    u.lang = 'he-IL';
    u.rate = 1.1;
    const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith('he'));
    if (voice) u.voice = voice;
    const id = ++current;
    urgentBusy = urgent;
    synth.cancel();
    u.onend = () => {
      if (id !== current) return;
      const wasUrgent = urgentBusy;
      urgentBusy = false;
      if (wasUrgent && pendingNormal !== null) {
        const next = pendingNormal;
        pendingNormal = null;
        speakNow(next, false);
      }
    };
    u.onerror = () => {
      if (id !== current) return;
      urgentBusy = false;
      pendingNormal = null;
    };
    synth.speak(u);
  };

  return (text, urgent = false) => {
    if (!text) return;
    if (!urgent && synth.speaking && urgentBusy) {
      pendingNormal = text;
      return;
    }
    pendingNormal = null;
    speakNow(text, urgent);
  };
}

/** The browser speaker, or a silent stub where TTS is missing. */
export function browserSpeaker(): Speak {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return () => undefined;
  return createSpeaker(window.speechSynthesis, window.SpeechSynthesisUtterance);
}

/**
 * iOS only lets speech start from a user gesture: speak an empty line inside
 * the tap that opens the camera.
 */
export function unlockSpeech(): void {
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(''));
    }
  } catch {
    // No speech on this device — the screen still shows every cue.
  }
}
