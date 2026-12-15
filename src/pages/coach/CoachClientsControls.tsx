// ============================================================================
// COACH CLIENTS — bulk nudge bar, filter/sort controls & paused clients list
// ============================================================================

import { Check } from 'lucide-react';
import { type ReactNode, useCallback, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import type { RosterBucket } from '../../services/coach/coachAnalytics';
import type { CoachClient } from '../../types/coach';
import { QuickReplyBar } from './QuickReplyBar';
import { ListRow, Section } from './_shared';
import { formatDate } from './_sharedUtils';
import { RosterBucketChips } from './rosterPrimitives';

export type SortMode = 'attention' | 'name' | 'activity';
export type CommandFilter = 'needs_attention' | 'due_today' | 'trained_today';

const COMMAND_FILTER_LABEL: Record<CommandFilter, string> = {
  needs_attention: 'דורשים תשומת לב',
  due_today: 'מתוכננים להיום',
  trained_today: 'כבר התאמנו היום',
};

export function SortButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-[color,transform] duration-150 inline-flex items-center min-h-[44px] px-1 py-2.5 bg-transparent border-0 cursor-pointer rounded-[var(--radius-sm)] font-body text-[13px] ${
        active
          ? 'font-bold underline underline-offset-[3px] text-[var(--fs-heading)]'
          : 'font-medium no-underline text-[var(--fs-muted)]'
      }`}
    >
      {children}
    </button>
  );
}

export function ClientsFilterBar({
  loading,
  error,
  hasRows,
  bucketCounts,
  activeBucket,
  commandFilter,
  search,
  allTags,
  activeTag,
  sort,
  hasFilter,
  filteredCount,
  totalCount,
  onBucketChange,
  onSearchChange,
  onTagChange,
  onSortChange,
  onClearFilter,
}: {
  loading: boolean;
  error: string | null;
  hasRows: boolean;
  bucketCounts: Record<RosterBucket, number>;
  activeBucket: RosterBucket | null;
  commandFilter: CommandFilter | null;
  search: string;
  allTags: string[];
  activeTag: string | null;
  sort: SortMode;
  hasFilter: boolean;
  filteredCount: number;
  totalCount: number;
  onBucketChange: (next: RosterBucket | null) => void;
  onSearchChange: (next: string) => void;
  onTagChange: (next: string | null) => void;
  onSortChange: (next: SortMode) => void;
  onClearFilter: () => void;
}) {
  return (
    <>
      {!loading && !error && hasRows && (
        <div className="mb-3">
          <RosterBucketChips
            counts={bucketCounts}
            active={activeBucket}
            onChange={onBucketChange}
          />
        </div>
      )}
      {commandFilter && (
        <div className="flex items-center gap-2 mb-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--nav-pill-bg)] text-[var(--nav-pill-text)] border border-[var(--fs-accent)] font-body text-xs font-semibold">
            סינון: {COMMAND_FILTER_LABEL[commandFilter]}
          </span>
        </div>
      )}
      {hasRows && (
        <div className="mb-2">
          <Input
            type="text"
            dir="rtl"
            placeholder="חיפוש לפי שם…"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            aria-label="חיפוש מתאמן לפי שם"
          />
        </div>
      )}
      {allTags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {allTags.map((tag) => {
            const isSelected = activeTag === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => onTagChange(isSelected ? null : tag)}
                aria-pressed={isSelected}
                className={`focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 inline-flex items-center gap-1 min-h-[44px] px-3 py-2 font-body text-xs font-semibold rounded-full cursor-pointer ${
                  isSelected
                    ? 'border-2 border-[var(--fs-accent)] bg-[var(--nav-pill-bg)] text-[var(--nav-pill-text)]'
                    : 'border border-[var(--color-border-strong)] bg-[var(--fs-surface)] text-[var(--fs-ink)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]'
                }`}
              >
                {isSelected && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                {tag}
              </button>
            );
          })}
        </div>
      )}
      {hasRows && (
        <div className="flex gap-3 mb-3">
          <SortButton active={sort === 'attention'} onClick={() => onSortChange('attention')}>
            תשומת לב
          </SortButton>
          <SortButton active={sort === 'name'} onClick={() => onSortChange('name')}>
            שם
          </SortButton>
          <SortButton active={sort === 'activity'} onClick={() => onSortChange('activity')}>
            פעילות אחרונה
          </SortButton>
        </div>
      )}
      {!loading && !error && hasRows && hasFilter && (
        <div className="flex items-center justify-between mb-2">
          <span aria-live="polite" className="font-body text-xs text-[var(--fs-muted)]">
            <bdi dir="ltr">
              {filteredCount}/{totalCount}
            </bdi>{' '}
            תואמים
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={onClearFilter}>
            ניקוי הסינון
          </Button>
        </div>
      )}
    </>
  );
}

export function PausedClientsSection({
  paused,
  resumingId,
  onResume,
}: {
  paused: CoachClient[];
  resumingId: string | null;
  onResume: (link: CoachClient) => void;
}) {
  if (paused.length === 0) return null;
  return (
    <Section title="מושהים">
      <p className="font-body text-[13px] leading-[1.6] text-[var(--fs-muted)] mt-0 mb-2">
        מתאמנים מושהים לא תופסים מקום, והנתונים שלהם סגורים בפניכם עד שתחדשו.
      </p>
      {paused.map((link) => {
        const name = link.clientProfile?.displayName ?? 'מתאמן';
        return (
          <ListRow
            key={link.id}
            label={name}
            meta={`מושהה · מחובר מאז ${formatDate(link.consentAt ?? link.createdAt)}`}
          >
            <Button
              type="button"
              variant="secondary"
              size="sm"
              isLoading={resumingId === link.id}
              disabled={resumingId !== null && resumingId !== link.id}
              aria-label={`חידוש ${name}`}
              onClick={() => onResume(link)}
            >
              חידוש
            </Button>
          </ListRow>
        );
      })}
    </Section>
  );
}

export function BulkNudgeBar({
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
      className="fixed inset-x-0 bottom-0 z-20 px-5 pt-3 bg-[var(--fs-bg)] border-t border-[var(--color-border)]"
      style={{ paddingBlockEnd: 'calc(12px + env(safe-area-inset-bottom))' }}
    >
      <p className="font-body text-xs font-semibold text-[var(--fs-muted)] mt-0 mb-1.5">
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
          className="focus-ring flex-1 px-3 py-2 min-h-[44px] max-h-[120px] resize-none bg-[var(--fs-surface)] border border-[var(--color-border-strong)] rounded-[var(--radius-xl)] text-[var(--fs-ink)] font-body text-base text-start"
        />
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={handleSend}
          isLoading={sending}
          disabled={!canSend}
          className="shrink-0 min-h-[44px] whitespace-nowrap motion-safe:active:scale-[0.98]"
        >
          שלחו תזכורת לנבחרים
        </Button>
      </div>
    </div>
  );
}
