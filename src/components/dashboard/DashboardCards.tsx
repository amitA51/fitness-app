import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  Dumbbell,
  RefreshCw,
  Sparkles,
  UserPlus,
} from 'lucide-react';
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
import { SkeletonBox } from '../ui/SkeletonLoader';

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
      style={{
        marginTop: 16,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '12px 16px',
        background: 'var(--fs-surface)',
        border: '1px solid var(--fs-surface-2)',
        borderRadius: 'var(--radius-card)',
        boxShadow: 'var(--shadow-card)',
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
          fontSize: 13,
          color: 'var(--fs-ink)',
          lineHeight: 1.3,
        }}
      >
        {message}
      </span>
      <button
        type="button"
        onClick={onRetry}
        className="focus-ring active:scale-[0.98]"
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
          color: 'var(--fs-accent-text)',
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
      <section
        aria-label="התחלה מהירה — האימון הראשון"
        className="fs-surface-card-soft"
        style={{
          padding: '28px 22px',
          display: 'grid',
          gap: 20,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 52,
            height: 52,
            borderRadius: 9999,
            background: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
            color: 'var(--fs-accent-text)',
          }}
        >
          <Sparkles size={24} strokeWidth={1.75} />
        </span>
        <div style={{ display: 'grid', gap: 8 }}>
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 28,
              lineHeight: 1.12,
              letterSpacing: '-0.022em',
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
              lineHeight: 1.47,
              letterSpacing: '-0.01em',
              color: 'var(--fs-muted)',
              margin: 0,
            }}
          >
            התחילו באימון ראשון — מומלץ תבנית מוכנה עם תרגילים. אחרי שתסיימו יופיעו כאן התקדמות
            השבוע, הרצף והתובנות.
          </p>
        </div>

        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 }}>
          {FIRST_RUN_STEPS.map((step) => (
            <li key={step.n} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 28,
                  height: 28,
                  flexShrink: 0,
                  borderRadius: 999,
                  background: 'color-mix(in srgb, var(--fs-accent) 12%, transparent)',
                  border: '1px solid color-mix(in srgb, var(--fs-accent) 45%, transparent)',
                  color: 'var(--fs-accent-text)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                {step.n}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 15,
                  fontWeight: 500,
                  color: 'var(--fs-ink)',
                  lineHeight: 1.35,
                  letterSpacing: '-0.01em',
                }}
              >
                {step.label}
              </span>
            </li>
          ))}
        </ol>

        <button
          type="button"
          onClick={onStartTemplate}
          className="start-workout-btn active:scale-[0.98] focus-ring"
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

        <button type="button" onClick={onStartEmpty} className="cta-secondary focus-ring">
          התחילו בלי תבנית
        </button>

        <button
          type="button"
          onClick={onCardio}
          className="cta-ghost focus-ring"
          style={{ width: '100%' }}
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
            className="cta-ghost focus-ring"
            style={{ width: '100%', textDecoration: 'none' }}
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
      </section>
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
      style={{ margin: 0, display: 'grid', gap: 28 }}
    >
      <SkeletonBox height={236} borderRadius="var(--radius-2xl)" />
      <SkeletonBox height={90} borderRadius="var(--radius-2xl)" />
      <SkeletonBox height={54} borderRadius="var(--radius-2xl)" />
      {hasTemplatesSection && (
        <div style={{ display: 'grid', gap: 12 }}>
          <SkeletonBox height={22} width="28%" />
          <SkeletonBox height={64} borderRadius="var(--radius-2xl)" />
        </div>
      )}
    </div>
  );
});

export const CoachIntentEntry = memo(function CoachIntentEntry() {
  const { isCoach } = useCoach();
  const { isGuest, clearGuest } = useAuth();
  if (isCoach) return null;
  if (!isGuest) return <CoachRequestCard />;
  return (
    <section className="fs-surface-card" style={{ padding: 16 }}>
      <p
        style={{
          margin: 0,
          fontFamily: 'var(--font-hebrew)',
          fontSize: 15,
          fontWeight: 600,
          color: 'var(--fs-ink)',
        }}
      >
        מאמנים? פותחים חשבון ומבקשים חשבון מאמן
      </p>
      <p
        style={{
          margin: '4px 0 12px',
          fontFamily: 'var(--font-hebrew)',
          fontSize: 13,
          color: 'var(--fs-muted)',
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
        className="fs-surface-card focus-ring active:scale-[0.99]"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          padding: '18px 20px',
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
            width: 48,
            height: 48,
            borderRadius: 9999,
            background: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
            color: 'var(--fs-accent-text)',
            flexShrink: 0,
          }}
        >
          <UserPlus size={22} strokeWidth={1.75} />
        </span>
        <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontWeight: 600,
              fontSize: 17,
              letterSpacing: '-0.015em',
              color: 'var(--fs-ink)',
              lineHeight: 1.2,
            }}
          >
            התחברות למאמן
          </span>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              color: 'var(--fs-muted)',
              lineHeight: 1.4,
              letterSpacing: '-0.01em',
            }}
          >
            יש לכם קוד הזמנה ממאמן? התחברו כדי לקבל תוכניות ומעקב.
          </span>
        </span>
        <ArrowLeft
          size={20}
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
          className="section-heading-action focus-ring"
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
