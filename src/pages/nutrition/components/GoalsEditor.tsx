import { Droplets, GlassWater, Lock, Zap } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useReducer } from 'react';
import { showToast } from '../../../components/ui/GlobalToast';
import { Sheet } from '../../../components/ui/Sheet';
import { useIsRTL } from '../../../hooks/useIsRTL';
import {
  type ParsedNutritionGoalsConfig,
  type StoredNutritionGoals,
  computeSuggestedRestDayMacros,
  readStoredNutritionGoals,
} from '../../../services/nutritionService';
import { getWaterSettings, saveWaterSettings } from '../../../services/waterService';
import type { MacroNutrients } from '../../../types';
import '../nutrition.css';
import { CalorieFloorNote, GoalNumberField } from './goals/GoalNumberField';
import { MacroCyclingSection } from './goals/MacroCyclingSection';
import {
  MACRO_FIELDS,
  type MacroFieldKey,
  computeCalorieFloorFromStored,
  computeProfileMacrosFromStored,
  missingProfileFields,
} from './goals/goalsUtils';

interface GoalsEditorProps {
  /** Whether the editor sheet is open. */
  isOpen: boolean;
  goals: MacroNutrients;
  /** Optional stored cycling config (training-day base + rest-day targets). */
  goalsConfig?: ParsedNutritionGoalsConfig;
  /** When true the macro goals are coach-assigned and editing is disabled. */
  coachTarget: boolean;
  onSave: (goals: StoredNutritionGoals) => boolean;
  onClose: () => void;
}

interface GoalsFormState {
  draft: MacroNutrients;
  cyclingEnabled: boolean;
  restDraft: MacroNutrients;
  water: ReturnType<typeof getWaterSettings>;
}

type GoalsFormAction =
  | {
      type: 'syncFromProps';
      goals: MacroNutrients;
      goalsConfig: ParsedNutritionGoalsConfig | undefined;
      coachTarget: boolean;
    }
  | { type: 'setDraftField'; key: MacroFieldKey; value: number }
  | { type: 'setRestField'; key: MacroFieldKey; value: number }
  | { type: 'applyAutoMacros'; training: MacroNutrients }
  | { type: 'toggleCycling' }
  | { type: 'applyRestSuggestion' }
  | { type: 'setWaterGoal'; goalMl: number }
  | { type: 'setWaterGlass'; glassMl: number };

function buildInitialState(
  goals: MacroNutrients,
  goalsConfig: ParsedNutritionGoalsConfig | undefined,
  coachTarget: boolean
): GoalsFormState {
  const baseTraining: MacroNutrients = coachTarget
    ? {
        calories: goals.calories,
        protein: goals.protein,
        carbs: goals.carbs,
        fat: goals.fat,
      }
    : (goalsConfig?.training ?? {
        calories: goals.calories,
        protein: goals.protein,
        carbs: goals.carbs,
        fat: goals.fat,
      });
  const stored = goalsConfig ?? readStoredNutritionGoals();
  return {
    draft: { ...baseTraining },
    cyclingEnabled: stored.cyclingEnabled,
    restDraft: stored.restDay ?? computeSuggestedRestDayMacros(baseTraining),
    water: getWaterSettings(),
  };
}

function goalsFormReducer(state: GoalsFormState, action: GoalsFormAction): GoalsFormState {
  switch (action.type) {
    case 'syncFromProps':
      return buildInitialState(action.goals, action.goalsConfig, action.coachTarget);
    case 'setDraftField':
      return { ...state, draft: { ...state.draft, [action.key]: action.value } };
    case 'setRestField':
      return { ...state, restDraft: { ...state.restDraft, [action.key]: action.value } };
    case 'applyAutoMacros':
      return {
        ...state,
        draft: action.training,
        restDraft: state.cyclingEnabled
          ? computeSuggestedRestDayMacros(action.training)
          : state.restDraft,
      };
    case 'toggleCycling': {
      const next = !state.cyclingEnabled;
      return {
        ...state,
        cyclingEnabled: next,
        restDraft:
          next && state.restDraft.calories <= 0
            ? computeSuggestedRestDayMacros(state.draft)
            : state.restDraft,
      };
    }
    case 'applyRestSuggestion':
      return { ...state, restDraft: computeSuggestedRestDayMacros(state.draft) };
    case 'setWaterGoal':
      return { ...state, water: { ...state.water, goalMl: action.goalMl } };
    case 'setWaterGlass':
      return { ...state, water: { ...state.water, glassMl: action.glassMl } };
  }
}

const WATER_GOAL_ICON = (
  <Droplets size={14} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
);
const WATER_GLASS_ICON = (
  <GlassWater size={14} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
);

