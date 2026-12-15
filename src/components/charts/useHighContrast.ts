// ============================================================================
// useHighContrast — reactive high-contrast detection for SVG/canvas surfaces
// ============================================================================
// Tracks both in-app Settings high-contrast classes (`html.high-contrast` and
// `html.a11y-contrast-high`) and the OS `(prefers-contrast: more)` media query.
// Single shared MutationObserver + matchMedia subscription via useSyncExternalStore.
// ============================================================================

import { useSyncExternalStore } from 'react';

const HC_CLASSES = ['high-contrast', 'a11y-contrast-high'] as const;
const HC_MEDIA_QUERY = '(prefers-contrast: more)';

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
  mediaQueryList = window.matchMedia(HC_MEDIA_QUERY);
  return mediaQueryList;
}

function readDomPreference(): boolean {
  if (typeof document === 'undefined') return false;
  const cl = document.documentElement.classList;
  return HC_CLASSES.some((c) => cl.contains(c));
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

export const useHighContrast = (): boolean =>
  useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
