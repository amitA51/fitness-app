// ============================================================================
// MY COACH — trainee view: assignments inbox, coaches, consent management
// ============================================================================

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PushRationaleCard } from '../components/push/PushRationaleCard';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import EmptyState from '../components/ui/EmptyState';
import { showToast } from '../components/ui/GlobalToast';
import { useAuth } from '../contexts/AuthContext';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { listMyAssignments, resolveProgramDays } from '../services/coach/assignmentService';
import { listGroupThreads } from '../services/coach/groupMessageService';
import { getUnreadCount } from '../services/coach/messageService';
import { subscribeToAssignments } from '../services/coach/realtime';
import { disconnectCoach, listMyCoaches } from '../services/coach/relationshipService';
import type { Assignment, CoachClient, GroupThreadSummary } from '../types/coach';
import { logger } from '../utils/logger';
import { CheckInForm, CheckInStatusLead } from './coach/CheckInForm';
import { AssignmentCard } from './coach/MyCoachAssignmentCard';
import {
  type AssignmentFilter,
  MyCoachCoachesList,
  MyCoachConnectSection,
  MyCoachFilterBar,
  MyCoachGroupsList,
  MyCoachSummaryRibbon,
} from './coach/MyCoachWidgets';
import { CoachPage, ListSkeleton, Section, SectionError } from './coach/_shared';
import { inviteErrorMessage, useAcceptInvite } from './coach/useAcceptInvite';
import { useAsyncData } from './coach/useAsyncData';

const ACK_STORAGE_KEY = 'mycoach:ackedAssignments';
const TEMPLATE_SYNC_WAIT_MS = 5_000;
const COACHES_LIST_ANCHOR = 'coaches';
const EMPTY_UNREAD: Record<string, number> = {};

