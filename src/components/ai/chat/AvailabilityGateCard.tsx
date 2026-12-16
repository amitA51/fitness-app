// ============================================================================
// AvailabilityGateCard — Guest / Offline / Unconfigured gate card for AI Coach
// ============================================================================

import { AlertCircle, Dumbbell, LogIn, Sparkles, TrendingUp, WifiOff } from 'lucide-react';
import { memo, useId } from 'react';

const GUEST_CAPABILITIES = [
  {
    id: 'plans',
    icon: Sparkles,
    text: 'בניית תוכנית ואימונים מותאמים לציוד ולזמן',
  },
  {
    id: 'analytics',
    icon: TrendingUp,
    text: 'ניתוח התקדמות, עומסים והתאוששות מהיומן',
  },
  {
    id: 'technique',
    icon: Dumbbell,
    text: 'תשובות מיידיות על טכניקה ותרגילים חלופיים',
  },
] as const;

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
    <section aria-labelledby={`${uid}-h`} className="ai-card p-5 grid gap-3.5">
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
      <p className="ai-body-muted m-0 text-[15px] leading-relaxed">{body}</p>
      {onSignIn && (
        <>
          <button
            type="button"
            className="btn btn-primary w-full min-h-[48px] focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
            onClick={onSignIn}
          >
            <LogIn size={18} className="rtl:-scale-x-100" aria-hidden="true" />
            <span>התחברות או הרשמה</span>
          </button>

          <div className="mt-1 grid gap-2.5 border-t border-[var(--color-separator)] pt-4">
            <p className="m-0 text-xs font-semibold text-fs-muted">מה זמין אחרי ההתחברות</p>
            <ul className="m-0 grid list-none gap-2 p-0" aria-label="יכולות מאמן AI">
              {GUEST_CAPABILITIES.map(({ id, icon: ItemIcon, text }) => (
                <li
                  key={id}
                  className="flex items-center gap-3 rounded-xl border border-[var(--color-border)] bg-fs-surface-2 px-3.5 py-3"
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--color-border)] bg-fs-surface text-fs-accent-text"
                  >
                    <ItemIcon size={16} strokeWidth={2} />
                  </span>
                  <span className="text-sm font-medium leading-snug text-fs-ink">{text}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
});
