// ExerciseDisplay - Fresh Steel v2 Active Workout Layout
// Exercise card (pinned) → input cards → previous badge → action group
// No dark hero panel, no internal SlideToComplete

import {
  Check,
  ChevronLeft,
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
  type CSSProperties,
  type ReactNode,
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { useIsDesktop } from '../../../hooks/useMediaQuery';
import { useMountWhileOpen } from '../../../hooks/useMountWhileOpen';
import type {
  Exercise,
  ProgramExtras,
  RpeTag,
  SetSegment,
  SetTechnique,
  WorkoutSet,
} from '../../../types';
import { resolveCardioActivity } from '../../../utils/cardio';
import { ModalOverlay } from '../../ui/ModalOverlay';
import { formatHold, isBodyweightExercise, isTimedHoldExercise } from '../core/exerciseModes';
import type { IntervalResult } from '../core/intervalTimer';
import type { SupersetGroup, SwapLibraryMeta } from '../core/workoutTypes';
import { usePreviousSetData } from '../hooks/usePreviousSetData';
import {
  type ProgressionSuggestion,
  type SuggestionKind,
  useProgressionSuggestion,
} from '../hooks/useProgressionSuggestion';
import ActionChip from './ActionChip';
import AlternativesSheet from './AlternativesSheet';
import CardioSetInputs from './CardioSetInputs';
import DesktopSetTable from './DesktopSetTable';
import DropSetSheet from './DropSetSheet';
import IntervalTimer from './IntervalTimer';
import RPEPicker from './RPEPicker';
import SetEditBottomSheet from './SetEditBottomSheet';
import SetInputCard from './SetInputCard';
import { SetProgress } from './SetProgress';
import TimedHoldInput from './TimedHoldInput';
import WorkoutToolsSheet, { type WorkoutTool } from './WorkoutToolsSheet';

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

// ============================================================
// PRESCRIPTION BLOCK
// Surfaces the program's full prescription under the exercise title so a program
// day reads like the PDF: rep range, RPE arrow, rest range, warmup count, the
// last-set intensity technique, and the freeform coaching cue. Pulls structured
// fields straight from programExtras (no string re-parsing). Reuses the prInfo
// mono-pill idiom (color-mix accent tints, var(--font-mono)); numerics/ranges
// are bidi-isolated (<bdi dir="ltr">) for correct RTL/Hebrew rendering. Collapses
// gracefully when fields are absent (regular, non-program templates).
// ============================================================

const coachPillBase: CSSProperties = {
  padding: '5px 11px',
  borderRadius: 9999,
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: '-0.01em',
  background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))',
  border: '1px solid color-mix(in srgb, var(--fs-accent) 22%, transparent)',
  color: 'var(--fs-accent-2)',
};

const coachPillStrong: CSSProperties = {
  ...coachPillBase,
  background: 'color-mix(in srgb, var(--fs-accent) 20%, var(--fs-surface))',
  border: '1px solid color-mix(in srgb, var(--fs-accent) 36%, transparent)',
};

// One mono prescription pill: an optional Hebrew micro-label plus a bidi-isolated
// value (numbers/ranges/arrows render LTR inside the RTL card).
function PrescPill({
  label,
  value,
  strong = false,
}: {
  label?: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <span style={strong ? coachPillStrong : coachPillBase}>
      {label ? `${label} ` : ''}
      <bdi dir="ltr">{value}</bdi>
    </span>
  );
}

