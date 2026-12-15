// ============================================================================
// COACH MESSAGES — tabbed hub: 1:1 threads + group chats
// Fresh Steel / Obsidian design system
// ============================================================================

import { ChevronRight, X } from 'lucide-react';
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
import { CoachPage, ListSkeleton, SectionError } from './_shared';
import { EMPTY_DASH } from './_sharedUtils';
import { formatDayLabel, formatTime, isSameLocalDay } from './messageTime';
import { useAsyncData } from './useAsyncData';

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

function UnreadPill({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span
      dir="ltr"
      aria-label={`${count} הודעות שלא נקראו`}
      className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-mono text-xs font-bold tabular-nums rounded-full leading-none shrink-0"
    >
      {count}
    </span>
  );
}

function PreviewMeta({
  body,
  at,
  unread = 0,
}: {
  body: string | null;
  at: string | null;
  unread?: number;
}) {
  const preview = body ? body.slice(0, 60) : null;
  const date =
    at && isSameLocalDay(at, new Date()) ? formatTime(at) : formatDayLabel(at) || EMPTY_DASH;
  const isInbound = unread > 0 && preview !== null;
  return (
    <div className="mt-0.5 font-body text-xs text-[var(--fs-muted)] flex gap-1.5 items-baseline">
      {preview ? (
        <span dir="auto" className="truncate flex-1">
          {isInbound && <span className="text-[var(--fs-accent-text)] font-bold me-1">חדש:</span>}
          {preview}
        </span>
      ) : (
        <span className="flex-1">אין הודעות עדיין</span>
      )}
      <span className="shrink-0 font-body text-xs tabular-nums">{date}</span>
    </div>
  );
}

function ThreadRow({
  label,
  body,
  at,
  unread,
  onClick,
}: {
  label: string;
  body: string | null;
  at: string | null;
  unread: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="focus-ring w-full flex items-center gap-3 px-4 py-3.5 text-start mb-2 min-h-[44px] bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)] cursor-pointer active:scale-[0.99] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--color-border-strong)]"
    >
      <div className="flex-1 min-w-0">
        <div className="font-body text-[15px] font-semibold text-[var(--fs-ink)]">
          <bdi>{label}</bdi>
        </div>
        <PreviewMeta body={body} at={at} unread={unread} />
      </div>
      <UnreadPill count={unread} />
      <ChevronRight
        size={18}
        className="text-[var(--fs-muted)] -scale-x-100 shrink-0"
        aria-hidden="true"
      />
    </button>
  );
}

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
    <div className="relative mb-3">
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
          className="focus-ring absolute end-0.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center size-11 bg-transparent border-0 text-[var(--fs-muted)] cursor-pointer rounded-full active:scale-[0.96] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

type Tab = 'personal' | 'groups';

const TAB_LABELS: Record<Tab, string> = { personal: 'אישי', groups: 'קבוצות' };
const TABS: Tab[] = ['personal', 'groups'];

const tabId = (t: Tab) => `coach-msgs-tab-${t}`;
const panelId = (t: Tab) => `coach-msgs-panel-${t}`;

function TabBar({ active, onChange }: { active: Tab; onChange: (t: Tab) => void }) {
  const isRTL = useIsRTL();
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
      className="flex mb-4 border-b-2 border-[var(--color-separator)]"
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
            className={`focus-ring flex-1 min-h-[44px] bg-transparent border-0 border-b-2 -mb-0.5 px-2 font-body text-sm cursor-pointer rounded-t-[var(--radius-sm)] transition-[color,border-color] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--fs-heading)] ${
              isActive
                ? 'border-b-[var(--fs-accent)] font-bold text-[var(--fs-heading)]'
                : 'border-b-transparent font-medium text-[var(--fs-muted)]'
            }`}
          >
            {TAB_LABELS[tab]}
          </button>
        );
      })}
    </div>
  );
}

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
      {hasQuery && (
        <output aria-live="polite" className="sr-only">
          {`נמצאו ${filtered.length} שיחות`}
        </output>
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
          <ThreadRow
            key={t.clientId}
            label={t.displayName}
            body={t.lastBody}
            at={t.lastAt}
            unread={t.unread}
            onClick={() => navigate(`/coach/messages/${t.clientId}`)}
          />
        ))
      )}
    </>
  );
}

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
      {hasQuery && (
        <output aria-live="polite" className="sr-only">
          {`נמצאו ${filtered.length} קבוצות`}
        </output>
      )}
      {filtered.length === 0 ? (
        <EmptyState illustration="search" size="small" title="אין קבוצות תואמות לחיפוש" />
      ) : (
        filtered.map((g) => (
          <ThreadRow
            key={g.groupId}
            label={g.name}
            body={g.lastBody}
            at={g.lastAt}
            unread={g.unread}
            onClick={() => navigate(`/coach/groups/${g.groupId}/chat`)}
          />
        ))
      )}
    </>
  );
}

export default function CoachMessages() {
  const [tab, setTab] = useState<Tab>('personal');

  return (
    <CoachPage title="הודעות">
      <PushRationaleCard audience="coach" />
      <TabBar active={tab} onChange={setTab} />
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: WAI-ARIA APG — a tabpanel with no intrinsically focusable children is given tabIndex=0 so keyboard users can reach and scroll its content. */}
      <div id={panelId(tab)} role="tabpanel" aria-labelledby={tabId(tab)} tabIndex={0}>
        {tab === 'personal' ? <PersonalPanel /> : <GroupsPanel />}
      </div>
    </CoachPage>
  );
}
