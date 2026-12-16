// WarmupSetsSheet — Smart Warm-Up Set Generator bottom sheet for Active Workouts.
// Supports Standard / Heavy / Quick schemes, equipment-aware rounding, inline
// target working-weight +/-2.5 / +/-5 steppers, per-side barbell plate hints,
// and a 1-tap CTA that prepends the generated sets directly with isWarmup: true.

import { Disc, Flame } from 'lucide-react';
import { memo, useCallback, useId, useMemo, useReducer } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { Sheet } from '../../ui/Sheet';
import '../components/workout-micro.css';
import { splitExerciseName } from '../core/exerciseDisplayName';
import {
  WARMUP_SCHEMES,
  type WarmupEquipmentKind,
  type WarmupSchemeId,
  generateWarmupPlan,
} from '../core/warmupGenerator';
import { formatWeightNumber } from './plateCalculatorLogic';

export interface WarmupSetPayload {
  weight: number;
  reps: number;
}

export interface WarmupSetsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  exerciseName: string;
  initialWorkingWeight: number;
  equipment?: string | undefined;
  targetReps?: number | undefined;
  hasExistingWarmups?: boolean | undefined;
  onApplyWarmupSets: (sets: ReadonlyArray<WarmupSetPayload>) => void;
}

interface WarmupSheetState {
  scheme: WarmupSchemeId;
  weightInput: string;
}

type WarmupSheetAction =
  | { type: 'SET_SCHEME'; scheme: WarmupSchemeId }
  | { type: 'SET_WEIGHT_INPUT'; value: string }
  | { type: 'ADJUST_WEIGHT'; delta: number };

const EQUIPMENT_LABELS: Record<WarmupEquipmentKind, string> = {
  barbell: 'מוט אולימפי · עיגול ל-2.5 ק״ג',
  dumbbell: 'משקולות יד · עיגול ל-2 ק״ג',
  machine: 'מכונה · עיגול ל-2.5 ק״ג',
  cable: 'כבל · עיגול ל-2.5 ק״ג',
  bodyweight: 'משקל גוף · סטי הכנה ומפרקים',
};

function parseWeight(raw: string): number {
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : 0;
}

function warmupSheetReducer(state: WarmupSheetState, action: WarmupSheetAction): WarmupSheetState {
  switch (action.type) {
    case 'SET_SCHEME':
      return { ...state, scheme: action.scheme };
    case 'SET_WEIGHT_INPUT':
      return { ...state, weightInput: action.value };
    case 'ADJUST_WEIGHT': {
      const next = Math.max(
        0,
        Math.round((parseWeight(state.weightInput) + action.delta) * 100) / 100
      );
      return { ...state, weightInput: formatWeightNumber(next) };
    }
  }
}

interface WarmupSetsSheetBodyProps {
  exerciseName: string;
  initialWorkingWeight: number;
  equipment?: string | undefined;
  targetReps?: number | undefined;
  hasExistingWarmups: boolean;
  onApplyWarmupSets: (sets: ReadonlyArray<WarmupSetPayload>) => void;
  onClose: () => void;
}

