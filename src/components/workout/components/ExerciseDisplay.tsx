// ExerciseDisplay - Fresh Steel v2 Active Workout Layout
// Orchestrates ExerciseHeaderCard, DesktopExerciseBody / MobileExerciseBody,
// and lazy-loaded ExerciseSheets.

import { Suspense, lazy, memo, useCallback, useMemo, useRef, useState } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { useIsDesktop } from '../../../hooks/useMediaQuery';
import { useMountWhileOpen } from '../../../hooks/useMountWhileOpen';
import { formCheckKindFor } from '../../../services/formCheck/moves';
import type { WorkoutSet } from '../../../types';
import { resolveCardioActivity } from '../../../utils/cardio/session';
import { isBarbellExercise } from '../../../utils/plateCalculator';
import { splitExerciseName } from '../core/exerciseDisplayName';
import { isBodyweightExercise, isTimedHoldExercise } from '../core/exerciseModes';
import type { SupersetGroup } from '../core/workoutTypes';
import { usePreviousSetData } from '../hooks/usePreviousSetData';
import { useProgressionSuggestion } from '../hooks/useProgressionSuggestion';
import { useWeightTypoGuard } from '../hooks/useWeightTypoGuard';
import type { WorkoutTool } from './WorkoutToolsSheet';
import { ExerciseHeaderCard } from './display/ExerciseHeaderCard';
import { ExerciseSheets } from './display/ExerciseSheets';
import { MobileExerciseBody } from './display/MobileExerciseBody';
import { buildWorkoutTools } from './display/buildWorkoutTools';
import type { ExerciseDisplayProps } from './display/types';
import { useExercisePowerTools } from './display/useExercisePowerTools';

const DesktopExerciseBody = lazy(() =>
  import('./display/DesktopExerciseBody').then((mod) => ({ default: mod.DesktopExerciseBody }))
);

export type { ExerciseDisplayProps } from './display/types';

const EMPTY_SUPERSETS: SupersetGroup[] = [];

