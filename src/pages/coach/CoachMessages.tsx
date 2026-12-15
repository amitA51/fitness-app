// ============================================================================
// COACH MESSAGES — tabbed hub: 1:1 threads + group chats
// Fresh Steel / Obsidian design system
// ============================================================================

import { X } from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PushRationaleCard } from '../../components/push/PushRationaleCard';
import EmptyState from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { useAuth } from '../../contexts/AuthContext';
import { useIsRTL } from '../../hooks/useIsRTL';
import { listGroupThreads } from '../../services/coach/groupMessageService';
import { type ClientThreadSummary, listClientThreads } from '../../services/coach/messageService';
import {
  createThrottledRefresh,
  subscribeToCoachClientMessages,
  subscribeToCoachGroupMessages,
} from '../../services/coach/realtime';
import type { GroupThreadSummary } from '../../types/coach';
import { arrowKeyTargetIndex } from '../progress/components/SegmentedControl';
import { CoachPage, ListRow, ListSkeleton, SectionError, useAsyncData } from './_shared';
import { formatDayLabel, formatTime, isSameLocalDay } from './messageTime';

// ---------------------------------------------------------------------------
// Realtime → summaries glue
// ---------------------------------------------------------------------------

/**
 * Refresh the thread summaries silently (no skeleton flash) whenever inbox
 * activity arrives over realtime, throttled to at most one refresh per second,
 * and nudge the BottomNav unread badge via the existing `coach:unread-refresh`
 * event so it updates in step instead of waiting for its 30s poll.
 * Realtime being unavailable (offline/unconfigured) is harmless: the subscribe
 * helpers no-op and the existing one-shot fetch + retry path is unchanged.
 */
function useInboxRealtime(
  subscribe: (onActivity: () => void) => () => void,
  refreshSilent: () => void
) {
  useEffect(() => {
    const throttled = createThrottledRefresh(() => {
      refreshSilent();
      window.dispatchEvent(new Event('coach:unread-refresh'));
    });
    const unsubscribe = subscribe(throttled.run);
    return () => {
      throttled.cancel();
      unsubscribe();
    };
  }, [subscribe, refreshSilent]);
}

// ---------------------------------------------------------------------------
// Shared sub-components
// ---------------------------------------------------------------------------

function UnreadPill({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span
      dir="ltr"
      aria-label={`${count} הודעות שלא נקראו`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 20,
        height: 20,
        padding: '0 5px',
        // --btn-primary-*, NOT --fs-primary: that token stays near-black in dark
        // mode (#0a0a0a), so the badge vanished on the dark row. The button pair
        // inverts: navy + mint in light, mint + ink in dark.
        background: 'var(--btn-primary-bg)',
        color: 'var(--btn-primary-text)',
        fontFamily: 'var(--font-mono)',
        fontSize: 10,
        fontWeight: 700,
        fontVariantNumeric: 'tabular-nums',
        borderRadius: 999,
        lineHeight: 1,
        flexShrink: 0,
      }}
    >
      {count}
    </span>
  );
}

