import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type BackContext,
  HOME_PATHS,
  ROOT_TAB_PATHS,
  decideBack,
  findTopOverlay,
  performBack,
} from '../backButton';
import {
  dismissByKey,
  isDismissibleOpen,
  registerDismissible,
  resetDismissStackForTests,
  topDismissible,
} from '../dismissStack';

afterEach(() => {
  resetDismissStackForTests();
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
});

const ctx = (over: Partial<BackContext> = {}): BackContext => ({
  topOverlay: null,
  pageKey: null,
  pathname: '/settings',
  canGoBack: true,
  inAppShell: true,
  ...over,
});

describe('dismiss stack', () => {
  it('returns the newest entry of each layer', () => {
    registerDismissible('page-a', 'page', () => {});
    registerDismissible('sheet-a', 'overlay', () => {});
    registerDismissible('sheet-b', 'overlay', () => {});
    expect(topDismissible('overlay')).toBe('sheet-b');
    expect(topDismissible('page')).toBe('page-a');
  });

  it('unregistering exposes the one beneath', () => {
    registerDismissible('sheet-a', 'overlay', () => {});
    const offB = registerDismissible('sheet-b', 'overlay', () => {});
    offB();
    expect(topDismissible('overlay')).toBe('sheet-a');
    expect(isDismissibleOpen('sheet-b')).toBe(false);
  });

  it('re-registering a key moves it to the top, once', () => {
    registerDismissible('a', 'overlay', () => {});
    registerDismissible('b', 'overlay', () => {});
    registerDismissible('a', 'overlay', () => {});
    expect(topDismissible('overlay')).toBe('a');
  });

  it('a stale unregister does not remove a newer registration of the same key', () => {
    const offOld = registerDismissible('a', 'overlay', () => {});
    registerDismissible('a', 'overlay', () => {});
    offOld();
    expect(isDismissibleOpen('a')).toBe(true);
  });

  it('dismissByKey runs only the named entry', () => {
    const a = vi.fn();
    const b = vi.fn();
    registerDismissible('a', 'overlay', a);
    registerDismissible('b', 'overlay', b);
    expect(dismissByKey('a')).toBe(true);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
    expect(dismissByKey('missing')).toBe(false);
  });
});

describe('decideBack', () => {
  it('closes the top overlay before anything else', () => {
    expect(decideBack(ctx({ topOverlay: { kind: 'registered', key: 's' }, pageKey: 'p' }))).toEqual(
      { kind: 'dismiss', key: 's' }
    );
  });

  it('sends Escape to an overlay that is not on the stack', () => {
    expect(decideBack(ctx({ topOverlay: { kind: 'unregistered' }, pageKey: 'p' }))).toEqual({
      kind: 'escape',
    });
  });

  it("runs the screen's own back action when no overlay is open", () => {
    expect(decideBack(ctx({ pageKey: 'p' }))).toEqual({ kind: 'page', key: 'p' });
  });

  it.each(HOME_PATHS)('minimizes on home %s', (pathname) => {
    expect(decideBack(ctx({ pathname }))).toEqual({ kind: 'minimize' });
  });

  it.each(ROOT_TAB_PATHS)('goes home from the tab %s', (pathname) => {
    expect(decideBack(ctx({ pathname }))).toEqual({ kind: 'home' });
  });

  it('goes back in history from an inner screen, home when there is no history', () => {
    expect(decideBack(ctx({ pathname: '/detail/42' }))).toEqual({ kind: 'history-back' });
    expect(decideBack(ctx({ pathname: '/detail/42', canGoBack: false }))).toEqual({
      kind: 'home',
    });
  });

  it('ignores a trailing slash', () => {
    expect(decideBack(ctx({ pathname: '/progress/' }))).toEqual({ kind: 'home' });
  });

  describe('active workout', () => {
    it("pops the workout's guard entry (which opens its exit confirmation)", () => {
      expect(decideBack(ctx({ pathname: '/workout' }))).toEqual({ kind: 'history-back' });
      expect(decideBack(ctx({ pathname: '/workout/tpl-1' }))).toEqual({ kind: 'history-back' });
    });

    it('never jumps home out of a workout, even though it is a bottom-nav tab', () => {
      expect(decideBack(ctx({ pathname: '/workout', canGoBack: false }))).toEqual({
        kind: 'minimize',
      });
    });

    it('minimizes during a live cardio session instead of leaving it', () => {
      expect(decideBack(ctx({ pathname: '/cardio/live' }))).toEqual({ kind: 'minimize' });
    });

    it('still closes an open sheet first', () => {
      expect(
        decideBack(ctx({ pathname: '/workout', topOverlay: { kind: 'registered', key: 'n' } }))
      ).toEqual({ kind: 'dismiss', key: 'n' });
    });
  });

  describe('before sign-in (no app shell)', () => {
    it('minimizes on the login screen whatever the URL, so back cannot loop', () => {
      for (const pathname of ['/', '/settings', '/coach/clients/7']) {
        expect(decideBack(ctx({ pathname, inAppShell: false }))).toEqual({ kind: 'minimize' });
      }
    });

    it('returns from a public page opened from the login screen', () => {
      expect(decideBack(ctx({ pathname: '/legal/terms', inAppShell: false }))).toEqual({
        kind: 'history-back',
      });
      expect(
        decideBack(ctx({ pathname: '/legal/terms', inAppShell: false, canGoBack: false }))
      ).toEqual({ kind: 'minimize' });
    });
  });
});