const ExerciseDisplay = memo<ExerciseDisplayProps>(
  ({
    exercise,
    displaySetIndex,
    currentSet,
    prInfo,
    onUpdateSet,
    onCompleteSet,
    onAddSet,
    onNextExercise,
    hasNextExercise = false,
    onOpenNumpad,
    onEditSet,
    onUpdateRPE,
    onUpdateRpeTag,
    onUndo,
    onSkipSet,
    onUpdateSetSegments,
    showGhostValues = true,
    enableQuickWeightButtons = true,
    enableQuickRepsButtons = true,
    weightIncrement = 2.5,
    supersetGroups = EMPTY_SUPERSETS,
    onCreateSuperset,
    onRemoveSuperset,
    onToggleTechnique,
    onOpenPlateCalc,
    onAddWarmupRamp,
    onPrependWarmupSets,
    onSwapExercise,
    onOpenAICoach,
    equipment,
    onLogInterval,
    onDeleteSet,
  }) => {
    const isDesktop = useIsDesktop();
    const haptics = useHapticFeedback();

    // Sheet visibility & exit-animation mount gates (closed sheets cost zero renders).
    const [showSetEditor, setShowSetEditor] = useState(false);
    const [editTargetSetIndex, setEditTargetSetIndex] = useState<number | null>(null);
    const [showRPEPicker, setShowRPEPicker] = useState(false);
    const [showAlternatives, setShowAlternatives] = useState(false);
    const [showDropSetSheet, setShowDropSetSheet] = useState(false);
    const [showToolsSheet, setShowToolsSheet] = useState(false);
    const [showIntervalTimer, setShowIntervalTimer] = useState(false);
    const [showFormCheck, setShowFormCheck] = useState(false);
    const [showOneRmCalc, setShowOneRmCalc] = useState(false);
    const [loadOpenFor, setLoadOpenFor] = useState<string | null>(null);

    const toolsSheetMounted = useMountWhileOpen(showToolsSheet);
    const setEditorMounted = useMountWhileOpen(showSetEditor);
    const rpePickerMounted = useMountWhileOpen(showRPEPicker);
    const dropSetSheetMounted = useMountWhileOpen(showDropSetSheet);
    const alternativesMounted = useMountWhileOpen(showAlternatives);
    const intervalTimerMounted = useMountWhileOpen(showIntervalTimer);
    const formCheckMounted = useMountWhileOpen(showFormCheck);
    const oneRmCalcMounted = useMountWhileOpen(showOneRmCalc);

    const { previousSet, previousSets, showGhostWeight, showGhostReps } = usePreviousSetData(
      exercise.name,
      displaySetIndex,
      currentSet,
      showGhostValues,
      exercise.sets
    );

    // Non-blocking toast with one-tap revert when typed weight is an obvious outlier.
    const setsRef = useRef(exercise.sets);
    setsRef.current = exercise.sets;
    const revertWeight = useCallback(
      (setId: string, w: number) => {
        const idx = setsRef.current?.findIndex((s) => s.id === setId) ?? -1;
        if (idx === displaySetIndex || idx < 0 || !onEditSet) onUpdateSet('weight', w);
        else onEditSet(idx, { weight: w });
      },
      [displaySetIndex, onEditSet, onUpdateSet]
    );
    useWeightTypoGuard({
      setId: currentSet.id,
      weight: currentSet.weight,
      previousSets,
      onRevert: revertWeight,
    });

    const {
      totalSets,
      completedSetsCount,
      warmupIndices,
      workingTotal,
      workingCompleted,
      warmupTotal,
      warmupCompleted,
      remainingWorkingIndices,
    } = useMemo(() => {
      const sets = exercise.sets ?? [];
      const warmups = new Set<number>();
      const remaining: number[] = [];
      let done = 0;
      let wTotal = 0;
      let wDone = 0;
      let uTotal = 0;
      let uDone = 0;

      for (let i = 0; i < sets.length; i++) {
        const s = sets[i];
        if (!s) continue;
        const isDone = Boolean(s.completedAt);
        if (isDone) done++;
        if (s.isWarmup) {
          warmups.add(i);
          uTotal++;
          if (isDone) uDone++;
        } else {
          wTotal++;
          if (isDone) wDone++;
          else remaining.push(i);
        }
      }

      return {
        totalSets: sets.length,
        completedSetsCount: done,
        warmupIndices: warmups,
        workingTotal: wTotal,
        workingCompleted: wDone,
        warmupTotal: uTotal,
        warmupCompleted: uDone,
        remainingWorkingIndices: remaining,
      };
    }, [exercise.sets]);

    const activeIsWarmup = exercise.sets?.[displaySetIndex]?.isWarmup ?? false;
    const cardioActivity = resolveCardioActivity(exercise);
    const timedHold = !cardioActivity && isTimedHoldExercise(exercise);
    const resolvedEquipment = equipment ?? exercise.equipment;
    const loadOptional =
      isBodyweightExercise({ equipment: resolvedEquipment }) || (timedHold && !resolvedEquipment);
    const showLoadCard =
      !loadOptional ||
      loadOpenFor === exercise.id ||
      (currentSet.weight ?? 0) > 0 ||
      (previousSet?.weight ?? 0) > 0;

    // Smart progression suggestion for today's working sets (steps aside on warmups/cardio/holds).
    const suggestion = useProgressionSuggestion({
      exerciseName: exercise.name,
      equipment: resolvedEquipment,
      repRange: exercise.programExtras?.repRange,
      workingSets: workingTotal,
      prescribedWeight: exercise.targetWeight,
    });
    const showSuggestion = suggestion !== null && !activeIsWarmup && !cardioActivity && !timedHold;
    const suggestionApplied =
      suggestion !== null &&
      (suggestion.weight == null || currentSet.weight === suggestion.weight) &&
      (suggestion.reps == null || currentSet.reps === suggestion.reps);

    const handleApplySuggestion = useCallback(() => {
      if (!suggestion) return;
      haptics.impact('light');
      if (suggestion.weight != null) onUpdateSet('weight', suggestion.weight);
      if (suggestion.reps != null) onUpdateSet('reps', suggestion.reps);
    }, [suggestion, onUpdateSet, haptics]);

    const suggestionAppliedAll = useMemo(() => {
      if (!suggestion || remainingWorkingIndices.length === 0) return false;
      const sets = exercise.sets ?? [];
      return remainingWorkingIndices.every((idx) => {
        const s = sets[idx];
        if (!s) return false;
        const wOk = suggestion.weight == null || s.weight === suggestion.weight;
        const rOk = suggestion.reps == null || s.reps === suggestion.reps;
        return wOk && rOk;
      });
    }, [suggestion, remainingWorkingIndices, exercise.sets]);

    const handleApplySuggestionAll = useCallback(() => {
      if (!suggestion) return;
      haptics.impact('medium');
      if (suggestion.weight != null) onUpdateSet('weight', suggestion.weight);
      if (suggestion.reps != null) onUpdateSet('reps', suggestion.reps);
      if (!onEditSet) return;
      const patch: Partial<WorkoutSet> = {};
      if (suggestion.weight != null) patch.weight = suggestion.weight;
      if (suggestion.reps != null) patch.reps = suggestion.reps;
      if (Object.keys(patch).length === 0) return;
      for (const idx of remainingWorkingIndices) {
        if (idx === displaySetIndex) continue;
        onEditSet(idx, patch);
      }
    }, [suggestion, onUpdateSet, onEditSet, remainingWorkingIndices, displaySetIndex, haptics]);

    const effectiveWorkingWeight =
      (currentSet.weight ?? 0) || suggestion?.weight || previousSet?.weight || 0;
    const isBarbell = useMemo(
      () => isBarbellExercise({ name: exercise.name, equipment: resolvedEquipment }),
      [exercise.name, resolvedEquipment]
    );
    const minWarmupWeight = isBarbell ? 40 : 20;
    const hasWarmups = warmupTotal > 0;
    const isExerciseComplete = totalSets > 0 && completedSetsCount >= totalSets;

    const hasPreviousValue =
      !cardioActivity &&
      Boolean(previousSet) &&
      Boolean(previousSet?.weight || previousSet?.reps || (timedHold && previousSet?.duration));

    const canCopyPreviousBoth =
      hasPreviousValue &&
      Boolean(previousSet) &&
      !timedHold &&
      ((previousSet?.weight ?? 0) > 0 || (previousSet?.reps ?? 0) > 0) &&
      (currentSet.weight !== (previousSet?.weight ?? 0) ||
        currentSet.reps !== (previousSet?.reps ?? 0));

    const handleCopyPreviousBoth = useCallback(() => {
      if (!previousSet) return;
      haptics.impact('light');
      if (previousSet.weight && previousSet.weight > 0) {
        onUpdateSet('weight', previousSet.weight);
      }
      if (previousSet.reps && previousSet.reps > 0) {
        onUpdateSet('reps', previousSet.reps);
      }
    }, [previousSet, onUpdateSet, haptics]);

    const handleSelectSetFromProgress = useCallback(
      (setIndex: number) => {
        if (!onEditSet || cardioActivity || timedHold) return;
        haptics.tap();
        setEditTargetSetIndex(setIndex);
        setShowSetEditor(true);
      },
      [onEditSet, cardioActivity, timedHold, haptics]
    );

    const coachWeight =
      typeof exercise.targetWeight === 'number' && exercise.targetWeight > 0
        ? exercise.targetWeight
        : undefined;
    const showCoachWeightMark =
      coachWeight !== undefined &&
      !isExerciseComplete &&
      !activeIsWarmup &&
      !cardioActivity &&
      currentSet.weight === coachWeight;

    const isInSuperset = useMemo(() => {
      if (!exercise?.id || supersetGroups.length === 0) return false;
      return supersetGroups.some((g) => g.exercises.includes(exercise.id));
    }, [exercise?.id, supersetGroups]);

    const handleRepsTap = useCallback(() => onOpenNumpad('reps'), [onOpenNumpad]);
    const handleIncrementReps = useCallback(
      () => onUpdateSet('reps', (currentSet.reps || 0) + 1),
      [currentSet.reps, onUpdateSet]
    );
    const handleDecrementReps = useCallback(
      () => onUpdateSet('reps', Math.max(0, (currentSet.reps || 0) - 1)),
      [currentSet.reps, onUpdateSet]
    );
    const handleWeightTap = useCallback(() => onOpenNumpad('weight'), [onOpenNumpad]);
    const handleIncrementWeight = useCallback(
      () => onUpdateSet('weight', (currentSet.weight || 0) + weightIncrement),
      [currentSet.weight, onUpdateSet, weightIncrement]
    );
    const handleDecrementWeight = useCallback(
      () => onUpdateSet('weight', Math.max(0, (currentSet.weight || 0) - weightIncrement)),
      [currentSet.weight, onUpdateSet, weightIncrement]
    );
    const handleCommitGhostWeight = useCallback(
      (v: number) => onUpdateSet('weight', v),
      [onUpdateSet]
    );
    const handleCommitGhostReps = useCallback((v: number) => onUpdateSet('reps', v), [onUpdateSet]);

    const handleLightHaptic = useCallback(() => haptics.impact('light'), [haptics]);
    const handleMediumHaptic = useCallback(() => haptics.impact('medium'), [haptics]);
    const handleOpenFormCheck = useCallback(() => {
      haptics.impact('light');
      setShowFormCheck(true);
    }, [haptics]);
    const handleOpenOneRmCalc = useCallback(() => {
      haptics.impact('light');
      setShowOneRmCalc(true);
    }, [haptics]);
    const handleOpenAlternatives = useCallback(() => setShowAlternatives(true), []);
    const handleOpenToolsSheet = useCallback(() => setShowToolsSheet(true), []);
    const handleOpenIntervalTimer = useCallback(() => setShowIntervalTimer(true), []);
    const handleOpenRpePicker = useCallback(() => setShowRPEPicker(true), []);
    const handleOpenDropSetSheet = useCallback(() => setShowDropSetSheet(true), []);
    const handleOpenSetEditor = useCallback(() => {
      setEditTargetSetIndex(null);
      setShowSetEditor(true);
    }, []);
    const handleOpenLoad = useCallback(() => {
      haptics.impact('light');
      setLoadOpenFor(exercise.id);
    }, [exercise.id, haptics]);
    const handleCloseSetEditor = useCallback(() => {
      setShowSetEditor(false);
      setEditTargetSetIndex(null);
    }, []);
    const handleCloseFormCheck = useCallback(() => setShowFormCheck(false), []);
    const handleCloseToolsSheet = useCallback(() => setShowToolsSheet(false), []);
    const handleCloseOneRmCalc = useCallback(() => setShowOneRmCalc(false), []);
    const handleCloseIntervalTimer = useCallback(() => setShowIntervalTimer(false), []);
    const handleCloseRPEPicker = useCallback(() => setShowRPEPicker(false), []);
    const handleCloseDropSetSheet = useCallback(() => setShowDropSetSheet(false), []);
    const handleCloseAlternatives = useCallback(() => setShowAlternatives(false), []);

    const canAddWarmupRamp =
      Boolean(onAddWarmupRamp) &&
      !isExerciseComplete &&
      !cardioActivity &&
      !timedHold &&
      !hasWarmups &&
      effectiveWorkingWeight >= minWarmupWeight;

    const canUseOneRmCalc = !cardioActivity && !timedHold;
    const oneRmInitialWeight =
      (currentSet.weight ?? 0) > 0
        ? currentSet.weight
        : (previousSet?.weight ?? 0) > 0
          ? previousSet?.weight
          : undefined;
    const oneRmInitialReps =
      (currentSet.reps ?? 0) > 0
        ? currentSet.reps
        : (previousSet?.reps ?? 0) > 0
          ? previousSet?.reps
          : undefined;

    const baselineWeight = (currentSet.weight ?? 0) || (previousSet?.weight ?? 0);
    const hasLowReadinessLoadCut =
      showSuggestion &&
      suggestion !== null &&
      typeof suggestion.weight === 'number' &&
      baselineWeight > 0 &&
      suggestion.weight < baselineWeight;

    const powerTools = useExercisePowerTools({
      exercise,
      currentSet,
      previousSets,
      resolvedEquipment,
      effectiveWorkingWeight,
      hasWarmups,
      isExerciseComplete,
      activeIsWarmup,
      cardioActivity,
      timedHold,
      showCoachWeightMark,
      suppressOverloadGoal: hasLowReadinessLoadCut,
      onUpdateSet,
      onPrependWarmupSets,
      onAddWarmupRamp,
      onLightHaptic: handleLightHaptic,
    });

    const hasAnyTools = Boolean(
      (onToggleTechnique && !isExerciseComplete && !cardioActivity) ||
        (onUpdateRPE && !isExerciseComplete) ||
        (onUpdateSetSegments && currentSet.isDropSet) ||
        (completedSetsCount > 0 && onEditSet && !cardioActivity && !timedHold) ||
        canAddWarmupRamp ||
        powerTools.canUseWarmupGenerator ||
        canUseOneRmCalc ||
        powerTools.canUseRpeLoadCalc ||
        (onOpenPlateCalc && !cardioActivity && !loadOptional) ||
        (isInSuperset && onRemoveSuperset) ||
        onCreateSuperset ||
        onLogInterval
    );

    const tools: WorkoutTool[] = useMemo(() => {
      if (!showToolsSheet && !toolsSheetMounted) return [];
      return buildWorkoutTools({
        exercise,
        currentSet,
        isExerciseComplete,
        cardioActivity,
        timedHold,
        completedSetsCount,
        canAddWarmupRamp,
        canUseWarmupGenerator: powerTools.canUseWarmupGenerator,
        canUseOneRmCalc,
        canUseRpeLoadCalc: powerTools.canUseRpeLoadCalc,
        effectiveWorkingWeight,
        loadOptional,
        isInSuperset,
        hasOnUpdateSetSegments: Boolean(onUpdateSetSegments),
        hasOnEditSet: Boolean(onEditSet),
        hasOnUpdateRPE: Boolean(onUpdateRPE),
        hasOnLogInterval: Boolean(onLogInterval),
        onToggleTechnique,
        onAddWarmupRamp,
        onOpenWarmupSheet: powerTools.openWarmupSheet,
        onOpenPlateCalc,
        onRemoveSuperset,
        onCreateSuperset,
        onOpenRpePicker: handleOpenRpePicker,
        onOpenRpeLoadSheet: powerTools.openRpeLoadSheet,
        onOpenDropSetSheet: handleOpenDropSetSheet,
        onOpenSetEditor: handleOpenSetEditor,
        onOpenOneRmCalc: handleOpenOneRmCalc,
        onOpenIntervalTimer: handleOpenIntervalTimer,
        onMediumHaptic: handleMediumHaptic,
      });
    }, [
      showToolsSheet,
      toolsSheetMounted,
      exercise,
      currentSet,
      isExerciseComplete,
      cardioActivity,
      timedHold,
      completedSetsCount,
      canAddWarmupRamp,
      powerTools.canUseWarmupGenerator,
      canUseOneRmCalc,
      powerTools.canUseRpeLoadCalc,
      effectiveWorkingWeight,
      loadOptional,
      isInSuperset,
      onUpdateSetSegments,
      onEditSet,
      onUpdateRPE,
      onLogInterval,
      onToggleTechnique,
      onAddWarmupRamp,
      powerTools.openWarmupSheet,
      onOpenPlateCalc,
      onRemoveSuperset,
      onCreateSuperset,
      handleOpenRpePicker,
      powerTools.openRpeLoadSheet,
      handleOpenDropSetSheet,
      handleOpenSetEditor,
      handleOpenOneRmCalc,
      handleOpenIntervalTimer,
      handleMediumHaptic,
    ]);

    const showWarmupChip = workingCompleted === 0 && canAddWarmupRamp;
    const showAlternativesChip =
      workingCompleted === 0 && Boolean(onSwapExercise) && !isExerciseComplete;
    const showInlineAddSet = !isExerciseComplete && Boolean(onAddSet);
    const showUndoChip = completedSetsCount > 0 && Boolean(onUndo);
    const showAiChip = Boolean(onOpenAICoach);
    const formCheckKind = cardioActivity ? null : formCheckKindFor(exercise.name);
    const showFormCheckChip = Boolean(formCheckKind) && !isExerciseComplete;

    const formCheckWeight = useMemo(
      () =>
        showLoadCard && !cardioActivity && !isExerciseComplete
          ? {
              value: currentSet.weight || 0,
              onUp: handleIncrementWeight,
              onDown: handleDecrementWeight,
            }
          : undefined,
      [
        showLoadCard,
        cardioActivity,
        isExerciseComplete,
        currentSet.weight,
        handleIncrementWeight,
        handleDecrementWeight,
      ]
    );

    const parsedName = useMemo(() => splitExerciseName(exercise.name), [exercise.name]);
    const canSelectProgressSet = Boolean(onEditSet && !cardioActivity && !timedHold);
    const anySheetMounted =
      formCheckMounted ||
      toolsSheetMounted ||
      (canUseOneRmCalc && oneRmCalcMounted) ||
      Boolean(powerTools.warmupSheet.mounted) ||
      Boolean(powerTools.rpeLoadSheet.mounted) ||
      (Boolean(onLogInterval) && intervalTimerMounted) ||
      (Boolean(onEditSet) && setEditorMounted) ||
      (Boolean(onUpdateRPE) && rpePickerMounted) ||
      (Boolean(onUpdateSetSegments) && dropSetSheetMounted) ||
      (Boolean(onSwapExercise) && alternativesMounted);

    return (
      <div
        className="flex flex-col w-full h-full flex-1 overflow-hidden"
        style={{ background: 'var(--fs-bg)' }}
      >
        <ExerciseHeaderCard
          exercise={exercise}
          parsedName={parsedName}
          isDesktop={isDesktop}
          isExerciseComplete={isExerciseComplete}
          showCoachWeightMark={showCoachWeightMark}
          prInfo={prInfo}
          showFormCheckChip={showFormCheckChip}
          showAiChip={showAiChip}
          canUseOneRmCalc={canUseOneRmCalc}
          cardioActivity={cardioActivity}
          loadOptional={loadOptional}
          showAlternativesChip={showAlternativesChip}
          isInSuperset={isInSuperset}
          displaySetIndex={displaySetIndex}
          totalSets={totalSets}
          completedSetsCount={completedSetsCount}
          warmupIndices={warmupIndices}
          workingTotal={workingTotal}
          workingCompleted={workingCompleted}
          warmupTotal={warmupTotal}
          warmupCompleted={warmupCompleted}
          activeIsWarmup={activeIsWarmup}
          onOpenFormCheck={handleOpenFormCheck}
          onOpenAICoach={onOpenAICoach}
          onOpenOneRmCalc={handleOpenOneRmCalc}
          onOpenPlateCalc={onOpenPlateCalc}
          onOpenAlternatives={handleOpenAlternatives}
          onCreateSuperset={onCreateSuperset}
          onRemoveSuperset={onRemoveSuperset}
          onOpenIntervalTimer={onLogInterval ? handleOpenIntervalTimer : undefined}
          onSelectSetFromProgress={canSelectProgressSet ? handleSelectSetFromProgress : undefined}
          overloadGoal={powerTools.overloadGoal}
          onOpenWarmupSheet={
            powerTools.canUseWarmupGenerator ? powerTools.openWarmupSheet : undefined
          }
          onOpenRpeLoadSheet={
            powerTools.canUseRpeLoadCalc ? powerTools.openRpeLoadSheet : undefined
          }
        />

        {/* Scrollable set-logging panel — pan-x + pan-y lets descendant horizontal scrollers drag freely */}
        <div
          className="p-3.5 lg:px-6 lg:py-2.5 flex-1 overflow-y-auto flex flex-col overscroll-contain"
          style={{ touchAction: 'pan-x pan-y' }}
        >
          {isDesktop && !cardioActivity && !timedHold && onEditSet ? (
            <Suspense fallback={<div className="w-full min-h-[260px]" aria-hidden="true" />}>
              <DesktopExerciseBody
                exercise={exercise}
                displaySetIndex={displaySetIndex}
                currentSet={currentSet}
                previousSet={previousSet}
                previousSets={previousSets}
                showGhostValues={showGhostValues}
                hasPreviousValue={hasPreviousValue}
                canCopyPreviousBoth={canCopyPreviousBoth}
                showSuggestion={showSuggestion}
                suggestion={suggestion}
                suggestionApplied={suggestionApplied}
                suggestionAppliedAll={suggestionAppliedAll}
                remainingWorkingSetsCount={remainingWorkingIndices.length}
                isExerciseComplete={isExerciseComplete}
                workingCompleted={workingCompleted}
                workingTotal={workingTotal}
                hasNextExercise={hasNextExercise}
                loadOptional={loadOptional}
                showLoadCard={showLoadCard}
                weightIncrement={weightIncrement}
                resolvedEquipment={resolvedEquipment}
                onCopyPreviousBoth={handleCopyPreviousBoth}
                onApplySuggestion={handleApplySuggestion}
                onApplySuggestionAll={handleApplySuggestionAll}
                onOpenLoadColumn={handleOpenLoad}
                onUpdateSet={onUpdateSet}
                onEditSet={onEditSet}
                onCompleteSet={onCompleteSet}
                onAddSet={onAddSet}
                onDeleteSet={onDeleteSet}
                onUndo={onUndo}
                onSkipSet={onSkipSet}
                onToggleTechnique={onToggleTechnique}
                onAddWarmupRamp={onAddWarmupRamp}
                onNextExercise={onNextExercise}
              />
            </Suspense>
          ) : (
            <MobileExerciseBody
              exercise={exercise}
              displaySetIndex={displaySetIndex}
              currentSet={currentSet}
              previousSet={previousSet}
              showGhostWeight={showGhostWeight}
              showGhostReps={showGhostReps}
              cardioActivity={cardioActivity}
              timedHold={timedHold}
              loadOptional={loadOptional}
              showLoadCard={showLoadCard}
              resolvedEquipment={resolvedEquipment}
              weightIncrement={weightIncrement}
              enableQuickWeightButtons={enableQuickWeightButtons}
              enableQuickRepsButtons={enableQuickRepsButtons}
              activeIsWarmup={activeIsWarmup}
              isExerciseComplete={isExerciseComplete}
              workingCompleted={workingCompleted}
              workingTotal={workingTotal}
              hasNextExercise={hasNextExercise}
              hasPreviousValue={hasPreviousValue}
              canCopyPreviousBoth={canCopyPreviousBoth}
              showSuggestion={showSuggestion}
              suggestion={suggestion}
              suggestionApplied={suggestionApplied}
              suggestionAppliedAll={suggestionAppliedAll}
              remainingWorkingSetsCount={remainingWorkingIndices.length}
              effectiveWorkingWeight={effectiveWorkingWeight}
              showFormCheckChip={showFormCheckChip}
              showWarmupChip={showWarmupChip}
              showAlternativesChip={showAlternativesChip}
              showInlineAddSet={showInlineAddSet}
              showAiChip={showAiChip}
              hasAnyTools={hasAnyTools}
              showUndoChip={showUndoChip}
              onAddSet={onAddSet}
              onNextExercise={onNextExercise}
              onSkipSet={onSkipSet}
              onEditSet={onEditSet}
              onTapWeight={handleWeightTap}
              onTapReps={handleRepsTap}
              onIncrementWeight={handleIncrementWeight}
              onDecrementWeight={handleDecrementWeight}
              onIncrementReps={handleIncrementReps}
              onDecrementReps={handleDecrementReps}
              onCommitGhostWeight={handleCommitGhostWeight}
              onCommitGhostReps={handleCommitGhostReps}
              onCopyPreviousBoth={handleCopyPreviousBoth}
              onSelectCompletedSet={onEditSet ? handleSelectSetFromProgress : undefined}
              onOpenPlateCalc={onOpenPlateCalc}
              onOpenLoadCard={handleOpenLoad}
              onApplySuggestion={handleApplySuggestion}
              onApplySuggestionAll={handleApplySuggestionAll}
              onOpenFormCheck={handleOpenFormCheck}
              onAddWarmupRamp={onAddWarmupRamp}
              onOpenAlternatives={handleOpenAlternatives}
              onOpenAICoach={onOpenAICoach}
              onOpenToolsSheet={handleOpenToolsSheet}
              onUndo={onUndo}
              onLightHaptic={handleLightHaptic}
              onMediumHaptic={handleMediumHaptic}
            />
          )}
        </div>

        {anySheetMounted && (
          <ExerciseSheets
            exercise={exercise}
            displaySetIndex={displaySetIndex}
            currentSet={currentSet}
            weightIncrement={weightIncrement}
            activeIsWarmup={activeIsWarmup}
            isExerciseComplete={isExerciseComplete}
            warmupCompleted={warmupCompleted}
            warmupTotal={warmupTotal}
            workingCompleted={workingCompleted}
            workingTotal={workingTotal}
            hasNextExercise={hasNextExercise}
            timedHold={timedHold}
            canUseOneRmCalc={canUseOneRmCalc}
            oneRmInitialWeight={oneRmInitialWeight}
            oneRmInitialReps={oneRmInitialReps}
            formCheckKind={formCheckKind}
            formCheckWeight={formCheckWeight}
            tools={tools}
            showFormCheck={showFormCheck}
            formCheckMounted={formCheckMounted}
            onCloseFormCheck={handleCloseFormCheck}
            showToolsSheet={showToolsSheet}
            toolsSheetMounted={toolsSheetMounted}
            onCloseToolsSheet={handleCloseToolsSheet}
            showOneRmCalc={showOneRmCalc}
            oneRmCalcMounted={oneRmCalcMounted}
            onCloseOneRmCalc={handleCloseOneRmCalc}
            showIntervalTimer={showIntervalTimer}
            intervalTimerMounted={intervalTimerMounted}
            onCloseIntervalTimer={handleCloseIntervalTimer}
            showSetEditor={showSetEditor}
            setEditorMounted={setEditorMounted}
            editTargetSetIndex={editTargetSetIndex}
            onCloseSetEditor={handleCloseSetEditor}
            showRPEPicker={showRPEPicker}
            rpePickerMounted={rpePickerMounted}
            onCloseRPEPicker={handleCloseRPEPicker}
            showDropSetSheet={showDropSetSheet}
            dropSetSheetMounted={dropSetSheetMounted}
            onCloseDropSetSheet={handleCloseDropSetSheet}
            showAlternatives={showAlternatives}
            alternativesMounted={alternativesMounted}
            onCloseAlternatives={handleCloseAlternatives}
            onUpdateSet={onUpdateSet}
            onCompleteSet={onCompleteSet}
            onNextExercise={onNextExercise}
            onEditSet={onEditSet}
            onUpdateRPE={onUpdateRPE}
            onUpdateRpeTag={onUpdateRpeTag}
            onUpdateSetSegments={onUpdateSetSegments}
            onSwapExercise={onSwapExercise}
            onLogInterval={onLogInterval}
            warmupSheet={powerTools.warmupSheet}
            rpeLoadSheet={powerTools.rpeLoadSheet}
          />
        )}
      </div>
    );
  }
);

ExerciseDisplay.displayName = 'ExerciseDisplay';

export default ExerciseDisplay;
