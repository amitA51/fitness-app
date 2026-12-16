// ExerciseHeaderCard — Pinned Fresh Steel elevated card at the top of ExerciseDisplay.
// Renders exercise bilingual title, muscle group, coach-weight mark, PR badge,
// desktop inline tool strip, program prescription, and segmented SetProgress spine.

import {
  Calculator,
  Check,
  Disc,
  Flame,
  Gauge,
  Link2,
  Repeat,
  Sparkles,
  Timer,
  TrendingUp,
  Unlink,
} from 'lucide-react';
import { memo } from 'react';
import { translateMuscle } from '../../../../constants/muscleNames';
import type { CardioActivity, Exercise } from '../../../../types';
import type { SplitExerciseName } from '../../core/exerciseDisplayName';
import { formatWeightNumber } from '../../overlays/plateCalculatorLogic';
import ActionChip from '../ActionChip';
import { PrescriptionBlock } from '../PrescriptionBlock';
import { SetProgress } from '../SetProgress';
import '../workout-micro.css';
import { FormCheckChip } from './FormCheckChip';
import type { OverloadGoalBanner } from './useExercisePowerTools';

export interface ExerciseHeaderCardProps {
  exercise: Exercise;
  parsedName: SplitExerciseName;
  isDesktop: boolean;
  isExerciseComplete: boolean;
  showCoachWeightMark: boolean;
  prInfo: string;
  showFormCheckChip: boolean;
  showAiChip: boolean;
  canUseOneRmCalc: boolean;
  cardioActivity: CardioActivity | null;
  loadOptional: boolean;
  showAlternativesChip: boolean;
  isInSuperset: boolean;
  displaySetIndex: number;
  totalSets: number;
  completedSetsCount: number;
  warmupIndices: Set<number>;
  workingTotal: number;
  workingCompleted: number;
  warmupTotal: number;
  warmupCompleted: number;
  activeIsWarmup: boolean;
  onOpenFormCheck: () => void;
  onOpenAICoach?: (() => void) | undefined;
  onOpenOneRmCalc: () => void;
  onOpenPlateCalc?: (() => void) | undefined;
  onOpenAlternatives: () => void;
  onCreateSuperset?: ((exerciseId: string) => void) | undefined;
  onRemoveSuperset?: ((exerciseId: string) => void) | undefined;
  onOpenIntervalTimer?: (() => void) | undefined;
  onSelectSetFromProgress?: ((setIndex: number) => void) | undefined;
  overloadGoal?: OverloadGoalBanner | undefined;
  onOpenWarmupSheet?: (() => void) | undefined;
  onOpenRpeLoadSheet?: (() => void) | undefined;
}

