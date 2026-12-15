// ============================================================================
// COACH HOME — AttentionRow paired with optional live RowSignalChips
// ============================================================================

import type { RosterEntry } from '../../services/coach/coachAnalytics';
import type { TodayScheduleCount } from '../../services/coach/scheduleService';
import { AttentionRow, RowSignalChips } from './rosterPrimitives';

export function AttentionRowWithSignals({
  row,
  unread,
  hasRecentCheckIn,
  lowReadiness = false,
  highFatigue = false,
  today,
  signalsLoading,
  onOpenClient,
  onMessage,
}: {
  row: RosterEntry;
  unread: number;
  hasRecentCheckIn: boolean;
  lowReadiness?: boolean;
  highFatigue?: boolean;
  today?: TodayScheduleCount;
  signalsLoading: boolean;
  onOpenClient: () => void;
  onMessage: () => void;
}) {
  return (
    <div>
      {!signalsLoading && (
        <RowSignalChips
          unread={unread}
          hasRecentCheckIn={hasRecentCheckIn}
          lowReadiness={lowReadiness}
          highFatigue={highFatigue}
          today={today}
        />
      )}
      <AttentionRow
        row={row}
        standing={row.standing}
        onOpenClient={onOpenClient}
        onMessage={onMessage}
      />
    </div>
  );
}
