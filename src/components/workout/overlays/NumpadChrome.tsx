// Masthead (drag handle + grab cue) and sticky confirm footer for NumpadOverlay.

import { m } from 'framer-motion';
import type React from 'react';
import { memo } from 'react';
import { splitExerciseName } from '../core/exerciseDisplayName';

const mastheadStyle: React.CSSProperties = {
  backgroundColor: 'var(--fs-panel)',
  touchAction: 'none',
  cursor: 'grab',
};

const grabberStyle: React.CSSProperties = {
  width: 36,
  height: 4,
  borderRadius: 'var(--radius-full)',
  background: 'var(--color-ink-on-dark)',
};

const advanceBtnBaseStyle: React.CSSProperties = {
  minHeight: 56,
  paddingInline: 24,
  borderRadius: 12,
  border: '2px solid var(--fs-edge)',
  backgroundColor: 'var(--fs-surface-2)',
  color: 'var(--fs-heading)',
  fontFamily: 'var(--font-display)',
  fontWeight: 600,
  fontSize: 18,
};

const footerStickyStyle: React.CSSProperties = {
  position: 'sticky',
  bottom: 0,
  background: 'var(--fs-bg)',
  borderTop: '1px solid var(--fs-surface-2)',
  zIndex: 2,
};

export const NumpadMasthead = memo<{
  exerciseName?: string;
  label: string;
  shouldReduceMotion: boolean;
}>(({ exerciseName, label, shouldReduceMotion }) => (
  <div data-sheet-drag-handle className="px-6 py-4" style={mastheadStyle}>
    <div className="flex justify-center mb-3" aria-hidden="true">
      <div data-numpad-grabber style={grabberStyle} />
    </div>
    {exerciseName && (
      <m.div
        className="text-center mb-1"
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: '12px',
          fontWeight: 600,
          letterSpacing: '-0.01em',
          color: 'rgba(255,255,255,0.85)',
        }}
        initial={
          shouldReduceMotion
            ? { opacity: 1, transform: 'translateY(0px)' }
            : { opacity: 0, transform: 'translateY(-10px)' }
        }
        animate={{ opacity: 1, transform: 'translateY(0px)' }}
      >
        {splitExerciseName(exerciseName).primary}
      </m.div>
    )}
    <div
      className="text-center"
      style={{
        fontFamily: 'var(--font-body)',
        fontSize: '13px',
        letterSpacing: '-0.01em',
        color: 'var(--fs-accent)',
        fontWeight: 700,
      }}
    >
      {label}
    </div>
  </div>
));
NumpadMasthead.displayName = 'NumpadMasthead';

export const NumpadFooter = memo<{
  isConfirmDisabled: boolean;
  showAdvance: boolean;
  onConfirm: () => void;
  onConfirmAdvance: () => void;
}>(({ isConfirmDisabled, showAdvance, onConfirm, onConfirmAdvance }) => (
  <div className="px-6 pb-6 pt-3" style={footerStickyStyle}>
    <div className="flex gap-2">
      <button
        type="button"
        onClick={onConfirm}
        disabled={isConfirmDisabled}
        className={`btn-primary focus-ring flex-1 transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100${isConfirmDisabled ? '' : ' accent-glow'}`}
        style={{
          opacity: isConfirmDisabled ? 0.4 : 1,
          cursor: isConfirmDisabled ? 'not-allowed' : 'pointer',
          minHeight: 56,
        }}
        aria-label="אישור ערך"
      >
        אישור
      </button>
      {showAdvance && (
        <button
          type="button"
          onClick={onConfirmAdvance}
          disabled={isConfirmDisabled}
          className="focus-ring transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100"
          style={{
            ...advanceBtnBaseStyle,
            opacity: isConfirmDisabled ? 0.4 : 1,
            cursor: isConfirmDisabled ? 'not-allowed' : 'pointer',
          }}
          aria-label="אישור ומעבר לחזרות"
        >
          הבא
        </button>
      )}
    </div>
    <div
      className="hidden lg:flex items-center justify-center gap-3 mt-2.5 text-xs"
      style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
    >
      <span>הקלידו מספרים מהמקלדת</span>
      <span>·</span>
      <span>
        <kbd dir="ltr" className="font-mono">
          Tab
        </kbd>{' '}
        הבא
      </span>
      <span>·</span>
      <span>
        <kbd dir="ltr" className="font-mono">
          Enter
        </kbd>{' '}
        אישור
      </span>
    </div>
  </div>
));
NumpadFooter.displayName = 'NumpadFooter';