export const ExerciseHeaderCard = memo<ExerciseHeaderCardProps>(
  ({
    exercise,
    parsedName,
    isDesktop,
    isExerciseComplete,
    showCoachWeightMark,
    prInfo,
    showFormCheckChip,
    showAiChip,
    canUseOneRmCalc,
    cardioActivity,
    loadOptional,
    showAlternativesChip,
    isInSuperset,
    displaySetIndex,
    totalSets,
    completedSetsCount,
    warmupIndices,
    workingTotal,
    workingCompleted,
    warmupTotal,
    warmupCompleted,
    activeIsWarmup,
    onOpenFormCheck,
    onOpenAICoach,
    onOpenOneRmCalc,
    onOpenPlateCalc,
    onOpenAlternatives,
    onCreateSuperset,
    onRemoveSuperset,
    onOpenIntervalTimer,
    onSelectSetFromProgress,
    overloadGoal,
    onOpenWarmupSheet,
    onOpenRpeLoadSheet,
  }) => (
    <div className="px-3.5 pt-3 lg:px-6 lg:pt-5 shrink-0" style={{ background: 'var(--fs-bg)' }}>
      <div
        className={`relative overflow-hidden rounded-[22px] border border-[var(--color-border)] ${
          isDesktop ? 'px-5 pt-4 pb-3.5' : 'px-4 pt-3.5 pb-3'
        }`}
        style={{
          background: 'var(--fs-surface)',
          boxShadow: 'var(--shadow-card), inset 0 1px 0 var(--fs-surface-shine-subtle)',
        }}
      >
        {/* Subtle top strength-tone hairline */}
        <div
          aria-hidden="true"
          className="absolute top-0 inset-x-0 h-[2.5px]"
          style={{
            background:
              'linear-gradient(90deg, rgba(var(--atmo-strength-rgb), 0.75), var(--atmo-strength-accent))',
          }}
        />

        {/* Row 1: Exercise name + muscle pill + PR badge (protected width so title never crushes on 390px) */}
        <div
          className={`flex items-start justify-between gap-2 ${
            showCoachWeightMark || overloadGoal ? 'mb-1.5' : isDesktop ? 'mb-2.5' : 'mb-2'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="min-w-0 flex flex-col">
              <span
                className={`truncate min-w-0 font-bold leading-[1.15] tracking-[-0.02em] ${
                  isDesktop ? 'text-[24px]' : 'text-[20px]'
                }`}
                style={{
                  fontFamily: 'var(--font-display)',
                  color: 'var(--fs-heading)',
                }}
              >
                {parsedName.primary}
              </span>
              {parsedName.secondary && (
                <span
                  dir="ltr"
                  className="truncate text-end font-medium mt-[1px] text-xs"
                  style={{
                    fontFamily: 'var(--font-body)',
                    color: 'var(--fs-muted)',
                  }}
                >
                  {parsedName.secondary}
                </span>
              )}
            </div>
            {exercise.muscleGroup && (
              <span
                className="shrink-0 px-2.5 py-0.5 rounded-full text-xs font-semibold"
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
          {prInfo && (
            <span
              dir="rtl"
              className="shrink-0 px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap"
              style={{
                background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 28%, transparent)',
                fontFamily: 'var(--font-body)',
                color: 'var(--fs-accent-text)',
              }}
            >
              {prInfo}
            </span>
          )}
        </div>

        {/* Row 1b: Coach prescribed mark + progressive overload micro-target chip */}
        {(showCoachWeightMark || overloadGoal) && (
          <div className={`flex items-center flex-wrap gap-2 ${isDesktop ? 'mb-2.5' : 'mb-2'}`}>
            {showCoachWeightMark && (
              <span
                data-testid="coach-weight-mark"
                className="shrink-0 px-2.5 py-[3px] rounded-full text-xs font-bold tracking-[-0.01em] whitespace-nowrap"
                style={{
                  background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))',
                  border: '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)',
                  fontFamily: 'var(--font-body)',
                  color: 'var(--fs-link)',
                }}
              >
                משקל מהמאמן
              </span>
            )}
            {overloadGoal && (
              <button
                type="button"
                onClick={overloadGoal.onApply}
                aria-pressed={overloadGoal.applied}
                aria-label={
                  overloadGoal.applied
                    ? `היעד הוחל לסט הנוכחי: ${overloadGoal.target.label}`
                    : overloadGoal.target.ariaLabel
                }
                data-testid="overload-target-pill"
                data-strategy={overloadGoal.target.strategy}
                className={`workout-overload-pill focus-ring${
                  overloadGoal.applied ? ' workout-overload-pill--applied' : ''
                }`}
              >
                <span className="workout-overload-pill-inner">
                  {overloadGoal.applied ? (
                    <Check
                      size={13}
                      strokeWidth={2.8}
                      aria-hidden="true"
                      style={{ color: 'var(--fs-accent-text)' }}
                    />
                  ) : (
                    <TrendingUp
                      size={13}
                      strokeWidth={2.5}
                      aria-hidden="true"
                      style={{ color: 'var(--fs-accent-text)' }}
                    />
                  )}
                  <span className="workout-overload-pill-prefix">יעד היום:</span>
                  <span
                    className="tabular-nums"
                    style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
                  >
                    {overloadGoal.target.targetWeight !== null ? (
                      <>
                        <span dir="ltr" className="kinetic-number">
                          {formatWeightNumber(overloadGoal.target.targetWeight)}
                        </span>{' '}
                        ק״ג ×{' '}
                        <span dir="ltr" className="kinetic-number">
                          {overloadGoal.target.targetReps}
                        </span>
                      </>
                    ) : (
                      <>
                        <span dir="ltr" className="kinetic-number">
                          {overloadGoal.target.targetReps}
                        </span>{' '}
                        חזרות
                      </>
                    )}
                  </span>
                </span>
              </button>
            )}
          </div>
        )}

        {/* Desktop direct tool strip — surfaces warmup, RPE, plate calc, AI coach, swap, superset & timer inline */}
        {isDesktop && (
          <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
            {showFormCheckChip && <FormCheckChip onClick={onOpenFormCheck} />}
            {onOpenWarmupSheet && !isExerciseComplete && !cardioActivity && (
              <ActionChip
                icon={<Flame size={14} strokeWidth={2.5} aria-hidden="true" />}
                label="סטי חימום"
                onClick={onOpenWarmupSheet}
                ariaLabel="מחשבון סטי חימום"
              />
            )}
            {onOpenRpeLoadSheet && canUseOneRmCalc && (
              <ActionChip
                icon={<Gauge size={14} strokeWidth={2.5} aria-hidden="true" />}
                label="עומס RPE"
                onClick={onOpenRpeLoadSheet}
                ariaLabel="מחשבון עומס לפי RPE ו-RIR"
              />
            )}
            {showAiChip && onOpenAICoach && (
              <ActionChip
                icon={<Sparkles size={14} strokeWidth={2.5} aria-hidden="true" />}
                label="מאמן AI והערות"
                onClick={onOpenAICoach}
                ariaLabel="מאמן AI, מדריך תרגיל ופתק לסט"
              />
            )}
            {canUseOneRmCalc && (
              <ActionChip
                icon={<Calculator size={14} strokeWidth={2.5} aria-hidden="true" />}
                label="מחשבון 1RM"
                onClick={onOpenOneRmCalc}
                ariaLabel="מחשבון 1RM וטווחי אימון"
              />
            )}
            {onOpenPlateCalc && !cardioActivity && !loadOptional && (
              <ActionChip
                icon={<Disc size={14} strokeWidth={2.4} aria-hidden="true" />}
                label="מחשבון פלטות"
                onClick={onOpenPlateCalc}
                ariaLabel="מחשבון פלטות"
              />
            )}
            {showAlternativesChip && (
              <ActionChip
                icon={<Repeat size={14} strokeWidth={2.5} aria-hidden="true" />}
                label="תרגיל חלופי"
                onClick={onOpenAlternatives}
                ariaLabel="החלפת התרגיל בתרגיל חלופי"
              />
            )}
            {isInSuperset && onRemoveSuperset ? (
              <ActionChip
                icon={<Unlink size={14} strokeWidth={2.5} aria-hidden="true" />}
                label="ביטול סופרסט"
                onClick={() => onRemoveSuperset(exercise.id)}
                ariaLabel="ביטול סופרסט"
              />
            ) : onCreateSuperset ? (
              <ActionChip
                icon={<Link2 size={14} strokeWidth={2.5} aria-hidden="true" />}
                label="סופרסט"
                onClick={() => onCreateSuperset(exercise.id)}
                ariaLabel="סופרסט או מעגל"
              />
            ) : null}
            {onOpenIntervalTimer && (
              <ActionChip
                icon={<Timer size={14} strokeWidth={2.5} aria-hidden="true" />}
                label="טיימר אינטרוולים"
                onClick={onOpenIntervalTimer}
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
          onSelectSet={onSelectSetFromProgress}
        />
      </div>
    </div>
  )
);

ExerciseHeaderCard.displayName = 'ExerciseHeaderCard';
