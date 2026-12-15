// ============================================================================
// Cardio charts — weekly distance bars and the run-pace trend.
// ============================================================================
// Both draw time oldest → newest left-to-right like every other chart in the
// app, and are tappable: each bar / dot is a real button that surfaces its
// value, so the numbers are reachable without hover and by a screen reader.

import { TrendingDown, TrendingUp } from 'lucide-react';
import { memo, useCallback, useId, useMemo, useRef, useState } from 'react';
import { useHighContrast } from '../../../components/charts/useHighContrast';
import type { AerobicEfficiencySummary } from '../../../services/running/hrAnalytics';
import { RUN_TYPE_LABELS } from '../../../utils/cardio/activities';
import { UNIT_KM, formatKm, formatPace } from '../../../utils/cardio/format';
import type { CardioWeekPoint } from '../../../utils/cardio/stats';
import { formatHebrewDate } from '../../../utils/dateUtils';
import '../tabs/cardio/progress-cardio.css';
import {
  PACE_CHART_H,
  PACE_CHART_PAD,
  PACE_DEFAULT_W,
  PACE_FILTER_OPTIONS,
  PACE_GUIDE_LEVELS,
  type PaceFilter,
  type PaceTrendPoint,
  WEEKLY_BAR_AREA,
  WEEKLY_GUIDE_LEVELS,
  buildSmoothAreaPath,
  buildSmoothPacePath,
  computePaceGeometry,
  dotColorOf,
  filterPacePoints,
  formatWeekValue,
  pointKey,
  weekValue,
} from './cardioChartsHelpers';

export type { PaceTrendPoint };

// ---------------------------------------------------------------------------
// Weekly bars
// ---------------------------------------------------------------------------

interface WeeklyBarsProps {
  weeks: readonly CardioWeekPoint[];
  /** What a bar measures: kilometres, or minutes when no distance exists. */
  measure: 'km' | 'min';
  /** Weekly goal, drawn as a dashed line (km only). */
  goalKm?: number | null;
  title: string;
}

export const WeeklyBars = memo(function WeeklyBars({
  weeks,
  measure,
  goalKm,
  title,
}: WeeklyBarsProps) {
  const uid = useId();
  const highContrast = useHighContrast();
  // Selection is by week, not index: a refresh that adds or trims weeks must not
  // leave the label pointing at a different bar.
  const [selectedWeek, setSelectedWeek] = useState<string | null>(null);
  const found = weeks.findIndex((w) => w.weekStart === selectedWeek);
  const selected = found >= 0 ? found : weeks.length - 1;
  const setSelected = (i: number) => setSelectedWeek(weeks[i]?.weekStart ?? null);

  let max = measure === 'km' && goalKm ? Math.max(1, goalKm) : 1;
  for (const w of weeks) {
    const val = weekValue(w, measure);
    if (val > max) max = val;
  }
  const sel = weeks[selected];

  return (
    <figure className="pc-figure" aria-labelledby={`${uid}-t`}>
      <figcaption id={`${uid}-t`} className="pc-title">
        {title}
      </figcaption>
      {sel && (
        <p aria-live="polite" className="pc-chart-readout">
          {sel.isCurrent ? 'השבוע' : `שבוע של ${formatHebrewDate(sel.weekStart)}`}:{' '}
          {/* Only the number is LTR-isolated; the unit follows it in Hebrew order. */}
          <strong dir="ltr" className="kinetic-number">
            {measure === 'km' ? formatKm(weekValue(sel, measure)) : weekValue(sel, measure)}
          </strong>{' '}
          {measure === 'km' ? UNIT_KM : 'דקות'}
          {sel.count > 0 && (
            <span className="pc-chart-readout-muted">
              {' '}
              ·{' '}
              <span dir="ltr" className="kinetic-number">
                {sel.count}
              </span>{' '}
              {sel.count === 1 ? 'פעילות' : 'פעילויות'}
            </span>
          )}
        </p>
      )}
      <div className="pc-bar-stage">
        {WEEKLY_GUIDE_LEVELS.map((lvl) => (
          <div
            key={lvl}
            aria-hidden="true"
            className="pc-bar-guide"
            data-hc={highContrast}
            style={{ bottom: lvl * WEEKLY_BAR_AREA }}
          />
        ))}
        {measure === 'km' && goalKm ? (
          <div
            aria-hidden="true"
            className="pc-bar-goal"
            data-hc={highContrast}
            style={{ bottom: (goalKm / max) * WEEKLY_BAR_AREA }}
          />
        ) : null}
        <div className="pc-bar-list">
          {weeks.map((w, i) => {
            const v = weekValue(w, measure);
            const h = v > 0 ? Math.max(5, (v / max) * WEEKLY_BAR_AREA) : 2;
            const isSel = i === selected;
            return (
              <button
                key={w.weekStart}
                type="button"
                className="pc-bar-btn focus-ring"
                aria-label={`${w.isCurrent ? 'השבוע' : `שבוע של ${formatHebrewDate(w.weekStart)}`}: ${formatWeekValue(v, measure)}`}
                aria-pressed={isSel}
                onClick={() => setSelected(i)}
              >
                <span
                  className="pc-bar-fill"
                  data-current={w.isCurrent}
                  data-nonzero={v > 0}
                  data-selected={isSel}
                  style={{ height: h }}
                />
              </button>
            );
          })}
        </div>
      </div>
      <div aria-hidden="true" className="pc-axis-footer pc-axis-footer--ltr">
        <span dir="rtl">{weeks.length} שבועות</span>
        <span>השבוע</span>
      </div>
    </figure>
  );
});

