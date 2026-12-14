// The set's weight, adjustable from the camera screen: between sets the lifter
// can step the load without closing the camera (and the follow-along) to reach
// the workout screen behind it. Minus leads (right, in RTL) like every
// weight stepper in the app.
import { Minus, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { INK } from './formCheckUi';

export interface CameraWeightControl {
  /** kg */
  value: number;
  onUp: () => void;
  onDown: () => void;
}

const STEP_BUTTON =
  'active:scale-[0.98] transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]';

function StepButton({
  label,
  onClick,
  disabled = false,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={STEP_BUTTON}
      style={{
        width: 44,
        height: 44,
        flexShrink: 0,
        borderRadius: 'var(--radius-full)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(255,255,255,0.1)',
        color: INK,
        opacity: disabled ? 0.42 : 1,
      }}
    >
      {children}
    </button>
  );
}

export function CameraWeight({ value, onUp, onDown }: CameraWeightControl) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginInlineStart: 'auto' }}>
      <StepButton label="הפחתת משקל" onClick={onDown} disabled={value <= 0}>
        <Minus size={18} aria-hidden />
      </StepButton>
      <output
        aria-label="משקל"
        aria-live="polite"
        style={{
          minWidth: 64,
          textAlign: 'center',
          fontWeight: 700,
          fontSize: 16,
          whiteSpace: 'nowrap',
        }}
      >
        <span dir="ltr" className="kinetic-number">
          {value}
        </span>{' '}
        ק״ג
      </output>
      <StepButton label="הגדלת משקל" onClick={onUp}>
        <Plus size={18} aria-hidden />
      </StepButton>
    </div>
  );
}
