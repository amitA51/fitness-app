// ============================================================================
// COACH CLIENTS — the full searchable roster (the מתאמנים tab).
// Search, tag filter, sort; each row opens the Client 360 view.
// ============================================================================

import { Check, CheckSquare, UserPlus, X } from 'lucide-react';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import { showToast } from '../../components/ui/GlobalToast';
import { Input } from '../../components/ui/Input';
import {
  BULK_NUDGE_MAX,
  type ClientOverviewRow,
  type RosterBucket,
  type RosterEntry,
  applyCheckInReadiness,
  attentionRank,
  bucketRank,
  getClientsRoster,
  getSeatUsage,
  listClients,
  sendBulkMessage,
  setClientStatus,
  withFallbackNames,
} from '../../services/coach';
import type { CoachClient } from '../../types/coach';
import { HE_NOUNS, pluralizeHe } from '../../utils/pluralizeHe';
import { QuickReplyBar, deriveTriageCategory } from './QuickReplyBar';
import {
  Checkbox,
  CoachPage,
  ListRow,
  ListSkeleton,
  Section,
  SectionError,
  formatDate,
  useAsyncData,
} from './_shared';
import {
  RosterBucketChips,
  RosterPercentCaption,
  RosterRow,
  useRosterSignals,
} from './rosterPrimitives';

type SortMode = 'attention' | 'name' | 'activity';
type CommandFilter = 'needs_attention' | 'due_today' | 'trained_today';

const COMMAND_FILTER_LABEL: Record<CommandFilter, string> = {
  needs_attention: 'דורשים תשומת לב',
  due_today: 'מתוכננים להיום',
  trained_today: 'כבר התאמנו היום',
};

