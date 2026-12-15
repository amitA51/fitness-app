import { ChevronLeft, TrendingDown, TrendingUp } from 'lucide-react';
import { type ReactNode, memo } from 'react';
import { UNIT_KM, formatKm } from '../../utils/cardio';
import { SegmentedArcGauge } from '../atmospheric';

interface WeekHeroProps {
  /** Completed sessions in the current Sunday-based week. */
  sessions: number;
  /** Sessions/week to measure against, or null when history is too thin. */
  target: number | null;
  /** Signed % volume change vs the same point last week, or null. */
  volumeDeltaPct: number | null;
  /** Cardio kilometres this week; the line is omitted at 0. */
  distanceKm?: number;
  /** The week's seven day cells, rendered inside the recessed lower tray. */
  strip?: ReactNode;
  /** One quiet link to the full history, in the header row. */
  historyAction?: { label: string; onClick: () => void };
}

export const WeekHero = memo(function WeekHero({
  sessions,
  target,
  volumeDeltaPct,
  distanceKm = 0,
  strip,
  historyAction,
}: WeekHeroProps) {
  const pct =
    target && target > 0
      ? Math.min(100, Math.round((sessions / target) * 100))
      : sessions > 0
        ? 100
        : 0;
  const up = (volumeDeltaPct ?? 0) >= 0;

  return (
    <section
      data-atmo="readiness"
      className="atmo-hero-card"
      aria-labelledby="week-hero-kicker"
      style={{ display: 'grid', gap: 10 }}
    >
      {/* Top strip: pill badge + delta + history link */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span id="week-hero-kicker" className="atmo-pill">
            השבוע
          </span>

          {volumeDeltaPct !== null && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                flexShrink: 0,
                padding: '4px 9px',
                borderRadius: 'var(--radius-pill)',
                background: up ? 'rgba(var(--atmo-nutrition-rgb), 0.14)' : 'var(--atmo-control-bg)',
                color: up ? 'var(--atmo-nutrition-text)' : 'var(--fs-muted)',
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {up ? (
                <TrendingUp size={13} aria-hidden="true" />
              ) : (
                <TrendingDown size={13} aria-hidden="true" />
              )}
              <span dir="ltr" className="kinetic-number">
                {up ? '+' : ''}
                {volumeDeltaPct}%
              </span>
              <span className="sr-only">נפח לעומת אותה נקודה בשבוע שעבר</span>
            </span>
          )}
        </div>

        {historyAction && (
          <button
            type="button"
            onClick={historyAction.onClick}
            className="section-heading-action focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
            style={{ flexShrink: 0, minHeight: 44, color: 'var(--atmo-text)' }}
          >
            {historyAction.label}
            <ChevronLeft size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
          </button>
        )}
      </div>

      {/* Center Segmented Radial Arc Gauge */}
      <SegmentedArcGauge
        progress={pct}
        compact
        ariaLabel={
          (target !== null
            ? `${sessions} אימונים מתוך ${target} השבוע`
            : `${sessions} אימונים השבוע`) +
          (distanceKm > 0 ? `, ${formatKm(distanceKm)} ${UNIT_KM} של אירובי` : '')
        }
        value={
          <span className="inline-flex items-baseline gap-1">
            <span>{sessions}</span>
            {target !== null && (
              <span style={{ fontSize: 20, fontWeight: 600, color: 'var(--fs-muted)' }}>
                /{target}
              </span>
            )}
          </span>
        }
        sublabel={
          <>
            {target !== null ? 'אימונים מהיעד השבועי' : 'אימונים הושלמו'}
            {distanceKm > 0 && (
              <>
                {' · '}
                <span dir="ltr" className="kinetic-number" style={{ fontWeight: 700 }}>
                  {formatKm(distanceKm)}
                </span>{' '}
                {UNIT_KM}
              </>
            )}
          </>
        }
      />

      {/* Recessed 7-day strip tray */}
      {strip && (
        <div
          style={{
            borderRadius: 18,
            padding: '10px 10px',
            background: 'var(--atmo-tray-bg)',
            border: '1px solid var(--atmo-tray-border)',
          }}
        >
          {strip}
        </div>
      )}
    </section>
  );
});

export default WeekHero;
