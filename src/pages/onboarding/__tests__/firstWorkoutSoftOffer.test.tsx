// ============================================================================
// First-workout screen — the soft account offer (T-155)
// ============================================================================
// Sign-up is offered once the user has a plan in front of them: one line and
// one button under the workout card, guests only, never a dialog. Tapping it
// finishes onboarding exactly like "אחר כך" (answers kept) and asks the login
// screen for the sign-up form.
// ============================================================================

import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cloud = vi.hoisted(() => ({ configured: true }));
vi.mock('../../../lib/supabase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/supabase')>()),
  isSupabaseConfigured: () => cloud.configured,
}));

import { SIGN_UP_INTENT_KEY } from '../../login/firstLaunch';
import { FirstWorkoutStep } from '../steps/FirstWorkoutStep';

const OFFER = { name: 'שמרו את ההתקדמות בחשבון' };

const renderStep = () => {
  const onLater = vi.fn();
  const onStart = vi.fn();
  render(
    <FirstWorkoutStep
      pick={{
        kind: 'template',
        builtinId: 't',
        name: 'חזה + כתפיים',
        exerciseCount: 5,
        minutes: 41,
      }}
      name="דנה"
      busy={false}
      onStart={onStart}
      onLater={onLater}
      onBack={vi.fn()}
    />
  );
  return { onLater, onStart };
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  cloud.configured = true;
});

describe('FirstWorkoutStep soft account offer', () => {
  it('a guest sees one line and one button, below the workout and its start button', () => {
    localStorage.setItem('skip_auth', 'true');
    renderStep();

    expect(screen.getByText('האימונים נשמרים כרגע רק במכשיר הזה.')).toBeInTheDocument();
    expect(screen.getByRole('button', OFFER)).toBeInTheDocument();
    // The primary action is still the workout, and nothing is modal.
    expect(screen.getByRole('button', { name: /התחילו עכשיו/ })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('tapping it finishes onboarding like "אחר כך" and asks for the sign-up form', () => {
    localStorage.setItem('skip_auth', 'true');
    const { onLater, onStart } = renderStep();

    fireEvent.click(screen.getByRole('button', OFFER));

    expect(onLater).toHaveBeenCalledTimes(1);
    expect(onStart).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(SIGN_UP_INTENT_KEY)).toBe('true');
  });

  it('is not offered to someone who already has an account', () => {
    renderStep();
    expect(screen.queryByRole('button', OFFER)).not.toBeInTheDocument();
  });

  it('is not offered when accounts are unavailable on this build', () => {
    localStorage.setItem('skip_auth', 'true');
    cloud.configured = false;
    renderStep();
    expect(screen.queryByRole('button', OFFER)).not.toBeInTheDocument();
  });
});
