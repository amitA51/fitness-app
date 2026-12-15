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

import { useCallback, useEffect, useId, useReducer, useState } from 'react';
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

const COACH_REQUEST_TITLE = 'אני מאמן/ת — בקשת חשבון מאמן';
const COACH_REQUEST_PENDING_TEXT = 'הבקשה נשלחה — נחזור אליכם';

const BUSINESS_NAME_ERRORS: Record<NonNullable<CoachRequestFieldErrors['businessName']>, string> = {
  required: 'כתבו את שם העסק או את השם המקצועי שלכם',
  too_short: 'השם קצר מדי',
  too_long: `עד ${COACH_REQUEST_LIMITS.businessNameMax} תווים`,
};

/** Submit failure to Hebrew. `unavailable` and `already` never reach here. */
function coachRequestErrorMessage(error: SubmitCoachRequestError): string {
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

interface FormState {
  open: boolean;
  businessName: string;
  phone: string;
  message: string;
  fieldErrors: CoachRequestFieldErrors;
  submitError: string | null;
  sending: boolean;
}

const INITIAL_FORM: FormState = {
  open: false,
  businessName: '',
  phone: '',
  message: '',
  fieldErrors: {},
  submitError: null,
  sending: false,
};

type FormAction =
  | { type: 'open' }
  | { type: 'close' }
  | { type: 'setField'; field: 'businessName' | 'phone' | 'message'; value: string }
  | { type: 'setFieldErrors'; errors: CoachRequestFieldErrors }
  | { type: 'submitStart' }
  | { type: 'submitError'; message: string }
  | { type: 'submitDone' };

function formReducer(state: FormState, action: FormAction): FormState {
  switch (action.type) {
    case 'open':
      return { ...state, open: true };
    case 'close':
      return { ...state, open: false, fieldErrors: {}, submitError: null, sending: false };
    case 'setField':
      return { ...state, [action.field]: action.value };
    case 'setFieldErrors':
      return { ...state, fieldErrors: action.errors, submitError: null };
    case 'submitStart':
      return { ...state, sending: true, fieldErrors: {}, submitError: null };
    case 'submitError':
      return { ...state, sending: false, submitError: action.message };
    case 'submitDone':
      return { ...state, sending: false, open: false };
  }
}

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
  const [form, dispatch] = useReducer(formReducer, INITIAL_FORM);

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
    const input = {
      businessName: form.businessName,
      phone: form.phone,
      message: form.message,
    };
    const errors = validateCoachRequest(input);
    if (Object.keys(errors).length > 0) {
      dispatch({ type: 'setFieldErrors', errors });
      return;
    }

    dispatch({ type: 'submitStart' });
    const res = await submitCoachRequest(input);

    if (res.ok) {
      dispatch({ type: 'submitDone' });
      setState({ kind: 'request', request: res.request });
      return;
    }
    if (res.error === 'unavailable') {
      dispatch({ type: 'submitDone' });
      setState({ kind: 'unavailable' });
      return;
    }
    if (res.error === 'already') {
      // Filed from another device or tab: show what the server holds.
      dispatch({ type: 'submitDone' });
      await load();
      return;
    }
    dispatch({ type: 'submitError', message: coachRequestErrorMessage(res.error) });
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
        className="m-0 font-display text-[17px] font-bold text-[var(--fs-heading)]"
      >
        {COACH_REQUEST_TITLE}
      </h3>

      {status === 'pending' && (
        <output className="block mt-2 font-body text-sm leading-[1.6] text-[var(--fs-muted)]">
          {COACH_REQUEST_PENDING_TEXT}
        </output>
      )}

      {status === 'approved' && (
        <div className="flex flex-col gap-3">
          <output className="block mt-2 font-body text-sm leading-[1.6] text-[var(--fs-muted)]">
            הבקשה אושרה. החשבון שלכם הוא עכשיו חשבון מאמן.
          </output>
          <Button
            type="button"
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
        <output className="block mt-2 font-body text-sm leading-[1.6] text-[var(--fs-muted)]">
          הבקשה לא אושרה הפעם.
        </output>
      )}

      {status === null && !form.open && (
        <div className="flex flex-col gap-3">
          <p className="mt-2 mb-0 font-body text-sm leading-[1.6] text-[var(--fs-muted)]">
            עם חשבון מאמן אפשר לבנות תוכניות, לעקוב אחרי האימונים של המתאמנים ולשלוח להם הודעות.
            השאירו פרטים ונחזור אליכם.
          </p>
          <Button
            type="button"
            variant="secondary"
            fullWidth
            onClick={() => dispatch({ type: 'open' })}
          >
            לבקשת חשבון מאמן
          </Button>
        </div>
      )}

      {status === null && form.open && (
        <form
          className="mt-3 flex flex-col gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Input
            label="שם העסק או השם המקצועי"
            value={form.businessName}
            onChange={(e) =>
              dispatch({ type: 'setField', field: 'businessName', value: e.target.value })
            }
            maxLength={COACH_REQUEST_LIMITS.businessNameMax}
            autoComplete="organization"
            dir="auto"
            required
            error={
              form.fieldErrors.businessName && BUSINESS_NAME_ERRORS[form.fieldErrors.businessName]
            }
          />
          <Input
            label="טלפון לחזרה (לא חובה)"
            type="tel"
            inputMode="tel"
            value={form.phone}
            onChange={(e) => dispatch({ type: 'setField', field: 'phone', value: e.target.value })}
            maxLength={COACH_REQUEST_LIMITS.phoneMax}
            autoComplete="tel"
            dir="ltr"
            error={form.fieldErrors.phone && 'מספר הטלפון לא תקין'}
          />
          <Textarea
            label="כמה מילים עליכם (לא חובה)"
            value={form.message}
            onChange={(e) =>
              dispatch({ type: 'setField', field: 'message', value: e.target.value })
            }
            maxLength={COACH_REQUEST_LIMITS.messageMax}
            rows={3}
            dir="auto"
            placeholder="למשל: אימוני כוח, 12 מתאמנים, סטודיו בחיפה"
            error={form.fieldErrors.message && `עד ${COACH_REQUEST_LIMITS.messageMax} תווים`}
          />
          {form.submitError && (
            <p
              role="alert"
              className="m-0 font-body text-sm leading-[1.6] text-[var(--color-error)]"
            >
              {form.submitError}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" variant="primary" isLoading={form.sending} className="flex-1">
              שליחת הבקשה
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={form.sending}
              onClick={() => dispatch({ type: 'close' })}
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

export default CoachRequestCard;
