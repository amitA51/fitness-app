import { fireEvent, render, screen, within } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'framer-motion';
import { describe, expect, it, vi } from 'vitest';
import WarmupSetsSheet from '../WarmupSetsSheet';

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

function renderSheet(props: Partial<React.ComponentProps<typeof WarmupSetsSheet>> = {}) {
  return render(
    <LazyMotion features={domAnimation}>
      <WarmupSetsSheet
        isOpen
        onClose={vi.fn()}
        exerciseName="לחיצת חזה במוט | Bench Press"
        initialWorkingWeight={100}
        equipment="barbell"
        onApplyWarmupSets={vi.fn()}
        {...props}
      />
    </LazyMotion>
  );
}

describe('WarmupSetsSheet — Smart Warm-Up Set Generator UI', () => {
  it('renders clean Hebrew title without raw pipe, standard barbell sets, and per-side plate hints', () => {
    renderSheet();

    expect(screen.getByText('לחיצת חזה במוט')).toBeInTheDocument();
    expect(screen.queryByText(/\|/)).not.toBeInTheDocument();

    const list = screen.getByTestId('warmup-sets-list');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveTextContent('מוט ריק');
    expect(items[1]).toHaveTextContent('15 ק״ג לכל צד');
    expect(items[2]).toHaveTextContent('25 ק״ג לכל צד');
  });

  it('switches between Standard, Heavy, and Quick schemes dynamically', () => {
    renderSheet({ initialWorkingWeight: 100 });

    const heavyBtn = screen.getByRole('button', { name: 'כוח כבד' });
    fireEvent.click(heavyBtn);
    expect(heavyBtn).toHaveAttribute('aria-pressed', 'true');
    expect(within(screen.getByTestId('warmup-sets-list')).getAllByRole('listitem')).toHaveLength(5);

    const quickBtn = screen.getByRole('button', { name: 'מהיר' });
    fireEvent.click(quickBtn);
    expect(quickBtn).toHaveAttribute('aria-pressed', 'true');
    expect(within(screen.getByTestId('warmup-sets-list')).getAllByRole('listitem')).toHaveLength(2);
  });

  it('adjusts target working weight via inline +/-2.5 and +/-5 steppers', () => {
    renderSheet({ initialWorkingWeight: 100 });

    fireEvent.click(screen.getByRole('button', { name: 'הגדלת משקל יעד ב-5 ק״ג' }));
    expect(screen.getByLabelText('משקל עבודה יעד (ק״ג)')).toHaveValue(105);

    fireEvent.click(screen.getByRole('button', { name: 'הפחתת משקל יעד ב-2.5 ק״ג' }));
    expect(screen.getByLabelText('משקל עבודה יעד (ק״ג)')).toHaveValue(102.5);
  });

  it('applies generated warmup sets in 1 tap and closes the sheet', () => {
    const onApplyWarmupSets = vi.fn();
    const onClose = vi.fn();
    renderSheet({ initialWorkingWeight: 100, onApplyWarmupSets, onClose });

    const cta = screen.getByRole('button', { name: /הוסיפו סטי חימום לתרגיל/ });
    fireEvent.click(cta);

    expect(onApplyWarmupSets).toHaveBeenCalledTimes(1);
    expect(onApplyWarmupSets).toHaveBeenCalledWith([
      { weight: 20, reps: 10 },
      { weight: 50, reps: 6 },
      { weight: 70, reps: 4 },
      { weight: 85, reps: 2 },
    ]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('supports bodyweight prep sets without weight stepper controls', () => {
    const onApplyWarmupSets = vi.fn();
    renderSheet({
      exerciseName: 'מתח | Pull-Up',
      equipment: 'bodyweight',
      initialWorkingWeight: 0,
      targetReps: 10,
      onApplyWarmupSets,
    });

    expect(screen.queryByLabelText('משקל עבודה יעד (ק״ג)')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('warmup-sets-list')).getAllByRole('listitem')).toHaveLength(3);

    fireEvent.click(screen.getByTestId('apply-warmup-sets-cta'));
    expect(onApplyWarmupSets).toHaveBeenCalledWith([
      { weight: 0, reps: 5 },
      { weight: 0, reps: 6 },
      { weight: 0, reps: 4 },
    ]);
  });

  it('shows empty guidance state and disables CTA for barbell load at or below 20 kg bar', () => {
    renderSheet({ initialWorkingWeight: 20, equipment: 'barbell' });

    expect(screen.getByTestId('warmup-empty-state')).toBeInTheDocument();
    expect(screen.getByTestId('apply-warmup-sets-cta')).toBeDisabled();
  });
});
