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

const BTN_BASE: React.CSSProperties = {
  padding: '10px 16px',
  minHeight: 44,
  borderRadius: 'var(--radius-asymmetric)',
  fontFamily: 'var(--font-body)',
  fontSize: 14,
  fontWeight: 700,
  cursor: 'pointer',
  border: 'none',
};

export function CookieConsentBanner() {
  const [decided, setDecided] = useState(() => isTrackingDecided());
  const [showPrefs, setShowPrefs] = useState(false);
  const [analytics, setAnalytics] = useState(() => getTrackingConsent().analytics);
  const panelRef = useRef<HTMLDivElement | null>(null);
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
      <div
        ref={panelRef}
        role="region"
        aria-label="הסכמה לעוגיות ולמעקב"
        dir="rtl"
        lang="he"
        style={{
          position: 'fixed',
          insetInline: 0,
          bottom: 0,
          // Above the bottom nav (zIndex.nav): at 60 the nav covered the
          // banner's buttons for anyone who reached the app without answering.
          // Still below overlays and modals.
          zIndex: zIndex.nav + 1,
          background: 'var(--fs-surface)',
          borderTop: '2px solid var(--fs-accent)',
          padding: '16px 20px max(16px, env(safe-area-inset-bottom, 16px))',
          boxShadow: '0 -8px 24px rgba(0,0,0,0.18)',
        }}
      >
        <div style={{ maxWidth: 720, marginInline: 'auto' }}>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              lineHeight: 1.6,
              color: 'var(--fs-ink)',
              margin: '0 0 12px',
            }}
          >
            אנו משתמשים בעוגיות הכרחיות לתפקוד האפליקציה, ובכלי ניטור (אנליטיקה) רק אם תסכימו, כדי
            לשפר את היציבות והחוויה.{' '}
            <a
              href="/legal/privacy"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--fs-link)', textDecoration: 'underline', fontWeight: 600 }}
            >
              מדיניות הפרטיות
            </a>
            {isGpcEnabled() && ' · זוהה אות Global Privacy Control — מעקב יישאר כבוי כברירת מחדל.'}
          </p>

          {showPrefs && (
            <div
              style={{
                background: 'var(--fs-surface-2)',
                borderRadius: 'var(--radius-asymmetric)',
                padding: '12px 14px',
                margin: '0 0 12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
                <input
                  id="cc-necessary"
                  type="checkbox"
                  checked
                  readOnly
                  disabled
                  style={{ width: 20, height: 20 }}
                />
                <label
                  htmlFor="cc-necessary"
                  style={{ fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--fs-muted)' }}
                >
                  הכרחי (תמיד פעיל) — נדרש לתפקוד האפליקציה
                </label>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
                <input
                  id="cc-analytics"
                  type="checkbox"
                  checked={analytics}
                  onChange={(e) => setAnalytics(e.target.checked)}
                  style={{ width: 20, height: 20, accentColor: 'var(--fs-accent)' }}
                />
                <label
                  htmlFor="cc-analytics"
                  style={{ fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--fs-ink)' }}
                >
                  אנליטיקה ויציבות (Sentry, Web Vitals)
                </label>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-start' }}>
            <button
              type="button"
              onClick={acceptAll}
              className="active:scale-[0.98]"
              style={{
                ...BTN_BASE,
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
              }}
            >
              אישור הכל
            </button>
            {showPrefs ? (
              <button
                type="button"
                onClick={savePrefs}
                className="active:scale-[0.98]"
                style={{
                  ...BTN_BASE,
                  background: 'var(--fs-surface-2)',
                  color: 'var(--fs-ink)',
                  border: '1px solid var(--fs-accent)',
                }}
              >
                שמירת העדפות
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowPrefs(true)}
                className="active:scale-[0.98]"
                style={{ ...BTN_BASE, background: 'var(--fs-surface-2)', color: 'var(--fs-ink)' }}
              >
                ניהול העדפות
              </button>
            )}
            <button
              type="button"
              onClick={onlyNecessary}
              className="active:scale-[0.98]"
              style={{ ...BTN_BASE, background: 'transparent', color: 'var(--fs-muted)' }}
            >
              רק הכרחי
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
