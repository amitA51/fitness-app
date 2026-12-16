import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PersonalRecord, WorkoutSession } from '../../../../types';
import { ConsistencyHeatmapCard } from '../ConsistencyHeatmapCard';

// Wednesday 2026-04-15 12:00 local
const NOW = new Date(2026, 3, 15, 12, 0, 0);

function makeSession(dateKey: string, tonnageKg: number, muscle = 'Chest'): WorkoutSession {
  const iso = `${dateKey}T10:00:00.000Z`;
  return {
    id: `sess-${dateKey}`,
    date: dateKey,
    startTime: iso,
    endTime: iso,
    exercises: [
      {
        id: `ex-${dateKey}`,
        exerciseId: 'bench',
        exerciseName: 'לחיצת חזה | Bench Press',
        targetMuscle: muscle,
        muscleGroup: muscle,
        sets: [
          {
            id: `set-${dateKey}`,
            setNumber: 1,
            reps: 10,
            weight: tonnageKg / 10,
            rpe: 8,
            isWarmup: false,
            isCompleted: true,
            notes: '',
            completedAt: iso,
          },
        ],
        notes: '',
        restSeconds: 120,
        isCompleted: true,
        order: 0,
      },
    ],
    duration: 3000,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: tonnageKg,
    caloriesBurned: null,
    createdAt: iso,
    updatedAt: iso,
  };
}

function mockDesktopMatchMedia(isDesktop: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('1024') ? isDesktop : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ConsistencyHeatmapCard', () => {
  it('renders 16 week columns on mobile, KPI strip, PR badge, and interactive day detail pill', () => {
    mockDesktopMatchMedia(false);

    const sessions = [
      makeSession('2026-04-14', 4970, 'Chest'),
      makeSession('2026-04-08', 6200, 'Back'),
    ];
    const prs: PersonalRecord[] = [
      {
        id: 'pr-1',
        exerciseId: 'bench',
        exerciseName: 'לחיצת חזה | Bench Press',
        date: '2026-04-14',
        weight: 105,
        reps: 5,
        type: 'weight',
      },
    ];

    const { container } = render(
      <ConsistencyHeatmapCard sessions={sessions} prs={prs} now={NOW} />
    );

    expect(screen.getByRole('heading', { name: 'מפת התמדה' })).toBeInTheDocument();
    expect(screen.getByText('אימונים בתקופה')).toBeInTheDocument();
    expect(screen.getByText('רצף שבועי')).toBeInTheDocument();
    expect(screen.getByText('השבוע החזק ביותר')).toBeInTheDocument();

    // Mobile renders 16 week columns
    const columns = container.querySelector('.pg-hm-columns');
    expect(columns).toHaveAttribute('data-cols', '16');
    expect(container.querySelectorAll('.pg-hm-week-col')).toHaveLength(16);

    // Defaults to most recent workout day (2026-04-14) with tonnage & PR pill
    const detailPill = screen.getByRole('status');
    expect(detailPill).toHaveTextContent('14 אפריל');
    expect(detailPill).toHaveTextContent('4,970');
    expect(detailPill).toHaveTextContent('ק״ג');
    expect(detailPill).toHaveTextContent('שיא אישי');

    // Heatmap tiles use native radio inputs inside labels (single tab stop, zero 16x16 <button>s)
    const restDayCell = screen.getByRole('radio', { name: /13 אפריל.*יום מנוחה/ });
    expect(restDayCell).not.toBeChecked();
    fireEvent.click(restDayCell);
    expect(restDayCell).toBeChecked();
    expect(detailPill).toHaveTextContent('13 אפריל');
    expect(detailPill).toHaveTextContent('יום מנוחה');

    // Keyboard focus & roving arrow navigation update the detail pill
    const backDayCell = screen.getByRole('radio', { name: /8 אפריל/ });
    fireEvent.focus(backDayCell);
    expect(detailPill).toHaveTextContent('8 אפריל');
    expect(detailPill).toHaveTextContent('6,200');

    fireEvent.keyDown(backDayCell, { key: 'ArrowDown' });
    expect(detailPill).toHaveTextContent('9 אפריל');

    // Touch-friendly 44x44px day stepper buttons navigate days cleanly
    const prevDayBtn = screen.getByRole('button', { name: 'יום קודם במפת ההתמדה' });
    const nextDayBtn = screen.getByRole('button', { name: 'יום הבא במפת ההתמדה' });
    fireEvent.click(prevDayBtn);
    expect(detailPill).toHaveTextContent('8 אפריל');
    fireEvent.click(nextDayBtn);
    expect(detailPill).toHaveTextContent('9 אפריל');
    // Only the two 44x44px stepper buttons exist as <button> inside the card
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('expands to 24 week columns on desktop viewports', () => {
    mockDesktopMatchMedia(true);

    const { container } = render(<ConsistencyHeatmapCard sessions={[]} now={NOW} />);

    const columns = container.querySelector('.pg-hm-columns');
    expect(columns).toHaveAttribute('data-cols', '24');
    expect(container.querySelectorAll('.pg-hm-week-col')).toHaveLength(24);
  });
});
