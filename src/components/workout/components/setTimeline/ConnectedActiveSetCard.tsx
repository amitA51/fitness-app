import { Disc } from 'lucide-react';
import { memo, useCallback } from 'react';
import { useHapticFeedback } from '../../../../hooks/useHapticFeedback';
import type { WorkoutSet } from '../../../../types';
import { ConnectedPreviousPill } from './ConnectedPreviousPill';
import { SetStepperPill } from './SetStepperPill';
import type { PlateLoadPreview } from './connectedSetUtils';

export interface StepperFieldConfig {
  currentValue: number;
  displayValue: number;
  isGhost: boolean;
  enableQuickButtons: boolean;
  increment?: number | undefined;
  loadOptional?: boolean | undefined;
  onTap: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
}

export interface ConnectedActiveSetCardProps {
  set: WorkoutSet;
  setIndex: number;
  previousSet?: WorkoutSet | undefined;
  weightField?: StepperFieldConfig | undefined;
  repsField: StepperFieldConfig;
  showCoachWeightMark: boolean;
  onCommitPrevious?: (() => void) | undefined;
  plateLoad?: PlateLoadPreview | null | undefined;
  onOpenPlateCalc?: (() => void) | undefined;
}

export const ConnectedActiveSetCard = memo(function ConnectedActiveSetCard({
  set,
  setIndex,
  previousSet,
  weightField,
  repsField,
  showCoachWeightMark,
  onCommitPrevious,
  plateLoad,
  onOpenPlateCalc,
}: ConnectedActiveSetCardProps) {
  const haptics = useHapticFeedback();
  const hasPrevious = Boolean(
    previousSet && ((previousSet.weight ?? 0) > 0 || (previousSet.reps ?? 0) > 0)
  );

  const handleOpenPlateCalc = useCallback(() => {
    if (!onOpenPlateCalc) return;
    haptics.tap();
    onOpenPlateCalc();
  }, [haptics, onOpenPlateCalc]);

  const weightLabel = weightField?.loadOptional ? 'משקל נוסף' : 'משקל';
  const weightIncrement = weightField?.increment ?? 2.5;

  return (
    <div className="relative my-1.5">
      <div className="set-timeline-active-box">
        <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className="size-7 inline-flex items-center justify-center rounded-full shrink-0 font-extrabold text-[13.5px]"
              style={{
                background: 'var(--atmo-strength-accent)',
                color: 'var(--color-ink-on-accent)',
                fontFamily: 'var(--font-display)',
                boxShadow: '0 0 14px rgba(var(--atmo-strength-rgb), 0.45)',
              }}
            >
              {set.isWarmup ? (
                'ח'
              ) : (
                <span dir="ltr" className="kinetic-number">
                  {setIndex + 1}
                </span>
              )}
            </span>

            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13.5,
                fontWeight: 700,
                color: 'var(--atmo-strength-text)',
              }}
            >
              {set.isWarmup ? 'סט חימום' : 'סט נוכחי'}
            </span>

            {showCoachWeightMark && (
              <span
                data-testid="coach-weight-mark"
                className="px-2 py-0.5 rounded-full text-xs font-bold"
                style={{
                  background: 'rgba(var(--atmo-nutrition-rgb), 0.16)',
                  color: 'var(--atmo-nutrition-text)',
                }}
              >
                משקל מהמאמן
              </span>
            )}
          </div>

          {hasPrevious && previousSet && (
            <ConnectedPreviousPill previousSet={previousSet} onCommitPrevious={onCommitPrevious} />
          )}
        </div>

        <div className={`grid gap-2 ${weightField ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
          {weightField && (
            <SetStepperPill
              currentValue={weightField.currentValue}
              displayValue={weightField.displayValue}
              unit="ק״ג"
              isGhost={weightField.isGhost}
              showQuickButtons={weightField.enableQuickButtons}
              decrementAriaLabel={`הפחתת ${weightLabel} ב-${weightIncrement} ק״ג`}
              incrementAriaLabel={`הגדלת ${weightLabel} ב-${weightIncrement} ק״ג`}
              valueAriaLabel={
                weightField.isGhost
                  ? `משקל מוצע מהפעם הקודמת: ${weightField.displayValue} ק״ג — הקישו לעריכה`
                  : `משקל: ${weightField.displayValue} ק״ג — הקישו לעריכה`
              }
              onTapValue={weightField.onTap}
              onIncrement={weightField.onIncrement}
              onDecrement={weightField.onDecrement}
            />
          )}

          <SetStepperPill
            currentValue={repsField.currentValue}
            displayValue={repsField.displayValue}
            unit="חזרות"
            isGhost={repsField.isGhost}
            showQuickButtons={repsField.enableQuickButtons}
            decrementAriaLabel="הפחתת חזרות"
            incrementAriaLabel="הגדלת חזרות"
            valueAriaLabel={
              repsField.isGhost
                ? `חזרות מוצעות מהפעם הקודמת: ${repsField.displayValue} — הקישו לעריכה`
                : `חזרות: ${repsField.displayValue} — הקישו לעריכה`
            }
            onTapValue={repsField.onTap}
            onIncrement={repsField.onIncrement}
            onDecrement={repsField.onDecrement}
          />
        </div>

        {plateLoad && onOpenPlateCalc && (
          <div className="mt-1.5 flex justify-center">
            <button
              type="button"
              onClick={handleOpenPlateCalc}
              data-testid="inline-plate-pill"
              aria-label={`פתיחת מחשבון פלטות: ${plateLoad.formatted}`}
              className="focus-ring touch-manipulation inline-flex items-center justify-center transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100 max-w-full"
              style={{
                minHeight: 44,
                minWidth: 44,
                padding: '4px 0',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
              }}
            >
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold max-w-full"
                style={{
                  background: 'var(--atmo-control-bg)',
                  border: '1px solid var(--atmo-control-border)',
                  color: 'var(--atmo-strength-text)',
                }}
              >
                <Disc size={12} aria-hidden="true" className="shrink-0" />
                <span dir="ltr" className="kinetic-number truncate">
                  {plateLoad.platesPerSide.join(' + ')}
                </span>
                <span className="shrink-0">כל צד</span>
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
});
