// PlanMasthead — dark athletic header bar for WorkoutPlanScreen.

import { ChevronRight as BackIcon, Wand2 as WandIcon } from 'lucide-react';
import type React from 'react';
import { triggerHaptic } from '../../../utils/haptics';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';

interface PlanMastheadProps {
  exerciseCount: number;
  totalSets: number;
  hasAnyPrevious: boolean;
  onFillAllFromPrevious: () => void;
  onCancel: () => void;
}

export const PlanMasthead: React.FC<PlanMastheadProps> = ({
  exerciseCount,
  totalSets,
  hasAnyPrevious,
  onFillAllFromPrevious,
  onCancel,
}) => (
  <div
    className="flex-shrink-0 premium-dark-surface"
    style={{ borderBottom: '1px solid var(--fs-border-on-dark)' }}
  >
    <div className="px-5 sm:px-6 pt-5 pb-4 max-w-5xl mx-auto w-full">
      <div className="flex items-center justify-between gap-3 mb-2">
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold"
          style={{
            background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)',
            color: 'var(--fs-accent)',
            border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, transparent)',
            fontFamily: 'var(--font-body)',
          }}
        >
          תכנון מראש
        </span>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onCancel();
          }}
          aria-label="חזרה לבחירת תרגילים"
          className="focus-ring min-h-11 inline-flex items-center gap-1 px-3.5 rounded-full text-xs font-semibold cursor-pointer transition-[background-color,transform] duration-150 hover:bg-white/15 active:scale-95"
          style={{
            background: 'rgba(255,255,255,0.08)',
            border: '1px solid var(--fs-border-on-dark)',
            color: 'var(--color-ink-on-dark)',
            fontFamily: 'var(--font-body)',
          }}
        >
          <BackIcon size={15} aria-hidden="true" />
          חזרה
        </button>
      </div>

      <h1
        className="font-bold leading-[1.05] tracking-[-0.02em]"
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: 'clamp(28px, 4.5vw, 34px)',
          color: 'var(--color-ink-on-dark)',
        }}
      >
        תכנון האימון
      </h1>
      <div className="flex flex-wrap items-center justify-between gap-3 mt-2">
        <p
          className="text-[13px] m-0"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-text-on-dark)' }}
        >
          {pluralizeHe(exerciseCount, HE_NOUNS.exercise)} · {pluralizeHe(totalSets, HE_NOUNS.set)} ·
          אפשר להתחיל גם בלי למלא מראש
        </p>
        {hasAnyPrevious && (
          <button
            type="button"
            onClick={onFillAllFromPrevious}
            className="min-h-11 inline-flex items-center gap-1.5 px-3.5 rounded-full text-xs font-bold cursor-pointer transition-[background-color,transform] duration-150 hover:bg-white/20 active:scale-95 focus-ring"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)',
              color: 'var(--fs-accent)',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 36%, transparent)',
              fontFamily: 'var(--font-body)',
            }}
          >
            <WandIcon size={13} aria-hidden="true" />
            מילוי הכול מהאימון הקודם
          </button>
        )}
      </div>
    </div>
  </div>
);
