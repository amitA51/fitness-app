import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { PersonalRecord, WorkoutSession } from '../../../../types';
import { OverviewTab } from '../OverviewTab';
import { WorkoutsTab } from '../WorkoutsTab';

function makeSession(daysAgo: number): WorkoutSession {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  const iso = d.toISOString();
  return {
    id: `s-${daysAgo}`,
    date: iso.slice(0, 10),
    startTime: iso,
    endTime: iso,
    exercises: [
      {
        id: `ex-${daysAgo}`,
        exerciseId: 'bench',
        exerciseName: 'לחיצת חזה | Bench Press',
        targetMuscle: 'Chest',
        sets: [
          {
            id: `set-${daysAgo}`,
            setNumber: 1,
            reps: 5,
            weight: 85,
            rpe: 8,
            isWarmup: false,
            isCompleted: true,
            notes: '',
            completedAt: iso,
          },
        ],
        notes: '',
        restSeconds: 120,
        isCompleted: true,
        order: 0,
      },
    ],
    duration: 2700,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: 425,
    caloriesBurned: null,
    createdAt: iso,
    updatedAt: iso,
  };
}

describe('OverviewTab & WorkoutsTab polish contracts', () => {
  it('OverviewTab renders composed empty state with focusable primary + ghost CTAs', () => {
    render(
      <MemoryRouter>
        <OverviewTab sessions={[]} prs={[]} />
      </MemoryRouter>
    );

    expect(screen.getByText('האימון הראשון פותח את המעקב')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'בחרו תבנית והתחילו' }).className).toContain(
      'focus-ring'
    );
    expect(screen.getByRole('button', { name: 'או אימון ריק' }).className).toContain('focus-ring');
  });

  it('OverviewTab renders Recent PRs with LTR kinetic numbers and accessible fresh-PR indicator', () => {
    const pr: PersonalRecord = {
      id: 'pr-1',
      exerciseId: 'bench',
      exerciseName: 'לחיצת חזה | Bench Press',
      weight: 100,
      reps: 5,
      type: 'weight',
      oneRepMax: 117,
      date: new Date().toISOString().slice(0, 10),
    };

    render(
      <MemoryRouter>
        <OverviewTab sessions={[makeSession(0)]} prs={[pr]} />
      </MemoryRouter>
    );

    const weightEl = screen.getByText('100');
    expect(weightEl).toHaveAttribute('dir', 'ltr');
    expect(weightEl.className).toContain('kinetic-number');
    expect(screen.getByText('שיא חדש')).toBeInTheDocument();
  });

  it('WorkoutsTab renders composed empty state and wired volume-range tabpanel with year-expand CTA', () => {
    const { rerender } = render(
      <MemoryRouter>
        <WorkoutsTab sessions={[]} prs={[]} isLoading={false} />
      </MemoryRouter>
    );

    expect(screen.getByText('עדיין אין אימונים')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'בחרו תבנית והתחילו' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'או אימון ריק' })).toBeInTheDocument();

    rerender(
      <MemoryRouter>
        <WorkoutsTab sessions={[makeSession(1)]} prs={[]} isLoading={false} />
      </MemoryRouter>
    );

    // Open AdvancedSection ("מתקדם") on mobile jsdom viewport
    const expander = screen.getByRole('button', { name: 'מתקדם' });
    fireEvent.click(expander);

    const expandToYear = screen.getByRole('button', { name: 'הצגת שנה שלמה' });
    expect(expandToYear.style.minHeight).toBe('44px');
    expect(expandToYear.className).toContain('active:scale-[0.98]');

    fireEvent.click(expandToYear);
    // Once on 'Y', the expand-to-year button disappears instead of suggesting a wider range
    expect(screen.queryByRole('button', { name: 'הצגת שנה שלמה' })).not.toBeInTheDocument();
  });
});
