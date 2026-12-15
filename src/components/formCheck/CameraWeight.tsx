// The set's weight, adjustable from the camera screen: between sets the lifter
// can step the load without closing the camera to reach the workout screen.
// Minus leads (right, in RTL) like every weight stepper in the app.
import { Minus, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import './formCheck.css';

export interface CameraWeightControl {
  /** kg */
  value: number;
  onUp: () => void;
  onDown: () => void;
}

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
      className="fc-btn-press fc-icon-circle-btn"
    >
      {children}
    </button>
  );
}

export function CameraWeight({ value, onUp, onDown }: CameraWeightControl) {
  return (
    <div className="fc-weight-stepper">
      <StepButton label="הפחתת משקל" onClick={onDown} disabled={value <= 0}>
        <Minus size={18} aria-hidden />
      </StepButton>
      <output aria-label="משקל" aria-live="polite" className="fc-weight-output">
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
