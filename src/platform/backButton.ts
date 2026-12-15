// ============================================================================
// Android hardware back button
// ============================================================================
// Registering a `backButton` listener turns off Capacitor's default (WebView
// history back, then exit). The app decides instead, in this order:
//
//   1. the top-most open sheet / dialog closes;
//   2. a screen's own back action runs (PageHeader's back chevron);
//   3. an active workout is never left directly: back goes through the
//      workout's own history guard, which opens its exit confirmation; a
//      live cardio session minimizes the app (tracking keeps running);
//   4. home minimizes the app, a bottom-nav tab goes home;
//   5. anything else goes back in history, or home when there is none.
//
// Before sign-in (login, onboarding) there is no app shell: back minimizes,
// except on the few public pages that were opened from the login screen.
// Re-running history back there only cycled through old URLs that all show
// the same login screen.
//
// decideBack() is pure; installBackButton() wires it to the plugin and the DOM.
// ============================================================================

import { logger } from '../utils/logger';
import { getPlatform, loadCapacitorPlugin } from '../utils/platform';
import { DISMISS_KEY_ATTR, dismissByKey, isDismissibleOpen, topDismissible } from './dismissStack';
import { navigateInApp } from './navigate';

export type TopOverlay = { kind: 'registered'; key: string } | { kind: 'unregistered' } | null;

export interface BackContext {
  /** The top-most open dialog: owned by a dismiss-stack entry, not, or none open. */
  topOverlay: TopOverlay;
  /** The top-most screen-level back action, if any screen registered one. */
  pageKey: string | null;
  pathname: string;
  /** The WebView has a previous history entry (Capacitor's `canGoBack`). */
  canGoBack: boolean;
  /** The signed-in app shell is mounted (false on login / onboarding). */
  inAppShell: boolean;
}

export type BackAction =
  | { kind: 'dismiss'; key: string }
  | { kind: 'escape' }
  | { kind: 'page'; key: string }
  | { kind: 'history-back' }
  | { kind: 'home' }
  | { kind: 'minimize' };

/** Each role's home: back here minimizes the app. */
export const HOME_PATHS: readonly string[] = ['/', '/coach'];

/** Bottom-nav tabs (BottomNav TRAINEE_MAIN_TABS / COACH_MAIN_TABS) plus the coach's personal home. */
export const ROOT_TAB_PATHS: readonly string[] = [
  '/progress',
  '/nutrition',
  '/me',
  '/coach/clients',
  '/coach/messages',
  '/coach/programs',
];

/** Public pages the login screen links to; back returns to the login screen. */
const PRE_AUTH_PAGES: readonly string[] = [
  '/join',
  '/legal/terms',
  '/legal/privacy',
  '/accessibility',
  '/reset-password',
];

const normalizePath = (pathname: string): string =>
  pathname.length > 1 ? pathname.replace(/\/+$/, '') || '/' : pathname;

const isWithin = (path: string, base: string): boolean =>
  path === base || path.startsWith(`${base}/`);

export function decideBack(ctx: BackContext): BackAction {
  if (ctx.topOverlay?.kind === 'registered') return { kind: 'dismiss', key: ctx.topOverlay.key };
  if (ctx.topOverlay?.kind === 'unregistered') return { kind: 'escape' };
  if (ctx.pageKey) return { kind: 'page', key: ctx.pageKey };

  const path = normalizePath(ctx.pathname);
  if (!ctx.inAppShell) {
    return PRE_AUTH_PAGES.includes(path) && ctx.canGoBack
      ? { kind: 'history-back' }
      : { kind: 'minimize' };
  }

  // The workout keeps a same-URL guard entry while a session is live, and turns
  // a history back into its own exit confirmation. Without any history there is
  // nothing to pop safely, so the app goes to the background instead.
  if (isWithin(path, '/workout')) {
    return ctx.canGoBack ? { kind: 'history-back' } : { kind: 'minimize' };
  }
  // No history guard on the live cardio screen: leaving it would skip its exit
  // confirmation. The run keeps tracking in the background.
  if (isWithin(path, '/cardio/live')) return { kind: 'minimize' };

  if (HOME_PATHS.includes(path)) return { kind: 'minimize' };
  if (ROOT_TAB_PATHS.includes(path)) return { kind: 'home' };
  return ctx.canGoBack ? { kind: 'history-back' } : { kind: 'home' };
}

/**
 * The top-most open modal dialog in the DOM, and whether a dismiss-stack entry
 * owns it. Portaled overlays are appended to <body> as they open, so the last
 * one in document order is the one on top. A dialog whose markers are all
 * stale is mid exit-animation and is skipped.
 */
export function findTopOverlay(
  root: ParentNode,
  isOpen: (key: string) => boolean = isDismissibleOpen
): TopOverlay {
  const dialogs = Array.from(root.querySelectorAll<HTMLElement>('[aria-modal="true"]'));
  for (let i = dialogs.length - 1; i >= 0; i--) {
    const dialog = dialogs[i];
    if (!dialog) continue;
    const keys = Array.from(dialog.querySelectorAll<HTMLElement>(`[${DISMISS_KEY_ATTR}]`))
      .filter((marker) => marker.closest('[aria-modal="true"]') === dialog)
      .map((marker) => marker.getAttribute(DISMISS_KEY_ATTR) ?? '');
    if (keys.length === 0) return { kind: 'unregistered' };
    const open = keys.find((key) => isOpen(key));
    if (open) return { kind: 'registered', key: open };
  }
  const fallback = topDismissible('overlay');
  return fallback ? { kind: 'registered', key: fallback } : null;
}

/** Read the live context from the page. */
export function readBackContext(canGoBack: boolean): BackContext {
  return {
    topOverlay: findTopOverlay(document),
    pageKey: topDismissible('page'),
    pathname: window.location.pathname,
    canGoBack,
    inAppShell: document.querySelector('.app-shell') !== null,
  };
}

/** Carry out one back action. Exported for tests. */
export function performBack(action: BackAction, minimize: () => void): void {
  switch (action.kind) {
    case 'dismiss':
    case 'page':
      dismissByKey(action.key);
      return;
    case 'escape': {
      // An overlay that is not on the stack (a ModalOverlay used directly):
      // every one of them closes on Escape through useFocusTrap.
      const target = document.activeElement ?? document.body;
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
      return;
    }
    case 'history-back':
      window.history.back();
      return;
    case 'home':
      navigateInApp('/');
      return;
    case 'minimize':
      minimize();
      return;
  }
}

interface BackButtonEvent {
  canGoBack: boolean;
}

interface AppPlugin {
  addListener(
    event: 'backButton',
    listener: (event: BackButtonEvent) => void
  ): Promise<{ remove: () => Promise<void> }>;
  minimizeApp(): Promise<void>;
}

let installed = false;

/** Android only (iOS has no back button); inert on the web. */
export async function installBackButton(): Promise<void> {
  if (installed || getPlatform() !== 'android') return;
  installed = true;
  try {
    const app = await loadCapacitorPlugin<AppPlugin>('App');
    if (!app) {
      installed = false;
      return;
    }
    const minimize = () => {
      app.plugin.minimizeApp().catch((err: unknown) => {
        logger.app.warn('minimizeApp failed', err);
      });
    };
    await app.plugin.addListener('backButton', ({ canGoBack }) => {
      performBack(decideBack(readBackContext(canGoBack)), minimize);
    });
  } catch (err) {
    installed = false;
    throw err;
  }
}
