import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutSession, WorkoutTemplate } from '../../../../types';
import PreWorkoutScreen from '../PreWorkoutScreen';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const mockSessions = vi.hoisted(() => ({ current: [] as WorkoutSession[] }));
const mockTemplates = vi.hoisted(() => ({ current: [] as WorkoutTemplate[] }));
const mockBodyWeight = vi.hoisted(() => ({ current: null as number | null }));

vi.mock('../../../../services/dataService', () => ({
  getWorkoutSessions: vi.fn(async () => mockSessions.current),
  initializeBuiltInWorkoutTemplates: vi.fn(async () => {}),
}));

vi.mock('../../../../services/templateDb', () => ({
  getWorkoutTemplateCount: vi.fn(async () => mockTemplates.current.length || 1),
}));

vi.mock('../../../../services/workoutDb', () => ({
  getWorkoutTemplates: vi.fn(async () => mockTemplates.current),
}));

vi.mock('../../../../services/bodyWeightReader', () => ({
  getBodyWeightKg: vi.fn(async () => mockBodyWeight.current),
}));

vi.mock('../../../../services/intelligence/profile', () => ({
  readAthleteProfile: vi.fn(() => ({ weightKg: mockBodyWeight.current })),
}));

vi.mock('../../../../utils/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

vi.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

const sampleTemplate: WorkoutTemplate = {
  id: 'tpl-push',
  name: 'אימון דחיפה',
  description: 'אימון דחיפה עליון',
  isFavorite: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  lastUsed: null,
  timesUsed: 0,
  exercises: [
    {
      id: 'te-1',
      exerciseId: 'bench',
      exerciseName: 'לחיצת חזה',
      name: 'לחיצת חזה',
      targetMuscle: 'Chest',
      muscleGroup: 'Chest',
      targetSets: 4,
      targetReps: 8,
      targetWeight: null,
      restSeconds: 90,
      order: 0,
      notes: '',
    },
    {
      id: 'te-2',
      exerciseId: 'ohp',
      exerciseName: 'לחיצת כתפיים',
      name: 'לחיצת כתפיים',
      targetMuscle: 'Shoulders',
      muscleGroup: 'Shoulders',
      targetSets: 3,
      targetReps: 10,
      targetWeight: null,
      restSeconds: 90,
      order: 1,
      notes: '',
    },
  ],
};

function renderScreen(props: Partial<React.ComponentProps<typeof PreWorkoutScreen>> = {}) {
  return render(
    <MemoryRouter>
      <PreWorkoutScreen
        oledMode={false}
        onStartWorkout={vi.fn()}
        onCancel={vi.fn()}
        onSelectTemplate={vi.fn()}
        defaultRestTime={90}
        onChangeDefaultRestTime={vi.fn()}
        {...props}
      />
    </MemoryRouter>
  );
}

describe('PreWorkoutScreen', () => {
  beforeEach(() => {
    localStorage.clear();
    mockNavigate.mockClear();
    mockSessions.current = [];
    mockTemplates.current = [sampleTemplate];
    mockBodyWeight.current = null;
  });

  it('persists rest-timer preset changes via onChangeDefaultRestTime', () => {
    const onChangeDefaultRestTime = vi.fn();
    renderScreen({ defaultRestTime: 90, onChangeDefaultRestTime });

    const restBtn = screen.getByRole('button', { name: /טיימר מנוחה ברירת מחדל/ });
    expect(restBtn).toHaveTextContent('1:30');

    fireEvent.click(restBtn);
    expect(onChangeDefaultRestTime).toHaveBeenCalledWith(120);
    expect(restBtn).toHaveTextContent('2:00');
  });

  it('passes chosen cardio target distance to /cardio/live and persists it', () => {
    renderScreen();

    fireEvent.click(screen.getByRole('radio', { name: 'ריצה' }));

    const increaseBtn = screen.getByRole('button', { name: 'הגדלת מרחק יעד' });
    fireEvent.click(increaseBtn); // 5 -> 5.5
    fireEvent.click(increaseBtn); // 5.5 -> 6.0

    expect(localStorage.getItem('cardio_target_distance_v1')).toContain('"run":6');

    const startBtn = screen.getByRole('button', { name: /התחלת ריצה/ });
    fireEvent.click(startBtn);

    expect(mockNavigate).toHaveBeenCalledWith('/cardio/live?activity=run&targetKm=6', {
      state: { targetDistanceKm: 6, activity: 'run' },
    });
  });

  it('shows honest fallbacks with no invented pace or kcal when history and weight are absent', async () => {
    renderScreen();
    fireEvent.click(screen.getByRole('radio', { name: 'ריצה' }));

    await waitFor(() => {
      expect(screen.getByText('ללא היסטוריה עדיין')).toBeInTheDocument();
    });

    // Must not render hardcoded invented values from the old redesign (5:35 / 340 kcal)
    expect(screen.queryByText('5:35')).not.toBeInTheDocument();
    expect(screen.queryByText('340')).not.toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3);
  });

  it('computes honest pace, time, and kcal estimates from real running history and body weight', async () => {
    mockBodyWeight.current = 75;
    mockSessions.current = [
      {
        id: 'run-1',
        status: 'completed',
        startTime: new Date(Date.now() - 86400000).toISOString(),
        endTime: new Date(Date.now() - 86400000 + 30 * 60 * 1000).toISOString(),
        date: '2026-05-01',
        exercises: [
          {
            id: 'ex-run',
            name: 'ריצה | Running',
            trackingType: 'cardio',
            cardioActivity: 'run',
            sets: [
              {
                id: 's1',
                setNumber: 1,
                reps: 0,
                weight: 0,
                duration: 1800, // 30 min
                distanceKm: 5, // 6:00 /km
                isCompleted: true,
                completedAt: new Date().toISOString(),
              },
            ],
          },
        ],
      } as WorkoutSession,
    ];

    renderScreen();
    fireEvent.click(screen.getByRole('radio', { name: 'ריצה' }));

    await waitFor(() => {
      expect(screen.getByText('מבוסס היסטוריה')).toBeInTheDocument();
      expect(screen.getByText('6:00')).toBeInTheDocument();
      expect(screen.getByText('זמן משוער')).toBeInTheDocument();
      expect(screen.getByText('אנרגיה משוערת')).toBeInTheDocument();
    });
  });

  it('renders quick-start tiles, pairs min-h-screen with min-h-[100dvh], keeps touch targets >= 44px, and puts no buttons inside role="img"', async () => {
    const { container } = renderScreen();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'אימון דחיפה' })).toBeInTheDocument();
    });

    // Viewport stability: min-h-screen paired with min-h-[100dvh]
    const main = screen.getByRole('main');
    expect(main.className).toContain('min-h-screen');
    expect(main.className).toContain('min-h-[100dvh]');

    // Quick-start navigation tiles restored
    expect(screen.getByText('תוכנית 12 שבועות')).toBeInTheDocument();
    expect(screen.getByText('אירובי חי')).toBeInTheDocument();
    expect(screen.getByText('ספריית תבניות')).toBeInTheDocument();
    expect(screen.getByText('היסטוריה ושיאים')).toBeInTheDocument();

    // No interactive buttons nested inside any role="img"
    const imgs = container.querySelectorAll('[role="img"]');
    for (const img of imgs) {
      expect(img.querySelectorAll('button').length).toBe(0);
    }

    // Template shortcut pills are >= 44px
    const templatePill = screen.getByRole('button', { name: 'אימון דחיפה' });
    expect(Number.parseInt(templatePill.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(screen.queryByText('מומלץ הבא')).not.toBeInTheDocument();
  });

  it('auto-selects the next-in-rotation template and toggles the "מומלץ הבא" chip when switching', async () => {
    const pullTemplate: WorkoutTemplate = {
      ...sampleTemplate,
      id: 'tpl-pull',
      name: 'אימון משיכה',
      isFavorite: true,
      lastUsed: '2026-10-10T10:00:00Z',
    };
    const pushUsedToday: WorkoutTemplate = {
      ...sampleTemplate,
      id: 'tpl-push',
      name: 'אימון דחיפה',
      isFavorite: true,
      lastUsed: '2026-10-18T10:00:00Z',
    };
    mockTemplates.current = [pushUsedToday, pullTemplate];

    renderScreen();

    await waitFor(() => {
      expect(screen.getByText('מומלץ הבא')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'אימון משיכה' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    // Manually switching to the recently used template hides the recommendation chip
    fireEvent.click(screen.getByRole('button', { name: 'אימון דחיפה' }));
    expect(screen.queryByText('מומלץ הבא')).not.toBeInTheDocument();
  });
});
