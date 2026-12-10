import { AnimatePresence, m } from 'framer-motion';
import {
  AlertCircle,
  BookOpen,
  Check,
  Clock,
  CloudOff,
  Plus,
  Search,
  Utensils,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useMemo } from 'react';
import { BentoCurveVisual, BentoMetricCard, InsightBanner } from '../components/atmospheric';
import { CoachMark } from '../components/guidance/CoachMark';
import { Stagger, StaggerItem } from '../components/motion/Stagger';
import { WaterTracker } from '../components/nutrition/WaterTracker';
import { Card } from '../components/ui/Card';
import PageHeader from '../components/ui/PageHeader';
import { SkeletonBox } from '../components/ui/SkeletonLoader';
import { useIsRTL } from '../hooks/useIsRTL';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { formatThousands } from '../utils/formatThousands';
import { AddMealModal } from './nutrition/components/AddMealModal';
import { CalorieHero } from './nutrition/components/CalorieHero';
import { DateNavigator } from './nutrition/components/DateNavigator';
import { FoodLibrary } from './nutrition/components/FoodLibrary';
import { GoalsEditor } from './nutrition/components/GoalsEditor';
import { EmptyMealState, GroupedMealLog, MealLogSkeleton } from './nutrition/components/MealLog';
import { MealPresetCard, SavedMealTemplateCard } from './nutrition/components/MealPresetCard';
import { NutritionTrendChart } from './nutrition/components/NutritionTrendChart';
import { ProteinDistributionCard } from './nutrition/components/ProteinDistributionCard';
import { WaterHistoryChart } from './nutrition/components/WaterHistoryChart';
import { useNutritionData } from './nutrition/hooks/useNutritionData';
import { AdvancedSection } from './progress/components/SectionCard';
import { arrowKeyTargetIndex } from './progress/components/SegmentedControl';

type MealTab = 'log' | 'library' | 'presets';

