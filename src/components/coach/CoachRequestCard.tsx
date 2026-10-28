// ============================================================================
// CoachRequestCard — "I am a coach" for a signed-in trainee.
//
// Files a request in public.coach_requests; the app owner approves it on the
// operator screen. Nothing here promotes anyone. Self-contained: it reads its own state,
// so a caller only places it.
//
// Renders NOTHING when the request cannot be made — guest, signed out, the
// migration not applied yet, a coach account, or a failed read. No error toast
// in any of those cases: the card is an offer, not a feature the user is
// waiting on.
// ============================================================================

import { useCallback, useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCoach } from '../../contexts/CoachContext';
import {
  COACH_REQUEST_LIMITS,
  type CoachRequestFieldErrors,
  type MyCoachRequestState,
  type SubmitCoachRequestError,
  getMyCoachRequest,
  submitCoachRequest,
  validateCoachRequest,
} from '../../services/coach/coachRequestService';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Input } from '../ui/Input';
import { SectionLabel } from '../ui/SettingsSectionLabel';
import { Textarea } from '../ui/Textarea';

export const COACH_REQUEST_TITLE = 'אני מאמן/ת — בקשת חשבון מאמן';
export const COACH_REQUEST_PENDING_TEXT = 'הבקשה נשלחה — נחזור אליכם';

const BUSINESS_NAME_ERRORS: Record<NonNullable<CoachRequestFieldErrors['businessName']>, string> = {
  required: 'כתבו את שם העסק או את השם המקצועי שלכם',
  too_short: 'השם קצר מדי',
  too_long: `עד ${COACH_REQUEST_LIMITS.businessNameMax} תווים`,
};

/** Submit failure to Hebrew. `unavailable` and `already` never reach here. */
export function coachRequestErrorMessage(error: SubmitCoachRequestError): string {
  switch (error) {
    case 'rate_limited':
      return 'יש כרגע עומס בקשות. נסו שוב בעוד שעה.';
    case 'offline':
      return 'אין חיבור לאינטרנט. נסו שוב כשתהיו מחוברים.';
    case 'invalid':
      return 'חלק מהפרטים לא תקינים. בדקו ונסו שוב.';
    default:
      return 'השליחה נכשלה. נסו שוב.';
  }
}

type LoadState = { kind: 'loading' } | MyCoachRequestState;

export interface CoachRequestCardProps {
  /** Optional heading rendered above the card, inside the same visibility gate
   * (so a hidden card never leaves an orphan heading behind). */
  sectionLabel?: string;
  className?: string;
}

export function CoachRequestCard({ sectionLabel, className = '' }: CoachRequestCardProps) {
  const { isCoach, loading: roleLoading, refresh } = useCoach();
  const navigate = useNavigate();
  const headingId = useId();

  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [open, setOpen] = useState(false);
  const [businessName, setBusinessName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState<CoachRequestFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setState(await getMyCoachRequest());
  }, []);

  useEffect(() => {
    if (roleLoading || isCoach) return;
    let cancelled = false;
    void getMyCoachRequest().then((next) => {
      if (!cancelled) setState(next);
    });
    return () => {
      cancelled = true;
    };
  }, [roleLoading, isCoach]);

  const submit = async () => {
    const input = { businessName, phone, message };
    const errors = validateCoachRequest(input);
    setFieldErrors(errors);
    setSubmitError(null);
    if (Object.keys(errors).length > 0) return;

    setSending(true);
    const res = await submitCoachRequest(input);
    setSending(false);

    if (res.ok) {
      setOpen(false);
      setState({ kind: 'request', request: res.request });
      return;
    }
    if (res.error === 'unavailable') {
      setState({ kind: 'unavailable' });
      return;
    }
    if (res.error === 'already') {
      // Filed from another device or tab: show what the server holds.
      setOpen(false);
      await load();
      return;
    }
    setSubmitError(coachRequestErrorMessage(res.error));
  };

  if (roleLoading || isCoach) return null;
  if (state.kind === 'loading' || state.kind === 'unavailable') return null;

  const status = state.kind === 'request' ? state.request.status : null;

  const body = (
    <Card
      variant="elevated"
      asymmetric
      role="region"
      aria-labelledby={headingId}
      className={className}
    >
      <h3
        id={headingId}
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 700,
          fontSize: 17,
          color: 'var(--fs-heading)',
          margin: 0,
        }}
      >
        {COACH_REQUEST_TITLE}
      </h3>

      {status === 'pending' && (
        <p role="status" style={textStyle}>
          {COACH_REQUEST_PENDING_TEXT}
        </p>
      )}

      {status === 'approved' && (
        <div className="flex flex-col gap-3">
          <p role="status" style={textStyle}>
            הבקשה אושרה. החשבון שלכם הוא עכשיו חשבון מאמן.
          </p>
          <Button
            variant="primary"
            fullWidth
            onClick={() => {
              void refresh().then(() => navigate('/coach'));
            }}
          >
            למרכז המאמן
          </Button>
        </div>
      )}

      {status === 'rejected' && (
        <p role="status" style={textStyle}>
          הבקשה לא אושרה הפעם.
        </p>
      )}

      {status === null && !open && (
        <div className="flex flex-col gap-3">
          <p style={textStyle}>
            עם חשבון מאמן אפשר לבנות תוכניות, לעקוב אחרי האימונים של המתאמנים ולשלוח להם הודעות.
            השאירו פרטים ונחזור אליכם.
          </p>
          <Button variant="secondary" fullWidth onClick={() => setOpen(true)}>
            לבקשת חשבון מאמן
          </Button>
        </div>
      )}

      {status === null && open && (
        <form
          className="flex flex-col gap-4"
          style={{ marginTop: 12 }}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Input
            label="שם העסק או השם המקצועי"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            maxLength={COACH_REQUEST_LIMITS.businessNameMax}
            autoComplete="organization"
            dir="auto"
            required
            error={fieldErrors.businessName && BUSINESS_NAME_ERRORS[fieldErrors.businessName]}
          />
          <Input
            label="טלפון לחזרה (לא חובה)"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            maxLength={COACH_REQUEST_LIMITS.phoneMax}
            autoComplete="tel"
            dir="ltr"
            error={fieldErrors.phone && 'מספר הטלפון לא תקין'}
          />
          <Textarea
            label="כמה מילים עליכם (לא חובה)"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={COACH_REQUEST_LIMITS.messageMax}
            rows={3}
            dir="auto"
            placeholder="למשל: אימוני כוח, 12 מתאמנים, סטודיו בחיפה"
            error={fieldErrors.message && `עד ${COACH_REQUEST_LIMITS.messageMax} תווים`}
          />
          {submitError && (
            <p role="alert" style={{ ...textStyle, color: 'var(--color-error)', marginTop: 0 }}>
              {submitError}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" variant="primary" isLoading={sending} className="flex-1">
              שליחת הבקשה
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={sending}
              onClick={() => {
                setOpen(false);
                setFieldErrors({});
                setSubmitError(null);
              }}
            >
              ביטול
            </Button>
          </div>
        </form>
      )}
    </Card>
  );

  if (!sectionLabel) return body;
  return (
    <div className="mb-5">
      <SectionLabel>{sectionLabel}</SectionLabel>
      {body}
    </div>
  );
}

const textStyle = {
  fontFamily: 'var(--font-body)',
  fontSize: 14,
  lineHeight: 1.6,
  color: 'var(--fs-muted)',
  margin: '8px 0 0',
} as const;

export default CoachRequestCard;
