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
    <div
      style={{
        position: 'fixed',
        top: 0,
        insetInline: 0,
        zIndex: Z_INDEX.overlay,
        height: maxPull,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(to bottom, color-mix(in srgb, var(--fs-accent) 10%, transparent), transparent)',
          transformOrigin: 'top center',
          transform: `scaleY(${isRefreshing ? 0.6 : pullScaleY})`,
          transition: isPulling && !isRefreshing ? 'none' : 'transform 0.3s ease',
          pointerEvents: 'none',
        }}
      />
      <div
        className={`glass-surface ${pullDistance > threshold || isRefreshing ? 'accent-glow' : ''}`}
        style={{
          position: 'relative',
          width: 44,
          height: 44,
          borderRadius: 999,
          display: 'grid',
          placeItems: 'center',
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
    <div
      role="alert"
      className={DASHBOARD_SURFACE_CARD}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '12px 16px',
      }}
    >
      <AlertTriangle
        size={18}
        aria-hidden="true"
        style={{ color: 'var(--fs-warn)', flexShrink: 0 }}
      />
      <span
        style={{
          flex: 1,
          minWidth: 0,
          fontFamily: 'var(--font-body)',
          fontSize: 13.5,
          color: 'var(--fs-ink)',
          lineHeight: 1.4,
        }}
      >
        {message}
      </span>
      <button
        type="button"
        onClick={onRetry}
        className={`focus-ring rounded-full whitespace-nowrap ${TACTILE_PRESS}`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          flexShrink: 0,
          minHeight: 44,
          padding: '8px 12px',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          fontFamily: 'var(--font-body)',
          fontSize: 13,
          fontWeight: 600,
          color: 'var(--fs-link)',
        }}
      >
        <RefreshCw size={14} aria-hidden="true" />
        נסו שוב
      </button>
    </div>
  );
});

const FIRST_RUN_STEPS = [
  { n: '1', label: 'בחרו תבנית מוכנה (מומלץ)' },
  { n: '2', label: 'הזינו משקל וחזרות בכל סט' },
  { n: '3', label: 'סיימו — ותראו התקדמות כאן' },
] as const;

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
        className={DASHBOARD_SURFACE_CARD}
        style={{
          padding: '24px 20px',
          borderRadius: 'var(--radius-2xl)',
        }}
      >
        <section
          aria-label="התחלה מהירה — האימון הראשון"
          style={{
            display: 'grid',
            gap: 20,
          }}
        >
          <div style={{ display: 'grid', gap: 12 }}>
            <span
              aria-hidden="true"
              className="glow-ring-orb"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 48,
                height: 48,
                borderRadius: 9999,
                background: 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))',
                color: 'var(--fs-accent-text)',
              }}
            >
              <Sparkles size={22} strokeWidth={1.85} />
            </span>

            <div style={{ display: 'grid', gap: 6 }}>
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 'clamp(24px, 6vw, 28px)',
                  lineHeight: 1.15,
                  letterSpacing: '-0.02em',
                  color: 'var(--fs-ink)',
                  margin: 0,
                }}
              >
                מה עושים עכשיו?
              </h2>
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 15,
                  lineHeight: 1.5,
                  color: 'var(--fs-muted)',
                  margin: 0,
                }}
              >
                התחילו באימון ראשון — מומלץ תבנית מוכנה עם תרגילים. אחרי שתסיימו יופיעו כאן התקדמות
                השבוע, הרצף והתובנות.
              </p>
            </div>
          </div>

          <StepPathTimeline
            orientation="vertical"
            ariaLabel="שלבים להתחלת האימון הראשון"
            items={FIRST_RUN_STEPS.map((step, idx) => ({
              id: step.n,
              badge: step.n,
              label: step.label,
              status: idx === 0 ? 'current' : 'upcoming',
            }))}
          />

          <div style={{ display: 'grid', gap: 10 }}>
            <button
              type="button"
              onClick={onStartTemplate}
              className="start-workout-btn focus-ring whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                width: '100%',
                minHeight: 56,
                padding: '14px 22px',
                marginTop: 0,
              }}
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

            <div style={{ display: 'grid', gap: 2, paddingTop: 2 }}>
              <button
                type="button"
                onClick={onCardio}
                className={`cta-ghost focus-ring whitespace-nowrap ${TACTILE_PRESS}`}
                style={{ width: '100%', gap: 6 }}
              >
                ריצה, יוגה, פאדל ועוד
                <ChevronLeft
                  size={14}
                  aria-hidden="true"
                  className="ltr:rotate-180"
                  style={{ flexShrink: 0 }}
                />
              </button>

              {!hasCoach && (
                <Link
                  to="/my-coach"
                  className={`cta-ghost focus-ring whitespace-nowrap ${TACTILE_PRESS}`}
                  style={{ width: '100%', gap: 6, textDecoration: 'none' }}
                >
                  יש לכם קוד מאמן?
                  <ChevronLeft
                    size={14}
                    aria-hidden="true"
                    className="ltr:rotate-180"
                    style={{ flexShrink: 0 }}
                  />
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
    <div
      role="status"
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
          <div style={{ display: 'grid', gap: 12 }}>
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
    </div>
  );
});

