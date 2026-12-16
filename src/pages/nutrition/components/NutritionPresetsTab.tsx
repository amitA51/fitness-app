import { memo } from 'react';
import type { MealPreset, SavedMealTemplate } from '../../../services/nutritionService';
import type { MealType } from '../../../types';
import { formatThousands } from '../../../utils/formatThousands';
import { MealPresetCard, SavedMealTemplateCard } from './MealPresetCard';

interface NutritionPresetsTabProps {
  savedTemplates: SavedMealTemplate[];
  presets: MealPreset[];
  remainingCalories?: number;
  remainingProtein?: number;
  isToday?: boolean;
  onSelectSavedTemplate: (template: SavedMealTemplate, mealType: MealType) => void;
  onDeleteSavedTemplate: (id: string) => void;
  onSelectPreset: (preset: MealPreset, mealType: MealType) => void;
}

export const NutritionPresetsTab = memo(function NutritionPresetsTab({
  savedTemplates,
  presets,
  remainingCalories,
  remainingProtein,
  isToday = true,
  onSelectSavedTemplate,
  onDeleteSavedTemplate,
  onSelectPreset,
}: NutritionPresetsTabProps) {
  const showBudget = typeof remainingCalories === 'number' && typeof remainingProtein === 'number';

  return (
    <div className="space-y-4">
      {showBudget ? (
        <output className="nut-presets-budget" aria-live="polite">
          <span>{isToday ? 'נותרו היום ליעד' : 'נותרו ליום זה'}</span>
          <span className="nut-presets-budget-values">
            <span>
              <span dir="ltr" className="kinetic-number">
                {formatThousands(Math.max(0, remainingCalories))}
              </span>{' '}
              קק״ל
            </span>
            <span aria-hidden="true" className="nut-presets-budget-sep">
              ·
            </span>
            {remainingProtein <= 0 ? (
              <span style={{ color: 'var(--fs-accent-text)' }}>יעד החלבון הושג</span>
            ) : (
              <span>
                <span dir="ltr" className="kinetic-number">
                  {Math.round(remainingProtein)}
                </span>{' '}
                ג׳ חלבון
              </span>
            )}
          </span>
        </output>
      ) : null}

      {savedTemplates.length > 0 ? (
        <section className="space-y-3" aria-label="התבניות השמורות שלכם">
          <h3 className="nut-section-kicker">התבניות שלכם</h3>
          {savedTemplates.map((tpl) => (
            <SavedMealTemplateCard
              key={tpl.id}
              template={tpl}
              onSelect={(m) => onSelectSavedTemplate(tpl, m)}
              onDelete={onDeleteSavedTemplate}
            />
          ))}
        </section>
      ) : null}

      <section className="space-y-3" aria-label="ארוחות מוכנות">
        {savedTemplates.length > 0 ? <h3 className="nut-section-kicker">ארוחות מוכנות</h3> : null}
        {presets.map((preset) => (
          <MealPresetCard
            key={preset.id}
            preset={preset}
            onSelect={(m) => onSelectPreset(preset, m)}
          />
        ))}
      </section>
    </div>
  );
});
