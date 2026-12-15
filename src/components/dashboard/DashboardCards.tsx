import { AlertTriangle, ChevronLeft, Dumbbell, RefreshCw, Sparkles, UserPlus } from 'lucide-react';
import { memo, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Z_INDEX } from '../../constants/zIndex';
import { useAuth } from '../../contexts/AuthContext';
import { useCoach } from '../../contexts/CoachContext';
import { listMyCoaches } from '../../services/coach/relationshipService';
import { getCurrentUser } from '../../services/supabaseAuth';
import { CoachRequestCard } from '../coach/CoachRequestCard';
import { FadeIn } from '../motion/FadeIn';
import { Button } from '../ui/Button';
import { HoloSlabCard } from '../ui/HoloSlabCard';
import { SkeletonBox } from '../ui/SkeletonLoader';
import { StepPathTimeline } from '../ui/StepPathTimeline';
import { DASHBOARD_SURFACE_CARD, TACTILE_PRESS } from './surfaceStyles';

export const PullToRefreshIndicator = memo(function PullToRefreshIndicator({
  isPulling,
  isRefreshing,
  pullDistance,
  threshold,
}: {
  isPulling: boolean;
  isRefreshing: boolean;
  pullDistance: number;
  threshold: number;
}) {
  const maxPull = threshold * 1.5;
  const clampedPull = pullDistance > 0 ? Math.min(pullDistance, maxPull) : 0;
  const pullScaleY = maxPull > 0 ? clampedPull / maxPull : 0;
  const spinnerScale = isRefreshing ? 1 : Math.min(pullDistance / (threshold * 0.8), 1);
  const spinnerOffsetY = Math.max(0, clampedPull / 2 - 22);

  return (
    <div className="db-ptr-host" style={{ zIndex: Z_INDEX.overlay, height: maxPull }}>
      <div
        aria-hidden="true"
        className="db-ptr-wash"
        style={{
          transform: `scaleY(${isRefreshing ? 0.6 : pullScaleY})`,
          transition: isPulling && !isRefreshing ? 'none' : 'transform 0.3s ease',
        }}
      />
      <div
        className={`glass-surface db-ptr-spinner ${pullDistance > threshold || isRefreshing ? 'accent-glow' : ''}`}
        style={{
          opacity: isRefreshing ? 1 : pullDistance > 20 ? Math.min(pullDistance / threshold, 1) : 0,
          transform: `translateY(${isRefreshing ? 16 : spinnerOffsetY}px) scale(${spinnerScale})`,
          transition:
            isPulling && !isRefreshing ? 'opacity 0.2s' : 'opacity 0.2s, transform 0.3s ease',
          animation: isRefreshing ? 'spin 1.2s linear infinite' : 'none',
        }}
      >
        <svg width={44} height={44} viewBox="0 0 44 44" aria-hidden="true">
          <circle className="ring-track" cx={22} cy={22} r={18} fill="none" strokeWidth={4} />
          <circle
            className="ring-progress"
            cx={22}
            cy={22}
            r={18}
            fill="none"
            strokeWidth={4}
            strokeDasharray={2 * Math.PI * 18}
            strokeDashoffset={
              2 * Math.PI * 18 * (1 - (isRefreshing ? 1 : Math.min(pullDistance / threshold, 1)))
            }
            transform="rotate(-90 22 22)"
          />
        </svg>
      </div>
    </div>
  );
});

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

const FIRST_RUN_STEPS = [
  { id: '1', badge: '1', label: 'בחרו תבנית מוכנה (מומלץ)', status: 'current' as const },
  { id: '2', badge: '2', label: 'הזינו משקל וחזרות בכל סט', status: 'upcoming' as const },
  { id: '3', badge: '3', label: 'סיימו ותראו התקדמות כאן', status: 'upcoming' as const },
];

