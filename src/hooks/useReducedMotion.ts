// ============================================================================
// useReducedMotion — the single motion-suppression signal for the whole app
// ============================================================================
// There are TWO independent sources of "please calm down":
//   1. the OS/browser preference (`prefers-reduced-motion: reduce`)
//   2. the in-app Settings toggle "הפחתת אנימציות", which SettingsContext
//      reflects onto `<html class="reduce-motion">`
//
// We deliberately read source (2) from the DOM class rather than from
// SettingsContext: components such as the login screen, AgeGate and error
// boundaries render OUTSIDE SettingsProvider, and a context read there would
// throw. The class is already the app-wide source of truth.
//
// Both signals are backed by ONE module-level `useSyncExternalStore` store with
// ONE shared `MutationObserver` on `document.documentElement` and ONE shared
// `matchMedia` listener — active only while at least one component subscribes,
// and cleanly torn down when subscriber count drops to zero.
// ============================================================================

import { useSyncExternalStore } from 'react';

const REDUCE_MOTION_CLASS = 'reduce-motion';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

type Listener = () => void;

const listeners = new Set<Listener>();
let observer: MutationObserver | null = null;
let mediaQueryList: MediaQueryList | null = null;
let cachedMatchMedia: typeof window.matchMedia | null = null;
let currentSnapshot = false;

function getMediaQueryList(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return null;
  }
  if (mediaQueryList && cachedMatchMedia === window.matchMedia) {
    return mediaQueryList;
  }
  cachedMatchMedia = window.matchMedia;
  mediaQueryList = window.matchMedia(REDUCED_MOTION_QUERY);
  return mediaQueryList;
}

function readDomPreference(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains(REDUCE_MOTION_CLASS);
}

function readOsPreference(): boolean {
  return getMediaQueryList()?.matches ?? false;
}

function computeSnapshot(): boolean {
  return readDomPreference() || readOsPreference();
}

function notifyIfChanged(): void {
  const next = computeSnapshot();
  if (next === currentSnapshot) return;
  currentSnapshot = next;
  for (const listener of listeners) {
    listener();
  }
}

function startListening(): void {
  const mql = getMediaQueryList();
  if (mql) {
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', notifyIfChanged);
    } else if (typeof mql.addListener === 'function') {
      mql.addListener(notifyIfChanged);
    }
  }

  if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(notifyIfChanged);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
  }

  currentSnapshot = computeSnapshot();
}

function stopListening(): void {
  if (observer) {
    observer.disconnect();
    observer = null;
  }

  if (mediaQueryList) {
    if (typeof mediaQueryList.removeEventListener === 'function') {
      mediaQueryList.removeEventListener('change', notifyIfChanged);
    } else if (typeof mediaQueryList.removeListener === 'function') {
      mediaQueryList.removeListener(notifyIfChanged);
    }
    mediaQueryList = null;
    cachedMatchMedia = null;
  }
}

function subscribe(listener: Listener): () => void {
  const wasEmpty = listeners.size === 0;
  listeners.add(listener);
  if (wasEmpty) {
    startListening();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopListening();
    }
  };
}

function getSnapshot(): boolean {
  if (listeners.size === 0) {
    return computeSnapshot();
  }
  return currentSnapshot;
}

function getServerSnapshot(): boolean {
  return false;
}

/**
 * True when motion should be suppressed, honouring the OS preference OR the
 * in-app Settings toggle. Prefer this over Framer's `useReducedMotion`.
 */
export const useReducedMotion = (): boolean =>
  useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

/** Framer's `reducedMotion` prop value derived from the same combined signal. */
export const useMotionConfigMode = (): 'always' | 'user' => {
  const reduced = useReducedMotion();
  return reduced ? 'always' : 'user';
};
