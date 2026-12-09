// ============================================================================
// formCheck/voice — what the camera says out loud, and when.
// ----------------------------------------------------------------------------
// Ported from IronM (github.com/thetahealth/ironm, Apache-2.0,
// ironm_agent/web/formcheck.js — createVoice / createSpeaker), in Hebrew.
// Three modes: 'mute' (silent), 'count' (rep numbers only), 'cue' (numbers +
// corrections). A fault that repeats is said once until it goes away; a good
// rep is just its number; holds announce every 10 seconds.
// ============================================================================

import type { FormEvent } from './analyser';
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

export interface Voice {
  mode: VoiceMode;
  hear(events: readonly FormEvent[]): void;
}

export function createVoice(speak: Speak, initial: VoiceMode = 'cue'): Voice {
  let mode: VoiceMode = initial;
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
          if (e.seconds % 10 === 0) say(`${e.seconds} שניות`);
          lastFault = null; // back in position: a new sag deserves a new cue
        } else if (e.type === 'rep') {
          const top = e.faults[0] ?? null;
          if (mode === 'cue' && top && top !== lastFault && !saidThisRep) {
            say(`${countWord(e.n)}, ${RULE[top].cue}`, true);
          } else say(countWord(e.n));
          lastFault = top;
          saidThisRep = false;
        } else if (e.type === 'set') {
          say(e.text, true);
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
      u.onend = () => {
        if (id === current) urgentBusy = false;
      };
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
