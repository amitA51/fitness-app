/**
 * SPARKOS FITNESS — Login Page
 * Sign In / Sign Up with Supabase Auth
 * Fresh Steel Design — Minimal, Action-oriented
 *
 * Step-router shell: owns step state + auth navigation handlers and
 * renders the step components from ./login/steps.
 */

import { AnimatePresence } from 'framer-motion';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useBackHandler } from '../platform/useDismissible';
import { initSupabaseAuth } from '../services/supabaseAuth';
import { DesktopShowcase } from './login/components/DesktopShowcase';
import { Masthead } from './login/components/Masthead';
import {
  consumeSignUpIntent,
  hasSignUpIntent,
  markWelcomeSeen,
  shouldShowWelcome,
} from './login/firstLaunch';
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
      className="min-h-screen min-h-[100dvh] flex flex-col ambient-mesh ambient-mesh-strong"
      // The cookie banner publishes its height while it is up; the page leaves
      // that much room so the banner never sits over a submit button.
      style={{
        background: 'var(--fs-bg)',
        minHeight: 'calc(100dvh - var(--fs-consent-banner-h, 0px))',
      }}
      dir="rtl"
      lang="he"
    >
      {/* Skip link */}
      <a href="#main-content" className="skip-link">
        דילוג לתוכן
      </a>

      {/* Brand lockup. Static accent dot — NOT an animated/lime "live" status
          dot (anti-slop: no blinking live indicators; lime is PR-only). */}
      <div
        className="absolute z-20 flex items-center gap-2"
        style={{
          top: 'max(12px, env(safe-area-inset-top, 12px))',
          insetInlineEnd: '16px',
          fontFamily: 'var(--font-mono)',
          fontSize: '10px',
          letterSpacing: '-0.01em',
          color: 'var(--fs-ink)',
          pointerEvents: 'none',
        }}
        aria-hidden="true"
      >
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: 'var(--fs-accent)',
            flexShrink: 0,
          }}
        />
        SparkOS
      </div>

      {/* Mobile Masthead — desktop replaces it with the full editorial split showcase */}
      <div className="lg:hidden">
        <Masthead />
      </div>

      {/* Main content — split editorial showcase + elevated auth card on desktop */}
      <main
        id="main-content"
        className="flex-1 flex flex-col w-full lg:grid lg:grid-cols-12 lg:gap-10 lg:items-center lg:max-w-5xl lg:mx-auto lg:px-8 lg:py-10"
      >
        <div className="hidden lg:block lg:col-span-6">
          <DesktopShowcase />
        </div>

        <div
          className="flex-1 flex flex-col w-full lg:flex-none lg:col-span-6 lg:rounded-3xl lg:overflow-hidden lg:py-4 lg:shadow-lg"
          style={{
            background: 'var(--fs-surface)',
            border: '1px solid var(--color-border)',
          }}
        >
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

      {/* Footer */}
      <footer className="px-5 py-6 text-center" style={{ background: 'var(--fs-primary)' }}>
        <p
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '9px',
            // on-navy tint, not fs-muted — muted is 2.1:1 on the navy footer band
            color: 'rgba(var(--text-on-navy-rgb), 0.6)',
            letterSpacing: '-0.01em',
          }}
        >
          SPARKOS · יומן אימונים · 2026
        </p>
      </footer>
    </div>
  );
}
