import { Suspense, lazy, memo } from 'react';
import { useMountWhileOpen } from '../../../hooks/useMountWhileOpen';
import type {
  ParsedNutritionGoalsConfig,
  StoredNutritionGoals,
} from '../../../services/nutritionService';
import type { FoodItem, MacroNutrients, MealType } from '../../../types';

const AddMealModal = lazy(() =>
  import('./AddMealModal').then((m) => ({ default: m.AddMealModal }))
);
const GoalsEditor = lazy(() => import('./GoalsEditor').then((m) => ({ default: m.GoalsEditor })));

interface NutritionSheetsHostProps {
  showAddMeal: boolean;
  isEditing: boolean;
  selectedMealType: MealType;
  onMealTypeChange: (m: MealType) => void;
  selectedFoods: (FoodItem & { servings: number })[];
  onAddFood: (f: FoodItem) => void;
  onRemoveFood: (id: string) => void;
  onServingsChange: (id: string, delta: number) => void;
  onSetServings: (id: string, servings: number) => void;
  onSaveAsTemplate: (name: string) => void;
  onSaveMeal: () => void;
  onCloseMealModal: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  showGoalsEditor: boolean;
  macroGoals: MacroNutrients;
  goalsConfig: ParsedNutritionGoalsConfig;
  coachTarget: boolean;
  onSaveGoals: (goals: StoredNutritionGoals) => boolean;
  onCloseGoalsEditor: () => void;
}

export const NutritionSheetsHost = memo(function NutritionSheetsHost({
  showAddMeal,
  isEditing,
  selectedMealType,
  onMealTypeChange,
  selectedFoods,
  onAddFood,
  onRemoveFood,
  onServingsChange,
  onSetServings,
  onSaveAsTemplate,
  onSaveMeal,
  onCloseMealModal,
  searchQuery,
  onSearchChange,
  showGoalsEditor,
  macroGoals,
  goalsConfig,
  coachTarget,
  onSaveGoals,
  onCloseGoalsEditor,
}: NutritionSheetsHostProps) {
  const addMealMounted = useMountWhileOpen(showAddMeal);
  const goalsEditorMounted = useMountWhileOpen(showGoalsEditor);

  return (
    <>
      {addMealMounted ? (
        <Suspense fallback={null}>
          <AddMealModal
            isOpen={showAddMeal}
            isEditing={isEditing}
            selectedMealType={selectedMealType}
            onMealTypeChange={onMealTypeChange}
            selectedFoods={selectedFoods}
            onAddFood={onAddFood}
            onRemoveFood={onRemoveFood}
            onServingsChange={onServingsChange}
            onSetServings={onSetServings}
            onSaveAsTemplate={onSaveAsTemplate}
            onSave={onSaveMeal}
            onClose={onCloseMealModal}
            searchQuery={searchQuery}
            onSearchChange={onSearchChange}
          />
        </Suspense>
      ) : null}

      {goalsEditorMounted ? (
        <Suspense fallback={null}>
          <GoalsEditor
            isOpen={showGoalsEditor}
            goals={macroGoals}
            goalsConfig={goalsConfig}
            coachTarget={coachTarget}
            onSave={onSaveGoals}
            onClose={onCloseGoalsEditor}
          />
        </Suspense>
      ) : null}
    </>
  );
});
