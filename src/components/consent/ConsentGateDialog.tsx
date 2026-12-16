import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import ConsentCheckboxes from './ConsentCheckboxes';
import './consent.css';

const UNVERIFIED_MESSAGE = 'לא הצלחנו לאמת את ההסכמות שלכם. בדקו את החיבור ונסו שוב.';

export interface ConsentGateDialogProps {
  statusUnavailable: boolean;
  accept: () => Promise<boolean>;
}

export function ConsentGateDialog({ statusUnavailable, accept }: ConsentGateDialogProps) {
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  useFocusTrap(dialogRef, {
    isOpen: true,
    closeOnEscape: false,
    lockScroll: true,
    autoFocus: false,
    restoreFocus: true,
  });

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // The gate is up from the server's LAST answer while the live read fails: say
  // so, since accepting needs the connection too. Cleared once a read succeeds.
  const error = submitError ?? (statusUnavailable ? UNVERIFIED_MESSAGE : null);

  const canSubmit = acceptedTerms && acceptedPrivacy && !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      // A false result means at least one acceptance was NOT persisted. Keeping
      // the gate up is the point: letting the user through would leave them
      // marked as having accepted something that was never recorded.
      const recorded = await accept();
      if (!recorded) {
        setSubmitError('שמירת ההסכמה לא הושלמה. בדקו את החיבור ונסו שוב.');
        setSubmitting(false);
      }
    } catch {
      setSubmitError('שמירת ההסכמה נכשלה. בדקו את החיבור ונסו שוב.');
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

export default ConsentGateDialog;
