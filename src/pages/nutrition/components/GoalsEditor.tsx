import { Droplets, GlassWater, Lock, Repeat2, Sparkles, Zap } from 'lucide-react';
import { memo, useEffect, useMemo, useState } from 'react';
import { showToast } from '../../../components/ui/GlobalToast';
import { Sheet } from '../../../components/ui/Sheet';
import { useIsRTL } from '../../../hooks/useIsRTL';
import {
  type ParsedNutritionGoalsConfig,
  type StoredNutritionGoals,
  computeSuggestedRestDayMacros,
  readStoredNutritionGoals,
} from '../../../services/nutritionService';
import {
  calorieFloorFromProfile,
  computeMacrosFromProfile,
} from '../../../services/settingsService';
import { getWaterSettings, saveWaterSettings } from '../../../services/waterService';
import type { MacroNutrients } from '../../../types';
import { safeJsonParse } from '../../../utils/safeJson';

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

interface StoredProfile {
  weight?: number;
  height?: number | '';
  age?: number | '';
  gender?: 'male' | 'female' | 'other' | '';
  activityLevel?: string;
  weightGoal?: string;
}

/** Present, finite and positive — what Mifflin-St Jeor accepts as an answer. */
const isMeasured = (value: number | '' | undefined): boolean =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

/**
 * The profile rows the calorie target genuinely depends on, labelled exactly as
 * Settings labels them under "פרטים אישיים". Each has its own "not answered"
 * state (`''` or absent), so the refusal can name the rows that are actually
 * empty instead of a generic "details missing" the user cannot act on.
 */
function missingProfileFields(stored: StoredProfile): string[] {
  const missing: string[] = [];
  if (!isMeasured(stored.weight)) missing.push('משקל');
  if (!isMeasured(stored.height)) missing.push('גובה');
  if (!isMeasured(stored.age)) missing.push('גיל');
  // 'other' IS an answer — calculateBMR applies the +5 term to it. Only '' or
  // an absent field means the user never told us.
  if (stored.gender !== 'male' && stored.gender !== 'female' && stored.gender !== 'other') {
    missing.push('מין');
  }
  if (!stored.activityLevel) missing.push('רמת פעילות');
  return missing;
}

const FIELDS: {
  key: keyof Pick<MacroNutrients, 'calories' | 'protein' | 'carbs' | 'fat'>;
  label: string;
  restLabel: string;
  unit: string;
}[] = [
  { key: 'calories', label: 'קלוריות יומיות', restLabel: 'קלוריות ביום מנוחה', unit: 'קק״ל' },
  { key: 'protein', label: 'חלבון', restLabel: 'חלבון ביום מנוחה', unit: 'ג׳' },
  { key: 'carbs', label: 'פחמימות', restLabel: 'פחמימות ביום מנוחה', unit: 'ג׳' },
  { key: 'fat', label: 'שומן', restLabel: 'שומן ביום מנוחה', unit: 'ג׳' },
];

interface NumberFieldProps {
  label: string;
  unit: string;
  value: number;
  disabled?: boolean;
  icon?: React.ReactNode;
  onChange: (value: number) => void;
}

function CalorieFloorNote({
  floor,
  calories,
  restCalories,
}: {
  floor: number;
  calories: number;
  restCalories: number;
}) {
  const low = [calories, restCalories].filter((c) => c > 0 && c < floor);
  if (!floor || low.length === 0) return null;
  return (
    <p
      role="status"
      style={{
        margin: 0,
        padding: '10px 12px',
        borderRadius: 'var(--radius-md)',
        background: 'color-mix(in srgb, var(--fs-warn) 10%, var(--fs-surface))',
        border: '1px solid color-mix(in srgb, var(--fs-warn) 35%, transparent)',
        color: 'var(--fs-ink)',
        fontFamily: 'var(--font-body)',
        fontSize: 13,
        lineHeight: 1.5,
      }}
    >
      היעד נמוך מהמינימום הבטוח לגוף שלך —{' '}
      <span dir="ltr" className="kinetic-number">
        {floor.toLocaleString('he-IL')}
      </span>{' '}
      קק״ל ביום (לא פחות ממה שהגוף שורף במנוחה). ירידה מתחת לזה — רק בליווי מקצועי.
    </p>
  );
}

function NumberField({ label, unit, value, disabled, icon, onChange }: NumberFieldProps) {
  return (
    <label
      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
    >
      <span
        className="flex items-center gap-2"
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 14,
          fontWeight: 600,
          color: 'var(--fs-ink)',
        }}
      >
        {icon}
        {label}
      </span>
      <span className="flex items-center gap-2">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
          dir="ltr"
          aria-label={label}
          style={{
            width: 96,
            textAlign: 'center',
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
            borderRadius: 12,
            padding: '12px 8px',
            color: 'var(--fs-ink)',
            fontFamily: 'var(--font-mono)',
            fontSize: 15,
            minHeight: 48,
            opacity: disabled ? 0.5 : 1,
          }}
        />
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            color: 'var(--fs-muted)',
            minWidth: 32,
          }}
        >
          {unit}
        </span>
      </span>
    </label>
  );
}

