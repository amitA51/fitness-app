// ============================================================================
// AGE GATE — neutral DOB collection + under-age block.
//
// Collects a date of birth (not a self-disclosing "are you over X?" toggle) and
// lets the server compute/verify age. If the user is under the minimum age, a
// sensitive (non-accusatory) block screen explains guardian consent is required.
// Allowlists /legal/* and /accessibility so blocked users can still read policy.
//
// Design system: Fresh Steel / Obsidian (var(--fs-*) tokens only).
// ============================================================================

import { m } from 'framer-motion';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAgeGate } from '../../contexts/AgeGateContext';
import { useAuth } from '../../contexts/AuthContext';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { computeAge } from '../../services/ageGate';
import { logger } from '../../utils/logger';
import { Button } from '../ui/Button';
import './consent.css';

const PUBLIC_ALLOWLIST = /^\/(legal\/|accessibility)/;

export function AgeGate({ children }: { children: ReactNode }) {
  const { loading, needsBirthDate, blockedUnderAge, submit } = useAgeGate();
  const { clearGuest } = useAuth();
  const location = useLocation();
  const reducedMotion = useReducedMotion();
  const [dob, setDob] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const active =
    !loading && (needsBirthDate || blockedUnderAge) && !PUBLIC_ALLOWLIST.test(location.pathname);

  useFocusTrap(dialogRef, {
    isOpen: active,
    closeOnEscape: false,
    lockScroll: true,
    autoFocus: false,
    restoreFocus: true,
  });

  useEffect(() => {
    if (active) headingRef.current?.focus();
  }, [active]);

  if (!active) return <>{children}</>;

  // ── Under-age block ───────────────────────────────────────────────────────
  if (blockedUnderAge) {
    return (
      <dialog
        ref={dialogRef}
        open
        aria-modal="true"
        aria-labelledby="age-block-title"
        dir="rtl"
        lang="he"
        className="consent-dialog-backdrop min-h-screen min-h-[100dvh]"
      >
        <div className="consent-dialog-panel">
          <p className="consent-dialog-eyebrow">SparkOS Fitness</p>
          <h1 id="age-block-title" ref={headingRef} tabIndex={-1} className="consent-dialog-title">
            נדרש אישור הורה
          </h1>
          <p className="consent-dialog-body">
            האפליקציה מיועדת למשתמשים שמלאו להם הגיל המינימלי הנדרש. כדי להמשיך, נדרשים אישור והסכמה
            של הורה או אפוטרופוס.
          </p>
          <p className="consent-dialog-muted">
            לפרטים ולסיוע ניתן לפנות אלינו:{' '}
            <a href="mailto:support@sparkos.fitness" dir="ltr" className="consent-link focus-ring">
              support@sparkos.fitness
            </a>
          </p>
          {/* Escape hatches. A wrong-typed birth year used to brick the account
              here with no way out — not even sign-out. */}
          <div className="flex flex-col gap-2.5 mt-4">
            <Button
              variant="primary"
              onClick={() => {
                // Guest mode skips the server age check entirely; a guest who
                // mistyped their date gets a local-only session instead of a
                // permanent wall.
                clearGuest();
                try {
                  localStorage.setItem('skip_auth', 'true');
                } catch (err) {
                  logger.auth.warn('Age gate guest escape failed', err);
                  window.location.reload();
                  return;
                }
                window.location.reload();
              }}
              fullWidth
            >
              המשך במצב אורח
            </Button>
            <Button
              variant="ghost"
              onClick={async () => {
                try {
                  const { signOut } = await import('../../services/supabaseAuth');
                  await signOut();
                } catch (err) {
                  logger.auth.warn('Age gate sign-out failed', err);
                }
                window.location.href = '/';
              }}
              fullWidth
            >
              התנתקות מהחשבון
            </Button>
          </div>
        </div>
      </dialog>
    );
  }

  // ── DOB collection ────────────────────────────────────────────────────────
  const todayISO = new Date().toISOString().slice(0, 10);
  const previewAge = dob ? computeAge(dob) : null;
  const canSubmit = dob !== '' && !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await submit(dob);
    } catch {
      setError('שמירת התאריך נכשלה. בדקו את החיבור ונסו שוב.');
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      open
      aria-modal="true"
      aria-labelledby="age-gate-title"
      dir="rtl"
      lang="he"
      className="consent-dialog-backdrop min-h-screen min-h-[100dvh]"
    >
      <div className="consent-dialog-panel">
        <p className="consent-dialog-eyebrow">SparkOS Fitness</p>
        <h1 id="age-gate-title" ref={headingRef} tabIndex={-1} className="consent-dialog-title">
          מה תאריך הלידה?
        </h1>
        <p className="consent-dialog-body">
          נשתמש בתאריך כדי לוודא עמידה בדרישת הגיל לשימוש באפליקציה.
        </p>

        <label htmlFor="age-gate-dob" className="consent-dialog-label">
          תאריך לידה
        </label>
        <input
          id="age-gate-dob"
          type="date"
          dir="ltr"
          value={dob}
          max={todayISO}
          placeholder="יום/חודש/שנה"
          aria-describedby="age-gate-dob-hint"
          onChange={(e) => setDob(e.target.value)}
          className="consent-dob-input"
        />
        <p id="age-gate-dob-hint" className="consent-dialog-hint">
          בפורמט יום/חודש/שנה
        </p>

        <div aria-live="polite" aria-atomic="true">
          {previewAge !== null && previewAge >= 0 && (
            <m.p
              key={previewAge}
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
              animate={
                reducedMotion
                  ? { opacity: 1 }
                  : { opacity: 1, scale: [0.9, 1.08, 1], transition: { duration: 0.4 } }
              }
              className="consent-dialog-age-preview"
            >
              גיל:{' '}
              <span
                dir="ltr"
                className="kinetic-number"
                style={{ color: 'var(--fs-ink)', fontWeight: 600 }}
              >
                {previewAge}
              </span>
            </m.p>
          )}
        </div>

        {error && (
          <p role="alert" className="consent-dialog-error">
            {error}
          </p>
        )}

        <Button
          variant="editorial"
          type="button"
          onClick={handleSubmit}
          disabled={!canSubmit}
          loading={submitting}
          loadingLabel="שומרים…"
          fullWidth
          className="focus-visible:outline-[var(--fs-accent)]"
          style={{
            marginTop: 20,
            // Keep the established mint-fill CTA look; editorial's navy fill is
            // overridden here so the age gate matches the rest of the flow.
            background: canSubmit || submitting ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
            color: canSubmit || submitting ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
          }}
        >
          המשך
        </Button>
      </div>
    </dialog>
  );
}
