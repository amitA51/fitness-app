import type { CardioSplit } from '../../../types';
import { UNIT_M, formatClock, formatPace } from '../../../utils/cardio/format';

interface CardioSplitsTableProps {
  splits: readonly CardioSplit[];
}

export function CardioSplitsTable({ splits }: CardioSplitsTableProps) {
  const valid: { split: CardioSplit; pace: number }[] = [];
  let fastest = Number.POSITIVE_INFINITY;
  let slowest = Number.NEGATIVE_INFINITY;

  for (const s of splits) {
    if (s.distanceKm <= 0) continue;
    const pace = s.seconds / s.distanceKm;
    valid.push({ split: s, pace });
    if (pace < fastest) fastest = pace;
    if (pace > slowest) slowest = pace;
  }

  if (valid.length === 0) return null;
  const range = slowest - fastest || 1;

  let cumulativeSec = 0;
  const rows = valid.map(({ split, pace }, idx) => {
    cumulativeSec += split.seconds;
    const width = 35 + 65 * ((slowest - pace) / range);
    return {
      key: `${split.index}-${idx}`,
      split,
      pace,
      width,
      cumulativeSec,
      isFastest: pace === fastest && valid.length > 1,
    };
  });

  return (
    <section aria-labelledby="cardio-splits-title" className="cardio-surface-card space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 id="cardio-splits-title" className="cardio-section-title m-0">
          קילומטרים
        </h2>
        {valid.length > 1 && (
          <span className="cardio-accent-pill">
            המהיר ביותר:{' '}
            <span dir="ltr" className="kinetic-number tabular-nums font-bold">
              {formatPace(fastest)}
            </span>
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table dir="rtl" className="w-full border-collapse">
          <caption className="sr-only">פירוט קצב וזמן מצטבר לפי קילומטר</caption>
          <thead>
            <tr className="cardio-splits-head-row">
              <th scope="col" className="text-start pb-2 pe-2 font-semibold w-[58px]">
                ק״מ
              </th>
              <th scope="col" className="text-start pb-2 px-2 font-semibold">
                יחס קצב
              </th>
              <th scope="col" className="text-end pb-2 ps-2 font-semibold w-[64px]">
                קצב
              </th>
              <th scope="col" className="text-end pb-2 ps-2 font-semibold w-[68px]">
                מצטבר
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, split, pace, width, cumulativeSec: cumSec, isFastest }, rowIdx) => (
              <tr
                key={key}
                data-best={isFastest ? 'true' : undefined}
                className="cardio-splits-data-row"
                data-first={rowIdx === 0 ? 'true' : undefined}
              >
                <td className="py-2.5 pe-2 ps-1 text-start whitespace-nowrap font-semibold">
                  {split.distanceKm < 1 ? (
                    <>
                      <span dir="ltr" className="kinetic-number tabular-nums">
                        {Math.round(split.distanceKm * 1000)}
                      </span>{' '}
                      {UNIT_M}
                    </>
                  ) : (
                    <span dir="ltr" className="kinetic-number tabular-nums">
                      {split.index}
                    </span>
                  )}
                </td>
                <td className="p-2 align-middle">
                  <span className="cardio-split-bar block w-full" aria-hidden="true">
                    <span
                      style={{
                        transform: `scaleX(${(width / 100).toFixed(3)})`,
                        background: isFastest ? 'var(--fs-accent)' : 'var(--fs-accent-2)',
                      }}
                    />
                  </span>
                  <span className="sr-only">יחס קצב {Math.round(width)}%</span>
                </td>
                <td className="py-2.5 ps-2 text-end whitespace-nowrap">
                  <span
                    dir="ltr"
                    className="kinetic-number tabular-nums"
                    style={{
                      fontWeight: isFastest ? 700 : 600,
                      color: isFastest ? 'var(--fs-accent-text)' : 'var(--fs-ink)',
                    }}
                  >
                    {formatPace(pace)}
                  </span>
                  {isFastest && <span className="sr-only"> (הקילומטר המהיר ביותר)</span>}
                </td>
                <td className="py-2.5 ps-2 pe-1 text-end whitespace-nowrap">
                  <span
                    dir="ltr"
                    className="kinetic-number tabular-nums text-[13px]"
                    style={{ color: 'var(--fs-muted)' }}
                  >
                    {formatClock(cumSec)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
