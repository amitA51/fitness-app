// ============================================================================
// WorkoutHistory — the ONE unified workout-history surface for SparkOS.
// ============================================================================
//   mode="compact" -> dashboard widget: N most-recent, expandable rows, show-all link.
//   mode="full"    -> progress surface: search, summary stats, month-grouped, virtualized.

import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { WorkoutSession } from '../../../types';
import { isCardioSession } from '../../../utils/cardio/session';
import { Card } from '../../ui/Card';
import { SkeletonBox } from '../../ui/SkeletonLoader';
import { HistoryEmptyState } from './HistoryEmptyState';
import { HistoryMonthHeader } from './HistoryMonthHeader';
import { HistorySessionRow } from './HistorySessionRow';
import { HistorySummaryHeader } from './HistorySummaryHeader';
import { HistoryVirtualizedList } from './HistoryVirtualizedList';
import {
  DEFAULT_COMPACT_LIMIT,
  type HistoryTypeFilter,
  VIRTUALIZE_THRESHOLD,
  buildMonthItems,
  computeStats,
  matchesQuery,
  selectCompleted,
} from './workoutHistoryHelpers';

export type WorkoutHistoryMode = 'compact' | 'full';

export interface WorkoutHistoryProps {
  /** Source sessions. Filtered to completed + sorted newest-first internally. */
  sessions: WorkoutSession[];
  /** `compact` for the dashboard widget, `full` for the progress surface. */
  mode: WorkoutHistoryMode;
  /** Max rows in compact mode before the "show all" affordance. Default 5. */
  limit?: number;
  /**
   * Optional handler for "full details" of a session. When omitted, the row
   * navigates to `/detail/:id`.
   */
  onSelectSession?: (session: WorkoutSession) => void;
  /** Render loading skeletons instead of content. */
  isLoading?: boolean;
}

const SKELETON_KEYS = ['sk-1', 'sk-2', 'sk-3', 'sk-4', 'sk-5'] as const;

export const WorkoutHistory = memo(function WorkoutHistory({
  sessions,
  mode,
  limit = DEFAULT_COMPACT_LIMIT,
  onSelectSession,
  isLoading = false,
}: WorkoutHistoryProps) {
  const navigate = useNavigate();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<HistoryTypeFilter>('all');

  const completed = useMemo(() => selectCompleted(sessions), [sessions]);
  const deferredSearchQuery = useDeferredValue(searchQuery);

  const stats = useMemo(
    () => (mode === 'full' ? computeStats(completed) : null),
    [mode, completed]
  );

  const filtered = useMemo(() => {
    if (mode !== 'full') return [];
    const normalizedQuery = deferredSearchQuery.trim().toLowerCase();
    return completed.filter((s) => {
      if (typeFilter === 'cardio' && !isCardioSession(s)) return false;
      if (typeFilter === 'strength' && isCardioSession(s)) return false;
      if (normalizedQuery && !matchesQuery(s, normalizedQuery)) return false;
      return true;
    });
  }, [mode, completed, typeFilter, deferredSearchQuery]);

  const monthItems = useMemo(
    () => (mode === 'full' ? buildMonthItems(filtered) : []),
    [mode, filtered]
  );

  const onToggle = useCallback((id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  }, []);

  const onDetails = useCallback(
    (session: WorkoutSession) => {
      if (onSelectSession) onSelectSession(session);
      else navigate(`/detail/${session.id}`);
    },
    [onSelectSession, navigate]
  );

  if (isLoading && completed.length === 0) {
    const skeletonRows = SKELETON_KEYS.slice(0, mode === 'compact' ? 3 : 5);
    return (
      <output
        className="flex flex-col gap-2"
        aria-live="polite"
        aria-label="טוען היסטוריית אימונים"
      >
        {skeletonRows.map((key) => (
          <SkeletonBox key={key} height={82} borderRadius="var(--radius-asymmetric)" />
        ))}
      </output>
    );
  }

  if (completed.length === 0) {
    return <HistoryEmptyState compact={mode === 'compact'} />;
  }

  if (mode === 'compact') {
    const visible = showAll ? completed : completed.slice(0, limit);
    const hasMore = completed.length > limit;

    return (
      <div className="flex flex-col gap-2">
        {visible.map((session) => (
          <HistorySessionRow
            key={session.id}
            session={session}
            isExpanded={expandedId === session.id}
            onToggle={onToggle}
            onDetails={onDetails}
          />
        ))}

        {hasMore && !showAll && (
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="focus-ring w-full bg-transparent border-0 cursor-pointer py-2 min-h-11 text-[13px] font-semibold tracking-[-0.01em] rounded-xl transition-colors hover:bg-[var(--fs-overlay-hover)]"
              style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
            >
              + {completed.length - limit} אימונים נוספים
            </button>
            <button
              type="button"
              onClick={() => navigate('/progress')}
              className="focus-ring w-full bg-transparent border-0 cursor-pointer py-2 min-h-11 text-[13px] font-semibold tracking-[-0.01em] rounded-xl transition-colors hover:bg-[var(--fs-overlay-hover)]"
              style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-link)' }}
            >
              כל ההיסטוריה ←
            </button>
          </div>
        )}
      </div>
    );
  }

  const fullStats = stats ?? computeStats(completed);
  const shouldVirtualize = filtered.length >= VIRTUALIZE_THRESHOLD;

  return (
    <div className="flex flex-col gap-5">
      <HistorySummaryHeader
        stats={fullStats}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        typeFilter={typeFilter}
        onTypeFilterChange={setTypeFilter}
      />

      {filtered.length === 0 ? (
        <Card variant="elevated" asymmetric className="px-5 py-8 text-center">
          <div
            className="text-sm font-semibold"
            style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
          >
            לא נמצאו אימונים תואמים לחיפוש
          </div>
          <div
            className="text-xs mt-1"
            style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
          >
            חפשו לפי שם תרגיל או קבוצת שריר
          </div>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setTypeFilter('all');
            }}
            className="focus-ring mt-3.5 min-h-11 px-5 rounded-full bg-transparent cursor-pointer text-[13px] font-semibold transition-colors hover:bg-[var(--fs-overlay-hover)]"
            style={{
              border: '1px solid var(--color-border-strong)',
              fontFamily: 'var(--font-body)',
              color: 'var(--fs-link)',
            }}
          >
            נקו את החיפוש
          </button>
        </Card>
      ) : shouldVirtualize ? (
        <HistoryVirtualizedList
          items={monthItems}
          expandedId={expandedId}
          onToggle={onToggle}
          onDetails={onDetails}
        />
      ) : (
        <div className="flex flex-col gap-2.5">
          {monthItems.map((item) =>
            item.kind === 'header' ? (
              <div key={item.key} className="mt-1.5">
                <HistoryMonthHeader label={item.label} count={item.count} />
              </div>
            ) : (
              <HistorySessionRow
                key={item.key}
                session={item.session}
                isExpanded={expandedId === item.session.id}
                onToggle={onToggle}
                onDetails={onDetails}
              />
            )
          )}
        </div>
      )}
    </div>
  );
});

export default WorkoutHistory;
