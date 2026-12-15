/**
 * STEP: SIGN UP (NEW USER)
 */

import { m } from 'framer-motion';
import { ChevronRight, Mail, User, UserPlus } from 'lucide-react';
import { useCallback, useReducer } from 'react';
import { AnnualInput } from '../../../components/ui/AnnualInput';
import { AnnualPasswordInput } from '../../../components/ui/AnnualPasswordInput';
import { Button } from '../../../components/ui/Button';
import { authErrorMessage } from '../../../services/authErrors';
import { passwordRuleError, signUp } from '../../../services/supabaseAuth';
import { logger } from '../../../utils/logger';
import { slideFromRight, staggerContainer, staggerItem } from '../animations';
import { AuthErrorBanner } from '../components/AuthErrorBanner';
import { AuthStepHeader } from '../components/AuthStepHeader';
import { GhostLink } from '../components/GhostLink';
import { PasswordChecklist } from '../components/PasswordChecklist';
import { PrimaryActionRow } from '../components/PrimaryActionRow';
import { SignUpConfirmView } from '../components/SignUpConfirmView';
import '../login.css';
import type { SignUpFormData, ValidationErrors } from '../types';

type SignUpTextField = 'fullName' | 'email' | 'password' | 'confirmPassword';

interface SignUpState {
  form: SignUpFormData;
  errors: ValidationErrors;
  loading: boolean;
  generalError: string;
  confirmSent: boolean;
}

type SignUpAction =
  | { type: 'setField'; field: SignUpTextField; value: string }
  | { type: 'setValidationErrors'; errors: ValidationErrors }
  | { type: 'setGeneralError'; message: string }
  | { type: 'submitStart' }
  | { type: 'submitConfirmSent' }
  | { type: 'submitFinish' };

const INITIAL_STATE: SignUpState = {
  form: {
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    showPassword: false,
    showConfirmPassword: false,
  },
  errors: {},
  loading: false,
  generalError: '',
  confirmSent: false,
};

function signUpReducer(state: SignUpState, action: SignUpAction): SignUpState {
  switch (action.type) {
    case 'setField': {
      const nextErrors = { ...state.errors };
      delete nextErrors[action.field];
      return {
        ...state,
        form: { ...state.form, [action.field]: action.value },
        errors: nextErrors,
        generalError: '',
      };
    }
    case 'setValidationErrors':
      return { ...state, errors: action.errors };
    case 'setGeneralError':
      return { ...state, generalError: action.message };
    case 'submitStart':
      return { ...state, loading: true, generalError: '' };
    case 'submitConfirmSent':
      return { ...state, confirmSent: true };
    case 'submitFinish':
      return { ...state, loading: false };
    default:
      return state;
  }
}

interface SignUpStepProps {
  onBack: () => void;
  /** The account is ready and signed in — same exit as a successful sign-in. */
  onSuccess: () => void;
  onSwitchToSignIn?: () => void;
  isSupabaseConfigured: boolean;
}

