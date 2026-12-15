// ============================================================================
// ScheduleCalendar — per-client weekly planner for the coach
// Fresh Steel / Obsidian design system
// ============================================================================

import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { ExportCalendarButton } from '../../../components/calendar/ExportCalendarButton';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { showToast } from '../../../components/ui/GlobalToast';
import { Sheet } from '../../../components/ui/Sheet';
import { SkeletonBox } from '../../../components/ui/SkeletonLoader';
import { getClientTemplates } from '../../../services/coach/coachApi';
import {
  type ScheduledWorkout,
  deleteScheduledWorkout,
  getClientSchedule,
  scheduleWorkout,
  updateScheduledWorkout,
} from '../../../services/coach/scheduleService';
import type { WorkoutTemplate } from '../../../types';
import type { IcsEvent } from '../../../utils/icsExport';
import { SectionError } from '../_shared';
import { useAsyncData } from '../useAsyncData';

const WEEKDAY_LABEL: Record<number, string> = {
  0: 'ראשון',
  1: 'שני',
  2: 'שלישי',
  3: 'רביעי',
  4: 'חמישי',
  5: 'שישי',
  6: 'שבת',
};

const STATUS_META: Record<ScheduledWorkout['status'], { label: string; color: string }> = {
  planned: { label: 'מתוכנן', color: 'var(--fs-muted)' },
  done: { label: 'בוצע', color: 'var(--fs-accent-text)' },
  skipped: { label: 'דולג', color: 'var(--fs-warn)' },
};

const CALENDAR_SKELETON_KEYS = [
  'cal-0',
  'cal-1',
  'cal-2',
  'cal-3',
  'cal-4',
  'cal-5',
  'cal-6',
] as const;
const TEMPLATE_SKELETON_KEYS = ['tpl-0', 'tpl-1', 'tpl-2', 'tpl-3'] as const;

function toLocalDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Sunday of the week containing `d` (local time). */
function sundayOf(d: Date): Date {
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  t.setDate(t.getDate() - t.getDay());
  return t;
}

function addDaysDate(d: Date, days: number): Date {
  const t = new Date(d);
  t.setDate(t.getDate() + days);
  return t;
}

interface WeekDay {
  date: string;
  weekday: number;
  isToday: boolean;
}

function buildWeek(weekStart: Date, todayStr: string): WeekDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDaysDate(weekStart, i);
    const date = toLocalDateString(d);
    return { date, weekday: d.getDay(), isToday: date === todayStr };
  });
}

function shortDate(dateStr: string): string {
  const [, m, d] = dateStr.split('-');
  return `${d}/${m}`;
}

function StatusChip({ status }: { status: ScheduledWorkout['status'] }) {
  const meta = STATUS_META[status];
  return (
    <span
      className="font-body text-xs font-semibold rounded-full px-2 py-0.5 whitespace-nowrap"
      style={{
        color: meta.color,
        border: `1px solid color-mix(in srgb, ${meta.color} 38%, var(--color-border))`,
      }}
    >
      {meta.label}
    </span>
  );
}

function CalendarSkeleton() {
  return (
    <output aria-busy="true" aria-label="טוען יומן" className="block space-y-2">
      {CALENDAR_SKELETON_KEYS.map((slot) => (
        <SkeletonBox key={slot} height={64} width="100%" />
      ))}
    </output>
  );
}

interface DayCardProps {
  day: WeekDay;
  items: ScheduledWorkout[];
  onAdd: (date: string) => void;
  onOpenItem: (item: ScheduledWorkout) => void;
}

function DayCard({ day, items, onAdd, onOpenItem }: DayCardProps) {
  return (
    <div
      className={`px-3 py-2.5 mb-2 bg-[var(--fs-surface)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)] ${
        day.isToday ? 'border border-[var(--fs-accent)]' : 'border border-[var(--color-border)]'
      }`}
    >
      <div className={`flex items-center justify-between ${items.length ? 'mb-2' : ''}`}>
        <span className="font-body text-[13px] font-bold text-[var(--fs-ink)]">
          {WEEKDAY_LABEL[day.weekday]}{' '}
          <span dir="ltr" className="text-[var(--fs-muted)] font-mono">
            {shortDate(day.date)}
          </span>
        </span>
        <button
          type="button"
          onClick={() => onAdd(day.date)}
          aria-label={`הוספת אימון ל${WEEKDAY_LABEL[day.weekday]}`}
          className="focus-ring size-11 inline-flex items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--fs-bg)] text-[var(--fs-accent-text)] cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
        >
          <Plus size={16} aria-hidden="true" />
        </button>
      </div>

      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onOpenItem(item)}
          className="focus-ring w-full flex items-center gap-2 text-start px-2.5 py-2 mt-1.5 min-h-[44px] bg-[var(--fs-bg)] border border-[var(--color-border)] rounded-[var(--radius-md)] cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
        >
          <span className="flex-1 min-w-0 font-body text-sm text-[var(--fs-ink)]">
            <bdi>{item.title?.trim() || 'אימון'}</bdi>
          </span>
          <StatusChip status={item.status} />
        </button>
      ))}
    </div>
  );
}

