/**
 * SPARKOS FITNESS — Login Page
 * Sign In / Sign Up with Supabase Auth
 * Fresh Steel Design — Minimal, Action-oriented
 *
 * Step-router shell: owns step state + auth navigation handlers and
 * renders the step components from ./login/steps.
 */

import { AnimatePresence } from 'framer-motion';
import { Accessibility } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useBackHandler } from '../platform/useDismissible';
import { openA11yWidget } from '../services/a11yPrefs';
import { initSupabaseAuth } from '../services/supabaseAuth';
import { DesktopShowcase } from './login/components/DesktopShowcase';
import { Masthead } from './login/components/Masthead';
import {
  consumeSignUpIntent,
  hasSignUpIntent,
  markWelcomeSeen,
  shouldShowWelcome,
} from './login/firstLaunch';
import './login/login.css';
import { ChoiceStep } from './login/steps/ChoiceStep';
import { ForgotPasswordStep } from './login/steps/ForgotPasswordStep';
import { SignInStep } from './login/steps/SignInStep';
import { SignUpStep } from './login/steps/SignUpStep';
import { WelcomeStep } from './login/steps/WelcomeStep';
import type { FormStep } from './login/types';

// ============================================================================
// MAIN LOGIN PAGE COMPONENT
// ============================================================================

