import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearPersonalCalibration,
  recordSetCalibration,
} from '../../../services/formCheck/personalCalibration';
import type { WorkoutSession } from '../../../types';
import { ExercisesPage } from '../../ExercisesPage';
import { exercisesReducer, initExercisesState } from '../exercisesState';

const mockUseData = vi.fn();
vi.mock('../../../contexts/DataContext', () => ({
  useData: () => mockUseData(),
}));

const BENCH_NAME = 'לחיצת חזה | Bench Press';
const SQUAT_NAME = 'סקוואט | Barbell Squat';

function makeHistorySessions(): WorkoutSession[] {
  return [
    {
      id: 'sess-1',
      date: '2026-12-10',
      startTime: '2026-12-10T09:00:00.000Z',
      endTime: '2026-12-10T09:50:00.000Z',
      status: 'completed',
      templateId: null,
      notes: '',
      rating: 5,
      duration: 3000,
      totalVolume: 3000,
      caloriesBurned: null,
      createdAt: '2026-12-10T09:50:00.000Z',
      updatedAt: '2026-12-10T09:50:00.000Z',
      exercises: [
        {
          id: 'ex-bench',
          exerciseId: 'bench',
          exerciseName: BENCH_NAME,
          targetMuscle: 'Chest',
          notes: '',
          restSeconds: 120,
          isCompleted: true,
          order: 0,
          sets: [
            {
              id: 'b-1',
              setNumber: 1,
              weight: 85,
              reps: 6,
              rpe: 8,
              isWarmup: false,
              isCompleted: true,
              notes: '',
              completedAt: '2026-12-10T09:10:00.000Z',
            },
          ],
        },
        {
          id: 'ex-squat',
          exerciseId: 'squat',
          exerciseName: SQUAT_NAME,
          targetMuscle: 'Legs',
          notes: '',
          restSeconds: 150,
          isCompleted: true,
          order: 1,
          sets: [
            {
              id: 'sq-1',
              setNumber: 1,
              weight: 100,
              reps: 5,
              rpe: 8.5,
              isWarmup: false,
              isCompleted: true,
              notes: '',
              completedAt: '2026-12-10T09:25:00.000Z',
            },
          ],
        },
      ],
    },
  ];
}

function renderExercisesPage(initialEntry = '/exercises') {
  return render(
    <MemoryRouter
      initialEntries={[initialEntry]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <Routes>
        <Route path="/exercises" element={<ExercisesPage />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  document.documentElement.classList.add('reduce-motion');
  clearPersonalCalibration();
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
  clearPersonalCalibration();
  vi.clearAllMocks();
});

describe('exercisesState — performedOnly filter reducer', () => {
  it('initializes from ?performed=1, toggles cleanly, and clears on RESET_FILTERS', () => {
    const fromParams = initExercisesState(new URLSearchParams('performed=1'));
    expect(fromParams.performedOnly).toBe(true);

    const toggledOff = exercisesReducer(fromParams, { type: 'TOGGLE_PERFORMED_ONLY' });
    expect(toggledOff.performedOnly).toBe(false);

    const toggledOn = exercisesReducer(toggledOff, { type: 'TOGGLE_PERFORMED_ONLY' });
    expect(toggledOn.performedOnly).toBe(true);

    const reset = exercisesReducer(toggledOn, { type: 'RESET_FILTERS' });
    expect(reset.performedOnly).toBe(false);
  });
});

describe('ExercisesPage — "בוצעו אצלי" filter & personal camera calibration sync', () => {
  it('hides "בוצעו אצלי" toggle when user has no exercise history', () => {
    renderExercisesPage();

    expect(screen.queryByRole('button', { name: /בוצעו אצלי/ })).not.toBeInTheDocument();
  });

  it('shows "בוצעו אצלי" toggle with history count, filters strictly to performed exercises, and resets cleanly', () => {
    mockUseData.mockReturnValue({
      sessions: makeHistorySessions(),
      loading: false,
      isFirstLoad: false,
      error: null,
      refreshData: vi.fn(async () => {}),
    });

    renderExercisesPage();

    const performedToggle = screen.getByRole('button', { name: /בוצעו אצלי/ });
    expect(performedToggle).toHaveAttribute('aria-pressed', 'false');
    const countBadge = performedToggle.querySelector('.kinetic-number[dir="ltr"]');
    expect(countBadge).toHaveTextContent('2');

    // Toggle ON
    fireEvent.click(performedToggle);
    expect(performedToggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('2 תרגילים תואמים');

    const listContainer = screen.getByLabelText('רשימת תרגילים');
    const cards = within(listContainer).getAllByRole('button');
    expect(cards).toHaveLength(2);
    expect(within(listContainer).getByText('לחיצת חזה')).toBeInTheDocument();

    // Reset button restores full catalog and clears aria-pressed
    const resetBtn = screen.getByRole('button', { name: 'איפוס סינון' });
    fireEvent.click(resetBtn);
    expect(performedToggle).toHaveAttribute('aria-pressed', 'false');
    expect(within(listContainer).getAllByRole('button')).toHaveLength(36);
  });

  it('renders "מכויל אישית במצלמה" badge in detail sheet only when personal calibration exists for the move', () => {
    renderExercisesPage();

    // Search for Bench Press (camera-supported: bench) without calibration
    const searchInput = screen.getByLabelText('חיפוש תרגיל');
    fireEvent.change(searchInput, { target: { value: 'Bench Press' } });

    const listContainer = screen.getByLabelText('רשימת תרגילים');
    const benchCard = within(listContainer)
      .getAllByRole('button')
      .find((btn) => within(btn).queryByText('Bench Press'));
    expect(benchCard).toBeDefined();

    fireEvent.click(benchCard!);
    let dialog = screen.getByRole('dialog', { name: 'לחיצת חזה' });
    expect(within(dialog).queryByText('מכויל אישית במצלמה')).not.toBeInTheDocument();

    // Close sheet, persist a real personal calibration for 'bench', and reopen
    const closeBtn = within(dialog).getByRole('button', { name: 'סגירה' });
    fireEvent.click(closeBtn);

    recordSetCalibration('bench', {
      restAngle: 168,
      bottomAngle: 52,
      avgEccentricMs: 1450,
      avgConcentricMs: 850,
      cleanReps: 6,
    });

    fireEvent.click(benchCard!);
    dialog = screen.getByRole('dialog', { name: 'לחיצת חזה' });
    expect(within(dialog).getByText('מכויל אישית במצלמה')).toBeInTheDocument();
  });
});

describe('exercisesPage.css craft contract', () => {
  it('uses var(--ease-out) GPU transitions, hover guards, tactile active press, and reduced-motion rules', () => {
    const css = readFileSync(join(__dirname, '..', 'exercisesPage.css'), 'utf8');

    expect(css).not.toMatch(/transition\s*:\s*all\b/i);
    expect(css).toContain('var(--ease-out)');
    expect(css).toContain('@media (hover: hover) and (pointer: fine)');
    expect(css).toContain('transform: scale(0.97);');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('html.reduce-motion');
    expect(css).toContain('html.a11y-reduce-motion');
  });
});
