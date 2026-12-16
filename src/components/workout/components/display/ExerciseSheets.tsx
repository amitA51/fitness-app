// ExerciseSheets — Lazy-loaded modal sheets & overlays for ExerciseDisplay.
// Each portal is gated on its `*Mounted` flag so closed sheets allocate nothing
// while dismissing sheets finish their exit animation cleanly.

import { Suspense, lazy, memo } from 'react';
import { KIND_SETUP } from '../../../../services/formCheck/moves';
import type { MoveKind } from '../../../../services/formCheck/rules';
import type { Exercise, RpeTag, SetSegment, WorkoutSet } from '../../../../types';
import { cameraSetLabel } from '../../../formCheck/setLabel';
import { ModalOverlay } from '../../../ui/ModalOverlay';
import type { IntervalResult } from '../../core/intervalTimer';
import type { SeedE1RMResult } from '../../core/rpeCalculator';
import type { SwapLibraryMeta } from '../../core/workoutTypes';
import type { WarmupSetPayload } from '../../overlays/WarmupSetsSheet';
import type { WorkoutTool } from '../WorkoutToolsSheet';

const AlternativesSheet = lazy(() => import('../AlternativesSheet'));
const DropSetSheet = lazy(() => import('../DropSetSheet'));
const IntervalTimer = lazy(() => import('../IntervalTimer'));
const RPEPicker = lazy(() => import('../RPEPicker'));
const SetEditBottomSheet = lazy(() => import('../SetEditBottomSheet'));
const WorkoutToolsSheet = lazy(() => import('../WorkoutToolsSheet'));
const FormCheckOverlay = lazy(() => import('../../../formCheck/FormCheckOverlay'));
const OneRepMaxCalculatorSheet = lazy(() => import('../../../strength/OneRepMaxCalculatorSheet'));
const WarmupSetsSheet = lazy(() => import('../../overlays/WarmupSetsSheet'));
const RpeLoadSheet = lazy(() => import('../../overlays/RpeLoadSheet'));

export interface WarmupSheetControl {
  isOpen: boolean;
  mounted: boolean;
  initialWorkingWeight: number;
  equipment?: string | undefined;
  targetReps?: number | undefined;
  hasExistingWarmups: boolean;
  onClose: () => void;
  onApplyWarmupSets: (sets: ReadonlyArray<WarmupSetPayload>) => void;
}

export interface RpeLoadSheetControl {
  isOpen: boolean;
  mounted: boolean;
  seed: SeedE1RMResult;
  equipment?: string | undefined;
  initialTargetReps: number;
  initialTargetRir: number;
  onClose: () => void;
  onApplyWeight?: ((weightKg: number) => void) | undefined;
}

export interface FormCheckWeightControl {
  value: number;
  onUp: () => void;
  onDown: () => void;
}

export interface ExerciseSheetsProps {
  exercise: Exercise;
  displaySetIndex: number;
  currentSet: WorkoutSet;
  weightIncrement: number;
  activeIsWarmup: boolean;
  isExerciseComplete: boolean;
  warmupCompleted: number;
  warmupTotal: number;
  workingCompleted: number;
  workingTotal: number;
  hasNextExercise: boolean;
  timedHold: boolean;
  canUseOneRmCalc: boolean;
  oneRmInitialWeight?: number | undefined;
  oneRmInitialReps?: number | undefined;
  formCheckKind: MoveKind | null;
  formCheckWeight?: FormCheckWeightControl | undefined;
  tools: WorkoutTool[];
  showFormCheck: boolean;
  formCheckMounted: boolean;
  onCloseFormCheck: () => void;
  showToolsSheet: boolean;
  toolsSheetMounted: boolean;
  onCloseToolsSheet: () => void;
  showOneRmCalc: boolean;
  oneRmCalcMounted: boolean;
  onCloseOneRmCalc: () => void;
  showIntervalTimer: boolean;
  intervalTimerMounted: boolean;
  onCloseIntervalTimer: () => void;
  showSetEditor: boolean;
  setEditorMounted: boolean;
  editTargetSetIndex: number | null;
  onCloseSetEditor: () => void;
  showRPEPicker: boolean;
  rpePickerMounted: boolean;
  onCloseRPEPicker: () => void;
  showDropSetSheet: boolean;
  dropSetSheetMounted: boolean;
  onCloseDropSetSheet: () => void;
  showAlternatives: boolean;
  alternativesMounted: boolean;
  onCloseAlternatives: () => void;
  onUpdateSet: (field: 'weight' | 'reps', value: number) => void;
  onCompleteSet: () => void;
  onNextExercise?: (() => void) | undefined;
  onEditSet?: ((setIndex: number, updates: Partial<WorkoutSet>) => void) | undefined;
  onUpdateRPE?: ((rpe: number | null) => void) | undefined;
  onUpdateRpeTag?: ((tag: RpeTag | null) => void) | undefined;
  onUpdateSetSegments?: ((setIndex: number, segments: SetSegment[]) => void) | undefined;
  onSwapExercise?:
    | ((exerciseId: string, newName: string, libraryMeta?: SwapLibraryMeta) => void)
    | undefined;
  onLogInterval?: ((result: IntervalResult) => void) | undefined;
  warmupSheet?: WarmupSheetControl | undefined;
  rpeLoadSheet?: RpeLoadSheetControl | undefined;
}

