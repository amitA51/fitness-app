import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const playBeep = vi.fn();
const release = vi.fn();
const requestWakeLock = vi.fn(async () => ({ release }));
vi.mock('../../../../utils/audio', () => ({
  playBeep: (...a: unknown[]) => playBeep(...a),
  unlockAudio: vi.fn(),
}));
vi.mock('../../../../utils/haptics', () => ({ triggerHaptic: vi.fn() }));
vi.mock('../../../../platform/web', () => ({
  webPlatform: { requestWakeLock: () => requestWakeLock() },
}));

import IntervalTimer from '../IntervalTimer';

describe('IntervalTimer', () => {
  let t = 0;
  const now = () => t;
  const advance = (ms: number) =>
    act(() => {
      t += ms;
      vi.advanceTimersByTime(250);
    });

  beforeEach(() => {
    vi.useFakeTimers();
    t = 1_000_000;
    playBeep.mockClear();
    requestWakeLock.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs a Tabata from the default preset, survives a background jump, pauses and saves', async () => {
    const onSave = vi.fn();
    render(<IntervalTimer onSave={onSave} onClose={vi.fn()} now={now} />);

    expect(screen.getByRole('button', { name: 'טבטה' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('3:50')).toBeInTheDocument(); // 8 × 20/10, final rest skipped

    fireEvent.click(screen.getByTestId('interval-start'));
    expect(screen.getByTestId('interval-phase')).toHaveTextContent('היכונו');
    expect(screen.getByTestId('interval-clock')).toHaveTextContent('3');
    expect(playBeep).toHaveBeenCalledTimes(1); // the "3" tick
    await act(async () => {}); // wake lock resolves
    expect(requestWakeLock).toHaveBeenCalled();

    advance(3200);
    expect(screen.getByTestId('interval-phase')).toHaveTextContent('עבודה');
    expect(screen.getByTestId('interval-timer')).toHaveAttribute('data-phase', 'work');
    expect(screen.getByTestId('interval-round')).toHaveTextContent('סבב 1 מתוך 8');

    // Phone locked: one jump to 95 s into the workout (3 s lead-in + 95 s), no stale count.
    advance(94_800);
    expect(screen.getByTestId('interval-round')).toHaveTextContent('סבב 4 מתוך 8');
    expect(screen.getByTestId('interval-clock')).toHaveTextContent('0:15');

    // Pause freezes the clock however long it stays paused.
    fireEvent.click(screen.getByTestId('interval-pause'));
    expect(screen.getByTestId('interval-phase')).toHaveTextContent('מושהה');
    act(() => {
      t += 60_000;
    });
    fireEvent.click(screen.getByTestId('interval-pause'));
    expect(screen.getByTestId('interval-clock')).toHaveTextContent('0:15');

    fireEvent.click(screen.getByTestId('interval-finish'));
    expect(screen.getByTestId('interval-result-time')).toHaveTextContent('1:35');
    expect(screen.getByText('3 סבבים')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'שמירה באימון' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ durationSec: 95, rounds: 3 }));
  });

  it('AMRAP counts rounds with the big +1 button', () => {
    render(<IntervalTimer onClose={vi.fn()} now={now} />);
    fireEvent.click(screen.getByRole('button', { name: 'AMRAP' }));
    fireEvent.click(screen.getByTestId('interval-start'));
    advance(3500);
    expect(screen.getByTestId('interval-clock')).toHaveTextContent('12:00');
    fireEvent.click(screen.getByTestId('interval-add-round'));
    fireEvent.click(screen.getByTestId('interval-add-round'));
    expect(screen.getByTestId('interval-round')).toHaveTextContent('2 סבבים');
    fireEvent.click(screen.getByTestId('interval-finish'));
    expect(screen.getByText('2 סבבים')).toBeInTheDocument();
    // Standalone (no onSave): nothing to save into.
    expect(screen.queryByRole('button', { name: 'שמירה באימון' })).toBeNull();
  });
});
