import { memo, useMemo } from 'react';
import { cn } from '../../../utils/styles';
import { type MuscleCoverageItem, computeMuscleCoverage } from '../starterTemplatePacks';
import '../templates.css';

interface MuscleCoverageStripProps {
  /** Pre-computed coverage or raw exercise list (one must be provided). */
  coverage?: readonly MuscleCoverageItem[] | undefined;
  exercises?: ReadonlyArray<{ targetMuscle?: string; muscleGroup?: string }> | undefined;
  /** Compact mode omits the summary header line for dense cards. */
  variant?: 'card' | 'builder';
  ariaLabel?: string | undefined;
}

export const MuscleCoverageStrip = memo(function MuscleCoverageStrip({
  coverage,
  exercises,
  variant = 'card',
  ariaLabel = 'כיסוי קבוצות שרירים',
}: MuscleCoverageStripProps) {
  const items = useMemo<readonly MuscleCoverageItem[]>(
    () => coverage ?? computeMuscleCoverage(exercises ?? []),
    [coverage, exercises]
  );

  const coveredLabels = useMemo(() => {
    const labels: string[] = [];
    for (const item of items) {
      if (item.covered) labels.push(item.label);
    }
    return labels;
  }, [items]);

  const summaryAria =
    coveredLabels.length > 0
      ? `${ariaLabel}: ${coveredLabels.join(', ')}`
      : `${ariaLabel}: עדיין לא נבחרו קבוצות שרירים`;

  return (
    <section
      aria-label={summaryAria}
      className={cn(
        'tpl-coverage-box flex flex-col gap-2',
        variant === 'builder' && 'tpl-coverage-box--builder'
      )}
    >
      {variant === 'builder' && (
        <div className="flex items-center justify-between gap-2">
          <span className="tpl-coverage-title text-xs font-semibold">כיסוי שרירים באימון</span>
          <span className="tpl-coverage-ratio text-xs font-semibold">
            <span dir="ltr" className="kinetic-number">
              {coveredLabels.length}/{items.length}
            </span>{' '}
            קבוצות
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {items.map((item) => (
          <span
            key={item.key}
            className={cn(
              'tpl-coverage-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold',
              item.covered ? 'tpl-coverage-chip--active' : 'tpl-coverage-chip--idle'
            )}
          >
            <span>{item.label}</span>
            {variant === 'builder' && item.covered && (
              <span dir="ltr" className="tpl-coverage-count kinetic-number">
                {item.exerciseCount}
              </span>
            )}
          </span>
        ))}
      </div>
    </section>
  );
});
