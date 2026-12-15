// ============================================================================
// Cardio charts — weekly distance bars and the run-pace trend.
// ============================================================================
// Both draw time oldest → newest left-to-right like every other chart in the
// app, and are tappable: each bar / dot is a real button that surfaces its
// value, so the numbers are reachable without hover and by a screen reader.

import { TrendingDown, TrendingUp } from 'lucide-react';
import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useHighContrast } from '../../../components/charts/useHighContrast';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { AerobicEfficiencySummary } from '../../../services/running/hrAnalytics';
import type { RunType } from '../../../types';
import {
  type CardioWeekPoint,
  type PacePoint,
  RUN_TYPE_LABELS,
  UNIT_KM,
  formatKm,
  formatPace,
} from '../../../utils/cardio';
import { formatHebrewDate } from '../../../utils/dateUtils';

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

const BAR_AREA = 120;

const weekValue = (w: CardioWeekPoint, measure: 'km' | 'min') =>
  measure === 'km' ? w.distanceKm : Math.round(w.durationSec / 60);

const formatValue = (v: number, measure: 'km' | 'min') =>
  measure === 'km' ? `${formatKm(v)} ${UNIT_KM}` : `${v} דקות`;

export const WeeklyBars = memo(function WeeklyBars({
  weeks,
  measure,
  goalKm,
  title,
}: WeeklyBarsProps) {
  const uid = useId();
  const reduced = useReducedMotion();
  const highContrast = useHighContrast();
  // Selection is by week, not index: a refresh that adds or trims weeks must not
  // leave the label pointing at a different bar.
  const [selectedWeek, setSelectedWeek] = useState<string | null>(null);
  const found = weeks.findIndex((w) => w.weekStart === selectedWeek);
  const selected = found >= 0 ? found : weeks.length - 1;
  const setSelected = (i: number) => setSelectedWeek(weeks[i]?.weekStart ?? null);
  const max = Math.max(
    1,
    ...weeks.map((w) => weekValue(w, measure)),
    measure === 'km' && goalKm ? goalKm : 0
  );
  const sel = weeks[selected];

  return (
    <figure style={{ margin: 0, display: 'grid', gap: 10 }} aria-labelledby={`${uid}-t`}>
      <figcaption
        id={`${uid}-t`}
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: 16,
          fontWeight: 600,
          color: 'var(--fs-heading)',
        }}
      >
        {title}
      </figcaption>
      {sel && (
        <p
          aria-live="polite"
          style={{
            margin: 0,
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            color: 'var(--fs-ink)',
          }}
        >
          {sel.isCurrent ? 'השבוע' : `שבוע של ${formatHebrewDate(sel.weekStart)}`}:{' '}
          {/* Only the number is LTR-isolated; the unit follows it in Hebrew order. */}
          <strong dir="ltr" className="kinetic-number">
            {measure === 'km' ? formatKm(weekValue(sel, measure)) : weekValue(sel, measure)}
          </strong>{' '}
          {measure === 'km' ? UNIT_KM : 'דקות'}
          {sel.count > 0 && (
            <span style={{ color: 'var(--fs-muted)' }}>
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
      <div style={{ position: 'relative', height: BAR_AREA, direction: 'ltr' }}>
        {/* Subtle dashed horizontal guides */}
        {[0.33, 0.67].map((lvl) => (
          <div
            key={lvl}
            aria-hidden="true"
            style={{
              position: 'absolute',
              insetInline: 0,
              bottom: lvl * BAR_AREA,
              borderTop: '1px dashed var(--color-border-strong)',
              opacity: highContrast ? 0.45 : 0.28,
              pointerEvents: 'none',
            }}
          />
        ))}
        {measure === 'km' && goalKm ? (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              insetInline: 0,
              bottom: (goalKm / max) * BAR_AREA,
              borderTop: '2px dashed var(--fs-muted)',
              opacity: highContrast ? 0.9 : 0.65,
              pointerEvents: 'none',
            }}
          />
        ) : null}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: '100%' }}>
          {weeks.map((w, i) => {
            const v = weekValue(w, measure);
            const h = v > 0 ? Math.max(5, (v / max) * BAR_AREA) : 2;
            const isSel = i === selected;
            return (
              <button
                key={w.weekStart}
                type="button"
                className="focus-ring"
                aria-label={`${w.isCurrent ? 'השבוע' : `שבוע של ${formatHebrewDate(w.weekStart)}`}: ${formatValue(v, measure)}`}
                aria-pressed={isSel}
                onClick={() => setSelected(i)}
                style={{
                  flex: 1,
                  height: '100%',
                  minWidth: 0,
                  padding: 0,
                  border: 0,
                  background: 'transparent',
                  display: 'flex',
                  alignItems: 'flex-end',
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{
                    display: 'block',
                    width: '100%',
                    height: h,
                    borderRadius: '6px 6px 2px 2px',
                    background: w.isCurrent ? 'var(--fs-accent)' : 'var(--fs-accent-2)',
                    opacity: isSel ? 1 : v > 0 ? 0.72 : 0.28,
                    outline: isSel ? '2px solid var(--fs-ink)' : 'none',
                    outlineOffset: 1,
                    transition: reduced ? 'none' : 'opacity 140ms var(--ease-out)',
                  }}
                />
              </button>
            );
          })}
        </div>
      </div>
      <div
        aria-hidden="true"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          direction: 'ltr',
          fontFamily: 'var(--font-body)',
          fontSize: 12,
          color: 'var(--fs-muted)',
        }}
      >
        <span dir="rtl">{weeks.length} שבועות</span>
        <span>השבוע</span>
      </div>
    </figure>
  );
});

