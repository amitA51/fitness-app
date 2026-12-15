// ============================================================================
// ChartSummary — summary-first lead-in above a trend chart.
// ============================================================================

import type { ReactNode } from 'react';
import type { Zone } from '../../../utils/zoneColor';

function zoneTextColor(zone: Zone): string {
  if (zone === 'good') return 'var(--fs-accent-text)';
  if (zone === 'attention') return 'var(--atmo-strength-text)';
  return 'var(--fs-ink)';
}

interface ChartSummaryProps {
  /** Short editorial label, e.g. "מגמת נפח · 14 אימונים". */
  kicker: string;
  /** The takeaway sentence — may embed <ChartSummaryNumber> for the figure. */
  children: ReactNode;
}

export function ChartSummary({ kicker, children }: ChartSummaryProps) {
  return (
    <div className="mb-2">
      <span className="block text-xs font-bold text-[var(--fs-muted)] mb-1">{kicker}</span>
      <p className="m-0 text-[13.5px] leading-normal text-[var(--fs-ink)]">{children}</p>
    </div>
  );
}

/** The single tinted, LTR number inside a ChartSummary sentence. */
export function ChartSummaryNumber({ value, zone = 'neutral' }: { value: ReactNode; zone?: Zone }) {
  return (
    <span className="kinetic-number font-bold" dir="ltr" style={{ color: zoneTextColor(zone) }}>
      {value}
    </span>
  );
}
