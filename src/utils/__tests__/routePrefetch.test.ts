import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const moduleLoads = vi.hoisted(() => ({
  workoutPlaceholder: vi.fn(),
  activeWorkout: vi.fn(),
  program: vi.fn(),
  workoutDetail: vi.fn(),
  templates: vi.fn(),
  progress: vi.fn(),
}));

vi.mock('../../router/WorkoutPlaceholder', () => {
  moduleLoads.workoutPlaceholder();
  return { WorkoutPlaceholder: () => null };
});
vi.mock('../../components/workout/ActiveWorkoutNew', () => {
  moduleLoads.activeWorkout();
  return { WorkoutContent: () => null };
});
vi.mock('../../pages/Program', () => {
  moduleLoads.program();
  return { default: () => null };
});
vi.mock('../../pages/WorkoutDetail', () => {
  moduleLoads.workoutDetail();
  return { default: () => null };
});
vi.mock('../../pages/Templates', () => {
  moduleLoads.templates();
  return { default: () => null };
});
vi.mock('../../pages/Progress', () => {
  moduleLoads.progress();
  return { default: () => null };
});

import {
  DEFAULT_IDLE_PREFETCH_ROUTES,
  normalizePrefetchKey,
  prefetchRoute,
  resetPrefetchedRoutes,
  routePrefetchMap,
  scheduleIdlePrefetch,
} from '../routePrefetch';

interface MutableWindow {
  requestIdleCallback?:
    | ((callback: IdleRequestCallback, options?: IdleRequestOptions) => number)
    | undefined;
  cancelIdleCallback?: ((handle: number) => void) | undefined;
}

const originalConnectionDescriptor = Object.getOwnPropertyDescriptor(navigator, 'connection');
const originalRequestIdleCallback = (window as MutableWindow).requestIdleCallback;
const originalCancelIdleCallback = (window as MutableWindow).cancelIdleCallback;

function setConnection(connection: { saveData?: boolean; effectiveType?: string } | undefined) {
  Object.defineProperty(navigator, 'connection', {
    configurable: true,
    value: connection,
  });
}

