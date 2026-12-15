import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useIsRTL } from '../useIsRTL';
import { useMediaQuery } from '../useMediaQuery';

const RealMutationObserver = globalThis.MutationObserver;
const RealMatchMedia = window.matchMedia;

let observerInstances: TrackingMutationObserver[] = [];

class TrackingMutationObserver {
  private readonly inner: MutationObserver;
  readonly observe = vi.fn((target: Node, options?: MutationObserverInit) => {
    this.inner.observe(target, options);
  });
  readonly disconnect = vi.fn(() => {
    this.inner.disconnect();
  });
  readonly takeRecords = () => this.inner.takeRecords();

  constructor(callback: MutationCallback) {
    this.inner = new RealMutationObserver(callback);
    observerInstances.push(this);
  }
}

describe('useIsRTL', () => {
  beforeEach(() => {
    observerInstances = [];
    document.dir = 'rtl';
    globalThis.MutationObserver = TrackingMutationObserver as unknown as typeof MutationObserver;
  });

  afterEach(() => {
    cleanup();
    document.dir = 'rtl';
    globalThis.MutationObserver = RealMutationObserver;
  });

  it('shares one MutationObserver across consumers and reacts to dir changes', async () => {
    const first = renderHook(() => useIsRTL());
    const second = renderHook(() => useIsRTL());

    expect(first.result.current).toBe(true);
    expect(second.result.current).toBe(true);
    expect(observerInstances).toHaveLength(1);

    act(() => {
      document.dir = 'ltr';
    });

    await waitFor(() => {
      expect(first.result.current).toBe(false);
      expect(second.result.current).toBe(false);
    });

    first.unmount();
    expect(observerInstances[0]?.disconnect).not.toHaveBeenCalled();

    second.unmount();
    expect(observerInstances[0]?.disconnect).toHaveBeenCalledTimes(1);
  });
});

describe('useMediaQuery', () => {
  afterEach(() => {
    cleanup();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: RealMatchMedia,
    });
  });

  it('subscribes to matchMedia changes, switches queries synchronously, and cleans up', () => {
    const state = new Map<string, boolean>([
      ['(min-width: 1024px)', false],
      ['(min-width: 640px)', true],
    ]);
    const listenersByQuery = new Map<string, Set<() => void>>();

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn((query: string) => {
        if (!listenersByQuery.has(query)) listenersByQuery.set(query, new Set());
        const set = listenersByQuery.get(query) as Set<() => void>;
        return {
          get matches() {
            return state.get(query) ?? false;
          },
          media: query,
          addEventListener: vi.fn((_type: string, cb: () => void) => set.add(cb)),
          removeEventListener: vi.fn((_type: string, cb: () => void) => set.delete(cb)),
        } as unknown as MediaQueryList;
      }),
    });

    const { result, rerender, unmount } = renderHook(({ q }) => useMediaQuery(q), {
      initialProps: { q: '(min-width: 1024px)' },
    });

    expect(result.current).toBe(false);
    expect(listenersByQuery.get('(min-width: 1024px)')?.size).toBe(1);

    act(() => {
      state.set('(min-width: 1024px)', true);
      for (const cb of listenersByQuery.get('(min-width: 1024px)') ?? []) cb();
    });
    expect(result.current).toBe(true);

    rerender({ q: '(min-width: 640px)' });
    expect(result.current).toBe(true);
    expect(listenersByQuery.get('(min-width: 1024px)')?.size).toBe(0);
    expect(listenersByQuery.get('(min-width: 640px)')?.size).toBe(1);

    unmount();
    expect(listenersByQuery.get('(min-width: 640px)')?.size).toBe(0);
  });

  it('falls back to legacy addListener/removeListener when addEventListener is absent', () => {
    let matches = false;
    const legacyListeners = new Set<() => void>();
    const addListener = vi.fn((cb: () => void) => legacyListeners.add(cb));
    const removeListener = vi.fn((cb: () => void) => legacyListeners.delete(cb));

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn(
        (query: string) =>
          ({
            get matches() {
              return matches;
            },
            media: query,
            addListener,
            removeListener,
          }) as unknown as MediaQueryList
      ),
    });

    const { result, unmount } = renderHook(() => useMediaQuery('(min-width: 1024px)'));
    expect(result.current).toBe(false);
    expect(addListener).toHaveBeenCalledTimes(1);

    act(() => {
      matches = true;
      for (const cb of legacyListeners) cb();
    });
    expect(result.current).toBe(true);

    unmount();
    expect(removeListener).toHaveBeenCalledTimes(1);
  });
});
