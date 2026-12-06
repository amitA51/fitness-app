import { type ReactNode, type RefObject, createContext, useContext, useMemo } from 'react';

export interface ScrollContainerContextValue {
  /** Ref to the active `#main-content` scroll container inside `AppShell`, or `null` outside it. */
  mainRef: RefObject<HTMLElement | null> | null;
}

const DEFAULT_VALUE: ScrollContainerContextValue = { mainRef: null };

const ScrollContainerContext = createContext<ScrollContainerContextValue>(DEFAULT_VALUE);

export interface ScrollContainerProviderProps {
  mainRef: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/**
 * Exposes `AppShell`'s `<main id="main-content">` ref so scroll-linked chrome
 * (`PageHeader`, `BottomNav`) binds to the actual scroll container instead of `window`.
 */
export function ScrollContainerProvider({ mainRef, children }: ScrollContainerProviderProps) {
  const value = useMemo<ScrollContainerContextValue>(() => ({ mainRef }), [mainRef]);
  return (
    <ScrollContainerContext.Provider value={value}>{children}</ScrollContainerContext.Provider>
  );
}

/**
 * Returns the active scroll container ref when mounted inside `AppShell`, or
 * `{ mainRef: null }` on standalone pages and isolated unit tests.
 */
export function useScrollContainer(): ScrollContainerContextValue {
  return useContext(ScrollContainerContext);
}

export default ScrollContainerContext;
