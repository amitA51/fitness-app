// RpeLoadSheet — Interactive Mike Tuchscherer RPE/RIR Target Load Calculator.
// Auto-populates e1RM from current/previous working sets (or computes it from
// an inline reference set weight x reps @ RIR), lets the athlete pick target
// reps (1-12) and effort (RIR 0-4), compares adjacent RIR loads, and applies
// the recommended weight directly to the active set in 1 tap.

import { Check } from 'lucide-react';
import { memo, useCallback, useMemo, useReducer } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { Sheet } from '../../ui/Sheet';
import '../components/workout-micro.css';
import { splitExerciseName } from '../core/exerciseDisplayName';
import {
  REP_OPTIONS,
  RIR_META,
  type SeedE1RMResult,
  buildAdjacentRirTable,
  calculateTargetLoad,
  estimateE1RMFromRpe,
} from '../core/rpeCalculator';
import { resolveWarmupEquipment } from '../core/warmupGenerator';
import { type RpeInputMode, RpeInputSection } from './RpeInputSection';
import { formatWeightNumber } from './plateCalculatorLogic';

export interface RpeLoadSheetProps {
  isOpen: boolean;
  onClose: () => void;
  exerciseName: string;
  seed: SeedE1RMResult;
  equipment?: string | undefined;
  initialTargetReps?: number | undefined;
  initialTargetRir?: number | undefined;
  onApplyWeight?: ((weightKg: number) => void) | undefined;
}

interface RpeSheetState {
  mode: RpeInputMode;
  e1rmInput: string;
  refWeightInput: string;
  refReps: number;
  refRir: number;
  targetReps: number;
  targetRir: number;
}

type RpeSheetAction =
  | { type: 'SET_MODE'; mode: RpeInputMode }
  | { type: 'SET_E1RM_INPUT'; value: string }
  | { type: 'ADJUST_E1RM'; delta: number }
  | { type: 'SET_REF_WEIGHT'; value: string }
  | { type: 'SET_REF_REPS'; reps: number }
  | { type: 'SET_REF_RIR'; rir: number }
  | { type: 'SET_TARGET_REPS'; reps: number }
  | { type: 'SET_TARGET_RIR'; rir: number };

function parsePositive(raw: string): number {
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : 0;
}

function rpeSheetReducer(state: RpeSheetState, action: RpeSheetAction): RpeSheetState {
  switch (action.type) {
    case 'SET_MODE':
      return { ...state, mode: action.mode };
    case 'SET_E1RM_INPUT':
      return { ...state, e1rmInput: action.value };
    case 'ADJUST_E1RM': {
      const next = Math.max(
        0,
        Math.round((parsePositive(state.e1rmInput) + action.delta) * 10) / 10
      );
      return { ...state, e1rmInput: formatWeightNumber(next) };
    }
    case 'SET_REF_WEIGHT':
      return { ...state, refWeightInput: action.value };
    case 'SET_REF_REPS':
      return { ...state, refReps: Math.min(12, Math.max(1, action.reps)) };
    case 'SET_REF_RIR':
      return { ...state, refRir: Math.min(4, Math.max(0, action.rir)) };
    case 'SET_TARGET_REPS':
      return { ...state, targetReps: action.reps };
    case 'SET_TARGET_RIR':
      return { ...state, targetRir: action.rir };
  }
}

interface RpeLoadSheetBodyProps {
  exerciseName: string;
  seed: SeedE1RMResult;
  roundingStepKg: number;
  initialTargetReps: number;
  initialTargetRir: number;
  onApplyWeight?: ((weightKg: number) => void) | undefined;
  onClose: () => void;
}

