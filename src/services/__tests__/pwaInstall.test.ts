import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type BeforeInstallPromptEvent,
  __resetPWAInstallForTests,
  detectPlatformHint,
  getPWAInstallSnapshot,
  initPWAInstallListener,
  promptPWAInstall,
  subscribePWAInstall,
} from '../pwaInstall';

describe('pwaInstall service', () => {
  beforeEach(() => {
    __resetPWAInstallForTests();
  });

  it('detects platform hints accurately across desktop and mobile user agents', () => {
    expect(
      detectPlatformHint(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36'
      )
    ).toEqual({ isDesktop: true, platformHint: 'chromium-desktop' });

    expect(
      detectPlatformHint(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15'
      )
    ).toEqual({ isDesktop: true, platformHint: 'safari-mac' });

    expect(
      detectPlatformHint(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
      )
    ).toEqual({ isDesktop: false, platformHint: 'safari-ios' });

    expect(
      detectPlatformHint(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36'
      )
    ).toEqual({ isDesktop: false, platformHint: 'chromium-mobile' });
  });

  it('captures beforeinstallprompt and exposes native prompt trigger', async () => {
    initPWAInstallListener();
    const listener = vi.fn();
    const unsubscribe = subscribePWAInstall(listener);

    expect(getPWAInstallSnapshot().canNativePrompt).toBe(false);

    const promptMock = vi.fn(async () => undefined);
    const event = new Event('beforeinstallprompt', {
      cancelable: true,
    }) as BeforeInstallPromptEvent;
    Object.defineProperty(event, 'prompt', { value: promptMock });
    Object.defineProperty(event, 'userChoice', {
      value: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
    });

    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(getPWAInstallSnapshot().canNativePrompt).toBe(true);
    expect(listener).toHaveBeenCalled();

    const outcome = await promptPWAInstall();
    expect(promptMock).toHaveBeenCalledTimes(1);
    expect(outcome).toBe('accepted');
    expect(getPWAInstallSnapshot().isInstalled).toBe(true);
    expect(getPWAInstallSnapshot().canNativePrompt).toBe(false);

    unsubscribe();
  });

  it('returns unavailable when no deferred prompt exists', async () => {
    initPWAInstallListener();
    expect(await promptPWAInstall()).toBe('unavailable');
  });
});