export const GoalsEditor = memo(function GoalsEditor({
  isOpen,
  goals,
  goalsConfig,
  coachTarget,
  onSave,
  onClose,
}: GoalsEditorProps) {
  const isRTL = useIsRTL();
  const [form, dispatch] = useReducer(
    goalsFormReducer,
    { goals, goalsConfig, coachTarget },
    (init) => buildInitialState(init.goals, init.goalsConfig, init.coachTarget)
  );

  useEffect(() => {
    if (!isOpen) return;
    dispatch({ type: 'syncFromProps', goals, goalsConfig, coachTarget });
  }, [isOpen, goals, goalsConfig, coachTarget]);

  const calorieFloor = useMemo(() => computeCalorieFloorFromStored(), []);

  const handleSetField = useCallback(
    (key: MacroFieldKey, value: number) => dispatch({ type: 'setDraftField', key, value }),
    []
  );

  const handleSetRestField = useCallback(
    (key: MacroFieldKey, value: number) => dispatch({ type: 'setRestField', key, value }),
    []
  );

  const handleToggleCycling = useCallback(() => {
    if (coachTarget) return;
    dispatch({ type: 'toggleCycling' });
  }, [coachTarget]);

  const handleApplyRestSuggestion = useCallback(() => {
    if (coachTarget) return;
    dispatch({ type: 'applyRestSuggestion' });
  }, [coachTarget]);

  const handleAutoCalc = useCallback(() => {
    const { stored, macros } = computeProfileMacrosFromStored();
    if (macros.calories <= 0) {
      const missing = missingProfileFields(stored);
      showToast(
        missing.length > 0
          ? `כדי לחשב יעד צריך להשלים בפרופיל: ${missing.join(', ')}`
          : 'לא הצלחנו לחשב יעד מהפרטים שבפרופיל',
        {
          variant: 'info',
          duration: 6000,
          description: 'השלימו בהגדרות, בקטע "פרטים אישיים", ואז לחצו שוב.',
        }
      );
      return;
    }
    dispatch({
      type: 'applyAutoMacros',
      training: {
        calories: macros.calories,
        protein: macros.protein,
        carbs: macros.carbs,
        fat: macros.fat,
      },
    });
  }, []);

  const handleSave = useCallback(() => {
    saveWaterSettings(form.water);
    const payload: StoredNutritionGoals = form.cyclingEnabled
      ? {
          ...form.draft,
          cyclingEnabled: true,
          restDay: form.restDraft,
        }
      : {
          ...form.draft,
          cyclingEnabled: false,
        };
    const accepted = onSave(payload);
    if (accepted || coachTarget) onClose();
  }, [form.water, form.cyclingEnabled, form.draft, form.restDraft, onSave, coachTarget, onClose]);

  const sheetFooter = useMemo(
    () => (
      <button
        type="button"
        onClick={handleSave}
        className="nut-sheet-cta focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
      >
        שמירת יעדים
      </button>
    ),
    [handleSave]
  );

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="עריכת יעדים"
      ariaLabel="עריכת יעדי תזונה"
      footer={sheetFooter}
    >
      <div className="space-y-4">
        {coachTarget ? (
          <div
            className="flex items-center gap-2"
            style={{
              padding: '12px 14px',
              borderRadius: 'var(--radius-lg)',
              background: 'var(--fs-surface-2)',
              border: '1px solid var(--fs-accent)',
              color: 'var(--fs-ink)',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
            }}
          >
            <Lock
              size={15}
              style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
              aria-hidden="true"
            />
            היעד נקבע ע״י המאמן ולא ניתן לעריכה כאן.
          </div>
        ) : (
          <button
            type="button"
            onClick={handleAutoCalc}
            className="nut-autocalc-btn focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
          >
            <Zap size={14} aria-hidden="true" />
            חישוב מהפרופיל (TDEE)
          </button>
        )}

        {MACRO_FIELDS.map((f) => (
          <GoalNumberField
            key={f.key}
            label={f.label}
            unit={f.unit}
            value={form.draft[f.key]}
            disabled={coachTarget}
            onChange={(v) => handleSetField(f.key, v)}
          />
        ))}

        <CalorieFloorNote
          floor={calorieFloor}
          calories={form.draft.calories}
          restCalories={form.cyclingEnabled ? form.restDraft.calories : 0}
        />

        <MacroCyclingSection
          isRTL={isRTL}
          coachTarget={coachTarget}
          cyclingEnabled={form.cyclingEnabled}
          restDraft={form.restDraft}
          onToggleCycling={handleToggleCycling}
          onApplyRestSuggestion={handleApplyRestSuggestion}
          onRestFieldChange={handleSetRestField}
        />

        <div className="pt-4 mt-2 space-y-4" style={{ borderTop: '1px solid var(--color-border)' }}>
          <h3
            className="flex items-center gap-2"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 14,
              fontWeight: 600,
              color: 'var(--fs-ink)',
            }}
          >
            <Droplets size={15} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
            יעדי שתייה
          </h3>
          <GoalNumberField
            label="יעד מים יומי"
            unit="מ״ל"
            value={form.water.goalMl}
            icon={WATER_GOAL_ICON}
            onChange={(goalMl) => dispatch({ type: 'setWaterGoal', goalMl })}
          />
          <GoalNumberField
            label="גודל כוס"
            unit="מ״ל"
            value={form.water.glassMl}
            icon={WATER_GLASS_ICON}
            onChange={(glassMl) => dispatch({ type: 'setWaterGlass', glassMl })}
          />
        </div>
      </div>
    </Sheet>
  );
});