// ---------------------------------------------------------------------------
// Pace trend
// ---------------------------------------------------------------------------

export interface PaceTrendPoint extends PacePoint {
  sessionId?: string;
  runType?: RunType | null;
  avgHr?: number | null;
}

type PaceFilter = 'all' | 'easy' | 'fast';

const PACE_FILTER_OPTIONS: readonly { key: PaceFilter; label: string }[] = [
  { key: 'all', label: 'הכל' },
  { key: 'easy', label: 'קלות' },
  { key: 'fast', label: 'מהירות' },
];

interface PaceTrendProps {
  points: readonly PaceTrendPoint[];
  /** Optional 90-day Aerobic Efficiency Factor (EF) summary badge. */
  efficiency?: AerobicEfficiencySummary | null;
}

const DEFAULT_W = 320;
const H = 140;
const PAD = 14;

function isEasyRunType(rt: RunType | null | undefined): boolean {
  return rt === 'easy' || rt === 'recovery' || rt === 'long';
}

function isFastRunType(rt: RunType | null | undefined): boolean {
  return rt === 'tempo' || rt === 'intervals' || rt === 'race';
}

function dotColorOf(point: PaceTrendPoint, isSelected: boolean): string {
  if (isSelected) return 'var(--fs-accent)';
  if (isFastRunType(point.runType)) return 'var(--fs-warn)';
  return 'var(--fs-accent-2)';
}

function pointKey(point: PaceTrendPoint, idx: number): string {
  return `${point.sessionId ?? point.at}-${idx}`;
}

function buildSmoothPacePath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`;
  const clampY = (y: number) => Math.min(H - PAD, Math.max(PAD, y));
  let d = `M ${pts[0]!.x.toFixed(1)} ${pts[0]!.y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? 0 : i - 1]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1]!;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

