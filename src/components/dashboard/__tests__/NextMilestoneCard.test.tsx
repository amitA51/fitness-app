import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersonalRecord, WorkoutSession } from '../../../types';
import { toLocalDateStr } from '../../../utils/dateUtils';
import { NextMilestoneCard } from '../NextMilestoneCard';

const makeCompletedSession = (daysAgo: number, volumeKg = 0): WorkoutSession => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  const dateKey = toLocalDateStr(date);
  return {
    id: `s-${daysAgo}-${volumeKg}`,
    date: dateKey,
    startTime: date.toISOString(),
    endTime: new Date(date.getTime() + 3_600_000).toISOString(),
    duration: 3600,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: volumeKg,
    caloriesBurned: null,
    createdAt: date.toISOString(),
    updatedAt: date.toISOString(),
    exercises:
      volumeKg > 0
        ? [
            {
              id: `ex-${daysAgo}`,
              exerciseId: 'bench',
              exerciseName: 'לחיצת חזה | Bench Press',
              targetMuscle: 'חזה',
              notes: '',
              restSeconds: 90,
              isCompleted: true,
              order: 0,
              sets: [
                {
                  id: `set-${daysAgo}`,
                  setNumber: 1,
                  reps: 10,
                  weight: volumeKg / 10,
                  rpe: 8,
                  isWarmup: false,
                  isCompleted: true,
                  notes: '',
                  completedAt: date.toISOString(),
                },
              ],
            },
          ]
        : [],
  };
};

describe('NextMilestoneCard', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns null gracefully when no milestones qualify', () => {
    const { container } = render(
      <NextMilestoneCard
        completedSessions={[makeCompletedSession(1, 1000)]}
        allPRs={[]}
        thisWeekSessions={1}
        weeklyTarget={null}
        onStartWorkout={vi.fn()}
        onOpenStrength={vi.fn()}
        onOpenHistory={vi.fn()}
      />
    );

    expect(container.firstChild).toBeNull();
  });

  it('renders top 2 milestones with GPU scaleX progress bars, LTR tabular numbers, and 1-tap action callbacks', () => {
    const onStartWorkout = vi.fn();
    const onOpenStrength = vi.fn();
    const onOpenHistory = vi.fn();

    const prs: PersonalRecord[] = [
      {
        id: 'pr-bench',
        exerciseId: 'bench',
        exerciseName: 'לחיצת חזה | Bench Press',
        weight: 117.5,
        reps: 3,
        type: 'weight',
        date: toLocalDateStr(new Date()),
      },
    ];

    const { container } = render(
      <NextMilestoneCard
        completedSessions={[makeCompletedSession(1, 2000)]}
        allPRs={prs}
        thisWeekSessions={3}
        weeklyTarget={4}
        onStartWorkout={onStartWorkout}
        onOpenStrength={onOpenStrength}
        onOpenHistory={onOpenHistory}
      />
    );

    expect(screen.getByRole('region', { name: 'היעדים הקרובים' })).toBeInTheDocument();
    expect(screen.getByText('עוד אימון אחד להשלמת יעד השבוע')).toBeInTheDocument();
    expect(screen.getByText(/עוד 2.5 ק״ג לשיא חדש של 120 ק״ג/)).toBeInTheDocument();

    // Tabular numeric readouts stay LTR.
    const ratioEl = screen.getByText('3/4');
    expect(ratioEl).toHaveAttribute('dir', 'ltr');
    expect(ratioEl.className).toContain('kinetic-number');

    const liftMetric = screen.getByText('117.5/120');
    expect(liftMetric).toHaveAttribute('dir', 'ltr');
    expect(liftMetric.className).toContain('kinetic-number');

    // GPU scaleX fills exist alongside semantic <progress>.
    const fills = container.querySelectorAll('.db-milestone-fill');
    expect(fills).toHaveLength(2);
    expect((fills[0] as HTMLElement).style.transform).toContain('scaleX(');
    expect(container.querySelectorAll('progress')).toHaveLength(2);

    // Every button has explicit type="button" and tactile reduced-motion classes.
    const startBtn = screen.getByRole('button', { name: 'התחלת אימון' });
    const strengthBtn = screen.getByRole('button', { name: 'למעקב כוח' });
    expect(startBtn).toHaveAttribute('type', 'button');
    expect(strengthBtn).toHaveAttribute('type', 'button');
    expect(startBtn.className).toContain('active:scale-[0.98]');
    expect(startBtn.className).toContain('motion-reduce:active:scale-100');

    fireEvent.click(startBtn);
    fireEvent.click(strengthBtn);
    expect(onStartWorkout).toHaveBeenCalledTimes(1);
    expect(onOpenStrength).toHaveBeenCalledTimes(1);
    expect(onOpenHistory).not.toHaveBeenCalled();
  });

  it('wires monthly tonnage milestone action to onOpenHistory', () => {
    const onOpenHistory = vi.fn();
    render(
      <NextMilestoneCard
        completedSessions={[makeCompletedSession(0, 44_000)]}
        allPRs={[]}
        thisWeekSessions={1}
        weeklyTarget={null}
        onStartWorkout={vi.fn()}
        onOpenStrength={vi.fn()}
        onOpenHistory={onOpenHistory}
      />
    );

    expect(screen.getByText('88% בדרך ל־50 טון נפח החודש')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'לנפח החודשי' }));
    expect(onOpenHistory).toHaveBeenCalledTimes(1);
  });
});