// ---------------------------------------------------------------------------
// Pace trend
// ---------------------------------------------------------------------------

interface PaceTrendProps {
  points: readonly PaceTrendPoint[];
  /** Optional 90-day Aerobic Efficiency Factor (EF) summary badge. */
  efficiency?: AerobicEfficiencySummary | null;
}

/** Pace per run, faster = higher, so "up" reads as improvement. */
export const PaceTrend = memo(function PaceTrend({ points, efficiency }: PaceTrendProps) {
  const uid = useId();
  const gradId = `pace-area-${uid}`;
  const highContrast = useHighContrast();
  const observerRef = useRef<ResizeObserver | null>(null);
  const [viewWidth, setViewWidth] = useState<number>(PACE_DEFAULT_W);
  const [filter, setFilter] = useState<PaceFilter>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  // Attach/detach ResizeObserver via callback ref so circles never distort into
  // ovals on wide desktop cards and re-attachment works across filter toggles.
  const plotRef = useCallback((el: HTMLDivElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      const w = Math.round(entry ? entry.contentRect.width : el.clientWidth);
      if (w >= 200) setViewWidth((prev) => (Math.abs(prev - w) >= 2 ? w : prev));
    });
    ro.observe(el);
    observerRef.current = ro;
  }, []);

  const hasRunTypes = useMemo(() => points.some((p) => Boolean(p.runType)), [points]);
  const filtered = useMemo(() => filterPacePoints(points, filter), [points, filter]);

  const foundRun = filtered.findIndex((p, idx) => pointKey(p, idx) === selectedKey);
  const selected = foundRun >= 0 ? foundRun : filtered.length - 1;

  const geo = useMemo(() => computePaceGeometry(filtered, viewWidth), [filtered, viewWidth]);
  const sel = filtered[selected];
  const smoothLinePath = useMemo(() => buildSmoothPacePath(geo.xy), [geo.xy]);
  const smoothAreaPath = useMemo(
    () => buildSmoothAreaPath(geo.xy, smoothLinePath),
    [geo.xy, smoothLinePath]
  );
  const selectedXY = geo.xy[selected];

  return (
    <figure className="pc-figure" aria-labelledby={`${uid}-t`}>
      <div className="pc-chart-head">
        <figcaption id={`${uid}-t`} className="pc-title">
          קצב בריצות
          <span className="pc-chart-subtitle">גבוה יותר = מהיר יותר</span>
        </figcaption>

        {/* 90-day Aerobic Efficiency Factor (EF) badge */}
        {efficiency?.latestEf !== null && efficiency?.latestEf !== undefined && (
          <div className="pc-ef-badge">
            <span className="pc-chart-readout-muted">יעילות (EF):</span>
            <strong className="kinetic-number" dir="ltr">
              {efficiency.latestEf.toFixed(2)}
            </strong>
            {efficiency.trendDeltaPct !== null && efficiency.trend !== 'insufficient' && (
              <span className="pc-ef-trend" data-trend={efficiency.trend}>
                {efficiency.trend === 'improving' && <TrendingUp size={12} aria-hidden="true" />}
                {efficiency.trend === 'declining' && <TrendingDown size={12} aria-hidden="true" />}
                <span className="kinetic-number" dir="ltr">
                  {efficiency.trendDeltaPct > 0 ? '+' : ''}
                  {efficiency.trendDeltaPct}%
                </span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Run-type filter pills */}
      {hasRunTypes && (
        <fieldset className="pc-filter-group">
          <legend className="sr-only">סינון ריצות לפי סוג</legend>
          {PACE_FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilter(opt.key);
                  setSelectedKey(null);
                }}
                className="pc-filter-pill focus-ring"
              >
                {opt.label}
              </button>
            );
          })}
        </fieldset>
      )}

      {filtered.length >= 2 && sel ? (
        <>
          <p aria-live="polite" className="pc-chart-readout">
            {formatHebrewDate(sel.date)}:{' '}
            <strong dir="ltr" className="kinetic-number">
              {formatPace(sel.secPerKm)}
            </strong>{' '}
            דק׳/ק״מ ·{' '}
            <span dir="ltr" className="kinetic-number">
              {formatKm(sel.distanceKm)}
            </span>{' '}
            {UNIT_KM}
            {sel.runType && (
              <span className="pc-chart-readout-muted"> · {RUN_TYPE_LABELS[sel.runType]}</span>
            )}
          </p>
          <div ref={plotRef} className="pc-pace-plot">
            <svg
              viewBox={`0 0 ${viewWidth} ${PACE_CHART_H}`}
              width="100%"
              height={PACE_CHART_H}
              className="pc-pace-svg"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--fs-accent)" stopOpacity={0.24} />
                  <stop offset="100%" stopColor="var(--fs-accent-2)" stopOpacity={0} />
                </linearGradient>
              </defs>
              {PACE_GUIDE_LEVELS.map((lvl) => {
                const gy = PACE_CHART_PAD + lvl * (PACE_CHART_H - 2 * PACE_CHART_PAD);
                return (
                  <line
                    key={lvl}
                    x1={PACE_CHART_PAD}
                    x2={viewWidth - PACE_CHART_PAD}
                    y1={gy}
                    y2={gy}
                    stroke={highContrast ? 'var(--color-border)' : 'var(--color-border-strong)'}
                    strokeOpacity={highContrast ? 0.45 : 0.28}
                    strokeDasharray="3 5"
                    strokeWidth={1}
                  />
                );
              })}
              <line
                x1={PACE_CHART_PAD}
                x2={viewWidth - PACE_CHART_PAD}
                y1={PACE_CHART_H - PACE_CHART_PAD}
                y2={PACE_CHART_H - PACE_CHART_PAD}
                stroke="var(--color-border)"
                strokeWidth={1}
              />
              {!highContrast && smoothAreaPath && (
                <path d={smoothAreaPath} fill={`url(#${gradId})`} />
              )}
              {selectedXY && (
                <line
                  x1={selectedXY.x}
                  x2={selectedXY.x}
                  y1={PACE_CHART_PAD}
                  y2={PACE_CHART_H - PACE_CHART_PAD}
                  stroke="var(--fs-accent)"
                  strokeOpacity={highContrast ? 0.85 : 0.45}
                  strokeDasharray="2 3"
                  strokeWidth={1.25}
                />
              )}
              <path
                d={smoothLinePath}
                fill="none"
                stroke={highContrast ? 'var(--fs-accent)' : 'var(--fs-accent-2)'}
                strokeWidth={highContrast ? 2.5 : 2.25}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {geo.xy.map((p, i) => {
                const datum = filtered[i]!;
                const isSel = i === selected;
                return (
                  <g key={pointKey(datum, i)}>
                    {isSel && !highContrast && (
                      <circle cx={p.x} cy={p.y} r={10} fill="var(--fs-accent)" fillOpacity={0.2} />
                    )}
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={isSel ? 5.5 : 4}
                      fill={dotColorOf(datum, isSel)}
                      stroke="var(--fs-surface)"
                      strokeWidth={2}
                    />
                  </g>
                );
              })}
            </svg>
            {/* Tap targets: one invisible button per run, wider than the dot. */}
            <div className="pc-pace-hitlayer">
              {filtered.map((p, i) => (
                <button
                  key={pointKey(p, i)}
                  type="button"
                  className="pc-pace-hitbtn focus-ring"
                  aria-label={`${formatHebrewDate(p.date)}: קצב ${formatPace(p.secPerKm)} דקות לקילומטר, ${formatKm(p.distanceKm)} ${UNIT_KM}`}
                  aria-pressed={i === selected}
                  onClick={() => setSelectedKey(pointKey(p, i))}
                />
              ))}
            </div>
          </div>
          <div aria-hidden="true" className="pc-axis-footer">
            <span>
              הכי מהיר{' '}
              <span dir="ltr" className="kinetic-number">
                {formatPace(geo.fastest)}
              </span>
            </span>
            <span>
              הכי איטי{' '}
              <span dir="ltr" className="kinetic-number">
                {formatPace(geo.slowest)}
              </span>
            </span>
          </div>
        </>
      ) : (
        <p className="pc-empty-filter">
          אין מספיק ריצות בקטגוריה הזו. בחרו ״הכל״ או סמנו סוג ריצה באימונים.
        </p>
      )}
    </figure>
  );
});
