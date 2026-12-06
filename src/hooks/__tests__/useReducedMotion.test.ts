import { act, cleanup, render, renderHook, waitFor } from '@testing-library/react';
import { Fragment, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMotionConfigMode, useReducedMotion } from '../useReducedMotion';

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

function installMockMatchMedia(initialMatches = false) {
  let matches = initialMatches;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();

  const mql = {
    get matches() {
      return matches;
    },
    media: '(prefers-reduced-motion: reduce)',
    onchange: null,
    addEventListener: vi.fn((type: string, cb: EventListenerOrEventListenerObject) => {
      if (type === 'change' && typeof cb === 'function') {
        listeners.add(cb as (event: MediaQueryListEvent) => void);
      }
    }),
    removeEventListener: vi.fn((type: string, cb: EventListenerOrEventListenerObject) => {
      if (type === 'change' && typeof cb === 'function') {
        listeners.delete(cb as (event: MediaQueryListEvent) => void);
      }
    }),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => true),
  } as unknown as MediaQueryList;

  const matchMediaMock = vi.fn(() => mql);
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: matchMediaMock,
  });

  const setMatches = (next: boolean) => {
    matches = next;
    const event = { matches: next, media: mql.media } as MediaQueryListEvent;
    for (const cb of listeners) {
      cb(event);
    }
  };

  return { mql, matchMediaMock, listeners, setMatches };
}

describe('useReducedMotion', () => {
  beforeEach(() => {
    observerInstances = [];
    document.documentElement.className = '';
    globalThis.MutationObserver = TrackingMutationObserver as unknown as typeof MutationObserver;
  });

  afterEach(() => {
    // Unmount all subscribers first so the shared store cleanly tears down
    // before globals are restored.
    cleanup();
    document.documentElement.className = '';
    globalThis.MutationObserver = RealMutationObserver;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: RealMatchMedia,
    });
  });

  it('shares one MutationObserver and one matchMedia listener across consumers', () => {
    const media = installMockMatchMedia(false);

    function Consumer({ index }: { index: number }) {
      const reduced = useReducedMotion();
      return createElement('span', { 'data-testid': `consumer-${index}` }, String(reduced));
    }

    const { unmount } = render(
      createElement(
        Fragment,
        null,
        Array.from({ length: 12 }, (_, i) => createElement(Consumer, { key: i, index: i }))
      )
    );

    expect(observerInstances).toHaveLength(1);
    expect(observerInstances[0]?.observe).toHaveBeenCalledTimes(1);
    expect(observerInstances[0]?.observe).toHaveBeenCalledWith(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    expect(media.matchMediaMock).toHaveBeenCalledTimes(1);
    expect(media.mql.addEventListener).toHaveBeenCalledTimes(1);
    expect(media.listeners.size).toBe(1);

    unmount();

    expect(observerInstances[0]?.disconnect).toHaveBeenCalledTimes(1);
    expect(media.mql.removeEventListener).toHaveBeenCalledTimes(1);
    expect(media.listeners.size).toBe(0);
  });

  it('keeps the shared observer active until the very last subscriber unmounts', () => {
    const media = installMockMatchMedia(false);

    const first = renderHook(() => useReducedMotion());
    const second = renderHook(() => useReducedMotion());

    expect(observerInstances).toHaveLength(1);
    expect(observerInstances[0]?.disconnect).not.toHaveBeenCalled();

    first.unmount();
    expect(observerInstances[0]?.disconnect).not.toHaveBeenCalled();
    expect(media.listeners.size).toBe(1);

    second.unmount();
    expect(observerInstances[0]?.disconnect).toHaveBeenCalledTimes(1);
    expect(media.listeners.size).toBe(0);

    // Re-subscribing after reaching zero subscribers cleanly starts a fresh observer.
    const third = renderHook(() => useReducedMotion());
    expect(observerInstances).toHaveLength(2);
    expect(media.listeners.size).toBe(1);
    third.unmount();
    expect(observerInstances[1]?.disconnect).toHaveBeenCalledTimes(1);
  });

  it('reacts to html.reduce-motion class toggles across all subscribers', async () => {
    installMockMatchMedia(false);

    const a = renderHook(() => useReducedMotion());
    const b = renderHook(() => useReducedMotion());

    expect(a.result.current).toBe(false);
    expect(b.result.current).toBe(false);

    act(() => {
      document.documentElement.classList.add('reduce-motion');
    });

    await waitFor(() => {
      expect(a.result.current).toBe(true);
      expect(b.result.current).toBe(true);
    });

    act(() => {
      document.documentElement.classList.remove('reduce-motion');
    });

    await waitFor(() => {
      expect(a.result.current).toBe(false);
      expect(b.result.current).toBe(false);
    });
  });

  it('ignores unrelated html class mutations without extra re-renders', async () => {
    installMockMatchMedia(false);

    let renders = 0;
    renderHook(() => {
      renders++;
      return useReducedMotion();
    });

    expect(renders).toBe(1);

    await act(async () => {
      document.documentElement.classList.add('page-dashboard');
      document.documentElement.classList.remove('page-dashboard');
      document.documentElement.classList.add('page-workout');
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(renders).toBe(1);
  });

  it('reacts to prefers-reduced-motion changes and updates useMotionConfigMode', () => {
    const media = installMockMatchMedia(false);

    const motion = renderHook(() => useReducedMotion());
    const mode = renderHook(() => useMotionConfigMode());

    expect(motion.result.current).toBe(false);
    expect(mode.result.current).toBe('user');

    act(() => {
      media.setMatches(true);
    });

    expect(motion.result.current).toBe(true);
    expect(mode.result.current).toBe('always');

    act(() => {
      media.setMatches(false);
    });

    expect(motion.result.current).toBe(false);
    expect(mode.result.current).toBe('user');
  });

  it('combines OS preference and in-app class with logical OR', async () => {
    const media = installMockMatchMedia(true);
    const { result } = renderHook(() => useReducedMotion());

    expect(result.current).toBe(true);

    act(() => {
      document.documentElement.classList.add('reduce-motion');
      media.setMatches(false);
    });

    expect(result.current).toBe(true);

    act(() => {
      document.documentElement.classList.remove('reduce-motion');
    });

    await waitFor(() => {
      expect(result.current).toBe(false);
    });
  });
});
