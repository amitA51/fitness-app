// ============================================================================
// COACH CLIENTS — the full searchable roster (the מתאמנים tab).
// Search, tag filter, sort; each row opens the Client 360 view.
// ============================================================================

import { CheckSquare, UserPlus, X } from 'lucide-react';
import { useMemo, useReducer } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import { showToast } from '../../components/ui/GlobalToast';
import {
  type RosterEntry,
  applyCheckInReadiness,
  getClientsRoster,
} from '../../services/coach/coachAnalytics';
import { withFallbackNames } from '../../services/coach/inviteService';
import { BULK_NUDGE_MAX, sendBulkMessage } from '../../services/coach/messageService';
import {
  getSeatUsage,
  listClients,
  setClientStatus,
} from '../../services/coach/relationshipService';
import type { CoachClient } from '../../types/coach';
import { HE_NOUNS, pluralizeHe } from '../../utils/pluralizeHe';
import { BulkNudgeBar, ClientsFilterBar, PausedClientsSection } from './CoachClientsControls';
import { Checkbox, CoachPage, ListSkeleton, Section, SectionError } from './_shared';
import {
  type ClientsRouteState,
  createInitialRosterUiState,
  filterAndSortRoster,
  rosterUiReducer,
  summarizeRosterTagsAndBuckets,
} from './coachClientsState';
import { deriveTriageCategory } from './quickReplyUtils';
import { RosterPercentCaption, RosterRow } from './rosterPrimitives';
import { useRosterSignals } from './rosterSignals';
import { useAsyncData } from './useAsyncData';

