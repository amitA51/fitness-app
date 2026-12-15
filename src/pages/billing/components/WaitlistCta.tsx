import { Check, Crown } from 'lucide-react';

export type WaitlistState = 'idle' | 'checking' | 'submitting' | 'joined' | 'error';

interface WaitlistCtaProps {
  state: WaitlistState;
  errorMessage: string | null;
  onJoin: () => void;
}

export function WaitlistCta({ state, errorMessage, onJoin }: WaitlistCtaProps) {
  const isJoined = state === 'joined';
  const isLoading = state === 'checking' || state === 'submitting';

  if (isJoined) {
    return (
      <output
        className="w-full flex flex-col items-center gap-2"
        aria-live="polite"
        aria-label="נרשמתם לרשימת ההמתנה"
      >
        <div className="paywall-joined-pill w-full flex items-center justify-center gap-2">
          <Check size={20} className="shrink-0" aria-hidden="true" />
          <span>נרשמתם. נעדכן אתכם ברגע שהפרימיום ייצא לדרך</span>
        </div>
      </output>
    );
  }

  return (
    <div className="w-full flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={onJoin}
        disabled={isLoading}
        aria-disabled={isLoading}
        aria-label="הצטרפות לרשימת ההמתנה לפרימיום"
        className="paywall-cta-btn focus-ring w-full flex items-center justify-center gap-2"
      >
        <Crown size={18} aria-hidden="true" />
        {state === 'submitting' ? 'רושמים…' : 'הצטרפו לרשימת ההמתנה'}
      </button>

      {state === 'error' && errorMessage && (
        <p role="alert" className="paywall-error-text">
          {errorMessage}
        </p>
      )}
    </div>
  );
}
