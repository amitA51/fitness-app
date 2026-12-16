import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { REPEAT_WORKOUT_TEMPLATE_ID } from '../../../pages/workout-detail/helpers';
import type { WorkoutSession, WorkoutTemplate } from '../../../types';
import { LastWorkoutCard } from '../LastWorkoutCard';
import type { LastWorkoutRecap } from '../homeStats';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const mockGetWorkoutSession = vi.fn();
vi.mock('../../../services/sessionDb', () => ({
  getWorkoutSession: (id: string) => mockGetWorkoutSession(id),
}));

const mockDbPut = vi.fn();
vi.mock('../../../services/indexedDBCore', () => ({
  STORES: { WORKOUT_TEMPLATES: 'workout_templates' },
  dbPut: (...args: unknown[]) => mockDbPut(...args),
}));

const mockPrefetchRoute = vi.fn();
vi.mock('../../../utils/routePrefetch', () => ({
  prefetchRoute: (path: string) => mockPrefetchRoute(path),
}));

const mockTriggerHapticEffect = vi.fn();
vi.mock('../../../utils/haptics', () => ({
  triggerHapticEffect: (...args: unknown[]) => mockTriggerHapticEffect(...args),
}));

const mockShowToast = vi.fn();
vi.mock('../../ui/GlobalToast', () => ({
  showToast: (...args: unknown[]) => mockShowToast(...args),
}));

const STRENGTH_RECAP: LastWorkoutRecap = {
  id: 'sess-strength-1',
  name: 'Push A',
  dateLabel: 'אתמול',
  durationSec: 2700,
  volume: 4250,
  prCount: 1,
  distanceKm: 0,
};

const CARDIO_RECAP: LastWorkoutRecap = {
  id: 'sess-run-1',
  name: 'ריצה בחוץ',
  dateLabel: 'היום',
  durationSec: 1800,
  volume: 0,
  prCount: 0,
  distanceKm: 5.2,
};

const FULL_STRENGTH_SESSION: WorkoutSession = {
  id: 'sess-strength-1',
  date: '2026-10-15',
  startTime: '2026-10-15T10:00:00.000Z',
  endTime: '2026-10-15T10:45:00.000Z',
  duration: 2700,
  status: 'completed',
  templateId: 'tpl-push',
  notes: '',
  rating: null,
  totalVolume: 4250,
  caloriesBurned: null,
  createdAt: '2026-10-15T10:00:00.000Z',
  updatedAt: '2026-10-15T10:45:00.000Z',
  exercises: [
    {
      id: 'ex-1',
      exerciseId: 'bench-press',
      exerciseName: 'לחיצת חזה',
      targetMuscle: 'Chest',
      order: 0,
      restSeconds: 90,
      notes: '',
      isCompleted: true,
      sets: [
        {
          id: 'w-1',
          setNumber: 1,
          reps: 10,
          weight: 40,
          rpe: null,
          isWarmup: true,
          notes: '',
          isCompleted: true,
          completedAt: '2026-10-15T10:05:00.000Z',
        },
        {
          id: 's-1',
          setNumber: 2,
          reps: 8,
          weight: 85,
          rpe: null,
          isWarmup: false,
          notes: '',
          isCompleted: true,
          completedAt: '2026-10-15T10:10:00.000Z',
        },
        {
          id: 's-2',
          setNumber: 3,
          reps: 8,
          weight: 85,
          rpe: null,
          isWarmup: false,
          notes: '',
          isCompleted: true,
          completedAt: '2026-10-15T10:15:00.000Z',
        },
      ],
    },
  ],
};

function renderCard(recap: LastWorkoutRecap) {
  return render(
    <MemoryRouter>
      <LastWorkoutCard recap={recap} />
    </MemoryRouter>
  );
}

