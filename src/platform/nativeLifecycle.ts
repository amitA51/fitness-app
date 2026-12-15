// ============================================================================
// Native app lifecycle: resume on the same screen, open /join deep links
// ============================================================================
// Resume: Android may end the app's process while it sits in the background.
// The next launch loads the start page, so the user would land on home in the
// middle of whatever they were doing. The current route is saved whenever the
// app goes to the background and put back on the next launch, if that launch
// is soon after and did not ask for a page of its own.
//
// Deep links: an invite link (https://<public site>/join?code=...) opened on a
// phone with the app installed opens the app (Android App Links / iOS
// Universal Links, see android/ and ios/), which receives the URL here.
// ============================================================================

import { rememberInviteContinuation } from '../services/authContinuation';
import { logger } from '../utils/logger';
import { isNativePlatform, loadCapacitorPlugin } from '../utils/platform';
import { PUBLIC_SITE_ORIGIN } from '../utils/publicSite';
import { currentAppPath, isInternalPath, navigateInApp } from './navigate';

export const LAST_ROUTE_KEY = 'native_last_route';

/** A route saved longer ago than this is not restored: the user moved on. */
export const RESTORE_TTL_MS = 30 * 60 * 1000;

/** One-shot pages that must never be re-entered from a saved route. */
const NEVER_RESTORE: readonly string[] = ['/reset-password', '/strava/callback', '/join'];

/** Deep-link paths the app opens itself. Matches the manifest's App Links filter. */
const DEEP_LINK_PATHS: readonly string[] = ['/join'];

/** Screens a deep link must not interrupt: they have their own exit confirmation. */
const FOCUSED_FLOWS: readonly string[] = ['/workout', '/cardio/live'];

interface SavedRoute {
  path: string;
  at: number;
}

export function serializeRoute(path: string, now: number): string {
  return JSON.stringify({ path, at: now } satisfies SavedRoute);
}

/** The path to restore at launch, or null. */
export function pickRestoreRoute(
  raw: string | null,
  launchPath: string,
  now: number
): string | null {
  // A launch that already points somewhere (a deep link, a notification) wins.
  if (!raw || launchPath !== '/') return null;
  let saved: Partial<SavedRoute>;
  try {
    saved = JSON.parse(raw) as Partial<SavedRoute>;
  } catch {
    return null;
  }
  const { path, at } = saved;
  if (typeof path !== 'string' || typeof at !== 'number') return null;
  if (!isInternalPath(path) || path === '/') return null;
  if (now - at < 0 || now - at > RESTORE_TTL_MS) return null;
  const pathname = path.split(/[?#]/)[0] ?? path;
  if (NEVER_RESTORE.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  return path;
}

/**
 * The in-app path for a deep-link URL, or null when the URL is not one of ours
 * (the OAuth callback scheme, another site, an unsupported path).
 */
export function deepLinkPath(url: string, siteOrigin: string = PUBLIC_SITE_ORIGIN): string | null {
  let parsed: URL;
  let site: URL;
  try {
    parsed = new URL(url);
    site = new URL(siteOrigin);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.host !== site.host) return null;
  const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  if (!DEEP_LINK_PATHS.includes(pathname)) return null;
  return `${pathname}${parsed.search}`;
}

/** Route a deep link. Mid-workout the invite is parked and opens once the workout ends. */
export function openDeepLink(url: string): void {
  const path = deepLinkPath(url);
  if (!path) return;
  const pathname = window.location.pathname;
  const inFocusedFlow = FOCUSED_FLOWS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (inFocusedFlow) {
    const code = new URLSearchParams(path.split('?')[1] ?? '').get('code');
    if (code) rememberInviteContinuation(code);
    return;
  }
  navigateInApp(path);
}

/**
 * Put the saved route back before the router reads the URL. Synchronous, so
 * main.tsx calls it before the first render. Native shells only.
 */
export function restoreLastRoute(now: number = Date.now()): void {
  if (!isNativePlatform()) return;
  try {
    const path = pickRestoreRoute(
      localStorage.getItem(LAST_ROUTE_KEY),
      window.location.pathname,
      now
    );
    localStorage.removeItem(LAST_ROUTE_KEY);
    if (path) window.history.replaceState(null, '', path);
  } catch (err) {
    logger.app.warn('Route restore skipped', err);
  }
}

interface AppPlugin {
  addListener(
    event: 'appStateChange',
    listener: (state: { isActive: boolean }) => void
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    event: 'appUrlOpen',
    listener: (event: { url: string }) => void
  ): Promise<{ remove: () => Promise<void> }>;
  getLaunchUrl(): Promise<{ url: string } | undefined>;
}

let installed = false;

/** Save the route on background, route deep links. Native shells only. */
export async function installNativeLifecycle(): Promise<void> {
  if (installed || !isNativePlatform()) return;
  installed = true;
  try {
    const app = await loadCapacitorPlugin<AppPlugin>('App');
    if (!app) {
      installed = false;
      return;
    }

    await app.plugin.addListener('appStateChange', ({ isActive }) => {
      try {
        if (isActive) localStorage.removeItem(LAST_ROUTE_KEY);
        else localStorage.setItem(LAST_ROUTE_KEY, serializeRoute(currentAppPath(), Date.now()));
      } catch {
        /* storage full or blocked: resume falls back to home */
      }
    });
    await app.plugin.addListener('appUrlOpen', ({ url }) => openDeepLink(url));

    const launch = await app.plugin.getLaunchUrl().catch(() => undefined);
    if (launch?.url) openDeepLink(launch.url);
  } catch (err) {
    installed = false;
    throw err;
  }
}
