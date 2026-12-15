import { m } from 'framer-motion';
import { CloudOff, Plus } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { CoachMark } from '../components/guidance/CoachMark';
import { Stagger, StaggerItem } from '../components/motion/Stagger';
import { WaterTracker } from '../components/nutrition/WaterTracker';
import { Card } from '../components/ui/Card';
import PageHeader from '../components/ui/PageHeader';
import { SkeletonBox } from '../components/ui/SkeletonLoader';
import { useReducedMotion } from '../hooks/useReducedMotion';
import type { MealPreset, SavedMealTemplate } from '../services/nutritionService';
import type { MealType } from '../types';
import { AddMealModal } from './nutrition/components/AddMealModal';
import { CalorieHero } from './nutrition/components/CalorieHero';
import { DailyPacingBanner } from './nutrition/components/DailyPacingBanner';
import { DateNavigator } from './nutrition/components/DateNavigator';
import { GoalsEditor } from './nutrition/components/GoalsEditor';
import { NutritionTrendChart } from './nutrition/components/NutritionTrendChart';
import { NutritionWorkspaceTabs } from './nutrition/components/NutritionWorkspaceTabs';
import { ProteinGoalCard } from './nutrition/components/ProteinGoalCard';
import { WaterHistoryChart } from './nutrition/components/WaterHistoryChart';
import { useNutritionData } from './nutrition/hooks/useNutritionData';
import './nutrition/nutrition.css';
import { AdvancedSection } from './progress/components/SectionCard';