export const FirstRunHero = memo(function FirstRunHero({
  onStartTemplate,
  onStartEmpty,
  onCardio,
  hasCoach = false,
}: {
  onStartTemplate: () => void;
  onStartEmpty: () => void;
  onCardio: () => void;
  hasCoach?: boolean;
}) {
  return (
    <FadeIn>
      <HoloSlabCard
        foil="glass"
        maxTilt={3}
        className={`${DASHBOARD_SURFACE_CARD} db-first-run-slab`}
      >
        <section aria-label="התחלה מהירה: האימון הראשון" className="db-first-run-section">
          <div className="grid gap-3">
            <span aria-hidden="true" className="glow-ring-orb db-first-run-orb">
              <Sparkles size={22} strokeWidth={1.85} />
            </span>

            <div className="grid gap-1.5">
              <h2 className="db-first-run-title">מה עושים עכשיו?</h2>
              <p className="db-first-run-desc">
                התחילו באימון ראשון: מומלץ תבנית מוכנה עם תרגילים. אחרי שתסיימו יופיעו כאן התקדמות
                השבוע, הרצף והתובנות.
              </p>
            </div>
          </div>

          <StepPathTimeline
            orientation="vertical"
            ariaLabel="שלבים להתחלת האימון הראשון"
            items={FIRST_RUN_STEPS}
          />

          <div className="grid gap-2.5">
            <button
              type="button"
              onClick={onStartTemplate}
              className="start-workout-btn db-first-run-primary-btn focus-ring whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
            >
              <Dumbbell size={18} aria-hidden="true" strokeWidth={2} />
              בחרו תבנית מוכנה
            </button>

            <button
              type="button"
              onClick={onStartEmpty}
              className="cta-secondary focus-ring whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
            >
              התחילו בלי תבנית
            </button>

            <div className="grid gap-0.5 pt-0.5">
              <button
                type="button"
                onClick={onCardio}
                className={`cta-ghost db-ghost-full focus-ring whitespace-nowrap ${TACTILE_PRESS}`}
              >
                ריצה, יוגה, פאדל ועוד
                <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180 shrink-0" />
              </button>

              {!hasCoach && (
                <Link
                  to="/my-coach"
                  className={`cta-ghost db-ghost-link focus-ring whitespace-nowrap ${TACTILE_PRESS}`}
                >
                  יש לכם קוד מאמן?
                  <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180 shrink-0" />
                </Link>
              )}
            </div>
          </div>
        </section>
      </HoloSlabCard>
    </FadeIn>
  );
});

export const DashboardSkeleton = memo(function DashboardSkeleton({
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
        <SkeletonBox height={252} borderRadius="26px" />
        <div className="grid grid-cols-2 gap-3">
          <SkeletonBox height={164} borderRadius="22px" />
          <SkeletonBox height={164} borderRadius="22px" />
        </div>
        <SkeletonBox height={86} borderRadius="var(--radius-2xl)" />
        {hasTemplatesSection && (
          <div className="grid gap-3">
            <SkeletonBox height={22} width="28%" />
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
              <SkeletonBox height={64} borderRadius="var(--radius-2xl)" />
              <SkeletonBox height={64} borderRadius="var(--radius-2xl)" />
              <SkeletonBox
                height={64}
                borderRadius="var(--radius-2xl)"
                className="hidden lg:block"
              />
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-5 lg:col-span-4 min-w-0">
        <SkeletonBox height={76} borderRadius="var(--radius-2xl)" />
        <SkeletonBox height={196} borderRadius="var(--radius-2xl)" />
        <SkeletonBox height={72} borderRadius="20px" />
      </div>
    </output>
  );
});

export const CoachIntentEntry = memo(function CoachIntentEntry() {
  const { isCoach } = useCoach();
  const { isGuest, clearGuest } = useAuth();
  if (isCoach) return null;
  if (!isGuest) return <CoachRequestCard />;
  return (
    <section className={`${DASHBOARD_SURFACE_CARD} db-coach-intent-card`}>
      <p className="db-coach-intent-title">מאמנים? פותחים חשבון ומבקשים חשבון מאמן</p>
      <p className="db-coach-intent-desc">
        חשבון מאמן מאפשר להזמין מתאמנים ולעקוב אחרי האימונים שלהם.
      </p>
      <Button variant="secondary" fullWidth onClick={clearGuest}>
        הרשמה או התחברות
      </Button>
    </section>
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
