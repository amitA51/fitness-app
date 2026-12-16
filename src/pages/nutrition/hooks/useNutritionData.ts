import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { showToast } from '../../../components/ui/GlobalToast';
import { normalizeMealType } from '../../../constants/nutrition';
import { parseLocalDate } from '../../../services/analytics/shared';
import { getLatestWeight } from '../../../services/bodyStatsService';
import { getMySchedule, listMyAssignments } from '../../../services/coach';
import { onNutritionUpdated, onWorkoutSaved } from '../../../services/dataEvents';
import { STORES, dbGetByRange } from '../../../services/indexedDBCore';
import {
  DEFAULT_MACRO_GOALS,
  type DailyNutritionSummary,
  MEAL_TEMPLATES_UPDATED_EVENT,
  MEAL_TYPE_LABELS,
  type MealPreset,
  type ParsedNutritionGoalsConfig,
  type SavedMealTemplate,
  type StoredNutritionGoals,
  addFoodFromPreset,
  addMealEntry,
  addMealFromTemplate,
  calcMacroTotals,
  computeSuggestedRestDayMacros,
  copyDayMeals,
  createQuickMeal,
  deleteMealEntry,
  deleteMealTemplate,
  getMealEntriesByDate,
  getMealPresets,
  getSavedMealTemplates,
  getWeeklyNutritionSummary,
  readStoredNutritionGoals,
  saveMealTemplate,
  saveNutritionGoals,
  sumEntryMacros,
  updateMealEntry,
} from '../../../services/nutritionService';
import type { FoodItem, MacroNutrients, MealEntry, MealType, WorkoutSession } from '../../../types';
import { toLocalDateStr, todayStr } from '../../../utils/dateUtils';
import { triggerHapticEffect } from '../../../utils/haptics';
import { generateId } from '../../../utils/id';
import { logger } from '../../../utils/logger';
import { safeJsonParse } from '../../../utils/safeJson';
import { cacheCustomFoods, recordRecentFoods } from '../recentFoods';
import { useSearchFoods } from './useSearchFoods';

export type NutritionDayType = 'training' | 'rest';

function getPreviousDateStr(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() - 1);
  return toLocalDateStr(d);
}

function readProfileWeightFallback(): number | null {
  if (typeof window === 'undefined') return null;
  const stored = safeJsonParse<{ weight?: number }>(localStorage.getItem('user_profile'));
  return typeof stored?.weight === 'number' && Number.isFinite(stored.weight) && stored.weight > 0
    ? stored.weight
    : null;
}

