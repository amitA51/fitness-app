// ExerciseDisplay - Fresh Steel v2 Active Workout Layout
// Exercise card (pinned) → input cards → previous badge → action group
// No dark hero panel, no internal SlideToComplete

import {
  Calculator,
  Camera,
  Check,
  ChevronLeft,
  Copy,
  Edit,
  Flame,
  Layers,
  Link2,
  Plus,
  Repeat,
  RotateCcw,
  SkipForward,
  Sparkles,
  Star,
  Timer,
  TrendingDown,
  Unlink,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  type ReactNode,
  Suspense,
  lazy,
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { translateMuscle } from '../../../constants/muscleNames';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { useIsDesktop } from '../../../hooks/useMediaQuery';
import { useMountWhileOpen } from '../../../hooks/useMountWhileOpen';
import { KIND_SETUP, formCheckKindFor } from '../../../services/formCheck/moves';
import type { Exercise, RpeTag, SetSegment, SetTechnique, WorkoutSet } from '../../../types';
import { resolveCardioActivity } from '../../../utils/cardio';
import { isBarbellExercise } from '../../../utils/plateCalculator';
import { cameraSetLabel } from '../../formCheck/setLabel';
import { ModalOverlay } from '../../ui/ModalOverlay';
import { formatHold, isBodyweightExercise, isTimedHoldExercise } from '../core/exerciseModes';
import type { IntervalResult } from '../core/intervalTimer';
import type { SupersetGroup, SwapLibraryMeta } from '../core/workoutTypes';
import { usePreviousSetData } from '../hooks/usePreviousSetData';
import { useProgressionSuggestion } from '../hooks/useProgressionSuggestion';
import { useWeightTypoGuard } from '../hooks/useWeightTypoGuard';
import ActionChip from './ActionChip';
import CardioSetInputs from './CardioSetInputs';
import { ConnectedSetTimeline } from './ConnectedSetTimeline';
import DesktopSetTable from './DesktopSetTable';
import { InlineExerciseNote } from './InlineExerciseNote';
import { PrescriptionBlock } from './PrescriptionBlock';
import { ProgressionChip } from './ProgressionChip';
import SetInputCard from './SetInputCard';
import { SetProgress } from './SetProgress';
import TimedHoldInput from './TimedHoldInput';
import type { WorkoutTool } from './WorkoutToolsSheet';

// Lazy-load rarely opened sheets so opening an exercise doesn't eagerly parse
// and evaluate six secondary sheet modules on the active workout hot path.
const AlternativesSheet = lazy(() => import('./AlternativesSheet'));
const DropSetSheet = lazy(() => import('./DropSetSheet'));
const IntervalTimer = lazy(() => import('./IntervalTimer'));
const RPEPicker = lazy(() => import('./RPEPicker'));
const SetEditBottomSheet = lazy(() => import('./SetEditBottomSheet'));
const WorkoutToolsSheet = lazy(() => import('./WorkoutToolsSheet'));
// The camera form check pulls in the pose engine: load it only when opened.
const FormCheckOverlay = lazy(() => import('../../formCheck/FormCheckOverlay'));
const OneRepMaxCalculatorSheet = lazy(() => import('../../strength/OneRepMaxCalculatorSheet'));

// ============================================================
// TYPES
// ============================================================

interface ExerciseDisplayProps {
  exercise: Exercise;
  displaySetIndex: number;
  currentSet: WorkoutSet;
  prInfo: string;
  onUpdateSet: (field: 'weight' | 'reps', value: number) => void;
  onCompleteSet: () => void;
  onAddSet?: () => void;
  onNextExercise?: () => void;
  hasNextExercise?: boolean;
  onOpenNumpad: (target: 'weight' | 'reps') => void;
  onRenameExercise?: (name: string) => void;
  onEditSet?: (setIndex: number, updates: Partial<WorkoutSet>) => void;
  nameSuggestions?: string[];
  onUpdateRPE?: (rpe: number | null) => void;
  onUpdateRpeTag?: (tag: RpeTag | null) => void;
  onUndo?: () => void;
  /** Skip the active set (warmup opt-out): no rest, no logged volume. */
  onSkipSet?: () => void;
  /** Replace the per-weight legs of a set (drop set / weight changed mid-set). */
  onUpdateSetSegments?: (setIndex: number, segments: SetSegment[]) => void;
  showGhostValues?: boolean;
  enableQuickWeightButtons?: boolean;
  enableQuickRepsButtons?: boolean;
  /** User-configured quick +/- weight step (kg). Same contract as WorkoutPlanScreen. */
  weightIncrement?: number;
  showVolumePreview?: boolean;
  supersetGroups?: SupersetGroup[];
  onCreateSuperset?: (exerciseId: string) => void;
  onRemoveSuperset?: (exerciseId: string) => void;
  onToggleTechnique?: (technique: SetTechnique, value: boolean) => void;
  onOpenPlateCalc?: () => void;
  /** Insert the auto warm-up ramp (40/60/80%) before this exercise's working sets. */
  onAddWarmupRamp?: (workingWeight: number) => void;
  /** Swap the live exercise's movement for a chosen alternative (bilingual label).
      A library swap also passes the chosen movement's catalog metadata so the
      muscle map, equipment badge and tutorial follow the new movement. Preset
      swaps pass only the name and keep the original targeting. */
  onSwapExercise?: (exerciseId: string, newName: string, libraryMeta?: SwapLibraryMeta) => void;
  /** Open the AI coach / exercise guide (surfaced beside the note at the top). */
  onOpenAICoach?: () => void;
  /**
   * Catalogue equipment key for the exercise, resolved by the parent from the
   * exercise library when the live exercise carries none (template-loaded
   * exercises do not). Sets the progression chip's step and loadable grid.
   */
  equipment?: string;
  /** Log a finished interval-timer block into the workout. Enables the timer tool. */
  onLogInterval?: (result: IntervalResult) => void;
  /** Delete a specific set row by index (used by the desktop inline set table). */
  onDeleteSet?: (setIndex: number) => void;
}

// The per-set action chip row is a horizontal scroller (the row itself carries
// the arithmetic). When it genuinely overflows, both inline edges are feathered
// so a Hebrew label at the clip edge FADES OUT instead of being sliced down the
// middle of a letter. The gradient is deliberately symmetric: mirrored it is
// identical, so there is no RTL variant of it to get wrong, and nothing here has
// to read scrollLeft — whose sign flips between directions.
const ACTION_ROW_EDGE_FADE =
  'linear-gradient(to right, transparent 0, #000 14px, #000 calc(100% - 14px), transparent 100%)';

/** Highlighted 1-tap camera form-check chip (>=44px hit target, crisp in Light / Dark / HC). */
const FormCheckChip = memo<{ onClick: () => void }>(({ onClick }) => (
  <button
    type="button"
    onClick={(e) => {
      e.stopPropagation();
      onClick();
    }}
    aria-label="בדיקת תנועה במצלמה — ספירת חזרות והערות על הטכניקה"
    className="liquid-glass-pill liquid-glass-pill--accent focus-ring inline-flex items-center justify-center gap-1.5 shrink-0 px-3.5 rounded-full whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
    style={{
      minHeight: 44,
      color: 'var(--fs-heading)',
      fontFamily: 'var(--font-body)',
      fontSize: 13,
      fontWeight: 700,
      letterSpacing: '-0.01em',
      cursor: 'pointer',
      scrollSnapAlign: 'start',
    }}
  >
    <Camera
      size={15}
      strokeWidth={2.4}
      aria-hidden="true"
      style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
    />
    <span>בדיקת תנועה</span>
  </button>
));

FormCheckChip.displayName = 'FormCheckChip';

// ============================================================
// MAIN COMPONENT
// ============================================================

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
    supersetGroups = [],
    onCreateSuperset,
    onRemoveSuperset,
    onToggleTechnique,
    onOpenPlateCalc,
    onAddWarmupRamp,
    onSwapExercise,
    onOpenAICoach,
    equipment,
    onLogInterval,
    onDeleteSet,
  }) => {
    const isDesktop = useIsDesktop();
    const [showSetEditor, setShowSetEditor] = useState(false);
    const [editTargetSetIndex, setEditTargetSetIndex] = useState<number | null>(null);
    const [showRPEPicker, setShowRPEPicker] = useState(false);
    const [showAlternatives, setShowAlternatives] = useState(false);
    const [showDropSetSheet, setShowDropSetSheet] = useState(false);
    const [showToolsSheet, setShowToolsSheet] = useState(false);
    // Mount gates for the five bottom sheets below. Keeping them permanently
    // mounted made every workout-state change (each `+` on the weight, each
    // completed set) re-render five ModalOverlays, their focus traps, their
    // motion values and their portals — invisible surfaces accounted for roughly
    // a third of the renders per tap. These gates mount a sheet on first open and
    // release it after its exit animation, so closed sheets cost nothing without
    // clipping the dismissal. See useMountWhileOpen.
    const toolsSheetMounted = useMountWhileOpen(showToolsSheet);
    const setEditorMounted = useMountWhileOpen(showSetEditor);
    const rpePickerMounted = useMountWhileOpen(showRPEPicker);
    const dropSetSheetMounted = useMountWhileOpen(showDropSetSheet);
    const alternativesMounted = useMountWhileOpen(showAlternatives);
    const [showIntervalTimer, setShowIntervalTimer] = useState(false);
    const intervalTimerMounted = useMountWhileOpen(showIntervalTimer);
    const [showFormCheck, setShowFormCheck] = useState(false);
    const formCheckMounted = useMountWhileOpen(showFormCheck);
    const [showOneRmCalc, setShowOneRmCalc] = useState(false);
    const oneRmCalcMounted = useMountWhileOpen(showOneRmCalc);
    const haptics = useHapticFeedback();

    const { previousSet, previousSets, showGhostWeight, showGhostReps } = usePreviousSetData(
      exercise.name,
      displaySetIndex,
      currentSet,
      showGhostValues,
      exercise.sets
    );

    // "800 instead of 80?" — a non-blocking toast with a one-tap revert when the
    // typed weight is far stronger than last time (IronM's live weight guard).
    const setsRef = useRef(exercise.sets);
    setsRef.current = exercise.sets;
    const revertWeight = useCallback(
      (setId: string, w: number) => {
        // The toast lives 6 s: the set may already be done. Fix THAT set.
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

    const completedSetsCount = useMemo(
      () => exercise.sets?.filter((s) => s.completedAt).length || 0,
      [exercise.sets]
    );

    const totalSets = useMemo(() => exercise.sets?.length || 0, [exercise.sets]);

    // Warmup set indices for the progress spine (muted accent tint).
    const warmupIndices = useMemo(() => {
      const set = new Set<number>();
      (exercise.sets || []).forEach((s, i) => {
        if (s.isWarmup) set.add(i);
      });
      return set;
    }, [exercise.sets]);

    // Working-set-aware tallies for the progress label and the done-panel count.
    // Warmups are a separate ramp-up phase, so they must not inflate the working
    // "סט X מתוך Y". Regular templates have no warmups, so these equal the totals.
    const { workingTotal, workingCompleted, warmupTotal, warmupCompleted } = useMemo(() => {
      const sets = exercise.sets || [];
      let wTotal = 0;
      let wDone = 0;
      let uTotal = 0;
      let uDone = 0;
      for (const s of sets) {
        if (s.isWarmup) {
          uTotal++;
          if (s.completedAt) uDone++;
        } else {
          wTotal++;
          if (s.completedAt) wDone++;
        }
      }
      return {
        workingTotal: wTotal,
        workingCompleted: wDone,
        warmupTotal: uTotal,
        warmupCompleted: uDone,
      };
    }, [exercise.sets]);

    const activeIsWarmup = exercise.sets?.[displaySetIndex]?.isWarmup ?? false;
    // A cardio exercise (treadmill, rower, a run) is logged as time + distance;
    // every weight-only aid below steps aside for it.
    const cardioActivity = resolveCardioActivity(exercise);
    // A hold (plank) is logged in seconds; a bodyweight movement in reps, with
    // added load (a dip belt) one tap away instead of a "0 ק״ג" card every set.
    const timedHold = !cardioActivity && isTimedHoldExercise(exercise);
    const resolvedEquipment = equipment ?? exercise.equipment;
    const loadOptional =
      isBodyweightExercise({ equipment: resolvedEquipment }) || (timedHold && !resolvedEquipment);
    const [loadOpenFor, setLoadOpenFor] = useState<string | null>(null);
    const showLoadCard =
      !loadOptional ||
      loadOpenFor === exercise.id ||
      (currentSet.weight ?? 0) > 0 ||
      (previousSet?.weight ?? 0) > 0;

    // The progression engine's target for today's working sets. Warmups are a
    // ramp, not the target, so the chip steps aside while one is open.
    const suggestion = useProgressionSuggestion({
      exerciseName: exercise.name,
      equipment: equipment ?? exercise.equipment,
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

    const remainingWorkingIndices = useMemo(() => {
      const indices: number[] = [];
      const sets = exercise.sets ?? [];
      for (let i = 0; i < sets.length; i++) {
        const s = sets[i];
        if (s && !s.isWarmup && !s.completedAt) indices.push(i);
      }
      return indices;
    }, [exercise.sets]);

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

    // Effective working weight (committed OR suggestion OR previous ghost) so
    // the auto warmup ramp generator is discoverable BEFORE set 1 even while
    // weight is still ghosted (WS-CRIT-05 / WS-UPG-03).
    const effectiveWorkingWeight =
      (currentSet.weight ?? 0) || suggestion?.weight || previousSet?.weight || 0;
    const isBarbell = useMemo(
      () => isBarbellExercise({ name: exercise.name, equipment: resolvedEquipment }),
      [exercise.name, resolvedEquipment]
    );
    const minWarmupWeight = isBarbell ? 40 : 20;
    const hasWarmups = warmupTotal > 0;

    // A strip of zeros (a skipped warmup saved as 0 × 0) has nothing to say.
    const hasPreviousValue =
      !cardioActivity &&
      !!previousSet &&
      !!(previousSet.weight || previousSet.reps || (timedHold && previousSet.duration));

    // One-tap copy of BOTH previous weight + reps into the current set (<3s fast-log).
    const canCopyPreviousBoth =
      hasPreviousValue &&
      !!previousSet &&
      !timedHold &&
      ((previousSet.weight ?? 0) > 0 || (previousSet.reps ?? 0) > 0) &&
      (currentSet.weight !== (previousSet.weight ?? 0) ||
        currentSet.reps !== (previousSet.reps ?? 0));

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

    // Exercise is "done" when it has planned sets and every one is completed.
    // In this state there is no real active set (displaySetIndex points at the
    // virtual slot past the end), so we swap the input cards for a clear
    // "completed" panel instead of showing a confusing empty SET n+1/n.
    const isExerciseComplete = totalSets > 0 && completedSetsCount >= totalSets;

    // The load on screen is still the coach's untouched prescription: say so,
    // once, small. It goes away as soon as the trainee changes the number, on a
    // warmup (which never takes the prescription) and once the exercise is done.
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

    const canAddWarmupRamp =
      !!onAddWarmupRamp &&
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

    // Cheap existence check so the "כלים" chip renders without allocating the
    // full tools array + JSX icons on every keystroke/stepper tap.
    const hasAnyTools = Boolean(
      (onToggleTechnique && !isExerciseComplete && !cardioActivity) ||
        (onUpdateRPE && !isExerciseComplete) ||
        (onUpdateSetSegments && currentSet.isDropSet) ||
        (completedSetsCount > 0 && onEditSet && !cardioActivity && !timedHold) ||
        canAddWarmupRamp ||
        canUseOneRmCalc ||
        (onOpenPlateCalc && !cardioActivity && !loadOptional) ||
        (isInSuperset && onRemoveSuperset) ||
        onCreateSuperset ||
        onLogInterval
    );

    // Everything occasional lives in the כלים sheet, gated on sheet visibility
    // so closed renders allocate zero tool descriptors or icon elements.
    const tools: WorkoutTool[] = useMemo(() => {
      if (!showToolsSheet && !toolsSheetMounted) return [];
      const list: WorkoutTool[] = [];

      if (onToggleTechnique && !isExerciseComplete && !cardioActivity) {
        const TECHNIQUES: {
          id: SetTechnique;
          label: string;
          caption: string;
          icon: ReactNode;
          on: boolean;
        }[] = [
          {
            id: 'warmup',
            label: 'סט חימום',
            caption: 'סט הרמה — לא נספר בנפח ולא בשיאים',
            icon: <Flame size={19} strokeWidth={2.2} aria-hidden="true" />,
            on: !!currentSet.isWarmup,
          },
          {
            id: 'dropSet',
            label: 'דרופ-סט',
            caption: 'הורדת משקל והמשך מיד באותו סט',
            icon: <TrendingDown size={19} strokeWidth={2.2} aria-hidden="true" />,
            on: !!currentSet.isDropSet,
          },
          {
            id: 'failure',
            label: 'עד כשל',
            caption: 'הסט בוצע עד כשל טכני',
            icon: <Zap size={19} strokeWidth={2.2} aria-hidden="true" />,
            on: !!currentSet.isFailure,
          },
          {
            id: 'restPause',
            label: 'רסט-פוז',
            caption: 'הפוגה קצרה בתוך הסט והמשך',
            icon: <Timer size={19} strokeWidth={2.2} aria-hidden="true" />,
            on: !!currentSet.isRestPause,
          },
        ];
        for (const t of TECHNIQUES) {
          list.push({
            id: `technique-${t.id}`,
            group: 'סוג הסט',
            icon: t.icon,
            label: t.label,
            caption: t.caption,
            active: t.on,
            toggle: true,
            keepOpen: true,
            onSelect: () => onToggleTechnique(t.id, !t.on),
          });
        }
      }

      if (onUpdateRPE && !isExerciseComplete) {
        const target = exercise.programExtras?.rpeTarget;
        list.push({
          id: 'rpe',
          group: 'רישום הסט',
          icon: (
            <Star
              size={18}
              strokeWidth={2.2}
              fill={currentSet.rpe ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
          ),
          label: 'דירוג מאמץ (RPE / RIR)',
          caption: currentSet.rpe
            ? `נבחר: RPE ${currentSet.rpe}`
            : target !== undefined
              ? `היעד בתוכנית: RPE ${target}`
              : 'כמה חזרות נשארו במאגר',
          dot: !!currentSet.rpe,
          onSelect: () => setShowRPEPicker(true),
        });
      }
      if (onUpdateSetSegments && currentSet.isDropSet) {
        list.push({
          id: 'drop-segments',
          group: 'רישום הסט',
          icon: <Layers size={18} strokeWidth={2.2} aria-hidden="true" />,
          label: 'מקטעי דרופ-סט',
          caption: 'רישום כל ירידת משקל בתוך הסט',
          onSelect: () => setShowDropSetSheet(true),
          dot: !!(currentSet.segments && currentSet.segments.length > 0),
        });
      }
      if (completedSetsCount > 0 && onEditSet && !cardioActivity && !timedHold) {
        list.push({
          id: 'edit-sets',
          group: 'רישום הסט',
          icon: <Edit size={18} strokeWidth={2.2} aria-hidden="true" />,
          label: 'עריכת סטים',
          caption: 'תיקון משקל או חזרות בסטים שהושלמו',
          onSelect: () => {
            setEditTargetSetIndex(null);
            setShowSetEditor(true);
          },
        });
      }
      if (canAddWarmupRamp && onAddWarmupRamp) {
        list.push({
          id: 'warmup-ramp',
          group: 'חימום',
          icon: <Flame size={18} strokeWidth={2.2} aria-hidden="true" />,
          label: 'חימום אוטומטי',
          caption: `מדרגות חימום מדויקות מתוך ${effectiveWorkingWeight} ק״ג`,
          onSelect: () => onAddWarmupRamp(effectiveWorkingWeight),
        });
      }
      if (canUseOneRmCalc) {
        list.push({
          id: 'one-rm-calc',
          group: 'התרגיל',
          icon: <Calculator size={18} strokeWidth={2.2} aria-hidden="true" />,
          label: 'מחשבון 1RM וטווחי אימון',
          caption: 'הערכת שיא אישי ואחוזי עומס לסט',
          onSelect: () => setShowOneRmCalc(true),
        });
      }
      if (onOpenPlateCalc && !cardioActivity && !loadOptional) {
        list.push({
          id: 'plates',
          group: 'התרגיל',
          icon: (
            <span style={{ fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 800 }}>
              ק״ג
            </span>
          ),
          label: 'מחשבון פלטות',
          caption: 'איך להעמיס את המוט למשקל היעד',
          onSelect: onOpenPlateCalc,
        });
      }
      if (isInSuperset && onRemoveSuperset) {
        list.push({
          id: 'superset-remove',
          group: 'התרגיל',
          icon: <Unlink size={18} strokeWidth={2.2} aria-hidden="true" />,
          label: 'ביטול סופרסט',
          caption: 'הפרדת התרגיל מהסופרסט',
          active: true,
          onSelect: () => {
            haptics.impact('medium');
            onRemoveSuperset(exercise.id);
          },
        });
      } else if (onCreateSuperset) {
        list.push({
          id: 'superset-create',
          group: 'התרגיל',
          icon: <Link2 size={18} strokeWidth={2.2} aria-hidden="true" />,
          label: 'סופרסט או מעגל',
          caption: 'שני תרגילים ומעלה ברצף, מנוחה רק בסוף הסבב',
          onSelect: () => {
            haptics.impact('medium');
            onCreateSuperset(exercise.id);
          },
        });
      }
      if (onLogInterval) {
        list.push({
          id: 'interval-timer',
          group: 'שעון',
          icon: <Timer size={18} strokeWidth={2.2} aria-hidden="true" />,
          label: 'טיימר אינטרוולים',
          caption: 'טבטה, EMOM, AMRAP, על זמן — התוצאה נשמרת באימון',
          onSelect: () => setShowIntervalTimer(true),
        });
      }
      return list;
    }, [
      showToolsSheet,
      toolsSheetMounted,
      onToggleTechnique,
      isExerciseComplete,
      cardioActivity,
      currentSet.isWarmup,
      currentSet.isDropSet,
      currentSet.isFailure,
      currentSet.isRestPause,
      currentSet.rpe,
      currentSet.segments,
      onUpdateRPE,
      exercise.programExtras?.rpeTarget,
      exercise.id,
      onUpdateSetSegments,
      completedSetsCount,
      onEditSet,
      timedHold,
      canAddWarmupRamp,
      canUseOneRmCalc,
      onAddWarmupRamp,
      effectiveWorkingWeight,
      onOpenPlateCalc,
      loadOptional,
      isInSuperset,
      onRemoveSuperset,
      onCreateSuperset,
      onLogInterval,
      haptics,
    ]);

    // Inline per-set chips. Swapping the movement and auto warmup ramp are
    // pre-set-1 decisions, so they surface inline before the first working set.
    const showWarmupChip = workingCompleted === 0 && canAddWarmupRamp;
    const showAlternativesChip = workingCompleted === 0 && !!onSwapExercise && !isExerciseComplete;
    const showInlineAddSet = !isExerciseComplete && !!onAddSet;
    const showUndoChip = completedSetsCount > 0 && !!onUndo;
    const showAiChip = !!onOpenAICoach;
    // Camera form check: only for movements the camera can actually judge.
    const formCheckKind = cardioActivity ? null : formCheckKindFor(exercise.name);
    const showFormCheckChip = !!formCheckKind && !isExerciseComplete;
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
    // The camera follows the workout: when it moves on (the last set saved, a
    // superset turn, "next exercise") the open camera switches to the new
    // exercise — or, for one it can't count, keeps only the picture and the rest.
    // Chip count drives both whether the row renders and whether it can overflow.
    const actionChipCount =
      (showFormCheckChip ? 1 : 0) +
      (showWarmupChip ? 1 : 0) +
      (showAlternativesChip ? 1 : 0) +
      (showInlineAddSet ? 1 : 0) +
      (showAiChip ? 1 : 0) +
      (hasAnyTools ? 1 : 0) +
      (showUndoChip ? 1 : 0);
    const hasActionRow = actionChipCount > 0;

    // Whether the chip row actually overflows. Only then is it feathered at the
    // inline edges — a row that fits keeps hard, clean edges rather than fading
    // its first chip for no reason. Measured rather than assumed, because the
    // chip count is conditional and Hebrew label widths depend on whether the
    // Assistant webfont has landed or system-ui is still standing in.
    const actionRowRef = useRef<HTMLDivElement | null>(null);
    const [actionRowOverflows, setActionRowOverflows] = useState(false);
    useLayoutEffect(() => {
      const row = actionRowRef.current;
      if (!row || actionChipCount === 0) {
        setActionRowOverflows(false);
        return;
      }
      const measure = () => {
        // 1px tolerance so sub-pixel text metrics cannot latch the fade on.
        setActionRowOverflows(row.scrollWidth - row.clientWidth > 1);
      };
      measure();
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }, [actionChipCount]);

    return (
      <div
        className="flex flex-col w-full"
        style={{ gap: 0, background: 'var(--fs-bg)', height: '100%', flex: 1, overflow: 'hidden' }}
      >
        {/* ── EXERCISE CARD (spec §4) — pinned, Fresh Steel elevated surface ── */}
        <div
          className="px-3.5 pt-3 lg:px-6 lg:pt-5 shrink-0"
          style={{ background: 'var(--fs-bg)' }}
        >
          <div
            style={{
              position: 'relative',
              overflow: 'hidden',
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 22,
              padding: isDesktop ? '16px 20px 14px' : '14px 16px 12px',
              boxShadow: 'var(--shadow-card), inset 0 1px 0 var(--fs-surface-shine-subtle)',
            }}
          >
            {/* Subtle top strength-tone hairline */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 0,
                insetInline: 0,
                height: 2.5,
                background:
                  'linear-gradient(90deg, rgba(var(--atmo-strength-rgb), 0.75), var(--atmo-strength-accent))',
              }}
            />

            {/* Row 1: Exercise name + muscle pill + PR badge */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                marginBottom: isDesktop ? 10 : 8,
              }}
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: isDesktop ? 24 : 20,
                    color: 'var(--fs-heading)',
                    letterSpacing: '-0.02em',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    minWidth: 0,
                  }}
                >
                  {exercise.name || 'תרגיל ללא שם'}
                </span>
                {exercise.muscleGroup && (
                  <span
                    className="shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{
                      background: 'var(--fs-surface-2)',
                      color: 'var(--fs-muted)',
                      fontFamily: 'var(--font-body)',
                    }}
                  >
                    {translateMuscle(exercise.muscleGroup)}
                  </span>
                )}
              </div>
              {showCoachWeightMark && (
                <span
                  data-testid="coach-weight-mark"
                  style={{
                    flexShrink: 0,
                    padding: '3px 10px',
                    borderRadius: 9999,
                    background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))',
                    border: '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '-0.01em',
                    color: 'var(--fs-link)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  משקל מהמאמן
                </span>
              )}
              {prInfo && (
                <span
                  style={{
                    flexShrink: 0,
                    padding: '4px 10px',
                    background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))',
                    border: '1px solid color-mix(in srgb, var(--fs-accent) 28%, transparent)',
                    borderRadius: 9999,
                    fontFamily: 'var(--font-body)',
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--fs-accent-text)',
                  }}
                >
                  <bdi>{prInfo}</bdi>
                </span>
              )}
            </div>

            {/* Desktop direct tool strip — surfaces plate calc, AI coach, swap, superset & timer inline */}
            {isDesktop && (
              <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                {showFormCheckChip && (
                  <FormCheckChip
                    onClick={() => {
                      haptics.impact('light');
                      setShowFormCheck(true);
                    }}
                  />
                )}
                {showAiChip && (
                  <ActionChip
                    icon={<Sparkles size={14} strokeWidth={2.5} />}
                    label="מאמן AI והערות"
                    onClick={() => onOpenAICoach?.()}
                    ariaLabel="מאמן AI, מדריך תרגיל ופתק לסט"
                  />
                )}
                {canUseOneRmCalc && (
                  <ActionChip
                    icon={<Calculator size={14} strokeWidth={2.5} aria-hidden="true" />}
                    label="מחשבון 1RM"
                    onClick={() => {
                      haptics.impact('light');
                      setShowOneRmCalc(true);
                    }}
                    ariaLabel="מחשבון 1RM וטווחי אימון"
                  />
                )}
                {onOpenPlateCalc && !cardioActivity && !loadOptional && (
                  <ActionChip
                    icon={
                      <span
                        style={{ fontFamily: 'var(--font-body)', fontSize: 11, fontWeight: 800 }}
                      >
                        ק״ג
                      </span>
                    }
                    label="מחשבון פלטות"
                    onClick={onOpenPlateCalc}
                    ariaLabel="מחשבון פלטות"
                  />
                )}
                {showAlternativesChip && (
                  <ActionChip
                    icon={<Repeat size={14} strokeWidth={2.5} />}
                    label="תרגיל חלופי"
                    onClick={() => setShowAlternatives(true)}
                    ariaLabel="החלפת התרגיל בתרגיל חלופי"
                  />
                )}
                {isInSuperset && onRemoveSuperset ? (
                  <ActionChip
                    icon={<Unlink size={14} strokeWidth={2.5} />}
                    label="ביטול סופרסט"
                    onClick={() => onRemoveSuperset(exercise.id)}
                    ariaLabel="ביטול סופרסט"
                  />
                ) : onCreateSuperset ? (
                  <ActionChip
                    icon={<Link2 size={14} strokeWidth={2.5} />}
                    label="סופרסט"
                    onClick={() => onCreateSuperset(exercise.id)}
                    ariaLabel="סופרסט או מעגל"
                  />
                ) : null}
                {onLogInterval && (
                  <ActionChip
                    icon={<Timer size={14} strokeWidth={2.5} />}
                    label="טיימר אינטרוולים"
                    onClick={() => setShowIntervalTimer(true)}
                    ariaLabel="טיימר אינטרוולים"
                  />
                )}
              </div>
            )}

            {/* Program prescription — visible during the sets it applies to,
                not hidden behind a tap. Cleared once the exercise is done. */}
            {exercise.programExtras && !isExerciseComplete && (
              <PrescriptionBlock extras={exercise.programExtras} />
            )}

            {/* Row 2: Segmented set-progress spine + working-set "סט X מתוך Y"
                label (warmups shown as a distinct "חימום" phase). */}
            <SetProgress
              current={displaySetIndex}
              total={totalSets}
              completed={completedSetsCount}
              warmupIndices={warmupIndices}
              workingTotal={workingTotal}
              workingCompleted={workingCompleted}
              warmupTotal={warmupTotal}
              warmupCompleted={warmupCompleted}
              activeIsWarmup={activeIsWarmup}
              onSelectSet={
                onEditSet && !cardioActivity && !timedHold ? handleSelectSetFromProgress : undefined
              }
            />
          </div>
        </div>

        {/* ── SCROLLABLE CONTENT (spec §5) ── */}
        <div
          className="p-3.5 lg:px-6 lg:py-5"
          style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 0,
            // This panel scrolls vertically only — it has no horizontal overflow
            // of its own. But `pan-y` alone also blocks a horizontal drag from
            // ever reaching a DESCENDANT scroller (the effective touch-action is
            // the intersection down the ancestor chain), which left the action
            // chip row un-draggable by finger. Both axes are named so the gesture
            // passes through; there is still nothing here for pan-x to move.
            touchAction: 'pan-x pan-y',
            overscrollBehavior: 'contain',
          }}
        >
          {isDesktop && !cardioActivity && !timedHold && onEditSet ? (
            <div className="flex flex-col gap-4">
              {/* Previous session + smart progression coaching banner */}
              {!isExerciseComplete && (hasPreviousValue || showSuggestion) && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 10,
                    padding: '10px 16px',
                    background: 'color-mix(in srgb, var(--fs-accent) 8%, var(--fs-surface))',
                    border: '1px solid color-mix(in srgb, var(--fs-accent) 22%, transparent)',
                    borderRadius: 14,
                  }}
                >
                  <div className="flex items-center flex-wrap gap-2.5">
                    {hasPreviousValue && previousSet && (
                      <>
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            fontWeight: 600,
                            color: 'var(--fs-link)',
                          }}
                        >
                          אימון קודם:
                        </span>
                        <span
                          style={{
                            fontFamily: 'var(--font-display)',
                            fontSize: 14,
                            fontWeight: 600,
                            color: 'var(--fs-ink)',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {previousSet.weight ? (
                            <>
                              <span dir="ltr" className="kinetic-number">
                                {previousSet.weight}
                              </span>{' '}
                              ק״ג
                            </>
                          ) : null}
                          {previousSet.weight && previousSet.reps ? ' × ' : ''}
                          {previousSet.reps ? (
                            <span dir="ltr" className="kinetic-number">
                              {previousSet.reps}
                            </span>
                          ) : null}
                        </span>
                        {canCopyPreviousBoth && (
                          <button
                            type="button"
                            onClick={handleCopyPreviousBoth}
                            data-testid="copy-previous-set"
                            aria-label={`שכפול אימון קודם: ${previousSet.weight ?? 0} ק״ג כפול ${previousSet.reps ?? 0}`}
                            className="focus-ring inline-flex items-center gap-1 px-2.5 py-1 rounded-full transition-transform active:scale-95"
                            style={{
                              minHeight: 36,
                              background: 'var(--fs-surface)',
                              border:
                                '1px solid color-mix(in srgb, var(--fs-accent) 36%, var(--color-border))',
                              color: 'var(--fs-accent-text)',
                              fontFamily: 'var(--font-body)',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <Copy size={12} strokeWidth={2.5} aria-hidden="true" />
                            <span>שכפול קודם</span>
                          </button>
                        )}
                      </>
                    )}
                    {showSuggestion && suggestion && (
                      <span
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 12,
                          color: 'var(--fs-muted)',
                        }}
                      >
                        {suggestion.reason}
                      </span>
                    )}
                  </div>
                  {showSuggestion && suggestion && (
                    <ProgressionChip
                      suggestion={suggestion}
                      applied={suggestionApplied}
                      onApply={handleApplySuggestion}
                      onApplyAll={handleApplySuggestionAll}
                      remainingWorkingSets={remainingWorkingIndices.length}
                      appliedAll={suggestionAppliedAll}
                    />
                  )}
                </div>
              )}

              {/* Quick 1-line inline set note (setup cues, bench hole, tempo) */}
              {onEditSet && (
                <InlineExerciseNote
                  note={currentSet.notes ?? ''}
                  onSaveNote={(nextNote) => onEditSet(displaySetIndex, { notes: nextNote })}
                />
              )}

              {/* Compact completion callout above the table so lifters can still edit completed sets inline */}
              {isExerciseComplete && (
                <div
                  className="flex items-center justify-between gap-4 px-5 py-3.5 rounded-2xl"
                  style={{
                    background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
                    border:
                      '1px solid color-mix(in srgb, var(--fs-accent) 28%, var(--color-border))',
                  }}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className="flex items-center justify-center rounded-full shrink-0"
                      style={{
                        width: 36,
                        height: 36,
                        background: 'var(--fs-accent)',
                        color: 'var(--color-ink-on-accent)',
                      }}
                    >
                      <Check size={20} strokeWidth={3} aria-hidden="true" />
                    </span>
                    <div>
                      <div
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontWeight: 700,
                          fontSize: 16,
                          color: 'var(--fs-heading)',
                        }}
                      >
                        התרגיל הושלם (
                        <span dir="ltr" className="kinetic-number">
                          {workingCompleted}/{workingTotal}
                        </span>{' '}
                        סטים)
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--fs-muted)' }}>
                        אפשר לעדכן כל סט ישירות בטבלה או להמשיך לתרגיל הבא.
                      </div>
                    </div>
                  </div>
                  {hasNextExercise && onNextExercise && (
                    <button
                      type="button"
                      onClick={onNextExercise}
                      className="btn-primary focus-ring inline-flex items-center gap-1.5 shrink-0"
                      style={{ minHeight: 42, paddingInline: 18, fontSize: 13.5 }}
                    >
                      לתרגיל הבא
                      <ChevronLeft size={16} strokeWidth={2.5} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}

              {/* Bodyweight optional load toggle on desktop */}
              {loadOptional && !showLoadCard && (
                <div className="flex justify-start">
                  <button
                    type="button"
                    onClick={() => setLoadOpenFor(exercise.id)}
                    data-testid="add-load"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl focus-ring"
                    style={{
                      background: 'var(--fs-surface-2)',
                      border: '1px solid var(--color-border)',
                      color: 'var(--fs-link)',
                      fontFamily: 'var(--font-body)',
                      fontWeight: 600,
                      fontSize: 12.5,
                      cursor: 'pointer',
                    }}
                  >
                    <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
                    הוספת עמודת משקל (חגורה, אפוד)
                  </button>
                </div>
              )}

              <DesktopSetTable
                exercise={exercise}
                activeSetIndex={displaySetIndex}
                previousSets={showGhostValues ? previousSets : undefined}
                weightIncrement={weightIncrement}
                isExerciseComplete={isExerciseComplete}
                showLoadColumn={showLoadCard}
                suggestedWeight={suggestion?.weight ?? undefined}
                equipment={resolvedEquipment}
                onUpdateActiveSet={onUpdateSet}
                onEditSet={onEditSet}
                onCompleteActiveSet={onCompleteSet}
                onAddSet={onAddSet}
                onDeleteSet={onDeleteSet}
                onUndo={onUndo}
                onSkipSet={onSkipSet}
                onToggleTechnique={onToggleTechnique}
                onAddWarmupRamp={onAddWarmupRamp}
              />
            </div>
          ) : (
            <>
              {isExerciseComplete ? (
                /* Exercise-done panel — replaces the input cards once every set is
               completed. Makes the finished state explicit and offers the two
               natural next actions (train another set / move on). */
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 14,
                    padding: '22px 16px',
                    background: 'color-mix(in srgb, var(--fs-accent) 8%, var(--fs-surface))',
                    border: '1px solid color-mix(in srgb, var(--fs-accent) 25%, var(--fs-steel))',
                    borderRadius: 16,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 48,
                      height: 48,
                      borderRadius: '50%',
                      background: 'var(--fs-accent)',
                      color: 'var(--color-ink-on-accent)',
                    }}
                  >
                    <Check size={26} strokeWidth={3} />
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 600,
                      fontSize: 18,
                      color: 'var(--fs-heading)',
                    }}
                  >
                    התרגיל הושלם
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    <span dir="ltr" className="kinetic-number">
                      {workingCompleted} / {workingTotal}
                    </span>{' '}
                    סטים
                  </div>
                  <div style={{ display: 'flex', gap: 10, width: '100%', marginTop: 2 }}>
                    {onAddSet && (
                      <button
                        type="button"
                        onClick={() => {
                          haptics.impact('light');
                          onAddSet();
                        }}
                        className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-95 transition-transform"
                        style={{
                          flex: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          minHeight: 48,
                          borderRadius: 12,
                          background: 'var(--fs-surface)',
                          border: '1px solid var(--fs-steel)',
                          color: 'var(--fs-ink)',
                          fontFamily: 'var(--font-display)',
                          fontWeight: 700,
                          fontSize: 14,
                          cursor: 'pointer',
                        }}
                      >
                        <Plus size={16} strokeWidth={2.5} />
                        הוספת סט
                      </button>
                    )}
                    {hasNextExercise && onNextExercise && (
                      <button
                        type="button"
                        onClick={() => {
                          haptics.impact('medium');
                          onNextExercise();
                        }}
                        className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-95 transition-transform"
                        style={{
                          flex: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          minHeight: 48,
                          borderRadius: 12,
                          background: 'var(--fs-accent)',
                          border: 'none',
                          color: 'var(--color-ink-on-accent)',
                          fontFamily: 'var(--font-display)',
                          fontWeight: 600,
                          fontSize: 14,
                          cursor: 'pointer',
                        }}
                      >
                        לתרגיל הבא
                        <ChevronLeft size={16} strokeWidth={2.5} />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* Skip-warmup affordance — only while the active set is a warmup.
                  Warmups don't need to be logged rep-for-rep, so offer a one-tap
                  skip that advances without starting a rest timer. */}
                  {activeIsWarmup && onSkipSet && (
                    <button
                      type="button"
                      onClick={() => {
                        haptics.impact('light');
                        onSkipSet();
                      }}
                      className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-[0.98]"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        width: '100%',
                        minHeight: 44,
                        borderRadius: 12,
                        background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
                        border:
                          '1px dashed color-mix(in srgb, var(--fs-accent) 45%, var(--fs-steel))',
                        color: 'var(--fs-accent-text)',
                        fontFamily: 'var(--font-display)',
                        fontWeight: 600,
                        fontSize: 13,
                        letterSpacing: '-0.01em',
                        cursor: 'pointer',
                      }}
                      aria-label="דילוג על סט החימום"
                    >
                      <SkipForward size={15} strokeWidth={2.5} />
                      דילוג על סט החימום
                    </button>
                  )}

                  {/* Gap above the inputs — only needed when the skip-warmup button
                  sits above them; otherwise the scroll padding already spaces it. */}
                  {activeIsWarmup && onSkipSet && <div style={{ height: 12, flexShrink: 0 }} />}

                  {/* Input cards — time + distance for cardio, seconds for a hold,
                  or the Connected Vertical Set Timeline for strength/bodyweight */}
                  {cardioActivity ? (
                    <CardioSetInputs
                      key={currentSet.id}
                      activity={cardioActivity}
                      set={currentSet}
                      previousSet={previousSet}
                      target={{
                        durationSec: exercise.targetDurationSec,
                        distanceKm: exercise.targetDistanceKm,
                      }}
                      onChange={(updates) => onEditSet?.(displaySetIndex, updates)}
                    />
                  ) : timedHold ? (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: showLoadCard ? '1fr 1fr' : '1fr',
                        gap: 10,
                      }}
                    >
                      {showLoadCard && (
                        <SetInputCard
                          label={loadOptional ? 'משקל נוסף' : 'משקל'}
                          value={currentSet.weight || 0}
                          ghostValue={previousSet?.weight}
                          showGhost={showGhostWeight}
                          unit="ק״ג"
                          incrementAmount={weightIncrement}
                          onTap={handleWeightTap}
                          onIncrement={handleIncrementWeight}
                          onDecrement={handleDecrementWeight}
                          onCommitGhost={handleCommitGhostWeight}
                          showButtons={enableQuickWeightButtons}
                          isWeight={true}
                          exercise={{ name: exercise.name, equipment: resolvedEquipment }}
                          onOpenPlateCalc={onOpenPlateCalc}
                        />
                      )}
                      <TimedHoldInput
                        key={currentSet.id}
                        set={currentSet}
                        previousSet={previousSet}
                        onChange={(updates) => onEditSet?.(displaySetIndex, updates)}
                        showButtons={enableQuickRepsButtons}
                      />
                    </div>
                  ) : (
                    <ConnectedSetTimeline
                      exercise={exercise}
                      activeSetIndex={displaySetIndex}
                      currentSet={currentSet}
                      previousSet={previousSet}
                      showGhostWeight={showGhostWeight}
                      showGhostReps={showGhostReps}
                      showLoadCard={showLoadCard}
                      loadOptional={loadOptional}
                      weightIncrement={weightIncrement}
                      enableQuickWeightButtons={enableQuickWeightButtons}
                      enableQuickRepsButtons={enableQuickRepsButtons}
                      resolvedEquipment={resolvedEquipment}
                      onTapWeight={handleWeightTap}
                      onTapReps={handleRepsTap}
                      onIncrementWeight={handleIncrementWeight}
                      onDecrementWeight={handleDecrementWeight}
                      onIncrementReps={handleIncrementReps}
                      onDecrementReps={handleDecrementReps}
                      onCopyPreviousBoth={canCopyPreviousBoth ? handleCopyPreviousBoth : undefined}
                      onSelectCompletedSet={onEditSet ? handleSelectSetFromProgress : undefined}
                      onOpenPlateCalc={onOpenPlateCalc}
                    />
                  )}
                  {!cardioActivity && loadOptional && !showLoadCard && (
                    <button
                      type="button"
                      onClick={() => {
                        haptics.impact('light');
                        setLoadOpenFor(exercise.id);
                      }}
                      data-testid="add-load"
                      className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                      style={{
                        alignSelf: 'center',
                        marginTop: 6,
                        minHeight: 44,
                        padding: '0 14px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--fs-link)',
                        fontFamily: 'var(--font-body)',
                        fontWeight: 600,
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      <Plus size={14} strokeWidth={2.5} aria-hidden />
                      הוספת משקל (חגורה, אפוד)
                    </button>
                  )}

                  {/* Gap */}
                  <div style={{ height: 8, flexShrink: 0 }} />
                </>
              )}

              {/* 5C: Last time + the next target. "אימון קודם" is what this set was
              last session (Strong/Hevy convention). The chip is the progression
              engine's verdict for today, from the lifter's own history, with one
              short reason under it. It replaced a fixed "+2.5 ק״ג" that showed
              the same nudge after a failed set, a deload week or a dumbbell curl. */}
              {!isExerciseComplete && (hasPreviousValue || showSuggestion) && (
                <>
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      padding: showSuggestion ? '2px 14px 10px' : '8px 14px',
                      background: 'color-mix(in srgb, var(--fs-accent) 7%, var(--fs-surface))',
                      border: '1px solid color-mix(in srgb, var(--fs-accent) 22%, transparent)',
                      borderRadius: 14,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexWrap: 'wrap',
                        columnGap: 8,
                        minHeight: showSuggestion ? 44 : undefined,
                      }}
                    >
                      {hasPreviousValue && previousSet && (
                        <>
                          <span
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 11,
                              fontWeight: 600,
                              // Text-safe accent ink: --fs-accent itself is ~2:1 on
                              // this light tint.
                              color: 'var(--fs-link)',
                              letterSpacing: '-0.01em',
                            }}
                          >
                            אימון קודם:
                          </span>
                          <span
                            style={{
                              fontFamily: 'var(--font-display)',
                              fontSize: 13,
                              fontWeight: 600,
                              color: 'var(--fs-ink)',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {timedHold && previousSet.duration ? (
                              <span dir="ltr" className="kinetic-number">
                                {formatHold(previousSet.duration)}
                              </span>
                            ) : null}
                            {timedHold && previousSet.duration && previousSet.weight ? ' · ' : ''}
                            {previousSet.weight ? (
                              <>
                                <span dir="ltr" className="kinetic-number">
                                  {previousSet.weight}
                                </span>{' '}
                                ק״ג
                              </>
                            ) : null}
                            {!timedHold && previousSet.weight && previousSet.reps ? ' × ' : ''}
                            {!timedHold && previousSet.reps ? (
                              <span dir="ltr" className="kinetic-number">
                                {previousSet.reps}
                              </span>
                            ) : null}
                          </span>
                          {previousSet.rpe != null && previousSet.rpe > 0 && (
                            <span
                              style={{
                                fontFamily: 'var(--font-body)',
                                fontSize: 10.5,
                                fontWeight: 600,
                                color: 'var(--fs-muted)',
                              }}
                            >
                              <span dir="ltr" className="kinetic-number">
                                RPE {previousSet.rpe}
                              </span>
                            </span>
                          )}
                          {canCopyPreviousBoth && (
                            <button
                              type="button"
                              onClick={handleCopyPreviousBoth}
                              data-testid="copy-previous-set"
                              aria-label={`שכפול אימון קודם: ${previousSet.weight ?? 0} ק״ג כפול ${previousSet.reps ?? 0}`}
                              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-95 transition-transform"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                minHeight: 44,
                                padding: '0 2px',
                                background: 'transparent',
                                border: 'none',
                                cursor: 'pointer',
                                WebkitTapHighlightColor: 'transparent',
                              }}
                            >
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  padding: '5px 10px',
                                  borderRadius: 999,
                                  background: 'var(--fs-surface)',
                                  border:
                                    '1px solid color-mix(in srgb, var(--fs-accent) 36%, var(--color-border))',
                                  fontFamily: 'var(--font-body)',
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  color: 'var(--fs-accent-text)',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                <Copy size={12} strokeWidth={2.5} aria-hidden="true" />
                                <span>שכפול קודם</span>
                              </span>
                            </button>
                          )}
                        </>
                      )}
                      {showSuggestion && suggestion && (
                        <ProgressionChip
                          suggestion={suggestion}
                          applied={suggestionApplied}
                          onApply={handleApplySuggestion}
                          onApplyAll={handleApplySuggestionAll}
                          remainingWorkingSets={remainingWorkingIndices.length}
                          appliedAll={suggestionAppliedAll}
                        />
                      )}
                    </div>
                    {showSuggestion && suggestion && (
                      <span
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 11,
                          fontWeight: 500,
                          lineHeight: 1.35,
                          color: 'var(--fs-muted)',
                          textAlign: 'center',
                        }}
                      >
                        {suggestion.reason}
                      </span>
                    )}
                  </div>
                  <div style={{ height: 12, flexShrink: 0 }} />
                </>
              )}

              {/* 5D: Per-set actions — RPE + add-set sit inline (used every set);
              the occasional tools (plates, edit, drop legs, alternatives,
              superset) live one tap away in the כלים sheet so the live surface
              stays uncluttered. Undo trails as a quick safety affordance. */}
              {hasActionRow && (
                <div
                  ref={actionRowRef}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    marginTop: 8,
                    flexShrink: 0,
                    overflowX: 'auto',
                    scrollbarWidth: 'none',
                    // Five chips is reachable (a completed warmup lets "תרגיל חלופי"
                    // and undo coexist) and needs ~418.7px of content inside a 362px
                    // row at a 390px viewport. The 56.7px cannot be reclaimed: undo
                    // is a 44px touch target and the labelled chips would have to
                    // drop to ~4px of inline padding. So the row scrolls — but the
                    // overflow has to be reachable and legible, not a mystery.
                    touchAction: 'pan-x',
                    overscrollBehaviorInline: 'contain',
                    scrollSnapType: 'inline proximity',
                    scrollPaddingInline: 2,
                    maskImage: actionRowOverflows ? ACTION_ROW_EDGE_FADE : undefined,
                    WebkitMaskImage: actionRowOverflows ? ACTION_ROW_EDGE_FADE : undefined,
                  }}
                >
                  {showFormCheckChip && (
                    <FormCheckChip
                      onClick={() => {
                        haptics.impact('light');
                        setShowFormCheck(true);
                      }}
                    />
                  )}
                  {showWarmupChip && onAddWarmupRamp && (
                    <ActionChip
                      icon={<Flame size={14} strokeWidth={2.5} aria-hidden="true" />}
                      label="חימום אוטומטי"
                      onClick={() => {
                        haptics.impact('light');
                        onAddWarmupRamp(effectiveWorkingWeight);
                      }}
                      ariaLabel={`הוספת סטי חימום אוטומטיים מתוך ${effectiveWorkingWeight} ק״ג`}
                    />
                  )}
                  {showAlternativesChip && (
                    <ActionChip
                      icon={<Repeat size={14} strokeWidth={2.5} aria-hidden="true" />}
                      label="תרגיל חלופי"
                      onClick={() => {
                        haptics.impact('light');
                        setShowAlternatives(true);
                      }}
                      ariaLabel="החלפת התרגיל בתרגיל חלופי"
                    />
                  )}
                  {showInlineAddSet && (
                    <ActionChip
                      icon={<Plus size={14} strokeWidth={2.5} aria-hidden="true" />}
                      label="הוספת סט"
                      onClick={() => {
                        haptics.impact('light');
                        onAddSet?.();
                      }}
                      ariaLabel="הוספת סט לתרגיל"
                    />
                  )}
                  {showAiChip && (
                    <ActionChip
                      icon={<Sparkles size={14} strokeWidth={2.5} aria-hidden="true" />}
                      label="מאמן AI"
                      onClick={() => {
                        haptics.impact('light');
                        onOpenAICoach?.();
                      }}
                      ariaLabel="מאמן AI, מדריך תרגיל ופתק לסט"
                    />
                  )}
                  {hasAnyTools && (
                    <ActionChip
                      icon={<Wrench size={14} strokeWidth={2.5} aria-hidden="true" />}
                      label="כלים"
                      onClick={() => setShowToolsSheet(true)}
                      ariaLabel="כלים נוספים לתרגיל"
                    />
                  )}
                  <div style={{ flex: 1 }} />
                  {showUndoChip && (
                    <ActionChip
                      icon={<RotateCcw size={14} strokeWidth={2.5} aria-hidden="true" />}
                      onClick={() => onUndo?.()}
                      ariaLabel="ביטול סט אחרון"
                    />
                  )}
                </div>
              )}
              {/* Inline quick set note on mobile too — lets lifters jot cues like bench notch */}
              {!isExerciseComplete && onEditSet && (
                <div style={{ marginTop: 10 }}>
                  <InlineExerciseNote
                    note={currentSet.notes ?? ''}
                    onSaveNote={(nextNote) => onEditSet(displaySetIndex, { notes: nextNote })}
                  />
                </div>
              )}
            </>
          )}
        </div>

        {/* ── BOTTOM SHEETS (portals, not layout) ──
            Each is gated on `*Mounted` so a sheet the user has not opened is
            never constructed, and a sheet being dismissed survives long enough
            to animate out. `isOpen` still drives the sheet's own transition. */}
        {formCheckMounted && (
          <Suspense fallback={null}>
            <FormCheckOverlay
              isOpen={showFormCheck}
              onClose={() => setShowFormCheck(false)}
              exerciseName={exercise.name || ''}
              exerciseId={exercise.id}
              setIndex={displaySetIndex}
              setNumber={
                (exercise.sets ?? []).slice(0, displaySetIndex + 1).filter((s) => !s.isWarmup)
                  .length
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
                } else onUpdateSet('reps', value);
              }}
              onCompleteSet={onCompleteSet}
            />
          </Suspense>
        )}

        {toolsSheetMounted && (
          <Suspense fallback={null}>
            <WorkoutToolsSheet
              isOpen={showToolsSheet}
              onClose={() => setShowToolsSheet(false)}
              exerciseName={exercise.name || ''}
              tools={tools}
            />
          </Suspense>
        )}

        {canUseOneRmCalc && oneRmCalcMounted && (
          <Suspense fallback={null}>
            <OneRepMaxCalculatorSheet
              isOpen={showOneRmCalc}
              onClose={() => setShowOneRmCalc(false)}
              initialWeight={oneRmInitialWeight}
              initialReps={oneRmInitialReps}
              exerciseName={exercise.name || undefined}
            />
          </Suspense>
        )}

        {onLogInterval && intervalTimerMounted && (
          <ModalOverlay
            isOpen={showIntervalTimer}
            onClose={() => setShowIntervalTimer(false)}
            variant="fullscreen"
            zLevel="extreme"
            closeOnBackdropClick={false}
            ariaLabel="טיימר אינטרוולים"
          >
            <div style={{ width: '100%', height: '100dvh' }}>
              <Suspense fallback={null}>
                <IntervalTimer
                  onClose={() => setShowIntervalTimer(false)}
                  onSave={(result) => {
                    onLogInterval(result);
                    setShowIntervalTimer(false);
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
              onClose={() => {
                setShowSetEditor(false);
                setEditTargetSetIndex(null);
              }}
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
              onClose={() => setShowRPEPicker(false)}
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
              onClose={() => setShowDropSetSheet(false)}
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
              onClose={() => setShowAlternatives(false)}
            />
          </Suspense>
        )}
      </div>
    );
  }
);

ExerciseDisplay.displayName = 'ExerciseDisplay';

export default ExerciseDisplay;
