import { afterEach, describe, expect, it, vi } from 'vitest';
import { PENDING_AUTH_REDIRECT_KEY } from '../../services/userScopedLocalData';
import {
  LAST_ROUTE_KEY,
  RESTORE_TTL_MS,
  deepLinkPath,
  openDeepLink,
  pickRestoreRoute,
  restoreLastRoute,
  serializeRoute,
} from '../nativeLifecycle';

const SITE = 'https://fitness-app-amit.netlify.app';
const NOW = 1_800_000_000_000;

afterEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  (window as Window & { Capacitor?: unknown }).Capacitor = undefined;
});

describe('pickRestoreRoute', () => {
  const saved = (path: string, ageMs = 60_000) => serializeRoute(path, NOW - ageMs);

  it('restores a recent route onto a plain launch', () => {
    expect(pickRestoreRoute(saved('/progress?tab=body'), '/', NOW)).toBe('/progress?tab=body');
  });

  it('lets a launch that already points somewhere win', () => {
    expect(pickRestoreRoute(saved('/progress'), '/join', NOW)).toBeNull();
  });

  it('drops a route older than the TTL', () => {
    expect(pickRestoreRoute(saved('/progress', RESTORE_TTL_MS + 1), '/', NOW)).toBeNull();
  });

  it('never re-enters one-shot pages', () => {
    for (const path of ['/join?code=AB12', '/reset-password', '/strava/callback?code=x']) {
      expect(pickRestoreRoute(saved(path), '/', NOW)).toBeNull();
    }
  });

  it('refuses anything that is not a same-app path, and garbage', () => {
    expect(pickRestoreRoute(saved('//evil.example/x'), '/', NOW)).toBeNull();
    expect(pickRestoreRoute(saved('https://evil.example/'), '/', NOW)).toBeNull();
    expect(pickRestoreRoute('{not json', '/', NOW)).toBeNull();
    expect(pickRestoreRoute(JSON.stringify({ path: 3, at: NOW }), '/', NOW)).toBeNull();
    expect(pickRestoreRoute(null, '/', NOW)).toBeNull();
  });

  it('keeps an active workout screen (its draft resumes there)', () => {
    expect(pickRestoreRoute(saved('/workout'), '/', NOW)).toBe('/workout');
  });
});

describe('restoreLastRoute', () => {
  it('does nothing on the web', () => {
    localStorage.setItem(LAST_ROUTE_KEY, serializeRoute('/progress', NOW));
    restoreLastRoute(NOW);
    expect(window.location.pathname).toBe('/');
    expect(localStorage.getItem(LAST_ROUTE_KEY)).not.toBeNull();
  });

  it('rewrites the URL before the router reads it, and consumes the saved route', () => {
    (window as Window & { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    localStorage.setItem(LAST_ROUTE_KEY, serializeRoute('/templates', NOW - 1000));
    restoreLastRoute(NOW);
    expect(window.location.pathname).toBe('/templates');
    expect(localStorage.getItem(LAST_ROUTE_KEY)).toBeNull();
  });
});

describe('deepLinkPath', () => {
  it('maps an invite link on the public site to the in-app path', () => {
    expect(deepLinkPath(`${SITE}/join?code=AB12CD`, SITE)).toBe('/join?code=AB12CD');
    expect(deepLinkPath(`${SITE}/join/?code=AB12CD`, SITE)).toBe('/join?code=AB12CD');
  });

  it('ignores the OAuth callback scheme, other hosts, http, and other paths', () => {
    expect(deepLinkPath('com.sparkos.fitness://auth/callback?code=x', SITE)).toBeNull();
    expect(deepLinkPath('https://evil.example/join?code=AB12', SITE)).toBeNull();
    expect(deepLinkPath('http://fitness-app-amit.netlify.app/join?code=AB12', SITE)).toBeNull();
    expect(deepLinkPath(`${SITE}/settings`, SITE)).toBeNull();
    expect(deepLinkPath('not a url', SITE)).toBeNull();
  });
});

describe('openDeepLink', () => {
  it('navigates to the invite', () => {
    const onPop = vi.fn();
    window.addEventListener('popstate', onPop);
    openDeepLink(`${SITE}/join?code=AB12CD`);
    window.removeEventListener('popstate', onPop);
    expect(`${window.location.pathname}${window.location.search}`).toBe('/join?code=AB12CD');
    expect(onPop).toHaveBeenCalledTimes(1);
  });

  it('parks the invite instead of leaving an active workout', () => {
    window.history.replaceState(null, '', '/workout');
    openDeepLink(`${SITE}/join?code=AB12CD`);
    expect(window.location.pathname).toBe('/workout');
    expect(localStorage.getItem(PENDING_AUTH_REDIRECT_KEY)).toBe('/join?code=AB12CD');
  });
});