export default function CoachClients() {
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as ClientsRouteState | null) ?? null;

  const {
    data: rows,
    loading,
    error,
    reload,
  } = useAsyncData<RosterEntry[]>(
    () =>
      listClients('active')
        .then(withFallbackNames)
        .then((clients) => getClientsRoster(clients)),
    []
  );
  const { data: seats, reload: reloadSeats } = useAsyncData(() => getSeatUsage(), {
    used: 0,
    limit: 0,
    full: false,
  });
  const { data: paused, reload: reloadPaused } = useAsyncData<CoachClient[]>(
    () => listClients('paused').then(withFallbackNames),
    []
  );

  const [ui, dispatch] = useReducer(rosterUiReducer, routeState, createInitialRosterUiState);

  const resume = async (link: CoachClient) => {
    dispatch({ type: 'setResuming', id: link.id });
    const { error: resumeError } = await setClientStatus(link.id, 'active');
    dispatch({ type: 'setResuming', id: null });
    if (resumeError) {
      showToast(
        resumeError.includes('seat_limit_reached')
          ? 'כל המקומות תפוסים. השהו מתאמן אחר כדי לחדש.'
          : 'החידוש נכשל. נסו שוב.',
        'error'
      );
      return;
    }
    showToast('המתאמן חזר לפעיל', 'success');
    reload();
    reloadPaused();
    reloadSeats();
  };

  const toggleSelected = (clientId: string) => {
    const next = new Set(ui.selected);
    if (next.has(clientId)) {
      next.delete(clientId);
    } else if (next.size < BULK_NUDGE_MAX) {
      next.add(clientId);
    } else {
      showToast(`אפשר לבחור עד ${BULK_NUDGE_MAX} מתאמנים`, 'error');
      return;
    }
    dispatch({ type: 'setSelected', next });
  };

  const handleBulkSend = async (message: string) => {
    const ids = [...ui.selected];
    const res = await sendBulkMessage(ids, message);
    if (res.failed.length === 0) {
      const sentLabel =
        res.sent.length === 1 ? 'למתאמן אחד' : `ל-${pluralizeHe(res.sent.length, HE_NOUNS.client)}`;
      showToast(`התזכורת נשלחה ${sentLabel}`, 'success');
      dispatch({ type: 'exitSelect' });
    } else if (res.sent.length === 0) {
      showToast('שליחת התזכורת נכשלה. נסו שוב.', 'error');
    } else {
      showToast(`נשלח ל-${res.sent.length}, נכשל עבור ${res.failed.length}`, 'error');
      dispatch({
        type: 'setSelected',
        next: new Set(res.failed.map((f) => f.clientId)),
      });
    }
  };

  const clientIds = useMemo(() => rows.map((r) => r.client.clientId), [rows]);
  const { signals, signalsLoading } = useRosterSignals(clientIds);

  const mergedRows = useMemo(
    () =>
      !signalsLoading && signals.lowReadinessIds.size > 0
        ? applyCheckInReadiness(rows, signals.lowReadinessIds)
        : rows,
    [rows, signalsLoading, signals.lowReadinessIds]
  );

  const { allTags, bucketCounts, clientTagSets } = useMemo(
    () => summarizeRosterTagsAndBuckets(mergedRows),
    [mergedRows]
  );

  const filtered = useMemo(
    () =>
      filterAndSortRoster({
        rows: mergedRows,
        clientTagSets,
        search: ui.search,
        activeTag: ui.activeTag,
        activeBucket: ui.activeBucket,
        commandFilter: ui.commandFilter,
        sort: ui.sort,
        signals,
        signalsLoading,
      }),
    [
      mergedRows,
      clientTagSets,
      ui.search,
      ui.activeTag,
      ui.activeBucket,
      ui.commandFilter,
      ui.sort,
      signals,
      signalsLoading,
    ]
  );

  const hasFilter =
    ui.search.trim().length > 0 ||
    ui.activeTag !== null ||
    ui.activeBucket !== null ||
    ui.commandFilter !== null;

  const seatSubtitle =
    seats.limit > 0 && seats.used > 0 ? (
      <>
        <bdi dir="ltr">
          {seats.used}/{seats.limit}
        </bdi>{' '}
        מושבים
      </>
    ) : undefined;

  const headerActions = (
    <div className="flex items-center gap-2 shrink-0">
      {rows.length > 0 &&
        (ui.selectMode ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="ביטול בחירה מרובה"
            onClick={() => dispatch({ type: 'exitSelect' })}
          >
            <X size={18} aria-hidden="true" />
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="בחירה מרובה לשליחת תזכורת"
            onClick={() => dispatch({ type: 'enterSelect' })}
          >
            <CheckSquare size={18} aria-hidden="true" />
          </Button>
        ))}
      {rows.length > 0 && (
        <Button
          type="button"
          variant="primary"
          size="icon"
          aria-label="הזמנת מתאמן"
          onClick={() => navigate('/coach/invites')}
        >
          <UserPlus size={18} aria-hidden="true" />
        </Button>
      )}
    </div>
  );

  return (
    <CoachPage
      title="המתאמנים שלי"
      subtitle={seatSubtitle}
      onBack={() => navigate('/coach')}
      actions={headerActions}
    >
      <div
        style={
          ui.selectMode ? { paddingBottom: 'calc(168px + env(safe-area-inset-bottom))' } : undefined
        }
      >
        <Section title="מתאמנים פעילים">
          <ClientsFilterBar
            loading={loading}
            error={error}
            hasRows={rows.length > 0}
            bucketCounts={bucketCounts}
            activeBucket={ui.activeBucket}
            commandFilter={ui.commandFilter}
            search={ui.search}
            allTags={allTags}
            activeTag={ui.activeTag}
            sort={ui.sort}
            hasFilter={hasFilter}
            filteredCount={filtered.length}
            totalCount={mergedRows.length}
            onBucketChange={(next) => dispatch({ type: 'setBucket', value: next })}
            onSearchChange={(next) => dispatch({ type: 'setSearch', value: next })}
            onTagChange={(next) => dispatch({ type: 'setTag', value: next })}
            onSortChange={(next) => dispatch({ type: 'setSort', value: next })}
            onClearFilter={() => dispatch({ type: 'clearFilter' })}
          />

          {loading ? (
            <ListSkeleton rows={4} />
          ) : error ? (
            <SectionError onRetry={reload} />
          ) : rows.length === 0 ? (
            <EmptyState
              illustration="generic"
              title="עדיין אין מתאמנים מחוברים"
              description="שלחו הזמנה בוואטסאפ. מתאמנים שיצטרפו יופיעו כאן."
              action={{ label: 'הזמנת מתאמן', onClick: () => navigate('/coach/invites') }}
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              illustration="search"
              size="small"
              title="אין מתאמנים תואמים"
              action={{ label: 'ניקוי הסינון', onClick: () => dispatch({ type: 'clearFilter' }) }}
            />
          ) : (
            <>
              {!ui.selectMode && <RosterPercentCaption />}
              {filtered.map((row) =>
                ui.selectMode ? (
                  <Checkbox
                    key={row.client.id}
                    checked={ui.selected.has(row.client.clientId)}
                    onChange={() => toggleSelected(row.client.clientId)}
                    label={row.client.clientProfile?.displayName ?? 'מתאמן'}
                  />
                ) : (
                  <RosterRow
                    key={row.client.id}
                    row={row}
                    onOpen={() => navigate(`/coach/clients/${row.client.clientId}`)}
                    onMessage={() =>
                      navigate(`/coach/messages/${row.client.clientId}`, {
                        state: { triageContext: deriveTriageCategory(row.standing, row.analytics) },
                      })
                    }
                    unread={signalsLoading ? 0 : (signals.unreadByClient[row.client.clientId] ?? 0)}
                    hasRecentCheckIn={
                      !signalsLoading && signals.recentCheckIns.has(row.client.clientId)
                    }
                    lowReadiness={
                      !signalsLoading &&
                      (row.standing.lowReadiness ||
                        signals.lowReadinessIds.has(row.client.clientId))
                    }
                    highFatigue={row.standing.highFatigue || row.analytics.highFatigue}
                    today={signalsLoading ? undefined : signals.scheduledToday[row.client.clientId]}
                    standing={row.standing}
                  />
                )
              )}
            </>
          )}
        </Section>
        {!ui.selectMode && (
          <PausedClientsSection
            paused={paused}
            resumingId={ui.resumingId}
            onResume={(link) => void resume(link)}
          />
        )}
      </div>
      {ui.selectMode && <BulkNudgeBar count={ui.selected.size} onSend={handleBulkSend} />}
    </CoachPage>
  );
}
