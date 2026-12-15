// ExerciseSelectorFooter — contextual action bar for ExerciseSelector bottom sheet.

import { AnimatePresence, m } from 'framer-motion';
import { ClipboardList as ClipboardIcon, Dumbbell as DumbbellIcon, Plus } from 'lucide-react';
import type React from 'react';
import { triggerHaptic } from '../../../utils/haptics';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';

interface ExerciseSelectorFooterProps {
  pendingCount: number;
  confirmLabel: string;
  shouldReduceMotion: boolean;
  hasPlanAction: boolean;
  onConfirm: () => void;
  onPlan?: () => void;
  onCreateNew: () => void;
  onClose: () => void;
}

export const ExerciseSelectorFooter: React.FC<ExerciseSelectorFooterProps> = ({
  pendingCount,
  confirmLabel,
  shouldReduceMotion,
  hasPlanAction,
  onConfirm,
  onPlan,
  onCreateNew,
  onClose,
}) => (
  <AnimatePresence>
    {pendingCount > 0 ? (
      <m.div
        initial={shouldReduceMotion ? { opacity: 0 } : { y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={shouldReduceMotion ? { opacity: 0 } : { y: 24, opacity: 0 }}
        transition={{ type: 'spring', bounce: 0, duration: 0.28 }}
        className="px-4 py-2.5 flex items-center gap-2"
        style={{
          background: 'color-mix(in srgb, var(--fs-surface) 92%, transparent)',
          borderTop: '1px solid var(--color-border)',
          backdropFilter: 'blur(10px) saturate(160%)',
          WebkitBackdropFilter: 'blur(10px) saturate(160%)',
        }}
      >
        <button
          type="button"
          onClick={onConfirm}
          className="flex-1 min-w-0 min-h-12 flex items-center justify-center gap-2 px-4 py-3 rounded-full text-[15px] font-bold tracking-normal cursor-pointer focus-ring transition-transform active:scale-[0.98]"
          style={{
            background: 'var(--btn-primary-bg)',
            color: 'var(--btn-primary-text)',
            fontFamily: 'var(--font-body)',
          }}
          aria-label={`${confirmLabel} עם ${pluralizeHe(pendingCount, HE_NOUNS.exercise)}`}
        >
          <DumbbellIcon aria-hidden="true" className="size-[18px] shrink-0" />
          <span className="whitespace-nowrap">
            {confirmLabel} ({pendingCount})
          </span>
        </button>

        {hasPlanAction && onPlan && (
          <button
            type="button"
            onClick={onPlan}
            className="shrink-0 min-h-12 flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-full bg-transparent text-sm font-bold tracking-normal cursor-pointer focus-ring transition-[background-color,transform] duration-150 hover:bg-[var(--fs-overlay-hover)] active:scale-[0.98]"
            style={{
              color: 'var(--fs-ink)',
              border: '1px solid var(--color-border)',
              fontFamily: 'var(--font-body)',
            }}
            aria-label={`תכננו מראש ${pluralizeHe(pendingCount, HE_NOUNS.exercise)}. סטים, משקל וחזרות`}
          >
            <ClipboardIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="whitespace-nowrap">תכננו מראש</span>
          </button>
        )}
      </m.div>
    ) : (
      <m.div
        initial={{ opacity: 1 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="px-4 py-1.5 flex items-center justify-between"
        style={{
          background: 'var(--fs-surface)',
          borderTop: '1px solid var(--color-border)',
        }}
      >
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onCreateNew();
          }}
          className="min-h-11 px-1.5 py-2 flex items-center gap-1.5 bg-transparent border-0 text-[13px] font-bold tracking-normal cursor-pointer focus-ring rounded-lg transition-colors hover:bg-[var(--fs-overlay-hover)]"
          style={{
            color: 'var(--fs-link)',
            fontFamily: 'var(--font-body)',
          }}
        >
          <Plus aria-hidden="true" className="size-4 shrink-0" />
          תרגיל חדש
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 p-2 bg-transparent border-0 text-[13px] font-semibold tracking-normal cursor-pointer focus-ring rounded-lg transition-colors hover:bg-[var(--fs-overlay-hover)]"
          style={{
            color: 'var(--fs-muted)',
            fontFamily: 'var(--font-body)',
          }}
        >
          ביטול
        </button>
      </m.div>
    )}
  </AnimatePresence>
);