const RpeLoadSheetBody = memo<RpeLoadSheetBodyProps>(
  ({
    exerciseName,
    seed,
    roundingStepKg,
    initialTargetReps,
    initialTargetRir,
    onApplyWeight,
    onClose,
  }) => {
    const haptics = useHapticFeedback();
    const displayName = splitExerciseName(exerciseName).primary;

    const [state, dispatch] = useReducer(rpeSheetReducer, {
      mode: 'e1rm',
      e1rmInput: formatWeightNumber(seed.e1rmKg),
      refWeightInput: formatWeightNumber(seed.referenceWeight),
      refReps: seed.referenceReps,
      refRir: Math.round(seed.referenceRir),
      targetReps: Math.min(12, Math.max(1, Math.round(initialTargetReps))),
      targetRir: Math.min(4, Math.max(0, Math.round(initialTargetRir))),
    });

    const activeE1rm = useMemo(() => {
      if (state.mode === 'reference') {
        return estimateE1RMFromRpe(
          parsePositive(state.refWeightInput),
          state.refReps,
          state.refRir
        );
      }
      return parsePositive(state.e1rmInput);
    }, [state.mode, state.refWeightInput, state.refReps, state.refRir, state.e1rmInput]);

    const result = useMemo(
      () =>
        calculateTargetLoad({
          e1rmKg: activeE1rm,
          targetReps: state.targetReps,
          targetRir: state.targetRir,
          roundingStepKg,
        }),
      [activeE1rm, state.targetReps, state.targetRir, roundingStepKg]
    );

    const comparisonRows = useMemo(
      () => buildAdjacentRirTable(activeE1rm, state.targetReps, state.targetRir, roundingStepKg),
      [activeE1rm, state.targetReps, state.targetRir, roundingStepKg]
    );

    const handleSelectReps = useCallback(
      (reps: number) => {
        haptics.selection();
        dispatch({ type: 'SET_TARGET_REPS', reps });
      },
      [haptics]
    );

    const handleSelectRir = useCallback(
      (rir: number) => {
        haptics.selection();
        dispatch({ type: 'SET_TARGET_RIR', rir });
      },
      [haptics]
    );

    const handleApply = useCallback(() => {
      if (!onApplyWeight || result.recommendedWeightKg <= 0) return;
      haptics.success();
      onApplyWeight(result.recommendedWeightKg);
      onClose();
    }, [onApplyWeight, result.recommendedWeightKg, haptics, onClose]);

    const sourceHint =
      seed.source === 'current'
        ? `מחושב מהסט באימון הנוכחי (${formatWeightNumber(seed.referenceWeight)} ק״ג × ${seed.referenceReps})`
        : seed.source === 'previous'
          ? `מחושב מהאימון הקודם (${formatWeightNumber(seed.referenceWeight)} ק״ג × ${seed.referenceReps})`
          : 'הזינו 1RM משוער או סט ייחוס לחישוב מדויק';

    const canApply = Boolean(onApplyWeight) && result.recommendedWeightKg > 0;

    return (
      <div dir="rtl" className="flex flex-col gap-4">
        {/* Hero recommended load card */}
        <div className="wpt-hero" data-testid="rpe-hero-card">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="wpt-hero-kicker truncate">{displayName} · עומס מומלץ לסט</span>
            <span className="wpt-hero-badge" data-testid="rpe-hero-pct">
              <span dir="ltr" className="kinetic-number">
                {Math.round(result.percentage)}%
              </span>
              <span>1RM</span>
            </span>
          </div>

          <div className="flex items-baseline justify-between flex-wrap gap-2">
            <div className="flex items-baseline gap-2">
              <span
                dir="ltr"
                className="wpt-hero-value kinetic-number"
                data-testid="rpe-hero-weight"
              >
                {result.recommendedWeightKg > 0
                  ? formatWeightNumber(result.recommendedWeightKg)
                  : '—'}
              </span>
              {result.recommendedWeightKg > 0 && <span className="wpt-hero-unit">ק״ג</span>}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="wpt-hero-sub-badge">
                <span dir="ltr" className="kinetic-number">
                  {result.targetReps}
                </span>{' '}
                חזרות
              </span>
              <span className="wpt-hero-sub-badge">
                <span dir="ltr" className="kinetic-number">
                  RIR {result.targetRir} · RPE {result.targetRpe}
                </span>
              </span>
            </div>
          </div>
        </div>

        <RpeInputSection
          mode={state.mode}
          e1rmInput={state.e1rmInput}
          refWeightInput={state.refWeightInput}
          refReps={state.refReps}
          refRir={state.refRir}
          activeE1rm={activeE1rm}
          sourceHint={sourceHint}
          onModeChange={(mode) => dispatch({ type: 'SET_MODE', mode })}
          onE1rmInputChange={(value) => dispatch({ type: 'SET_E1RM_INPUT', value })}
          onAdjustE1rm={(delta) => dispatch({ type: 'ADJUST_E1RM', delta })}
          onRefWeightChange={(value) => dispatch({ type: 'SET_REF_WEIGHT', value })}
          onRefRepsChange={(reps) => dispatch({ type: 'SET_REF_REPS', reps })}
          onRefRirChange={(rir) => dispatch({ type: 'SET_REF_RIR', rir })}
        />

        {/* Target Reps (1-12) */}
        <div>
          <span className="wpt-section-label">חזרות יעד</span>
          <fieldset aria-label="בחירת חזרות יעד" className="wpt-reps-grid">
            {REP_OPTIONS.map((reps) => {
              const active = state.targetReps === reps;
              return (
                <button
                  key={reps}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${reps} חזרות`}
                  onClick={() => handleSelectReps(reps)}
                  className={`wpt-rep-btn focus-ring${active ? ' wpt-rep-btn--active' : ''}`}
                >
                  <span dir="ltr" className="kinetic-number">
                    {reps}
                  </span>
                </button>
              );
            })}
          </fieldset>
        </div>

        {/* Target RIR (0-4) */}
        <div>
          <span className="wpt-section-label">מאמץ יעד (RIR / RPE)</span>
          <fieldset aria-label="בחירת מאמץ יעד RIR" className="wpt-rir-grid">
            {RIR_META.map((item) => {
              const active = state.targetRir === item.rir;
              return (
                <button
                  key={item.rir}
                  type="button"
                  aria-pressed={active}
                  aria-label={`RIR ${item.rir}, RPE ${item.rpe} — ${item.shortCue}`}
                  onClick={() => handleSelectRir(item.rir)}
                  className={`wpt-rir-btn focus-ring${active ? ' wpt-rir-btn--active' : ''}`}
                >
                  <span
                    dir="ltr"
                    className="kinetic-number text-[13px] font-bold leading-none"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    RIR {item.rir}
                  </span>
                  <span className="wpt-rir-sub" dir="ltr">
                    RPE {item.rpe}
                  </span>
                </button>
              );
            })}
          </fieldset>
        </div>

        {/* Quick-compare adjacent RIR table */}
        <div>
          <span className="wpt-section-label">השוואה מהירה ל-{state.targetReps} חזרות</span>
          <div className="flex flex-col gap-1.5" data-testid="rpe-compare-table">
            {comparisonRows.map((row) => (
              <button
                key={row.rir}
                type="button"
                aria-pressed={row.isSelected}
                onClick={() => handleSelectRir(row.rir)}
                className={`wpt-compare-row focus-ring${row.isSelected ? ' wpt-compare-row--active' : ''}`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    dir="ltr"
                    className="kinetic-number text-[13px] font-bold"
                    style={{ fontFamily: 'var(--font-mono)', color: 'var(--fs-heading)' }}
                  >
                    RIR {row.rir}
                  </span>
                  <span className="wpt-caption">
                    (<span dir="ltr">RPE {row.rpe}</span> · {row.shortCue})
                  </span>
                </span>
                <span className="flex items-center gap-2.5 shrink-0">
                  <span dir="ltr" className="wpt-caption kinetic-number">
                    {row.percentage.toFixed(1)}%
                  </span>
                  <span
                    className="text-[15px] font-bold"
                    style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
                  >
                    <span dir="ltr" className="kinetic-number">
                      {row.weightKg > 0 ? formatWeightNumber(row.weightKg) : '—'}
                    </span>{' '}
                    ק״ג
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {onApplyWeight && (
          <button
            type="button"
            disabled={!canApply}
            onClick={handleApply}
            aria-label={
              canApply
                ? `החל משקל לסט: ${formatWeightNumber(result.recommendedWeightKg)} ק״ג`
                : 'החל משקל לסט'
            }
            className="wpt-primary-cta focus-ring"
            data-testid="rpe-apply-weight-cta"
          >
            <Check size={17} strokeWidth={2.6} aria-hidden="true" />
            <span>החל משקל לסט</span>
          </button>
        )}
      </div>
    );
  }
);
RpeLoadSheetBody.displayName = 'RpeLoadSheetBody';

const RpeLoadSheet = memo<RpeLoadSheetProps>(
  ({
    isOpen,
    onClose,
    exerciseName,
    seed,
    equipment,
    initialTargetReps = 5,
    initialTargetRir = 2,
    onApplyWeight,
  }) => {
    const displayName = splitExerciseName(exerciseName).primary;
    const eqKind = resolveWarmupEquipment(equipment, exerciseName, seed.e1rmKg);
    const roundingStepKg = eqKind === 'dumbbell' ? 2 : 2.5;

    return (
      <Sheet
        isOpen={isOpen}
        onClose={onClose}
        title="מחשבון עומס לפי RPE / RIR"
        ariaLabel={`מחשבון עומס לפי RPE ו-RIR עבור ${displayName}`}
        desktopSize="md"
      >
        <RpeLoadSheetBody
          key={`${exerciseName}:${seed.e1rmKg}:${initialTargetReps}:${initialTargetRir}`}
          exerciseName={exerciseName}
          seed={seed}
          roundingStepKg={roundingStepKg}
          initialTargetReps={initialTargetReps}
          initialTargetRir={initialTargetRir}
          onApplyWeight={onApplyWeight}
          onClose={onClose}
        />
      </Sheet>
    );
  }
);

RpeLoadSheet.displayName = 'RpeLoadSheet';

export default RpeLoadSheet;