describe('LastWorkoutCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetWorkoutSession.mockResolvedValue(FULL_STRENGTH_SESSION);
    mockDbPut.mockResolvedValue(undefined);
  });

  it('links to /detail/:id with no nested interactive elements and prefetches /detail on interaction', () => {
    const { container } = renderCard(STRENGTH_RECAP);

    const article = container.querySelector('article.db-last-workout-wrap');
    expect(article).not.toBeNull();

    const link = screen.getByRole('link', { name: 'האימון האחרון: Push A, אתמול' });
    expect(link).toHaveAttribute('href', '/detail/sess-strength-1');
    expect(link.querySelectorAll('button').length).toBe(0);

    fireEvent.mouseEnter(link);
    fireEvent.touchStart(link);
    fireEvent.focus(link);
    expect(mockPrefetchRoute).toHaveBeenCalledWith('/detail');
    expect(mockPrefetchRoute).toHaveBeenCalledTimes(3);
  });

  it('repeats a strength workout in 1 tap via the hidden scratch template contract and prefetches /workout', async () => {
    const pending: { resolve?: (value: WorkoutSession | null) => void } = {};
    mockGetWorkoutSession.mockImplementation(
      () =>
        new Promise<WorkoutSession | null>((resolve) => {
          pending.resolve = resolve;
        })
    );

    renderCard(STRENGTH_RECAP);

    const repeatBtn = screen.getByRole('button', { name: 'חזרה על האימון Push A' });
    expect(repeatBtn).toHaveTextContent('שוב');

    fireEvent.mouseEnter(repeatBtn);
    fireEvent.touchStart(repeatBtn);
    fireEvent.focus(repeatBtn);
    expect(mockPrefetchRoute).toHaveBeenCalledWith('/workout');

    fireEvent.click(repeatBtn);
    expect(repeatBtn).toBeDisabled();
    expect(repeatBtn).toHaveAttribute('aria-busy', 'true');

    await waitFor(() => {
      expect(mockGetWorkoutSession).toHaveBeenCalledWith('sess-strength-1');
    });
    pending.resolve?.(FULL_STRENGTH_SESSION);

    await waitFor(() => {
      expect(mockDbPut).toHaveBeenCalledTimes(1);
    });

    const [storeName, scratch] = mockDbPut.mock.calls[0] as [string, WorkoutTemplate];
    expect(storeName).toBe('workout_templates');
    expect(scratch.id).toBe(REPEAT_WORKOUT_TEMPLATE_ID);
    expect(scratch.name).toBe('Push A');
    expect(scratch.isProgramHidden).toBe(true);
    expect(scratch.exercises[0]?.targetSets).toBe(2);
    expect(scratch.exercises[0]?.sets).toEqual([
      { reps: 8, weight: 85 },
      { reps: 8, weight: 85 },
    ]);
    expect(mockTriggerHapticEffect).toHaveBeenCalledWith('success');
    expect(mockNavigate).toHaveBeenCalledWith(`/workout/${REPEAT_WORKOUT_TEMPLATE_ID}`);

    await waitFor(() => {
      expect(repeatBtn).not.toBeDisabled();
      expect(repeatBtn).toHaveAttribute('aria-busy', 'false');
    });
  });

  it('shows an error toast and skips navigation when the session cannot be loaded', async () => {
    mockGetWorkoutSession.mockResolvedValue(null);

    renderCard(STRENGTH_RECAP);

    fireEvent.click(screen.getByRole('button', { name: 'חזרה על האימון Push A' }));

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith(
        'לא הצלחנו לפתוח את האימון. נסו שוב.',
        expect.objectContaining({ variant: 'error' })
      );
    });
    expect(mockDbPut).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('hides the repeat button on cardio-only recaps', () => {
    renderCard(CARDIO_RECAP);

    expect(screen.getByRole('link', { name: 'האימון האחרון: ריצה בחוץ, היום' })).toHaveAttribute(
      'href',
      '/detail/sess-run-1'
    );
    expect(screen.queryByRole('button', { name: /חזרה על האימון/ })).not.toBeInTheDocument();
  });
});
