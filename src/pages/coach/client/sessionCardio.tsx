// ============================================================================
// COACH — cardio display components for coach screens
// ============================================================================

import { CardioEffortLine } from '../../../components/cardio/CardioEffortLine';
import type { CardioPeriodTotal } from '../../../services/coach/coachAnalytics';
import { cardioTotalParts } from './reportMetrics';
import type { CardioPiece } from './sessionCardioUtils';

/** "הליכון 10:00 · 1.5 ק״מ" pieces, joined with a middle dot. */
export function SessionCardioLine({
  pieces,
  leadingDot = false,
}: {
  pieces: readonly CardioPiece[];
  /** Prefix a " · " (the line continues a meta string). */
  leadingDot?: boolean;
}) {
  return (
    <>
      {pieces.map((p, i) => (
        <span key={p.key}>
          {(leadingDot || i > 0) && ' · '}
          {p.label && `${p.label} `}
          <CardioEffortLine effort={p.effort} withPace={p.withPace} />
        </span>
      ))}
    </>
  );
}

/** Period cardio per discipline: "ריצה: 18.4 ק״מ ב־3 ריצות · 1:42:10". */
export function CardioTotals({ totals }: { totals: readonly CardioPeriodTotal[] }) {
  if (totals.length === 0) return null;
  return (
    <ul className="list-none m-0 p-0">
      {totals.map((t) => {
        const p = cardioTotalParts(t);
        return (
          <li key={t.discipline} className="py-1 font-body text-sm text-[var(--fs-ink)]">
            <span className="font-semibold">{p.label}:</span>{' '}
            {p.distance ? (
              <>
                <span dir="ltr" className="kinetic-number tabular-nums">
                  {p.distance.value}
                </span>{' '}
                {p.distance.unit} {p.countText}
                {p.clock && (
                  <>
                    {' · '}
                    <span dir="ltr" className="kinetic-number tabular-nums">
                      {p.clock}
                    </span>
                  </>
                )}
              </>
            ) : (
              <>
                <span dir="ltr" className="kinetic-number tabular-nums">
                  {p.clock}
                </span>{' '}
                {p.countText}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
