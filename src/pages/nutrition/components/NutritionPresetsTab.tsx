import { memo } from 'react';
import type { MealPreset, SavedMealTemplate } from '../../../services/nutritionService';
import type { MealType } from '../../../types';
import { MealPresetCard, SavedMealTemplateCard } from './MealPresetCard';

interface NutritionPresetsTabProps {
  savedTemplates: SavedMealTemplate[];
  presets: MealPreset[];
  onSelectSavedTemplate: (template: SavedMealTemplate, mealType: MealType) => void;
  onDeleteSavedTemplate: (id: string) => void;
  onSelectPreset: (preset: MealPreset, mealType: MealType) => void;
}

export const NutritionPresetsTab = memo(function NutritionPresetsTab({
  savedTemplates,
  presets,
  onSelectSavedTemplate,
  onDeleteSavedTemplate,
  onSelectPreset,
}: NutritionPresetsTabProps) {
  return (
    <div className="space-y-4">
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
