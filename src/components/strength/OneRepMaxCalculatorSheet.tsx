// ============================================================================
// OneRepMaxCalculatorSheet — interactive 1RM estimator + training zones sheet.
// ============================================================================
// Built on the canonical <Sheet> primitive (Hebrew RTL, Fresh Steel / Obsidian
// tokenized surfaces) and wired directly into <PlateCalculatorOverlay> so any
// estimated max or %1RM target opens a 1-tap barbell plate breakdown.

import { memo, useCallback, useMemo, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  MAX_ESTIMATE_REPS,
  buildRepMaxTable,
  estimateOneRepMax,
} from '../../utils/strengthStandards';
import { useHighContrast } from '../charts/useHighContrast';
import { Sheet } from '../ui/Sheet';
import PlateCalculatorOverlay from '../workout/overlays/PlateCalculatorOverlay';
import { OneRepMaxHero } from './OneRepMaxHero';
import { OneRepMaxInputForm } from './OneRepMaxInputForm';
import { OneRepMaxZonesGrid } from './OneRepMaxZonesGrid';
import './one-rep-max.css';
import {
  DEFAULT_WEIGHT_KG,
  type RoundingStep,
  formatKg,
  parsePositiveInput,
  sanitizeInitialReps,
  sanitizeInitialWeight,
  stepRepsInput,
  stepWeightInput,
} from './oneRepMaxHelpers';

export interface OneRepMaxCalculatorSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Optional initial working weight in kg (defaults to 80). */
  initialWeight?: number | undefined;
  /** Optional initial reps performed (defaults to 5). */
  initialReps?: number | undefined;
  /** Optional exercise display name shown as context in the hero header. */
  exerciseName?: string | undefined;
}

interface OneRepMaxSheetBodyProps {
  isOpen: boolean;
  defaultWeightInput: string;
  defaultRepsInput: string;
  exerciseName?: string | undefined;
  stepKg: RoundingStep;
  onStepChange: (step: RoundingStep) => void;
  reduced: boolean;
  highContrast: boolean;
}

const OneRepMaxSheetBody = memo(function OneRepMaxSheetBody({
  isOpen,
  defaultWeightInput,
  defaultRepsInput,
  exerciseName,
  stepKg,
  onStepChange,
  reduced,
  highContrast,
}: OneRepMaxSheetBodyProps) {
  const [weightInput, setWeightInput] = useState<string>(defaultWeightInput);
  const [repsInput, setRepsInput] = useState<string>(defaultRepsInput);
  const [plateTargetKg, setPlateTargetKg] = useState<number | null>(null);

  const parsedWeight = parsePositiveInput(weightInput);
  const parsedReps = parsePositiveInput(repsInput);
  const wholeReps = Math.floor(parsedReps);
  const isRepsCapped = wholeReps > MAX_ESTIMATE_REPS;
  const weightInvalid = weightInput.trim() !== '' && parsedWeight <= 0;
  const repsInvalid = repsInput.trim() !== '' && wholeReps < 1;

  const estimatedOneRm = useMemo(
    () => estimateOneRepMax(parsedWeight, wholeReps),
    [parsedWeight, wholeReps]
  );

  const repMaxRows = useMemo(
    () => buildRepMaxTable(estimatedOneRm, { stepKg }),
    [estimatedOneRm, stepKg]
  );

  const handleAdjustWeight = useCallback((delta: number) => {
    setWeightInput((prev) => stepWeightInput(prev, delta));
  }, []);

  const handleAdjustReps = useCallback((delta: number) => {
    setRepsInput((prev) => stepRepsInput(prev, delta));
  }, []);

  const handleOpenPlates = useCallback((targetWeightKg: number) => {
    if (targetWeightKg > 0) {
      setPlateTargetKg(targetWeightKg);
    }
  }, []);

  const handleClosePlates = useCallback(() => {
    setPlateTargetKg(null);
  }, []);

  return (
    <>
      <div dir="rtl" className={reduced ? 'space-y-4 orm-reduced' : 'space-y-4'}>
        <OneRepMaxHero
          exerciseName={exerciseName}
          estimatedOneRm={estimatedOneRm}
          parsedWeight={parsedWeight}
          wholeReps={wholeReps}
          highContrast={highContrast}
          onOpenPlates={handleOpenPlates}
        />

        <OneRepMaxInputForm
          weightInput={weightInput}
          repsInput={repsInput}
          parsedWeight={parsedWeight}
          wholeReps={wholeReps}
          weightInvalid={weightInvalid}
          repsInvalid={repsInvalid}
          isRepsCapped={isRepsCapped}
          onWeightChange={setWeightInput}
          onRepsChange={setRepsInput}
          onAdjustWeight={handleAdjustWeight}
          onAdjustReps={handleAdjustReps}
        />

        <OneRepMaxZonesGrid
          repMaxRows={repMaxRows}
          stepKg={stepKg}
          highContrast={highContrast}
          onStepChange={onStepChange}
          onOpenPlates={handleOpenPlates}
        />
      </div>

      <PlateCalculatorOverlay
        isOpen={isOpen && plateTargetKg !== null}
        onClose={handleClosePlates}
        initialTarget={plateTargetKg ?? DEFAULT_WEIGHT_KG}
      />
    </>
  );
});

export const OneRepMaxCalculatorSheet = memo(function OneRepMaxCalculatorSheet({
  isOpen,
  onClose,
  initialWeight,
  initialReps,
  exerciseName,
}: OneRepMaxCalculatorSheetProps) {
  const reduced = useReducedMotion();
  const highContrast = useHighContrast();
  const [stepKg, setStepKg] = useState<RoundingStep>(0.5);

  const defaultWeightInput = formatKg(sanitizeInitialWeight(initialWeight));
  const defaultRepsInput = String(sanitizeInitialReps(initialReps));

  // Keying the sheet body by prefill inputs + unmounting when <Sheet> closes
  // resets weight/reps/plate state cleanly without cascading setState in useEffect.
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="מחשבון 1RM"
      ariaLabel="מחשבון 1RM וטבלת אחוזי עבודה"
      desktopSize="md"
    >
      <OneRepMaxSheetBody
        key={`${defaultWeightInput}:${defaultRepsInput}`}
        isOpen={isOpen}
        defaultWeightInput={defaultWeightInput}
        defaultRepsInput={defaultRepsInput}
        exerciseName={exerciseName}
        stepKg={stepKg}
        onStepChange={setStepKg}
        reduced={reduced}
        highContrast={highContrast}
      />
    </Sheet>
  );
});

export default OneRepMaxCalculatorSheet;
