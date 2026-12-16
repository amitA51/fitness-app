import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExercisesPage } from '../../ExercisesPage';
import { exercisesReducer, initExercisesState } from '../exercisesState';

const mockUseData = vi.fn();
vi.mock('../../../contexts/DataContext', () => ({
  useData: () => mockUseData(),
}));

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

describe('exercisesState — interactive body map reducer transitions', () => {
  it('toggles body map open/closed, selects/toggles off muscle regions, and syncs with SET_MUSCLE & RESET_FILTERS', () => {
    const initial = initExercisesState(new URLSearchParams());
    expect(initial.bodyMapOpen).toBe(false);
    expect(initial.selectedBodyRegion).toBeNull();

    const opened = exercisesReducer(initial, { type: 'TOGGLE_BODY_MAP' });
    expect(opened.bodyMapOpen).toBe(true);

    // Selecting quads maps to coarse 'Legs' and stores selectedBodyRegion='quads'
    const selectedQuads = exercisesReducer(opened, { type: 'SELECT_BODY_REGION', region: 'quads' });
    expect(selectedQuads.selectedMuscle).toBe('Legs');
    expect(selectedQuads.selectedBodyRegion).toBe('quads');

    // Tapping quads again resets to 'all'
    const toggledOff = exercisesReducer(selectedQuads, {
      type: 'SELECT_BODY_REGION',
      region: 'quads',
    });
    expect(toggledOff.selectedMuscle).toBe('all');
    expect(toggledOff.selectedBodyRegion).toBeNull();

    // Selecting single-region coarse chip 'Chest' syncs selectedBodyRegion='chest'
    const chestViaChip = exercisesReducer(toggledOff, { type: 'SET_MUSCLE', muscleKey: 'Chest' });
    expect(chestViaChip.selectedMuscle).toBe('Chest');
    expect(chestViaChip.selectedBodyRegion).toBe('chest');

    // RESET_FILTERS clears muscle & region while keeping the body map panel open
    const reset = exercisesReducer(chestViaChip, { type: 'RESET_FILTERS' });
    expect(reset.selectedMuscle).toBe('all');
    expect(reset.selectedBodyRegion).toBeNull();
    expect(reset.bodyMapOpen).toBe(true);
  });
});

describe('ExercisesPage — Interactive Tap-to-Filter Body Map', () => {
  it('toggles the collapsible body map panel via "מפת שרירים" with aria-expanded and live exercise count', () => {
    renderExercisesPage();

    const toggleBtn = screen.getByRole('button', { name: 'מפת שרירים' });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByRole('region', { name: 'סינון תרגילים לפי מפת שרירים' })
    ).not.toBeInTheDocument();

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');

    const panel = screen.getByRole('region', { name: 'סינון תרגילים לפי מפת שרירים' });
    expect(panel).toBeInTheDocument();
    expect(within(panel).getByRole('group', { name: 'מפת שרירים: חזית' })).toBeInTheDocument();
    expect(within(panel).getByRole('group', { name: 'מפת שרירים: גב' })).toBeInTheDocument();

    const countBadge = within(panel).getByTestId('bodymap-match-count');
    const numericCount = countBadge.querySelector('.kinetic-number[dir="ltr"]');
    expect(numericCount).toHaveTextContent('345');

    // Close button collapses the panel
    fireEvent.click(within(panel).getByRole('button', { name: 'סגירת מפת שרירים' }));
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByRole('region', { name: 'סינון תרגילים לפי מפת שרירים' })
    ).not.toBeInTheDocument();
  });

  it('filters exercises by tapping a muscle region, toggles off on second tap, and syncs bidirectionally with muscle chips', () => {
    renderExercisesPage();

    fireEvent.click(screen.getByRole('button', { name: 'מפת שרירים' }));
    const panel = screen.getByRole('region', { name: 'סינון תרגילים לפי מפת שרירים' });
    const muscleChipGroup = screen.getByRole('group', { name: 'סינון לפי קבוצת שריר' });

    // 1. Tap Chest on the body map -> filters to Chest (31) and activates "חזה" chip
    const chestRegion = within(panel).getByRole('button', { name: 'חזה' });
    fireEvent.click(chestRegion);

    expect(chestRegion).toHaveAttribute('aria-pressed', 'true');
    expect(within(muscleChipGroup).getByRole('button', { name: 'חזה' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('status')).toHaveTextContent('31 תרגילים תואמים');
    expect(within(panel).getByTestId('bodymap-match-count')).toHaveTextContent('31');

    // 2. Tap Chest again -> resets filter back to 'all' (345)
    fireEvent.click(chestRegion);
    expect(chestRegion).toHaveAttribute('aria-pressed', 'false');
    expect(within(muscleChipGroup).getByRole('button', { name: 'הכל' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('status')).toHaveTextContent('345 תרגילים תואמים');

    // 3. Keyboard Enter on Quads ('ארבע ראשי') -> filters to Legs ('רגליים')
    const quadsRegion = within(panel).getByRole('button', { name: 'ארבע ראשי' });
    fireEvent.keyDown(quadsRegion, { key: 'Enter' });

    expect(within(muscleChipGroup).getByRole('button', { name: 'רגליים' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(within(panel).getByText('סינון פעיל: רגליים · ארבע ראשי')).toBeInTheDocument();
    expect(quadsRegion).toHaveAttribute('aria-pressed', 'true');

    // 4. Bidirectional sync: pick "גב" from the chip strip -> highlights Back regions on map
    const backChip = within(muscleChipGroup).getByRole('button', { name: 'גב' });
    fireEvent.click(backChip);

    expect(within(panel).getByRole('button', { name: 'גב רחב' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(within(panel).getByRole('button', { name: 'טרפזים' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(within(panel).getByRole('button', { name: 'גב תחתון' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(quadsRegion).toHaveAttribute('aria-pressed', 'false');
    expect(within(panel).getByTestId('muscle-map-caption-chip')).toHaveTextContent('גב');

    // 5. Reset filters button clears active muscle & map highlight cleanly
    fireEvent.click(screen.getByRole('button', { name: 'איפוס סינון' }));
    expect(within(panel).getByRole('button', { name: 'גב רחב' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(screen.getByRole('status')).toHaveTextContent('345 תרגילים תואמים');
  });
});
