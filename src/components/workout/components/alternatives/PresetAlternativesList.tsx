// Program preset substitutions list and choose-from-library CTA for AlternativesSheet.

import { m } from 'framer-motion';
import { ArrowLeft, Library } from 'lucide-react';
import type React from 'react';
import { memo } from 'react';
import { useReducedMotion } from '../../../../hooks/useReducedMotion';

const libraryCtaStyle: React.CSSProperties = {
  marginTop: 14,
  padding: '12px 16px',
  background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
  border: '1px dashed color-mix(in srgb, var(--fs-accent) 45%, var(--fs-steel))',
  borderRadius: 'var(--radius-asymmetric)',
  color: 'var(--fs-accent-text)',
  fontFamily: 'var(--font-display)',
};

export interface PresetAlternativesListProps {
  alternatives: readonly string[];
  isRTL: boolean;
  onSelectPreset: (altName: string) => void;
  onOpenLibrary?: () => void;
}

export const PresetAlternativesList = memo<PresetAlternativesListProps>(
  ({ alternatives, isRTL, onSelectPreset, onOpenLibrary }) => {
    const reduced = useReducedMotion();

    return (
      <>
        {alternatives.length > 0 ? (
          <div className="space-y-2">
            {alternatives.map((alt, idx) => (
              <m.button
                key={alt}
                type="button"
                initial={reduced ? false : { opacity: 0, transform: 'translateX(-10px)' }}
                animate={{ opacity: 1, transform: 'translateX(0px)' }}
                transition={reduced ? { duration: 0 } : { delay: idx * 0.05 }}
                onClick={() => onSelectPreset(alt)}
                className="w-full min-h-[44px] flex items-center gap-3 p-4 text-start bg-[var(--fs-surface-2)] border border-[var(--color-border)] hover:bg-[var(--fs-plate)] hover:border-[var(--fs-edge)] focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-ui group cursor-pointer"
                style={{ borderRadius: 'var(--radius-asymmetric)' }}
              >
                <div className="size-8 rounded-full bg-[var(--fs-accent)]/12 border border-[var(--fs-accent)]/30 flex items-center justify-center shrink-0 group-hover:bg-[var(--fs-accent)]/24 transition-colors">
                  <span
                    className="kinetic-number text-xs font-bold text-[var(--fs-accent-text)]"
                    dir="ltr"
                  >
                    {idx + 1}
                  </span>
                </div>

                <span className="flex-1 text-sm font-semibold text-[var(--fs-ink)] transition-colors">
                  {alt}
                </span>

                <ArrowLeft
                  size={16}
                  aria-hidden="true"
                  className="text-[var(--fs-muted)] group-hover:text-[var(--fs-accent-text)] transition-colors shrink-0"
                  style={{ transform: isRTL ? undefined : 'rotate(180deg)' }}
                />
              </m.button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-start my-1" style={{ color: 'var(--fs-muted)' }}>
            אין חלופות מוכנות לתרגיל הזה. אפשר לבחור כל תרגיל מהספרייה.
          </p>
        )}

        {onOpenLibrary && (
          <button
            type="button"
            onClick={onOpenLibrary}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 text-sm font-semibold cursor-pointer focus-ring active:scale-[0.99] motion-reduce:active:scale-100 transition-ui"
            style={libraryCtaStyle}
          >
            <Library size={16} aria-hidden="true" />
            בחירה מהספרייה
          </button>
        )}
      </>
    );
  }
);
PresetAlternativesList.displayName = 'PresetAlternativesList';