function openDialog(markerKey?: string): HTMLElement {
  const backdrop = document.createElement('div');
  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  if (markerKey) {
    const inner = document.createElement('div');
    inner.setAttribute('data-dismiss-key', markerKey);
    dialog.appendChild(inner);
  }
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);
  return dialog;
}

describe('findTopOverlay', () => {
  it('is null with nothing open', () => {
    expect(findTopOverlay(document)).toBeNull();
  });

  it('picks the last dialog in the DOM and its registered owner', () => {
    registerDismissible('a', 'overlay', () => {});
    registerDismissible('b', 'overlay', () => {});
    openDialog('a');
    openDialog('b');
    expect(findTopOverlay(document)).toEqual({ kind: 'registered', key: 'b' });
  });

  it('reports a dialog without a marker as unregistered, even above a registered one', () => {
    registerDismissible('a', 'overlay', () => {});
    openDialog('a');
    openDialog();
    expect(findTopOverlay(document)).toEqual({ kind: 'unregistered' });
  });

  it('skips a dialog that is mid exit-animation (its key is gone)', () => {
    registerDismissible('a', 'overlay', () => {});
    openDialog('a');
    openDialog('closing');
    expect(findTopOverlay(document)).toEqual({ kind: 'registered', key: 'a' });
  });

  it('ignores a marker that belongs to a nested dialog', () => {
    registerDismissible('inner', 'overlay', () => {});
    const outer = openDialog();
    const nested = document.createElement('div');
    nested.setAttribute('aria-modal', 'true');
    const marker = document.createElement('div');
    marker.setAttribute('data-dismiss-key', 'inner');
    nested.appendChild(marker);
    outer.appendChild(nested);
    // The nested dialog comes later in document order, so it is the top one.
    expect(findTopOverlay(document)).toEqual({ kind: 'registered', key: 'inner' });
  });

  it('falls back to the stack when a registered overlay has no dialog in the DOM', () => {
    registerDismissible('a', 'overlay', () => {});
    expect(findTopOverlay(document)).toEqual({ kind: 'registered', key: 'a' });
  });
});

describe('performBack', () => {
  it('dismisses the named entry', () => {
    const close = vi.fn();
    registerDismissible('s', 'overlay', close);
    performBack({ kind: 'dismiss', key: 's' }, vi.fn());
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('dispatches Escape on the document for an unregistered overlay', () => {
    const onKey = vi.fn((e: KeyboardEvent) => e.key);
    document.addEventListener('keydown', onKey);
    performBack({ kind: 'escape' }, vi.fn());
    document.removeEventListener('keydown', onKey);
    expect(onKey).toHaveReturnedWith('Escape');
  });

  it('navigates home through a popstate the router hears', () => {
    window.history.replaceState({ usr: null, key: 'k', idx: 3 }, '', '/progress');
    const onPop = vi.fn();
    window.addEventListener('popstate', onPop);
    performBack({ kind: 'home' }, vi.fn());
    window.removeEventListener('popstate', onPop);
    expect(window.location.pathname).toBe('/');
    expect((window.history.state as { idx: number }).idx).toBe(4);
    expect(onPop).toHaveBeenCalledTimes(1);
  });

  it('minimizes through the given callback', () => {
    const minimize = vi.fn();
    performBack({ kind: 'minimize' }, minimize);
    expect(minimize).toHaveBeenCalledTimes(1);
  });
});
