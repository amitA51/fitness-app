// Highlighted 1-tap camera form-check chip (>=44px hit target, crisp in Light / Dark / HC).

import { Camera } from 'lucide-react';
import { memo } from 'react';

export interface FormCheckChipProps {
  onClick: () => void;
}

export const FormCheckChip = memo<FormCheckChipProps>(({ onClick }) => (
  <button
    type="button"
    onClick={(e) => {
      e.stopPropagation();
      onClick();
    }}
    aria-label="בדיקת תנועה במצלמה — ספירת חזרות והערות על הטכניקה"
    className="liquid-glass-pill liquid-glass-pill--accent focus-ring inline-flex items-center justify-center gap-1.5 lg:gap-1 shrink-0 px-3.5 lg:px-2.5 rounded-full whitespace-nowrap cursor-pointer font-bold text-[13px] lg:text-xs tracking-[-0.01em] active:scale-[0.98] motion-reduce:active:scale-100"
    style={{
      minHeight: 44,
      color: 'var(--fs-heading)',
      fontFamily: 'var(--font-body)',
      scrollSnapAlign: 'start',
    }}
  >
    <Camera
      size={15}
      strokeWidth={2.4}
      aria-hidden="true"
      style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
    />
    <span>בדיקת תנועה</span>
  </button>
));

FormCheckChip.displayName = 'FormCheckChip';