const WarmupSetsSheetBody = memo<WarmupSetsSheetBodyProps>(
  ({
    exerciseName,
    initialWorkingWeight,
    equipment,
    targetReps,
    hasExistingWarmups,
    onApplyWarmupSets,
    onClose,
  }) => {
    const haptics = useHapticFeedback();
    const weightInputId = useId();
    const displayName = splitExerciseName(exerciseName).primary;

    const seededWeight =
      Number.isFinite(initialWorkingWeight) && initialWorkingWeight > 0
        ? Math.round(initialWorkingWeight * 100) / 100
        : 60;

    const [state, dispatch] = useReducer(warmupSheetReducer, {
      scheme: 'standard',
      weightInput: formatWeightNumber(seededWeight),
    });

    const numericWeight = parseWeight(state.weightInput);

    const plan = useMemo(
      () =>
        generateWarmupPlan({
          workingWeight: numericWeight,
          scheme: state.scheme,
          equipment,
          exerciseName,
          targetReps,
        }),
      [numericWeight, state.scheme, equipment, exerciseName, targetReps]
    );

    const isBodyweight = plan.equipmentKind === 'bodyweight';
    const canApply = plan.sets.length > 0;

    const handleSchemeSelect = useCallback(
      (scheme: WarmupSchemeId) => {
        haptics.selection();
        dispatch({ type: 'SET_SCHEME', scheme });
      },
      [haptics]
    );

    const handleAdjustWeight = useCallback(
      (delta: number) => {
        haptics.impact('light');
        dispatch({ type: 'ADJUST_WEIGHT', delta });
      },
      [haptics]
    );

    const handleApply = useCallback(() => {
      if (plan.sets.length === 0) return;
      haptics.success();
      onApplyWarmupSets(plan.sets.map((s) => ({ weight: s.weight, reps: s.reps })));
      onClose();
    }, [plan.sets, haptics, onApplyWarmupSets, onClose]);

    const activeSchemeMeta =
      WARMUP_SCHEMES.find((s) => s.id === state.scheme) ?? WARMUP_SCHEMES[0]!;

    return (
      <div dir="rtl" className="flex flex-col gap-4">
        {/* Exercise & equipment summary */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span
            className="text-sm font-bold truncate"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
          >
            {displayName}
          </span>
          <span className="wpt-plate-pill">{EQUIPMENT_LABELS[plan.equipmentKind]}</span>
        </div>

        {/* 3-scheme selector */}
        <div>
          <span className="wpt-section-label">סגנון חימום</span>
          <fieldset aria-label="בחירת סגנון חימום" className="wpt-seg-group wpt-seg-group--3">
            {WARMUP_SCHEMES.map((item) => {
              const active = state.scheme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSchemeSelect(item.id)}
                  className={`wpt-seg-btn focus-ring${active ? ' wpt-seg-btn--active' : ''}`}
                >
                  {item.label}
                </button>
              );
            })}
          </fieldset>
          <p className="wpt-caption mt-1.5 mb-0">{activeSchemeMeta.subtitle}</p>
        </div>

        {/* Target working weight editor with +/-2.5 and +/-5 steppers */}
        {!isBodyweight && (
          <div>
            <label htmlFor={weightInputId} className="wpt-section-label">
              משקל עבודה יעד (ק״ג)
            </label>
            <div className="wpt-stepper-row">
              <button
                type="button"
                onClick={() => handleAdjustWeight(-5)}
                aria-label="הפחתת משקל יעד ב-5 ק״ג"
                className="wpt-step-btn focus-ring"
              >
                <span dir="ltr">-5</span>
              </button>
              <button
                type="button"
                onClick={() => handleAdjustWeight(-2.5)}
                aria-label="הפחתת משקל יעד ב-2.5 ק״ג"
                className="wpt-step-btn focus-ring"
              >
                <span dir="ltr">-2.5</span>
              </button>

              <div className="wpt-input-box">
                <input
                  id={weightInputId}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={plan.roundingStepKg || 2.5}
                  value={state.weightInput}
                  onChange={(e) => dispatch({ type: 'SET_WEIGHT_INPUT', value: e.target.value })}
                  className="wpt-input kinetic-number"
                />
                <span className="wpt-input-unit">ק״ג</span>
              </div>

              <button
                type="button"
                onClick={() => handleAdjustWeight(2.5)}
                aria-label="הגדלת משקל יעד ב-2.5 ק״ג"
                className="wpt-step-btn wpt-step-btn--accent focus-ring"
              >
                <span dir="ltr">+2.5</span>
              </button>
              <button
                type="button"
                onClick={() => handleAdjustWeight(5)}
                aria-label="הגדלת משקל יעד ב-5 ק״ג"
                className="wpt-step-btn wpt-step-btn--accent focus-ring"
              >
                <span dir="ltr">+5</span>
              </button>
            </div>
          </div>
        )}

        {/* Generated warmup ramp preview */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="wpt-section-label m-0">מדרגות החימום ({plan.sets.length} סטים)</span>
            {hasExistingWarmups && <span className="wpt-caption">יחליף סטי חימום ממתינים</span>}
          </div>

          {plan.sets.length === 0 ? (
            <div className="wpt-empty-box" data-testid="warmup-empty-state">
              {plan.equipmentKind === 'barbell' &&
              numericWeight > 0 &&
              numericWeight <= plan.barWeightKg
                ? `משקל העבודה (${formatWeightNumber(numericWeight)} ק״ג) אינו גבוה ממשקל המוט (${plan.barWeightKg} ק״ג). התחילו ישירות עם מוט ריק.`
                : 'הזינו משקל עבודה יעד כדי ליצור מדרגות חימום מדויקות.'}
            </div>
          ) : (
            <ol className="flex flex-col gap-2 m-0 p-0 list-none" data-testid="warmup-sets-list">
              {plan.sets.map((step) => (
                <li
                  key={`${step.setNumber}-${step.weight}-${step.reps}`}
                  className="wpt-warmup-card"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="wpt-warmup-badge" aria-hidden="true">
                      ח{step.setNumber}
                    </span>
                    <div className="flex flex-col min-w-0">
                      <div
                        className="text-[15px] font-bold flex items-center gap-1.5 flex-wrap"
                        style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
                      >
                        {step.isBodyweight ? (
                          <span>
                            <span dir="ltr" className="kinetic-number">
                              {step.reps}
                            </span>{' '}
                            חזרות
                          </span>
                        ) : (
                          <>
                            <span>
                              <span dir="ltr" className="kinetic-number">
                                {formatWeightNumber(step.weight)}
                              </span>{' '}
                              ק״ג
                            </span>
                            <span aria-hidden="true" style={{ color: 'var(--fs-muted)' }}>
                              ×
                            </span>
                            <span>
                              <span dir="ltr" className="kinetic-number">
                                {step.reps}
                              </span>{' '}
                              חזרות
                            </span>
                          </>
                        )}
                      </div>
                      {step.cue && !step.plateHint && (
                        <span className="wpt-caption">{step.cue}</span>
                      )}
                      {step.plateHint && (
                        <span className="wpt-caption flex items-center gap-1.5 flex-wrap">
                          <Disc size={12} aria-hidden="true" />
                          <span>{step.plateHint.label}</span>
                          {step.plateHint.platesSummary && (
                            <span dir="ltr" className="kinetic-number">
                              ({step.plateHint.platesSummary})
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  {!step.isBodyweight && (
                    <span className="wpt-plate-pill shrink-0">
                      <span dir="ltr" className="kinetic-number">
                        {step.percent}%
                      </span>
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* 1-tap Primary CTA */}
        <button
          type="button"
          disabled={!canApply}
          onClick={handleApply}
          className="wpt-primary-cta focus-ring"
          data-testid="apply-warmup-sets-cta"
        >
          <Flame size={17} strokeWidth={2.4} aria-hidden="true" />
          <span>הוסיפו סטי חימום לתרגיל</span>
        </button>
      </div>
    );
  }
);
WarmupSetsSheetBody.displayName = 'WarmupSetsSheetBody';

const WarmupSetsSheet = memo<WarmupSetsSheetProps>(
  ({
    isOpen,
    onClose,
    exerciseName,
    initialWorkingWeight,
    equipment,
    targetReps,
    hasExistingWarmups = false,
    onApplyWarmupSets,
  }) => {
    const displayName = splitExerciseName(exerciseName).primary;

    return (
      <Sheet
        isOpen={isOpen}
        onClose={onClose}
        title="מחשבון סטי חימום"
        ariaLabel={`מחשבון סטי חימום עבור ${displayName}`}
        desktopSize="md"
      >
        <WarmupSetsSheetBody
          key={`${exerciseName}:${initialWorkingWeight}:${equipment ?? ''}`}
          exerciseName={exerciseName}
          initialWorkingWeight={initialWorkingWeight}
          equipment={equipment}
          targetReps={targetReps}
          hasExistingWarmups={hasExistingWarmups}
          onApplyWarmupSets={onApplyWarmupSets}
          onClose={onClose}
        />
      </Sheet>
    );
  }
);

WarmupSetsSheet.displayName = 'WarmupSetsSheet';

export default WarmupSetsSheet;
