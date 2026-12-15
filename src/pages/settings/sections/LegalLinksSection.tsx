// ============================================================================
// SETTINGS · LEGAL & PRIVACY HUB
//
// Terms / Privacy / Accessibility links + a re-manageable tracking-consent
// toggle (GDPR: consent must be as easy to withdraw as to give). The links use
// the public /legal/* routes so they double as the App Store / Play listing URLs.
// ============================================================================

import { ChevronLeft } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SettingsToggle } from '../../../components/ui/SettingsToggle';
import { getTrackingConsent, setTrackingConsent } from '../../../services/tracking/trackingConsent';

const CARD_STYLE: React.CSSProperties = {
  background: 'var(--fs-surface)',
  border: '1px solid var(--color-border)',
  boxShadow: 'var(--shadow-card), inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
  borderRadius: 'var(--radius-asymmetric)',
  overflow: 'hidden',
  marginBottom: 20,
};

const ROW_STYLE: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  minHeight: 52,
  padding: '14px 16px',
  fontFamily: 'var(--font-body)',
  fontSize: 15,
  fontWeight: 500,
  color: 'var(--fs-ink)',
  textDecoration: 'none',
};

const DIVIDER: React.CSSProperties = {
  height: 1,
  background: 'var(--color-border)',
  marginInline: 16,
};

const LINKS: Array<{ to: string; label: string }> = [
  { to: '/legal/terms', label: 'תנאי שימוש' },
  { to: '/legal/privacy', label: 'מדיניות פרטיות' },
  { to: '/accessibility', label: 'הצהרת נגישות' },
];

export function LegalLinksSection() {
  const [analytics, setAnalytics] = useState(() => getTrackingConsent().analytics);

  const toggleAnalytics = () => {
    const next = !analytics;
    setAnalytics(next);
    setTrackingConsent({ analytics: next, marketing: getTrackingConsent().marketing });
  };

  return (
    <div style={CARD_STYLE}>
      {LINKS.map((link, i) => (
        <div key={link.to}>
          {i > 0 && <div aria-hidden="true" style={DIVIDER} />}
          <Link
            to={link.to}
            style={ROW_STYLE}
            className="focus-ring hover:bg-[var(--fs-overlay-hover)] active:scale-[0.99] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150"
          >
            <span>{link.label}</span>
            <ChevronLeft
              size={18}
              aria-hidden="true"
              className="ltr:rotate-180"
              style={{ color: 'var(--fs-muted)' }}
            />
          </Link>
        </div>
      ))}

      <div aria-hidden="true" style={DIVIDER} />

      <div style={ROW_STYLE}>
        <span>מעקב אנליטיקה ויציבות</span>
        <SettingsToggle
          checked={analytics}
          onChange={toggleAnalytics}
          label="מעקב אנליטיקה ויציבות"
        />
      </div>
    </div>
  );
}
