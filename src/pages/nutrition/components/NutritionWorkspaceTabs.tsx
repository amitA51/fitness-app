import { AnimatePresence, m } from 'framer-motion';
import { BookOpen, Clock, Search } from 'lucide-react';
import type React from 'react';
import { Suspense, lazy, memo, useCallback, useMemo } from 'react';
import { useIsRTL } from '../../../hooks/useIsRTL';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { MealPreset, SavedMealTemplate } from '../../../services/nutritionService';
import type { FoodItem, MealEntry, MealType } from '../../../types';
import { arrowKeyTargetIndex } from '../../progress/components/SegmentedControl';
import { EmptyMealState, GroupedMealLog, MealLogSkeleton } from './MealLog';
import { ProteinDistributionCard } from './ProteinDistributionCard';

const FoodLibrary = lazy(() =>
  import('./FoodLibrary').then((mod) => ({ default: mod.FoodLibrary }))
);
const NutritionPresetsTab = lazy(() =>
  import('./NutritionPresetsTab').then((mod) => ({ default: mod.NutritionPresetsTab }))
);

export type MealTab = 'log' | 'library' | 'presets';

const MEAL_TABS: readonly { key: MealTab; label: string; icon: React.ReactNode }[] = [
  { key: 'log', label: 'יומן', icon: <Clock size={15} aria-hidden="true" /> },
  { key: 'library', label: 'מזון', icon: <Search size={15} aria-hidden="true" /> },
  { key: 'presets', label: 'ארוחות', icon: <BookOpen size={15} aria-hidden="true" /> },
];

interface NutritionWorkspaceTabsProps {
  activeTab: MealTab;
  onTabChange: (tab: MealTab) => void;
  isLoading: boolean;
  loadError: boolean;
  todayEntries: MealEntry[];
  proteinGoal: number;
  remainingCalories?: number;
  remainingProtein?: number;
  isToday?: boolean;
  latestWeightKg: number | null;
  hasYesterdayMeals: boolean;
  filteredFoods: FoodItem[];
  searchQuery: string;
  savedTemplates: SavedMealTemplate[];
  presets: MealPreset[];
  onOpenAddMeal: () => void;
  onDeleteEntry: (id: string) => void;
  onRepeatEntry: (id: string) => void;
  onEditEntry: (entry: MealEntry) => void;
  onSaveEntryAsTemplate: (entry: MealEntry) => void;
  onCopyYesterday: () => void;
  onLibraryAdd: (food: FoodItem) => void;
  onSearchChange: (q: string) => void;
  onSelectSavedTemplate: (tpl: SavedMealTemplate, mealType: MealType) => void;
  onDeleteSavedTemplate: (id: string) => void;
  onSelectPreset: (preset: MealPreset, mealType: MealType) => void;
}

export const NutritionWorkspaceTabs = memo(function NutritionWorkspaceTabs({
  activeTab,
  onTabChange,
  isLoading,
  loadError,
  todayEntries,
  proteinGoal,
  remainingCalories,
  remainingProtein,
  isToday = true,
  latestWeightKg,
  hasYesterdayMeals,
  filteredFoods,
  searchQuery,
  savedTemplates,
  presets,
  onOpenAddMeal,
  onDeleteEntry,
  onRepeatEntry,
  onEditEntry,
  onSaveEntryAsTemplate,
  onCopyYesterday,
  onLibraryAdd,
  onSearchChange,
  onSelectSavedTemplate,
  onDeleteSavedTemplate,
  onSelectPreset,
}: NutritionWorkspaceTabsProps) {
  const shouldReduceMotion = useReducedMotion();
  const isRTL = useIsRTL();

  const handleTabKeyDown = useCallback(
    (e: React.KeyboardEvent, idx: number) => {
      const targetIdx = arrowKeyTargetIndex(e.key, isRTL, idx, MEAL_TABS.length);
      if (targetIdx === null) return;
      e.preventDefault();
      const next = MEAL_TABS[targetIdx];
      if (!next) return;
      onTabChange(next.key);
      document.getElementById(`nutrition-tab-${next.key}`)?.focus();
    },
    [isRTL, onTabChange]
  );

  const panelTransition = useMemo(
    () => ({ duration: shouldReduceMotion ? 0 : 0.14 }),
    [shouldReduceMotion]
  );

  return (
    <>
      <div className="pt-1 pb-2">
        <div className="nut-tablist flex gap-1.5 pb-1.5" role="tablist" aria-label="תזונה">
          {MEAL_TABS.map((tab, idx) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                type="button"
                key={tab.key}
                role="tab"
                id={`nutrition-tab-${tab.key}`}
                aria-selected={isActive}
                aria-controls={`nutrition-panel-${tab.key}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => onTabChange(tab.key)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className="nut-tab focus-ring flex-1 flex items-center justify-center gap-1.5 active:scale-[0.98] motion-reduce:active:scale-100"
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <AnimatePresence mode="wait">
          {activeTab === 'log' ? (
            <m.div
              key="log"
              id="nutrition-panel-log"
              role="tabpanel"
              aria-labelledby="nutrition-tab-log"
              initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={panelTransition}
              className="space-y-4"
            >
              {isLoading ? (
                <MealLogSkeleton />
              ) : loadError ? null : todayEntries.length === 0 ? (
                <EmptyMealState
                  onAdd={onOpenAddMeal}
                  hasYesterdayMeals={hasYesterdayMeals}
                  onCopyYesterday={onCopyYesterday}
                />
              ) : (
                <GroupedMealLog
                  entries={todayEntries}
                  onDelete={onDeleteEntry}
                  onRepeat={onRepeatEntry}
                  onEdit={onEditEntry}
                  onSaveTemplate={onSaveEntryAsTemplate}
                  hasYesterdayMeals={hasYesterdayMeals}
                  onCopyYesterday={onCopyYesterday}
                />
              )}

              {!isLoading && !loadError ? (
                <ProteinDistributionCard
                  entries={todayEntries}
                  proteinGoal={proteinGoal}
                  bodyWeightKg={latestWeightKg}
                />
              ) : null}
            </m.div>
          ) : null}

          {activeTab === 'library' ? (
            <m.div
              key="library"
              id="nutrition-panel-library"
              role="tabpanel"
              aria-labelledby="nutrition-tab-library"
              initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={panelTransition}
            >
              <Suspense fallback={<MealLogSkeleton />}>
                <FoodLibrary
                  foods={filteredFoods}
                  onAddFood={onLibraryAdd}
                  searchQuery={searchQuery}
                  onSearchChange={onSearchChange}
                  isLoading={isLoading}
                />
              </Suspense>
            </m.div>
          ) : null}

          {activeTab === 'presets' ? (
            <m.div
              key="presets"
              id="nutrition-panel-presets"
              role="tabpanel"
              aria-labelledby="nutrition-tab-presets"
              initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={panelTransition}
            >
              <Suspense fallback={<MealLogSkeleton />}>
                <NutritionPresetsTab
                  savedTemplates={savedTemplates}
                  presets={presets}
                  {...(remainingCalories !== undefined ? { remainingCalories } : {})}
                  {...(remainingProtein !== undefined ? { remainingProtein } : {})}
                  isToday={isToday}
                  onSelectSavedTemplate={onSelectSavedTemplate}
                  onDeleteSavedTemplate={onDeleteSavedTemplate}
                  onSelectPreset={onSelectPreset}
                />
              </Suspense>
            </m.div>
          ) : null}
        </AnimatePresence>
      </div>
    </>
  );
});
