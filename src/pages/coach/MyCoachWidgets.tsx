// ============================================================================
// MY COACH — cohesive UI sub-components (summary ribbon, connect card, lists, filters)
// ============================================================================

import { ClipboardList, KeyRound, MessageSquare, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import type { CoachClient, GroupThreadSummary } from '../../types/coach';
import { Section } from './_shared';
import { EMPTY_DASH, formatDate } from './_sharedUtils';

export type AssignmentFilter = 'all' | 'open' | 'acked';

const unreadLabel = (n: number): string =>
  n === 1 ? 'הודעה אחת שלא נקראה' : `${n} הודעות שלא נקראו`;

function UnreadBadge({ count }: { count: number }) {
  return (
    <span
      aria-hidden="true"
      data-testid="coach-unread-badge"
      className="absolute -top-2 -end-2.5 min-w-[20px] h-5 px-1 inline-flex items-center justify-center bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border-[1.5px] border-[var(--fs-surface)] font-mono text-xs font-bold tabular-nums rounded-full leading-none"
    >
      <span dir="ltr">{count > 9 ? '9+' : count}</span>
    </span>
  );
}

interface ConnectSectionProps {
  isConnected: boolean;
  code: string;
  connectError: string | null;
  busy: boolean;
  onCodeChange: (value: string) => void;
  onConnect: () => void;
}

export function MyCoachConnectSection({
  isConnected,
  code,
  connectError,
  busy,
  onCodeChange,
  onConnect,
}: ConnectSectionProps) {
  const fields = (
    <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
      <div className="flex-1 min-w-0">
        <Input
          label="קוד הזמנה"
          value={code}
          error={connectError ?? undefined}
          onChange={(e) => onCodeChange(e.target.value.toUpperCase())}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onConnect();
            }
          }}
          placeholder="ABC123"
          dir="ltr"
          aria-label="קוד הזמנה"
          className={`rounded-xl min-h-[48px] text-base font-mono text-start ${
            connectError
              ? 'border-2 border-[var(--color-error)]'
              : 'border border-[var(--color-border-strong)]'
          }`}
        />
      </div>
      <Button
        type="button"
        variant="primary"
        isLoading={busy}
        disabled={!code.trim()}
        onClick={onConnect}
        className="shrink-0 whitespace-nowrap min-h-[48px]"
      >
        חיבור
      </Button>
    </div>
  );

  if (isConnected) {
    return (
      <Section title="חיבור למאמן נוסף">
        <div className="rounded-[var(--radius-2xl)] p-4 bg-[var(--fs-surface)] border border-[var(--color-border)] shadow-[var(--shadow-card)]">
          {fields}
        </div>
      </Section>
    );
  }

  return (
    <Section title="חיבור למאמן">
      <div data-atmo="readiness" className="atmo-hero-card space-y-3.5">
        <span className="atmo-pill">
          <KeyRound size={13} aria-hidden="true" />
          הצטרפות לליווי אישי
        </span>
        <p className="m-0 text-sm leading-relaxed text-[var(--fs-ink)] font-body">
          קיבלתם קוד הזמנה מהמאמן? הזינו אותו כאן כדי לקבל תוכניות אימון, יעדי תזונה וליווי שוטף.
        </p>
        {fields}
      </div>
    </Section>
  );
}

