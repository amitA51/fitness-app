import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { type Exercise, createWorkoutSet } from '../../../../types';
import NumpadOverlay from '../../overlays/NumpadOverlay';
import { DesktopExerciseRail } from '../DesktopExerciseRail';
import { DesktopSetTable } from '../DesktopSetTable';

const sampleExercise: Exercise = {
  id: 'ex-bench',
  name: 'לחיצת חזה במוט',
  muscleGroup: 'Chest',
  sets: [
    createWorkoutSet({
      id: 's1',
      setNumber: 1,
      weight: 80,
      reps: 8,
      completedAt: '2026-01-01T10:00:00Z',
    }),
    createWorkoutSet({ id: 's2', setNumber: 2, weight: 80, reps: 8 }),
    createWorkoutSet({ id: 's3', setNumber: 3, weight: 0, reps: 0 }),
  ],
};

describe('DesktopSetTable', () => {
  it('allows direct keyboard weight/reps editing and completes the active set on Enter', () => {
    const onUpdateActiveSet = vi.fn();
    const onEditSet = vi.fn();
    const onCompleteActiveSet = vi.fn();

    render(
      <DesktopSetTable
        exercise={sampleExercise}
        activeSetIndex={1}
        previousSets={[
          createWorkoutSet({ id: 'p1', setNumber: 1, weight: 77.5, reps: 8 }),
          createWorkoutSet({ id: 'p2', setNumber: 2, weight: 77.5, reps: 10 }),
        ]}
        weightIncrement={2.5}
        isExerciseComplete={false}
        showLoadColumn={true}
        onUpdateActiveSet={onUpdateActiveSet}
        onEditSet={onEditSet}
        onCompleteActiveSet={onCompleteActiveSet}
      />
    );

    const weightInput = screen.getByLabelText('משקל לסט 2 בקילוגרמים');
    fireEvent.change(weightInput, { target: { value: '82.5' } });
    expect(onUpdateActiveSet).toHaveBeenCalledWith('weight', 82.5);

    const repsInput = screen.getByLabelText('חזרות לסט 2');
    fireEvent.keyDown(repsInput, { key: 'Enter' });
    expect(onCompleteActiveSet).toHaveBeenCalledTimes(1);

    // Completed set 1 can also be edited directly inline
    const doneSetWeight = screen.getByLabelText('משקל לסט 1 בקילוגרמים');
    fireEvent.change(doneSetWeight, { target: { value: '85' } });
    expect(onEditSet).toHaveBeenCalledWith(0, { weight: 85 });

    // Clicking previous value copies both weight and reps into that set
    const copyPrevBtn = screen.getByLabelText(/העתקת אימון קודם לסט 2/);
    fireEvent.click(copyPrevBtn);
    expect(onUpdateActiveSet).toHaveBeenCalledWith('weight', 77.5);
    expect(onUpdateActiveSet).toHaveBeenCalledWith('reps', 10);
  });
});

describe('DesktopExerciseRail', () => {
  it('displays exercises with completion progress and selects on click', () => {
    const onSelect = vi.fn();
    const onAdd = vi.fn();

    const { container } = render(
      <DesktopExerciseRail
        exercises={[
          sampleExercise,
          {
            id: 'ex-row',
            name: 'חתירה במוט',
            muscleGroup: 'Back',
            sets: [createWorkoutSet({ id: 'r1', setNumber: 1, weight: 60, reps: 10 })],
          },
        ]}
        currentExerciseIndex={0}
        totalVolume={1280}
        completedSetsCount={1}
        totalSetsCount={4}
        supersetGroups={[]}
        onSelectExercise={onSelect}
        onAddExercise={onAdd}
        onReorderExercises={vi.fn()}
        onRemoveExercise={vi.fn()}
      />
    );

    // Ratio is isolated inside an LTR span for RTL bidi safety (`<span dir="ltr">1/4</span> סטים`).
    const progressBadge = screen.getByText(
      (_, el) =>
        el?.tagName === 'SPAN' && el.textContent?.replace(/\s+/g, ' ').trim() === '1/4 סטים'
    );
    expect(progressBadge).toBeInTheDocument();
    expect(progressBadge.querySelector('[dir="ltr"]')).toHaveTextContent('1/4');
    // Overall completion bar uses GPU scaleX(0.25) rather than layout-triggering width.
    expect(container.querySelector('[style*="scaleX(0.25)"]')).toBeInTheDocument();

    fireEvent.click(screen.getByText('חתירה במוט'));
    expect(onSelect).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole('button', { name: /הוספת תרגיל/ }));
    expect(onAdd).toHaveBeenCalledTimes(1);

    // Reorder and delete buttons maintain >= 44x44px hit areas
    for (const label of [
      'הזזת לחיצת חזה במוט למעלה',
      'הזזת לחיצת חזה במוט למטה',
      'הסרת לחיצת חזה במוט מהאימון',
    ]) {
      const btn = screen.getByRole('button', { name: label });
      expect(Number.parseInt(btn.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
      expect(Number.parseInt(btn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    }
  });
});

describe('NumpadOverlay keyboard ergonomics', () => {
  it('handles physical digit keys, decimal, Backspace, Tab advance, and Enter confirm', () => {
    const onInput = vi.fn();
    const onDelete = vi.fn();
    const onSubmit = vi.fn();
    const onSubmitAdvance = vi.fn();

    render(
      <NumpadOverlay
        isOpen={true}
        target="weight"
        value="80"
        onInput={onInput}
        onSetValue={vi.fn()}
        onDelete={onDelete}
        onSubmit={onSubmit}
        onSubmitAdvance={onSubmitAdvance}
        onClose={vi.fn()}
      />
    );

    fireEvent.keyDown(window, { key: '5' });
    expect(onInput).toHaveBeenCalledWith('5');

    fireEvent.keyDown(window, { key: '.' });
    expect(onInput).toHaveBeenCalledWith('.');

    fireEvent.keyDown(window, { key: 'Backspace' });
    expect(onDelete).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Tab' });
    expect(onSubmitAdvance).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
