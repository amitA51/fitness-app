// ============================================================================
// Route Prefetch Utility - intent & predictive idle prefetch for lazy routes
// ============================================================================

export const routePrefetchMap: Record<string, () => Promise<unknown>> = {
  '/': () => import('../pages/Dashboard'),
  '/me': () => import('../pages/Dashboard'),
  '/ai-coach': () => import('../pages/AiCoachPage'),
  '/form-lab': () => import('../pages/FormLabPage'),
  '/exercises': () => import('../pages/ExercisesPage'),
  '/cardio': () => import('../pages/cardio/CardioPage'),
  '/nutrition': () => import('../pages/Nutrition'),
  '/program': () => import('../pages/Program'),
  '/progress': () => import('../pages/Progress'),
  '/settings': () => import('../pages/Settings'),
  '/templates': () => import('../pages/Templates'),
  '/detail': () => import('../pages/WorkoutDetail'),
  '/workout': () =>
    Promise.all([
      import('../router/WorkoutPlaceholder'),
      import('../components/workout/ActiveWorkoutNew'),
    ]),
  '/coach': () => import('../pages/coach/CoachHome'),
  '/my-coach': () => import('../pages/MyCoach'),
};

export const DEFAULT_IDLE_PREFETCH_ROUTES: readonly string[] = [
  '/workout',
  '/templates',
  '/progress',
];

const IDLE_CALLBACK_TIMEOUT_MS = 2500;
const IDLE_FALLBACK_DELAY_MS = 1500;
const IDLE_STAGGER_MS = 400;

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

interface NavigatorWithConnection extends Navigator {
  connection?: NetworkInformationLike;
}

interface IdleWindow {
  requestIdleCallback?:
    | ((callback: IdleRequestCallback, options?: IdleRequestOptions) => number)
    | undefined;
  cancelIdleCallback?: ((handle: number) => void) | undefined;
}

const prefetchedRoutes = new Set<string>();
const noop = (): void => {};

/** Normalize a route path (stripping query/hash and dynamic params) to its prefetch map key. */
export function normalizePrefetchKey(path: string): string {
  const cleanPath = path.split(/[?#]/, 1)[0] ?? '/';
  const firstSegment = cleanPath.split('/')[1];
  return firstSegment ? `/${firstSegment}` : '/';
}

export function prefetchRoute(path: string): void {
  const key = normalizePrefetchKey(path);
  const loader = routePrefetchMap[key];
  if (loader && !prefetchedRoutes.has(key)) {
    prefetchedRoutes.add(key);
    loader().catch(() => {
      // Allow retry if a transient network error occurred while prefetching.
      prefetchedRoutes.delete(key);
    });
  }
}

function shouldSkipIdlePrefetch(): boolean {
  if (typeof navigator === 'undefined') return false;
  const connection = (navigator as NavigatorWithConnection).connection;
  if (!connection) return false;
  if (connection.saveData === true) return true;
  return connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g';
}

/**
 * Predictively warm the most frequent solo-training route chunks during browser
 * idle slices after initial paint/LCP, staggered one route per slice (~400ms
 * apart). Respects `navigator.connection.saveData` and skips 2G/slow-2G links.
 * Returns a cleanup function that cancels any pending idle/timer work.
 */
export function scheduleIdlePrefetch(
  routes: readonly string[] = DEFAULT_IDLE_PREFETCH_ROUTES
): () => void {
  if (typeof window === 'undefined' || shouldSkipIdlePrefetch()) return noop;

  const seenKeys = new Set<string>();
  const queue: string[] = [];
  for (const route of routes) {
    const key = normalizePrefetchKey(route);
    if (seenKeys.has(key) || prefetchedRoutes.has(key) || !routePrefetchMap[key]) {
      continue;
    }
    seenKeys.add(key);
    queue.push(key);
  }
  if (queue.length === 0) return noop;

  const win = window as unknown as IdleWindow;
  const hasIdleCallback = typeof win.requestIdleCallback === 'function';

  let cancelled = false;
  let index = 0;
  let timerId: number | null = null;
  let idleId: number | null = null;

  const scheduleNextSlice = (isFirst: boolean): void => {
    if (cancelled || index >= queue.length) return;

    const run = (): void => {
      idleId = null;
      timerId = null;
      if (cancelled) return;
      const nextRoute = queue[index];
      index += 1;
      if (nextRoute) {
        prefetchRoute(nextRoute);
      }
      if (index < queue.length) {
        timerId = window.setTimeout(() => {
          timerId = null;
          scheduleNextSlice(false);
        }, IDLE_STAGGER_MS);
      }
    };

    if (hasIdleCallback && win.requestIdleCallback) {
      idleId = win.requestIdleCallback(run, { timeout: IDLE_CALLBACK_TIMEOUT_MS });
    } else if (isFirst) {
      timerId = window.setTimeout(run, IDLE_FALLBACK_DELAY_MS);
    } else {
      run();
    }
  };

  scheduleNextSlice(true);

  return () => {
    cancelled = true;
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    if (idleId !== null) {
      win.cancelIdleCallback?.(idleId);
      idleId = null;
    }
  };
}

/** Tests only: clear the in-memory set of prefetched routes. */
export function resetPrefetchedRoutes(): void {
  prefetchedRoutes.clear();
}
