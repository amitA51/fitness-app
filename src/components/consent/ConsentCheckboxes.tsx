// ============================================================================
// CONSENT CHECKBOXES — reusable terms + privacy acceptance controls.
// Controlled component; used by the ConsentGate (and reusable in onboarding).
// Links open the public /legal/* pages in a new tab so the user can read the
// full document before accepting. RTL, AA contrast, accessible labels.
// ============================================================================

import './consent.css';

interface ConsentCheckboxesProps {
  acceptedTerms: boolean;
  acceptedPrivacy: boolean;
  onChange: (next: { acceptedTerms: boolean; acceptedPrivacy: boolean }) => void;
  /** Shows the minor / guardian acknowledgement note when true. */
  isMinor?: boolean;
}

export default function ConsentCheckboxes({
  acceptedTerms,
  acceptedPrivacy,
  onChange,
  isMinor = false,
}: ConsentCheckboxesProps) {
  return (
    <div dir="rtl">
      <div className="consent-checkbox-row">
        <input
          id="consent-terms"
          type="checkbox"
          checked={acceptedTerms}
          onChange={(e) => onChange({ acceptedTerms: e.target.checked, acceptedPrivacy })}
          className="consent-checkbox-input focus-ring"
        />
        <label htmlFor="consent-terms" className="consent-checkbox-label">
          קראתי ואני מאשר/ת את{' '}
          <a
            href="/legal/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="consent-link focus-ring"
          >
            תנאי השימוש
          </a>
        </label>
      </div>

      <div className="consent-checkbox-row">
        <input
          id="consent-privacy"
          type="checkbox"
          checked={acceptedPrivacy}
          onChange={(e) => onChange({ acceptedTerms, acceptedPrivacy: e.target.checked })}
          className="consent-checkbox-input focus-ring"
        />
        <label htmlFor="consent-privacy" className="consent-checkbox-label">
          קראתי ואני מאשר/ת את{' '}
          <a
            href="/legal/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="consent-link focus-ring"
          >
            מדיניות הפרטיות
          </a>
        </label>
      </div>

      {isMinor && (
        <p className="consent-minor-note">
          למשתמשים מתחת לגיל המינימלי נדרשים אישור והסכמה של הורה או אפוטרופוס.
        </p>
      )}
    </div>
  );
}
