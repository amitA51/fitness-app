import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveFormCheck } from '../../../services/formCheck/history';
import type { WorkoutTemplate } from '../../../types';
import { DashboardQuickActions } from '../DashboardQuickActions';

const sampleTemplate: WorkoutTemplate = {
  id: 'tpl-1',
  name: 'פלג גוף עליון',
  description: '',
  exercises: [],
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
  lastUsed: '2026-10-10T10:00:00.000Z',
  timesUsed: 1,
  isFavorite: false,
};

describe('DashboardQuickActions', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders 1-tap Form Lab and Exercise Library pills and invokes their handlers', () => {
    const onOpenFormLab = vi.fn();
    const onOpenExercises = vi.fn();

    render(
      <DashboardQuickActions
        lastUsedTemplate={sampleTemplate}
        onContinueLast={vi.fn()}
        onEmptyWorkout={vi.fn()}
        onCardio={vi.fn()}
        onOpenBodyStats={vi.fn()}
        onOpenRecovery={vi.fn()}
        onOpenFormLab={onOpenFormLab}
        onOpenExercises={onOpenExercises}
      />
    );

    const formLabBtn = screen.getByRole('button', { name: 'מעבדת טכניקה' });
    const exercisesBtn = screen.getByRole('button', { name: 'ספריית תרגילים' });

    expect(formLabBtn).toBeInTheDocument();
    expect(exercisesBtn).toBeInTheDocument();

    fireEvent.click(formLabBtn);
    fireEvent.click(exercisesBtn);

    expect(onOpenFormLab).toHaveBeenCalledTimes(1);
    expect(onOpenExercises).toHaveBeenCalledTimes(1);
  });

  it('omits Form Lab and Exercise Library pills when optional handlers are not passed', () => {
    render(
      <DashboardQuickActions
        lastUsedTemplate={null}
        onContinueLast={vi.fn()}
        onEmptyWorkout={vi.fn()}
        onCardio={vi.fn()}
        onOpenBodyStats={vi.fn()}
        onOpenRecovery={vi.fn()}
      />
    );

    expect(screen.queryByRole('button', { name: 'מעבדת טכניקה' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'ספריית תרגילים' })).toBeNull();
  });

  it('keeps the media Play icon unflipped in RTL and applies tactile press feedback + 44px touch targets on all pills', () => {
    render(
      <DashboardQuickActions
        lastUsedTemplate={sampleTemplate}
        onContinueLast={vi.fn()}
        onEmptyWorkout={vi.fn()}
        onCardio={vi.fn()}
        onOpenBodyStats={vi.fn()}
        onOpenRecovery={vi.fn()}
        onOpenFormLab={vi.fn()}
        onOpenExercises={vi.fn()}
      />
    );

    const continueBtn = screen.getByRole('button', { name: /המשך: פלג גוף עליון/ });
    const playSvg = continueBtn.querySelector('svg');
    expect(playSvg).not.toBeNull();
    expect(playSvg?.getAttribute('class') ?? '').not.toContain('rtl:-scale-x-100');

    for (const btn of screen.getAllByRole('button')) {
      expect(btn.style.minHeight).toBe('44px');
      expect(btn.className).toContain('active:scale-[0.98]');
      expect(btn.className).toContain('motion-reduce:active:scale-100');
    }
  });

  it('shows "דיווח מוכנות" when unlogged and "עדכון מוכנות" when logged today, invoking onQuickLogRecovery', () => {
    const onQuickLogRecovery = vi.fn();
    const { rerender } = render(
      <DashboardQuickActions
        lastUsedTemplate={null}
        onContinueLast={vi.fn()}
        onEmptyWorkout={vi.fn()}
        onCardio={vi.fn()}
        onOpenBodyStats={vi.fn()}
        onOpenRecovery={vi.fn()}
        onQuickLogRecovery={onQuickLogRecovery}
        hasRecoveryToday={false}
      />
    );

    const quickLogBtn = screen.getByRole('button', { name: 'דיווח מוכנות' });
    fireEvent.click(quickLogBtn);
    expect(onQuickLogRecovery).toHaveBeenCalledTimes(1);

    rerender(
      <DashboardQuickActions
        lastUsedTemplate={null}
        onContinueLast={vi.fn()}
        onEmptyWorkout={vi.fn()}
        onCardio={vi.fn()}
        onOpenBodyStats={vi.fn()}
        onOpenRecovery={vi.fn()}
        onQuickLogRecovery={onQuickLogRecovery}
        hasRecoveryToday={true}
      />
    );

    const updateBtn = screen.getByRole('button', { name: 'עדכון מוכנות' });
    fireEvent.click(updateBtn);
    expect(onQuickLogRecovery).toHaveBeenCalledTimes(2);
  });

  it('uses compact "בנייה חכמה (AI)" label and hides desktop-sidebar duplicate links at lg+', () => {
    render(
      <DashboardQuickActions
        lastUsedTemplate={sampleTemplate}
        onContinueLast={vi.fn()}
        onEmptyWorkout={vi.fn()}
        onCardio={vi.fn()}
        onOpenBodyStats={vi.fn()}
        onOpenRecovery={vi.fn()}
        onOpenSmartBuilder={vi.fn()}
        onOpenFormLab={vi.fn()}
        onOpenExercises={vi.fn()}
        onOpenAiCoach={vi.fn()}
      />
    );

    const smartBtn = screen.getByRole('button', { name: 'בנייה חכמה (AI)' });
    expect(smartBtn).toBeInTheDocument();
    expect(smartBtn.className).not.toContain('lg:hidden');

    for (const duplicateLabel of ['מעבדת טכניקה', 'ספריית תרגילים', 'מאמן AI']) {
      expect(screen.getByRole('button', { name: duplicateLabel }).className).toContain('lg:hidden');
    }
  });

  it('surfaces latest Form Lab technique score badge from local history on mobile & desktop', () => {
    saveFormCheck({
      at: new Date().toISOString(),
      exercise: 'סקוואט',
      source: 'live',
      reps: 5,
      result: '5 חזרות נקיות',
      faults: [],
      repFaults: [[], [], [], [], []],
      judged: true,
    });

    const onOpenFormLab = vi.fn();
    render(
      <DashboardQuickActions
        lastUsedTemplate={sampleTemplate}
        onContinueLast={vi.fn()}
        onEmptyWorkout={vi.fn()}
        onCardio={vi.fn()}
        onOpenBodyStats={vi.fn()}
        onOpenRecovery={vi.fn()}
        onOpenFormLab={onOpenFormLab}
      />
    );

    const formLabBtn = screen.getByRole('button', {
      name: 'מעבדת טכניקה · ציון אחרון 100% בסקוואט',
    });
    expect(formLabBtn).toBeInTheDocument();
    expect(formLabBtn.className).not.toContain('lg:hidden');

    const badge = formLabBtn.querySelector('.db-quick-score-badge');
    expect(badge).not.toBeNull();
    expect(badge).toHaveAttribute('dir', 'ltr');
    expect(badge).toHaveAttribute('data-grade', 'elite');
    expect(badge?.className).toContain('kinetic-number');
    expect(badge).toHaveTextContent('100%');

    fireEvent.click(formLabBtn);
    expect(onOpenFormLab).toHaveBeenCalledTimes(1);
  });
});
