// RepTimeline — one chip per counted rep (number, how long it took, the fault
// if any), an optional movement trace for analysed clips, and a one-line tempo
// read-out. Tapping a chip seeks the clip to that rep. The per-rep replay and
// timing idea comes from KineticAI (github.com/omkute101/KineticAI) — the idea
// only; the code is ours.
import { AlertTriangle, Check } from 'lucide-react';
import { memo, useMemo } from 'react';
import { tempoInsight } from '../../services/formCheck/report';
import { RULE } from '../../services/formCheck/rules';
import type { RecordedRep } from '../../services/formCheck/session';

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
      lo = Math.min(lo, p.v);
      hi = Math.max(hi, p.v);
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
  // Time runs left → right even in RTL, like every chart in the app.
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
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {trace && duration ? (
          <Trace trace={trace} duration={duration} reps={reps} selected={selected} />
        ) : null}
        <ol
          aria-label="החזרות בסט"
          style={{
            display: 'flex',
            gap: 6,
            overflowX: 'auto',
            margin: 0,
            padding: '2px 0 4px',
            listStyle: 'none',
            scrollbarWidth: 'none',
          }}
        >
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
                <span dir="ltr" className="kinetic-number" style={{ fontSize: 11, opacity: 0.8 }}>
                  {r.durationS.toFixed(1)}″
                </span>
                <span style={{ fontSize: 11, whiteSpace: 'nowrap' }}>
                  {slowest && !fault ? 'הכי איטית' : label}
                </span>
              </>
            );
            const style = {
              display: 'flex',
              flexDirection: 'column' as const,
              alignItems: 'center',
              gap: 2,
              minWidth: 64,
              minHeight: 44,
              padding: '6px 8px',
              borderRadius: 'var(--radius-lg)',
              color: 'var(--color-ink-on-dark)',
              background: isSel ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.08)',
              border: `1px solid ${fault ? 'color-mix(in srgb, var(--fs-warn) 55%, transparent)' : 'rgba(255,255,255,0.12)'}`,
            };
            return (
              <li key={r.n}>
                {onSelect ? (
                  <button
                    type="button"
                    onClick={() => onSelect(r)}
                    aria-pressed={isSel}
                    aria-label={`חזרה ${r.n}, ${r.durationS.toFixed(1)} שניות, ${label}`}
                    className="active:scale-[0.98] transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                    style={style}
                  >
                    {content}
                  </button>
                ) : (
                  <div style={style}>{content}</div>
                )}
              </li>
            );
          })}
        </ol>
        {tempo && (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--color-ink-on-dark)', opacity: 0.85 }}>
            {tempo.note}
          </p>
        )}
      </div>
    );
  }
);

RepTimeline.displayName = 'RepTimeline';
