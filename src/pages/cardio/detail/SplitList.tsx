// The kilometres of one effort as bars: faster = longer, the fastest in mint.

import type { CardioSplit } from '../../../types';
import { formatPace } from '../../../utils/cardio';

interface SplitListProps {
  splits: readonly CardioSplit[];
}

export function SplitList({ splits }: SplitListProps) {
  const perKm = splits.filter((s) => s.distanceKm > 0).map((s) => s.seconds / s.distanceKm);
  if (perKm.length === 0) return null;
  const fastest = Math.min(...perKm);
  const slowest = Math.max(...perKm);
  // Faster = longer bar; the slowest still shows a sliver.
  const range = slowest - fastest || 1;

  const seen = new Map<string, number>();

  return (
    <div style={{ display: 'grid', gap: 4 }}>
      {splits.map((s) => {
        if (s.distanceKm <= 0) return null;
        const base = `${s.index}-${s.distanceKm}-${s.seconds}`;
        const occ = (seen.get(base) ?? 0) + 1;
        seen.set(base, occ);
        const rowKey = `${base}#${occ}`;
        const pace = s.seconds / s.distanceKm;
        const width = 35 + 65 * ((slowest - pace) / range);
        return (
          <div
            key={rowKey}
            className="cardio-split-row"
            data-best={pace === fastest && perKm.length > 1 ? 'true' : undefined}
          >
            <span>
              {s.distanceKm < 1 ? (
                <>
                  <span dir="ltr" className="kinetic-number tabular-nums">
                    {Math.round(s.distanceKm * 1000)}
                  </span>{' '}
                  מ׳
                </>
              ) : (
                <>
                  ק״מ{' '}
                  <span dir="ltr" className="kinetic-number tabular-nums">
                    {s.index}
                  </span>
                </>
              )}
            </span>
            <span className="cardio-split-bar" aria-hidden="true">
              <span
                style={{
                  transform: `scaleX(${(width / 100).toFixed(3)})`,
                  transformOrigin: 'var(--progress-fill-origin-inline-start)',
                }}
              />
            </span>
            <span className="kinetic-number tabular-nums" dir="ltr" style={{ justifySelf: 'end' }}>
              {formatPace(pace)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