function TemplatePickerSheet({
  isOpen,
  onClose,
  clientId,
  onPick,
}: {
  isOpen: boolean;
  onClose: () => void;
  clientId: string;
  onPick: (template: WorkoutTemplate) => void;
}) {
  const {
    data: templates,
    loading,
    error,
    reload,
  } = useAsyncData<WorkoutTemplate[]>(
    () => (isOpen ? getClientTemplates(clientId, { throwOnError: true }) : Promise.resolve([])),
    [],
    [isOpen, clientId]
  );

  return (
    <Sheet isOpen={isOpen} onClose={onClose} title="בחירת אימון לתוכנית">
      {loading ? (
        <output aria-busy="true" aria-label="טוען תבניות" className="block space-y-2">
          {TEMPLATE_SKELETON_KEYS.map((slot) => (
            <SkeletonBox key={slot} height={48} width="100%" />
          ))}
        </output>
      ) : error ? (
        <SectionError onRetry={reload} />
      ) : templates.length === 0 ? (
        <p className="font-body text-sm text-[var(--fs-muted)] text-center px-4 py-5 m-0">
          למתאמן עדיין אין תבניות אימון. צרו תבנית ושייכו אותה לפני קביעת מועד.
        </p>
      ) : (
        <div className="space-y-2">
          {templates.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onPick(t)}
              className="focus-ring w-full text-start px-3.5 py-3 min-h-[44px] bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-md)] font-body text-[15px] font-semibold text-[var(--fs-ink)] cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
            >
              <bdi>{t.name}</bdi>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

function ActionButton({
  label,
  onClick,
  tone = 'default',
}: {
  label: string;
  onClick: () => void;
  tone?: 'default' | 'danger';
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`focus-ring w-full text-start px-3.5 py-3 mb-2 min-h-[44px] bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-md)] font-body text-[15px] font-semibold cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] ${
        tone === 'danger' ? 'text-[var(--color-error-fg)]' : 'text-[var(--fs-ink)]'
      }`}
    >
      {label}
    </button>
  );
}

function ItemActionSheet({
  item,
  onClose,
  onStatus,
  onMove,
  onDelete,
}: {
  item: ScheduledWorkout;
  onClose: () => void;
  onStatus: (status: ScheduledWorkout['status']) => void;
  onMove: (deltaDays: number) => void;
  onDelete: () => void;
}) {
  return (
    <Sheet isOpen onClose={onClose} title={item.title?.trim() || 'אימון מתוכנן'}>
      <ActionButton label="סימון כבוצע" onClick={() => onStatus('done')} />
      <ActionButton label="סימון כדולג" onClick={() => onStatus('skipped')} />
      {item.status !== 'planned' && (
        <ActionButton label="החזרה למתוכנן" onClick={() => onStatus('planned')} />
      )}
      <div className="flex gap-2 mb-2">
        <ActionButton label="הקדמה ביום" onClick={() => onMove(-1)} />
        <ActionButton label="דחייה ביום" onClick={() => onMove(1)} />
      </div>
      <ActionButton label="מחיקה" tone="danger" onClick={onDelete} />
    </Sheet>
  );
}

export function ScheduleCalendar({
  clientId,
  refreshKey = 0,
}: {
  clientId: string;
  refreshKey?: number;
}) {
  const todayStr = useMemo(() => toLocalDateString(new Date()), []);
  const [weekOffset, setWeekOffset] = useState(0);
  const [addDate, setAddDate] = useState<string | null>(null);
  const [activeItem, setActiveItem] = useState<ScheduledWorkout | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ScheduledWorkout | null>(null);

  const weekStart = useMemo(() => {
    const base = sundayOf(new Date());
    return addDaysDate(base, weekOffset * 7);
  }, [weekOffset]);

  const fromDate = useMemo(() => toLocalDateString(weekStart), [weekStart]);
  const toDate = useMemo(() => toLocalDateString(addDaysDate(weekStart, 6)), [weekStart]);
  const week = useMemo(() => buildWeek(weekStart, todayStr), [weekStart, todayStr]);

  const {
    data: schedule,
    loading,
    error,
    reload,
  } = useAsyncData<ScheduledWorkout[]>(
    () => getClientSchedule(clientId, fromDate, toDate, { throwOnError: true }),
    [],
    [clientId, fromDate, toDate, refreshKey]
  );

  const itemsByDate = useMemo(() => {
    const map = new Map<string, ScheduledWorkout[]>();
    for (const item of schedule) {
      const bucket = map.get(item.scheduledDate);
      if (bucket) bucket.push(item);
      else map.set(item.scheduledDate, [item]);
    }
    return map;
  }, [schedule]);

  const icsEvents = useMemo<IcsEvent[]>(
    () =>
      schedule.map((w) => ({
        uid: w.id,
        title: w.title?.trim() || 'אימון מתוכנן',
        start: `${w.scheduledDate}T08:00:00`,
      })),
    [schedule]
  );

  const handlePick = useCallback(
    async (template: WorkoutTemplate) => {
      if (!addDate) return;
      const date = addDate;
      setAddDate(null);
      const { error: err } = await scheduleWorkout(clientId, {
        templateId: template.id,
        scheduledDate: date,
        title: template.name,
      });
      if (err) showToast('לא ניתן לשבץ את האימון', 'error');
      else showToast('האימון שובץ ליומן');
      reload();
    },
    [addDate, clientId, reload]
  );

  const handleStatus = useCallback(
    async (status: ScheduledWorkout['status']) => {
      const item = activeItem;
      if (!item) return;
      setActiveItem(null);
      const { error: err } = await updateScheduledWorkout(item.id, { status });
      if (err) {
        showToast('לא ניתן לעדכן את האימון', 'error');
        return;
      }
      showToast('האימון עודכן');
      reload();
    },
    [activeItem, reload]
  );

  const handleMove = useCallback(
    async (deltaDays: number) => {
      const item = activeItem;
      if (!item) return;
      setActiveItem(null);
      const moved = toLocalDateString(
        addDaysDate(new Date(`${item.scheduledDate}T00:00:00`), deltaDays)
      );
      const { error: err } = await updateScheduledWorkout(item.id, { scheduledDate: moved });
      if (err) {
        showToast('לא ניתן להעביר את האימון', 'error');
        return;
      }
      showToast('האימון הועבר');
      reload();
    },
    [activeItem, reload]
  );

  const handleDelete = useCallback(async () => {
    const item = pendingDelete;
    if (!item) return;
    setPendingDelete(null);
    const { error: err } = await deleteScheduledWorkout(item.id);
    if (err) {
      showToast('לא ניתן למחוק את האימון', 'error');
      return;
    }
    showToast('האימון נמחק');
    reload();
  }, [pendingDelete, reload]);

  return (
    <div dir="rtl">
      <div className="flex flex-col gap-2 mb-3">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setWeekOffset((o) => o - 1)}
            aria-label="שבוע קודם"
            className="focus-ring size-11 inline-flex items-center justify-center rounded-[var(--radius-md)] text-[var(--fs-ink)] cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
          <span className="font-mono text-xs text-[var(--fs-muted)] tracking-[-0.01em]">
            <bdi dir="ltr">
              {shortDate(fromDate)} – {shortDate(toDate)}
            </bdi>
          </span>
          <button
            type="button"
            onClick={() => setWeekOffset((o) => o + 1)}
            aria-label="שבוע הבא"
            className="focus-ring size-11 inline-flex items-center justify-center rounded-[var(--radius-md)] text-[var(--fs-ink)] cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
        </div>
        {!loading && !error && (
          <div className="flex justify-start">
            <ExportCalendarButton
              events={icsEvents}
              filename={`sparkos-schedule-${fromDate}`}
              label="ייצוא שבוע ליומן"
            />
          </div>
        )}
      </div>

      {loading ? (
        <CalendarSkeleton />
      ) : error ? (
        <SectionError onRetry={reload} />
      ) : (
        week.map((day) => (
          <DayCard
            key={day.date}
            day={day}
            items={itemsByDate.get(day.date) ?? []}
            onAdd={setAddDate}
            onOpenItem={setActiveItem}
          />
        ))
      )}

      <TemplatePickerSheet
        isOpen={addDate !== null}
        onClose={() => setAddDate(null)}
        clientId={clientId}
        onPick={handlePick}
      />

      {activeItem && (
        <ItemActionSheet
          item={activeItem}
          onClose={() => setActiveItem(null)}
          onStatus={handleStatus}
          onMove={handleMove}
          onDelete={() => {
            setPendingDelete(activeItem);
            setActiveItem(null);
          }}
        />
      )}

      <ConfirmDialog
        isOpen={pendingDelete !== null}
        variant="danger"
        title="מחיקת אימון מהיומן"
        description="האימון יוסר מהיומן של המתאמן. אפשר לשבץ אותו מחדש בכל עת."
        confirmLabel="מחיקה"
        onConfirm={handleDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}

export default ScheduleCalendar;
