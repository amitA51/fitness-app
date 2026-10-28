import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutSet } from '../../../../types';

vi.mock('../../../../hooks/useHapticFeedback', () => {
  const api = { impact: vi.fn(), tap: vi.fn(), selection: vi.fn() };
  return { useHapticFeedback: () => api, default: () => api };
});

import TimedHoldInput from '../TimedHoldInput';

const mkSet = (over: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: 's1',
  setNumber: 1,
  reps: 0,
  weight: 0,
  rpe: null,
  isWarmup: false,
  isCompleted: false,
  notes: '',
  completedAt: null,
  ...over,
});

describe('TimedHoldInput', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-28T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('steps the hold in 5-second taps and clears any rep target', () => {
    const onChange = vi.fn();
    render(<TimedHoldInput set={mkSet({ duration: 30, reps: 60 })} onChange={onChange} />);
    expect(screen.getByTestId('hold-value')).toHaveTextContent('0:30');
    fireEvent.click(screen.getByRole('button', { name: 'הוסיפו 5 שניות' }));
    expect(onChange).toHaveBeenLastCalledWith({ duration: 35, reps: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'הפחיתו 5 שניות' }));
    expect(onChange).toHaveBeenLastCalledWith({ duration: 25, reps: 0 });
  });

  it('the stopwatch writes the elapsed time from timestamps', () => {
    const onChange = vi.fn();
    render(<TimedHoldInput set={mkSet()} onChange={onChange} />);
    fireEvent.click(screen.getByTestId('hold-stopwatch'));
    expect(screen.getByTestId('hold-stopwatch')).toHaveAttribute('aria-pressed', 'true');
    // 47 s pass (e.g. the screen locked) — the display reads the real time.
    act(() => {
      vi.setSystemTime(new Date('2026-10-28T12:00:47Z'));
      vi.advanceTimersByTime(250);
    });
    expect(screen.getByTestId('hold-value')).toHaveTextContent('0:47');
    fireEvent.click(screen.getByTestId('hold-stopwatch'));
    expect(onChange).toHaveBeenLastCalledWith({ duration: 47, reps: 0 });
  });

  it('offers last session’s time as a one-tap ghost', () => {
    const onChange = vi.fn();
    render(
      <TimedHoldInput set={mkSet()} previousSet={mkSet({ duration: 60 })} onChange={onChange} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'השתמשו בזמן הקודם 1:00' }));
    expect(onChange).toHaveBeenLastCalledWith({ duration: 60, reps: 0 });
  });
});