export const GoalsEditor = memo(function GoalsEditor({
  isOpen,
  goals,
  goalsConfig,
  coachTarget,
  onSave,
  onClose,
}: GoalsEditorProps) {
  const isRTL = useIsRTL();
  const [draft, setDraft] = useState<MacroNutrients>({
    calories: goals.calories,
    protein: goals.protein,
    carbs: goals.carbs,
    fat: goals.fat,
  });
  const [cyclingEnabled, setCyclingEnabled] = useState<boolean>(
    () => goalsConfig?.cyclingEnabled ?? false
  );
  const [restDraft, setRestDraft] = useState<MacroNutrients>(
    () => goalsConfig?.restDay ?? computeSuggestedRestDayMacros(goals)
  );
  // Water settings are independent of the coach macro target, so they live in
  // their own draft and persist through the dedicated water service helpers.
  const [water, setWater] = useState(() => getWaterSettings());

  // Always sync draft, cycling config, and water from the live saved state when
  // the sheet opens — prevents overwriting user goals with stale initial defaults.
  useEffect(() => {
    if (!isOpen) return;
    const baseTraining = coachTarget
      ? goals
      : (goalsConfig?.training ?? {
          calories: goals.calories,
          protein: goals.protein,
          carbs: goals.carbs,
          fat: goals.fat,
        });
    setDraft({
      calories: baseTraining.calories,
      protein: baseTraining.protein,
      carbs: baseTraining.carbs,
      fat: baseTraining.fat,
    });
    const stored = goalsConfig ?? readStoredNutritionGoals();
    setCyclingEnabled(stored.cyclingEnabled);
    setRestDraft(stored.restDay ?? computeSuggestedRestDayMacros(baseTraining));
    setWater(getWaterSettings());
  }, [isOpen, goals, goalsConfig, coachTarget]);

  const setField = (
    key: keyof Pick<MacroNutrients, 'calories' | 'protein' | 'carbs' | 'fat'>,
    value: number
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const setRestField = (
    key: keyof Pick<MacroNutrients, 'calories' | 'protein' | 'carbs' | 'fat'>,
    value: number
  ) => {
    setRestDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleToggleCycling = () => {
    if (coachTarget) return;
    setCyclingEnabled((prev) => {
      const next = !prev;
      if (next) {
        setRestDraft((current) =>
          current.calories > 0 ? current : computeSuggestedRestDayMacros(draft)
        );
      }
      return next;
    });
  };

  const handleApplyRestSuggestion = () => {
    if (coachTarget) return;
    setRestDraft(computeSuggestedRestDayMacros(draft));
  };

  // The safe minimum for this body (never below resting burn; 1,500 / 1,200).
  // A lower target is allowed — some people diet under supervision — but the
  // editor says so plainly instead of saving it silently.
  const calorieFloor = useMemo(() => {
    const stored = safeJsonParse<StoredProfile>(localStorage.getItem('user_profile')) ?? {};
    return calorieFloorFromProfile({
      weightKg: typeof stored.weight === 'number' ? stored.weight : null,
      heightCm: typeof stored.height === 'number' ? stored.height : null,
      age: typeof stored.age === 'number' ? stored.age : null,
      gender: stored.gender ?? '',
      activityLevel: stored.activityLevel ?? '',
    });
  }, []);

  const handleAutoCalc = () => {
    const stored = safeJsonParse<StoredProfile>(localStorage.getItem('user_profile')) ?? {};
    const macros = computeMacrosFromProfile({
      weightKg: typeof stored.weight === 'number' ? stored.weight : null,
      heightCm: typeof stored.height === 'number' ? stored.height : null,
      age: typeof stored.age === 'number' ? stored.age : null,
      gender: stored.gender ?? '',
      activityLevel: stored.activityLevel ?? '',
      weightGoal: stored.weightGoal ?? 'שמירה על משקל',
    });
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
    const nextTraining: MacroNutrients = {
      calories: macros.calories,
      protein: macros.protein,
      carbs: macros.carbs,
      fat: macros.fat,
    };
    setDraft(nextTraining);
    if (cyclingEnabled) {
      setRestDraft(computeSuggestedRestDayMacros(nextTraining));
    }
  };

  const handleSave = () => {
    // Persist water settings first (always allowed); then macro goals, which
    // the parent refuses when a coach target is active.
    saveWaterSettings(water);
    const payload: StoredNutritionGoals = cyclingEnabled
      ? {
          ...draft,
          cyclingEnabled: true,
          restDay: restDraft,
        }
      : {
          ...draft,
          cyclingEnabled: false,
        };
    const accepted = onSave(payload);
    if (accepted || coachTarget) onClose();
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="עריכת יעדים"
      ariaLabel="עריכת יעדי תזונה"
      footer={
        <button
          type="button"
          onClick={handleSave}
          className="focus-ring active:scale-[0.98]"
          style={{
            width: '100%',
            minHeight: 52,
            padding: '16px',
            borderRadius: 'var(--radius-full)',
            backgroundColor: 'var(--btn-primary-bg)',
            color: 'var(--btn-primary-text)',
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: '16px',
            border: 'none',
            cursor: 'pointer',
          }}
        >
          שמירת יעדים
        </button>
      }
    >
      <div className="space-y-4">
        {coachTarget && (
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
        )}

        {!coachTarget && (
          <button
            type="button"
            onClick={handleAutoCalc}
            className="focus-ring active:scale-[0.98]"
            style={{
              width: '100%',
              minHeight: 44,
              padding: '10px 16px',
              background: 'var(--btn-primary-bg)',
              border: 'none',
              borderRadius: 'var(--radius-lg)',
              cursor: 'pointer',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--btn-primary-text)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <Zap size={14} aria-hidden="true" />
            חישוב מהפרופיל (TDEE)
          </button>
        )}

        {FIELDS.map((f) => (
          <NumberField
            key={f.key}
            label={f.label}
            unit={f.unit}
            value={draft[f.key]}
            disabled={coachTarget}
            onChange={(v) => setField(f.key, v)}
          />
        ))}
        <CalorieFloorNote
          floor={calorieFloor}
          calories={draft.calories}
          restCalories={cyclingEnabled ? restDraft.calories : 0}
        />

        {/* Optional training-day vs rest-day macro cycling */}
        <div className="pt-4 mt-2 space-y-3" style={{ borderTop: '1px solid var(--color-border)' }}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div
                className="flex items-center gap-2"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 14,
                  fontWeight: 600,
                  color: 'var(--fs-ink)',
                }}
              >
                <Repeat2 size={15} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
                מחזור ימי אימון / מנוחה
              </div>
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  color: 'var(--fs-muted)',
                  margin: '2px 0 0',
                }}
              >
                התאמת פחמימות וקלוריות אוטומטית ביום ללא אימון
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={cyclingEnabled}
              aria-label="מחזור ימי אימון ומנוחה"
              disabled={coachTarget}
              onClick={handleToggleCycling}
              className="focus-ring flex items-center justify-center shrink-0"
              style={{
                minWidth: 48,
                minHeight: 44,
                background: 'transparent',
                border: 'none',
                padding: 0,
                cursor: coachTarget ? 'not-allowed' : 'pointer',
                opacity: coachTarget ? 0.5 : 1,
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  position: 'relative',
                  display: 'inline-flex',
                  alignItems: 'center',
                  width: 46,
                  height: 26,
                  borderRadius: 'var(--radius-full)',
                  background: cyclingEnabled ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                  border: '1px solid var(--color-border)',
                  padding: 3,
                  transition: 'background-color 150ms ease',
                }}
              >
                <span
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: '50%',
                    background: 'var(--fs-toggle-knob)',
                    boxShadow: 'var(--shadow-button)',
                    transform: cyclingEnabled
                      ? `translateX(${isRTL ? -20 : 20}px)`
                      : 'translateX(0)',
                    transition: 'transform 180ms var(--ease-spring-snappy)',
                  }}
                />
              </span>
            </button>
          </div>

          {cyclingEnabled && (
            <div
              className="space-y-3"
              style={{
                padding: 14,
                borderRadius: 'var(--radius-lg)',
                background: 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
              }}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    fontWeight: 700,
                    color: 'var(--fs-ink)',
                  }}
                >
                  יעדי יום מנוחה
                </span>
                {!coachTarget && (
                  <button
                    type="button"
                    onClick={handleApplyRestSuggestion}
                    className="focus-ring inline-flex items-center gap-1.5"
                    style={{
                      minHeight: 44,
                      paddingInline: 12,
                      borderRadius: 'var(--radius-full)',
                      background: 'var(--fs-surface)',
                      border: '1px solid var(--color-border)',
                      color: 'var(--fs-accent-text)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <Sparkles size={13} aria-hidden="true" />
                    <span>
                      הצעה אוטומטית (<span dir="ltr">−15%</span>)
                    </span>
                  </button>
                )}
              </div>

              {FIELDS.map((f) => (
                <NumberField
                  key={`rest-${f.key}`}
                  label={f.restLabel}
                  unit={f.unit}
                  value={restDraft[f.key]}
                  disabled={coachTarget}
                  onChange={(v) => setRestField(f.key, v)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Water goals — always editable, independent of the coach macro target */}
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
          <NumberField
            label="יעד מים יומי"
            unit="מ״ל"
            value={water.goalMl}
            icon={<Droplets size={14} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />}
            onChange={(v) => setWater((prev) => ({ ...prev, goalMl: v }))}
          />
          <NumberField
            label="גודל כוס"
            unit="מ״ל"
            value={water.glassMl}
            icon={<GlassWater size={14} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />}
            onChange={(v) => setWater((prev) => ({ ...prev, glassMl: v }))}
          />
        </div>
      </div>
    </Sheet>
  );
});