interface ClientsRouteState {
  bucket?: RosterBucket;
  filter?: CommandFilter;
}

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
  // Paused clients drop out of every 'active' list. Without this section a
  // paused trainee vanished for good, although the pause dialog promises the
  // coach can bring them back at any time.
  const { data: paused, reload: reloadPaused } = useAsyncData<CoachClient[]>(
    () => listClients('paused').then(withFallbackNames),
    []
  );
  const [resumingId, setResumingId] = useState<string | null>(null);

  const resume = async (link: CoachClient) => {
    setResumingId(link.id);
    const { error: resumeError } = await setClientStatus(link.id, 'active');
    setResumingId(null);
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
  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [activeBucket, setActiveBucket] = useState<RosterBucket | null>(routeState?.bucket ?? null);
  const [commandFilter, setCommandFilter] = useState<CommandFilter | null>(
    routeState?.filter ?? null
  );
  const [sort, setSort] = useState<SortMode>('attention');

  // Multi-select bulk-nudge: opt-in select mode reveals a Checkbox per row and a
  // sticky action bar that sends ONE shared reminder to the selected clients.
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const toggleSelected = (clientId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(clientId)) {
        next.delete(clientId);
      } else if (next.size < BULK_NUDGE_MAX) {
        next.add(clientId);
      } else {
        showToast(`אפשר לבחור עד ${BULK_NUDGE_MAX} מתאמנים`, 'error');
      }
      return next;
    });
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelected(new Set());
  };

  // Same triage signals as CoachHome's attention list — ONE batched fetch per
  // source for the whole roster (no N+1); chips stay hidden while in flight.
  // The "missed this week" chip is NOT shown here: the row's reason line says
  // it, counted against the trainee's sessions — the signal's status-only
  // count would disagree with it (see the standing note in coachAnalytics).
  const clientIds = useMemo(() => rows.map((r) => r.client.clientId), [rows]);
  const { signals, signalsLoading } = useRosterSignals(clientIds);

  const mergedRows = useMemo(
    () =>
      !signalsLoading && signals.lowReadinessIds.size > 0
        ? applyCheckInReadiness(rows, signals.lowReadinessIds)
        : rows,
    [rows, signalsLoading, signals.lowReadinessIds]
  );

  const allTags = useMemo(
    () => [...new Set(mergedRows.flatMap((r) => r.client.tags ?? []))].sort(),
    [mergedRows]
  );
  // The chips count the whole active roster — the morning summary — not the
  // search/tag subset.
  const bucketCounts = useMemo(() => {
    const counts: Record<RosterBucket, number> = { on_track: 0, attention: 0, at_risk: 0 };
    for (const r of mergedRows) counts[r.standing.bucket] += 1;
    return counts;
  }, [mergedRows]);

  const filtered = useMemo(() => {
    let list = mergedRows;
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((r) =>
        (r.client.clientProfile?.displayName ?? '').toLowerCase().includes(q)
      );
    }
    if (activeTag) list = list.filter((r) => r.client.tags?.includes(activeTag));
    if (activeBucket) list = list.filter((r) => r.standing.bucket === activeBucket);
    if (commandFilter === 'needs_attention') {
      list = list.filter((r) => r.standing.bucket !== 'on_track');
    } else if (commandFilter === 'due_today' && !signalsLoading) {
      list = list.filter((r) => {
        const today = signals.scheduledToday[r.client.clientId];
        return (today?.planned ?? 0) > 0 || (today?.done ?? 0) > 0;
      });
    } else if (commandFilter === 'trained_today' && !signalsLoading) {
      list = list.filter((r) => (signals.scheduledToday[r.client.clientId]?.done ?? 0) > 0);
    }
    const sorted = [...list];
    if (sort === 'name') {
      sorted.sort((a, b) =>
        (a.client.clientProfile?.displayName ?? '').localeCompare(
          b.client.clientProfile?.displayName ?? '',
          'he'
        )
      );
    } else if (sort === 'activity') {
      // Most recent WORKOUT first; clients who never trained go last, newest
      // link first among them. (This used to sort by the join date, so the
      // "פעילות אחרונה" button did not sort by activity at all.)
      const lastWorkout = (r: ClientOverviewRow) =>
        r.analytics.lastActivity ? new Date(r.analytics.lastActivity).getTime() : null;
      const joined = (r: ClientOverviewRow) =>
        new Date(r.client.consentAt ?? r.client.createdAt ?? 0).getTime();
      sorted.sort((a, b) => {
        const la = lastWorkout(a);
        const lb = lastWorkout(b);
        if (la !== null && lb !== null) return lb - la;
        if (la !== null) return -1;
        if (lb !== null) return 1;
        return joined(b) - joined(a);
      });
    } else {
      // "attention" sort (the default): at risk first, then needs attention,
      // then on track. Inside a bucket, clients waiting on a reply (unread > 0)
      // float up — answering a message is the highest-frequency triage action —
      // then the staleness-based attentionRank. While the unread signal is still
      // loading we skip it so the list never reorders under the user mid-fetch.
      const unread = (r: ClientOverviewRow) =>
        signalsLoading ? 0 : (signals.unreadByClient[r.client.clientId] ?? 0);
      sorted.sort((a, b) => {
        const byBucket = bucketRank(b.standing.bucket) - bucketRank(a.standing.bucket);
        if (byBucket !== 0) return byBucket;
        const ua = unread(a);
        const ub = unread(b);
        if (ua > 0 || ub > 0) {
          if (ub !== ua) return ub - ua;
        }
        return attentionRank(b.analytics) - attentionRank(a.analytics);
      });
    }
    return sorted;
  }, [
    mergedRows,
    search,
    activeTag,
    activeBucket,
    commandFilter,
    sort,
    signals.unreadByClient,
    signals.scheduledToday,
    signalsLoading,
  ]);

  const hasFilter =
    search.trim().length > 0 ||
    activeTag !== null ||
    activeBucket !== null ||
    commandFilter !== null;
  const clearFilter = () => {
    setSearch('');
    setActiveTag(null);
    setActiveBucket(null);
    setCommandFilter(null);
  };

  // Hide the seat subtitle until meaningful (avoid a "0/0 מושבים" flash, and a
  // "0/5" to a coach with nobody yet); digits render LTR inside the RTL header.
  const seatSubtitle =
    seats.limit > 0 && seats.used > 0 ? (
      <>
        <bdi dir="ltr">
          {seats.used}/{seats.limit}
        </bdi>{' '}
        מושבים
      </>
    ) : undefined;

  return (
    <CoachPage
      title="המתאמנים שלי"
      subtitle={seatSubtitle}
      onBack={() => navigate('/coach')}
      actions={
        <div className="flex items-center gap-2 shrink-0">
          {rows.length > 0 &&
            (selectMode ? (
              <Button
                variant="ghost"
                size="icon"
                aria-label="ביטול בחירה מרובה"
                onClick={exitSelectMode}
              >
                <X size={18} aria-hidden="true" />
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="icon"
                aria-label="בחירה מרובה לשליחת תזכורת"
                onClick={() => setSelectMode(true)}
              >
                <CheckSquare size={18} aria-hidden="true" />
              </Button>
            ))}
          {rows.length > 0 && (
            <Button
              variant="primary"
              size="icon"
              aria-label="הזמנת מתאמן"
              onClick={() => navigate('/coach/invites')}
            >
              <UserPlus size={18} aria-hidden="true" />
            </Button>
          )}
        </div>
      }
    >
      <div
        style={
          selectMode ? { paddingBottom: 'calc(168px + env(safe-area-inset-bottom))' } : undefined
        }
      >
        <Section title="מתאמנים פעילים">
          {!loading && !error && rows.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <RosterBucketChips
                counts={bucketCounts}
                active={activeBucket}
                onChange={(next) => {
                  setActiveBucket(next);
                  setCommandFilter(null);
                }}
              />
            </div>
          )}
          {commandFilter && (
            <div className="flex items-center gap-2 mb-2">
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 12px',
                  borderRadius: 999,
                  background: 'var(--nav-pill-bg)',
                  color: 'var(--nav-pill-text)',
                  border: '1px solid var(--fs-accent)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                סינון: {COMMAND_FILTER_LABEL[commandFilter]}
              </span>
            </div>
          )}
          {rows.length > 0 && (
            <div className="mb-2">
              <Input
                type="text"
                dir="rtl"
                placeholder="חיפוש לפי שם…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="חיפוש מתאמן לפי שם"
              />
            </div>
          )}
          {allTags.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {allTags.map((tag) => {
                const selected = activeTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setActiveTag(selected ? null : tag)}
                    aria-pressed={selected}
                    className={`focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 inline-flex items-center gap-1 min-h-[44px] ${selected ? '' : '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]'}`}
                    style={{
                      padding: '8px 12px',
                      fontFamily: 'var(--font-body)',
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 999,
                      // Non-color cue: selected chip gets a 2px ring + check glyph.
                      border: selected
                        ? '2px solid var(--fs-accent)'
                        : '1px solid var(--color-border-strong)',
                      background: selected ? 'var(--nav-pill-bg)' : 'var(--fs-surface)',
                      color: selected ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                      cursor: 'pointer',
                    }}
                  >
                    {selected && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                    {tag}
                  </button>
                );
              })}
            </div>
          )}
          {rows.length > 0 && (
            <div style={{ display: 'flex', gap: 12, marginBottom: 12 }}>
              <SortButton active={sort === 'attention'} onClick={() => setSort('attention')}>
                תשומת לב
              </SortButton>
              <SortButton active={sort === 'name'} onClick={() => setSort('name')}>
                שם
              </SortButton>
              <SortButton active={sort === 'activity'} onClick={() => setSort('activity')}>
                פעילות אחרונה
              </SortButton>
            </div>
          )}
          {!loading && !error && rows.length > 0 && hasFilter && (
            <div className="flex items-center justify-between" style={{ marginBottom: 8 }}>
              <span
                aria-live="polite"
                style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--fs-muted)' }}
              >
                <bdi dir="ltr">
                  {filtered.length}/{mergedRows.length}
                </bdi>{' '}
                תואמים
              </span>
              <Button variant="ghost" size="sm" onClick={clearFilter}>
                ניקוי הסינון
              </Button>
            </div>
          )}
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
              action={{ label: 'ניקוי הסינון', onClick: clearFilter }}
            />
          ) : (
            <>
              {!selectMode && <RosterPercentCaption />}
              {filtered.map((row) =>
                selectMode ? (
                  <Checkbox
                    key={row.client.id}
                    checked={selected.has(row.client.clientId)}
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
        {!selectMode && paused.length > 0 && (
          <Section title="מושהים">
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                lineHeight: 1.6,
                color: 'var(--fs-muted)',
                margin: '0 0 8px',
              }}
            >
              מתאמנים מושהים לא תופסים מקום, והנתונים שלהם סגורים בפניכם עד שתחדשו.
            </p>
            {paused.map((link) => {
              const name = link.clientProfile?.displayName ?? 'מתאמן';
              return (
                <ListRow
                  key={link.id}
                  label={name}
                  meta={`מושהה · מחובר מאז ${formatDate(link.consentAt ?? link.createdAt)}`}
                  trailing={
                    <Button
                      variant="secondary"
                      size="sm"
                      isLoading={resumingId === link.id}
                      disabled={resumingId !== null && resumingId !== link.id}
                      aria-label={`חידוש ${name}`}
                      onClick={() => void resume(link)}
                    >
                      חידוש
                    </Button>
                  }
                />
              );
            })}
          </Section>
        )}
      </div>
      {selectMode && (
        <BulkNudgeBar
          count={selected.size}
          onSend={async (message) => {
            const ids = [...selected];
            const res = await sendBulkMessage(ids, message);
            if (res.failed.length === 0) {
              // Agree the count: "...למתאמן אחד" for one, "...ל-N מתאמנים" for more.
              const sentLabel =
                res.sent.length === 1
                  ? 'למתאמן אחד'
                  : `ל-${pluralizeHe(res.sent.length, HE_NOUNS.client)}`;
              showToast(`התזכורת נשלחה ${sentLabel}`, 'success');
              exitSelectMode();
            } else if (res.sent.length === 0) {
              showToast('שליחת התזכורת נכשלה. נסו שוב.', 'error');
            } else {
              showToast(`נשלח ל-${res.sent.length}, נכשל עבור ${res.failed.length}`, 'error');
              // Keep failed clients selected so the coach can retry just them.
              setSelected(new Set(res.failed.map((f) => f.clientId)));
            }
          }}
        />
      )}
    </CoachPage>
  );
}

