// ============================================================================
// VerdictLine (C3) — turns data into a stated takeaway ("so what").
// ============================================================================
// A kicker + a plain-Hebrew sentence whose driving number is rendered inline as
// a tinted .kinetic-number. Tone is carried ONLY by the number's AA-safe zone
// color (good / neutral / attention) — never lime (PR-celebration only).

import type { ReactNode } from 'react';
import type { Zone } from '../../utils/zoneColor';
import './insights.css';

interface VerdictLineProps {
  /** Short kicker label, e.g. "סיכום השבוע". */
  kicker: string;
  /** The verdict sentence — compose with <VerdictNumber> for the driving figure. */
  children: ReactNode;
  className?: string;
}

export function VerdictLine({ kicker, children, className }: VerdictLineProps) {
  return (
    <div className={className}>
      <span className="verdict-line__kicker">{kicker}</span>
      <p className="verdict-line__body">{children}</p>
    </div>
  );
}

interface VerdictNumberProps {
  value: ReactNode;
  zone?: Zone;
}

/** The single tinted, LTR number inside a VerdictLine sentence. */
export function VerdictNumber({ value, zone = 'good' }: VerdictNumberProps) {
  return (
    <span className="kinetic-number verdict-line__number ins-zone-text" data-zone={zone} dir="ltr">
      {value}
    </span>
  );
}