function useLocalAck(): {
  isAcked: (id: string) => boolean;
  toggleAck: (id: string) => void;
} {
  const [acked, setAcked] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(ACK_STORAGE_KEY);
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });

  const persist = useCallback((next: Set<string>) => {
    try {
      localStorage.setItem(ACK_STORAGE_KEY, JSON.stringify([...next]));
    } catch {
      // Storage unavailable (private mode / quota) — keep in-memory state only.
    }
  }, []);

  const toggleAck = useCallback(
    (id: string) => {
      setAcked((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const isAcked = useCallback((id: string) => acked.has(id), [acked]);
  return { isAcked, toggleAck };
}

function useUnreadByCoach(
  userId: string | null,
  coaches: readonly CoachClient[]
): Record<string, number> {
  const coachIdsKey = coaches.map((c) => c.coachId).join(',');
  const { data } = useAsyncData<Record<string, number>>(
    async () => {
      if (!userId || coachIdsKey === '') return EMPTY_UNREAD;
      const ids = coachIdsKey.split(',');
      const entries = await Promise.all(
        ids.map(async (coachId) => {
          const n = await getUnreadCount([{ coachId, clientId: userId }]).catch(() => 0);
          return [coachId, n] as const;
        })
      );
      return Object.fromEntries(entries);
    },
    EMPTY_UNREAD,
    [userId, coachIdsKey]
  );
  return userId && coachIdsKey !== '' ? data : EMPTY_UNREAD;
}

interface PageState {
  code: string;
  connectError: string | null;
  startingId: string | null;
  disconnectId: string | null;
  assignmentFilter: AssignmentFilter;
  checkInsSaved: number;
}

type PageAction =
  | { type: 'setCode'; value: string }
  | { type: 'setConnectError'; error: string | null }
  | { type: 'connected' }
  | { type: 'setStartingId'; id: string | null }
  | { type: 'setDisconnectId'; id: string | null }
  | { type: 'setFilter'; filter: AssignmentFilter }
  | { type: 'bumpCheckIns' };

const INITIAL_PAGE_STATE: PageState = {
  code: '',
  connectError: null,
  startingId: null,
  disconnectId: null,
  assignmentFilter: 'all',
  checkInsSaved: 0,
};

function pageReducer(state: PageState, action: PageAction): PageState {
  switch (action.type) {
    case 'setCode':
      return { ...state, code: action.value, connectError: null };
    case 'setConnectError':
      return { ...state, connectError: action.error };
    case 'connected':
      return { ...state, code: '', connectError: null };
    case 'setStartingId':
      return { ...state, startingId: action.id };
    case 'setDisconnectId':
      return { ...state, disconnectId: action.id };
    case 'setFilter':
      return { ...state, assignmentFilter: action.filter };
    case 'bumpCheckIns':
      return { ...state, checkInsSaved: state.checkInsSaved + 1 };
  }
}

export default function MyCoach() {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const reducedMotion = useReducedMotion();
  const { user } = useAuth();
  const coachesAnchorRef = useRef<HTMLDivElement>(null);

  const {
    data: coaches,
    loading: coachesLoading,
    error: coachesError,
    reload,
  } = useAsyncData(() => listMyCoaches('active', { throwOnError: true }), []);

  const {
    data: assignments,
    loading: aLoading,
    error: assignmentsError,
    reload: reloadAssignments,
  } = useAsyncData(() => listMyAssignments({ throwOnError: true }), []);

  const {
    data: groups,
    loading: groupsLoading,
    error: groupsError,
    reload: reloadGroups,
  } = useAsyncData<GroupThreadSummary[]>(
    () => listGroupThreads('member', { throwOnError: true }),
    []
  );

  const [state, dispatch] = useReducer(pageReducer, INITIAL_PAGE_STATE);
  const { busy, accept } = useAcceptInvite();
  const { isAcked, toggleAck } = useLocalAck();
  const unreadByCoach = useUnreadByCoach(user?.id ?? null, coaches);

  const coachNameById = useMemo(
    () => new Map(coaches.map((c) => [c.coachId, c.coachProfile?.displayName ?? 'מאמן'])),
    [coaches]
  );

  const { openAssignmentsCount, ackedAssignmentsCount } = useMemo(() => {
    let open = 0;
    for (const a of assignments) {
      if (!isAcked(a.id)) open++;
    }
    return { openAssignmentsCount: open, ackedAssignmentsCount: assignments.length - open };
  }, [assignments, isAcked]);

  const showAssignmentFilter =
    assignments.length > 5 || (assignments.length >= 3 && ackedAssignmentsCount > 0);

  const visibleAssignments = useMemo(() => {
    if (!showAssignmentFilter || state.assignmentFilter === 'all') return assignments;
    if (state.assignmentFilter === 'open') return assignments.filter((a) => !isAcked(a.id));
    return assignments.filter((a) => isAcked(a.id));
  }, [assignments, state.assignmentFilter, showAssignmentFilter, isAcked]);

  const totalUnread = useMemo(() => {
    let sum = 0;
    for (const n of Object.values(unreadByCoach)) sum += n;
    for (const g of groups) sum += g.unread;
    return sum;
  }, [unreadByCoach, groups]);

  useEffect(() => {
    if (!user?.id) return;
    return subscribeToAssignments(user.id, reloadAssignments);
  }, [user?.id, reloadAssignments]);

  useEffect(() => {
    if (hash !== `#${COACHES_LIST_ANCHOR}`) return;
    if (coachesLoading) return;
    const el = coachesAnchorRef.current;
    if (!el) return;
    el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  }, [hash, coachesLoading, reducedMotion]);

  const startProgram = async (a: Assignment, templateId?: string) => {
    const id = templateId ?? a.templateId;
    if (!id) return;
    dispatch({ type: 'setStartingId', id: a.id });
    try {
      const { prepareTemplateForStart } = await import('../services/supabaseSyncPull');
      await prepareTemplateForStart(id, TEMPLATE_SYNC_WAIT_MS);
    } catch (err) {
      logger.sync.warn('Assigned template could not be prepared', err);
      dispatch({ type: 'setStartingId', id: null });
      showToast('לא הצלחנו לטעון את האימון. בדקו את החיבור ונסו שוב.', 'error');
      return;
    }
    navigate(`/workout/${id}`);
  };

  const connect = async () => {
    if (!state.code.trim()) return;
    dispatch({ type: 'setConnectError', error: null });
    const res = await accept(state.code);
    if (res.ok) {
      dispatch({ type: 'connected' });
      reload();
      showToast('התחברתם למאמן', 'success');
    } else {
      const msg = inviteErrorMessage(res.error);
      dispatch({ type: 'setConnectError', error: msg });
      showToast(msg, 'error');
    }
  };

  const confirmDisconnect = async () => {
    if (!state.disconnectId) return;
    const { error } = await disconnectCoach(state.disconnectId);
    dispatch({ type: 'setDisconnectId', id: null });
    if (error) {
      showToast('הניתוק נכשל', 'error');
      return;
    }
    reload();
    showToast('המאמן נותק', 'success');
  };

  const isConnected = coaches.length > 0;
  const knownNoCoach = !coachesLoading && !coachesError && !isConnected;

  return (
    <CoachPage
      title="המאמן שלי"
      onBack={() => {
        const idx = (window.history.state as { idx?: number } | null)?.idx;
        if (idx && idx > 0) navigate(-1);
        else navigate('/');
      }}
    >
      {knownNoCoach && (
        <MyCoachConnectSection
          isConnected={false}
          code={state.code}
          connectError={state.connectError}
          busy={busy}
          onCodeChange={(value) => dispatch({ type: 'setCode', value })}
          onConnect={() => void connect()}
        />
      )}

      {isConnected && (
        <MyCoachSummaryRibbon
          coachesCount={coaches.length}
          assignmentsLoading={aLoading}
          openAssignmentsCount={openAssignmentsCount}
          totalUnread={totalUnread}
        />
      )}

      {isConnected && user?.id && (
        <CheckInStatusLead
          userId={user.id}
          coachName={coaches[0]?.coachProfile?.displayName ?? 'המאמן שלכם'}
          refreshKey={state.checkInsSaved}
        />
      )}

      {isConnected && <PushRationaleCard audience="trainee" />}

      <div className={isConnected ? 'lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start' : undefined}>
        <div className={isConnected ? 'lg:col-span-7 min-w-0' : undefined}>
          <div id={COACHES_LIST_ANCHOR} ref={coachesAnchorRef} className="scroll-mt-4">
            <Section title="המאמנים שלי">
              {coachesLoading ? (
                <ListSkeleton rows={2} />
              ) : coachesError ? (
                <SectionError onRetry={reload} />
              ) : coaches.length === 0 ? (
                <EmptyState
                  illustration="generic"
                  title="עדיין אין לכם מאמן"
                  description="הזינו למעלה את קוד ההזמנה שקיבלתם מהמאמן."
                />
              ) : (
                <MyCoachCoachesList
                  coaches={coaches}
                  unreadByCoach={unreadByCoach}
                  onMessage={(coachId) => navigate(`/my-coach/messages/${coachId}`)}
                  onDisconnect={(linkId) => dispatch({ type: 'setDisconnectId', id: linkId })}
                />
              )}
            </Section>
          </div>

          {groupsLoading && coaches.length > 0 ? (
            <Section title="הקבוצות שלי">
              <ListSkeleton rows={2} />
            </Section>
          ) : groupsError && coaches.length > 0 ? (
            <Section title="הקבוצות שלי">
              <SectionError onRetry={reloadGroups} />
            </Section>
          ) : groups.length > 0 ? (
            <Section title="הקבוצות שלי">
              <MyCoachGroupsList
                groups={groups}
                onOpenGroup={(groupId) => navigate(`/my-coach/groups/${groupId}/chat`)}
              />
            </Section>
          ) : null}

          <Section title="מה המאמן שלח">
            {aLoading ? (
              <ListSkeleton rows={3} />
            ) : assignmentsError ? (
              <SectionError onRetry={reloadAssignments} />
            ) : assignments.length === 0 ? (
              <EmptyState
                illustration="notes"
                title="המאמן עדיין לא שלח דבר"
                description="כשהמאמן ישלח תוכנית או המלצה, היא תופיע כאן."
              />
            ) : (
              <>
                {showAssignmentFilter && (
                  <MyCoachFilterBar
                    value={state.assignmentFilter}
                    totalCount={assignments.length}
                    openCount={openAssignmentsCount}
                    ackedCount={ackedAssignmentsCount}
                    onChange={(filter) => dispatch({ type: 'setFilter', filter })}
                  />
                )}

                {visibleAssignments.length === 0 ? (
                  <div className="rounded-[var(--radius-xl)] p-5 text-center space-y-3 bg-[var(--fs-surface)] border border-[var(--color-border)]">
                    <p className="m-0 text-sm text-[var(--fs-muted)] font-body">
                      {state.assignmentFilter === 'open'
                        ? 'כל המשימות מהמאמן סומנו כטופלו.'
                        : 'עדיין לא סומנו משימות כטופלו.'}
                    </p>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => dispatch({ type: 'setFilter', filter: 'all' })}
                      className="min-h-[44px]"
                    >
                      הצגת הכול
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {visibleAssignments.map((a) => (
                      <AssignmentCard
                        key={a.id}
                        assignment={a}
                        coachName={
                          coaches.length > 1 ? (coachNameById.get(a.coachId) ?? 'מאמן') : null
                        }
                        days={resolveProgramDays(a, user?.id ?? '')}
                        starting={state.startingId === a.id}
                        acked={isAcked(a.id)}
                        onStart={(templateId) => void startProgram(a, templateId)}
                        onToggleAck={() => toggleAck(a.id)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </Section>
        </div>

        {isConnected && (
          <div className="lg:col-span-5 lg:sticky lg:top-20 min-w-0">
            <CheckInForm onSaved={() => dispatch({ type: 'bumpCheckIns' })} />
            <MyCoachConnectSection
              isConnected
              code={state.code}
              connectError={state.connectError}
              busy={busy}
              onCodeChange={(value) => dispatch({ type: 'setCode', value })}
              onConnect={() => void connect()}
            />
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={state.disconnectId !== null}
        variant="danger"
        title="ניתוק המאמן"
        description="המאמן יאבד גישה לנתונים שלכם. ניתן להתחבר שוב בעזרת קוד הזמנה חדש."
        confirmLabel="ניתוק"
        cancelLabel="חזרה"
        onConfirm={() => void confirmDisconnect()}
        onCancel={() => dispatch({ type: 'setDisconnectId', id: null })}
      />
    </CoachPage>
  );
}