/** Pace per run, faster = higher, so "up" reads as improvement. */
export const PaceTrend = memo(function PaceTrend({ points, efficiency }: PaceTrendProps) {
  const uid = useId();
  const gradId = `pace-area-${uid}`;
  const highContrast = useHighContrast();
  const plotRef = useRef<HTMLDivElement>(null);
  const [viewWidth, setViewWidth] = useState<number>(DEFAULT_W);
  const [filter, setFilter] = useState<PaceFilter>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  // Match GlowAreaChart's ResizeObserver viewWidth pattern so circles never
  // distort into wide ovals on desktop cards.
  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const sync = () => {
      const w = Math.round(el.clientWidth);
      if (w >= 200) setViewWidth((prev) => (Math.abs(prev - w) >= 2 ? w : prev));
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const hasRunTypes = useMemo(() => points.some((p) => Boolean(p.runType)), [points]);

  const filtered = useMemo(() => {
    if (filter === 'all') return points;
    if (filter === 'easy') return points.filter((p) => isEasyRunType(p.runType));
    return points.filter((p) => isFastRunType(p.runType));
  }, [points, filter]);

  const foundRun = filtered.findIndex((p, idx) => pointKey(p, idx) === selectedKey);
  const selected = foundRun >= 0 ? foundRun : filtered.length - 1;

  const geo = useMemo(() => {
    if (filtered.length === 0) return { xy: [], fastest: 0, slowest: 0 };
    const paces = filtered.map((p) => p.secPerKm);
    const fastest = Math.min(...paces);
    const slowest = Math.max(...paces);
    // Floor the span at 30 s/km so near-identical runs read as flat.
    const span = Math.max(30, slowest - fastest);
    const mid = (fastest + slowest) / 2;
    const top = mid - span / 2;
    const xy = filtered.map((p, i) => ({
      x:
        filtered.length === 1
          ? viewWidth / 2
          : PAD + (i * (viewWidth - 2 * PAD)) / (filtered.length - 1),
      // faster (smaller) pace → smaller y → higher on screen
      y: PAD + ((p.secPerKm - top) / span) * (H - 2 * PAD),
    }));
    return { xy, fastest, slowest };
  }, [filtered, viewWidth]);

  const sel = filtered[selected];
  const smoothLinePath = useMemo(() => buildSmoothPacePath(geo.xy), [geo.xy]);
  const smoothAreaPath = useMemo(() => {
    if (geo.xy.length < 2 || !smoothLinePath) return '';
    const first = geo.xy[0]!;
    const last = geo.xy[geo.xy.length - 1]!;
    return `${smoothLinePath} L ${last.x.toFixed(1)} ${H - PAD} L ${first.x.toFixed(1)} ${H - PAD} Z`;
  }, [geo.xy, smoothLinePath]);
  const selectedXY = geo.xy[selected];

  return (
    <figure style={{ margin: 0, display: 'grid', gap: 10 }} aria-labelledby={`${uid}-t`}>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <figcaption
          id={`${uid}-t`}
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 16,
            fontWeight: 600,
            color: 'var(--fs-heading)',
          }}
        >
          קצב בריצות
          <span
            style={{
              display: 'block',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 500,
              color: 'var(--fs-muted)',
            }}
          >
            גבוה יותר = מהיר יותר
          </span>
        </figcaption>

        {/* 90-day Aerobic Efficiency Factor (EF) badge */}
        {efficiency?.latestEf !== null && efficiency?.latestEf !== undefined && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 'var(--radius-full)',
              background: 'var(--fs-surface-2)',
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              color: 'var(--fs-ink)',
              whiteSpace: 'nowrap',
            }}
          >
            <span style={{ color: 'var(--fs-muted)' }}>יעילות (EF):</span>
            <strong className="kinetic-number" dir="ltr">
              {efficiency.latestEf.toFixed(2)}
            </strong>
            {efficiency.trendDeltaPct !== null && efficiency.trend !== 'insufficient' && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 2,
                  fontWeight: 700,
                  color:
                    efficiency.trend === 'improving'
                      ? 'var(--fs-accent-text)'
                      : efficiency.trend === 'declining'
                        ? 'var(--fs-warn)'
                        : 'var(--fs-muted)',
                }}
              >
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
        <div
          role="group"
          aria-label="סינון ריצות לפי סוג"
          style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
        >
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
                className="focus-ring active:scale-[0.97] motion-reduce:active:scale-100"
                style={{
                  minHeight: 44,
                  paddingInline: 14,
                  borderRadius: 'var(--radius-full)',
                  border: active ? 'none' : '1px solid var(--color-border)',
                  background: active ? 'var(--nav-pill-bg)' : 'var(--fs-surface-2)',
                  color: active ? 'var(--nav-pill-text)' : 'var(--fs-muted)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {filtered.length >= 2 && sel ? (
        <>
          <p
            aria-live="polite"
            style={{
              margin: 0,
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              color: 'var(--fs-ink)',
            }}
          >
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
              <span style={{ color: 'var(--fs-muted)' }}> · {RUN_TYPE_LABELS[sel.runType]}</span>
            )}
          </p>
          <div ref={plotRef} style={{ position: 'relative', height: H }}>
            <svg
              viewBox={`0 0 ${viewWidth} ${H}`}
              width="100%"
              height={H}
              style={{ position: 'absolute', inset: 0, direction: 'ltr', overflow: 'visible' }}
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--fs-accent)" stopOpacity={0.24} />
                  <stop offset="100%" stopColor="var(--fs-accent-2)" stopOpacity={0} />
                </linearGradient>
              </defs>
              {[0.25, 0.5, 0.75].map((lvl) => {
                const gy = PAD + lvl * (H - 2 * PAD);
                return (
                  <line
                    key={lvl}
                    x1={PAD}
                    x2={viewWidth - PAD}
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
                x1={PAD}
                x2={viewWidth - PAD}
                y1={H - PAD}
                y2={H - PAD}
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
                  y1={PAD}
                  y2={H - PAD}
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
            <div style={{ position: 'absolute', inset: 0, display: 'flex', direction: 'ltr' }}>
              {filtered.map((p, i) => (
                <button
                  key={pointKey(p, i)}
                  type="button"
                  className="focus-ring"
                  aria-label={`${formatHebrewDate(p.date)}: קצב ${formatPace(p.secPerKm)} דקות לקילומטר, ${formatKm(p.distanceKm)} ${UNIT_KM}`}
                  aria-pressed={i === selected}
                  onClick={() => setSelectedKey(pointKey(p, i))}
                  style={{
                    flex: 1,
                    border: 0,
                    padding: 0,
                    background: 'transparent',
                    cursor: 'pointer',
                  }}
                />
              ))}
            </div>
          </div>
          <div
            aria-hidden="true"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              color: 'var(--fs-muted)',
            }}
          >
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
        <p
          style={{
            margin: 0,
            padding: '16px 0',
            textAlign: 'center',
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            color: 'var(--fs-muted)',
          }}
        >
          אין מספיק ריצות בקטגוריה הזו — בחרו ״הכל״ או סמנו סוג ריצה באימונים.
        </p>
      )}
    </figure>
  );
});
