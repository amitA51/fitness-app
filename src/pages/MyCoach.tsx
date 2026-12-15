// ============================================================================
// MY COACH — trainee view: assignments inbox, coaches, consent management
// ============================================================================

import {
  Check,
  ClipboardList,
  Dumbbell,
  FileText,
  KeyRound,
  Megaphone,
  MessageSquare,
  Play,
  Users,
  Utensils,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PushRationaleCard } from '../components/push/PushRationaleCard';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import EmptyState from '../components/ui/EmptyState';
import { showToast } from '../components/ui/GlobalToast';
import { Input } from '../components/ui/Input';
import { useAuth } from '../contexts/AuthContext';
import { useReducedMotion } from '../hooks/useReducedMotion';
import {
  type ProgramDayRef,
  disconnectCoach,
  getUnreadCount,
  listMyAssignments,
  listMyCoaches,
  resolveProgramDays,
  subscribeToAssignments,
} from '../services/coach';
import { listGroupThreads } from '../services/coach/groupMessageService';
import type { Assignment, CoachClient, GroupThreadSummary } from '../types/coach';
import { logger } from '../utils/logger';
import { CheckInForm, CheckInStatusLead } from './coach/CheckInForm';
import {
  CoachPage,
  ListRow,
  ListSkeleton,
  Section,
  SectionError,
  formatDate,
  useAsyncData,
} from './coach/_shared';
import { inviteErrorMessage, useAcceptInvite } from './coach/useAcceptInvite';

const KIND_LABEL: Record<Assignment['kind'], string> = {
  program: 'תוכנית אימון',
  nutrition_target: 'יעד תזונה',
  note: 'המלצה',
  announcement: 'עדכון',
};

const KIND_ICON: Record<Assignment['kind'], ReactNode> = {
  program: <Dumbbell size={13} aria-hidden="true" />,
  nutrition_target: <Utensils size={13} aria-hidden="true" />,
  note: <FileText size={13} aria-hidden="true" />,
  announcement: <Megaphone size={13} aria-hidden="true" />,
};

// Trailing-edge rail color, keyed by assignment kind. Reuses existing semantic
// tokens only — NEVER --fs-signal (reserved for PR/celebration) and NEVER purple.
const KIND_RAIL: Record<Assignment['kind'], string> = {
  program: 'var(--fs-accent)',
  nutrition_target: 'var(--fs-warn)',
  note: 'var(--fs-accent-2)',
  announcement: 'var(--fs-muted)',
};

// High-contrast icon tint inside kind pills (meets AA in light, dark, and HC).
const KIND_ICON_COLOR: Record<Assignment['kind'], string> = {
  program: 'var(--fs-accent-text)',
  nutrition_target: 'var(--atmo-strength-text)',
  note: 'var(--fs-accent-text)',
  announcement: 'var(--fs-muted)',
};

const TACTILE_CLS =
  'transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100';

type AssignmentFilter = 'all' | 'open' | 'acked';

const ACK_STORAGE_KEY = 'mycoach:ackedAssignments';

/** How long "start workout" waits for an assigned template that is not on this device yet. */
const TEMPLATE_SYNC_WAIT_MS = 5_000;

/**
 * Local-only "handled" state for assignment cards. The trainee cannot write to
 * the coach-owned assignments row (RLS allows SELECT only), so a true server
 * status change is out of scope here — this persists a per-assignment
 * acknowledgement in localStorage so the trainee can mark items they've acted
 * on, surviving reloads without a backend dependency.
 */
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
      const next = new Set(acked);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setAcked(next);
      persist(next);
    },
    [acked, persist]
  );

  const isAcked = useCallback((id: string) => acked.has(id), [acked]);

  return { isAcked, toggleAck };
}

// Hash the bottom-nav "הודעות" entry appends when a trainee has multiple
// coaches — scroll the coaches list into view so they can pick a thread.
const COACHES_LIST_ANCHOR = 'coaches';

/** "<N> הודעות שלא נקראו", in the singular for one message. */
const unreadLabel = (n: number): string =>
  n === 1 ? 'הודעה אחת שלא נקראה' : `${n} הודעות שלא נקראו`;

/**
 * Unread messages per coach thread. Same source as the bottom-nav badge
 * (getUnreadCount), asked for one known thread at a time, so it skips the links
 * lookup: one head-count query per coach, usually one. A failed count is 0 (no
 * badge), never an error on the page. Re-read on mount, which also covers the
 * return from a thread (a separate route).
 */
