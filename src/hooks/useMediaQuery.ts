import { useCallback, useSyncExternalStore } from 'react';

const getServerSnapshot = (): boolean => false;

/**
 * Reactive CSS media-query hook backed by `useSyncExternalStore`.
 * Returns `false` in SSR and in jsdom test environments where `matchMedia` is
 * absent or defaults to non-matching, preserving mobile-first unit test contracts.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return () => {};
      }
      const mediaQuery = window.matchMedia(query);
      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', onStoreChange);
        return () => {
          mediaQuery.removeEventListener('change', onStoreChange);
        };
      }
      if (typeof mediaQuery.addListener === 'function') {
        mediaQuery.addListener(onStoreChange);
        return () => {
          mediaQuery.removeListener(onStoreChange);
        };
      }
      return () => {};
    },
    [query]
  );

  const getSnapshot = useCallback(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(query).matches;
  }, [query]);

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** True on desktop viewports (>= 1024px) where the persistent RTL sidebar & split layouts activate. */
export function useIsDesktop(): boolean {
  return useMediaQuery('(min-width: 1024px)');
}

/** True when the primary input is a mouse/trackpad (fine pointer with hover). */
export function useIsFinePointer(): boolean {
  return useMediaQuery('(hover: hover) and (pointer: fine)');
}