export function useNutritionData() {
  const [todayEntries, setTodayEntries] = useState<MealEntry[]>([]);
  const [todayMacros, setTodayMacros] = useState<MacroNutrients>({
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
  });
  // Keep local goals and coach-assigned goals in separate state so
  // 'settings-updated' or cross-tab storage events can NEVER clobber an active
  // coach nutrition_target.
  const [localGoalsConfig, setLocalGoalsConfig] = useState<ParsedNutritionGoalsConfig>(() =>
    readStoredNutritionGoals()
  );
  const [coachGoals, setCoachGoals] = useState<MacroNutrients | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => todayStr());
  const [isToday, setIsToday] = useState(true);
  const [autoDayType, setAutoDayType] = useState<NutritionDayType>('training');
  const [dayTypeOverrides, setDayTypeOverrides] = useState<Record<string, NutritionDayType>>({});
  const [hasYesterdayMeals, setHasYesterdayMeals] = useState(false);
  const [latestWeightKg, setLatestWeightKg] = useState<number | null>(() =>
    readProfileWeightFallback()
  );
  const [savedTemplates, setSavedTemplates] = useState<SavedMealTemplate[]>(() =>
    getSavedMealTemplates()
  );
  const [waterHistory, setWaterHistory] = useState<{ date: string; total: number }[]>([]);
  const [weeklySummary, setWeeklySummary] = useState<DailyNutritionSummary[]>([]);
  const [showGoalsEditor, setShowGoalsEditor] = useState(false);
  const [showAddMeal, setShowAddMeal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<MealEntry | null>(null);
  const [selectedMealType, setSelectedMealType] = useState<MealType>('lunch');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFoods, setSelectedFoods] = useState<(FoodItem & { servings: number })[]>([]);
  const [activeTab, setActiveTab] = useState<'log' | 'library' | 'presets'>('log');
  // True only until the first day-load resolves, so the calorie/macro/journal
  // surfaces can show skeletons on initial mount instead of flashing zeros.
  const [isLoading, setIsLoading] = useState(true);
  // True when the last day-load failed — the page swaps the skeleton for an
  // explicit error + retry instead of staying stuck on a permanent skeleton.
  const [loadError, setLoadError] = useState(false);

  const loadSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const activeDate = isToday ? todayStr() : selectedDate;
  const coachTarget = coachGoals !== null;
  const cyclingEnabled = !coachTarget && localGoalsConfig.cyclingEnabled;
  const dayType: NutritionDayType = dayTypeOverrides[activeDate] ?? autoDayType;

  // Derived active macro target: coach target ALWAYS wins; otherwise apply
  // rest-day targets when macro cycling is enabled and the viewed day is a rest day.
  const macroGoals = useMemo<MacroNutrients>(() => {
    if (coachGoals) return coachGoals;
    if (localGoalsConfig.cyclingEnabled && dayType === 'rest') {
      return localGoalsConfig.restDay ?? computeSuggestedRestDayMacros(localGoalsConfig.training);
    }
    return localGoalsConfig.training;
  }, [coachGoals, localGoalsConfig, dayType]);

  // Per-day latch for the one-time "hit your calorie goal" celebration. Keyed by
  // date so it fires at most once per day, never re-firing on edit/reload: the
  // FIRST observation of a day silently latches if it already opened at/over
  // goal (a reload of an already-met day must not celebrate); only a live
  // under→over crossing within the session fires the haptic + toast.
  const goalCelebrationRef = useRef<{ date: string; seen: boolean; celebrated: boolean }>({
    date: '',
    seen: false,
    celebrated: false,
  });

  const loadData = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    try {
      const dateToUse = isToday ? todayStr() : selectedDate;
      const yesterday = getPreviousDateStr(dateToUse);
      const [entries, yesterdayEntries, summary] = await Promise.all([
        getMealEntriesByDate(dateToUse),
        getMealEntriesByDate(yesterday),
        getWeeklyNutritionSummary(),
      ]);
      if (seq !== loadSeqRef.current) return;
      setTodayEntries(entries);
      // Compute daily macros from already-loaded entries (no duplicate IDB scan).
      setTodayMacros(sumEntryMacros(entries));
      setHasYesterdayMeals(yesterdayEntries.length > 0);
      setWeeklySummary(summary);
      setLoadError(false);
    } catch (error) {
      if (seq !== loadSeqRef.current) return;
      logger.ui.error('Failed to load nutrition data', error);
      setLoadError(true);
    } finally {
      if (seq === loadSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [selectedDate, isToday]);

  const loadWaterHistory = useCallback(async () => {
    const { getWaterByDateRange } = await import('../../../services/waterService');
    const today = new Date();
    const dates: string[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      dates.push(toLocalDateStr(d));
    }
    const startDate = dates[0] ?? '';
    const endDate = dates[dates.length - 1] ?? '';
    const entries = await getWaterByDateRange(startDate, endDate);
    const byDate = new Map<string, number>();
    for (const e of entries) {
      byDate.set(e.date, (byDate.get(e.date) ?? 0) + e.amountMl);
    }
    if (!mountedRef.current) return;
    setWaterHistory(dates.map((d) => ({ date: d, total: Math.max(0, byDate.get(d) ?? 0) })));
  }, []);

  // Auto-detect whether `activeDate` is a training day (completed/active workout
  // session logged locally OR a non-skipped coach-scheduled workout on that date).
  const detectDayType = useCallback(async () => {
    const dateToUse = isToday ? todayStr() : selectedDate;
    try {
      const sessions = await dbGetByRange<WorkoutSession>(
        STORES.WORKOUT_SESSIONS,
        'date',
        dateToUse,
        dateToUse
      );
      if (!mountedRef.current) return;
      if (sessions.some((s) => s.status !== 'cancelled')) {
        setAutoDayType('training');
        return;
      }
    } catch {
      /* IndexedDB fallback — keep checking schedule */
    }
    try {
      const scheduled = await getMySchedule(dateToUse, dateToUse);
      if (!mountedRef.current) return;
      if (scheduled.some((item) => item.status !== 'skipped')) {
        setAutoDayType('training');
        return;
      }
    } catch {
      /* offline / guest */
    }
    if (!mountedRef.current) return;
    setAutoDayType('rest');
  }, [selectedDate, isToday]);

  useEffect(() => {
    void loadData();
    void loadWaterHistory();
    // Keep the 7-day chart & day log fresh on water, cloud, or cross-tab writes.
    window.addEventListener('water-updated', loadWaterHistory);
    const unsubscribeNutrition = onNutritionUpdated(() => {
      void loadData();
    });
    return () => {
      loadSeqRef.current += 1;
      window.removeEventListener('water-updated', loadWaterHistory);
      unsubscribeNutrition();
    };
  }, [loadData, loadWaterHistory]);

  useEffect(() => {
    void detectDayType();
    const unsubscribeWorkout = onWorkoutSaved(() => {
      void detectDayType();
    });
    return () => unsubscribeWorkout();
  }, [detectDayType]);

  // Load latest body weight once (and on body-weight updates) for per-meal MPS protein band.
  useEffect(() => {
    let cancelled = false;
    const loadWeight = async () => {
      try {
        const latest = await getLatestWeight();
        if (cancelled) return;
        if (latest && latest.weight > 0) {
          setLatestWeightKg(latest.weight);
          return;
        }
      } catch {
        /* degrade silently */
      }
      if (!cancelled) {
        setLatestWeightKg(readProfileWeightFallback());
      }
    };
    void loadWeight();
    const onSettings = () => {
      void loadWeight();
    };
    window.addEventListener('settings-updated', onSettings);
    return () => {
      cancelled = true;
      window.removeEventListener('settings-updated', onSettings);
    };
  }, []);

  // Keep user-saved meal templates fresh across writes & cross-tab updates.
  useEffect(() => {
    const syncTemplates = () => setSavedTemplates(getSavedMealTemplates());
    window.addEventListener(MEAL_TEMPLATES_UPDATED_EVENT, syncTemplates);
    window.addEventListener('storage', syncTemplates);
    return () => {
      window.removeEventListener(MEAL_TEMPLATES_UPDATED_EVENT, syncTemplates);
      window.removeEventListener('storage', syncTemplates);
    };
  }, []);

  // One-time daily-goal celebration. Fires only on a live under→over crossing of
  // the calorie goal for the day in view; the first observation of a day that
  // already opened at/over goal silently latches so a reload never celebrates.
  useEffect(() => {
    const goalCal = macroGoals.calories;
    if (goalCal <= 0) return; // no goal → nothing to cross.
    const reached = todayMacros.calories >= goalCal;
    const latch = goalCelebrationRef.current;

    if (latch.date !== activeDate) {
      // First observation of this day: latch as "already celebrated" when it
      // opened at/over goal, so neither this load nor a later edit re-fires.
      goalCelebrationRef.current = { date: activeDate, seen: true, celebrated: reached };
      return;
    }
    if (!reached || latch.celebrated) return;

    goalCelebrationRef.current = { ...latch, celebrated: true };
    triggerHapticEffect('success');
    showToast('הגעתם ליעד הקלורי היומי');
  }, [todayMacros.calories, macroGoals.calories, activeDate]);

  const toggleDayType = useCallback(() => {
    if (coachTarget) return;
    triggerHapticEffect('tap', 'light');
    setDayTypeOverrides((prev) => {
      const current = prev[activeDate] ?? autoDayType;
      return {
        ...prev,
        [activeDate]: current === 'training' ? 'rest' : 'training',
      };
    });
  }, [activeDate, autoDayType, coachTarget]);

  const handleSaveMeal = useCallback(async () => {
    if (selectedFoods.length === 0) return;
    const dateToUse = isToday ? todayStr() : selectedDate;
    const foodsPayload = selectedFoods.map((f) => ({ ...f, servings: f.servings }));
    // Cache AI-parsed / custom items before recording recents so they resolve
    // cleanly in "אחרונים" instead of being dropped silently.
    cacheCustomFoods(foodsPayload);

    try {
      if (editingEntry) {
        const totalMacros = calcMacroTotals(foodsPayload);
        const firstFood = foodsPayload[0]?.name ?? MEAL_TYPE_LABELS[selectedMealType];
        const nextName =
          foodsPayload.length > 1 ? `${firstFood} +${foodsPayload.length - 1}` : firstFood;
        const originalTime =
          editingEntry.meals[0]?.time ||
          new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
        const updated: MealEntry = {
          ...editingEntry,
          name: nextName,
          meals: [
            {
              id: editingEntry.meals[0]?.id ?? generateId('meal'),
              name: selectedMealType,
              foods: foodsPayload,
              time: originalTime,
              totalMacros,
            },
          ],
          totalMacros,
        };
        await updateMealEntry(updated);
        recordRecentFoods(foodsPayload.map((f) => f.id));
        triggerHapticEffect('success');
        showToast('הארוחה עודכנה');
      } else {
        // createQuickMeal sums macros via calcMacroTotals and stamps the viewed day.
        const entry = createQuickMeal(selectedMealType, foodsPayload, dateToUse);
        await addMealEntry(entry);
        recordRecentFoods(foodsPayload.map((f) => f.id));
        triggerHapticEffect('success');
        showToast('הארוחה נשמרה');
      }
      setShowAddMeal(false);
      setEditingEntry(null);
      setSelectedFoods([]);
      setSearchQuery('');
      void loadData();
    } catch (error) {
      logger.ui.error('Failed to save meal', error);
      showToast('שמירת הארוחה נכשלה', { variant: 'error' });
    }
  }, [selectedFoods, selectedMealType, selectedDate, isToday, editingEntry, loadData]);

  const handleStartEditEntry = useCallback((entry: MealEntry) => {
    const foods = entry.meals.flatMap((m) => m.foods).map((f) => ({ ...f }));
    setEditingEntry(entry);
    setSelectedMealType(normalizeMealType(entry.meals[0]?.name));
    setSelectedFoods(foods);
    setSearchQuery('');
    setShowAddMeal(true);
  }, []);

  const handleDeleteEntry = useCallback(
    async (id: string) => {
      // Snapshot the full entry before deleting so the undo action can re-insert
      // it. The journal passes only the id, so we look it up in the loaded day.
      const removed = todayEntries.find((e) => e.id === id);
      try {
        await deleteMealEntry(id);
      } catch (error) {
        logger.ui.error('Failed to delete meal entry', error);
        showToast('מחיקת הארוחה נכשלה', { variant: 'error' });
        return;
      }
      triggerHapticEffect('tap', 'light');
      void loadData();
      if (!removed) return;
      // addMealEntry strips id/createdAt and re-stamps fresh ones, so undo
      // re-creates the entry with identical data (date, name, meals, macros).
      const { id: _id, createdAt: _createdAt, ...fields } = removed;
      showToast('הארוחה נמחקה', {
        duration: 5000,
        action: {
          label: 'ביטול',
          onClick: () => {
            void (async () => {
              try {
                await addMealEntry(fields);
                void loadData();
              } catch (error) {
                logger.ui.error('Failed to undo meal delete', error);
                showToast('שחזור הארוחה נכשל', { variant: 'error' });
              }
            })();
          },
        },
      });
    },
    [loadData, todayEntries]
  );

  const handleRepeatEntry = useCallback(
    async (id: string) => {
      // Re-log a saved entry onto the day being viewed.
      const entry = todayEntries.find((e) => e.id === id);
      if (!entry) return;
      const dateToUse = isToday ? todayStr() : selectedDate;
      const { id: _id, createdAt: _createdAt, ...fields } = entry;
      try {
        await addMealEntry({ ...fields, date: dateToUse });
        triggerHapticEffect('success', 'light');
        showToast('הארוחה נרשמה שוב');
        void loadData();
      } catch (error) {
        logger.ui.error('Failed to repeat meal entry', error);
        showToast('רישום הארוחה נכשל', { variant: 'error' });
      }
    },
    [todayEntries, selectedDate, isToday, loadData]
  );

  const handleCopyYesterday = useCallback(async () => {
    const dateToUse = isToday ? todayStr() : selectedDate;
    const yesterday = getPreviousDateStr(dateToUse);
    try {
      const copied = await copyDayMeals(yesterday, dateToUse);
      if (copied.length === 0) {
        showToast('לא נמצאו ארוחות מאתמול', { variant: 'info' });
        return;
      }
      triggerHapticEffect('success');
      showToast(
        copied.length === 1 ? 'הארוחה מאתמול הועתקה' : `${copied.length} ארוחות הועתקו מאתמול`
      );
      void loadData();
    } catch (error) {
      logger.ui.error('Failed to copy meals from yesterday', error);
      showToast('העתקת הארוחות נכשלה', { variant: 'error' });
    }
  }, [isToday, selectedDate, loadData]);

  const handleQuickPreset = useCallback(
    async (preset: MealPreset, mealType: MealType) => {
      const dateToUse = isToday ? todayStr() : selectedDate;
      try {
        const entry = await addFoodFromPreset(preset.id, mealType, dateToUse);
        if (!entry) {
          showToast('הוספת הארוחה נכשלה', { variant: 'error' });
          return;
        }
        triggerHapticEffect('success', 'light');
        showToast('הארוחה נשמרה');
        void loadData();
      } catch (error) {
        logger.ui.error('Failed to add meal from preset', error);
        showToast('הוספת הארוחה נכשלה', { variant: 'error' });
      }
    },
    [selectedDate, isToday, loadData]
  );

  const handleSaveMealTemplate = useCallback(
    (name: string, mealType: MealType, foods: FoodItem[]) => {
      if (foods.length === 0) return;
      saveMealTemplate({ name, defaultMealType: mealType, foods });
      setSavedTemplates(getSavedMealTemplates());
      triggerHapticEffect('success', 'light');
      showToast('התבנית נשמרה');
    },
    []
  );

  const handleSaveEntryAsTemplate = useCallback(
    (entry: MealEntry) => {
      const foods = entry.meals.flatMap((m) => m.foods);
      if (foods.length === 0) {
        showToast('אי אפשר לשמור ארוחה ללא פריטי מזון כתבנית', { variant: 'info' });
        return;
      }
      handleSaveMealTemplate(entry.name, normalizeMealType(entry.meals[0]?.name), foods);
    },
    [handleSaveMealTemplate]
  );

  const handleDeleteMealTemplate = useCallback((id: string) => {
    deleteMealTemplate(id);
    setSavedTemplates(getSavedMealTemplates());
    triggerHapticEffect('tap', 'light');
    showToast('התבנית נמחקה');
  }, []);

  const handleQuickSavedTemplate = useCallback(
    async (template: SavedMealTemplate, mealType: MealType) => {
      const dateToUse = isToday ? todayStr() : selectedDate;
      try {
        await addMealFromTemplate(template, mealType, dateToUse);
        cacheCustomFoods(template.foods);
        recordRecentFoods(template.foods.map((f) => f.id));
        triggerHapticEffect('success', 'light');
        showToast('הארוחה נשמרה');
        void loadData();
      } catch (error) {
        logger.ui.error('Failed to add meal from saved template', error);
        showToast('הוספת הארוחה נכשלה', { variant: 'error' });
      }
    },
    [selectedDate, isToday, loadData]
  );

  const goBack = useCallback(() => {
    // parseLocalDate, not new Date('YYYY-MM-DD'): the latter parses as UTC
    // midnight and shifts the calendar day for users ahead of UTC (Israel).
    const d = parseLocalDate(selectedDate);
    d.setDate(d.getDate() - 1);
    setSelectedDate(toLocalDateStr(d));
    setIsToday(false);
  }, [selectedDate]);

  const goForward = useCallback(() => {
    const d = parseLocalDate(selectedDate);
    d.setDate(d.getDate() + 1);
    const today = todayStr();
    const newDate = toLocalDateStr(d);
    if (newDate >= today) {
      setSelectedDate(today);
      setIsToday(true);
    } else {
      setSelectedDate(newDate);
    }
  }, [selectedDate]);

  const goToToday = useCallback(() => {
    setSelectedDate(todayStr());
    setIsToday(true);
  }, []);

  const handleAddFood = useCallback((food: FoodItem) => {
    // Tactile confirmation the tap registered (the selected list can be
    // off-screen above the results) — matches WaterTracker's add feedback.
    triggerHapticEffect('tap', 'light');
    setSelectedFoods((prev) => {
      const existing = prev.find((f) => f.id === food.id);
      if (existing) {
        return prev.map((f) =>
          f.id === food.id ? { ...f, servings: Math.round((f.servings + 1) * 100) / 100 } : f
        );
      }
      return [...prev, { ...food, servings: food.servings > 0 ? food.servings : 1 }];
    });
  }, []);

  const handleRemoveFood = useCallback((foodId: string) => {
    setSelectedFoods((prev) => prev.filter((f) => f.id !== foodId));
  }, []);

  const handleServingsChange = useCallback((foodId: string, delta: number) => {
    setSelectedFoods((prev) =>
      prev.map((f) => {
        if (f.id !== foodId) return f;
        const next = Math.round((f.servings + delta) * 100) / 100;
        return { ...f, servings: Math.max(0.1, next) };
      })
    );
  }, []);

  const handleSetServings = useCallback((foodId: string, servings: number) => {
    if (!Number.isFinite(servings)) return;
    const clamped = Math.min(99, Math.max(0.1, Math.round(servings * 100) / 100));
    setSelectedFoods((prev) =>
      prev.map((f) => (f.id === foodId ? { ...f, servings: clamped } : f))
    );
  }, []);

  const handleCloseModal = useCallback(() => {
    setShowAddMeal(false);
    setEditingEntry(null);
    setSelectedFoods([]);
    setSearchQuery('');
  }, []);

  // Persist edited goals to the SAME key + event Settings uses. When a coach
  // target is active we refuse the write (the editor disables the form and
  // explains why) so a silent localStorage write can't be clobbered on reload.
  const handleSaveGoals = useCallback(
    (goals: StoredNutritionGoals): boolean => {
      if (coachTarget) return false;
      saveNutritionGoals(goals);
      setLocalGoalsConfig(readStoredNutritionGoals());
      setShowGoalsEditor(false);
      return true;
    },
    [coachTarget]
  );

  // Read the user's saved macro goals from Settings into localGoalsConfig ONLY.
  // Never mutates coachGoals, so 'settings-updated' can never clobber coach targets.
  useEffect(() => {
    const apply = () => {
      setLocalGoalsConfig(readStoredNutritionGoals());
    };
    window.addEventListener('storage', apply);
    window.addEventListener('settings-updated', apply);
    return () => {
      window.removeEventListener('storage', apply);
      window.removeEventListener('settings-updated', apply);
    };
  }, []);

  // Fetch active coach-assigned nutrition target into its own dedicated state.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const assignments = await listMyAssignments();
        let target: (typeof assignments)[number] | undefined;
        let targetStamp = '';
        for (const a of assignments) {
          if (a.kind !== 'nutrition_target' || a.status !== 'active') continue;
          const stamp = a.updatedAt ?? a.createdAt ?? '';
          if (!target || stamp.localeCompare(targetStamp) > 0) {
            target = a;
            targetStamp = stamp;
          }
        }
        if (cancelled) return;
        if (!target) {
          setCoachGoals(null);
          return;
        }
        const p = target.payload;
        const cal = typeof p.calories === 'number' && p.calories > 0 ? p.calories : 0;
        if (!cal) {
          setCoachGoals(null);
          return;
        }
        const localFallback = readStoredNutritionGoals().training;
        const pickTarget = (v: unknown, fallback: number) =>
          typeof v === 'number' && v > 0 ? v : fallback;
        setCoachGoals({
          calories: cal,
          protein: pickTarget(p.protein, localFallback.protein || DEFAULT_MACRO_GOALS.protein),
          carbs: pickTarget(p.carbs, localFallback.carbs || DEFAULT_MACRO_GOALS.carbs),
          fat: pickTarget(p.fat, localFallback.fat || DEFAULT_MACRO_GOALS.fat),
        });
      } catch {
        /* degrade silently for offline/guest */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredFoods = useSearchFoods(searchQuery);
  const presets = useMemo(() => getMealPresets(), []);

  const proteinPct =
    macroGoals.protein > 0
      ? Math.min(Math.round((todayMacros.protein / macroGoals.protein) * 100), 100)
      : 0;
  const carbsPct =
    macroGoals.carbs > 0
      ? Math.min(Math.round((todayMacros.carbs / macroGoals.carbs) * 100), 100)
      : 0;
  const fatPct =
    macroGoals.fat > 0 ? Math.min(Math.round((todayMacros.fat / macroGoals.fat) * 100), 100) : 0;

  return {
    todayEntries,
    todayMacros,
    macroGoals,
    localGoalsConfig,
    coachTarget,
    cyclingEnabled,
    dayType,
    toggleDayType,
    hasYesterdayMeals,
    latestWeightKg,
    savedTemplates,
    editingEntry,
    isLoading,
    loadError,
    retryLoad: loadData,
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
  };
}
