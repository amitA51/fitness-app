// ============================================================================
// T-142 — AccountSection (guest entry) + WorkoutPrefsSection (haptics label).
// ============================================================================

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const clearGuest = vi.fn();
vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({ clearGuest }),
}));

import { readFormCheckPrefs, saveFormCheckPrefs } from '../../../../services/formCheck/prefs';
import { DEFAULT_PROFILE, DEFAULT_WORKOUT_PREFS } from '../../types';
import { AccountSection } from '../AccountSection';
import { ProfileSection } from '../ProfileSection';
import { WorkoutPrefsSection } from '../WorkoutPrefsSection';

beforeEach(() => {
  localStorage.clear();
});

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

  it('hydrates and saves camera form-check preferences via readFormCheckPrefs / saveFormCheckPrefs', async () => {
    saveFormCheckPrefs({ voice: 'count', rear: true, autoFinish: false });
    render(
      <WorkoutPrefsSection
        workoutPrefs={DEFAULT_WORKOUT_PREFS}
        commitWorkout={vi.fn()}
        workoutSaved={false}
      />
    );

    expect(screen.getByRole('button', { name: 'רק ספירה' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: /מצלמה אחורית/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('switch', { name: 'סיום סט אוטומטי' })).toHaveAttribute(
      'aria-checked',
      'false'
    );

    await userEvent.click(screen.getByRole('button', { name: 'בלי קול' }));
    await userEvent.click(screen.getByRole('button', { name: /מצלמה קדמית/ }));
    await userEvent.click(screen.getByRole('switch', { name: 'סיום סט אוטומטי' }));

    expect(readFormCheckPrefs()).toMatchObject({ voice: 'mute', rear: false, autoFinish: true });
  });

  it('renders 5 rest-time presets in a single 5-column row and supports showLabel={false}', () => {
    render(
      <WorkoutPrefsSection
        workoutPrefs={DEFAULT_WORKOUT_PREFS}
        commitWorkout={vi.fn()}
        workoutSaved={false}
        showLabel={false}
      />
    );

    expect(screen.queryByText('אימון')).not.toBeInTheDocument();
    const restGroup = screen.getByRole('group', { name: 'זמן מנוחה ברירת מחדל' });
    expect(restGroup).toHaveClass('grid', 'grid-cols-5');
    expect(restGroup.querySelectorAll('button')).toHaveLength(5);
  });
});

describe('ProfileSection · layout and collapsed header', () => {
  it('omits duplicate header when showLabel={false} and centers compact numeric inputs', () => {
    render(
      <ProfileSection
        profile={{ ...DEFAULT_PROFILE, name: 'עמית', age: 29, height: 178, weight: 80.4 }}
        updateProfile={vi.fn()}
        commitProfile={vi.fn()}
        profileSaved={false}
        showLabel={false}
      />
    );

    expect(screen.queryByText('פרטים אישיים')).not.toBeInTheDocument();
    for (const label of ['גיל (שנים)', 'גובה (ס״מ)', 'משקל (ק״ג)']) {
      const input = screen.getByLabelText(label);
      expect(input).toHaveAttribute('dir', 'ltr');
      expect(input).toHaveClass('settings-metric-input', 'kinetic-number', 'text-center');
    }
  });
});
