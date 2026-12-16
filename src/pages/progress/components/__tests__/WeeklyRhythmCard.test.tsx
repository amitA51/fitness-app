import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { WorkoutSession } from '../../../../types';
import { WeeklyRhythmCard } from '../WeeklyRhythmCard';

function makeSession(daysAgo: number, suffix: string): WorkoutSession {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const iso = d.toISOString();
  return {
    id: `sess-${daysAgo}-${suffix}`,
    date,
    startTime: iso,
    endTime: iso,
    exercises: [],
    duration: 2400,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: 1200,
    caloriesBurned: null,
    createdAt: iso,
    updatedAt: iso,
  };
}

describe('WeeklyRhythmCard', () => {
  it('renders numeric workout count labels above every weekly bar with dir="ltr" kinetic-number', () => {
    const sessions = [
      makeSession(0, 'a'),
      makeSession(8, 'b'),
      makeSession(9, 'c'),
      makeSession(15, 'd'),
      makeSession(16, 'e'),
      makeSession(17, 'f'),
    ];

    const { container } = render(<WeeklyRhythmCard sessions={sessions} target={2} />);
    const countLabels = container.querySelectorAll('figure span.kinetic-number');
    expect(countLabels.length).toBeGreaterThanOrEqual(3);
    for (const label of countLabels) {
      expect(label).toHaveAttribute('dir', 'ltr');
      expect(label.className).toContain('text-xs');
      expect(Number.isInteger(Number(label.textContent))).toBe(true);
    }
  });
});