export function SignUpStep({
  onBack,
  onSuccess,
  onSwitchToSignIn,
  isSupabaseConfigured,
}: SignUpStepProps) {
  const [state, dispatch] = useReducer(signUpReducer, INITIAL_STATE);
  const { form, errors, loading, generalError, confirmSent } = state;

  const validate = useCallback((): boolean => {
    const newErrors: ValidationErrors = {};
    if (!form.fullName.trim()) {
      newErrors.fullName = 'שם מלא הוא שדה חובה';
    } else if (form.fullName.trim().length < 2) {
      newErrors.fullName = 'שם חייב להכיל לפחות 2 תווים';
    }
    if (!form.email.trim()) {
      newErrors.email = 'אימייל הוא שדה חובה';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      newErrors.email = 'כתובת אימייל לא תקינה';
    }
    if (!form.password) {
      newErrors.password = 'סיסמה היא שדה חובה';
    } else {
      // The same rule the password-reset page applies, so an account is never
      // created with a password it could not be reset to.
      const ruleError = passwordRuleError(form.password);
      if (ruleError) newErrors.password = ruleError;
    }
    if (!form.confirmPassword) {
      newErrors.confirmPassword = 'נא לאמת את הסיסמה';
    } else if (form.password !== form.confirmPassword) {
      newErrors.confirmPassword = 'הסיסמאות אינן תואמות';
    }
    dispatch({ type: 'setValidationErrors', errors: newErrors });
    return Object.keys(newErrors).length === 0;
  }, [form.fullName, form.email, form.password, form.confirmPassword]);

  const handleSignUpSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (loading || !validate()) return;

      if (!isSupabaseConfigured) {
        dispatch({
          type: 'setGeneralError',
          message: 'ההרשמה אינה זמינה כרגע. אפשר להמשיך במצב אורח ולהירשם מאוחר יותר.',
        });
        return;
      }

      dispatch({ type: 'submitStart' });
      // finally: whatever happens below, the button must not keep spinning.
      try {
        const { session, error, errorKind } = await signUp(form.email.trim(), form.password, {
          full_name: form.fullName.trim(),
        });
        if (error) {
          if (errorKind === 'unknown') logger.auth.warn('Unrecognized sign-up error', error);
          dispatch({ type: 'setGeneralError', message: authErrorMessage(errorKind) });
          return;
        }
        // A project that confirms addresses automatically signs the user in
        // right away and sends no email at all — "check your inbox" with a
        // resend button would be a dead end. Only a sign-up WITHOUT a session
        // genuinely waits on the confirmation link.
        if (session) {
          onSuccess();
          return;
        }
        dispatch({ type: 'submitConfirmSent' });
      } finally {
        dispatch({ type: 'submitFinish' });
      }
    },
    [loading, form, validate, isSupabaseConfigured, onSuccess]
  );

  if (confirmSent) {
    return <SignUpConfirmView email={form.email} onBack={onBack} />;
  }

  return (
    <m.div key="signup" {...slideFromRight} className="flex flex-col">
      {/* Back button */}
      <div className="px-5 pt-5">
        <GhostLink onClick={onBack}>
          <ChevronRight size={16} aria-hidden="true" className="ltr:rotate-180" />
          חזרה
        </GhostLink>
      </div>

      <form onSubmit={handleSignUpSubmit} noValidate className="flex flex-col flex-1">
        <m.div
          variants={staggerContainer}
          initial="initial"
          animate="animate"
          className="flex flex-col gap-5 p-5 flex-1"
        >
          <AuthStepHeader icon={UserPlus} title="חשבון חדש" subtitle="כמה פרטים ומתחילים" />

          {/* Chapter-style section marker */}
          <m.div variants={staggerItem} className="flex items-center gap-3 mt-1">
            <span className="login-section-label">פרופיל</span>
            <div className="login-divider-line flex-1" />
          </m.div>

          <m.div variants={staggerItem}>
            <AnnualInput
              label="שם מלא"
              type="text"
              value={form.fullName}
              onChange={(value) => dispatch({ type: 'setField', field: 'fullName', value })}
              placeholder="ישראל ישראלי"
              icon={<User size={16} aria-hidden="true" />}
              error={errors.fullName}
              autoComplete="name"
              enterKeyHint="next"
              autoFocus
            />
          </m.div>

          <m.div variants={staggerItem}>
            <AnnualInput
              label="דוא״ל"
              type="email"
              inputMode="email"
              value={form.email}
              onChange={(value) => dispatch({ type: 'setField', field: 'email', value })}
              placeholder="name@example.co.il"
              icon={<Mail size={16} aria-hidden="true" />}
              error={errors.email}
              autoComplete="email"
              enterKeyHint="next"
            />
          </m.div>

          {/* Password section */}
          <m.div variants={staggerItem} className="flex items-center gap-3 mt-1">
            <span className="login-section-label">אבטחה</span>
            <div className="login-divider-line flex-1" />
          </m.div>

          <m.div variants={staggerItem}>
            <AnnualPasswordInput
              label="סיסמה"
              value={form.password}
              onChange={(value) => dispatch({ type: 'setField', field: 'password', value })}
              placeholder="לפחות 8 תווים, אות וספרה"
              error={errors.password}
              autoComplete="new-password"
              enterKeyHint="next"
              showStrength
            />
            <PasswordChecklist password={form.password} />
          </m.div>

          <m.div variants={staggerItem}>
            <AnnualPasswordInput
              label="אישור סיסמה"
              value={form.confirmPassword}
              onChange={(value) => dispatch({ type: 'setField', field: 'confirmPassword', value })}
              placeholder="הקלידו שוב את הסיסמה"
              error={errors.confirmPassword}
              autoComplete="new-password"
              enterKeyHint="go"
            />
          </m.div>

          {/* General error — crisp semantic surface card */}
          {generalError && <AuthErrorBanner message={generalError} />}
        </m.div>

        {/* Submit button */}
        <PrimaryActionRow className="flex flex-col gap-3">
          <Button
            variant="editorial"
            type="submit"
            isLoading={loading}
            disabled={loading}
            fullWidth
          >
            יצירת חשבון
          </Button>
          {onSwitchToSignIn && (
            <p className="login-switch-prompt text-center m-0">
              כבר יש חשבון?{' '}
              <button
                type="button"
                onClick={onSwitchToSignIn}
                className="login-switch-btn focus-ring font-semibold hover:underline active:scale-[0.98] motion-reduce:active:scale-100"
              >
                התחברות
              </button>
            </p>
          )}
        </PrimaryActionRow>
      </form>
    </m.div>
  );
}
