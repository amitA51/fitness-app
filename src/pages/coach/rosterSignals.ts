// ============================================================================
// COACH PLATFORM — roster triage signals hook & pure helpers
// ============================================================================

import { useEffect, useState } from 'react';
import { getRecentCheckInFlags } from '../../services/coach/checkInService';
import { getScheduledTodayByClient } from '../../services/coach/coachAnalytics';
import { getUnreadCountByClient } from '../../services/coach/messageService';
import type { TodayScheduleCount } from '../../services/coach/scheduleService';

/** Command-center signals fetched once the roster resolves (best-effort). */
export interface RosterSignals {
  unreadByClient: Record<string, number>;
  recentCheckIns: Set<string>;
  /** Client IDs whose latest recent check-in reported low energy (<= 2) or mood (<= 2). */
  lowReadinessIds: Set<string>;
  scheduledToday: Record<string, TodayScheduleCount>;
}

export const EMPTY_SIGNALS: RosterSignals = {
  unreadByClient: {},
  recentCheckIns: new Set(),
  lowReadinessIds: new Set(),
  scheduledToday: {},
};

/**
 * Planned workouts of the last 7 days that did not happen — the "who missed
 * this week" signal. Warn tone (not error): it asks for a check-in, it is not
 * a failure state. Hebrew agrees with the count; the number stays LTR.
 */
export function missedLabel(count: number): string {
  return count === 1 ? 'אימון מתוכנן אחד לא בוצע' : `${count} אימונים מתוכננים לא בוצעו`;
}

/**
 * Fetch the roster signals for a set of client ids. Best-effort — each source
 * degrades to empty on failure without breaking the page. One batched query
 * per source (no N+1). `signalsLoading` is true while in flight so callers can
 * render placeholders instead of flashing hard zeros.
 */
export function useRosterSignals(clientIds: string[]): {
  signals: RosterSignals;
  signalsLoading: boolean;
} {
  // Stable join key — the effect derives the ids back from it so it never
  // closes over a separately-memoized array.
  const clientIdsKey = clientIds.join(',');
  const [resolved, setResolved] = useState<{ key: string; signals: RosterSignals }>({
    key: '',
    signals: EMPTY_SIGNALS,
  });

  useEffect(() => {
    if (!clientIdsKey) return;
    const ids = clientIdsKey.split(',');
    let cancelled = false;

    void Promise.allSettled([
      getUnreadCountByClient(),
      getRecentCheckInFlags(ids),
      getScheduledTodayByClient(ids),
    ]).then(([unreadRes, checkInRes, scheduleRes]) => {
      if (cancelled) return;
      const checkIns = checkInRes.status === 'fulfilled' ? checkInRes.value : new Set<string>();
      const lowReadinessIds =
        checkIns && 'lowReadinessIds' in checkIns && checkIns.lowReadinessIds instanceof Set
          ? checkIns.lowReadinessIds
          : new Set<string>();
      setResolved({
        key: clientIdsKey,
        signals: {
          unreadByClient: unreadRes.status === 'fulfilled' ? unreadRes.value : {},
          recentCheckIns: checkIns,
          lowReadinessIds,
          scheduledToday: scheduleRes.status === 'fulfilled' ? scheduleRes.value : {},
        },
      });
    });

    return () => {
      cancelled = true;
    };
  }, [clientIdsKey]);

  if (!clientIdsKey) {
    return { signals: EMPTY_SIGNALS, signalsLoading: false };
  }

  return {
    signals: resolved.key === clientIdsKey ? resolved.signals : EMPTY_SIGNALS,
    signalsLoading: resolved.key !== clientIdsKey,
  };
}
