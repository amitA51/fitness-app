// PreWorkoutHeader — Top navigation bar for PreWorkoutScreen.

import { SlidersHorizontal, X } from 'lucide-react';
import { memo } from 'react';
import { triggerHaptic } from '../../../utils/haptics';

export interface PreWorkoutHeaderProps {
  onCancel: () => void;
  onOpenTemplates: () => void;
}

export const PreWorkoutHeader = memo<PreWorkoutHeaderProps>(({ onCancel, onOpenTemplates }) => (
  <header className="flex items-center justify-between gap-3">
    <button
      type="button"
      onClick={() => {
        triggerHaptic('light');
        onCancel();
      }}
      aria-label="סגירה וחזרה למסך הבית"
      className="atmo-dial-btn focus-ring min-w-11 min-h-11"
    >
      <X size={18} strokeWidth={2.2} aria-hidden="true" />
    </button>
    <h1
      className="font-bold text-[16.5px] m-0"
      style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
    >
      אימון חדש
    </h1>
    <button
      type="button"
      onClick={() => {
        triggerHaptic('light');
        onOpenTemplates();
      }}
      aria-label="כל התבניות"
      title="כל התבניות"
      className="atmo-dial-btn focus-ring min-w-11 min-h-11"
    >
      <SlidersHorizontal size={17} strokeWidth={2} aria-hidden="true" />
    </button>
  </header>
));

PreWorkoutHeader.displayName = 'PreWorkoutHeader';
