// ============================================================================
// useMeasuredViewWidth — ResizeObserver-backed element width hook built on
// useSyncExternalStore + callback ref (zero useEffect, SSR/jsdom/StrictMode safe).
// ============================================================================

import { useCallback, useState, useSyncExternalStore } from 'react';

interface WidthStore {
  width: number;
  el: HTMLElement | null;
  observer: ResizeObserver | null;
  listeners: Set<() => void>;
}

function disconnectObserver(store: WidthStore): void {
  if (store.observer) {
    store.observer.disconnect();
    store.observer = null;
  }
}

export function useMeasuredViewWidth(
  fallbackWidth: number,
  horizontalInset = 24,
  minWidth = 200
): {
  ref: (node: HTMLDivElement | null) => void;
  viewWidth: number;
} {
  const [store] = useState<WidthStore>(() => ({
    width: fallbackWidth,
    el: null,
    observer: null,
    listeners: new Set(),
  }));

  const attachObserver = useCallback(() => {
    if (!store.el || store.observer || typeof ResizeObserver === 'undefined') return;
    const el = store.el;
    const ro = new ResizeObserver(() => {
      const inner = Math.round(el.clientWidth - horizontalInset);
      if (inner >= minWidth && Math.abs(store.width - inner) >= 2) {
        store.width = inner;
        for (const listener of store.listeners) {
          listener();
        }
      }
    });
    ro.observe(el);
    store.observer = ro;
  }, [store, horizontalInset, minWidth]);

  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      disconnectObserver(store);
      store.el = node;
      if (node && store.listeners.size > 0) {
        attachObserver();
      }
    },
    [store, attachObserver]
  );

  const subscribe = useCallback(
    (listener: () => void) => {
      store.listeners.add(listener);
      attachObserver();
      return () => {
        store.listeners.delete(listener);
        if (store.listeners.size === 0) {
          disconnectObserver(store);
        }
      };
    },
    [store, attachObserver]
  );

  const getSnapshot = useCallback(() => store.width, [store]);
  const getServerSnapshot = useCallback(() => fallbackWidth, [fallbackWidth]);

  const viewWidth = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return { ref, viewWidth };
}