function restoreGlobals() {
  if (originalConnectionDescriptor) {
    Object.defineProperty(navigator, 'connection', originalConnectionDescriptor);
  } else {
    Reflect.deleteProperty(navigator, 'connection');
  }
  const win = window as MutableWindow;
  if (originalRequestIdleCallback) {
    win.requestIdleCallback = originalRequestIdleCallback;
  } else {
    win.requestIdleCallback = undefined;
  }
  if (originalCancelIdleCallback) {
    win.cancelIdleCallback = originalCancelIdleCallback;
  } else {
    win.cancelIdleCallback = undefined;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.restoreAllMocks();
  resetPrefetchedRoutes();
  setConnection(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  restoreGlobals();
});

describe('normalizePrefetchKey', () => {
  it('normalizes root, dynamic workout/detail params, queries, and hashes', () => {
    expect(normalizePrefetchKey('/')).toBe('/');
    expect(normalizePrefetchKey('')).toBe('/');
    expect(normalizePrefetchKey('/workout')).toBe('/workout');
    expect(normalizePrefetchKey('/workout/123')).toBe('/workout');
    expect(normalizePrefetchKey('/workout/tpl-push?auto=1')).toBe('/workout');
    expect(normalizePrefetchKey('/detail/abc')).toBe('/detail');
    expect(normalizePrefetchKey('/detail/abc#sets')).toBe('/detail');
    expect(normalizePrefetchKey('/program')).toBe('/program');
    expect(normalizePrefetchKey('/templates?tab=saved')).toBe('/templates');
  });
});

describe('prefetchRoute', () => {
  it('warms both WorkoutPlaceholder and ActiveWorkoutNew for /workout, plus /program and /detail', async () => {
    await routePrefetchMap['/workout']?.();
    await routePrefetchMap['/program']?.();
    await routePrefetchMap['/detail']?.();

    expect(moduleLoads.workoutPlaceholder).toHaveBeenCalledTimes(1);
    expect(moduleLoads.activeWorkout).toHaveBeenCalledTimes(1);
    expect(moduleLoads.program).toHaveBeenCalledTimes(1);
    expect(moduleLoads.workoutDetail).toHaveBeenCalledTimes(1);
  });

  it('deduplicates repeated prefetches across normalized /workout and /detail paths', () => {
    const workoutSpy = vi.spyOn(routePrefetchMap, '/workout').mockResolvedValue({});
    const detailSpy = vi.spyOn(routePrefetchMap, '/detail').mockResolvedValue({});

    prefetchRoute('/workout');
    prefetchRoute('/workout/123');
    prefetchRoute('/workout/456?from=home');
    prefetchRoute('/detail/abc');
    prefetchRoute('/detail/xyz#summary');

    expect(workoutSpy).toHaveBeenCalledTimes(1);
    expect(detailSpy).toHaveBeenCalledTimes(1);
  });

  it('allows retry after a transient prefetch failure', async () => {
    const programSpy = vi
      .spyOn(routePrefetchMap, '/program')
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce({});

    prefetchRoute('/program');
    await vi.advanceTimersByTimeAsync(0);
    prefetchRoute('/program');

    expect(programSpy).toHaveBeenCalledTimes(2);
  });
});

describe('scheduleIdlePrefetch', () => {
  it('skips prefetching when navigator.connection.saveData is true', () => {
    setConnection({ saveData: true, effectiveType: '4g' });
    const workoutSpy = vi.spyOn(routePrefetchMap, '/workout').mockResolvedValue({});

    const cancel = scheduleIdlePrefetch();
    vi.advanceTimersByTime(10_000);
    cancel();

    expect(workoutSpy).not.toHaveBeenCalled();
  });

  it.each(['slow-2g', '2g'] as const)('skips prefetching on %s connections', (effectiveType) => {
    setConnection({ saveData: false, effectiveType });
    const workoutSpy = vi.spyOn(routePrefetchMap, '/workout').mockResolvedValue({});

    const cancel = scheduleIdlePrefetch();
    vi.advanceTimersByTime(10_000);
    cancel();

    expect(workoutSpy).not.toHaveBeenCalled();
  });

  it('staggers top solo routes via requestIdleCallback when supported and cancels cleanly', () => {
    setConnection({ saveData: false, effectiveType: '4g' });
    const workoutSpy = vi.spyOn(routePrefetchMap, '/workout').mockResolvedValue({});
    const templatesSpy = vi.spyOn(routePrefetchMap, '/templates').mockResolvedValue({});
    const progressSpy = vi.spyOn(routePrefetchMap, '/progress').mockResolvedValue({});

    let nextIdleId = 1;
    const idleCallbacks = new Map<number, IdleRequestCallback>();
    const requestIdleSpy = vi.fn((cb: IdleRequestCallback) => {
      const id = nextIdleId++;
      idleCallbacks.set(id, cb);
      return id;
    });
    const cancelIdleSpy = vi.fn((id: number) => {
      idleCallbacks.delete(id);
    });
    const win = window as MutableWindow;
    win.requestIdleCallback = requestIdleSpy;
    win.cancelIdleCallback = cancelIdleSpy;

    const flushIdle = () => {
      const entries = [...idleCallbacks.entries()];
      idleCallbacks.clear();
      for (const [, cb] of entries) {
        cb({ didTimeout: false, timeRemaining: () => 50 });
      }
    };

    const cancel = scheduleIdlePrefetch();
    expect(DEFAULT_IDLE_PREFETCH_ROUTES).toEqual(['/workout', '/templates', '/progress']);
    expect(requestIdleSpy).toHaveBeenCalledWith(expect.any(Function), { timeout: 2500 });
    expect(workoutSpy).not.toHaveBeenCalled();

    // First idle slice warms /workout only.
    flushIdle();
    expect(workoutSpy).toHaveBeenCalledTimes(1);
    expect(templatesSpy).not.toHaveBeenCalled();
    expect(progressSpy).not.toHaveBeenCalled();

    // After 400ms stagger + next idle slice, /templates warms.
    vi.advanceTimersByTime(400);
    flushIdle();
    expect(templatesSpy).toHaveBeenCalledTimes(1);
    expect(progressSpy).not.toHaveBeenCalled();

    // Cleanup before /progress slice cancels pending timer/idle work.
    vi.advanceTimersByTime(400);
    expect(idleCallbacks.size).toBe(1);
    cancel();
    expect(cancelIdleSpy).toHaveBeenCalledTimes(1);
    flushIdle();
    expect(progressSpy).not.toHaveBeenCalled();
  });

  it('falls back to 1500ms timeout + 400ms stagger when requestIdleCallback is unavailable', () => {
    const win = window as MutableWindow;
    win.requestIdleCallback = undefined;
    win.cancelIdleCallback = undefined;

    const workoutSpy = vi.spyOn(routePrefetchMap, '/workout').mockResolvedValue({});
    const templatesSpy = vi.spyOn(routePrefetchMap, '/templates').mockResolvedValue({});
    const progressSpy = vi.spyOn(routePrefetchMap, '/progress').mockResolvedValue({});

    const cancel = scheduleIdlePrefetch();

    vi.advanceTimersByTime(1499);
    expect(workoutSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(workoutSpy).toHaveBeenCalledTimes(1);
    expect(templatesSpy).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(templatesSpy).toHaveBeenCalledTimes(1);
    expect(progressSpy).not.toHaveBeenCalled();

    // Cancel before the final 400ms timer fires.
    cancel();
    vi.advanceTimersByTime(1000);
    expect(progressSpy).not.toHaveBeenCalled();
  });
});