export function MyCoachSummaryRibbon({
  coachesCount,
  assignmentsLoading,
  openAssignmentsCount,
  totalUnread,
}: {
  coachesCount: number;
  assignmentsLoading: boolean;
  openAssignmentsCount: number;
  totalUnread: number;
}) {
  return (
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

      <dl className="atmo-kpi-tray m-0" aria-label="נתוני ליווי">
        <div className="atmo-kpi-cell">
          <dt className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--fs-muted)] font-body">
            <Users size={12} aria-hidden="true" />
            {coachesCount === 1 ? 'מאמן' : 'מאמנים'}
          </dt>
          <dd
            dir="ltr"
            className="m-0 kinetic-number tabular-nums text-xl font-bold font-display text-[var(--fs-ink)]"
          >
            {coachesCount}
          </dd>
        </div>

        <div className="atmo-kpi-cell">
          <dt className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--fs-muted)] font-body">
            <ClipboardList size={12} aria-hidden="true" />
            משימות פתוחות
          </dt>
          <dd
            dir="ltr"
            className="m-0 kinetic-number tabular-nums text-xl font-bold font-display text-[var(--fs-ink)]"
          >
            {assignmentsLoading ? EMPTY_DASH : openAssignmentsCount}
          </dd>
        </div>

        <div className="atmo-kpi-cell">
          <dt className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--fs-muted)] font-body">
            <MessageSquare size={12} aria-hidden="true" />
            הודעות חדשות
          </dt>
          <dd
            dir="ltr"
            className={`m-0 kinetic-number tabular-nums text-xl font-bold font-display ${
              totalUnread > 0 ? 'text-[var(--atmo-text)]' : 'text-[var(--fs-ink)]'
            }`}
          >
            {totalUnread}
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function MyCoachCoachesList({
  coaches,
  unreadByCoach,
  onMessage,
  onDisconnect,
}: {
  coaches: readonly CoachClient[];
  unreadByCoach: Record<string, number>;
  onMessage: (coachId: string) => void;
  onDisconnect: (linkId: string) => void;
}) {
  return (
    <>
      {coaches.map((c) => {
        const unread = unreadByCoach[c.coachId] ?? 0;
        const coachDisplayName = c.coachProfile?.displayName ?? 'מאמן';
        return (
          <div
            key={c.id}
            className="w-full min-h-[56px] flex items-center justify-between gap-3 px-4 py-3.5 mb-2 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] text-[var(--fs-ink)] text-start shadow-[var(--elevation-1)]"
          >
            <div className="min-w-0 flex-1">
              <div className="font-body text-[15px] font-semibold text-[var(--fs-ink)] leading-snug">
                <bdi>{coachDisplayName}</bdi>
              </div>
              <div className="font-body text-xs text-[var(--fs-muted)] mt-0.5">
                בליווי מאז{' '}
                <span dir="ltr" className="kinetic-number tabular-nums">
                  {formatDate(c.consentAt ?? c.createdAt)}
                </span>
              </div>
            </div>
            <div className="flex gap-2 items-center shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={
                  unread > 0 ? `שליחת הודעה למאמן, ${unreadLabel(unread)}` : 'שליחת הודעה למאמן'
                }
                onClick={() => onMessage(c.coachId)}
                className="shrink-0"
              >
                <span className="relative inline-flex">
                  <MessageSquare size={16} aria-hidden="true" />
                  {unread > 0 && <UnreadBadge count={unread} />}
                </span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`ניתוק מהמאמן ${coachDisplayName}`}
                className="whitespace-nowrap text-[var(--fs-muted)] min-h-[44px]"
                onClick={() => onDisconnect(c.id)}
              >
                ניתוק
              </Button>
            </div>
          </div>
        );
      })}
    </>
  );
}

export function MyCoachGroupsList({
  groups,
  onOpenGroup,
}: {
  groups: readonly GroupThreadSummary[];
  onOpenGroup: (groupId: string) => void;
}) {
  return (
    <>
      {groups.map((g) => (
        <button
          key={g.groupId}
          type="button"
          onClick={() => onOpenGroup(g.groupId)}
          className="focus-ring w-full min-h-[56px] flex items-center justify-between gap-3 px-4 py-3.5 mb-2 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] text-[var(--fs-ink)] text-start shadow-[var(--elevation-1)] cursor-pointer transition-[background-color,border-color,transform] duration-150 active:scale-[0.99] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
        >
          <div className="min-w-0 flex-1">
            <div className="font-body text-[15px] font-semibold text-[var(--fs-ink)] leading-snug">
              <bdi>{g.name}</bdi>
            </div>
            <div className="font-body text-xs text-[var(--fs-muted)] mt-0.5 flex gap-2 items-baseline">
              {g.lastBody && (
                <span dir="auto" className="flex-1 min-w-0 truncate">
                  {g.lastBody.length > 60 ? `${g.lastBody.slice(0, 60)}…` : g.lastBody}
                </span>
              )}
              <span dir="ltr" className="kinetic-number tabular-nums whitespace-nowrap shrink-0">
                {formatDate(g.lastAt)}
              </span>
            </div>
          </div>
          {g.unread > 0 && (
            <span
              dir="ltr"
              className="kinetic-number tabular-nums bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] rounded-full font-mono text-xs font-bold px-2 py-0.5 min-w-[24px] h-6 inline-flex items-center justify-center text-center shrink-0"
              aria-label={unreadLabel(g.unread)}
            >
              {g.unread}
            </span>
          )}
        </button>
      ))}
    </>
  );
}

export function MyCoachFilterBar({
  value,
  totalCount,
  openCount,
  ackedCount,
  onChange,
}: {
  value: AssignmentFilter;
  totalCount: number;
  openCount: number;
  ackedCount: number;
  onChange: (next: AssignmentFilter) => void;
}) {
  const tabs: readonly { id: AssignmentFilter; label: string; count: number }[] = [
    { id: 'all', label: 'הכול', count: totalCount },
    { id: 'open', label: 'פתוחות', count: openCount },
    { id: 'acked', label: 'טופלו', count: ackedCount },
  ];

  return (
    <fieldset className="border-0 p-0 m-0 flex flex-wrap gap-2 mb-3">
      <legend className="sr-only">סינון פריטים מהמאמן</legend>
      {tabs.map((tab) => {
        const active = value === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(tab.id)}
            className={`focus-ring inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full font-body text-sm font-semibold cursor-pointer whitespace-nowrap border-[1.5px] transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 ${
              active
                ? 'bg-[var(--nav-pill-bg)] text-[var(--nav-pill-text)] border-[var(--fs-accent)]'
                : 'bg-[var(--fs-surface)] text-[var(--fs-ink)] border-[var(--color-border-strong)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]'
            }`}
          >
            <span>{tab.label}</span>
            <span dir="ltr" className="kinetic-number tabular-nums text-xs">
              {tab.count}
            </span>
          </button>
        );
      })}
    </fieldset>
  );
}
