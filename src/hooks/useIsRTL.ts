import { useSyncExternalStore } from 'react';

type Listener = () => void;

const listeners = new Set<Listener>();
let observer: MutationObserver | null = null;
let lastNotified = true;

function readIsRTL(): boolean {
  return typeof document === 'undefined' ? true : document.dir === 'rtl';
}

function notifyIfChanged(): void {
  const next = readIsRTL();
  if (next === lastNotified) return;
  lastNotified = next;
  for (const listener of listeners) {
    listener();
  }
}

function startListening(): void {
  lastNotified = readIsRTL();
  if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(notifyIfChanged);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['dir'],
    });
  }
}

function stopListening(): void {
  if (observer) {
    observer.disconnect();
    observer = null;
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

function getServerSnapshot(): boolean {
  return true;
}

/**
 * Reactive boolean for the document's writing direction.
 *
 * Returns `true` when `document.dir === 'rtl'` (the SparkOS default, Hebrew),
 * `false` otherwise. SSR-safe: defaults to `true` when `document` is absent so
 * server-rendered markup matches the Hebrew-first client. Subscribes to the
 * `<html dir>` attribute via a shared reference-counted MutationObserver, so a
 * runtime language/direction switch updates every consumer without a manual
 * refresh or duplicate observers.
 *
 * Prefer CSS logical properties (`inset-inline-*`, `margin-inline-*`,
 * `text-align: start`) for layout. Reach for this hook only when JS must branch
 * on direction (e.g. swipe sign, transform offsets, icon mirroring).
 *
 * @example
 * const isRTL = useIsRTL();
 * const exitX = isRTL ? -24 : 24;
 */
export function useIsRTL(): boolean {
  return useSyncExternalStore(subscribe, readIsRTL, getServerSnapshot);
}

export default useIsRTL;
