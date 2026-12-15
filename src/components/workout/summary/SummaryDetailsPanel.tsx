import { m } from 'framer-motion';
import { CheckCircle as CheckCircleIcon, Trophy } from 'lucide-react';
import React from 'react';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';
import { splitExerciseName } from '../core/exerciseDisplayName';
import type { SummaryExerciseStat } from './workoutSummaryStats';

interface SummaryDetailsPanelProps {
  panelId: string;
  labelledById: string;
  reduced: boolean;
  exerciseStats: readonly SummaryExerciseStat[];
  prExercises: ReadonlySet<string>;
}

const SummaryDetailsPanel: React.FC<SummaryDetailsPanelProps> = ({
  panelId,
  labelledById,
  reduced,
  exerciseStats,
  prExercises,
}) => (
  <m.div
    key="details"
    id={panelId}
    role="tabpanel"
    aria-labelledby={labelledById}
    tabIndex={0}
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: reduced ? 0 : 0.14 }}
    className="flex flex-col gap-2"
  >
    {exerciseStats.map((ex, i) => {
      const isPrRow = prExercises.has(ex.name ?? '');
      const rowKey = ex.name ? `${ex.name}-${i}` : `exercise-${i}`;
      return (
        <m.div
          key={rowKey}
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? { duration: 0 } : { delay: i * 0.04 }}
          className="flex items-center justify-between gap-3 px-4 py-3.5"
          style={{
            background: isPrRow
              ? 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))'
              : 'var(--fs-surface)',
            border: isPrRow
              ? '1px solid color-mix(in srgb, var(--fs-accent) 44%, transparent)'
              : '1px solid var(--color-border)',
            borderRadius: '20px 14px 20px 14px',
            boxShadow: 'var(--elevation-1)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {isPrRow && (
              <CheckCircleIcon
                size={16}
                strokeWidth={2.5}
                aria-hidden="true"
                className="shrink-0 text-[var(--fs-accent-text)]"
              />
            )}
            <span className="truncate text-[15px] font-semibold tracking-[-0.01em] text-[var(--fs-heading)] [font-family:var(--font-display)]">
              {splitExerciseName(ex.name).primary}
            </span>
            {isPrRow && (
              <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-[var(--fs-signal)] text-[var(--color-on-mustard)] [font-family:var(--font-body)]">
                <Trophy size={10} strokeWidth={2.5} aria-hidden="true" />
                שיא
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-[12.5px] font-medium text-[var(--fs-muted)] [font-family:var(--font-body)]">
              {pluralizeHe(ex.setsCompleted, HE_NOUNS.set)}
            </span>
            {ex.bestSet && (
              <span
                dir="rtl"
                className="tabular-nums text-[13px] font-bold text-[var(--fs-heading)] [font-family:var(--font-body)]"
              >
                <bdi dir="ltr" className="kinetic-number">
                  {ex.bestSet.weight}
                </bdi>{' '}
                ק״ג ×{' '}
                <bdi dir="ltr" className="kinetic-number">
                  {ex.bestSet.reps}
                </bdi>
              </span>
            )}
            {!ex.bestSet && ex.modeLine && (
              <span
                className="tabular-nums text-[13px] font-bold text-[var(--fs-heading)] [font-family:var(--font-body)]"
                style={{ unicodeBidi: 'isolate' }}
              >
                {ex.modeLine}
              </span>
            )}
          </div>
        </m.div>
      );
    })}
  </m.div>
);

export default React.memo(SummaryDetailsPanel);