function useUnreadByCoach(
  userId: string | null,
  coaches: readonly CoachClient[]
): Record<string, number> {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const coachIdsKey = coaches.map((c) => c.coachId).join(',');

  useEffect(() => {
    if (!userId || coachIdsKey === '') {
      setCounts({});
      return;
    }
    let active = true;
    const ids = coachIdsKey.split(',');
    void Promise.all(
      ids.map(async (coachId) => {
        const n = await getUnreadCount([{ coachId, clientId: userId }]).catch(() => 0);
        return [coachId, n] as const;
      })
    ).then((entries) => {
      if (active) setCounts(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
  }, [userId, coachIdsKey]);

  return counts;
}

/**
 * Count pill on the coach row's message icon. Same tokens and shape as the
 * coach side (rosterPrimitives): --btn-primary-* inverts per theme, so it reads
 * on light and dark. The number is in the button's accessible name, so the pill
 * itself is hidden from screen readers.
 */
function UnreadBadge({ count }: { count: number }) {
  return (
    <span
      aria-hidden="true"
      data-testid="coach-unread-badge"
      style={{
        position: 'absolute',
        top: -7,
        insetInlineEnd: -9,
        minWidth: 18,
        height: 18,
        padding: '0 4px',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--btn-primary-bg)',
        color: 'var(--btn-primary-text)',
        border: '1.5px solid var(--fs-surface)',
        fontFamily: 'var(--font-mono)',
        fontSize: 10,
        fontWeight: 700,
        fontVariantNumeric: 'tabular-nums',
        borderRadius: 999,
        lineHeight: 1,
      }}
    >
      <span dir="ltr">{count > 9 ? '9+' : count}</span>
    </span>
  );
}

export default function MyCoach() {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const reducedMotion = useReducedMotion();
  const { user } = useAuth();
  const coachesAnchorRef = useRef<HTMLDivElement>(null);
  // throwOnError: a failed read must reach SectionError below, not read as
  // "עדיין אין לכם מאמן" plus the connect form.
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
  const [code, setCode] = useState('');
  const [connectError, setConnectError] = useState<string | null>(null);
  const { busy, accept } = useAcceptInvite();
  const [startingId, setStartingId] = useState<string | null>(null);
  const [disconnectId, setDisconnectId] = useState<string | null>(null);
  const [assignmentFilter, setAssignmentFilter] = useState<AssignmentFilter>('all');
  // Bumped by the check-in form on save, so the status line above it re-reads.
  const [checkInsSaved, setCheckInsSaved] = useState(0);
  const { isAcked, toggleAck } = useLocalAck();
  const unreadByCoach = useUnreadByCoach(user?.id ?? null, coaches);

  // coachId → display name, for stamping the sending coach on each card.
  const coachNameById = useMemo(
    () => new Map(coaches.map((c) => [c.coachId, c.coachProfile?.displayName ?? 'מאמן'])),
    [coaches]
  );

  const openAssignmentsCount = useMemo(
    () => assignments.filter((a) => !isAcked(a.id)).length,
    [assignments, isAcked]
  );
  const ackedAssignmentsCount = assignments.length - openAssignmentsCount;
  const showAssignmentFilter =
    assignments.length > 5 || (assignments.length >= 3 && ackedAssignmentsCount > 0);

  const visibleAssignments = useMemo(() => {
    if (!showAssignmentFilter || assignmentFilter === 'all') return assignments;
    if (assignmentFilter === 'open') return assignments.filter((a) => !isAcked(a.id));
    return assignments.filter((a) => isAcked(a.id));
  }, [assignments, assignmentFilter, showAssignmentFilter, isAcked]);

  const totalUnread = useMemo(() => {
    const coachUnread = Object.values(unreadByCoach).reduce((sum, n) => sum + n, 0);
    const groupUnread = groups.reduce((sum, g) => sum + g.unread, 0);
    return coachUnread + groupUnread;
  }, [unreadByCoach, groups]);

  // Live inbox: reflect coach actions (program/note/announcement) the moment they land.
  useEffect(() => {
    if (!user?.id) return;
    return subscribeToAssignments(user.id, reloadAssignments);
  }, [user?.id, reloadAssignments]);

  // Deep-linked from the bottom-nav chat entry (#coaches): once the coaches list
  // has rendered, bring it into view so the trainee can pick a thread. Honors
  // both OS prefers-reduced-motion and the in-app Settings toggle.
  useEffect(() => {
    if (hash !== `#${COACHES_LIST_ANCHOR}`) return;
    if (coachesLoading) return;
    const el = coachesAnchorRef.current;
    if (!el) return;
    el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  }, [hash, coachesLoading, reducedMotion]);

  // Start a coach-assigned program: make sure that ONE template is on this
  // device, then enter the existing ActiveWorkout flow. When called with an
  // explicit templateId (multi-day), that overrides a.templateId.
  //
  // A copy already here starts at once (it is refreshed in the background);
  // otherwise only that template is fetched, within a short cap. Only a
  // template that never reached this device stops the start, with a toast.
  const startProgram = async (a: Assignment, templateId?: string) => {
    const id = templateId ?? a.templateId;
    if (!id) return;
    setStartingId(a.id);
    try {
      const { prepareTemplateForStart } = await import('../services/supabaseSyncPull');
      await prepareTemplateForStart(id, TEMPLATE_SYNC_WAIT_MS);
    } catch (err) {
      logger.sync.warn('Assigned template could not be prepared', err);
      setStartingId(null);
      showToast('לא הצלחנו לטעון את האימון. בדקו את החיבור ונסו שוב.', 'error');
      return;
    }
    navigate(`/workout/${id}`);
  };

  // Manual code entry. Shares one accept path with JoinPage via useAcceptInvite.
  const connect = async () => {
    if (!code.trim()) return;
    setConnectError(null);
    const res = await accept(code);
    if (res.ok) {
      setCode('');
      setConnectError(null);
      reload();
      // Neutral phrasing: re-entering a known code shouldn't falsely claim a NEW
      // connection (until the 'already' contract distinguishes the two).
      showToast('התחברתם למאמן', 'success');
    } else {
      const msg = inviteErrorMessage(res.error);
      setConnectError(msg);
      showToast(msg, 'error');
    }
  };

  // Disconnect is irreversible — confirm, then check the returned {error} so a
  // failed unlink never shows a false 'נותק' success.
  const confirmDisconnect = async () => {
    if (!disconnectId) return;
    const { error } = await disconnectCoach(disconnectId);
    setDisconnectId(null);
    if (error) {
      showToast('הניתוק נכשל', 'error');
      return;
    }
    reload();
    showToast('המאמן נותק', 'success');
  };

  const isConnected = coaches.length > 0;
  // Only a read that SUCCEEDED may say "no coach". While loading, or after a
  // failed read, the connect form stays away: SectionError below says what
  // happened, and a trainee on a bad connection is not told to connect again.
  const knownNoCoach = !coachesLoading && !coachesError && !isConnected;

  const connectFormFields = (
    <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
      <div className="flex-1 min-w-0">
        <Input
          label="קוד הזמנה"
          value={code}
          error={connectError ?? undefined}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase());
            if (connectError) setConnectError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void connect();
            }
          }}
          placeholder="ABC123"
          dir="ltr"
          aria-label="קוד הזמנה"
          style={{
            border: connectError
              ? '2px solid var(--color-error)'
              : '1px solid var(--color-border-strong)',
            borderRadius: 12,
            minHeight: 48,
            fontSize: 16,
            fontFamily: 'var(--font-mono)',
            textAlign: 'start',
          }}
        />
      </div>
      <Button
        variant="primary"
        isLoading={busy}
        disabled={!code.trim()}
        onClick={connect}
        className="shrink-0 whitespace-nowrap"
        style={{ minHeight: 48 }}
      >
        חיבור
      </Button>
    </div>
  );

  // Connect-a-coach is the hero for a trainee with NO coach yet; once connected
  // it's a rare "add another" action, so it drops to the bottom and the page
  // leads with the recurring surfaces (coaches, weekly check-in) instead.
  const connectSection = isConnected ? (
    <Section title="חיבור למאמן נוסף">
      <div
        className="rounded-[var(--radius-2xl)] p-4"
        style={{
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        {connectFormFields}
      </div>
    </Section>
  ) : (
    <Section title="חיבור למאמן">
      <div data-atmo="readiness" className="atmo-hero-card space-y-3.5">
        <span className="atmo-pill">
          <KeyRound size={13} aria-hidden="true" />
          הצטרפות לליווי אישי
        </span>
        <p
          className="m-0 text-sm leading-relaxed"
          style={{ color: 'var(--fs-ink)', fontFamily: 'var(--font-body)' }}
        >
          קיבלתם קוד הזמנה מהמאמן? הזינו אותו כאן כדי לקבל תוכניות אימון, יעדי תזונה וליווי שוטף.
        </p>
        {connectFormFields}
      </div>
    </Section>
  );

  return (
    <CoachPage
      title="המאמן שלי"
      onBack={() => {
        // Return to where the user came from (usually the screen that opened the
        // "עוד" sheet) by popping in-app history; fall back to home only on a
        // cold deep-link entry where there's nothing to pop.
        const idx = (window.history.state as { idx?: number } | null)?.idx;
        if (idx && idx > 0) navigate(-1);
        else navigate('/');
      }}
    >
      {/* New trainee: connect is the hero, up top. Connected: see bottom. */}
      {knownNoCoach && connectSection}

      {/* Connected trainee overview ribbon — crisp snapshot of coaches, open tasks, and unread. */}
      {isConnected && (
        <section
          data-atmo="readiness"
          aria-label="סיכום ליווי פעיל"
          className="atmo-hero-card mb-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="atmo-pill">
              <Users size={13} aria-hidden="true" />
              ליווי פעיל
            </span>
          </div>

          <div className="atmo-kpi-tray" role="group" aria-label="נתוני ליווי">
            <div className="atmo-kpi-cell">
              <span
                className="inline-flex items-center gap-1 text-[11.5px] font-semibold"
                style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
              >
                <Users size={12} aria-hidden="true" />
                {coaches.length === 1 ? 'מאמן' : 'מאמנים'}
              </span>
              <span
                dir="ltr"
                className="kinetic-number tabular-nums text-xl font-bold"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
              >
                {coaches.length}
              </span>
            </div>

            <div className="atmo-kpi-cell">
              <span
                className="inline-flex items-center gap-1 text-[11.5px] font-semibold"
                style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
              >
                <ClipboardList size={12} aria-hidden="true" />
                משימות פתוחות
              </span>
              <span
                dir="ltr"
                className="kinetic-number tabular-nums text-xl font-bold"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
              >
                {aLoading ? '—' : openAssignmentsCount}
              </span>
            </div>

            <div className="atmo-kpi-cell">
              <span
                className="inline-flex items-center gap-1 text-[11.5px] font-semibold"
                style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
              >
                <MessageSquare size={12} aria-hidden="true" />
                הודעות חדשות
              </span>
              <span
                dir="ltr"
                className="kinetic-number tabular-nums text-xl font-bold"
                style={{
                  fontFamily: 'var(--font-display)',
                  color: totalUnread > 0 ? 'var(--atmo-text)' : 'var(--fs-ink)',
                }}
              >
                {totalUnread}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Additive status lead — for a connected trainee, a one-line "so what":
          did this week's check-in go in yet, framed against the active coach. It
          summarizes state that's already actionable in the form below, so a
          loading/error/no-coach case simply renders nothing (never a false
          status). user.id is the same id listMyCoaches filtered on. */}
      {isConnected && user?.id && (
        <CheckInStatusLead
          userId={user.id}
          coachName={coaches[0]?.coachProfile?.displayName ?? 'המאמן שלכם'}
          refreshKey={checkInsSaved}
        />
      )}

      {/* iPhone only, and only once there is a coach to hear from (T-160). */}
      {isConnected && <PushRationaleCard audience="trainee" />}

      {/* Desktop 2-column split when connected: coaches/groups/assignments on inline-start,
          sticky weekly check-in & add-coach form on inline-end. Mobile preserves single-column order. */}
      <div className={isConnected ? 'lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start' : undefined}>
        <div className={isConnected ? 'lg:col-span-7 min-w-0' : undefined}>
          <div id={COACHES_LIST_ANCHOR} ref={coachesAnchorRef} style={{ scrollMarginTop: 16 }}>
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
                coaches.map((c) => {
                  const unread = unreadByCoach[c.coachId] ?? 0;
                  const coachDisplayName = c.coachProfile?.displayName ?? 'מאמן';
                  return (
                    <ListRow
                      key={c.id}
                      label={coachDisplayName}
                      metaNode={
                        <div
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            color: 'var(--fs-muted)',
                            marginTop: 2,
                          }}
                        >
                          בליווי מאז{' '}
                          <span dir="ltr" className="kinetic-number tabular-nums">
                            {formatDate(c.consentAt ?? c.createdAt)}
                          </span>
                        </div>
                      }
                      trailing={
                        <div className="flex gap-2 items-center shrink-0">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={
                              unread > 0
                                ? `שליחת הודעה למאמן, ${unreadLabel(unread)}`
                                : 'שליחת הודעה למאמן'
                            }
                            onClick={() => navigate(`/my-coach/messages/${c.coachId}`)}
                            className="shrink-0"
                          >
                            <span style={{ position: 'relative', display: 'inline-flex' }}>
                              <MessageSquare size={16} aria-hidden="true" />
                              {unread > 0 && <UnreadBadge count={unread} />}
                            </span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`ניתוק מהמאמן ${coachDisplayName}`}
                            className="whitespace-nowrap"
                            style={{ color: 'var(--fs-muted)', minHeight: 44 }}
                            onClick={() => setDisconnectId(c.id)}
                          >
                            ניתוק
                          </Button>
                        </div>
                      }
                    />
                  );
                })
              )}
            </Section>
          </div>

          {/* הקבוצות שלי — show only when groups exist; invisible to non-grouped trainees */}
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
              {groups.map((g) => (
                <ListRow
                  key={g.groupId}
                  label={g.name}
                  metaNode={
                    <div
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 12,
                        color: 'var(--fs-muted)',
                        marginTop: 2,
                        display: 'flex',
                        gap: 8,
                        alignItems: 'baseline',
                      }}
                    >
                      {g.lastBody && (
                        <span
                          dir="auto"
                          style={{
                            flex: 1,
                            minWidth: 0,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {g.lastBody.length > 60 ? `${g.lastBody.slice(0, 60)}…` : g.lastBody}
                        </span>
                      )}
                      <span
                        dir="ltr"
                        className="kinetic-number tabular-nums"
                        style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                      >
                        {formatDate(g.lastAt)}
                      </span>
                    </div>
                  }
                  trailing={
                    g.unread > 0 ? (
                      <span
                        dir="ltr"
                        className="kinetic-number tabular-nums"
                        aria-label={unreadLabel(g.unread)}
                        style={{
                          // --btn-primary-*, not --fs-primary: that one stays
                          // near-black in dark mode and the pill vanished (the
                          // coach inbox had the same fix).
                          background: 'var(--btn-primary-bg)',
                          color: 'var(--btn-primary-text)',
                          borderRadius: 999,
                          fontFamily: 'var(--font-mono)',
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          minWidth: 24,
                          height: 24,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          textAlign: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {g.unread}
                      </span>
                    ) : undefined
                  }
                  onClick={() => navigate(`/my-coach/groups/${g.groupId}/chat`)}
                />
              ))}
            </Section>
          ) : null}

          {/* What the coach sent (a program to start, a note to read) comes before
              the weekly check-in form: it is what the coach expects to be seen, and
              the long form used to push it a screen and a half down. */}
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
                  <div
                    role="group"
                    aria-label="סינון פריטים מהמאמן"
                    className="flex flex-wrap gap-2 mb-3"
                  >
                    {(
                      [
                        { id: 'all', label: 'הכול', count: assignments.length },
                        { id: 'open', label: 'פתוחות', count: openAssignmentsCount },
                        { id: 'acked', label: 'טופלו', count: ackedAssignmentsCount },
                      ] as const
                    ).map((tab) => {
                      const active = assignmentFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setAssignmentFilter(tab.id)}
                          className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full text-sm font-semibold cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] transition-[background-color,border-color,transform] duration-150 ${active ? '' : '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]'} ${TACTILE_CLS}`}
                          style={{
                            fontFamily: 'var(--font-body)',
                            background: active ? 'var(--nav-pill-bg)' : 'var(--fs-surface)',
                            color: active ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                            border: `1.5px solid ${active ? 'var(--fs-accent)' : 'var(--color-border-strong)'}`,
                          }}
                        >
                          <span>{tab.label}</span>
                          <span dir="ltr" className="kinetic-number tabular-nums text-xs">
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {visibleAssignments.length === 0 ? (
                  <div
                    className="rounded-[var(--radius-xl)] p-5 text-center space-y-3"
                    style={{
                      background: 'var(--fs-surface)',
                      border: '1px solid var(--color-border)',
                    }}
                  >
                    <p
                      className="m-0 text-sm"
                      style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
                    >
                      {assignmentFilter === 'open'
                        ? 'כל המשימות מהמאמן סומנו כטופלו.'
                        : 'עדיין לא סומנו משימות כטופלו.'}
                    </p>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setAssignmentFilter('all')}
                      style={{ minHeight: 44 }}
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
                        // With one coach the row above already names them; "מאת" on every
                        // card only repeats it. It names the sender when there are several.
                        coachName={
                          coaches.length > 1 ? (coachNameById.get(a.coachId) ?? 'מאמן') : null
                        }
                        days={resolveProgramDays(a, user?.id ?? '')}
                        starting={startingId === a.id}
                        acked={isAcked(a.id)}
                        onStart={(templateId) => startProgram(a, templateId)}
                        onToggleAck={() => toggleAck(a.id)}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </Section>
        </div>

        {/* Side column on desktop (sticky): weekly check-in + add another coach */}
        {isConnected && (
          <div className="lg:col-span-5 lg:sticky lg:top-20 min-w-0">
            {/* A check-in goes to the coach ("only your coach can see the photos"):
                with no active coach it would go to nobody, so it is not offered. */}
            <CheckInForm onSaved={() => setCheckInsSaved((n) => n + 1)} />

            {/* Demoted "add another coach" — only once the trainee already has one. */}
            {connectSection}
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={disconnectId !== null}
        variant="danger"
        title="ניתוק המאמן"
        description="המאמן יאבד גישה לנתונים שלכם. ניתן להתחבר שוב בעזרת קוד הזמנה חדש."
        confirmLabel="ניתוק"
        cancelLabel="חזרה"
        onConfirm={confirmDisconnect}
        onCancel={() => setDisconnectId(null)}
      />
    </CoachPage>
  );
}

// ── Assignment card ──────────────────────────────────────────────────────────
// A coach assignment rendered as a card: a trailing-edge (inline-end) accent
// rail color-coded by kind, crisp kind pill + LTR date, prominent Play
// affordance for programs, and a local mark-complete toggle that preserves full
// WCAG AA contrast in light, dark, and high-contrast modes.

interface AssignmentCardProps {
  assignment: Assignment;
  /** The sending coach, shown as "מאת …"; null hides the line (one coach). */
  coachName: string | null;
  days: ProgramDayRef[];
  starting: boolean;
  acked: boolean;
  onStart: (templateId?: string) => void;
  onToggleAck: () => void;
}

function AssignmentCard({
  assignment: a,
  coachName,
  days,
  starting,
  acked,
  onStart,
  onToggleAck,
}: AssignmentCardProps) {
  const hasMultiDays = days.length > 0;
  const isProgram = a.kind === 'program';
  const title = a.title || KIND_LABEL[a.kind];

  return (
    <article
      style={{
        position: 'relative',
        background: acked ? 'var(--fs-surface-2)' : 'var(--fs-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-xl)',
        overflow: 'hidden',
        boxShadow: acked ? 'none' : 'var(--elevation-1)',
        padding: '16px',
        // Leave room so content never sits under the rail (rail is on inline-end).
        paddingInlineEnd: 22,
        transition: 'background-color 150ms ease, border-color 150ms ease',
      }}
    >
      {/* Trailing-edge accent rail — inline-END edge, color-coded by kind. */}
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          insetInlineEnd: 0,
          top: 0,
          bottom: 0,
          width: 4,
          background: KIND_RAIL[a.kind],
        }}
      />

      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1.5">
            <span
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-full"
              style={{
                background: acked ? 'var(--fs-surface)' : 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
              }}
            >
              <span style={{ color: KIND_ICON_COLOR[a.kind] }}>{KIND_ICON[a.kind]}</span>
              {KIND_LABEL[a.kind]}
            </span>

            <span
              dir="ltr"
              className="kinetic-number tabular-nums text-xs font-medium"
              style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
            >
              {formatDate(a.createdAt)}
            </span>

            {acked && (
              <span
                className="text-xs font-semibold px-2 py-0.5 rounded-full"
                style={{
                  background: 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))',
                  border: '1px solid color-mix(in srgb, var(--fs-accent) 34%, var(--color-border))',
                  color: 'var(--fs-accent-text)',
                  fontFamily: 'var(--font-body)',
                }}
              >
                טופל
              </span>
            )}
          </div>

          <div
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 16,
              fontWeight: 700,
              lineHeight: 1.35,
              color: 'var(--fs-ink)',
              textDecoration: acked ? 'line-through' : 'none',
            }}
          >
            <bdi>{title}</bdi>
          </div>

          {coachName !== null && (
            <div
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 12.5,
                fontWeight: 500,
                color: 'var(--fs-muted)',
                marginTop: 3,
              }}
            >
              מאת <bdi>{coachName}</bdi>
            </div>
          )}

          {/* Free-text note body for note/announcement kinds. */}
          {typeof a.payload.text === 'string' && a.payload.text.trim() !== '' && (
            <p
              dir="auto"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 14,
                color: 'var(--fs-ink)',
                lineHeight: 1.6,
                margin: '8px 0 0',
              }}
            >
              {a.payload.text}
            </p>
          )}

          {/* Macro chips for nutrition targets. */}
          {a.kind === 'nutrition_target' && <MacroLine payload={a.payload} />}
        </div>

        {/* Mark-complete toggle (local acknowledgement). */}
        <button
          type="button"
          onClick={onToggleAck}
          aria-label={acked ? `ביטול הסימון "טופל" של ${title}` : `סימון "${title}" כטופל`}
          aria-pressed={acked}
          className={`shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] transition-[background-color,border-color,transform] duration-150 ${acked ? '' : '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]'} ${TACTILE_CLS}`}
          style={{
            // 44px minimum touch target with crisp border in light, dark, and HC.
            width: 44,
            height: 44,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 999,
            cursor: 'pointer',
            background: acked ? 'var(--nav-pill-bg)' : 'var(--fs-surface)',
            color: acked ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
            border: `1.5px solid ${acked ? 'var(--fs-accent)' : 'var(--color-border-strong)'}`,
          }}
        >
          <Check size={17} strokeWidth={acked ? 3 : 2.2} aria-hidden="true" />
        </button>
      </div>

      {/* Prominent Play affordance for programs. */}
      {isProgram &&
        (hasMultiDays ? (
          <div className="flex flex-col gap-2" style={{ marginTop: 14 }}>
            {days.map((day) => (
              <Button
                key={day.templateId}
                variant="primary"
                size="sm"
                fullWidth
                icon={<Play size={15} aria-hidden="true" />}
                isLoading={starting}
                onClick={() => onStart(day.templateId)}
                style={{ minHeight: 48, justifyContent: 'flex-start' }}
              >
                <bdi>{day.name}</bdi>
              </Button>
            ))}
          </div>
        ) : a.templateId ? (
          <Button
            variant="primary"
            fullWidth
            icon={<Play size={16} aria-hidden="true" />}
            isLoading={starting}
            onClick={() => onStart()}
            style={{ minHeight: 48, marginTop: 14 }}
          >
            התחילו אימון
          </Button>
        ) : null)}
    </article>
  );
}

/** Compact macro pills for nutrition_target cards (numbers stay LTR). */
function MacroLine({ payload }: { payload: Record<string, unknown> }) {
  const { calories, protein, carbs, fat } = payload;
  const items = [
    typeof calories === 'number' && {
      key: 'cal',
      label: 'קלוריות',
      value: String(calories),
      unit: '',
    },
    typeof protein === 'number' && {
      key: 'pro',
      label: 'חלבון',
      value: String(protein),
      unit: 'גרם',
    },
    typeof carbs === 'number' && {
      key: 'carb',
      label: 'פחמימות',
      value: String(carbs),
      unit: 'גרם',
    },
    typeof fat === 'number' && { key: 'fat', label: 'שומן', value: String(fat), unit: 'גרם' },
  ].filter((x): x is { key: string; label: string; value: string; unit: string } => Boolean(x));

  if (items.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5 mt-2.5" role="list" aria-label="יעדי תזונה">
      {items.map((item) => (
        <span
          key={item.key}
          role="listitem"
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs"
          style={{
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
            color: 'var(--fs-ink)',
            fontFamily: 'var(--font-body)',
          }}
        >
          <span style={{ color: 'var(--fs-muted)' }}>{item.label}:</span>
          <span dir="ltr" className="kinetic-number tabular-nums font-bold">
            {item.value}
          </span>
          {item.unit && <span>{item.unit}</span>}
        </span>
      ))}
    </div>
  );
}
