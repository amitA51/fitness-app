// ============================================================================
// SPARKOS FITNESS - Audio Utilities
// ============================================================================

import { logger } from './logger';

// Single lazy module-level AudioContext — reused across all beeps.
let _audioCtx: AudioContext | null = null;

// Module-level sound toggle (mirrors the haptics pattern). When disabled,
// every audio function in this file is a no-op. Synced from SettingsContext
// based on workoutSettings.soundEnabled.
let _soundEnabled = true;

/**
 * Set the global "audio enabled" flag. Call this from a settings sync
 * effect to gate all audio output without touching every call site.
 */
export const setSoundEnabled = (enabled: boolean): void => {
  _soundEnabled = enabled;
};

/** Read-only accessor for diagnostics/tests. */
export const isSoundEnabled = (): boolean => _soundEnabled;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (_audioCtx) {
    if (_audioCtx.state === 'suspended') {
      _audioCtx.resume().catch(() => {});
    }
    return _audioCtx;
  }
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return null;
  _audioCtx = new AudioContextClass();
  return _audioCtx;
}

/**
 * Warm up / resume the shared AudioContext from inside a user gesture.
 *
 * Mobile browsers (iOS Safari, Chrome Android) start an AudioContext in the
 * "suspended" state and only allow it to resume during a user interaction. If
 * the first beep is a rest-timer countdown — which fires from a `setInterval`,
 * NOT a tap — it is silently dropped because the context never resumed. Calling
 * this on an early workout gesture (e.g. completing the first set) means later
 * timer-driven beeps actually play, and through whatever output the OS has
 * active (built-in speaker, wired, or Bluetooth headphones).
 *
 * Safe to call repeatedly; it's a no-op once the context is running.
 */
export const unlockAudio = (): void => {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  } catch {
    // Audio simply stays locked; non-fatal.
  }
};

// Play a beep sound
export const playBeep = (frequency = 800, duration = 200): void => {
  if (!_soundEnabled) return;
  try {
    const audioContext = getAudioContext();
    if (!audioContext) return;

    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    const safeDurationSec = Math.max(0.01, (Number.isFinite(duration) ? duration : 200) / 1000);
    const now = audioContext.currentTime;

    oscillator.frequency.value = frequency;
    oscillator.type = 'sine';

    gainNode.gain.setValueAtTime(0.3, now);
    gainNode.gain.exponentialRampToValueAtTime(0.01, now + safeDurationSec);

    oscillator.onended = () => {
      oscillator.disconnect();
      gainNode.disconnect();
    };

    oscillator.start(now);
    oscillator.stop(now + safeDurationSec);
  } catch (e) {
    logger.app.warn('Audio playback failed', e);
  }
};

// Play rest timer end sound
export const playRestEndSound = (): void => {
  playBeep(1000, 300);
  setTimeout(() => playBeep(1200, 200), 150);
};

// Play set complete sound
export const playSetCompleteSound = (): void => {
  playBeep(600, 150);
};

// Play workout complete sound
export const playWorkoutCompleteSound = (): void => {
  playBeep(800, 200);
  setTimeout(() => playBeep(1000, 200), 200);
  setTimeout(() => playBeep(1200, 300), 400);
};

// Voice countdown
export const speakCountdown = (number: number): void => {
  if (!_soundEnabled || typeof window === 'undefined') return;
  if ('speechSynthesis' in window) {
    const utterance = new SpeechSynthesisUtterance(number.toString());
    utterance.lang = 'he-IL';
    utterance.rate = 1.2;
    speechSynthesis.speak(utterance);
  }
};

// Play success sound (for celebrations, PRs)
export const playSuccess = (): void => {
  playBeep(800, 200);
  setTimeout(() => playBeep(1000, 200), 150);
};

// Play ding sound (for timer countdown)
export const playDing = (): void => {
  playBeep(1000, 150);
};

// Speak text (for voice feedback)
export const speak = (text: string, lang = 'he-IL'): void => {
  if (!_soundEnabled || typeof window === 'undefined') return;
  if ('speechSynthesis' in window) {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 1.0;
    speechSynthesis.speak(utterance);
  }
};

// Play heartbeat sound (for rest timer)
export const playHeartbeat = (): void => {
  playBeep(60, 100);
  setTimeout(() => playBeep(60, 100), 150);
};
