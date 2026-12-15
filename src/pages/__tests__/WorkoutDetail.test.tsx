import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutSession } from '../../types';

const mockNavigate = vi.fn();
const mockCreateWorkoutTemplate = vi.fn();
const mockDbPut = vi.fn();
const mockShowToast = vi.fn();
const mockShareOrDownload = vi.fn();
const mockUseWorkoutDetail = vi.fn();

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../workout-detail/useWorkoutDetail', () => ({
  useWorkoutDetail: (...args: unknown[]) => mockUseWorkoutDetail(...args),
}));

vi.mock('../../services/dataService', () => ({
  createWorkoutTemplate: (...args: unknown[]) => mockCreateWorkoutTemplate(...args),
}));

vi.mock('../../services/indexedDBCore', () => ({
  STORES: { WORKOUT_TEMPLATES: 'workout_templates' },
  dbPut: (...args: unknown[]) => mockDbPut(...args),
}));

vi.mock('../../components/ui/GlobalToast', () => ({
  showToast: (...args: unknown[]) => mockShowToast(...args),
}));

vi.mock('../../utils/haptics', () => ({
  triggerHapticEffect: vi.fn(),
}));

vi.mock('../../utils/workoutShareCard', () => ({
  canNativeShareCard: () => false,
  shareOrDownloadWorkoutCard: (...args: unknown[]) => mockShareOrDownload(...args),
}));

vi.mock('../workout-detail/MuscleBreakdown', () => ({ MuscleBreakdown: () => null }));
vi.mock('../../components/fitness/WorkoutComparison', () => ({ WorkoutComparison: () => null }));
vi.mock('../../components/ai/WorkoutDebriefCard', () => ({ WorkoutDebriefCard: () => null }));

import WorkoutDetail, { REPEAT_WORKOUT_TEMPLATE_ID } from '../WorkoutDetail';

const SESSION: WorkoutSession = {
  id: 'session-42',
  date: '2026-12-15',
  startTime: '2026-12-15T08:00:00.000Z',
  endTime: '2026-12-15T08:45:00.000Z',
  duration: 2700,
  status: 'completed',
  templateId: null,
  notes: 'אימון חד ומדויק',
  rating: 5,
  totalVolume: 3200,
  caloriesBurned: null,
  goalType: 'strength',
  createdAt: '2026-12-15T08:45:00.000Z',
  updatedAt: '2026-12-15T08:45:00.000Z',
  exercises: [
    {
      id: 'ex-1',
      exerciseId: 'bench-press',
      exerciseName: 'לחיצת חזה',
      name: 'לחיצת חזה',
      targetMuscle: 'Chest',
      muscleGroup: 'Chest',
      restSeconds: 120,
      notes: 'עצירה קצרה למטה',
      isCompleted: true,
      order: 0,
      sets: [
        {
          id: 'w1',
          setNumber: 1,
          reps: 10,
          weight: 40,
          rpe: null,
          isWarmup: true,
          isCompleted: true,
          notes: '',
          completedAt: '2026-12-15T08:05:00.000Z',
        },
        {
          id: 's1',
          setNumber: 2,
          reps: 8,
          weight: 100,
          rpe: 8,
          isWarmup: false,
          isCompleted: true,
          notes: '',
          completedAt: '2026-12-15T08:10:00.000Z',
        },
        {
          id: 's2',
          setNumber: 3,
          reps: 8,
          weight: 100,
          rpe: 9,
          isWarmup: false,
          isCompleted: true,
          notes: '',
          completedAt: '2026-12-15T08:14:00.000Z',
        },
      ],
    },
  ],
};

function renderDetail() {
  return render(
    <MemoryRouter initialEntries={['/detail/session-42']}>
      <Routes>
        <Route path="/detail/:id" element={<WorkoutDetail />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('WorkoutDetail actions (repeat, save template, rich PNG share, clipboard copy)', () => {
  beforeEach(() => {
    mockNavigate.mockReset();
    mockCreateWorkoutTemplate.mockReset().mockResolvedValue({ id: 'tmpl-1', name: 'חזה' });
    mockDbPut.mockReset().mockResolvedValue(undefined);
    mockShowToast.mockReset();
    mockShareOrDownload.mockReset().mockResolvedValue('downloaded');
    mockUseWorkoutDetail.mockReset().mockReturnValue({
      session: SESSION,
      previousSession: null,
      loading: false,
      error: null,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('repeats the exact workout by writing a hidden scratch template and navigating to /workout/:id', async () => {
    renderDetail();

    fireEvent.click(screen.getByRole('button', { name: 'חזרה על האימון' }));

    await waitFor(() => {
      expect(mockDbPut).toHaveBeenCalledTimes(1);
    });
    const [storeName, scratch] = mockDbPut.mock.calls[0] as [
      string,
      {
        id: string;
        isProgramHidden: boolean;
        exercises: Array<{ targetSets: number; sets: Array<{ weight: number; reps: number }> }>;
      },
    ];
    expect(storeName).toBe('workout_templates');
    expect(scratch.id).toBe(REPEAT_WORKOUT_TEMPLATE_ID);
    expect(scratch.isProgramHidden).toBe(true);
    // Excludes the warmup set, keeps the 2 completed working sets with exact weights/reps.
    expect(scratch.exercises[0]?.targetSets).toBe(2);
    expect(scratch.exercises[0]?.sets).toEqual([
      { reps: 8, weight: 100 },
      { reps: 8, weight: 100 },
    ]);
    expect(mockNavigate).toHaveBeenCalledWith(`/workout/${REPEAT_WORKOUT_TEMPLATE_ID}`);
  });

  it('saves the workout as a reusable template and shows confirmation toast', async () => {
    renderDetail();

    const saveBtn = screen.getByRole('button', { name: 'שמירה כתבנית' });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mockCreateWorkoutTemplate).toHaveBeenCalledTimes(1);
    });
    expect(mockShowToast).toHaveBeenCalledWith(
      'התבנית נשמרה בספריית התבניות',
      expect.objectContaining({ variant: 'success' })
    );
    expect(await screen.findByRole('button', { name: 'נשמר כתבנית' })).toBeDisabled();
  });

  it('shares/downloads the rich PNG workout share card and confirms via toast', async () => {
    renderDetail();

    fireEvent.click(screen.getByRole('button', { name: /כרטיס אימון/ }));

    await waitFor(() => {
      expect(mockShareOrDownload).toHaveBeenCalledTimes(1);
    });
    expect(mockShareOrDownload).toHaveBeenCalledWith(
      expect.objectContaining({
        totalVolume: 3200,
        totalSets: 2,
        durationSec: 2700,
        exerciseCount: 1,
        topLift: { exerciseName: 'לחיצת חזה', weight: 100, reps: 8 },
        muscles: ['Chest'],
      })
    );
    expect(mockShowToast).toHaveBeenCalledWith('כרטיס האימון נשמר כתמונה', 'success');
  });

  it('copies workout summary text to clipboard with visible toast confirmation', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    renderDetail();

    fireEvent.click(screen.getByRole('button', { name: 'העתקת סיכום טקסט' }));

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText.mock.calls[0]?.[0]).toContain('סיכום אימון');
    expect(mockShowToast).toHaveBeenCalledWith('סיכום האימון הועתק ללוח', 'success');
    expect(await screen.findByRole('button', { name: 'הסיכום הועתק ללוח' })).toBeInTheDocument();
  });
});
