import { CloudOff } from 'lucide-react';
import { memo } from 'react';
import '../progress.css';

interface ProgressLoadErrorCardProps {
  isRetrying: boolean;
  onRetry: () => void;
}

export const ProgressLoadErrorCard = memo(function ProgressLoadErrorCard({
  isRetrying,
  onRetry,
}: ProgressLoadErrorCardProps) {
  return (
    <section className="pg-error-card" aria-label="שגיאת טעינה">
      <div className="flex flex-col items-center py-10 text-center gap-3" role="alert">
        <CloudOff size={32} className="text-[var(--fs-muted)]" aria-hidden="true" />
        <p className="text-sm text-[var(--fs-muted)] m-0">טעינת נתוני ההתקדמות נכשלה</p>
        <button
          type="button"
          onClick={onRetry}
          disabled={isRetrying}
          className="btn-primary focus-ring min-h-[44px] disabled:opacity-60"
        >
          {isRetrying ? 'טוען…' : 'נסו שוב'}
        </button>
      </div>
    </section>
  );
});
