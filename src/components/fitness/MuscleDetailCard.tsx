// ============================================================================
// MuscleDetailCard — inline per-muscle recovery breakdown card + router-safe
// ActionLink helper for MuscleRecoveryHeatmap.
// ============================================================================

import { m } from 'framer-motion';
import { ChevronLeft, Clock, Layers, X } from 'lucide-react';
import type React from 'react';
import { memo } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import type { MuscleRecoveryItem } from '../../services/analytics/muscleRecovery';
import './muscle-heatmap.css';
import {
  STATUS_LABEL_HE,
  formatExerciseLabel,
  formatHoursAgo,
  statusBadgeBg,
  statusBadgeBorder,
  statusSwatchColor,
} from './muscleHeatmapData';

/** Router-safe action link (uses react-router Link when inside Router, plain <a> otherwise). */
export function ActionLink({
  to,
  className,
  children,
}: {
  to: string;
  className?: string;
  children: React.ReactNode;
}) {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return (
      <Link to={to} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={to} className={className}>
      {children}
    </a>
  );
}

interface MuscleDetailCardProps {
  item: MuscleRecoveryItem;
  reduced: boolean;
  highContrast: boolean;
  onClose: () => void;
}

export const MuscleDetailCard = memo(function MuscleDetailCard({
  item,
  reduced,
  highContrast,
  onClose,
}: MuscleDetailCardProps) {
  const panelClass = [
    'mrh-detail-panel',
    highContrast ? 'mrh-detail-panel--hc' : '',
    reduced ? 'mrh-reduced' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <m.section
      key={item.id}
      initial={reduced ? false : { opacity: 0, y: 4, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={reduced ? { duration: 0 } : { duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
      aria-live="polite"
      aria-label={`פירוט התאוששות: ${item.nameHe}`}
      data-testid="muscle-detail-panel"
      className={panelClass}
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="mrh-detail-title">{item.nameHe}</h4>
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 mrh-detail-badge"
              style={{
                background: statusBadgeBg(item.status),
                border: `1px solid ${statusBadgeBorder(item.status)}`,
              }}
            >
              <span
                aria-hidden="true"
                className="size-2 rounded-full shrink-0"
                style={{ background: statusSwatchColor(item.status) }}
              />
              {STATUS_LABEL_HE[item.status]}
            </span>
          </div>
          <p className="mrh-detail-meta">{formatHoursAgo(item.hoursSinceTrained)}</p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="סגירת פירוט שריר"
          className="focus-ring inline-flex items-center justify-center rounded-full shrink-0 active:scale-[0.96] motion-reduce:active:scale-100 mrh-close-btn"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {/* Recovery progress track (GPU scaleX anchored at inline-start in RTL) */}
      <div
        aria-hidden="true"
        className={
          highContrast
            ? 'w-full h-2 rounded-full overflow-hidden mb-3 mrh-progress-track mrh-progress-track--hc'
            : 'w-full h-2 rounded-full overflow-hidden mb-3 mrh-progress-track'
        }
      >
        <div
          className="w-full h-full rounded-full mrh-progress-fill"
          style={{
            transform: `scaleX(${Math.max(0, Math.min(1, item.recoveryPct / 100))})`,
            background: statusSwatchColor(item.status),
          }}
        />
      </div>

      {/* Flat 3-column metrics strip with hairline dividers */}
      <div className="grid grid-cols-3 gap-2 py-2.5 mb-3 mrh-metrics-grid">
        <div className="min-w-0 text-start">
          <div className="mrh-metric-label">התאוששות</div>
          <div className="font-bold mrh-metric-val">
            <span dir="ltr" className="kinetic-number">
              {item.recoveryPct}%
            </span>
          </div>
        </div>

        <div className="min-w-0 ps-2 text-start mrh-metric-col--divided">
          <div className="flex items-center gap-1 mrh-metric-label">
            <Clock size={12} aria-hidden="true" />
            <span>להתאוששות מלאה</span>
          </div>
          <div className="mrh-metric-val--sm">
            {item.hoursUntilFresh === 0 ? (
              'מוכן עכשיו'
            ) : (
              <>
                עוד{' '}
                <span dir="ltr" className="kinetic-number">
                  {item.hoursUntilFresh}
                </span>{' '}
                שע׳
              </>
            )}
          </div>
        </div>

        <div className="min-w-0 ps-2 text-start mrh-metric-col--divided">
          <div className="flex items-center gap-1 mrh-metric-label">
            <Layers size={12} aria-hidden="true" />
            <span>סטים (7 ימים)</span>
          </div>
          <div className="font-bold mrh-metric-val">
            <span dir="ltr" className="kinetic-number">
              {item.recentWorkingSets}
            </span>
          </div>
        </div>
      </div>

      {/* Last trained exercises */}
      {item.lastExercises.length > 0 && (
        <div className="mb-3">
          <div className="mrh-ex-heading">תרגילים אחרונים</div>
          <div className="flex flex-wrap gap-1.5">
            {item.lastExercises.slice(0, 4).map((exName) => (
              <span key={exName} className="mrh-ex-pill">
                {formatExerciseLabel(exName)}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 1-tap Templates CTA */}
      <ActionLink
        to={`/templates?muscle=${encodeURIComponent(item.id)}`}
        className="focus-ring w-full inline-flex items-center justify-center gap-2 rounded-full px-5 font-semibold whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 mrh-detail-cta"
      >
        <span>תבניות לשריר הזה</span>
        <ChevronLeft size={16} aria-hidden="true" />
      </ActionLink>
    </m.section>
  );
});
