import { AlertTriangle, ChevronLeft, RefreshCw, UserPlus } from 'lucide-react';
import { memo, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCoach } from '../../contexts/CoachContext';
import { listMyCoaches } from '../../services/coach/relationshipService';
import { getCurrentUser } from '../../services/supabaseAuth';
import { SkeletonBox } from '../ui/SkeletonLoader';
import { DASHBOARD_SURFACE_CARD, TACTILE_PRESS } from './surfaceStyles';

export const InsightErrorChip = memo(function InsightErrorChip({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className={`${DASHBOARD_SURFACE_CARD} db-error-chip`}>
      <AlertTriangle
        size={18}
        aria-hidden="true"
        className="shrink-0"
        style={{ color: 'var(--fs-warn)' }}
      />
      <span className="db-error-chip-msg">{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className={`db-error-chip-retry focus-ring rounded-full whitespace-nowrap ${TACTILE_PRESS}`}
      >
        <RefreshCw size={14} aria-hidden="true" />
        נסו שוב
      </button>
    </div>
  );
});

export const DashboardSkeletonBase = memo(function DashboardSkeletonBase({
  hasTemplatesSection,
}: {
  hasTemplatesSection: boolean;
}) {
  return (
    <output
      aria-busy="true"
      aria-label="טוען את מסך הבית"
      className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start"
    >
      <div className="flex flex-col gap-5 lg:col-span-8 min-w-0">
        {hasTemplatesSection && (
          <div className="grid gap-3">
            <SkeletonBox height={22} width="28%" />
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
              <SkeletonBox height={68} borderRadius="var(--radius-2xl)" />
              <SkeletonBox height={68} borderRadius="var(--radius-2xl)" />
              <SkeletonBox
                height={68}
                borderRadius="var(--radius-2xl)"
                className="hidden lg:block"
              />
            </div>
          </div>
        )}
        <SkeletonBox height={252} borderRadius="26px" />
        <div className="grid grid-cols-2 gap-3">
          <SkeletonBox height={164} borderRadius="22px" />
          <SkeletonBox height={164} borderRadius="22px" />
        </div>
        <SkeletonBox height={86} borderRadius="var(--radius-2xl)" />
      </div>
      <div className="flex flex-col gap-5 lg:col-span-4 min-w-0">
        <SkeletonBox height={76} borderRadius="var(--radius-2xl)" />
        <SkeletonBox height={196} borderRadius="var(--radius-2xl)" />
        <SkeletonBox height={72} borderRadius="20px" />
      </div>
    </output>
  );
});

export const FindCoachCard = memo(function FindCoachCard({
  coached,
}: {
  /** When already known to be coached from `useCoachPlan`, skip duplicate lookup. */
  coached?: boolean;
} = {}) {
  const { isCoach, loading: roleLoading } = useCoach();
  const [hasNoCoach, setHasNoCoach] = useState(false);

  const shouldCheck = !isCoach && !roleLoading && coached !== true;

  useEffect(() => {
    if (!shouldCheck) return;
    let cancelled = false;
    void (async () => {
      try {
        const user = await getCurrentUser();
        if (!user || cancelled) return;
        const coaches = await listMyCoaches('active', { throwOnError: true });
        if (!cancelled) setHasNoCoach(coaches.length === 0);
      } catch {
        // Offline / unconfigured / lookup error — stay hidden.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shouldCheck]);

  if (!shouldCheck || !hasNoCoach) return null;

  return (
    <section>
      <Link
        to="/my-coach"
        aria-label="התחברות למאמן"
        className={`${DASHBOARD_SURFACE_CARD} db-find-coach-link magnetic-card focus-ring ${TACTILE_PRESS}`}
      >
        <span aria-hidden="true" className="db-find-coach-orb">
          <UserPlus size={20} strokeWidth={1.85} />
        </span>
        <span className="min-w-0 flex flex-col gap-0.5 flex-1">
          <span className="db-find-coach-title">התחברות למאמן</span>
          <span className="db-find-coach-desc">
            יש לכם קוד הזמנה ממאמן? התחברו כדי לקבל תוכניות ומעקב.
          </span>
        </span>
        <ChevronLeft
          size={18}
          aria-hidden="true"
          className="ltr:rotate-180 shrink-0"
          style={{ color: 'var(--fs-muted)' }}
        />
      </Link>
    </section>
  );
});

export const SectionTitle = memo(function SectionTitle({
  text,
  action,
}: {
  text: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="section-heading">
      <h2 className="section-heading-title">{text}</h2>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className={`section-heading-action focus-ring whitespace-nowrap ${TACTILE_PRESS}`}
        >
          {action.label}
          <ChevronLeft size={16} aria-hidden="true" className="ltr:rotate-180 shrink-0" />
        </button>
      )}
    </div>
  );
});
