import { fireEvent, render, screen, within } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'framer-motion';
import { describe, expect, it, vi } from 'vitest';
import type { SeedE1RMResult } from '../../core/rpeCalculator';
import RpeLoadSheet from '../RpeLoadSheet';

vi.mock('../../../../hooks/useHapticFeedback', () => {
  const haptics = {
    tap: vi.fn(),
    selection: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    impact: vi.fn(),
  };
  return { default: () => haptics, useHapticFeedback: () => haptics };
});

vi.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => false,
  useMotionConfigMode: () => 'user',
}));

const defaultSeed: SeedE1RMResult = {
  e1rmKg: 130,
  referenceWeight: 105,
  referenceReps: 5,
  referenceRir: 2,
  source: 'previous',
};

function renderSheet(props: Partial<React.ComponentProps<typeof RpeLoadSheet>> = {}) {
  return render(
    <LazyMotion features={domAnimation}>
      <RpeLoadSheet
        isOpen
        onClose={vi.fn()}
        exerciseName="סקוואט במוט | Back Squat"
        seed={defaultSeed}
        equipment="barbell"
        initialTargetReps={5}
        initialTargetRir={2}
        onApplyWeight={vi.fn()}
        {...props}
      />
    </LazyMotion>
  );
}

describe('RpeLoadSheet — RPE / RIR Target Load Calculator UI', () => {
  it('displays seeded hero recommended load (105 kg) and %1RM badge', () => {
    renderSheet();

    expect(screen.getByTestId('rpe-hero-weight')).toHaveTextContent('105');
    expect(screen.getByTestId('rpe-hero-pct')).toHaveTextContent('81%');
    expect(screen.queryByText(/\|/)).not.toBeInTheDocument();
  });

  it('recalculates hero load and comparison table when selecting target reps or RIR', () => {
    renderSheet();

    // Select 8 reps @ RIR 2 (73.9% of 130 = 96.07 -> 95 kg)
    const reps8 = screen.getByRole('button', { name: '8 חזרות' });
    fireEvent.click(reps8);
    expect(reps8).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('rpe-hero-weight')).toHaveTextContent('95');

    // Select RIR 0 / RPE 10 (78.6% of 130 = 102.18 -> 102.5 kg)
    const rir0 = screen.getByRole('button', { name: /RIR 0, RPE 10/ });
    fireEvent.click(rir0);
    expect(rir0).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('rpe-hero-weight')).toHaveTextContent('102.5');
  });

  it('allows computing e1RM from a reference set (weight x reps @ RIR)', () => {
    renderSheet();

    fireEvent.click(screen.getByRole('button', { name: 'סט ייחוס' }));
    const weightInput = screen.getByLabelText('משקל (ק״ג)');
    const repsInput = screen.getByLabelText('חזרות');
    const rirInput = screen.getByLabelText('RIR');

    fireEvent.change(weightInput, { target: { value: '100' } });
    fireEvent.change(repsInput, { target: { value: '5' } });
    fireEvent.change(rirInput, { target: { value: '2' } });

    // e1RM = 123.3 -> 5 reps @ RIR 2 (81.1%) = 100 kg
    expect(screen.getByTestId('rpe-hero-weight')).toHaveTextContent('100');
  });

  it('updates selection when tapping a row in the adjacent RIR quick-compare table', () => {
    renderSheet();

    const table = screen.getByTestId('rpe-compare-table');
    const rows = within(table).getAllByRole('button');
    expect(rows).toHaveLength(5);

    // Click RIR 1 row (5 reps @ RPE 9 = 83.7% of 130 = 108.81 -> 110 kg)
    fireEvent.click(rows[1]!);
    expect(rows[1]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('rpe-hero-weight')).toHaveTextContent('110');
  });

  it('applies recommended load straight to active set via 1-tap CTA and closes', () => {
    const onApplyWeight = vi.fn();
    const onClose = vi.fn();
    renderSheet({ onApplyWeight, onClose });

    const cta = screen.getByTestId('rpe-apply-weight-cta');
    expect(cta).toHaveTextContent('החל משקל לסט');
    fireEvent.click(cta);

    expect(onApplyWeight).toHaveBeenCalledWith(105);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
