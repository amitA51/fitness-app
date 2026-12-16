import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { MealPreset } from '../../../../services/nutritionService';
import { DailyPacingBanner } from '../DailyPacingBanner';
import { MealPresetCard } from '../MealPresetCard';
import { NutritionPresetsTab } from '../NutritionPresetsTab';

const SAMPLE_PRESET: MealPreset = {
  id: 'preset-test-1',
  name: 'חזה עוף ואורז',
  description: 'ארוחת צהריים עשירה בחלבון',
  meals: [],
};

describe('DailyPacingBanner', () => {
  it('displays remaining calories and protein with LTR kinetic tabular numerals', () => {
    render(
      <DailyPacingBanner
        calories={1400}
        calorieGoal={2200}
        protein={110}
        proteinGoal={160}
        isToday
      />
    );

    expect(screen.getByText('במסלול היום')).toBeInTheDocument();
    const calEl = screen.getByText('800');
    const protEl = screen.getByText('50');
    expect(calEl).toHaveAttribute('dir', 'ltr');
    expect(calEl.className).toContain('kinetic-number');
    expect(protEl).toHaveAttribute('dir', 'ltr');
    expect(protEl.className).toContain('kinetic-number');
  });

  it('celebrates protein goal completion when remaining protein reaches zero', () => {
    render(
      <DailyPacingBanner
        calories={1800}
        calorieGoal={2200}
        protein={165}
        proteinGoal={160}
        isToday
      />
    );

    expect(screen.getByText(/יעד החלבון הושג/)).toBeInTheDocument();
  });
});

describe('MealPresetCard & NutritionPresetsTab', () => {
  it('supports instant 1-tap preset add with inline confirmation and meal-type override', () => {
    const onSelect = vi.fn();
    render(<MealPresetCard preset={SAMPLE_PRESET} onSelect={onSelect} />);

    const addBtn = screen.getByRole('button', { name: /הוספה/ });
    fireEvent.click(addBtn);

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'נוסף ליומן' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'שינוי סוג' }));
    expect(screen.getByRole('button', { name: 'ארוחת בוקר' })).toBeInTheDocument();
  });

  it('renders remaining calorie and protein budget strip at the top of NutritionPresetsTab', () => {
    render(
      <NutritionPresetsTab
        savedTemplates={[]}
        presets={[SAMPLE_PRESET]}
        remainingCalories={650}
        remainingProtein={42}
        isToday
        onSelectSavedTemplate={vi.fn()}
        onDeleteSavedTemplate={vi.fn()}
        onSelectPreset={vi.fn()}
      />
    );

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('נותרו היום ליעד');
    expect(status).toHaveTextContent('650');
    expect(status).toHaveTextContent('42');
    const nums = status.querySelectorAll('.kinetic-number');
    expect(nums.length).toBeGreaterThanOrEqual(2);
    for (const el of nums) {
      expect(el).toHaveAttribute('dir', 'ltr');
    }
  });
});
