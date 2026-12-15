// ============================================================================
// COACH PLATFORM — useAsyncData hook
// ============================================================================

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

interface AsyncState<T> {
  data: T;
  error: string | null;
  settledKey: string | null;
  settledTick: number;
}

type AsyncAction<T> =
  | { type: 'success'; data: T; key: string; tick: number }
  | { type: 'error'; error: string; key: string; tick: number }
  | { type: 'silentSuccess'; data: T };

function asyncReducer<T>(state: AsyncState<T>, action: AsyncAction<T>): AsyncState<T> {
  switch (action.type) {
    case 'success':
      return {
        data: action.data,
        error: null,
        settledKey: action.key,
        settledTick: action.tick,
      };
    case 'error':
      return {
        ...state,
        error: action.error,
        settledKey: action.key,
        settledTick: action.tick,
      };
    case 'silentSuccess':
      return {
        ...state,
        data: action.data,
      };
  }
}

function serializeDeps(deps: readonly unknown[]): string {
  if (deps.length === 0) return '';
  return deps
    .map((dep) => {
      if (dep === null) return 'null';
      if (dep === undefined) return 'undefined';
      if (typeof dep === 'object') {
        try {
          return JSON.stringify(dep);
        } catch {
          return String(dep);
        }
      }
      return `${typeof dep}:${String(dep)}`;
    })
    .join('\u0000');
}

/**
 * Minimal data-loading hook: runs `fn` on mount, when `reload` is called, and
 * whenever any value in `deps` changes. Pass `deps` for a parameterised fetch
 * (e.g. a date range) so changing an input actually re-fetches instead of
 * showing stale data from the first render.
 */
export function useAsyncData<T>(
  fn: () => Promise<T>,
  initial: T,
  deps: readonly unknown[] = [],
  silentKey = 0
): {
  data: T;
  loading: boolean;
  error: string | null;
  reload: () => void;
  /**
   * Background refetch: updates `data` without flipping `loading` (no skeleton
   * flash). A failed silent refresh keeps the last good data and does NOT set
   * `error` — used by realtime-driven refreshes that must degrade gracefully.
   */
  refreshSilent: () => void;
} {
  const depsKey = serializeDeps(deps);
  const [state, dispatch] = useReducer(asyncReducer<T>, {
    data: initial,
    error: null,
    settledKey: null,
    settledTick: -1,
  });
  const [tick, setTick] = useState(0);
  const [silentTick, setSilentTick] = useState(0);
  const fnRef = useRef(fn);

  useEffect(() => {
    fnRef.current = fn;
  });

  const reload = useCallback(() => {
    setTick((t) => t + 1);
  }, []);

  const refreshSilent = useCallback(() => {
    setSilentTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const res = await fnRef.current();
        if (!cancelled) {
          dispatch({ type: 'success', data: res, key: depsKey, tick });
        }
      } catch (err) {
        if (!cancelled) {
          dispatch({
            type: 'error',
            error: err instanceof Error ? err.message : 'error',
            key: depsKey,
            tick,
          });
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [depsKey, tick]);

  const effectiveSilentTick = silentTick + silentKey;

  useEffect(() => {
    if (effectiveSilentTick === 0) return;
    let cancelled = false;
    const runSilent = async () => {
      try {
        const res = await fnRef.current();
        if (!cancelled) {
          dispatch({ type: 'silentSuccess', data: res });
        }
      } catch {
        // Silent refresh keeps last good data and never surfaces an error.
      }
    };
    void runSilent();
    return () => {
      cancelled = true;
    };
  }, [effectiveSilentTick]);

  const loading = state.settledKey !== depsKey || state.settledTick !== tick;
  const error = loading ? null : state.error;

  return { data: state.data, loading, error, reload, refreshSilent };
}
