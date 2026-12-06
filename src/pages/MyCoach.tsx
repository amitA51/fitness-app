// ============================================================================
// MY COACH — trainee view: assignments inbox, coaches, consent management
// ============================================================================

import { Check, MessageSquare, Play } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PushRationaleCard } from '../components/push/PushRationaleCard';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import EmptyState from '../components/ui/EmptyState';
import { showToast } from '../components/ui/GlobalToast';
import { Input } from '../components/ui/Input';
import { useAuth } from '../contexts/AuthContext';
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

// Trailing-edge rail color, keyed by assignment kind. Reuses existing semantic
// tokens only — NEVER --fs-signal (reserved for PR/celebration) and NEVER a new
// hue. program=action accent, nutrition=warn, note/announcement=muted.
const KIND_RAIL: Record<Assignment['kind'], string> = {
  program: 'var(--fs-accent)',
  nutrition_target: 'var(--fs-warn)',
  note: 'var(--fs-muted)',
  announcement: 'var(--fs-muted)',
};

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
        minWidth: 16,
        height: 16,
        padding: '0 4px',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--btn-primary-bg)',
        color: 'var(--btn-primary-text)',
        fontFamily: 'var(--font-mono)',
        fontSize: 9,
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
  const location = useLocation();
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
  const { busy, accept } = useAcceptInvite();
  const [startingId, setStartingId] = useState<string | null>(null);
  const [disconnectId, setDisconnectId] = useState<string | null>(null);
  // Bumped by the check-in form on save, so the status line above it re-reads.
  const [checkInsSaved, setCheckInsSaved] = useState(0);
  const { isAcked, toggleAck } = useLocalAck();
  const unreadByCoach = useUnreadByCoach(user?.id ?? null, coaches);

  // coachId → display name, for stamping the sending coach on each card.
  const coachNameById = new Map(
    coaches.map((c) => [c.coachId, c.coachProfile?.displayName ?? 'מאמן'])
  );

  // Live inbox: reflect coach actions (program/note/announcement) the moment they land.
  useEffect(() => {
    if (!user?.id) return;
    return subscribeToAssignments(user.id, reloadAssignments);
  }, [user?.id, reloadAssignments]);

  // Deep-linked from the bottom-nav chat entry (#coaches): once the coaches list
  // has rendered, bring it into view so the trainee can pick a thread. Honors
  // reduced-motion via the smooth/auto split.
  useEffect(() => {
    if (location.hash !== `#${COACHES_LIST_ANCHOR}`) return;
    if (coachesLoading) return;
    const el = coachesAnchorRef.current;
    if (!el) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
  }, [location.hash, coachesLoading]);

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
    const res = await accept(code);
    if (res.ok) {
      setCode('');
      reload();
      // Neutral phrasing: re-entering a known code shouldn't falsely claim a NEW
      // connection (until the 'already' contract distinguishes the two).
      showToast('התחברתם למאמן', 'success');
    } else {
      showToast(inviteErrorMessage(res.error), 'error');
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

  // Connect-a-coach is the hero for a trainee with NO coach yet; once connected
  // it's a rare "add another" action, so it drops to the bottom and the page
  // leads with the recurring surfaces (coaches, weekly check-in) instead.
  const connectSection = (
    <Section title={isConnected ? 'חיבור למאמן נוסף' : 'חיבור למאמן'}>
      <div className="flex gap-2 items-end">
        <div className="flex-1">
          <Input
            label="קוד הזמנה"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void connect();
              }
            }}
            placeholder="ABC123"
            dir="ltr"
            aria-label="קוד הזמנה"
            style={{ fontFamily: 'var(--font-mono)', letterSpacing: '-0.01em' }}
          />
        </div>
        <Button variant="primary" isLoading={busy} disabled={!code.trim()} onClick={connect}>
          חיבור
        </Button>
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
                  return (
                    <ListRow
                      key={c.id}
                      label={c.coachProfile?.displayName ?? 'מאמן'}
                      meta={`מחובר מאז ${formatDate(c.consentAt ?? c.createdAt)}`}
                      trailing={
                        <div className="flex gap-2 items-center">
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
                              <MessageSquare size={15} aria-hidden="true" />
                              {unread > 0 && <UnreadBadge count={unread} />}
                            </span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            style={{ color: 'var(--fs-muted)' }}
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
                      <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                        {formatDate(g.lastAt)}
                      </span>
                    </div>
                  }
                  trailing={
                    g.unread > 0 ? (
                      <span
                        dir="ltr"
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
                          padding: '2px 7px',
                          minWidth: 20,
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
              assignments.map((a) => (
                <AssignmentCard
                  key={a.id}
                  assignment={a}
                  // With one coach the row above already names them; "מאת" on every
                  // card only repeats it. It names the sender when there are several.
                  coachName={coaches.length > 1 ? (coachNameById.get(a.coachId) ?? 'מאמן') : null}
                  days={resolveProgramDays(a, user?.id ?? '')}
                  starting={startingId === a.id}
                  acked={isAcked(a.id)}
                  onStart={(templateId) => startProgram(a, templateId)}
                  onToggleAck={() => toggleAck(a.id)}
                />
              ))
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
// rail color-coded by kind, the sending coach's name in mono, a prominent Play
// affordance for programs, and a local mark-complete toggle. The rail sits on
// the inline-END edge so it lands correctly in the RTL layout.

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
    <div
      style={{
        position: 'relative',
        background: 'var(--fs-surface)',
        border: '1px solid var(--fs-surface-2)',
        borderRadius: 'var(--radius-xl)',
        overflow: 'hidden',
        boxShadow: 'var(--elevation-1)',
        padding: '14px 16px',
        // Leave room so content never sits under the rail (rail is on inline-end).
        paddingInlineEnd: 20,
        marginBottom: 8,
        opacity: acked ? 0.6 : 1,
        transition: 'opacity 150ms ease',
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
          width: 3,
          background: KIND_RAIL[a.kind],
        }}
      />

      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 15,
              fontWeight: 700,
              color: 'var(--fs-ink)',
              textDecoration: acked ? 'line-through' : 'none',
            }}
          >
            <bdi>{title}</bdi>
          </div>

          {/* kind + date in mono; coach name stamped in mono. */}
          <div
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              fontWeight: 500,
              color: 'var(--fs-muted)',
              marginTop: 3,
            }}
          >
            {KIND_LABEL[a.kind]} · {formatDate(a.createdAt)}
          </div>
          {coachName !== null && (
            <div
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 500,
                color: 'var(--fs-muted)',
                marginTop: 2,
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
                fontSize: 13,
                color: 'var(--fs-ink)',
                lineHeight: 1.55,
                margin: '8px 0 0',
              }}
            >
              {a.payload.text}
            </p>
          )}

          {/* Macro line for nutrition targets. */}
          {a.kind === 'nutrition_target' && <MacroLine payload={a.payload} />}
        </div>

        {/* Mark-complete toggle (local acknowledgement). */}
        <button
          type="button"
          onClick={onToggleAck}
          aria-label={acked ? `ביטול הסימון "טופל" של ${title}` : `סימון "${title}" כטופל`}
          aria-pressed={acked}
          className="shrink-0 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
          style={{
            // 44px: the app's minimum touch target (was 36).
            width: 44,
            height: 44,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 999,
            cursor: 'pointer',
            background: acked ? 'var(--nav-pill-bg)' : 'var(--fs-surface)',
            color: acked ? 'var(--nav-pill-text)' : 'var(--fs-muted)',
            border: `1px solid ${acked ? 'var(--fs-accent)' : 'var(--fs-surface-2)'}`,
          }}
        >
          <Check size={16} strokeWidth={acked ? 3 : 2} aria-hidden="true" />
        </button>
      </div>

      {/* Prominent Play affordance for programs. */}
      {isProgram &&
        (hasMultiDays ? (
          <div className="flex flex-col gap-1.5" style={{ marginTop: 12 }}>
            {days.map((day) => (
              <Button
                key={day.templateId}
                variant="primary"
                size="sm"
                fullWidth
                icon={<Play size={15} aria-hidden="true" />}
                isLoading={starting}
                onClick={() => onStart(day.templateId)}
                style={{ minHeight: 44, justifyContent: 'flex-start' }}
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
            style={{ minHeight: 44, marginTop: 12 }}
          >
            התחילו אימון
          </Button>
        ) : null)}
    </div>
  );
}

/** Compact macro meta line for nutrition_target cards (numbers stay LTR). */
function MacroLine({ payload }: { payload: Record<string, unknown> }) {
  const { calories, protein, carbs, fat } = payload;
  return (
    <span
      style={{
        display: 'block',
        fontFamily: 'var(--font-body)',
        fontSize: 12,
        color: 'var(--fs-muted)',
        marginTop: 8,
      }}
    >
      {typeof calories === 'number' && (
        <>
          {'קלוריות: '}
          <span dir="ltr">{calories}</span>
        </>
      )}
      {typeof protein === 'number' && (
        <>
          {' · חלבון: '}
          <span dir="ltr">{protein}</span>
          {' גרם'}
        </>
      )}
      {typeof carbs === 'number' && (
        <>
          {' · פחמימות: '}
          <span dir="ltr">{carbs}</span>
          {' גרם'}
        </>
      )}
      {typeof fat === 'number' && (
        <>
          {' · שומן: '}
          <span dir="ltr">{fat}</span>
          {' גרם'}
        </>
      )}
    </span>
  );
}
