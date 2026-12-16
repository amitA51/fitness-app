// ============================================================================
// formCheck/voice — what the camera says out loud, and when.
// ----------------------------------------------------------------------------
// Ported from IronM (github.com/thetahealth/ironm, Apache-2.0,
// ironm_agent/web/formcheck.js — createVoice / createSpeaker), in Hebrew.
// Three modes: 'mute' (silent), 'count' (rep numbers only), 'cue' (numbers +
// corrections). A fault that repeats is said once until it goes away; a good
// rep is just its number; holds announce every 10 seconds.
// ============================================================================

import type { FormEvent, SetEvent } from './analyser';
import { RULE, type RuleId } from './rules';

export type VoiceMode = 'mute' | 'count' | 'cue';
export type Speak = (text: string, urgent?: boolean) => void;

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

export function createVoice(speak: Speak, initial: VoiceMode = 'cue'): Voice {
  let mode: VoiceMode = initial;
  let offset = 0;
  let lastFault: RuleId | null = null;
  let saidThisRep = false;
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
        if (e.type === 'start') say('יאללה, מתחילים');
        else if (e.type === 'cue') {
          if (mode === 'cue' && e.id !== lastFault) {
            say(RULE[e.id].cue, true);
            lastFault = e.id;
            saidThisRep = true;
          }
        } else if (e.type === 'tick') {
          const seconds = offset + e.seconds;
          if (seconds % 10 === 0) say(`${seconds} שניות`);
          lastFault = null; // back in position: a new sag deserves a new cue
        } else if (e.type === 'rep') {
          const top = e.faults[0] ?? null;
          const n = offset + e.n;
          if (mode === 'cue' && top && top !== lastFault && !saidThisRep) {
            say(`${countWord(n)}, ${RULE[top].cue}`, true);
          } else say(countWord(n));
          lastFault = top;
          saidThisRep = false;
        } else if (e.type === 'set') {
          say(totalText(e, offset), true);
          lastFault = null;
        }
      }
    },
  };
}

interface SpeechLike {
  readonly speaking: boolean;
  cancel(): void;
  speak(u: SpeechSynthesisUtterance): void;
  getVoices(): SpeechSynthesisVoice[];
}

/**
 * Hebrew speech queue. A new line normally replaces an unfinished one (so
 * speech never lags behind the set), but while a cue or summary is being
 * spoken a plain rep number waits instead of interrupting it.
 */
export function createSpeaker(
  synth: SpeechLike,
  Utter: new (text: string) => SpeechSynthesisUtterance
): Speak {
  let urgentBusy = false;
  let current = 0;
  return (text, urgent = false) => {
    const u = new Utter(text);
    u.lang = 'he-IL';
    u.rate = 1.1;
    const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith('he'));
    if (voice) u.voice = voice;
    if (urgent || !(synth.speaking && urgentBusy)) {
      synth.cancel();
      urgentBusy = urgent;
      const id = ++current;
      const done = () => {
        if (id === current) urgentBusy = false;
      };
      u.onend = done;
      u.onerror = done;
    }
    synth.speak(u);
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
