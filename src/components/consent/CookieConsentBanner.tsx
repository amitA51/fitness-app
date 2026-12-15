// ============================================================================
// COOKIE CONSENT BANNER — first-party tracking-preference prompt.
//
// Shows until the user makes a choice (accept all / necessary only / manage).
// Analytics SDKs (Sentry + web-vitals) start only after opt-in — see main.tsx.
// Honors Global Privacy Control. Rendered app-wide (any auth state).
//
// Design system: Fresh Steel / Obsidian (var(--fs-*) tokens only).
// ============================================================================

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { zIndex } from '../../constants/zIndex';
import {
  acceptAllTracking,
  getTrackingConsent,
  isGpcEnabled,
  isTrackingDecided,
  rejectNonEssentialTracking,
  setTrackingConsent,
} from '../../services/tracking/trackingConsent';
import './consent.css';

/**
 * The banner's height while it is up, on <html>. Screens with a primary action
 * at the bottom (the login forms) subtract it from their min-height, and the
 * spacer below adds the same room at the end of the page, so the banner never
 * sits over a submit button: it is either above the banner or scrolls there.
 */
export const CONSENT_BANNER_HEIGHT_VAR = '--fs-consent-banner-h';

// The same height for React: a primary-action row that would fall under the
// banner (a form taller than the room left above it) sticks just above it.
let publishedHeight = 0;
const heightListeners = new Set<() => void>();
const publishHeight = (h: number): void => {
  if (h === publishedHeight) return;
  publishedHeight = h;
  for (const listener of heightListeners) listener();
};
const subscribeHeight = (listener: () => void): (() => void) => {
  heightListeners.add(listener);
  return () => heightListeners.delete(listener);
};

/** Height of the cookie banner in px while it is on screen, 0 otherwise. */
export function useConsentBannerHeight(): number {
  return useSyncExternalStore(
    subscribeHeight,
    () => publishedHeight,
    () => 0
  );
}

// Inline minHeight kept on buttons per CookieConsentBanner.test.tsx touch-target contract.
const TOUCH_TARGET_STYLE = { minHeight: 44 } as const;

export function CookieConsentBanner() {
  const [decided, setDecided] = useState(() => isTrackingDecided());
  const [showPrefs, setShowPrefs] = useState(false);
  const [analytics, setAnalytics] = useState(() => getTrackingConsent().analytics);
  const panelRef = useRef<HTMLElement | null>(null);
  const [height, setHeight] = useState(0);

  // Publish the panel's height (it grows when the preferences open) and take
  // it back the moment the banner goes away.
  useLayoutEffect(() => {
    if (decided) return;
    const panel = panelRef.current;
    if (!panel) return;
    const root = document.documentElement;
    const publish = () => {
      const h = Math.ceil(panel.getBoundingClientRect().height);
      setHeight(h);
      publishHeight(h);
      root.style.setProperty(CONSENT_BANNER_HEIGHT_VAR, `${h}px`);
    };
    publish();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
    observer?.observe(panel);
    return () => {
      observer?.disconnect();
      publishHeight(0);
      root.style.removeProperty(CONSENT_BANNER_HEIGHT_VAR);
    };
  }, [decided]);

  if (decided) return null;

  const acceptAll = () => {
    acceptAllTracking();
    setDecided(true);
  };
  const onlyNecessary = () => {
    rejectNonEssentialTracking();
    setDecided(true);
  };
  const savePrefs = () => {
    setTrackingConsent({ analytics, marketing: false });
    setDecided(true);
  };

  return (
    <>
      {/* Room at the end of the page for the fixed panel (see the var above). */}
      <div aria-hidden="true" data-consent-spacer="" style={{ height, flexShrink: 0 }} />
      <section
        ref={panelRef}
        aria-label="הסכמה לעוגיות ולמעקב"
        dir="rtl"
        lang="he"
        className="cookie-banner"
        style={{
          // Above the bottom nav (zIndex.nav): at 60 the nav covered the
          // banner's buttons for anyone who reached the app without answering.
          // Still below overlays and modals.
          zIndex: zIndex.nav + 1,
        }}
      >
        <div className="cookie-banner-inner">
          <p className="cookie-banner-copy">
            אנו משתמשים בעוגיות הכרחיות לתפקוד האפליקציה, ובכלי ניטור (אנליטיקה) רק אם תסכימו, כדי
            לשפר את היציבות והחוויה.{' '}
            <a
              href="/legal/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="consent-link focus-ring"
            >
              מדיניות הפרטיות
            </a>
            {isGpcEnabled() && ' · זוהה אות Global Privacy Control: מעקב יישאר כבוי כברירת מחדל.'}
          </p>

          {showPrefs && (
            <div className="cookie-banner-prefs">
              <div className="cookie-banner-pref-row">
                <input
                  id="cc-necessary"
                  type="checkbox"
                  checked
                  readOnly
                  disabled
                  className="cookie-banner-checkbox"
                />
                <label
                  htmlFor="cc-necessary"
                  className="cookie-banner-pref-label cookie-banner-pref-label--muted"
                >
                  הכרחי (תמיד פעיל): נדרש לתפקוד האפליקציה
                </label>
              </div>
              <div className="cookie-banner-pref-row">
                <input
                  id="cc-analytics"
                  type="checkbox"
                  checked={analytics}
                  onChange={(e) => setAnalytics(e.target.checked)}
                  className="cookie-banner-checkbox focus-ring"
                />
                <label htmlFor="cc-analytics" className="cookie-banner-pref-label">
                  אנליטיקה ויציבות (Sentry, Web Vitals)
                </label>
              </div>
            </div>
          )}

          <div className="cookie-banner-actions">
            <button
              type="button"
              onClick={acceptAll}
              className="cookie-banner-btn cookie-banner-btn--primary focus-ring"
              style={TOUCH_TARGET_STYLE}
            >
              אישור הכל
            </button>
            {showPrefs ? (
              <button
                type="button"
                onClick={savePrefs}
                className="cookie-banner-btn cookie-banner-btn--secondary-accent focus-ring"
                style={TOUCH_TARGET_STYLE}
              >
                שמירת העדפות
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowPrefs(true)}
                className="cookie-banner-btn cookie-banner-btn--secondary focus-ring"
                style={TOUCH_TARGET_STYLE}
              >
                ניהול העדפות
              </button>
            )}
            <button
              type="button"
              onClick={onlyNecessary}
              className="cookie-banner-btn cookie-banner-btn--ghost focus-ring"
              style={TOUCH_TARGET_STYLE}
            >
              רק הכרחי
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