export default function LoginPage() {
  const navigate = useNavigate();
  const { skipAuth } = useAuth();
  // A brand-new install opens on the welcome; anyone coming back to sign in
  // (signed out, session ended, guest asking to sign in, invite) on the choice.
  const [rootStep] = useState<FormStep>(() => (shouldShowWelcome() ? 'welcome' : 'choice'));
  // The soft offer at the end of onboarding asks for the sign-up form directly.
  const [step, setStep] = useState<FormStep>(() =>
    hasSignUpIntent() ? 'new-user-form' : rootStep
  );
  const [isSupabaseConfigured, setIsSupabaseConfigured] = useState(false);

  useEffect(() => {
    let active = true;
    initSupabaseAuth();
    import('../lib/supabase')
      .then(({ isSupabaseConfigured }) => {
        if (active) setIsSupabaseConfigured(isSupabaseConfigured());
      })
      .catch(() => {
        if (active) setIsSupabaseConfigured(false);
      });
    // Cleared after the first render (not inside the state initialiser, which
    // StrictMode runs twice), so the form opens once.
    consumeSignUpIntent();
    return () => {
      active = false;
    };
  }, []);

  const handleSuccess = useCallback(() => {
    // Clear onboarding flag and redirect
    navigate('/', { replace: true });
  }, [navigate]);

  const handleSignIn = useCallback(() => {
    setStep('credentials');
  }, []);

  const handleSignUp = useCallback(() => {
    setStep('new-user-form');
  }, []);

  const handleGuest = useCallback(() => {
    skipAuth();
  }, [skipAuth]);

  // Welcome: the main action is onboarding as a guest, exactly the same entry
  // as "המשיכו כאורח" (same guest mode, same age/consent behaviour after it).
  const handleWelcomeStart = useCallback(() => {
    markWelcomeSeen();
    skipAuth();
  }, [skipAuth]);

  const handleHaveAccount = useCallback(() => {
    markWelcomeSeen();
    setStep('choice');
  }, []);

  const handleBack = useCallback(() => {
    setStep('choice');
  }, []);

  // Android back on a sub-step (sign in, sign up, forgot password) returns to
  // the choice, like the on-screen back link; on the choice of a first launch
  // it returns to the welcome; on the first screen it falls through to the
  // app-level rule (send the app to the background).
  const handleHardwareBack = useCallback(() => {
    setStep((current) => (current === 'choice' ? 'welcome' : 'choice'));
  }, []);
  useBackHandler(handleHardwareBack, step !== rootStep);

  const handleForgotPassword = useCallback(() => {
    setStep('forgot-password');
  }, []);

  return (
    <div
      className="login-shell min-h-screen min-h-[100dvh] flex flex-col ambient-mesh ambient-mesh-strong"
      dir="rtl"
      lang="he"
    >
      {/* Skip link */}
      <a href="#main-content" className="skip-link">
        דילוג לתוכן הראשי
      </a>

      {/* Brand lockup. Static accent dot — NOT an animated/lime "live" status
          dot (anti-slop: no blinking live indicators; lime is PR-only). */}
      <div className="login-brand-corner absolute z-20 flex items-center gap-2" aria-hidden="true">
        <span className="login-brand-dot" />
        <span dir="ltr">SparkOS</span>
      </div>

      {/* Mobile Masthead — desktop replaces it with the full editorial split showcase */}
      <div className="lg:hidden">
        <Masthead />
      </div>

      {/* Main content — split editorial showcase + elevated auth card on desktop */}
      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 flex flex-col w-full lg:grid lg:grid-cols-12 lg:gap-10 lg:items-center lg:max-w-5xl lg:mx-auto lg:px-8 lg:py-10"
      >
        <div className="hidden lg:block lg:col-span-6">
          <DesktopShowcase />
        </div>

        <div className="login-auth-card flex-1 flex flex-col w-full border-t border-[var(--color-border)] lg:flex-none lg:col-span-6 lg:rounded-3xl lg:border lg:overflow-hidden lg:py-4">
          <AnimatePresence mode="wait">
            {step === 'welcome' && (
              <WelcomeStep
                key="welcome"
                onStart={handleWelcomeStart}
                onHaveAccount={handleHaveAccount}
              />
            )}
            {step === 'choice' && (
              <ChoiceStep
                key="choice"
                onSignIn={handleSignIn}
                onSignUp={handleSignUp}
                onGuest={handleGuest}
              />
            )}
            {step === 'credentials' && (
              <SignInStep
                key="signin"
                onBack={handleBack}
                onForgotPassword={handleForgotPassword}
                onSuccess={handleSuccess}
                onSwitchToSignUp={handleSignUp}
                isSupabaseConfigured={isSupabaseConfigured}
              />
            )}
            {step === 'new-user-form' && (
              <SignUpStep
                key="signup"
                onBack={handleBack}
                onSuccess={handleSuccess}
                onSwitchToSignIn={handleSignIn}
                isSupabaseConfigured={isSupabaseConfigured}
              />
            )}
            {step === 'forgot-password' && <ForgotPasswordStep key="forgot" onBack={handleBack} />}
          </AnimatePresence>
        </div>
      </main>

      {/* Footer — Fresh Steel tinted band (var(--fs-surface-2)) with persistent
          IS 5568 accessibility statement + legal links. On mobile (< lg), the
          floating AccessibilityWidget FAB is the single menu trigger so we
          avoid stacking duplicate accessibility buttons or (Alt+A) clutter. */}
      <footer className="login-footer px-5 py-4 lg:py-5 text-center">
        <nav
          aria-label="קישורי נגישות ומשפט"
          className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 mb-6 lg:mb-2"
        >
          <Link
            to="/accessibility"
            className="login-footer-link focus-ring inline-flex items-center px-2 transition-opacity hover:opacity-85 hover:underline underline-offset-4"
          >
            הצהרת נגישות
          </Link>
          <Link
            to="/legal/terms"
            className="login-footer-link focus-ring inline-flex items-center px-2 transition-opacity hover:opacity-85 hover:underline underline-offset-4"
          >
            תנאי שימוש
          </Link>
          <Link
            to="/legal/privacy"
            className="login-footer-link focus-ring inline-flex items-center px-2 transition-opacity hover:opacity-85 hover:underline underline-offset-4"
          >
            מדיניות פרטיות
          </Link>
          <button
            type="button"
            onClick={openA11yWidget}
            aria-keyshortcuts="Alt+A"
            className="login-footer-btn focus-ring hidden lg:inline-flex items-center gap-1.5 px-2.5 transition-[opacity,transform] duration-150 hover:opacity-85 hover:underline underline-offset-4 active:scale-[0.98] motion-reduce:active:scale-100"
          >
            <Accessibility size={15} aria-hidden="true" />
            <span>
              נגישות
              <span className="hidden lg:inline">
                {' '}
                (<span dir="ltr">Alt+A</span>)
              </span>
            </span>
          </button>
        </nav>
        <p className="login-footer-copyright">
          <span dir="ltr">SparkOS</span> · יומן אימונים · 2026
        </p>
      </footer>
    </div>
  );
}
