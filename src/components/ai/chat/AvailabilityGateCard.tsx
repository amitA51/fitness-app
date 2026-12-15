// ============================================================================
// AvailabilityGateCard — Guest / Offline / Unconfigured gate card for AI Coach
// ============================================================================

import { AlertCircle, LogIn, Sparkles, WifiOff } from 'lucide-react';
import { memo, useId } from 'react';

interface AvailabilityGateCardProps {
  title: string;
  body: string;
  icon: 'login' | 'offline' | 'unavailable';
  onSignIn?: () => void;
}

export const AvailabilityGateCard = memo(function AvailabilityGateCard({
  title,
  body,
  icon,
  onSignIn,
}: AvailabilityGateCardProps) {
  const uid = useId();
  return (
    <section aria-labelledby={`${uid}-h`} className="ai-card p-5 grid gap-3">
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className="ai-coach-gate-icon">
          {icon === 'offline' ? (
            <WifiOff size={18} />
          ) : icon === 'unavailable' ? (
            <AlertCircle size={18} />
          ) : (
            <Sparkles size={18} />
          )}
        </span>
        <h2 id={`${uid}-h`} className="ai-heading-md font-semibold">
          {title}
        </h2>
      </div>
      <p className="ai-body-muted" style={{ fontSize: 15 }}>
        {body}
      </p>
      {onSignIn && (
        <button
          type="button"
          className="cta-secondary focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
          onClick={onSignIn}
        >
          <LogIn size={18} className="rtl:-scale-x-100" aria-hidden="true" />
          התחברות או הרשמה
        </button>
      )}
    </section>
  );
});