export const ExerciseSheets = memo<ExerciseSheetsProps>(
  ({
    exercise,
    displaySetIndex,
    currentSet,
    weightIncrement,
    activeIsWarmup,
    isExerciseComplete,
    warmupCompleted,
    warmupTotal,
    workingCompleted,
    workingTotal,
    hasNextExercise,
    timedHold,
    canUseOneRmCalc,
    oneRmInitialWeight,
    oneRmInitialReps,
    formCheckKind,
    formCheckWeight,
    tools,
    showFormCheck,
    formCheckMounted,
    onCloseFormCheck,
    showToolsSheet,
    toolsSheetMounted,
    onCloseToolsSheet,
    showOneRmCalc,
    oneRmCalcMounted,
    onCloseOneRmCalc,
    showIntervalTimer,
    intervalTimerMounted,
    onCloseIntervalTimer,
    showSetEditor,
    setEditorMounted,
    editTargetSetIndex,
    onCloseSetEditor,
    showRPEPicker,
    rpePickerMounted,
    onCloseRPEPicker,
    showDropSetSheet,
    dropSetSheetMounted,
    onCloseDropSetSheet,
    showAlternatives,
    alternativesMounted,
    onCloseAlternatives,
    onUpdateSet,
    onCompleteSet,
    onNextExercise,
    onEditSet,
    onUpdateRPE,
    onUpdateRpeTag,
    onUpdateSetSegments,
    onSwapExercise,
    onLogInterval,
    warmupSheet,
    rpeLoadSheet,
  }) => (
    <>
      {formCheckMounted && (
        <Suspense fallback={null}>
          <FormCheckOverlay
            isOpen={showFormCheck}
            onClose={onCloseFormCheck}
            exerciseName={exercise.name || ''}
            exerciseId={exercise.id}
            setIndex={displaySetIndex}
            setNumber={
              (exercise.sets ?? []).slice(0, displaySetIndex + 1).filter((s) => !s.isWarmup).length
            }
            warmup={activeIsWarmup}
            setLabel={cameraSetLabel({
              isComplete: isExerciseComplete,
              isWarmup: activeIsWarmup,
              warmupDone: warmupCompleted,
              warmupTotal,
              workingDone: workingCompleted,
              workingTotal,
            })}
            weight={formCheckWeight}
            kind={formCheckKind}
            canLog={!isExerciseComplete}
            onNext={hasNextExercise ? onNextExercise : undefined}
            onCount={(value) => {
              // Holds (plank) are logged in seconds, everything else in reps.
              if (timedHold || (formCheckKind && KIND_SETUP[formCheckKind].hold)) {
                onEditSet?.(displaySetIndex, { duration: value });
              } else {
                onUpdateSet('reps', value);
              }
            }}
            onCompleteSet={onCompleteSet}
          />
        </Suspense>
      )}

      {toolsSheetMounted && (
        <Suspense fallback={null}>
          <WorkoutToolsSheet
            isOpen={showToolsSheet}
            onClose={onCloseToolsSheet}
            exerciseName={exercise.name || ''}
            tools={tools}
          />
        </Suspense>
      )}

      {canUseOneRmCalc && oneRmCalcMounted && (
        <Suspense fallback={null}>
          <OneRepMaxCalculatorSheet
            isOpen={showOneRmCalc}
            onClose={onCloseOneRmCalc}
            initialWeight={oneRmInitialWeight}
            initialReps={oneRmInitialReps}
            exerciseName={exercise.name || undefined}
          />
        </Suspense>
      )}

      {warmupSheet?.mounted && (
        <Suspense fallback={null}>
          <WarmupSetsSheet
            isOpen={warmupSheet.isOpen}
            onClose={warmupSheet.onClose}
            exerciseName={exercise.name || ''}
            initialWorkingWeight={warmupSheet.initialWorkingWeight}
            equipment={warmupSheet.equipment}
            targetReps={warmupSheet.targetReps}
            hasExistingWarmups={warmupSheet.hasExistingWarmups}
            onApplyWarmupSets={warmupSheet.onApplyWarmupSets}
          />
        </Suspense>
      )}

      {rpeLoadSheet?.mounted && (
        <Suspense fallback={null}>
          <RpeLoadSheet
            isOpen={rpeLoadSheet.isOpen}
            onClose={rpeLoadSheet.onClose}
            exerciseName={exercise.name || ''}
            seed={rpeLoadSheet.seed}
            equipment={rpeLoadSheet.equipment}
            initialTargetReps={rpeLoadSheet.initialTargetReps}
            initialTargetRir={rpeLoadSheet.initialTargetRir}
            onApplyWeight={rpeLoadSheet.onApplyWeight}
          />
        </Suspense>
      )}

      {onLogInterval && intervalTimerMounted && (
        <ModalOverlay
          isOpen={showIntervalTimer}
          onClose={onCloseIntervalTimer}
          variant="fullscreen"
          zLevel="extreme"
          closeOnBackdropClick={false}
          ariaLabel="טיימר אינטרוולים"
        >
          <div className="w-full h-[100dvh]">
            <Suspense fallback={null}>
              <IntervalTimer
                onClose={onCloseIntervalTimer}
                onSave={(result) => {
                  onLogInterval(result);
                  onCloseIntervalTimer();
                }}
              />
            </Suspense>
          </div>
        </ModalOverlay>
      )}

      {onEditSet && setEditorMounted && (
        <Suspense fallback={null}>
          <SetEditBottomSheet
            isOpen={showSetEditor}
            sets={exercise.sets || []}
            exerciseName={exercise.name || ''}
            initialEditIndex={editTargetSetIndex}
            onClose={onCloseSetEditor}
            onUpdateSet={onEditSet}
          />
        </Suspense>
      )}

      {onUpdateRPE && rpePickerMounted && (
        <Suspense fallback={null}>
          <RPEPicker
            isOpen={showRPEPicker}
            currentValue={currentSet.rpe}
            targetRPE={
              exercise.programExtras?.rpeTarget !== undefined
                ? String(exercise.programExtras.rpeTarget)
                : undefined
            }
            onSelect={onUpdateRPE}
            currentTag={currentSet.rpeTag}
            onSelectTag={onUpdateRpeTag}
            onClose={onCloseRPEPicker}
          />
        </Suspense>
      )}

      {onUpdateSetSegments && dropSetSheetMounted && (
        <Suspense fallback={null}>
          <DropSetSheet
            isOpen={showDropSetSheet}
            set={currentSet}
            setIndex={displaySetIndex}
            exerciseName={exercise.name || ''}
            weightIncrement={weightIncrement}
            onSave={(segments) => onUpdateSetSegments(displaySetIndex, segments)}
            onClose={onCloseDropSetSheet}
          />
        </Suspense>
      )}

      {onSwapExercise && alternativesMounted && (
        <Suspense fallback={null}>
          <AlternativesSheet
            isOpen={showAlternatives}
            alternatives={exercise.programExtras?.alternatives ?? []}
            exerciseName={exercise.name || ''}
            onSelect={(alt) => onSwapExercise(exercise.id, alt)}
            onSelectFromLibrary={(libEx) =>
              onSwapExercise(exercise.id, libEx.name ?? '', {
                muscleGroup: libEx.muscleGroup,
                targetMuscle: libEx.targetMuscle,
                secondaryMuscles: libEx.secondaryMuscles,
                equipment: libEx.equipment,
                tutorialText: libEx.tutorialText,
                instructions: libEx.instructions,
                primaryMuscle: libEx.primaryMuscle,
                mechanic: libEx.mechanic,
                force: libEx.force,
                level: libEx.level,
              })
            }
            onClose={onCloseAlternatives}
          />
        </Suspense>
      )}
    </>
  )
);

ExerciseSheets.displayName = 'ExerciseSheets';
