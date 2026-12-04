import { useEffect, useState } from 'react';

/**
 * Reactive CSS media-query hook.
 * Returns `false` in SSR and in jsdom test environments where `matchMedia` is
 * absent or defaults to non-matching, preserving mobile-first unit test contracts.
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mediaQuery = window.matchMedia(query);
    const update = () => setMatches(mediaQuery.matches);
    update();
    mediaQuery.addEventListener?.('change', update);
    return () => {
      mediaQuery.removeEventListener?.('change', update);
    };
  }, [query]);

  return matches;
}

/** True on desktop viewports (>= 1024px) where the persistent RTL sidebar & split layouts activate. */
export function useIsDesktop(): boolean {
  return useMediaQuery('(min-width: 1024px)');
}

/** True when the primary input is a mouse/trackpad (fine pointer with hover). */
export function useIsFinePointer(): boolean {
  return useMediaQuery('(hover: hover) and (pointer: fine)');
}
