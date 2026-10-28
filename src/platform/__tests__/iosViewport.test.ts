import { describe, expect, it } from 'vitest';
import { isIosDevice, withNoFocusZoom } from '../iosViewport';

const VIEWPORT =
  'width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content';

describe('withNoFocusZoom', () => {
  it('adds maximum-scale and keeps viewport-fit=cover (Capacitor SystemBars reads it)', () => {
    const next = withNoFocusZoom(VIEWPORT);
    expect(next).toContain('maximum-scale=1');
    expect(next).toContain('viewport-fit=cover');
  });

  it('is idempotent', () => {
    const once = withNoFocusZoom(VIEWPORT);
    expect(withNoFocusZoom(once)).toBe(once);
  });
});

describe('isIosDevice', () => {
  it('detects iPhone and iPadOS (which reports a Mac user agent)', () => {
    expect(
      isIosDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', maxTouchPoints: 5 })
    ).toBe(true);
    expect(
      isIosDevice({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        maxTouchPoints: 5,
      })
    ).toBe(true);
  });

  it('leaves Android and desktop Macs alone', () => {
    expect(
      isIosDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)', maxTouchPoints: 5 })
    ).toBe(false);
    expect(
      isIosDevice({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
        maxTouchPoints: 0,
      })
    ).toBe(false);
  });
});
