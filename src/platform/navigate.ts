// ============================================================================
// In-app navigation from outside the React tree
// ============================================================================
// The native back button and deep links arrive as plugin events, outside any
// component, so they cannot call react-router's navigate(). BrowserRouter
// listens to `popstate` and reads the URL, so pushing an entry in the shape
// react-router writes ({ usr, key, idx }) and announcing it is enough: the
// router renders the new path exactly as it would after a browser back.
// ============================================================================

interface RouterHistoryState {
  usr: unknown;
  key: string;
  idx: number;
}

/** Same-app path: starts with one "/" (never "//host", never a scheme). */
export function isInternalPath(path: string): boolean {
  return path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\');
}

export function currentAppPath(): string {
  return `${window.location.pathname}${window.location.search}`;
}

/** Navigate the app to `path` (pathname + optional search). No-op when already there. */
export function navigateInApp(path: string): void {
  if (!isInternalPath(path) || currentAppPath() === path) return;
  const previous = window.history.state as { idx?: unknown } | null;
  const state: RouterHistoryState = {
    usr: null,
    key: Math.random().toString(36).slice(2, 10),
    idx: typeof previous?.idx === 'number' ? previous.idx + 1 : 0,
  };
  window.history.pushState(state, '', path);
  window.dispatchEvent(new PopStateEvent('popstate', { state }));
}
