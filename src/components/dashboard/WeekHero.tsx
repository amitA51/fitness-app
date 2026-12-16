import { ChevronLeft, Footprints, TrendingDown, TrendingUp } from 'lucide-react';
import { type ReactNode, memo, useMemo } from 'react';
import { UNIT_KM, formatKm } from '../../utils/cardio/format';
import { SegmentedArcGauge } from '../atmospheric/SegmentedArcGauge';
import { TACTILE_PRESS } from './surfaceStyles';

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
  /** Idiomatic children alternative to `strip` for the recessed lower tray. */
  children?: ReactNode;
  /** One quiet link to the full history, in the header row. */
  historyAction?: { label: string; onClick: () => void };
}

export const WeekHero = memo(function WeekHero({
  sessions,
  target,
  volumeDeltaPct,
  distanceKm = 0,
  strip,
  children,
  historyAction,
}: WeekHeroProps) {
  const pct =
    target && target > 0
      ? Math.min(100, Math.round((sessions / target) * 100))
      : sessions > 0
        ? 100
        : 0;
  const isDeltaUp = volumeDeltaPct !== null && volumeDeltaPct > 0;
  const isDeltaDown = volumeDeltaPct !== null && volumeDeltaPct < 0;
  const targetMet = target !== null && target > 0 && sessions >= target;
  const gaugeSublabel =
    target !== null
      ? targetMet
        ? 'היעד השבועי הושג'
        : 'אימונים השבוע'
      : sessions > 0
        ? 'אימונים הושלמו'
        : 'שבוע חדש · בקצב שלכם';
  const deltaSrLabel = isDeltaUp
    ? 'עלייה בנפח לעומת אותה נקודה בשבוע שעבר'
    : isDeltaDown
      ? 'עומס מתון יותר לעומת אותה נקודה בשבוע שעבר'
      : 'קצב יציב לעומת אותה נקודה בשבוע שעבר';
  const trayContent = strip ?? children;

  const gaugeValue = useMemo(
    () => (
      <span className="inline-flex items-baseline gap-0.5">
        <span>{sessions}</span>
        {target !== null && <span className="db-week-target-denom">/{target}</span>}
      </span>
    ),
    [sessions, target]
  );

  return (
    <section
      data-atmo="readiness"
      className="atmo-hero-card db-week-hero"
      aria-labelledby="week-hero-kicker"
    >
      {/* Top strip: pill badge + delta + history link */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span id="week-hero-kicker" className="atmo-pill">
            השבוע
          </span>

          {volumeDeltaPct !== null && (
            <span className={`db-week-delta ${isDeltaUp ? 'db-week-delta--up' : ''}`}>
              {isDeltaUp && <TrendingUp size={13} aria-hidden="true" />}
              {isDeltaDown && <TrendingDown size={13} aria-hidden="true" />}
              <span dir="ltr" className="kinetic-number">
                {isDeltaUp ? '+' : ''}
                {volumeDeltaPct}%
              </span>
              <span className="sr-only">{deltaSrLabel}</span>
            </span>
          )}
        </div>

        {historyAction && (
          <button
            type="button"
            onClick={historyAction.onClick}
            className={`section-heading-action db-week-history-btn focus-ring whitespace-nowrap ${TACTILE_PRESS}`}
          >
            {historyAction.label}
            <ChevronLeft size={15} aria-hidden="true" className="ltr:rotate-180 shrink-0" />
          </button>
        )}
      </div>

      {/* Center Segmented Radial Arc Gauge — keep sublabel concise inside the horseshoe opening */}
      <SegmentedArcGauge
        progress={pct}
        compact
        ariaLabel={
          (target !== null
            ? `${sessions} אימונים מתוך ${target} השבוע`
            : `${sessions} אימונים השבוע`) +
          (distanceKm > 0 ? `, ${formatKm(distanceKm)} ${UNIT_KM} של אירובי` : '')
        }
        value={gaugeValue}
        sublabel={gaugeSublabel}
      />

      {/* Cardio distance pill below the arc baseline so it never crowds the radial ticks */}
      {distanceKm > 0 && (
        <div className="flex justify-center -mt-1">
          <span className="db-week-cardio-pill">
            <Footprints
              size={12}
              aria-hidden="true"
              className="shrink-0"
              style={{ color: 'var(--atmo-accent)' }}
            />
            <span dir="ltr" className="kinetic-number font-bold">
              {formatKm(distanceKm)}
            </span>
            <span style={{ color: 'var(--fs-muted)' }}>{UNIT_KM} אירובי השבוע</span>
          </span>
        </div>
      )}

      {/* Recessed 7-day strip tray — lean inline padding maximizes 7-cell tap width on 390px viewports */}
      {trayContent && <div className="db-week-tray">{trayContent}</div>}
    </section>
  );
});

export default WeekHero;