export default function NutritionPage() {
  const shouldReduceMotion = useReducedMotion();
  const isRTL = useIsRTL();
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
    handleAddFood,
    handleRemoveFood,
    handleServingsChange,
    handleSetServings,
    handleCloseModal,
  } = useNutritionData();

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

  const TABS = useMemo<{ key: MealTab; label: string; icon: React.ReactNode }[]>(
    () => [
      { key: 'log', label: 'יומן', icon: <Clock size={15} aria-hidden="true" /> },
      { key: 'library', label: 'מזון', icon: <Search size={15} aria-hidden="true" /> },
      { key: 'presets', label: 'ארוחות', icon: <BookOpen size={15} aria-hidden="true" /> },
    ],
    []
  );

  // Roving-tabindex arrow stepping delegated to the shared SegmentedControl helper.
  const handleTabKeyDown = useCallback(
    (e: React.KeyboardEvent, idx: number) => {
      const targetIdx = arrowKeyTargetIndex(e.key, isRTL, idx, TABS.length);
      if (targetIdx === null) return;
      e.preventDefault();
      const next = TABS[targetIdx];
      if (!next) return;
      setActiveTab(next.key);
      document.getElementById(`nutrition-tab-${next.key}`)?.focus();
    },
    [isRTL, TABS, setActiveTab]
  );

  const panelTransition = { duration: shouldReduceMotion ? 0 : 0.14 };

  return (
    <div style={{ background: 'var(--fs-bg)' }} dir="rtl">
      {/* Header */}
      <PageHeader
        title="תזונה"
        eyebrow={
          <>
            <span
              dir="ltr"
              className="kinetic-number"
              style={{ fontVariantNumeric: 'tabular-nums' }}
            >
              {Math.round(todayMacros.calories || 0)}/{macroGoals.calories}
            </span>{' '}
            קק״ל
          </>
        }
      />

      <div className="page-shell page-shell--wide page-stack" style={{ paddingTop: 8 }}>
        {/* Day axis — scopes every number below it */}
        <DateNavigator
          isToday={isToday}
          selectedDate={selectedDate}
          goBack={goBack}
          goForward={goForward}
          onEditGoals={() => setShowGoalsEditor(true)}
        />

        {/* First-visit hint at the top of the nutrition body */}
        <div>
          <CoachMark hintKey="hintNutrition">
            לחצו &quot;הוספת ארוחה&quot; — רשמו מה אכלתם או תארו את הארוחה ב-AI. המים והקלוריות
            מתעדכנים מיד.
          </CoachMark>
        </div>

        {/* Responsive 2-column desktop split */}
        <div className="lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start space-y-5 lg:space-y-0">
          {/* Summary & hydration column */}
          <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-4 min-w-0">
            {isLoading ? (
              <div role="status" aria-busy="true" aria-label="טוען נתוני תזונה">
                <SkeletonBox height={150} borderRadius="lg" className="mb-3" />
                <div className="grid grid-cols-3 gap-2">
                  <SkeletonBox height={96} />
                  <SkeletonBox height={96} />
                  <SkeletonBox height={96} />
                </div>
              </div>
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
                    onEditGoals={() => setShowGoalsEditor(true)}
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

                {/* Sleek daily pacing coach insight banner */}
                <StaggerItem className="mt-3">
                  {(() => {
                    const consumed = Math.round(todayMacros.calories || 0);
                    const remaining = macroGoals.calories - consumed;
                    const isOver = remaining < 0;
                    if (consumed === 0) {
                      return (
                        <InsightBanner
                          tone="nutrition"
                          icon={<Utensils size={17} strokeWidth={2.2} />}
                          title={isToday ? 'מוכנים ליום תזונה מדויק' : 'לא נרשמו ארוחות ביום זה'}
                          subtitle="הוסיפו ארוחה ראשונה כדי לעקוב אחרי הקלוריות והחלבון."
                        />
                      );
                    }
                    if (isOver) {
                      return (
                        <InsightBanner
                          tone="strength"
                          icon={<AlertCircle size={18} strokeWidth={2.2} />}
                          title={
                            <>
                              חריגה של{' '}
                              <span dir="ltr" className="kinetic-number">
                                {formatThousands(Math.abs(remaining))}
                              </span>{' '}
                              קק״ל
                            </>
                          }
                          subtitle="עברתם את היעד — אפשר לאזן בארוחה הבאה או מחר."
                        />
                      );
                    }
                    return (
                      <InsightBanner
                        tone="nutrition"
                        icon={<Check size={18} strokeWidth={2.5} />}
                        title={isToday ? 'במסלול היום' : 'במסגרת היעד'}
                        subtitle={
                          remaining <= 150
                            ? 'כמעט בדיוק על היעד היומי שלכם.'
                            : `נותרו כ-${formatThousands(remaining)} קק״ל להמשך היום לשמירה על היעד.`
                        }
                      />
                    );
                  })()}
                </StaggerItem>
              </Stagger>
            )}

            {/* 2-Column Atmospheric Bento Pair: Water Liquid Wave + Protein Goal Curve */}
            <div className="grid grid-cols-2 gap-3">
              <WaterTracker selectedDate={selectedDate} isToday={isToday} />

              {(() => {
                const proteinCur = Math.round(todayMacros.protein || 0);
                const proteinGoal = Math.round(macroGoals.protein || 0);
                const proteinLeft = Math.max(0, proteinGoal - proteinCur);
                const statusBadge = proteinPct >= 95 ? 'הושג' : proteinPct >= 55 ? 'בדרך' : 'נמוך';

                return (
                  <BentoMetricCard
                    tone="amber"
                    label="חלבון"
                    topEnd={
                      <span className="atmo-pill" style={{ padding: '3px 9px', fontSize: 11 }}>
                        {statusBadge}
                      </span>
                    }
                    value={proteinCur}
                    unit="ג׳"
                    visual={<BentoCurveVisual percent={proteinPct} />}
                    footer={
                      proteinLeft === 0 ? (
                        'יעד החלבון הושג!'
                      ) : (
                        <>
                          נותרו{' '}
                          <span dir="ltr" className="kinetic-number">
                            {proteinLeft}
                          </span>{' '}
                          ג׳ {isToday ? 'היום' : ''}
                        </>
                      )
                    }
                    ariaLabel={`חלבון: ${proteinCur} מתוך ${proteinGoal} גרם`}
                  />
                );
              })()}
            </div>

            {/* Desktop primary CTA — replaces the floating mobile FAB on wide screens */}
            <button
              type="button"
              onClick={() => setShowAddMeal(true)}
              className="hidden lg:flex w-full items-center justify-center gap-2 focus-ring active:scale-[0.98]"
              style={{
                minHeight: 48,
                padding: '12px 20px',
                borderRadius: 'var(--radius-full)',
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
                border: 'none',
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 15,
                cursor: 'pointer',
              }}
            >
              <Plus size={18} strokeWidth={2.5} aria-hidden="true" />
              הוספת ארוחה
            </button>
          </div>

          {/* Journal, food library, presets & 7-day trends workspace */}
          <div className="lg:col-span-7 space-y-4 min-w-0">
            {/* Tokenized Tab Bar (adapts cleanly to Light, Obsidian Dark & High-Contrast) */}
            <div className="pt-1 pb-2">
              <div
                className="flex gap-1.5 pb-1.5"
                style={{ borderBottom: '2px solid var(--fs-edge)' }}
                role="tablist"
                aria-label="תזונה"
              >
                {TABS.map((tab, idx) => {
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
                      onClick={() => setActiveTab(tab.key)}
                      onKeyDown={(e) => handleTabKeyDown(e, idx)}
                      className="focus-ring flex-1 flex items-center justify-center gap-1.5 active:scale-[0.98]"
                      style={{
                        minHeight: 44,
                        padding: '8px 14px',
                        borderRadius: 'var(--radius-lg)',
                        border: 'none',
                        cursor: 'pointer',
                        fontFamily: 'var(--font-body)',
                        fontSize: 13.5,
                        fontWeight: 600,
                        backgroundColor: isActive ? 'var(--nav-pill-bg)' : 'transparent',
                        color: isActive ? 'var(--nav-pill-text)' : 'var(--fs-muted)',
                        transition: 'background-color 150ms ease, color 150ms ease',
                      }}
                    >
                      {tab.icon}
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tab Content — mode="wait" prevents vertical stacking jumps during transitions */}
            <div>
              <AnimatePresence mode="wait">
                {activeTab === 'log' && (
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
                        onAdd={() => setShowAddMeal(true)}
                        hasYesterdayMeals={hasYesterdayMeals}
                        onCopyYesterday={handleCopyYesterday}
                      />
                    ) : (
                      <GroupedMealLog
                        entries={todayEntries}
                        onDelete={handleDeleteEntry}
                        onRepeat={handleRepeatEntry}
                        onEdit={handleStartEditEntry}
                        onSaveTemplate={handleSaveEntryAsTemplate}
                        hasYesterdayMeals={hasYesterdayMeals}
                        onCopyYesterday={handleCopyYesterday}
                      />
                    )}

                    {!isLoading && !loadError && (
                      <ProteinDistributionCard
                        entries={todayEntries}
                        proteinGoal={macroGoals.protein}
                        bodyWeightKg={latestWeightKg}
                      />
                    )}
                  </m.div>
                )}

                {activeTab === 'library' && (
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
                    <FoodLibrary
                      foods={filteredFoods}
                      onAddFood={handleLibraryAdd}
                      searchQuery={searchQuery}
                      onSearchChange={setSearchQuery}
                      isLoading={isLoading}
                    />
                  </m.div>
                )}

                {activeTab === 'presets' && (
                  <m.div
                    key="presets"
                    id="nutrition-panel-presets"
                    role="tabpanel"
                    aria-labelledby="nutrition-tab-presets"
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                    transition={panelTransition}
                    className="space-y-4"
                  >
                    {savedTemplates.length > 0 && (
                      <section className="space-y-3" aria-label="התבניות השמורות שלכם">
                        <h3
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            fontWeight: 700,
                            color: 'var(--fs-muted)',
                            margin: 0,
                          }}
                        >
                          התבניות שלכם
                        </h3>
                        {savedTemplates.map((tpl) => (
                          <SavedMealTemplateCard
                            key={tpl.id}
                            template={tpl}
                            onSelect={(m) => void handleQuickSavedTemplate(tpl, m)}
                            onDelete={handleDeleteMealTemplate}
                          />
                        ))}
                      </section>
                    )}

                    <section className="space-y-3" aria-label="ארוחות מוכנות">
                      {savedTemplates.length > 0 && (
                        <h3
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            fontWeight: 700,
                            color: 'var(--fs-muted)',
                            margin: 0,
                          }}
                        >
                          ארוחות מוכנות
                        </h3>
                      )}
                      {presets.map((preset) => (
                        <MealPresetCard
                          key={preset.id}
                          preset={preset}
                          onSelect={(m) => void handleQuickPreset(preset, m)}
                        />
                      ))}
                    </section>
                  </m.div>
                )}
              </AnimatePresence>
            </div>

            {/* 7-day history disclosure */}
            <AdvancedSection id="nutrition-history" label="7 הימים האחרונים">
              <NutritionTrendChart summary={weeklySummary} calorieGoal={macroGoals.calories} />
              <WaterHistoryChart waterHistory={waterHistory} />
            </AdvancedSection>
          </div>
        </div>

        {/* Mobile FAB (hidden on desktop where the inline CTA takes over) */}
        <m.button
          type="button"
          onClick={() => setShowAddMeal(true)}
          className="fixed bottom-24 z-40 flex lg:hidden items-center justify-center rounded-full focus-ring"
          style={{
            width: '56px',
            height: '56px',
            background: 'var(--fs-accent)',
            color: 'var(--color-ink-on-accent)',
            border: 'none',
            boxShadow: 'var(--shadow-glow-accent)',
            insetInlineEnd: '20px',
            cursor: 'pointer',
          }}
          whileTap={shouldReduceMotion ? undefined : { scale: 0.92 }}
          whileHover={shouldReduceMotion ? undefined : { scale: 1.06 }}
          aria-label="הוספת ארוחה"
        >
          <Plus size={24} strokeWidth={2.5} aria-hidden="true" />
        </m.button>

        {/* Add / Edit Meal Modal */}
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

        {/* Goals Editor — daily control point, writes the shared nutrition_goals key */}
        <GoalsEditor
          isOpen={showGoalsEditor}
          goals={macroGoals}
          goalsConfig={localGoalsConfig}
          coachTarget={coachTarget}
          onSave={handleSaveGoals}
          onClose={() => setShowGoalsEditor(false)}
        />
      </div>
    </div>
  );
}