export const CoachIntentEntry = memo(function CoachIntentEntry() {
  const { isCoach } = useCoach();
  const { isGuest, clearGuest } = useAuth();
  if (isCoach) return null;
  if (!isGuest) return <CoachRequestCard />;
  return (
    <section className={DASHBOARD_SURFACE_CARD} style={{ padding: 18 }}>
      <p
        style={{
          margin: 0,
          fontFamily: 'var(--font-hebrew)',
          fontSize: 15,
          fontWeight: 700,
          color: 'var(--fs-ink)',
          lineHeight: 1.3,
        }}
      >
        מאמנים? פותחים חשבון ומבקשים חשבון מאמן
      </p>
      <p
        style={{
          margin: '6px 0 14px',
          fontFamily: 'var(--font-hebrew)',
          fontSize: 13.5,
          color: 'var(--fs-muted)',
          lineHeight: 1.45,
        }}
      >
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
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (isCoach || roleLoading || coached === true) {
      setShow(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const user = await getCurrentUser();
        if (!user) return;
        const coaches = await listMyCoaches('active', { throwOnError: true });
        if (!cancelled) setShow(coaches.length === 0);
      } catch {
        // Offline / unconfigured / lookup error — stay hidden.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isCoach, roleLoading, coached]);

  if (!show) return null;

  return (
    <section>
      <Link
        to="/my-coach"
        aria-label="התחברות למאמן"
        className={`${DASHBOARD_SURFACE_CARD} magnetic-card focus-ring ${TACTILE_PRESS}`}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          padding: '16px 18px',
          textDecoration: 'none',
          color: 'inherit',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 44,
            height: 44,
            borderRadius: 9999,
            background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface-2))',
            color: 'var(--fs-accent-text)',
            flexShrink: 0,
          }}
        >
          <UserPlus size={20} strokeWidth={1.85} />
        </span>
        <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3, flex: 1 }}>
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: 16.5,
              color: 'var(--fs-ink)',
              lineHeight: 1.2,
            }}
          >
            התחברות למאמן
          </span>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13.5,
              color: 'var(--fs-muted)',
              lineHeight: 1.4,
            }}
          >
            יש לכם קוד הזמנה ממאמן? התחברו כדי לקבל תוכניות ומעקב.
          </span>
        </span>
        <ChevronLeft
          size={18}
          aria-hidden="true"
          className="ltr:rotate-180"
          style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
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
          <ChevronLeft
            size={16}
            aria-hidden="true"
            className="ltr:rotate-180"
            style={{ flexShrink: 0 }}
          />
        </button>
      )}
    </div>
  );
});