export default function NutritionPage() {
  const shouldReduceMotion = useReducedMotion();
  const {
    todayEntries,
    todayMacros,
    macroGoals,
    localGoalsConfig,
    coachTarget,
    dayType,
    toggleDayType,
    hasYesterdayMeals,
    latestWeightKg,
    savedTemplates,
    editingEntry,
    isLoading,
    loadError,
    retryLoad,
    selectedDate,
    isToday,
    waterHistory,
    weeklySummary,
    showGoalsEditor,
    setShowGoalsEditor,
    handleSaveGoals,
    showAddMeal,
    setShowAddMeal,
    selectedMealType,
    setSelectedMealType,
    searchQuery,
    setSearchQuery,
    selectedFoods,
    activeTab,
    setActiveTab,
    filteredFoods,
    presets,
    proteinPct,
    carbsPct,
    fatPct,
    handleSaveMeal,
    handleStartEditEntry,
    handleDeleteEntry,
    handleRepeatEntry,
    handleCopyYesterday,
    handleQuickPreset,
    handleSaveMealTemplate,
    handleSaveEntryAsTemplate,
    handleDeleteMealTemplate,
    handleQuickSavedTemplate,
    goBack,
    goForward,
    goToToday,
    handleAddFood,
    handleRemoveFood,
    handleServingsChange,
    handleSetServings,
    handleCloseModal,
  } = useNutritionData();

  const handleOpenAddMeal = useCallback(() => setShowAddMeal(true), [setShowAddMeal]);
  const handleOpenGoalsEditor = useCallback(() => setShowGoalsEditor(true), [setShowGoalsEditor]);
  const handleCloseGoalsEditor = useCallback(() => setShowGoalsEditor(false), [setShowGoalsEditor]);

  // Adding from the "מזון" library tab stages the food AND opens the meal sheet.
  const handleLibraryAdd = useCallback<typeof handleAddFood>(
    (food) => {
      handleAddFood(food);
      setShowAddMeal(true);
    },
    [handleAddFood, setShowAddMeal]
  );

  const handleSaveBasketAsTemplate = useCallback(
    (name: string) => {
      handleSaveMealTemplate(name, selectedMealType, selectedFoods);
    },
    [handleSaveMealTemplate, selectedMealType, selectedFoods]
  );

  const handleSelectSavedTemplate = useCallback(
    (tpl: SavedMealTemplate, mealType: MealType) => {
      void handleQuickSavedTemplate(tpl, mealType);
    },
    [handleQuickSavedTemplate]
  );

  const handleSelectPreset = useCallback(
    (preset: MealPreset, mealType: MealType) => {
      void handleQuickPreset(preset, mealType);
    },
    [handleQuickPreset]
  );

  const headerEyebrow = useMemo(
    () => (
      <>
        <span dir="ltr" className="kinetic-number nut-eyebrow-num">
          {Math.round(todayMacros.calories || 0)}/{macroGoals.calories}
        </span>{' '}
        קק״ל
      </>
    ),
    [todayMacros.calories, macroGoals.calories]
  );

  return (
    <div className="nut-page" dir="rtl">
      <PageHeader title="תזונה" eyebrow={headerEyebrow} />

      <div className="page-shell page-shell--wide page-stack nut-page-shell">
        <DateNavigator
          isToday={isToday}
          selectedDate={selectedDate}
          goBack={goBack}
          goForward={goForward}
          onGoToToday={goToToday}
          onEditGoals={handleOpenGoalsEditor}
        />

        <div>
          <CoachMark hintKey="hintNutrition">
            לחצו &quot;הוספת ארוחה&quot;, רשמו מה אכלתם או תארו את הארוחה ב-AI. המים והקלוריות
            מתעדכנים מיד.
          </CoachMark>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-y-5 lg:gap-6 lg:items-start">
          {/* Summary & hydration column */}
          <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-4 min-w-0">
            {isLoading ? (
              <output className="block" aria-busy="true" aria-label="טוען נתוני תזונה">
                <SkeletonBox height={150} borderRadius="lg" className="mb-3" />
                <div className="grid grid-cols-3 gap-2">
                  <SkeletonBox height={96} />
                  <SkeletonBox height={96} />
                  <SkeletonBox height={96} />
                </div>
              </output>
            ) : loadError ? (
              <Card variant="elevated" asymmetric role="alert" style={{ padding: 16 }}>
                <div className="flex flex-col items-center py-8 text-center gap-3">
                  <CloudOff size={28} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
                  <p style={{ fontSize: 14, color: 'var(--fs-muted)', margin: 0 }}>
                    טעינת נתוני התזונה נכשלה
                  </p>
                  <button
                    type="button"
                    onClick={() => void retryLoad()}
                    className="btn-primary focus-ring"
                    style={{ minHeight: 44 }}
                  >
                    נסו שוב
                  </button>
                </div>
              </Card>
            ) : (
              <Stagger>
                <StaggerItem>
                  <CalorieHero
                    calories={todayMacros.calories}
                    goal={macroGoals.calories}
                    coachTarget={coachTarget}
                    isToday={isToday}
                    onEditGoals={handleOpenGoalsEditor}
                    cyclingEnabled={localGoalsConfig.cyclingEnabled}
                    dayType={dayType}
                    onToggleDayType={toggleDayType}
                    todayMacros={todayMacros}
                    macroGoals={macroGoals}
                    proteinPct={proteinPct}
                    carbsPct={carbsPct}
                    fatPct={fatPct}
                  />
                </StaggerItem>

                <StaggerItem className="mt-3">
                  <DailyPacingBanner
                    calories={todayMacros.calories}
                    calorieGoal={macroGoals.calories}
                    isToday={isToday}
                  />
                </StaggerItem>
              </Stagger>
            )}

            <div className="grid grid-cols-2 gap-3">
              <WaterTracker selectedDate={selectedDate} isToday={isToday} />
              <ProteinGoalCard
                protein={todayMacros.protein}
                proteinGoal={macroGoals.protein}
                proteinPct={proteinPct}
                isToday={isToday}
              />
            </div>

            <button
              type="button"
              onClick={handleOpenAddMeal}
              className="nut-desktop-cta hidden lg:flex items-center justify-center gap-2 focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
            >
              <Plus size={18} strokeWidth={2.5} aria-hidden="true" />
              הוספת ארוחה
            </button>
          </div>

          {/* Journal, food library, presets & 7-day trends workspace */}
          <div className="lg:col-span-7 space-y-4 min-w-0">
            <NutritionWorkspaceTabs
              activeTab={activeTab}
              onTabChange={setActiveTab}
              isLoading={isLoading}
              loadError={loadError}
              todayEntries={todayEntries}
              proteinGoal={macroGoals.protein}
              latestWeightKg={latestWeightKg}
              hasYesterdayMeals={hasYesterdayMeals}
              filteredFoods={filteredFoods}
              searchQuery={searchQuery}
              savedTemplates={savedTemplates}
              presets={presets}
              onOpenAddMeal={handleOpenAddMeal}
              onDeleteEntry={handleDeleteEntry}
              onRepeatEntry={handleRepeatEntry}
              onEditEntry={handleStartEditEntry}
              onSaveEntryAsTemplate={handleSaveEntryAsTemplate}
              onCopyYesterday={handleCopyYesterday}
              onLibraryAdd={handleLibraryAdd}
              onSearchChange={setSearchQuery}
              onSelectSavedTemplate={handleSelectSavedTemplate}
              onDeleteSavedTemplate={handleDeleteMealTemplate}
              onSelectPreset={handleSelectPreset}
            />

            <AdvancedSection id="nutrition-history" label="7 הימים האחרונים">
              <NutritionTrendChart summary={weeklySummary} calorieGoal={macroGoals.calories} />
              <WaterHistoryChart waterHistory={waterHistory} />
            </AdvancedSection>
          </div>
        </div>

        {/* Mobile FAB */}
        <m.button
          type="button"
          onClick={handleOpenAddMeal}
          className="nut-fab fixed bottom-24 z-40 flex lg:hidden items-center justify-center rounded-full focus-ring"
          whileTap={shouldReduceMotion ? undefined : { scale: 0.92 }}
          whileHover={shouldReduceMotion ? undefined : { scale: 1.06 }}
          aria-label="הוספת ארוחה"
        >
          <Plus size={24} strokeWidth={2.5} aria-hidden="true" />
        </m.button>

        <AddMealModal
          isOpen={showAddMeal}
          isEditing={editingEntry !== null}
          selectedMealType={selectedMealType}
          onMealTypeChange={setSelectedMealType}
          selectedFoods={selectedFoods}
          onAddFood={handleAddFood}
          onRemoveFood={handleRemoveFood}
          onServingsChange={handleServingsChange}
          onSetServings={handleSetServings}
          onSaveAsTemplate={handleSaveBasketAsTemplate}
          onSave={handleSaveMeal}
          onClose={handleCloseModal}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        <GoalsEditor
          isOpen={showGoalsEditor}
          goals={macroGoals}
          goalsConfig={localGoalsConfig}
          coachTarget={coachTarget}
          onSave={handleSaveGoals}
          onClose={handleCloseGoalsEditor}
        />
      </div>
    </div>
  );
}
