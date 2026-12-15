// ============================================================================
// COACH HOME — the coach's command center (their "/" home screen).
// Attention triage, quick links, aggregate overview. The full searchable
// roster lives on /coach/clients (CoachClients).
// ============================================================================

import { ChevronLeft, ClipboardList, MessageSquare, UserPlus, Users } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { useCoach } from '../../contexts/CoachContext';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useUnreadMessages } from '../../hooks/useUnreadMessages';
import {
  type RosterEntry,
  applyCheckInReadiness,
  getClientsRoster,
} from '../../services/coach/coachAnalytics';
import { withFallbackNames } from '../../services/coach/inviteService';
import { getSeatUsage, listClients } from '../../services/coach/relationshipService';
import { triggerHapticIntensity } from '../../utils/haptics';
import { AttentionRowWithSignals } from './AttentionRowWithSignals';
import { AllActiveState } from './CoachAllActiveState';
import { CoachEmptyState } from './CoachEmptyState';
import { CoachPage, ListSkeleton, Section, SectionError } from './_shared';
import { deriveTriageCategory } from './quickReplyUtils';
import { OverviewStat, QuickLink } from './rosterPrimitives';
import { useRosterSignals } from './rosterSignals';
import { useAsyncData } from './useAsyncData';

/** Max rows shown in the "awaiting reply" triage bucket on the home screen. */
const AWAITING_REPLY_CAP = 3;

