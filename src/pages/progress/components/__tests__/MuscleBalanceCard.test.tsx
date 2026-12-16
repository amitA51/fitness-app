import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { WorkoutExercise, WorkoutSession } from '../../../../types';
import { MuscleBalanceCard } from '../MuscleBalanceCard';

const NOW = new Date(2026, 3, 15, 12, 0, 0);

function RouteEcho() {
  const loc = useLocation();
  return <div data-testid="route-echo">{`${loc.pathname}${loc.search}`}</div>;
}

function makeExercise(name: string, muscle: string, workingSets: number): WorkoutExercise {
  return {
    id: `ex-${name}-${Math.random().toString(36).slice(2)}`,
    exerciseId: name.toLowerCase(),
    exerciseName: name,
    targetMuscle: muscle,
    muscleGroup: muscle,
    sets: Array.from({ length: workingSets }, (_, i) => ({
      id: `set-${i}`,
      setNumber: i + 1,
      reps: 8,
      weight: 70,
      rpe: 8,
      isWarmup: false,
      isCompleted: true,
      notes: '',
      completedAt: NOW.toISOString(),
    })),
    notes: '',
    restSeconds: 90,
    isCompleted: true,
    order: 0,
  };
}

function makeSession(dateKey: string, exercises: WorkoutExercise[]): WorkoutSession {
  const iso = `${dateKey}T10:00:00.000Z`;
  return {
    id: `sess-${dateKey}`,
    date: dateKey,
    startTime: iso,
    endTime: iso,
    exercises,
    duration: 3600,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: 5000,
    caloriesBurned: null,
    createdAt: iso,
    updatedAt: iso,
  };
}

function renderWithRouter(sessions: WorkoutSession[]) {
  return render(
    <MemoryRouter initialEntries={['/progress']}>
      <Routes>
        <Route path="/progress" element={<MuscleBalanceCard sessions={sessions} now={NOW} />} />
        <Route path="/exercises" element={<RouteEcho />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('MuscleBalanceCard', () => {
  it('renders all 3 biomechanical axes with ratios, status badges, and 1-tap deep link to undertrained side', () => {
    const sessions = [
      makeSession('2026-04-12', [
        makeExercise('לחיצת חזה | Bench Press', 'Chest', 16),
        makeExercise('חתירה במוט | Barbell Row', 'Back', 4),
        makeExercise('סקוואט | Back Squat', 'Legs', 10),
        makeExercise('דדליפט רומני | Romanian Deadlift (RDL)', 'Legs', 10),
      ]),
    ];

    renderWithRouter(sessions);

    expect(screen.getByRole('heading', { name: 'איזון שרירים ביומכני' })).toBeInTheDocument();
    expect(screen.getByText('דחיפה מול משיכה')).toBeInTheDocument();
    expect(screen.getByText('פלג גוף עליון מול תחתון')).toBeInTheDocument();
    expect(screen.getByText('קדמת הרגל מול שרשרת אחורית')).toBeInTheDocument();

    // Push/Pull = 16 vs 4 -> 4.00:1 ("דורש איזון"), Upper/Lower & Quad/Posterior = 1.00:1 ("מאוזן")
    const ratioPill = screen.getByText('4.00:1');
    expect(ratioPill).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText('דורש איזון')).toBeInTheDocument();
    expect(screen.getAllByText('מאוזן')).toHaveLength(2);

    // 1-tap deep link navigates straight to /exercises?muscle=Back
    const cta = screen.getByRole('button', { name: 'לתרגילי גב ומשיכה' });
    expect(cta).toHaveAttribute('type', 'button');
    fireEvent.click(cta);
    expect(screen.getByTestId('route-echo')).toHaveTextContent('/exercises?muscle=Back');
  });

  it('renders balanced takeaway without an unnecessary fix CTA when all axes are in optimal range', () => {
    const sessions = [
      makeSession('2026-04-13', [
        makeExercise('לחיצת חזה | Bench Press', 'Chest', 10),
        makeExercise('חתירה במוט | Barbell Row', 'Back', 10),
        makeExercise('סקוואט | Back Squat', 'Legs', 10),
        makeExercise('דדליפט רומני | Romanian Deadlift (RDL)', 'Legs', 10),
      ]),
    ];

    renderWithRouter(sessions);

    expect(screen.getAllByText('מאוזן')).toHaveLength(3);
    expect(screen.getByText(/איזון שרירים מצוין/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('renders composed empty state with link to /exercises when no strength workouts exist', () => {
    renderWithRouter([]);

    expect(screen.getByText(/השלימו אימוני כוח/)).toBeInTheDocument();
    const browseBtn = screen.getByRole('button', { name: 'לספריית התרגילים' });
    fireEvent.click(browseBtn);
    expect(screen.getByTestId('route-echo')).toHaveTextContent('/exercises');
  });
});
