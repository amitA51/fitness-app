// Fresh Steel / Obsidian design system — audit log box (read-only, collapsed by default)

import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { type AuditEntry, listAudit } from '../../../services/coach/auditService';
import { InlineEmpty, ListSkeleton, Section, SectionError } from '../_shared';
import { formatDate } from '../_sharedUtils';
import { useAsyncData } from '../useAsyncData';

// Hebrew label maps — fall back to the raw value if unknown
const ACTION_LABEL: Record<string, string> = {
  insert: 'הוספה',
  create: 'יצירה',
  update: 'עדכון',
  delete: 'מחיקה',
  select: 'צפייה',
  schedule_workout: 'שיבוץ אימון',
  schedule_program_week: 'שיבוץ שבוע תוכנית',
  update_scheduled_workout: 'עדכון שיבוץ',
  delete_scheduled_workout: 'ביטול שיבוץ',
};

const TABLE_LABEL: Record<string, string> = {
  workout_templates: 'תוכנית אימון',
  workout_sessions: 'אימונים',
  workout_schedule: 'לוח אימונים',
  nutrition_logs: 'יומן תזונה',
  body_weight: 'משקל גוף',
  assignments: 'שיוך',
  coach_notes: 'הערת מאמן',
  reminders: 'תזכורת',
  body_stats: 'מדדי גוף',
  check_ins: 'צ׳ק-אין',
};

function entryLabel(entry: AuditEntry): string {
  const action = ACTION_LABEL[entry.action] ?? entry.action;
  const table = TABLE_LABEL[entry.tableName] ?? entry.tableName;
  return `${action} · ${table}`;
}

interface AuditListProps {
  subjectUserId: string;
}

function AuditList({ subjectUserId }: AuditListProps) {
  const {
    data: entries,
    loading,
    error,
    reload,
  } = useAsyncData<AuditEntry[]>(() => listAudit(subjectUserId), [], [subjectUserId]);

  if (loading) return <ListSkeleton rows={3} />;
  if (error) return <SectionError onRetry={reload} />;
  if (entries.length === 0) return <InlineEmpty>אין פעולות עדיין</InlineEmpty>;

  return (
    <>
      {entries.map((entry) => (
        <div
          key={entry.id}
          className="w-full flex items-center gap-3 px-4 py-3.5 text-start mb-2 min-h-[44px] bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)]"
        >
          <div className="flex-1 min-w-0">
            <div className="font-body text-[15px] font-semibold text-[var(--fs-ink)]">
              <bdi>{entryLabel(entry)}</bdi>
            </div>
            <div className="font-body text-xs text-[var(--fs-muted)]">
              <bdi dir="ltr">{formatDate(entry.createdAt)}</bdi>
              {entry.rowId && (
                <>
                  {' · מזהה: '}
                  <bdi dir="ltr" className="font-mono text-xs">
                    {entry.rowId}
                  </bdi>
                </>
              )}
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

export function AuditBox({ clientId }: { clientId: string }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <Section>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="focus-ring w-full flex items-center justify-between px-1 pb-2.5 min-h-[44px] bg-transparent border-0 cursor-pointer text-start rounded-[var(--radius-md)] transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
      >
        <span className="font-body text-xs font-bold text-[var(--fs-muted)]">יומן פעולות</span>
        <span
          aria-hidden="true"
          className={`inline-flex text-[var(--fs-muted)] transition-transform duration-150 ${
            expanded ? 'rotate-180' : ''
          }`}
        >
          <ChevronDown size={16} aria-hidden="true" />
        </span>
      </button>

      {expanded && <AuditList subjectUserId={clientId} />}
    </Section>
  );
}
