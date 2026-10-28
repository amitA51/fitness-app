// ============================================================================
// T-142 — AccountSection (guest entry) + WorkoutPrefsSection (haptics label).
// ============================================================================

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

const clearGuest = vi.fn();
vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({ clearGuest }),
}));

import { DEFAULT_WORKOUT_PREFS } from '../../types';
import { AccountSection } from '../AccountSection';
import { WorkoutPrefsSection } from '../WorkoutPrefsSection';

describe('AccountSection · guest', () => {
  it('says what signing in adds, and the button leads to sign-in', async () => {
    render(<AccountSection authEmail={null} onSignOut={vi.fn()} />);

    expect(screen.getByText(/התחברו כדי לגבות ולסנכרן/)).toBeInTheDocument();
    expect(screen.getByText(/שמורים רק במכשיר הזה/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'התחברות או הרשמה' }));
    expect(clearGuest).toHaveBeenCalledTimes(1);
  });

  it('shows the email and sign-out when signed in', async () => {
    const onSignOut = vi.fn();
    render(<AccountSection authEmail="lifter@example.com" onSignOut={onSignOut} />);

    expect(screen.getByText('lifter@example.com')).toBeInTheDocument();
    expect(screen.queryByText(/התחברו כדי לגבות/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'התנתקות' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});

describe('WorkoutPrefsSection · haptics', () => {
  it('labels the row in Hebrew only and flips hapticsEnabled', async () => {
    const commitWorkout = vi.fn();
    render(
      <WorkoutPrefsSection
        workoutPrefs={DEFAULT_WORKOUT_PREFS}
        commitWorkout={commitWorkout}
        workoutSaved={false}
      />
    );

    expect(screen.queryByText(/Haptic/)).toBeNull();
    await userEvent.click(screen.getByRole('switch', { name: 'רטט' }));
    expect(commitWorkout).toHaveBeenCalledWith({ ...DEFAULT_WORKOUT_PREFS, hapticsEnabled: false });
  });
});