export default function CoachHome() {
  const navigate = useNavigate();
  const { coachProfile, loading: coachLoading } = useCoach();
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
  const { data: seats } = useAsyncData(() => getSeatUsage(), { used: 0, limit: 0, full: false });
  const unread = useUnreadMessages();
  const hasClients = rows.length > 0;

  const clientIds = useMemo(() => rows.map((r) => r.client.clientId), [rows]);
  const { signals, signalsLoading } = useRosterSignals(clientIds);

  const mergedRows = useMemo(
    () =>
      !signalsLoading && signals.lowReadinessIds.size > 0
        ? applyCheckInReadiness(rows, signals.lowReadinessIds)
        : rows,
    [rows, signalsLoading, signals.lowReadinessIds]
  );

  const { attentionRows, needsAttentionCount, awaitingReplyRows } = useMemo(() => {
    const attention: RosterEntry[] = [];
    const awaiting: { row: RosterEntry; unread: number }[] = [];
    let attentionCount = 0;

    for (const r of mergedRows) {
      if (r.standing.bucket !== 'on_track') {
        attentionCount += 1;
        if (attention.length < 3) attention.push(r);
      }
      const rowUnread = signals.unreadByClient[r.client.clientId] ?? 0;
      if (rowUnread > 0) awaiting.push({ row: r, unread: rowUnread });
    }
    awaiting.sort((a, b) => b.unread - a.unread);

    return {
      attentionRows: attention,
      needsAttentionCount: attentionCount,
      awaitingReplyRows: awaiting.slice(0, AWAITING_REPLY_CAP),
    };
  }, [mergedRows, signals.unreadByClient]);

  const { dueToday, trainedToday } = useMemo(() => {
    let due = 0;
    let trained = 0;
    for (const c of Object.values(signals.scheduledToday)) {
      if (c.planned > 0 || c.done > 0) due += 1;
      if (c.done > 0) trained += 1;
    }
    return { dueToday: due, trainedToday: trained };
  }, [signals.scheduledToday]);

  const anyAttentionTrained = useMemo(
    () =>
      !signalsLoading &&
      attentionRows.some((r) => (signals.scheduledToday[r.client.clientId]?.done ?? 0) > 0),
    [signalsLoading, attentionRows, signals.scheduledToday]
  );
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (anyAttentionTrained && !reducedMotion) triggerHapticIntensity('light');
  }, [anyAttentionTrained, reducedMotion]);

  const seatSubtitle =
    seats.limit > 0 && seats.used > 0 ? (
      <>
        <bdi dir="ltr">
          {seats.used}/{seats.limit}
        </bdi>{' '}
        מושבים
      </>
    ) : undefined;

  if (coachLoading) {
    return (
      <CoachPage title="מרכז המאמן" hideBack>
        <ListSkeleton rows={4} />
      </CoachPage>
    );
  }

  const headerActions = hasClients ? (
    <Button
      type="button"
      variant="primary"
      size="icon"
      aria-label="הזמנת מתאמן"
      onClick={() => navigate('/coach/invites')}
      className="shrink-0"
    >
      <UserPlus size={18} aria-hidden="true" />
    </Button>
  ) : undefined;

  return (
    <CoachPage
      title={coachProfile?.businessName || 'מרכז המאמן'}
      subtitle={seatSubtitle}
      hideBack
      actions={headerActions}
    >
      {loading ? (
        <Section title="דורשים טיפול היום">
          <ListSkeleton rows={3} />
        </Section>
      ) : error ? (
        <Section title="דורשים טיפול היום">
          <SectionError onRetry={reload} />
        </Section>
      ) : rows.length === 0 ? (
        <CoachEmptyState
          onInvite={() => navigate('/coach/invites')}
          onBuildProgram={() => navigate('/coach/programs')}
        />
      ) : (
        <div className="lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
          <div className="lg:col-span-8 min-w-0">
            {!signalsLoading && awaitingReplyRows.length > 0 && (
              <Section title="ממתינים לתשובה">
                {awaitingReplyRows.map(({ row, unread: rowUnread }) => (
                  <AttentionRowWithSignals
                    key={`reply-${row.client.id}`}
                    row={row}
                    unread={rowUnread}
                    hasRecentCheckIn={signals.recentCheckIns.has(row.client.clientId)}
                    lowReadiness={
                      row.standing.lowReadiness || signals.lowReadinessIds.has(row.client.clientId)
                    }
                    highFatigue={row.standing.highFatigue || row.analytics.highFatigue}
                    today={signals.scheduledToday[row.client.clientId]}
                    signalsLoading={signalsLoading}
                    onOpenClient={() => navigate(`/coach/clients/${row.client.clientId}`)}
                    onMessage={() =>
                      navigate(`/coach/messages/${row.client.clientId}`, {
                        state: { triageContext: deriveTriageCategory(row.standing, row.analytics) },
                      })
                    }
                  />
                ))}
              </Section>
            )}

            <Section title="דורשים טיפול היום">
              {attentionRows.length === 0 ? (
                <AllActiveState />
              ) : (
                <>
                  {attentionRows.map((row) => (
                    <AttentionRowWithSignals
                      key={row.client.id}
                      row={row}
                      unread={signals.unreadByClient[row.client.clientId] ?? 0}
                      hasRecentCheckIn={signals.recentCheckIns.has(row.client.clientId)}
                      lowReadiness={
                        row.standing.lowReadiness ||
                        signals.lowReadinessIds.has(row.client.clientId)
                      }
                      highFatigue={row.standing.highFatigue || row.analytics.highFatigue}
                      today={signals.scheduledToday[row.client.clientId]}
                      signalsLoading={signalsLoading}
                      onOpenClient={() => navigate(`/coach/clients/${row.client.clientId}`)}
                      onMessage={() =>
                        navigate(`/coach/messages/${row.client.clientId}`, {
                          state: {
                            triageContext: deriveTriageCategory(row.standing, row.analytics),
                          },
                        })
                      }
                    />
                  ))}
                  {needsAttentionCount > 3 && (
                    <Button
                      type="button"
                      variant="ghost"
                      fullWidth
                      onClick={() =>
                        navigate('/coach/clients', { state: { filter: 'needs_attention' } })
                      }
                      className="mt-1"
                    >
                      <bdi dir="ltr">+{needsAttentionCount - 3}</bdi> נוספים שדורשים טיפול
                    </Button>
                  )}
                </>
              )}
            </Section>
          </div>

          <aside
            className="lg:col-span-4 lg:sticky lg:top-6 min-w-0"
            aria-label="סקירה ופעולות מהירות"
          >
            <Section title="סקירה כללית">
              <div className="grid grid-cols-3 gap-2">
                <OverviewStat
                  label="מתוכננים להיום"
                  value={dueToday}
                  color="var(--fs-accent-text)"
                  indicator="due"
                  loading={signalsLoading}
                  onClick={() => navigate('/coach/clients', { state: { filter: 'due_today' } })}
                />
                <OverviewStat
                  label="כבר התאמנו"
                  value={trainedToday}
                  color="var(--fs-accent-text)"
                  indicator="trained"
                  loading={signalsLoading}
                  onClick={() => navigate('/coach/clients', { state: { filter: 'trained_today' } })}
                />
                <OverviewStat
                  label="דורשים תשומת לב"
                  value={needsAttentionCount}
                  color="var(--fs-warn)"
                  onClick={() =>
                    navigate('/coach/clients', { state: { filter: 'needs_attention' } })
                  }
                />
              </div>
            </Section>

            <Section title="קיצורי דרך">
              <div className="grid grid-cols-4 gap-2">
                <QuickLink
                  icon={<UserPlus size={18} aria-hidden="true" />}
                  label="הזמנות"
                  onClick={() => navigate('/coach/invites')}
                />
                <QuickLink
                  icon={<Users size={18} aria-hidden="true" />}
                  label="קבוצות"
                  onClick={() => navigate('/coach/groups')}
                />
                <QuickLink
                  icon={<ClipboardList size={18} aria-hidden="true" />}
                  label="תוכניות"
                  onClick={() => navigate('/coach/programs')}
                />
                <QuickLink
                  icon={<MessageSquare size={18} aria-hidden="true" />}
                  label="הודעות"
                  onClick={() => navigate('/coach/messages')}
                  badge={unread}
                />
              </div>
            </Section>

            <Section>
              <Button
                type="button"
                variant="secondary"
                fullWidth
                onClick={() => navigate('/coach/clients')}
                aria-label="לכל המתאמנים"
              >
                <span className="inline-flex items-center gap-2">
                  כל המתאמנים
                  <ChevronLeft size={16} aria-hidden="true" />
                </span>
              </Button>
            </Section>
          </aside>
        </div>
      )}
    </CoachPage>
  );
}