// ── Bulk-nudge bar ─────────────────────────────────────────────────────────────
// Sticky composer shown in select mode: a small message field + a send button
// that fans the SAME reminder out to the selected clients. Disabled until at
// least one client is selected and the message is non-empty. Sending state
// prevents a double-send.

function BulkNudgeBar({
  count,
  onSend,
}: {
  count: number;
  onSend: (message: string) => Promise<void>;
}) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const canSend = count > 0 && message.trim().length > 0 && !sending;

  const insertQuickReply = useCallback((phrase: string) => {
    setMessage((prev) => (prev.trim() ? `${prev.trimEnd()} ${phrase}` : phrase));
  }, []);

  const handleSend = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      await onSend(message);
      setMessage('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 px-5 pt-3"
      style={{
        background: 'var(--fs-bg)',
        borderTop: '1px solid var(--color-border)',
        paddingBlockEnd: 'calc(12px + env(safe-area-inset-bottom))',
        zIndex: 20,
      }}
    >
      <p
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 12,
          fontWeight: 600,
          color: 'var(--fs-muted)',
          margin: '0 0 6px',
        }}
      >
        {/* Agree count + verb: "נבחר מתאמן אחד" for one, "נבחרו N מתאמנים" otherwise. */}
        {count === 1 ? (
          'נבחר מתאמן אחד'
        ) : (
          <>
            נבחרו <bdi dir="ltr">{count}</bdi> מתאמנים
          </>
        )}
      </p>
      <QuickReplyBar onInsert={insertQuickReply} />
      <div className="flex gap-2 items-end">
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={1}
          placeholder="הקלידו תזכורת משותפת…"
          aria-label="תזכורת לנבחרים"
          className="focus-ring flex-1 px-3 py-2"
          style={{
            background: 'var(--fs-surface)',
            border: '1px solid var(--color-border-strong)',
            borderRadius: 'var(--radius-xl)',
            color: 'var(--fs-ink)',
            fontFamily: 'var(--font-body)',
            fontSize: 16,
            textAlign: 'start',
            resize: 'none',
            minHeight: 44,
            maxHeight: 120,
          }}
        />
        <Button
          variant="primary"
          size="sm"
          onClick={handleSend}
          isLoading={sending}
          disabled={!canSend}
          className="shrink-0 whitespace-nowrap motion-safe:active:scale-[0.98]"
          style={{ minHeight: 44 }}
        >
          שלחו תזכורת לנבחרים
        </Button>
      </div>
    </div>
  );
}

function SortButton({
  active,
  onClick,
  children,
}: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-[color,transform] duration-150 inline-flex items-center min-h-[44px] rounded-[var(--radius-sm)]"
      style={{
        fontFamily: 'var(--font-body)',
        fontSize: 13,
        fontWeight: active ? 700 : 500,
        // Non-color cue for the active sort (perceivable without color).
        textDecoration: active ? 'underline' : 'none',
        textUnderlineOffset: 3,
        color: active ? 'var(--fs-heading)' : 'var(--fs-muted)',
        background: 'none',
        border: 'none',
        cursor: 'pointer',
        padding: '10px 4px',
      }}
    >
      {children}
    </button>
  );
}
