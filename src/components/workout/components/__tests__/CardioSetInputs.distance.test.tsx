import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CardioActivity, WorkoutSet } from '../../../../types';
import { CardioSetInputs } from '../CardioSetInputs';

const set: WorkoutSet = {
  id: 's1',
  setNumber: 1,
  reps: 0,
  weight: 0,
  rpe: null,
  isWarmup: false,
  isCompleted: false,
  notes: '',
  completedAt: null,
};

const renderFor = (activity: CardioActivity) =>
  render(<CardioSetInputs activity={activity} set={set} onChange={vi.fn()} />);

describe('CardioSetInputs distance field', () => {
  it('asks a run for distance as a main field', () => {
    renderFor('run');
    expect(screen.getByLabelText('מרחק')).toBeInTheDocument();
  });

  it('marks distance optional for an elliptical', () => {
    renderFor('elliptical');
    expect(screen.getByLabelText('מרחק (לא חובה)')).toBeInTheDocument();
  });

  it.each(['yoga', 'padel', 'combat', 'hiit'] as const)(
    'never asks %s for distance',
    (activity) => {
      renderFor(activity);
      expect(screen.queryByLabelText(/מרחק/)).not.toBeInTheDocument();
      expect(screen.getByText('זמן')).toBeInTheDocument();
    }
  );
});
