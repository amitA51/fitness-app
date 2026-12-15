// RepTimeline — one chip per counted rep (number, duration/tempo split, fault),
// an optional movement trace for analysed clips, and a concise RIR/tempo readout.
import { AlertTriangle, Check } from 'lucide-react';
import { memo, useMemo } from 'react';
import { tempoInsight } from '../../services/formCheck/report';
import { RULE } from '../../services/formCheck/rules';
import type { RecordedRep } from '../../services/formCheck/session';
import './formCheck.css';

interface RepTimelineProps {
  reps: readonly RecordedRep[];
  selected?: number | null;
  onSelect?: (rep: RecordedRep) => void;
  /** The counted signal over time (video analysis only). */
  trace?: readonly { t: number; v: number }[];
  /** Clip length in seconds, for the trace's x axis. */
  duration?: number;
}

const TRACE_H = 56;
const TRACE_POINTS = 240;

function Trace({
  trace,
  duration,
  reps,
  selected,
}: {
  trace: readonly { t: number; v: number }[];
  duration: number;
  reps: readonly RecordedRep[];
  selected?: number | null;
}) {
  const path = useMemo(() => {
    if (trace.length < 2 || duration <= 0) return '';
    const step = Math.max(1, Math.floor(trace.length / TRACE_POINTS));
    const pts = trace.filter((_, i) => i % step === 0);
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const p of pts) {
      if (p.v < lo) lo = p.v;
      if (p.v > hi) hi = p.v;
    }
    const span = hi - lo || 1;
    return pts
      .map((p, i) => {
        const x = (p.t / duration) * 100;
        const y = TRACE_H - 4 - ((p.v - lo) / span) * (TRACE_H - 8);
        return `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [trace, duration]);

  if (!path) return null;
  return (
    <div dir="ltr">
      <svg
        viewBox={`0 0 100 ${TRACE_H}`}
        preserveAspectRatio="none"
        width="100%"
        height={TRACE_H}
        role="img"
        aria-label="גרף התנועה לאורך הסרטון — כל שיא הוא חזרה"
        style={{ display: 'block' }}
      >
        {reps.map((r) => (
          <line
            key={r.n}
            x1={(r.at / duration) * 100}
            x2={(r.at / duration) * 100}
            y1={0}
            y2={TRACE_H}
            stroke={r.faults.length ? 'var(--fs-warn)' : 'var(--fs-accent)'}
            strokeWidth={selected === r.n ? 0.8 : 0.35}
            vectorEffect="non-scaling-stroke"
            opacity={selected == null || selected === r.n ? 0.9 : 0.35}
          />
        ))}
        <path
          d={path}
          fill="none"
          stroke="var(--color-ink-on-dark)"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export const RepTimeline = memo<RepTimelineProps>(
  ({ reps, selected, onSelect, trace, duration }) => {
    const tempo = useMemo(() => tempoInsight(reps), [reps]);
    if (!reps.length) return null;

    const rirZoneCls =
      tempo?.rirZone === 'near-failure'
        ? 'fc-rir-pill--near-failure'
        : tempo?.rirZone === 'reserve'
          ? 'fc-rir-pill--reserve'
          : '';

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {trace && duration ? (
          <Trace trace={trace} duration={duration} reps={reps} selected={selected} />
        ) : null}
        <ol aria-label="החזרות בסט" className="fc-rep-list scroll-fade-end">
          {reps.map((r) => {
            const fault = r.faults[0];
            const label = fault
              ? RULE[fault].short
              : !r.judged
                ? 'נספרה'
                : r.unclear
                  ? 'לא נראה טוב'
                  : 'טובה';
            const isSel = selected === r.n;
            const slowest = tempo && tempo.slowest.n === r.n && reps.length >= 3;
            const eccMs = r.eccentricMs;
            const conMs = r.concentricMs;
            const hasSplit =
              typeof eccMs === 'number' && typeof conMs === 'number' && (eccMs > 0 || conMs > 0);
            const eccS = hasSplit ? (eccMs / 1000).toFixed(1) : null;
            const conS = hasSplit ? (conMs / 1000).toFixed(1) : null;

            const content = (
              <>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  {fault ? (
                    <AlertTriangle
                      size={12}
                      strokeWidth={2.5}
                      aria-hidden
                      style={{ color: 'var(--fs-warn)' }}
                    />
                  ) : (
                    <Check
                      size={12}
                      strokeWidth={3}
                      aria-hidden
                      style={{ color: 'var(--fs-accent)' }}
                    />
                  )}
                  <span
                    className="kinetic-number"
                    dir="ltr"
                    style={{ fontWeight: 700, fontSize: 15 }}
                  >
                    {r.n}
                  </span>
                </span>
                {hasSplit ? (
                  <span dir="ltr" className="kinetic-number fc-rep-split">
                    {eccS}↓ · {conS}↑
                  </span>
                ) : (
                  <span dir="ltr" className="kinetic-number fc-rep-duration">
                    {r.durationS.toFixed(1)}″
                  </span>
                )}
                <span className="fc-rep-label">{slowest && !fault ? 'הכי איטית' : label}</span>
              </>
            );

            const chipCls = [
              'fc-rep-chip',
              hasSplit ? 'fc-rep-chip--split' : '',
              fault ? 'fc-rep-chip--fault' : '',
              isSel ? 'fc-rep-chip--selected' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <li key={r.n}>
                {onSelect ? (
                  <button
                    type="button"
                    onClick={() => onSelect(r)}
                    aria-pressed={isSel}
                    aria-label={
                      hasSplit
                        ? `חזרה ${r.n}, ירידה ${eccS} שניות ועלייה ${conS} שניות, ${label}`
                        : `חזרה ${r.n}, ${r.durationS.toFixed(1)} שניות, ${label}`
                    }
                    className={`fc-btn-press ${chipCls}`}
                  >
                    {content}
                  </button>
                ) : (
                  <div className={chipCls}>{content}</div>
                )}
              </li>
            );
          })}
        </ol>

        {tempo && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {tempo.rirEstimateHe && (
              <span className={`fc-rir-pill ${rirZoneCls}`.trim()}>
                <span>{tempo.rirEstimateHe}</span>
                {tempo.velocityLossPct != null && tempo.velocityLossPct > 0 && (
                  <span dir="ltr" className="kinetic-number" style={{ opacity: 0.88 }}>
                    −{tempo.velocityLossPct}%
                  </span>
                )}
              </span>
            )}
            <p
              style={{
                margin: 0,
                fontSize: 13,
                color: 'var(--color-ink-on-dark)',
                opacity: 0.86,
              }}
            >
              {tempo.note}
            </p>
          </div>
        )}
      </div>
    );
  }
);

RepTimeline.displayName = 'RepTimeline';
