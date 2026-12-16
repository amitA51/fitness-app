import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUPPORTED_EXERCISE_COUNT } from '../../services/formCheck/moves';
import type { WorkoutSession } from '../../types';
import { ExercisesPage } from '../ExercisesPage';

// Mock useData so tests deterministically control workout history without IndexedDB timing noise.
const mockUseData = vi.fn();
vi.mock('../../contexts/DataContext', () => ({
  useData: () => mockUseData(),
}));

const BENCH_NAME = 'לחיצת חזה | Bench Press';
const STATIONARY_BIKE_NAME = 'אופני כושר | Stationary Bike';

function makeBenchSessions(): WorkoutSession[] {
  return [
    {
      id: 'session-older',
      date: '2026-10-01',
      startTime: '2026-10-01T10:00:00.000Z',
      endTime: '2026-10-01T11:00:00.000Z',
      status: 'completed',
      templateId: null,
      notes: '',
      rating: 4,
      duration: 3600,
      totalVolume: 2000,
      caloriesBurned: null,
      createdAt: '2026-10-01T10:00:00.000Z',
      updatedAt: '2026-10-01T11:00:00.000Z',
      exercises: [
        {
          id: 'ex-1',
          exerciseId: 'bench',
          exerciseName: BENCH_NAME,
          targetMuscle: 'Chest',
          notes: '',
          restSeconds: 120,
          isCompleted: true,
          order: 0,
          sets: [
            {
              id: 'set-old-1',
              setNumber: 1,
              weight: 70,
              reps: 8,
              rpe: 7,
              isWarmup: false,
              isCompleted: true,
              notes: '',
              completedAt: '2026-10-01T10:10:00.000Z',
            },
            {
              id: 'set-old-2',
              setNumber: 2,
              weight: 75,
              reps: 6,
              rpe: 8,
              isWarmup: false,
              isCompleted: true,
              notes: '',
              completedAt: '2026-10-01T10:15:00.000Z',
            },
          ],
        },
      ],
    },
    {
      id: 'session-latest',
      date: '2026-10-10',
      startTime: '2026-10-10T10:00:00.000Z',
      endTime: '2026-10-10T11:00:00.000Z',
      status: 'completed',
      templateId: null,
      notes: '',
      rating: 5,
      duration: 3600,
      totalVolume: 2400,
      caloriesBurned: null,
      createdAt: '2026-10-10T10:00:00.000Z',
      updatedAt: '2026-10-10T11:00:00.000Z',
      exercises: [
        {
          id: 'ex-2',
          exerciseId: 'bench',
          exerciseName: BENCH_NAME,
          targetMuscle: 'Chest',
          notes: '',
          restSeconds: 120,
          isCompleted: true,
          order: 0,
          sets: [
            {
              id: 'set-warmup',
              setNumber: 1,
              weight: 120,
              reps: 10,
              rpe: null,
              isWarmup: true,
              isCompleted: true,
              notes: '',
              completedAt: '2026-10-10T10:05:00.000Z',
            },
            {
              id: 'set-new-1',
              setNumber: 2,
              weight: 80,
              reps: 8,
              rpe: 8,
              isWarmup: false,
              isCompleted: true,
              notes: '',
              completedAt: '2026-10-10T10:12:00.000Z',
            },
            {
              id: 'set-new-2',
              setNumber: 3,
              weight: 85,
              reps: 5,
              rpe: 9,
              isWarmup: false,
              isCompleted: true,
              notes: '',
              completedAt: '2026-10-10T10:18:00.000Z',
            },
          ],
        },
      ],
    },
  ];
}

function LocationEcho() {
  const location = useLocation();
  return <div data-testid="route-echo">{`${location.pathname}${location.search}`}</div>;
}

