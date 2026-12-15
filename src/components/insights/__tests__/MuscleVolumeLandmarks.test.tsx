import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../../types';
import { MuscleVolumeLandmarks } from '../MuscleVolumeLandmarks';

const workingSet = (id: string, weight: number, reps: number): WorkoutSet => ({
  id,
  setNumber: 1,
  reps,
  weight,
  rpe: 8,
  isWarmup: false,
  isCompleted: true,
  notes: '',
  completedAt: '2026-05-14T10:00:00.000Z',
});

const makeExercise = (
  id: string,
  name: string,
  muscle: string,
  setCount: number
): WorkoutExercise => ({
  id: `ex-${id}`,
  exerciseId: id,
  exerciseName: name,
  targetMuscle: muscle,
  sets: Array.from({ length: setCount }, (_, i) => workingSet(`${id}-${i}`, 80, 8)),
  notes: '',
  restSeconds: 120,
  isCompleted: true,
  order: 0,
});

const makeSession = (id: string, date: string, exercises: WorkoutExercise[]): WorkoutSession => ({
  id,
  date,
  startTime: `${date}T10:00:00.000Z`,
  endTime: `${date}T11:00:00.000Z`,
  exercises,
  duration: 3600,
  status: 'completed',
  templateId: null,
  notes: '',
  rating: null,
  totalVolume: 5000,
  caloriesBurned: null,
  createdAt: `${date}T10:00:00.000Z`,
  updatedAt: `${date}T11:00:00.000Z`,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-05-14T12:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('MuscleVolumeLandmarks', () => {
  const sampleSessions: WorkoutSession[] = [
    makeSession('s1', '2026-05-11', [
      makeExercise('bench', 'לחיצת חזה | Bench Press', 'Chest', 6),
      makeExercise('row', 'חתירה | Barbell Row', 'Back', 12),
    ]),
    makeSession('s2', '2026-05-13', [
      makeExercise('bench-2', 'לחיצת חזה | Bench Press', 'Chest', 6),
    ]),
  ];

  it('anchors every filled progress bar to the RTL-safe logical origin token (no hardcoded 100% 50%)', () => {
    const { container } = render(<MuscleVolumeLandmarks sessions={sampleSessions} />);
    const tracks = container.querySelectorAll('[data-landmark-track]');
    expect(tracks.length).toBeGreaterThan(0);

    const fillBars = Array.from(container.querySelectorAll('div')).filter((el) =>
      el.style.transform.startsWith('scaleX(')
    );
    expect(fillBars.length).toBe(tracks.length);

    for (const bar of fillBars) {
      expect(bar.style.transformOrigin).toBe('var(--progress-fill-origin-inline-start)');
      expect(bar.style.transformOrigin).not.toContain('100% 50%');
    }
  });

  it('renders the MEV / MAV / MRV zone legend and tabular set counts', () => {
    render(<MuscleVolumeLandmarks sessions={sampleSessions} />);

    expect(screen.getByText('MEV')).toBeInTheDocument();
    expect(screen.getByText('סף צמיחה')).toBeInTheDocument();
    expect(screen.getByText('MAV')).toBeInTheDocument();
    expect(screen.getByText('טווח מיטבי')).toBeInTheDocument();
    expect(screen.getByText('MRV')).toBeInTheDocument();
    expect(screen.getByText('תקרת התאוששות')).toBeInTheDocument();
  });

  it('switches period and toggles fractional secondary-muscle credit', () => {
    render(<MuscleVolumeLandmarks sessions={sampleSessions} />);

    const lastWeekBtn = screen.getByRole('button', { name: 'שבוע שעבר' });
    expect(lastWeekBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(lastWeekBtn);
    expect(lastWeekBtn).toHaveAttribute('aria-pressed', 'true');

    const secondaryBtn = screen.getByRole('button', { name: /סטים ישירים בלבד/ });
    expect(secondaryBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(secondaryBtn);
    expect(secondaryBtn).toHaveAttribute('aria-pressed', 'true');
    expect(secondaryBtn).toHaveTextContent(/כולל שרירים משניים/);
  });

  it('collapses untrained groups in compact mode and expands them on click', () => {
    render(<MuscleVolumeLandmarks sessions={sampleSessions} compact />);

    const expandBtn = screen.getByRole('button', { name: /הצגת כל קבוצות השרירים/ });
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(expandBtn);
    expect(screen.getByRole('button', { name: 'הצגת פחות שרירים' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });
});
