import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { WorkoutExercise, WorkoutSession } from '../../../types';
import { MuscleRecoveryHeatmap } from '../MuscleRecoveryHeatmap';

const HOUR_MS = 60 * 60 * 1000;
const NOW = new Date('2026-12-15T18:00:00.000Z');

function makeExercise(name: string, targetMuscle: string, setCount: number): WorkoutExercise {
  return {
    id: `ex-${name}`,
    exerciseId: `cat-${name}`,
    exerciseName: name,
    targetMuscle,
    muscleGroup: targetMuscle,
    notes: '',
    restSeconds: 90,
    isCompleted: true,
    order: 0,
    sets: Array.from({ length: setCount }, (_, idx) => ({
      id: `s-${name}-${idx + 1}`,
      setNumber: idx + 1,
      reps: 10,
      weight: 80,
      rpe: null,
      isWarmup: false,
      isCompleted: true,
      notes: '',
      completedAt: NOW.toISOString(),
    })),
  };
}

function makeSession(id: string, hoursAgo: number, exercises: WorkoutExercise[]): WorkoutSession {
  const end = new Date(NOW.getTime() - hoursAgo * HOUR_MS);
  const start = new Date(end.getTime() - 45 * 60 * 1000);
  return {
    id,
    date: end.toISOString().slice(0, 10),
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    duration: 2700,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: 3200,
    caloriesBurned: null,
    createdAt: start.toISOString(),
    updatedAt: end.toISOString(),
    exercises,
  };
}

function renderHeatmap(ui: React.ReactElement) {
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      {ui}
    </MemoryRouter>
  );
}

describe('MuscleRecoveryHeatmap', () => {
  it('renders a helpful Hebrew empty state for brand-new users with no recent workouts', () => {
    renderHeatmap(<MuscleRecoveryHeatmap sessions={[]} now={NOW} />);

    expect(screen.getByText('מפת התאוששות שרירים')).toBeInTheDocument();
    expect(screen.getByTestId('muscle-recovery-empty')).toBeInTheDocument();
    expect(screen.getByText(/מפת השרירים תתעדכן לאחר האימון הראשון/)).toBeInTheDocument();
    const cta = screen.getByRole('link', { name: 'בחירת תבנית אימון' });
    expect(cta).toHaveAttribute('href', '/templates');
  });

  it('toggles between Front and Back views on mobile and marks region status accurately', () => {
    const sessions = [makeSession('s1', 2, [makeExercise('לחיצת חזה | Bench Press', 'Chest', 8)])];
    const { container } = renderHeatmap(<MuscleRecoveryHeatmap sessions={sessions} now={NOW} />);

    // Front view active by default: chest is rendered and fatigued.
    const chestRegion = container.querySelector('[data-muscle-region="chest"]');
    expect(chestRegion).toBeInTheDocument();
    expect(chestRegion).toHaveAttribute('data-status', 'fatigued');
    expect(container.querySelector('[data-muscle-region="lats"]')).not.toBeInTheDocument();

    // Switch to Back view via segmented tab.
    const backTab = screen.getByRole('tab', { name: 'גב' });
    fireEvent.click(backTab);
    expect(backTab).toHaveAttribute('aria-selected', 'true');

    // Back regions appear (triceps loaded as secondary from Bench Press, lats untrained).
    const tricepsRegion = container.querySelector('[data-muscle-region="triceps"]');
    const latsRegion = container.querySelector('[data-muscle-region="lats"]');
    expect(tricepsRegion).toBeInTheDocument();
    expect(tricepsRegion).not.toHaveAttribute('data-status', 'untrained');
    expect(latsRegion).toHaveAttribute('data-status', 'untrained');
  });

  it('reveals the inline detail panel on SVG click or keyboard Enter with recovery stats and 1-tap template link', () => {
    const onSelect = vi.fn();
    const sessions = [makeSession('s1', 3, [makeExercise('לחיצת חזה | Bench Press', 'Chest', 8)])];
    const { container } = renderHeatmap(
      <MuscleRecoveryHeatmap sessions={sessions} now={NOW} onSelectMuscle={onSelect} />
    );

    expect(screen.queryByTestId('muscle-detail-panel')).not.toBeInTheDocument();

    // Trigger via keyboard Enter on the chest SVG region.
    const chestRegion = container.querySelector('[data-muscle-region="chest"]')!;
    fireEvent.keyDown(chestRegion, { key: 'Enter' });

    const panel = screen.getByTestId('muscle-detail-panel');
    expect(panel).toBeInTheDocument();
    expect(within(panel).getByText('חזה')).toBeInTheDocument();
    expect(within(panel).getByText('דורש מנוחה')).toBeInTheDocument();
    expect(within(panel).getByText('לחיצת חזה')).toBeInTheDocument();
    expect(within(panel).getByText('8')).toBeInTheDocument();

    const templateLink = within(panel).getByRole('link', { name: 'תבניות לשריר הזה' });
    expect(templateLink).toHaveAttribute('href', '/templates?muscle=chest');
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'chest' }));

    // Closing via the close button clears selection.
    fireEvent.click(within(panel).getByRole('button', { name: 'סגירת פירוט שריר' }));
    expect(screen.queryByTestId('muscle-detail-panel')).not.toBeInTheDocument();
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it('supports quick pill chip selection (auto-switching view side) and shows ready-to-train recommendations', () => {
    const sessions = [makeSession('s1', 2, [makeExercise('לחיצת חזה | Bench Press', 'Chest', 8)])];
    renderHeatmap(<MuscleRecoveryHeatmap sessions={sessions} now={NOW} />);

    // Ready-to-train strip is visible and excludes fatigued chest while recommending fresh muscles.
    const readyStrip = screen.getByTestId('ready-to-train-strip');
    expect(within(readyStrip).getByText('מוכן לאימון היום')).toBeInTheDocument();
    expect(within(readyStrip).queryByRole('button', { name: /חזה/ })).not.toBeInTheDocument();

    // Clicking a back-side ready muscle (e.g. גב רחב) selects it and opens its detail panel + flips to back tab.
    const latsReadyBtn = within(readyStrip).getByRole('button', { name: /גב רחב/ });
    fireEvent.click(latsReadyBtn);

    const panel = screen.getByTestId('muscle-detail-panel');
    expect(within(panel).getByText('גב רחב')).toBeInTheDocument();
    expect(within(panel).getByText('מוכן עכשיו')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: 'תבניות לשריר הזה' })).toHaveAttribute(
      'href',
      '/templates?muscle=lats'
    );
    expect(screen.getByRole('tab', { name: 'גב' })).toHaveAttribute('aria-selected', 'true');
  });

  it('can expand all 14 muscle chips and renders safely without a Router wrapper', () => {
    const sessions = [makeSession('s1', 2, [makeExercise('לחיצת חזה | Bench Press', 'Chest', 6)])];
    // Render WITHOUT MemoryRouter to verify router-safe ActionLink fallback.
    render(<MuscleRecoveryHeatmap sessions={sessions} now={NOW} initialSelected="chest" />);

    const showAllBtn = screen.getByRole('button', { name: /כל השרירים \(14\)/ });
    fireEvent.click(showAllBtn);
    expect(screen.getByRole('button', { name: 'הצגת פחות' })).toBeInTheDocument();

    const link = screen.getByRole('link', { name: 'תבניות לשריר הזה' });
    expect(link).toHaveAttribute('href', '/templates?muscle=chest');
  });
});
