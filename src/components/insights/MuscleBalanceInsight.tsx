// ============================================================================
// MuscleBalanceInsight — surfaces the most under-trained muscle group.
// ============================================================================
// Wires `calculateMuscleBalance` into an actionable Progress card: it names the
// muscle group receiving the smallest share of recent training volume and
// nudges the user to balance it. Self-hides until there is enough data.

import { Scale } from 'lucide-react';
import { memo, useMemo } from 'react';
import { translateMuscle } from '../../constants/muscleNames';
import { calculateMuscleBalance } from '../../services/analyticsService';
import type { WorkoutSession } from '../../types';
import { Card } from '../ui/Card';
import './insights.css';

export interface MuscleBalanceInsightProps {
  /** Source sessions; filtered to completed internally. */
  sessions: WorkoutSession[];
}

// calculateMuscleBalance splits the window into two halves for trend math, so it
// needs a handful of completed sessions before its "weak" flag means anything.
const MIN_COMPLETED_SESSIONS = 6;
const ANALYSIS_WEEKS = 12;

export const MuscleBalanceInsight = memo(function MuscleBalanceInsight({
  sessions,
}: MuscleBalanceInsightProps) {
  const weakest = useMemo(() => {
    let completedCount = 0;
    for (const s of sessions) {
      if (s.status === 'completed') completedCount += 1;
    }
    if (completedCount < MIN_COMPLETED_SESSIONS) return null;

    const balance = calculateMuscleBalance(sessions, ANALYSIS_WEEKS);
    let lowest: (typeof balance)[number] | null = null;
    for (const m of balance) {
      if (m.isWeak && m.percentage > 0 && (!lowest || m.percentage < lowest.percentage)) {
        lowest = m;
      }
    }
    return lowest;
  }, [sessions]);

  if (!weakest) return null;

  const muscleHe = translateMuscle(weakest.muscle);

  return (
    <Card
      variant="elevated"
      asymmetric
      noPadding
      className="magnetic-card glass-surface fs-accent-rail ins-card"
    >
      <div aria-hidden="true" className="ins-rail ins-rail--warn" />

      <div className="ins-header-row">
        <div className="ins-title-group">
          <Scale size={16} className="ins-icon-accent" aria-hidden="true" />
          <span className="ins-title">איזון שרירים</span>
        </div>
        <span
          className="kinetic-number ins-metric-hero ins-zone-text"
          data-zone="attention"
          dir="ltr"
        >
          {weakest.percentage}%
        </span>
      </div>

      {/* Colon phrasing keeps the copy gender-safe across muscle names
          (e.g. חזה vs רגליים) — no verb to agree with the muscle noun. */}
      <p className="muscle-balance__lead">
        <strong className="muscle-balance__strong">{muscleHe}</strong>: הנתח הקטן ביותר מנפח האימון
        בשבועות האחרונים.
      </p>
      <p className="muscle-balance__nudge">
        שווה להוסיף ל{muscleHe} עוד סט או תרגיל כדי לאזן את האימון.
      </p>
    </Card>
  );
});

export default MuscleBalanceInsight;
