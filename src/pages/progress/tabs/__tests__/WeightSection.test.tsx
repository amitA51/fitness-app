import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BodyWeightEntry } from '../../../../services/bodyStatsService';
import { WeightSection } from '../WeightSection';

const makeWeight = (daysAgo: number, weight: number): BodyWeightEntry => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const iso = d.toISOString();
  return {
    id: `bw-${daysAgo}`,
    date,
    weight,
    createdAt: iso,
  };
};

describe('WeightSection — contrast and Hebrew range labels', () => {
  it('uses accessible --atmo-strength-text for overweight BMI pill and Hebrew range tabs', () => {
    const entries = [makeWeight(10, 81.2), makeWeight(5, 80.8), makeWeight(0, 80.4)];
    render(
      <WeightSection
        latestWeight={entries[2]!}
        weightTrend={null}
        bmi={25.4}
        bmiCategory={{ label: 'עודף משקל', color: 'var(--fs-warn)' }}
        weightEntries={entries}
        onAdd={vi.fn()}
      />
    );

    const bmiCatPill = screen.getByText('עודף משקל');
    expect(bmiCatPill.style.color).toBe('var(--atmo-strength-text)');
    expect(bmiCatPill).toHaveAttribute('data-tone', 'warn');

    for (const label of ['שבוע', 'חודש', '3 חוד׳', '6 חוד׳', 'שנה']) {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument();
    }
    for (const enLabel of ['W', 'M', '3M', '6M', 'Y']) {
      expect(screen.queryByRole('tab', { name: enLabel })).toBeNull();
    }
  });
});
