// ============================================================================
// CONSENT GATE — blocking (re-)acceptance screen.
//
// When the signed-in user must accept updated terms/privacy, this replaces the
// app with a full-screen consent prompt. It allowlists the public /legal/* and
// /accessibility routes so the user can READ the documents before accepting.
// Fail-open: dormant until the legal_documents seed exists (no rows → no block).
//
// It goes up ONLY when the server listed documents to accept — now, or at its
// last answer when the live read fails (ConsentContext). A slow or unreachable
// server on its own never raises it: that walled off users who had already
// accepted, and the shell behind it unmounted and remounted with every flicker.
// An acceptance that could not be persisted still keeps the gate up with an
// explanation rather than letting the user through as if they had consented.
//
// Design system: Fresh Steel / Obsidian (var(--fs-*) tokens only).
// ============================================================================

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useConsent } from '../../contexts/ConsentContext';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import ConsentCheckboxes from './ConsentCheckboxes';
import './consent.css';

// Routes that must stay reachable even while consent is pending (so the user
// can read what they are being asked to accept).
const PUBLIC_ALLOWLIST = /^\/(legal\/|accessibility)/;

const UNVERIFIED_MESSAGE = 'לא הצלחנו לאמת את ההסכמות שלכם. בדקו את החיבור ונסו שוב.';

export function ConsentGate({ children }: { children: ReactNode }) {
  const { loading, needsConsent, statusUnavailable, accept } = useConsent();
  const location = useLocation();
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const blocking = !loading && needsConsent && !PUBLIC_ALLOWLIST.test(location.pathname);

  useFocusTrap(dialogRef, {
    isOpen: blocking,
    closeOnEscape: false,
    lockScroll: true,
    autoFocus: false,
    restoreFocus: true,
  });

  useEffect(() => {
    if (blocking) headingRef.current?.focus();
  }, [blocking]);

  // The gate is up from the server's LAST answer while the live read fails: say
  // so, since accepting needs the connection too. Cleared once a read succeeds.
  useEffect(() => {
    if (blocking && statusUnavailable) setError(UNVERIFIED_MESSAGE);
    else if (!statusUnavailable) setError((prev) => (prev === UNVERIFIED_MESSAGE ? null : prev));
  }, [blocking, statusUnavailable]);

  if (!blocking) return <>{children}</>;

  const canSubmit = acceptedTerms && acceptedPrivacy && !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      // A false result means at least one acceptance was NOT persisted. Keeping
      // the gate up is the point: letting the user through would leave them
      // marked as having accepted something that was never recorded.
      const recorded = await accept();
      if (!recorded) {
        setError('שמירת ההסכמה לא הושלמה. בדקו את החיבור ונסו שוב.');
        setSubmitting(false);
      }
    } catch {
      setError('שמירת ההסכמה נכשלה. בדקו את החיבור ונסו שוב.');
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      open
      aria-modal="true"
      aria-labelledby="consent-gate-title"
      dir="rtl"
      lang="he"
      className="consent-dialog-backdrop min-h-screen min-h-[100dvh]"
    >
      <div className="consent-dialog-panel">
        <p className="consent-dialog-eyebrow">SparkOS Fitness</p>
        <h1 id="consent-gate-title" ref={headingRef} tabIndex={-1} className="consent-dialog-title">
          התנאים ומדיניות הפרטיות עודכנו
        </h1>
        <p className="consent-dialog-body">
          כדי להמשיך להשתמש באפליקציה, יש לקרוא ולאשר את תנאי השימוש ומדיניות הפרטיות המעודכנים.
        </p>

        <ConsentCheckboxes
          acceptedTerms={acceptedTerms}
          acceptedPrivacy={acceptedPrivacy}
          onChange={(next) => {
            setAcceptedTerms(next.acceptedTerms);
            setAcceptedPrivacy(next.acceptedPrivacy);
          }}
        />

        {error && (
          <p role="alert" className="consent-dialog-error">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="consent-submit-btn focus-ring"
        >
          {submitting ? 'שומרים…' : 'אישור והמשך'}
        </button>
      </div>
    </dialog>
  );
}