function PreviewMeta({
  body,
  at,
  unread = 0,
}: { body: string | null; at: string | null; unread?: number }) {
  const preview = body ? body.slice(0, 60) : null;
  // Today's message shows its time, yesterday's reads "אתמול", older ones the
  // date — a full date on a message from ten minutes ago said nothing.
  const date = at && isSameLocalDay(at, new Date()) ? formatTime(at) : formatDayLabel(at) || '—';
  // Inbound cue: with unread messages the last preview is THEM waiting on a
  // reply — mark it "חדש:" in accent so the coach scans waiting-vs-replied rather
  // than just recency. No unread ⇒ no marker.
  const isInbound = unread > 0 && preview !== null;
  return (
    <div
      style={{
        fontFamily: 'var(--font-body)',
        fontSize: 12,
        color: 'var(--fs-muted)',
        display: 'flex',
        gap: 6,
        alignItems: 'baseline',
        marginTop: 2,
      }}
    >
      {preview ? (
        <span
          dir="auto"
          style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}
        >
          {isInbound && (
            <span style={{ color: 'var(--fs-accent-text)', fontWeight: 700, marginInlineEnd: 4 }}>
              חדש:
            </span>
          )}
          {preview}
        </span>
      ) : (
        <span style={{ flex: 1 }}>אין הודעות עדיין</span>
      )}
      <span
        style={{
          flexShrink: 0,
          fontFamily: 'var(--font-body)',
          fontSize: 11,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {date}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared name-search — DRY between the personal and groups panels.
// ---------------------------------------------------------------------------

/** Case-insensitive substring match of `name` against a trimmed query. */
function matchesQuery(name: string, query: string): boolean {
  return name.toLowerCase().includes(query.trim().toLowerCase());
}

function ThreadSearch({
  value,
  onChange,
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  ariaLabel: string;
}) {
  return (
    <div style={{ position: 'relative', marginBottom: 12 }}>
      <Input
        type="text"
        dir="rtl"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={ariaLabel}
      />
      {value && (
        <button
          type="button"
          aria-label="ניקוי החיפוש"
          onClick={() => onChange('')}
          className="focus-ring rounded-full active:scale-[0.96] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
          style={{
            position: 'absolute',
            insetInlineEnd: 2,
            top: '50%',
            transform: 'translateY(-50%)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 44,
            height: 44,
            background: 'none',
            border: 'none',
            color: 'var(--fs-muted)',
            cursor: 'pointer',
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tab bar
// ---------------------------------------------------------------------------

type Tab = 'personal' | 'groups';

const TAB_LABELS: Record<Tab, string> = { personal: 'אישי', groups: 'קבוצות' };
const TABS: Tab[] = ['personal', 'groups'];

const tabId = (t: Tab) => `coach-msgs-tab-${t}`;
const panelId = (t: Tab) => `coach-msgs-panel-${t}`;

function TabBar({ active, onChange }: { active: Tab; onChange: (t: Tab) => void }) {
  const isRTL = useIsRTL();
  // Roving tabindex + ArrowLeft/Right per the WAI tabs pattern. The direction
  // rule itself is NOT restated here: `arrowKeyTargetIndex` is the one place the
  // app decides that in RTL ArrowLeft moves to the NEXT tab and ArrowRight to the
  // previous, so this tablist cannot drift from the other three consumers.
  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    const targetIndex = arrowKeyTargetIndex(e.key, isRTL, index, TABS.length);
    if (targetIndex === null) return;
    e.preventDefault();
    const next = TABS[targetIndex];
    if (next) onChange(next);
  };

  return (
    <div
      role="tablist"
      aria-label="סוג שיחות"
      style={{
        display: 'flex',
        gap: 0,
        marginBlockEnd: 16,
        borderBottom: '2px solid var(--color-separator)',
      }}
    >
      {TABS.map((tab, index) => {
        const isActive = tab === active;
        return (
          <button
            key={tab}
            id={tabId(tab)}
            role="tab"
            type="button"
            aria-selected={isActive}
            aria-controls={panelId(tab)}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(tab)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className="focus-ring rounded-t-[var(--radius-sm)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--fs-heading)]"
            style={{
              flex: 1,
              minHeight: 44,
              background: 'none',
              border: 'none',
              borderBottom: isActive ? '2px solid var(--fs-accent)' : '2px solid transparent',
              marginBlockEnd: -2,
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              fontWeight: isActive ? 700 : 500,
              color: isActive ? 'var(--fs-heading)' : 'var(--fs-muted)',
              cursor: 'pointer',
              padding: '0 8px',
              transition: 'color 120ms ease, border-color 120ms ease',
            }}
          >
            {TAB_LABELS[tab]}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Personal (1:1) tab panel
// ---------------------------------------------------------------------------

function PersonalPanel() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const coachId = user?.id ?? '';
  const personalLoader = useCallback(() => listClientThreads({ throwOnError: true }), []);
  const {
    data: threads,
    loading,
    error,
    reload,
    refreshSilent,
  } = useAsyncData<ClientThreadSummary[]>(personalLoader, []);
  const [search, setSearch] = useState('');

  // Live previews/unread: any INSERT into `messages` for this coach re-runs
  // the cheap RPC-backed summary fetch (throttled, silent).
  const subscribe = useCallback(
    (onActivity: () => void) => subscribeToCoachClientMessages(coachId, onActivity),
    [coachId]
  );
  useInboxRealtime(subscribe, refreshSilent);

  const filtered = useMemo(() => {
    if (!search.trim()) return threads;
    return threads.filter((t) => matchesQuery(t.displayName, search));
  }, [threads, search]);

  if (loading) return <ListSkeleton rows={4} />;
  if (error) return <SectionError onRetry={reload} />;

  const hasQuery = search.trim().length > 0;

  return (
    <>
      {threads.length > 0 && (
        <ThreadSearch
          value={search}
          onChange={setSearch}
          placeholder="חיפוש לפי שם…"
          ariaLabel="חיפוש שיחה לפי שם מתאמן"
        />
      )}
      {/* Announce the filtered result count to assistive tech while searching. */}
      {hasQuery && (
        <div role="status" aria-live="polite" className="sr-only">
          {`נמצאו ${filtered.length} שיחות`}
        </div>
      )}
      {threads.length === 0 ? (
        <EmptyState
          illustration="feed"
          title="אין מתאמנים פעילים לשיחה"
          description="הזמינו מתאמן כדי להתחיל התכתבות."
        />
      ) : filtered.length === 0 ? (
        <EmptyState illustration="search" size="small" title="אין שיחות תואמות לחיפוש" />
      ) : (
        filtered.map((t) => (
          <ListRow
            key={t.clientId}
            label={t.displayName}
            metaNode={<PreviewMeta body={t.lastBody} at={t.lastAt} unread={t.unread} />}
            onClick={() => navigate(`/coach/messages/${t.clientId}`)}
            trailing={<UnreadPill count={t.unread} />}
          />
        ))
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Groups tab panel
// ---------------------------------------------------------------------------

function GroupsPanel() {
  const navigate = useNavigate();

  const loader = useMemo(() => () => listGroupThreads('coach', { throwOnError: true }), []);
  const {
    data: groups,
    loading,
    error,
    reload,
    refreshSilent,
  } = useAsyncData<GroupThreadSummary[]>(loader, []);
  const [search, setSearch] = useState('');

  // Live previews/unread: group_messages INSERTs (RLS-scoped to the coach's
  // groups) re-run the summary fetch (throttled, silent).
  useInboxRealtime(subscribeToCoachGroupMessages, refreshSilent);

  const filtered = useMemo(() => {
    if (!search.trim()) return groups;
    return groups.filter((g) => matchesQuery(g.name, search));
  }, [groups, search]);

  if (loading) return <ListSkeleton rows={4} />;
  if (error) return <SectionError onRetry={reload} />;
  if (groups.length === 0) {
    return (
      <EmptyState
        illustration="feed"
        title="אין קבוצות עדיין"
        description="יצירת קבוצה במסך הקבוצות."
        action={{ label: 'לקבוצות', onClick: () => navigate('/coach/groups') }}
      />
    );
  }

  const hasQuery = search.trim().length > 0;

  return (
    <>
      <ThreadSearch
        value={search}
        onChange={setSearch}
        placeholder="חיפוש לפי שם קבוצה…"
        ariaLabel="חיפוש קבוצה לפי שם"
      />
      {/* Announce the filtered result count to assistive tech while searching. */}
      {hasQuery && (
        <div role="status" aria-live="polite" className="sr-only">
          {`נמצאו ${filtered.length} קבוצות`}
        </div>
      )}
      {filtered.length === 0 ? (
        <EmptyState illustration="search" size="small" title="אין קבוצות תואמות לחיפוש" />
      ) : (
        filtered.map((g) => (
          <ListRow
            key={g.groupId}
            label={g.name}
            metaNode={<PreviewMeta body={g.lastBody} at={g.lastAt} unread={g.unread} />}
            onClick={() => navigate(`/coach/groups/${g.groupId}/chat`)}
            trailing={<UnreadPill count={g.unread} />}
          />
        ))
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Page root
// ---------------------------------------------------------------------------

export default function CoachMessages() {
  const [tab, setTab] = useState<Tab>('personal');

  return (
    <CoachPage title="הודעות">
      {/* iPhone only: asks once, in words, before the system prompt (T-160). */}
      <PushRationaleCard audience="coach" />
      <TabBar active={tab} onChange={setTab} />
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: WAI-ARIA APG — a tabpanel with no intrinsically focusable children is given tabIndex=0 so keyboard users can reach and scroll its content. */}
      <div id={panelId(tab)} role="tabpanel" aria-labelledby={tabId(tab)} tabIndex={0}>
        {tab === 'personal' ? <PersonalPanel /> : <GroupsPanel />}
      </div>
    </CoachPage>
  );
}
