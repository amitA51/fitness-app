// The kilometres of one effort as bars: faster = longer, the fastest in mint.

import type { CardioSplit } from '../../../types';
import { formatPace } from '../../../utils/cardio/format';

interface SplitListProps {
  splits: readonly CardioSplit[];
}

export function SplitList({ splits }: SplitListProps) {
  const rows: { key: string; split: CardioSplit; pace: number }[] = [];
  const seen = new Map<string, number>();
  let fastest = Number.POSITIVE_INFINITY;
  let slowest = Number.NEGATIVE_INFINITY;

  for (const s of splits) {
    if (s.distanceKm <= 0) continue;
    const pace = s.seconds / s.distanceKm;
    const base = `${s.index}-${s.distanceKm}-${s.seconds}`;
    const occ = (seen.get(base) ?? 0) + 1;
    seen.set(base, occ);
    rows.push({ key: `${base}#${occ}`, split: s, pace });
    if (pace < fastest) fastest = pace;
    if (pace > slowest) slowest = pace;
  }

  if (rows.length === 0) return null;
  // Faster = longer bar; the slowest still shows a sliver.
  const range = slowest - fastest || 1;

  return (
    <div className="grid gap-1">
      {rows.map(({ key, split: s, pace }) => {
        const width = 35 + 65 * ((slowest - pace) / range);
        return (
          <div
            key={key}
            className="cardio-split-row"
            data-best={pace === fastest && rows.length > 1 ? 'true' : undefined}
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
                }}
              />
            </span>
            <span className="kinetic-number tabular-nums justify-self-end" dir="ltr">
              {formatPace(pace)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
