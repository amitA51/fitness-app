// Pure descriptor builder for the WorkoutToolsSheet action list.
// Called only while the sheet is open/mounted so closed renders allocate zero items.

import {
  Calculator,
  Disc,
  Edit,
  Flame,
  Layers,
  Link2,
  Star,
  Timer,
  TrendingDown,
  Unlink,
  Zap,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { CardioActivity, Exercise, SetTechnique, WorkoutSet } from '../../../../types';
import type { WorkoutTool } from '../WorkoutToolsSheet';

export interface BuildWorkoutToolsParams {
  exercise: Exercise;
  currentSet: WorkoutSet;
  isExerciseComplete: boolean;
  cardioActivity: CardioActivity | null;
  timedHold: boolean;
  completedSetsCount: number;
  canAddWarmupRamp: boolean;
  canUseOneRmCalc: boolean;
  effectiveWorkingWeight: number;
  loadOptional: boolean;
  isInSuperset: boolean;
  hasOnUpdateSetSegments: boolean;
  hasOnEditSet: boolean;
  hasOnUpdateRPE: boolean;
  hasOnLogInterval: boolean;
  onToggleTechnique?: ((technique: SetTechnique, value: boolean) => void) | undefined;
  onAddWarmupRamp?: ((workingWeight: number) => void) | undefined;
  onOpenPlateCalc?: (() => void) | undefined;
  onRemoveSuperset?: ((exerciseId: string) => void) | undefined;
  onCreateSuperset?: ((exerciseId: string) => void) | undefined;
  onOpenRpePicker: () => void;
  onOpenDropSetSheet: () => void;
  onOpenSetEditor: () => void;
  onOpenOneRmCalc: () => void;
  onOpenIntervalTimer: () => void;
  onMediumHaptic: () => void;
}

export function buildWorkoutTools(params: BuildWorkoutToolsParams): WorkoutTool[] {
  const {
    exercise,
    currentSet,
    isExerciseComplete,
    cardioActivity,
    timedHold,
    completedSetsCount,
    canAddWarmupRamp,
    canUseOneRmCalc,
    effectiveWorkingWeight,
    loadOptional,
    isInSuperset,
    hasOnUpdateSetSegments,
    hasOnEditSet,
    hasOnUpdateRPE,
    hasOnLogInterval,
    onToggleTechnique,
    onAddWarmupRamp,
    onOpenPlateCalc,
    onRemoveSuperset,
    onCreateSuperset,
    onOpenRpePicker,
    onOpenDropSetSheet,
    onOpenSetEditor,
    onOpenOneRmCalc,
    onOpenIntervalTimer,
    onMediumHaptic,
  } = params;

  const list: WorkoutTool[] = [];

  if (onToggleTechnique && !isExerciseComplete && !cardioActivity) {
    const techniques: {
      id: SetTechnique;
      label: string;
      caption: string;
      icon: ReactNode;
      on: boolean;
    }[] = [
      {
        id: 'warmup',
        label: 'סט חימום',
        caption: 'סט הרמה, לא נספר בנפח ולא בשיאים',
        icon: <Flame size={19} strokeWidth={2.2} aria-hidden="true" />,
        on: Boolean(currentSet.isWarmup),
      },
      {
        id: 'dropSet',
        label: 'דרופ-סט',
        caption: 'הורדת משקל והמשך מיד באותו סט',
        icon: <TrendingDown size={19} strokeWidth={2.2} aria-hidden="true" />,
        on: Boolean(currentSet.isDropSet),
      },
      {
        id: 'failure',
        label: 'עד כשל',
        caption: 'הסט בוצע עד כשל טכני',
        icon: <Zap size={19} strokeWidth={2.2} aria-hidden="true" />,
        on: Boolean(currentSet.isFailure),
      },
      {
        id: 'restPause',
        label: 'רסט-פוז',
        caption: 'הפוגה קצרה בתוך הסט והמשך',
        icon: <Timer size={19} strokeWidth={2.2} aria-hidden="true" />,
        on: Boolean(currentSet.isRestPause),
      },
    ];
    for (const t of techniques) {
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

  if (hasOnUpdateRPE && !isExerciseComplete) {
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
      dot: Boolean(currentSet.rpe),
      onSelect: onOpenRpePicker,
    });
  }

  if (hasOnUpdateSetSegments && currentSet.isDropSet) {
    list.push({
      id: 'drop-segments',
      group: 'רישום הסט',
      icon: <Layers size={18} strokeWidth={2.2} aria-hidden="true" />,
      label: 'מקטעי דרופ-סט',
      caption: 'רישום כל ירידת משקל בתוך הסט',
      onSelect: onOpenDropSetSheet,
      dot: Boolean(currentSet.segments && currentSet.segments.length > 0),
    });
  }

  if (completedSetsCount > 0 && hasOnEditSet && !cardioActivity && !timedHold) {
    list.push({
      id: 'edit-sets',
      group: 'רישום הסט',
      icon: <Edit size={18} strokeWidth={2.2} aria-hidden="true" />,
      label: 'עריכת סטים',
      caption: 'תיקון משקל או חזרות בסטים שהושלמו',
      onSelect: onOpenSetEditor,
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
      onSelect: onOpenOneRmCalc,
    });
  }

  if (onOpenPlateCalc && !cardioActivity && !loadOptional) {
    list.push({
      id: 'plates',
      group: 'התרגיל',
      icon: <Disc size={18} strokeWidth={2.2} aria-hidden="true" />,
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
        onMediumHaptic();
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
        onMediumHaptic();
        onCreateSuperset(exercise.id);
      },
    });
  }

  if (hasOnLogInterval) {
    list.push({
      id: 'interval-timer',
      group: 'שעון',
      icon: <Timer size={18} strokeWidth={2.2} aria-hidden="true" />,
      label: 'טיימר אינטרוולים',
      caption: 'טבטה, EMOM, AMRAP, על זמן — התוצאה נשמרת באימון',
      onSelect: onOpenIntervalTimer,
    });
  }

  return list;
}
