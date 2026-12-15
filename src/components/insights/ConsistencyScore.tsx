// ============================================================================
// ConsistencyScore — 4-week workout consistency view.
// ============================================================================
// Shows the overall 4-week consistency percentage, a per-week bar visualization,
// and the total session count. Built on the canonical `Card`, token colors only,
// RTL-correct via logical properties.

import { memo, useMemo } from 'react';
import type { WorkoutSession } from '../../types';
import { pctToZone } from '../../utils/zoneColor';
import { Card } from '../ui/Card';
import './insights.css';

export interface ConsistencyScoreProps {
  /** Source sessions; filtered to completed internally. */
  sessions: WorkoutSession[];
}

const WEEK_MS = 7 * 86400000;

const WEEK_SLOT_META = [
  { id: 'week-3-ago', label: 'לפני 3 שבועות' },
  { id: 'week-2-ago', label: 'לפני 2 שבועות' },
  { id: 'last-week', label: 'שבוע שעבר' },
  { id: 'this-week', label: 'השבוע' },
] as const;

interface WeekSlot {
  id: string;
  label: string;
  count: number;
}

interface ConsistencyData {
  /** Number of the last 4 weeks with at least one session. */
  weeksActive: number;
  /** Total completed sessions across the last 4 weeks. */
  totalSessions: number;
  /** weeksActive / 4 as a rounded percentage. */
  consistencyPct: number;
  /** Ordered oldest -> current week slots. */
  weekSlots: WeekSlot[];
}

const computeConsistency = (sessions: WorkoutSession[]): ConsistencyData => {
  const now = Date.now();
  const counts = [0, 0, 0, 0];

  for (const s of sessions) {
    if (s.status !== 'completed') continue;
    const diffWeeks = Math.floor((now - new Date(s.startTime).getTime()) / WEEK_MS);
    const idx = 3 - diffWeeks;
    if (idx >= 0 && idx < 4) {
      counts[idx] = (counts[idx] ?? 0) + 1;
    }
  }

  let weeksActive = 0;
  let totalSessions = 0;
  const weekSlots: WeekSlot[] = WEEK_SLOT_META.map((meta, idx) => {
    const count = counts[idx] ?? 0;
    if (count > 0) weeksActive += 1;
    totalSessions += count;
    return { id: meta.id, label: meta.label, count };
  });

  const consistencyPct = Math.round((weeksActive / 4) * 100);

  return { weeksActive, totalSessions, consistencyPct, weekSlots };
};

export const ConsistencyScore = memo(function ConsistencyScore({
  sessions,
}: ConsistencyScoreProps) {
  const data = useMemo(() => computeConsistency(sessions), [sessions]);

  if (data.totalSessions === 0) return null;

  const zone = pctToZone(data.consistencyPct);

  return (
    <Card
      variant="elevated"
      asymmetric
      noPadding
      className="magnetic-card glass-surface fs-accent-rail ins-card"
    >
      <div aria-hidden="true" className="ins-rail ins-rail--accent" />

      {/* Top row: consistency percentage + label */}
      <div className="ins-header-row">
        <span className="ins-title">עקביות 4 שבועות</span>
        <span className="kinetic-number ins-metric-hero ins-zone-text" data-zone={zone} dir="ltr">
          {data.consistencyPct}%
        </span>
      </div>

      {/* 4-week bar visualization */}
      <div className="consistency__grid">
        {data.weekSlots.map((slot) => (
          <div key={slot.id} className="consistency__slot">
            <div className="consistency__bar" data-active={slot.count > 0 ? 'true' : undefined}>
              <span dir="ltr" className="kinetic-number consistency__count">
                {slot.count}
              </span>
            </div>
            <span className="consistency__label">{slot.label}</span>
          </div>
        ))}
      </div>

      {/* Bottom row: total sessions label */}
      <div className="consistency__footer">
        <span className="consistency__footer-label">סה״כ אימונים (4 שבועות)</span>
        <span dir="ltr" className="kinetic-number consistency__footer-value">
          {data.totalSessions}
        </span>
      </div>
    </Card>
  );
});

export default ConsistencyScore;