function renderExercisesPage(initialEntry = '/exercises') {
  return render(
    <MemoryRouter
      initialEntries={[initialEntry]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <Routes>
        <Route path="/exercises" element={<ExercisesPage />} />
        <Route path="/form-lab" element={<LocationEcho />} />
        <Route path="/workout" element={<LocationEcho />} />
        <Route path="/templates" element={<LocationEcho />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  // Stabilize ExerciseFormGuide tests without spinning a live 60fps rAF loop in jsdom.
  document.documentElement.classList.add('reduce-motion');
  mockUseData.mockReturnValue({
    sessions: [],
    loading: false,
    isFirstLoad: false,
    error: null,
    refreshData: vi.fn(async () => {}),
  });
});

afterEach(() => {
  document.documentElement.classList.remove('reduce-motion');
  vi.clearAllMocks();
});

describe('ExercisesPage', () => {
  it('renders page shell, header stats, initial 36-card grid, and loads more on demand', () => {
    const { container } = renderExercisesPage();

    expect(screen.getByRole('heading', { level: 1, name: 'ספריית תרגילים' })).toBeInTheDocument();
    expect(container.querySelector('.page-shell')).not.toBeNull();
    expect(container.querySelector('.min-h-screen.min-h-\\[100dvh\\]')).not.toBeNull();

    const listContainer = screen.getByLabelText('רשימת תרגילים');
    const initialCards = within(listContainer).getAllByRole('button');
    expect(initialCards).toHaveLength(36);

    const loadMoreBtn = screen.getByRole('button', { name: /הצגת עוד/ });
    fireEvent.click(loadMoreBtn);
    expect(within(listContainer).getAllByRole('button')).toHaveLength(72);
  });

  it('filters exercises instantly by Hebrew name, English name, and clears cleanly', () => {
    renderExercisesPage();

    const searchInput = screen.getByLabelText('חיפוש תרגיל');
    expect(searchInput).toHaveAttribute('placeholder', 'חיפוש לפי שם, שריר או ציוד…');
    expect(searchInput).toHaveAttribute('dir', 'rtl');
    fireEvent.change(searchInput, { target: { value: 'Bench Press' } });
    expect(searchInput).toHaveAttribute('dir', 'auto');

    const listContainer = screen.getByLabelText('רשימת תרגילים');
    expect(within(listContainer).getByText('לחיצת חזה')).toBeInTheDocument();
    expect(within(listContainer).getByText('Bench Press')).toBeInTheDocument();

    const clearBtn = screen.getByRole('button', { name: 'ניקוי החיפוש' });
    fireEvent.click(clearBtn);
    expect(searchInput).toHaveValue('');
    expect(within(listContainer).getAllByRole('button')).toHaveLength(36);
  });

  it('filters by muscle group and equipment chips with aria-pressed state', () => {
    renderExercisesPage();

    const muscleGroup = screen.getByRole('group', { name: 'סינון לפי קבוצת שריר' });
    expect(within(muscleGroup).getByText('שריר')).toBeInTheDocument();
    const chestChip = within(muscleGroup).getByRole('button', { name: 'חזה' });
    expect(chestChip).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(chestChip);
    expect(chestChip).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('31 תרגילים תואמים');

    const equipmentGroup = screen.getByRole('group', { name: 'סינון לפי ציוד' });
    expect(within(equipmentGroup).getByText('ציוד')).toBeInTheDocument();
    const barbellChip = within(equipmentGroup).getByRole('button', { name: 'מוט' });
    fireEvent.click(barbellChip);
    expect(barbellChip).toHaveAttribute('aria-pressed', 'true');
    expect(barbellChip.className).toContain('ex-filter-chip--equipment');
    expect(barbellChip.className).toContain('ex-filter-chip--selected');

    const listContainer = screen.getByLabelText('רשימת תרגילים');
    expect(within(listContainer).getByText('לחיצת חזה')).toBeInTheDocument();
    expect(within(listContainer).queryByText('שכיבות סמיכה')).not.toBeInTheDocument();
  });

  it('filters strictly to the camera-tracked exercises when camera toggle is pressed', () => {
    renderExercisesPage();

    const cameraToggle = screen.getByRole('button', { name: /נתמך במצלמה/ });
    expect(cameraToggle).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(cameraToggle);
    expect(cameraToggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(
      `${SUPPORTED_EXERCISE_COUNT} תרגילים תואמים`
    );

    const listContainer = screen.getByLabelText('רשימת תרגילים');
    const cards = within(listContainer).getAllByRole('button');
    expect(cards.length).toBe(36);
    for (const card of cards) {
      expect(within(card).getByText('בדיקת מצלמה')).toBeInTheDocument();
    }
  });

  it('shows PR on card, opens camera-supported detail sheet with ExerciseFormGuide, MuscleMap, stats, and navigates to /form-lab', () => {
    mockUseData.mockReturnValue({
      sessions: makeBenchSessions(),
      loading: false,
      isFirstLoad: false,
      error: null,
      refreshData: vi.fn(async () => {}),
    });

    renderExercisesPage();

    const searchInput = screen.getByLabelText('חיפוש תרגיל');
    fireEvent.change(searchInput, { target: { value: 'Bench Press' } });

    const listContainer = screen.getByLabelText('רשימת תרגילים');
    const benchCard = within(listContainer)
      .getAllByRole('button')
      .find((btn) => within(btn).queryByText('Bench Press'));
    expect(benchCard).toBeDefined();

    // Card shows personal best (80x8 beats 85x5 on e1RM: 101.3 vs 99.2, warmup 120x10 excluded)
    expect(within(benchCard!).getByText('שיא אישי')).toBeInTheDocument();
    expect(within(benchCard!).getByText('80×8')).toBeInTheDocument();
    expect(within(benchCard!).getByText('1RM 101')).toBeInTheDocument();

    // Tap card to open interactive detail sheet
    fireEvent.click(benchCard!);

    const dialog = screen.getByRole('dialog', { name: 'לחיצת חזה' });
    expect(dialog).toBeInTheDocument();

    // Renders ExerciseFormGuide (live kinematic SVG + steps + camera rules)
    expect(within(dialog).getByLabelText(/מדריך ביצוע:/)).toBeInTheDocument();
    expect(within(dialog).getByText('איך לבצע נכון')).toBeInTheDocument();
    expect(within(dialog).getByText('מה המצלמה בודקת')).toBeInTheDocument();

    // Renders MuscleMap
    expect(within(dialog).getByRole('img', { name: /שרירים בעבודה:/ })).toBeInTheDocument();

    // Shows personal best, estimated 1RM, and exactly the last 3 working sets (excluding warmup)
    const historySection = within(dialog).getByLabelText('ההיסטוריה שלכם בתרגיל');
    expect(within(historySection).getByText('משוער 1RM')).toBeInTheDocument();
    expect(within(historySection).getByText('101')).toBeInTheDocument();
    const recentItems = within(historySection).getAllByRole('listitem');
    expect(recentItems).toHaveLength(3);
    expect(within(historySection).queryByText('120×10')).not.toBeInTheDocument();

    // Clicking camera CTA navigates to /form-lab?exercise=<encoded full name>
    const formLabCta = within(dialog).getByRole('button', { name: 'בדיקת טכניקה במצלמה' });
    fireEvent.click(formLabCta);
    expect(screen.getByTestId('route-echo')).toHaveTextContent(
      `/form-lab?exercise=${encodeURIComponent(BENCH_NAME)}`
    );
  });

  it('opens non-camera exercise detail sheet with empty personal history note and workout navigation', () => {
    renderExercisesPage();

    const searchInput = screen.getByLabelText('חיפוש תרגיל');
    fireEvent.change(searchInput, { target: { value: 'Stationary Bike' } });

    const listContainer = screen.getByLabelText('רשימת תרגילים');
    const bikeCard = within(listContainer)
      .getAllByRole('button')
      .find((btn) => within(btn).queryByText('Stationary Bike'));
    expect(bikeCard).toBeDefined();
    expect(within(bikeCard!).queryByText('בדיקת מצלמה')).not.toBeInTheDocument();

    fireEvent.click(bikeCard!);

    const dialog = screen.getByRole('dialog', { name: 'אופני כושר' });
    expect(within(dialog).getByText('איך לבצע נכון')).toBeInTheDocument();
    expect(within(dialog).queryByText('מה המצלמה בודקת')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('img', { name: /שרירים בעבודה:/ })).toBeInTheDocument();
    expect(
      within(dialog).getByText('עדיין לא ביצעתם את התרגיל הזה, בואו נתחיל!')
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: 'בדיקת טכניקה במצלמה' })
    ).not.toBeInTheDocument();

    // Verify full catalog name matches expected non-camera exercise
    expect(STATIONARY_BIKE_NAME).toContain('Stationary Bike');

    const startWorkoutBtn = within(dialog).getByRole('button', { name: 'התחלת אימון עם התרגיל' });
    fireEvent.click(startWorkoutBtn);
    expect(screen.getByTestId('route-echo')).toHaveTextContent('/workout');
  });

  it('renders composed empty state and resets all active filters in one tap', () => {
    renderExercisesPage();

    const cameraToggle = screen.getByRole('button', { name: /נתמך במצלמה/ });
    fireEvent.click(cameraToggle);

    const searchInput = screen.getByLabelText('חיפוש תרגיל');
    fireEvent.change(searchInput, { target: { value: 'תרגיל-שלא-קיים-999' } });

    expect(screen.getByText('לא נמצאו תרגילים מתאימים')).toBeInTheDocument();
    const resetBtn = screen.getByRole('button', { name: 'איפוס סינון' });
    fireEvent.click(resetBtn);

    expect(searchInput).toHaveValue('');
    expect(cameraToggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText('לא נמצאו תרגילים מתאימים')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('345 תרגילים תואמים');
  });

  it('shows inline error with retry path in personal history when sessions fail to load', () => {
    const refreshData = vi.fn(async () => {});
    mockUseData.mockReturnValue({
      sessions: [],
      loading: false,
      isFirstLoad: false,
      error: 'IndexedDB read failed',
      refreshData,
    });

    renderExercisesPage();

    const searchInput = screen.getByLabelText('חיפוש תרגיל');
    fireEvent.change(searchInput, { target: { value: 'Bench Press' } });

    const listContainer = screen.getByLabelText('רשימת תרגילים');
    const benchCard = within(listContainer)
      .getAllByRole('button')
      .find((btn) => within(btn).queryByText('Bench Press'));
    fireEvent.click(benchCard!);

    const dialog = screen.getByRole('dialog', { name: 'לחיצת חזה' });
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'לא הצלחנו לטעון את ההיסטוריה כרגע.'
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'נסו שוב' }));
    expect(refreshData).toHaveBeenCalledTimes(1);
  });

  it('normalizes spaced ASCII hyphens to em-dashes in exercise detail copy', () => {
    renderExercisesPage();

    const searchInput = screen.getByLabelText('חיפוש תרגיל');
    fireEvent.change(searchInput, { target: { value: 'Jumping Jacks' } });

    const listContainer = screen.getByLabelText('רשימת תרגילים');
    const card = within(listContainer)
      .getAllByRole('button')
      .find((btn) => within(btn).queryByText('Jumping Jacks'));
    expect(card).toBeDefined();
    fireEvent.click(card!);

    const dialog = screen.getByRole('dialog', { name: /קפיצות/ });
    expect(dialog.textContent).not.toContain(' - ');
    expect(dialog.textContent).toContain(' — ');
  });
});