function PrescriptionBlock({ extras }: { extras: ProgramExtras }) {
  const {
    repRange,
    earlyRpe,
    lastRpe,
    rpeTarget,
    restRange,
    warmupSets,
    warmupRange,
    workingSets,
    intensityTechnique,
  } = extras;

  // RPE: prefer the PDF's early→last arrow; fall back to the numeric last-set
  // target. Matches the Program day-card language so the two surfaces agree.
  const rpeText =
    earlyRpe && lastRpe
      ? `RPE ${earlyRpe}→${lastRpe}`
      : typeof rpeTarget === 'number'
        ? `RPE ${rpeTarget}`
        : null;

  const hasWarmup = typeof warmupSets === 'number' && warmupSets > 0;
  // Prefer the plan's verbatim warmup prescription (e.g. "2–3") over the flat
  // resolved count so the pill reads exactly like the program.
  const warmupValue = warmupRange && warmupRange.length > 0 ? warmupRange : `×${warmupSets}`;
  const hasWorkingSets = typeof workingSets === 'number' && workingSets > 0;
  // The freeform coaching cue (tempo/pause/setup) is NOT shown here — it lives
  // in the AI coach panel now, so the card keeps only the compact prescription.
  const hasPills = Boolean(
    repRange || rpeText || restRange || hasWarmup || hasWorkingSets || intensityTechnique
  );
  if (!hasPills) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
      {hasPills && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {repRange && <PrescPill label="חזרות" value={repRange} />}
          {rpeText && <PrescPill value={rpeText} />}
          {restRange && <PrescPill label="מנוחה" value={restRange} />}
          {hasWorkingSets && <PrescPill label="סטים" value={`×${workingSets}`} />}
          {hasWarmup && <PrescPill label="חימום" value={warmupValue} />}
          {intensityTechnique && (
            <span style={coachPillStrong}>סט אחרון · {intensityTechnique}</span>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================
// PROGRESSION CHIP
// The engine's next target as one tappable chip: an arrow, a loadable number.
// A tap fills the CURRENT set through the same onUpdateSet path the steppers and
// the numpad use — it never logs a set, so a suggestion the lifter disagrees
// with costs a glance, not a bad set. The visible pill is compact; the button
// around it is the 44px target. The number is always --fs-ink (never a tinted
// ink that loses contrast on a tint); the arrow carries the tone.
// ============================================================

const CHIP_TONE: Record<
  SuggestionKind,
  { glyph: string; glyphColor: string; background: string; border: string }
> = {
  increase: {
    glyph: '↑',
    // --fs-link is the text-safe accent ink in every theme.
    glyphColor: 'var(--fs-link)',
    background: 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))',
    border: '1px solid color-mix(in srgb, var(--fs-accent) 45%, transparent)',
  },
  hold: {
    glyph: '=',
    glyphColor: 'var(--fs-muted)',
    background: 'var(--fs-surface)',
    border: '1px solid var(--fs-steel)',
  },
  decrease: {
    glyph: '↓',
    glyphColor: 'var(--fs-warn)',
    background: 'var(--color-warning-muted)',
    border: '1px solid color-mix(in srgb, var(--fs-warn) 45%, transparent)',
  },
};

function ProgressionChip({
  suggestion,
  applied,
  onApply,
}: {
  suggestion: ProgressionSuggestion;
  applied: boolean;
  onApply: () => void;
}) {
  const tone = CHIP_TONE[suggestion.kind];
  return (
    <button
      type="button"
      onClick={onApply}
      aria-label={
        applied ? `כבר בסט הנוכחי: ${suggestion.value}. ${suggestion.reason}` : suggestion.ariaLabel
      }
      data-testid="progression-chip"
      data-kind={suggestion.kind}
      className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-95 transition-transform"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 44,
        minWidth: 44,
        padding: '0 2px',
        background: 'transparent',
        border: 'none',
        borderRadius: 999,
        cursor: 'pointer',
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      <span
        dir="ltr"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          padding: '4px 11px',
          borderRadius: 999,
          background: tone.background,
          border: tone.border,
          fontFamily: 'var(--font-display)',
          fontSize: 13,
          fontWeight: 700,
          color: 'var(--fs-ink)',
          fontVariantNumeric: 'tabular-nums',
          letterSpacing: '-0.01em',
          whiteSpace: 'nowrap',
        }}
      >
        {applied ? (
          <Check size={13} strokeWidth={3} aria-hidden style={{ color: tone.glyphColor }} />
        ) : (
          <span aria-hidden style={{ color: tone.glyphColor, fontWeight: 800 }}>
            {tone.glyph}
          </span>
        )}
        {suggestion.value}
      </span>
    </button>
  );
}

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
    const haptics = useHapticFeedback();

    const { previousSet, previousSets, showGhostWeight, showGhostReps } = usePreviousSetData(
      exercise.name,
      displaySetIndex,
      currentSet,
      showGhostValues
    );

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

    // A strip of zeros (a skipped warmup saved as 0 × 0) has nothing to say.
    const hasPreviousValue =
      !cardioActivity &&
      !!previousSet &&
      !!(previousSet.weight || previousSet.reps || (timedHold && previousSet.duration));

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
    const handleCommitGhostReps = useCallback((v: number) => onUpdateSet('reps', v), [onUpdateSet]);

    // Everything occasional lives in the כלים sheet, grouped into short named
    // sections so a nine-row list still reads at a glance. The live surface
    // keeps only what a trainee touches every single set.
    const tools: WorkoutTool[] = [];

    // Set type — these used to be an always-on pill row under the exercise card
    // (חימום · דרופ · כשל · מנוחה-קצרה). They are marked once in a while, not
    // every set, so they moved in here as toggles that keep the sheet open.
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
          icon: <Flame size={19} strokeWidth={2.2} />,
          on: !!currentSet.isWarmup,
        },
        {
          id: 'dropSet',
          label: 'דרופ-סט',
          caption: 'הורדת משקל והמשך מיד באותו סט',
          icon: <TrendingDown size={19} strokeWidth={2.2} />,
          on: !!currentSet.isDropSet,
        },
        {
          id: 'failure',
          label: 'עד כשל',
          caption: 'הסט בוצע עד כשל טכני',
          icon: <Zap size={19} strokeWidth={2.2} />,
          on: !!currentSet.isFailure,
        },
        {
          id: 'restPause',
          label: 'רסט-פוז',
          caption: 'הפוגה קצרה בתוך הסט והמשך',
          icon: <Timer size={19} strokeWidth={2.2} />,
          on: !!currentSet.isRestPause,
        },
      ];
      for (const t of TECHNIQUES) {
        tools.push({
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

    // Logging aids for the set that is open right now.
    if (onUpdateRPE && !isExerciseComplete) {
      const target = exercise.programExtras?.rpeTarget;
      tools.push({
        id: 'rpe',
        group: 'רישום הסט',
        icon: <Star size={18} strokeWidth={2.2} fill={currentSet.rpe ? 'currentColor' : 'none'} />,
        label: 'דירוג מאמץ (RPE)',
        caption: currentSet.rpe
          ? `נבחר: ${currentSet.rpe}`
          : target !== undefined
            ? `היעד בתוכנית: ${target}`
            : 'כמה קשה היה הסט',
        dot: !!currentSet.rpe,
        onSelect: () => setShowRPEPicker(true),
      });
    }
    if (onUpdateSetSegments && currentSet.isDropSet) {
      tools.push({
        id: 'drop-segments',
        group: 'רישום הסט',
        icon: <Layers size={18} strokeWidth={2.2} />,
        label: 'מקטעי דרופ-סט',
        caption: 'רישום כל ירידת משקל בתוך הסט',
        onSelect: () => setShowDropSetSheet(true),
        dot: !!(currentSet.segments && currentSet.segments.length > 0),
      });
    }
    if (completedSetsCount > 0 && onEditSet && !cardioActivity && !timedHold) {
      tools.push({
        id: 'edit-sets',
        group: 'רישום הסט',
        icon: <Edit size={18} strokeWidth={2.2} />,
        label: 'עריכת סטים',
        caption: 'תיקון משקל או חזרות בסטים שהושלמו',
        onSelect: () => setShowSetEditor(true),
      });
    }
    // Warm-up generator (Hevy warm-up-calculator pattern): only when there is
    // a meaningful working weight to ramp from and no warmups exist yet —
    // the reducer is idempotent, but hiding a dead tool beats disabling it.
    if (
      onAddWarmupRamp &&
      !isExerciseComplete &&
      !(exercise.sets ?? []).some((s) => s.isWarmup) &&
      (currentSet.weight ?? 0) >= 20
    ) {
      tools.push({
        id: 'warmup-ramp',
        group: 'חימום',
        icon: <Flame size={18} strokeWidth={2.2} />,
        label: 'סטי חימום אוטומטיים',
        caption: `40% · 60% · 80% מתוך ${currentSet.weight} ק״ג`,
        onSelect: () => onAddWarmupRamp(currentSet.weight ?? 0),
      });
    }
    if (onOpenPlateCalc && !cardioActivity && !loadOptional) {
      tools.push({
        id: 'plates',
        group: 'התרגיל',
        icon: (
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 13, fontWeight: 800 }}>ק״ג</span>
        ),
        label: 'מחשבון פלטות',
        caption: 'איך להעמיס את המוט למשקל היעד',
        onSelect: onOpenPlateCalc,
      });
    }
    if (isInSuperset && onRemoveSuperset) {
      tools.push({
        id: 'superset-remove',
        group: 'התרגיל',
        icon: <Unlink size={18} strokeWidth={2.2} />,
        label: 'ביטול סופרסט',
        caption: 'הפרדת התרגיל מהסופרסט',
        active: true,
        onSelect: () => {
          haptics.impact('medium');
          onRemoveSuperset(exercise.id);
        },
      });
    } else if (onCreateSuperset) {
      tools.push({
        id: 'superset-create',
        group: 'התרגיל',
        icon: <Link2 size={18} strokeWidth={2.2} />,
        label: 'סופרסט או מעגל',
        caption: 'שני תרגילים ומעלה ברצף, מנוחה רק בסוף הסבב',
        onSelect: () => {
          haptics.impact('medium');
          onCreateSuperset(exercise.id);
        },
      });
    }
    if (onLogInterval) {
      tools.push({
        id: 'interval-timer',
        group: 'שעון',
        icon: <Timer size={18} strokeWidth={2.2} />,
        label: 'טיימר אינטרוולים',
        caption: 'טבטה, EMOM, AMRAP, על זמן — התוצאה נשמרת באימון',
        onSelect: () => setShowIntervalTimer(true),
      });
    }

    // Inline per-set chips. Swapping the movement is a decision made BEFORE the
    // first working set, so it takes the front slot (RPE moved into the sheet);
    // add-set is meaningful only while a set is open — once the exercise is done
    // the completed panel already offers it.
    const showAlternativesChip = workingCompleted === 0 && !!onSwapExercise && !isExerciseComplete;
    const showInlineAddSet = !isExerciseComplete && !!onAddSet;
    const showUndoChip = completedSetsCount > 0 && !!onUndo;
    // The AI coach used to sit in the pinned note strip above the sets; that
    // strip is gone, so the coach (which now also hosts the set note) gets its
    // own chip here.
    const showAiChip = !!onOpenAICoach;
    // Chip count drives both whether the row renders and whether it can overflow.
    const actionChipCount =
      (showAlternativesChip ? 1 : 0) +
      (showInlineAddSet ? 1 : 0) +
      (showAiChip ? 1 : 0) +
      (tools.length > 0 ? 1 : 0) +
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
        {/* ── EXERCISE CARD (spec §4) — pinned, light bg, accent top line ── */}
        <div
          className="px-3.5 pt-3 lg:px-6 lg:pt-5 shrink-0"
          style={{ background: 'var(--fs-bg)' }}
        >
          <div
            style={{
              position: 'relative',
              overflow: 'hidden',
              background: 'var(--fs-surface)',
              border: '1px solid var(--fs-steel)',
              borderRadius: 'var(--radius-asymmetric)',
              padding: '14px 16px 12px',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            {/* Top accent gradient line */}
            <div
              aria-hidden
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: 3,
                background: 'linear-gradient(90deg, var(--fs-accent), var(--fs-accent-2))',
              }}
            />

            {/* Row 1: Exercise name + PR badge + desktop quick tools */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                marginBottom: 8,
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: isDesktop ? 24 : 21,
                  color: 'var(--fs-heading)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  flex: 1,
                  minWidth: 160,
                }}
              >
                {exercise.name || 'תרגיל ללא שם'}
              </span>
              {showCoachWeightMark && (
                <span
                  data-testid="coach-weight-mark"
                  style={{
                    flexShrink: 0,
                    padding: '3px 9px',
                    borderRadius: 9999,
                    background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))',
                    border: '1px solid color-mix(in srgb, var(--fs-accent) 22%, transparent)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 11,
                    fontWeight: 600,
                    letterSpacing: '-0.01em',
                    // Text-safe accent ink in both themes.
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
                    border: '1px solid color-mix(in srgb, var(--fs-accent) 25%, transparent)',
                    borderRadius: 8,
                    fontFamily: 'var(--font-mono)',
                    fontSize: 10,
                    fontWeight: 700,
                    color: 'var(--fs-accent-2)',
                    letterSpacing: '-0.01em',
                    direction: 'ltr',
                  }}
                >
                  {prInfo}
                </span>
              )}
            </div>

            {/* Desktop direct tool strip — surfaces plate calc, AI coach, swap, superset & timer inline */}
            {isDesktop && (
              <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                {showAiChip && (
                  <ActionChip
                    icon={<Sparkles size={14} strokeWidth={2.5} />}
                    label="מאמן AI והערות"
                    onClick={() => onOpenAICoach?.()}
                    ariaLabel="מאמן AI, מדריך תרגיל ופתק לסט"
                  />
                )}
                {onOpenPlateCalc && !cardioActivity && !loadOptional && (
                  <ActionChip
                    icon={
                      <span
                        style={{ fontFamily: 'var(--font-mono)', fontSize: 11, fontWeight: 800 }}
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
                            direction: 'ltr',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {previousSet.weight ? `${previousSet.weight} ק״ג` : ''}
                          {previousSet.weight && previousSet.reps ? ' × ' : ''}
                          {previousSet.reps ? `${previousSet.reps}` : ''}
                        </span>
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
                    />
                  )}
                </div>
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
                        התרגיל הושלם ({workingCompleted}/{workingTotal} סטים)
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
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11,
                      color: 'var(--fs-muted)',
                      letterSpacing: '-0.01em',
                      direction: 'ltr',
                    }}
                  >
                    {workingCompleted} / {workingTotal} סטים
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
                        color: 'var(--fs-accent-2)',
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
                  reps (load optional) for bodyweight, weight × reps otherwise */}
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
                  ) : (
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
                        />
                      )}
                      {timedHold ? (
                        <TimedHoldInput
                          key={currentSet.id}
                          set={currentSet}
                          previousSet={previousSet}
                          onChange={(updates) => onEditSet?.(displaySetIndex, updates)}
                          showButtons={enableQuickRepsButtons}
                        />
                      ) : (
                        <SetInputCard
                          label="חזרות"
                          value={currentSet.reps || 0}
                          ghostValue={previousSet?.reps}
                          showGhost={showGhostReps}
                          incrementAmount={1}
                          onTap={handleRepsTap}
                          onIncrement={handleIncrementReps}
                          onDecrement={handleDecrementReps}
                          onCommitGhost={handleCommitGhostReps}
                          showButtons={enableQuickRepsButtons}
                        />
                      )}
                    </div>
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
                      padding: showSuggestion ? '0 12px 8px' : '7px 14px',
                      background: 'color-mix(in srgb, var(--fs-accent) 8%, var(--fs-surface))',
                      border: '1px solid color-mix(in srgb, var(--fs-accent) 20%, transparent)',
                      borderRadius: 10,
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
                              direction: 'ltr',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {timedHold && previousSet.duration
                              ? formatHold(previousSet.duration)
                              : ''}
                            {timedHold && previousSet.duration && previousSet.weight ? ' · ' : ''}
                            {previousSet.weight ? `${previousSet.weight} ק״ג` : ''}
                            {!timedHold && previousSet.weight && previousSet.reps ? ' × ' : ''}
                            {!timedHold && previousSet.reps ? `${previousSet.reps}` : ''}
                          </span>
                          {previousSet.rpe != null && previousSet.rpe > 0 && (
                            <span
                              style={{
                                fontFamily: 'var(--font-body)',
                                fontSize: 10,
                                fontWeight: 600,
                                color: 'var(--fs-muted)',
                                letterSpacing: '-0.01em',
                              }}
                            >
                              RPE {previousSet.rpe}
                            </span>
                          )}
                        </>
                      )}
                      {showSuggestion && suggestion && (
                        <ProgressionChip
                          suggestion={suggestion}
                          applied={suggestionApplied}
                          onApply={handleApplySuggestion}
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
                  {showAlternativesChip && (
                    <ActionChip
                      icon={<Repeat size={14} strokeWidth={2.5} />}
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
                      icon={<Plus size={14} strokeWidth={2.5} />}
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
                      icon={<Sparkles size={14} strokeWidth={2.5} />}
                      label="מאמן AI"
                      onClick={() => {
                        haptics.impact('light');
                        onOpenAICoach?.();
                      }}
                      ariaLabel="מאמן AI, מדריך תרגיל ופתק לסט"
                    />
                  )}
                  {tools.length > 0 && (
                    <ActionChip
                      icon={<Wrench size={14} strokeWidth={2.5} />}
                      label="כלים"
                      onClick={() => setShowToolsSheet(true)}
                      ariaLabel="כלים נוספים לתרגיל"
                    />
                  )}
                  <div style={{ flex: 1 }} />
                  {showUndoChip && (
                    <ActionChip
                      icon={<RotateCcw size={14} strokeWidth={2.5} />}
                      onClick={() => onUndo?.()}
                      ariaLabel="ביטול סט אחרון"
                    />
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* ── BOTTOM SHEETS (portals, not layout) ──
            Each is gated on `*Mounted` so a sheet the user has not opened is
            never constructed, and a sheet being dismissed survives long enough
            to animate out. `isOpen` still drives the sheet's own transition. */}
        {toolsSheetMounted && (
          <WorkoutToolsSheet
            isOpen={showToolsSheet}
            onClose={() => setShowToolsSheet(false)}
            exerciseName={exercise.name || ''}
            tools={tools}
          />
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
              <IntervalTimer
                onClose={() => setShowIntervalTimer(false)}
                onSave={(result) => {
                  onLogInterval(result);
                  setShowIntervalTimer(false);
                }}
              />
            </div>
          </ModalOverlay>
        )}

        {onEditSet && setEditorMounted && (
          <SetEditBottomSheet
            isOpen={showSetEditor}
            sets={exercise.sets || []}
            exerciseName={exercise.name || ''}
            onClose={() => setShowSetEditor(false)}
            onUpdateSet={onEditSet}
          />
        )}

        {onUpdateRPE && rpePickerMounted && (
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
        )}

        {onUpdateSetSegments && dropSetSheetMounted && (
          <DropSetSheet
            isOpen={showDropSetSheet}
            set={currentSet}
            setIndex={displaySetIndex}
            exerciseName={exercise.name || ''}
            weightIncrement={weightIncrement}
            onSave={(segments) => onUpdateSetSegments(displaySetIndex, segments)}
            onClose={() => setShowDropSetSheet(false)}
          />
        )}

        {onSwapExercise && alternativesMounted && (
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
        )}
      </div>
    );
  }
);

ExerciseDisplay.displayName = 'ExerciseDisplay';

export default ExerciseDisplay;
