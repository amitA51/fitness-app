import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import InlineRestTimer from '../InlineRestTimer';

const mockTimer = vi.hoisted(() => ({
  timeLeft: 45,
  formatted: '00:45',
  progress: 50,
  totalTime: 90,
}));

const mockReduced = vi.hoisted(() => ({ value: false }));
const mockHaptics = vi.hoisted(() => ({
  tap: vi.fn(),
  selection: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
  impact: vi.fn(),
}));
const mockAnnounceCountdown = vi.fn();
const mockAnnounceReady = vi.fn();

vi.mock('../../hooks/useWorkoutTimer', () => ({
  useRestTimer: () => mockTimer,
  formatTime: (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  },
}));

vi.mock('../../hooks/useWorkoutSettings', () => ({
  useWorkoutSettings: () => ({
    announceCountdown: mockAnnounceCountdown,
    announceReady: mockAnnounceReady,
    get: () => false,
  }),
}));

vi.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced.value,
}));

vi.mock('../../../../hooks/useHapticFeedback', () => ({
  useHapticFeedback: () => mockHaptics,
}));

vi.mock('../../../../utils/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

describe('InlineRestTimer', () => {
  beforeEach(() => {
    mockTimer.timeLeft = 45;
    mockTimer.formatted = '00:45';
    mockTimer.totalTime = 90;
    mockReduced.value = false;
    mockHaptics.warning.mockClear();
    mockHaptics.impact.mockClear();
    mockAnnounceCountdown.mockClear();
    mockAnnounceReady.mockClear();
  });

  it('exposes clean timer semantics, marks SVG aria-hidden, and puts zero buttons inside role="img"', () => {
    const targetEnd = Date.now() + 45000;
    const { container } = render(
      <InlineRestTimer
        active={true}
        endTime={targetEnd}
        totalTime={90}
        onSkip={vi.fn()}
        onAddTime={vi.fn()}
        onTogglePause={vi.fn()}
        onRateLastSet={vi.fn()}
      />
    );

    expect(container.querySelectorAll('[role="img"]').length).toBe(0);
    const svg = container.querySelector('svg[aria-hidden="true"]');
    expect(svg).toBeInTheDocument();

    const timer = screen.getByRole('timer');
    expect(timer).toHaveAttribute('aria-live', 'off');
    expect(timer).toHaveAttribute('aria-label', expect.stringContaining('00:45'));
  });

  it('enforces >= 44px x 44px touch targets on all controls including presets, skip, pause, +/-15, and RIR', () => {
    const targetEnd = Date.now() + 45000;
    render(
      <InlineRestTimer
        active={true}
        endTime={targetEnd}
        totalTime={90}
        onSkip={vi.fn()}
        onAddTime={vi.fn()}
        onSetRestTime={vi.fn()}
        onTogglePause={vi.fn()}
        onRateLastSet={vi.fn()}
      />
    );

    // Expand presets drawer so all buttons are visible
    fireEvent.click(screen.getByRole('button', { name: 'זמני מנוחה מהירים' }));

    const buttons = screen.getAllByRole('button');
    expect(buttons.length).toBeGreaterThanOrEqual(15);
    for (const btn of buttons) {
      const minH = Number.parseInt(btn.style.minHeight || '0', 10);
      expect(
        minH,
        `Button "${btn.getAttribute('aria-label') || btn.textContent}" minHeight`
      ).toBeGreaterThanOrEqual(44);
    }
  });

  it('shows final-5s visual urgency cues (pulsing ring + dot) and fires audio/haptic cues on downward ticks', () => {
    mockTimer.timeLeft = 6;
    mockTimer.formatted = '00:06';
    const endAt6s = Date.now() + 6000;
    const { rerender } = render(
      <InlineRestTimer
        active={true}
        endTime={endAt6s}
        totalTime={90}
        onSkip={vi.fn()}
        onAddTime={vi.fn()}
      />
    );

    expect(screen.queryByTestId('rest-urgency-ring')).not.toBeInTheDocument();

    // Tick down to 5s -> enters final-5s urgency
    mockTimer.timeLeft = 5;
    mockTimer.formatted = '00:05';
    const endAt5s = Date.now() + 5000;
    rerender(
      <InlineRestTimer
        active={true}
        endTime={endAt5s}
        totalTime={90}
        onSkip={vi.fn()}
        onAddTime={vi.fn()}
      />
    );

    expect(screen.getByTestId('rest-urgency-ring')).toBeInTheDocument();
    expect(screen.getByTestId('rest-urgency-dot')).toBeInTheDocument();
    expect(mockHaptics.warning).toHaveBeenCalledTimes(1);
    expect(mockAnnounceCountdown).toHaveBeenCalledWith(5, 90);

    // Tick down to 3s -> heavy haptic escalation
    mockTimer.timeLeft = 3;
    mockTimer.formatted = '00:03';
    const endAt3s = Date.now() + 3000;
    rerender(
      <InlineRestTimer
        active={true}
        endTime={endAt3s}
        totalTime={90}
        onSkip={vi.fn()}
        onAddTime={vi.fn()}
      />
    );
    expect(mockHaptics.impact).toHaveBeenCalledWith('heavy');
    expect(mockAnnounceCountdown).toHaveBeenCalledWith(3, 90);
  });

  it('respects prefers-reduced-motion during final-5s urgency (keeps color cue, suppresses pulsing ring)', () => {
    mockReduced.value = true;
    mockTimer.timeLeft = 4;
    mockTimer.formatted = '00:04';
    const endAt4s = Date.now() + 4000;

    const { container } = render(
      <InlineRestTimer
        active={true}
        endTime={endAt4s}
        totalTime={90}
        onSkip={vi.fn()}
        onAddTime={vi.fn()}
      />
    );

    expect(container.querySelector('[data-urgency="final"]')).toBeInTheDocument();
    expect(screen.queryByTestId('rest-urgency-ring')).not.toBeInTheDocument();
    expect(screen.getByTestId('rest-urgency-dot').style.animation).toBe('none');
  });

  it('displays explicit units in the next-set preview for reps-only, weight-only, and weight×reps sets', () => {
    const targetEnd = Date.now() + 45000;
    const { rerender } = render(
      <InlineRestTimer
        active={true}
        endTime={targetEnd}
        totalTime={90}
        onSkip={vi.fn()}
        onAddTime={vi.fn()}
        nextSetWeight={0}
        nextSetReps={8}
      />
    );

    const nextSetCell = screen.getByText('הסט הבא').closest('.atmo-kpi-cell') as HTMLElement;
    expect(nextSetCell).not.toBeNull();
    expect(within(nextSetCell).getByText('8')).toBeInTheDocument();
    expect(within(nextSetCell).getByText('חזרות')).toBeInTheDocument();

    rerender(
      <InlineRestTimer
        active={true}
        endTime={targetEnd}
        totalTime={90}
        onSkip={vi.fn()}
        onAddTime={vi.fn()}
        nextSetWeight={110}
        nextSetReps={8}
      />
    );
    expect(within(nextSetCell).getByText('110 × 8')).toBeInTheDocument();
    expect(within(nextSetCell).queryByText('חזרות')).not.toBeInTheDocument();

    rerender(
      <InlineRestTimer
        active={true}
        endTime={targetEnd}
        totalTime={90}
        onSkip={vi.fn()}
        onAddTime={vi.fn()}
        nextSetWeight={110}
        nextSetReps={0}
      />
    );
    expect(within(nextSetCell).getByText('110')).toBeInTheDocument();
    expect(within(nextSetCell).getByText('ק״ג')).toBeInTheDocument();
  });
});
