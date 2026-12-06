import { BookmarkPlus, CopyPlus, Flame, History, Pencil, Plus, Trash2 } from 'lucide-react';
import { memo, useMemo } from 'react';
import { Card } from '../../../components/ui/Card';
import EmptyState from '../../../components/ui/EmptyState';
import { SkeletonBox } from '../../../components/ui/SkeletonLoader';
import { MEAL_TYPE_ORDER, normalizeMealType } from '../../../constants/nutrition';
import {
  MEAL_TYPE_ICONS,
  MEAL_TYPE_LABELS,
  sumEntryMacros,
} from '../../../services/nutritionService';
import type { MealEntry, MealType } from '../../../types';

const fmt1 = (value: number): string => String(Math.round((value || 0) * 10) / 10);

export const EmptyMealState = memo(function EmptyMealState({
  onAdd,
  hasYesterdayMeals = false,
  onCopyYesterday,
}: {
  onAdd: () => void;
  hasYesterdayMeals?: boolean;
  onCopyYesterday?: () => void;
}) {
  return (
    <div className="space-y-3">
      <EmptyState
        icon={<Flame size={48} style={{ color: 'var(--fs-accent)' }} aria-hidden="true" />}
        title="עדיין לא תועדו ארוחות"
        description="הוסיפו את הארוחה הראשונה של היום כדי לעקוב אחר הקלוריות והמאקרו"
        action={{
          label: 'הוספת ארוחה',
          onClick: onAdd,
          icon: <Plus size={15} aria-hidden="true" />,
        }}
      />
      {hasYesterdayMeals && onCopyYesterday && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onCopyYesterday}
            className="focus-ring inline-flex items-center justify-center gap-2 active:scale-[0.98]"
            style={{
              minHeight: 44,
              padding: '10px 18px',
              borderRadius: 'var(--radius-full)',
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border)',
              color: 'var(--fs-accent-text)',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <History size={15} aria-hidden="true" />
            העתק מאתמול
          </button>
        </div>
      )}
    </div>
  );
});

export const MealEntryCard = memo(function MealEntryCard({
  entry,
  onDelete,
  onRepeat,
  onEdit,
  onSaveTemplate,
}: {
  entry: MealEntry;
  onDelete: (id: string) => void;
  /** Optional one-tap re-log of this entry onto the open day. */
  onRepeat?: (id: string) => void;
  /** Optional edit handler opening AddMealModal pre-filled with this entry. */
  onEdit?: (entry: MealEntry) => void;
  /** Optional save-as-template action for this entry's foods. */
  onSaveTemplate?: (entry: MealEntry) => void;
}) {
  // Eyebrow shows the logging time; the meal-type label lives on the group header.
  const time = entry.meals[0]?.time ?? '';
  const allFoods = entry.meals.flatMap((m) => m.foods);

  return (
    <Card variant="elevated" asymmetric className="magnetic-card" style={{ padding: 20 }}>
      <div className="flex items-start justify-between mb-2">
        <span
          className="eyebrow"
          dir="ltr"
          style={{
            color: 'var(--fs-accent-text)',
            fontFamily: 'var(--font-mono)',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {time}
        </span>
        <div className="flex items-center" style={{ marginInlineEnd: -8 }}>
          {onEdit && allFoods.length > 0 && (
            <button
              type="button"
              onClick={() => onEdit(entry)}
              className="w-11 h-11 flex items-center justify-center transition-colors active:scale-[0.92] focus-ring"
              style={{ color: 'var(--fs-muted)' }}
              aria-label="עריכת ארוחה"
            >
              <Pencil size={14} aria-hidden="true" />
            </button>
          )}
          {onSaveTemplate && allFoods.length > 0 && (
            <button
              type="button"
              onClick={() => onSaveTemplate(entry)}
              className="w-11 h-11 flex items-center justify-center transition-colors active:scale-[0.92] focus-ring"
              style={{ color: 'var(--fs-muted)' }}
              aria-label="שמירה כתבנית"
            >
              <BookmarkPlus size={14} aria-hidden="true" />
            </button>
          )}
          {onRepeat && (
            <button
              type="button"
              onClick={() => onRepeat(entry.id)}
              className="w-11 h-11 flex items-center justify-center transition-colors active:scale-[0.92] focus-ring"
              style={{ color: 'var(--fs-muted)' }}
              aria-label="רשמו שוב"
            >
              <CopyPlus size={14} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onDelete(entry.id)}
            className="w-11 h-11 flex items-center justify-center transition-colors active:scale-[0.92] focus-ring"
            style={{ color: 'var(--fs-muted)' }}
            aria-label="מחיקת ארוחה"
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      <h4
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: '20px',
          lineHeight: 1.15,
          color: 'var(--fs-ink)',
          marginBottom: '6px',
        }}
      >
        {entry.name}
      </h4>

      <div className="flex items-baseline gap-2 mb-3">
        <span
          dir="ltr"
          className="kinetic-number"
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: '34px',
            lineHeight: 0.95,
            color: 'var(--fs-ink)',
            letterSpacing: '-0.02em',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {Math.round(entry.totalMacros.calories)}
        </span>
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '12px',
            fontWeight: 600,
            color: 'var(--fs-muted)',
          }}
        >
          קק״ל
        </span>
      </div>

      {allFoods.length > 0 && (
        <div className="flex gap-2 flex-wrap mb-3">
          {allFoods.slice(0, 4).map((f) => (
            <span key={f.id} className="chip">
              {f.name}{' '}
              <span dir="ltr" className="kinetic-number">
                ×{f.servings}
              </span>
            </span>
          ))}
          {allFoods.length > 4 && (
            <span className="chip" dir="ltr">
              +{allFoods.length - 4}
            </span>
          )}
        </div>
      )}

      <div
        className="flex flex-wrap gap-x-3 gap-y-1 pt-3"
        style={{
          borderTop: '1px solid var(--color-border)',
          fontFamily: 'var(--font-body)',
          fontSize: '12px',
          color: 'var(--fs-ink)',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <span>
          חלבון{' '}
          <strong dir="ltr" className="kinetic-number">
            {fmt1(entry.totalMacros.protein)}
          </strong>{' '}
          ג׳
        </span>
        <span style={{ color: 'var(--fs-muted)' }} aria-hidden="true">
          ·
        </span>
        <span>
          פחמימות{' '}
          <strong dir="ltr" className="kinetic-number">
            {fmt1(entry.totalMacros.carbs)}
          </strong>{' '}
          ג׳
        </span>
        <span style={{ color: 'var(--fs-muted)' }} aria-hidden="true">
          ·
        </span>
        <span>
          שומן{' '}
          <strong dir="ltr" className="kinetic-number">
            {fmt1(entry.totalMacros.fat)}
          </strong>{' '}
          ג׳
        </span>
        {(entry.totalMacros.fiber ?? 0) > 0 && (
          <>
            <span style={{ color: 'var(--fs-muted)' }} aria-hidden="true">
              ·
            </span>
            <span>
              סיבים{' '}
              <strong dir="ltr" className="kinetic-number">
                {fmt1(entry.totalMacros.fiber ?? 0)}
              </strong>{' '}
              ג׳
            </span>
          </>
        )}
      </div>
    </Card>
  );
});

/**
 * Journal grouped by meal type. Each group shows a header with the meal-type
 * label, its icon, and a per-group calorie/macro summary, then the entries.
 */
export const GroupedMealLog = memo(function GroupedMealLog({
  entries,
  onDelete,
  onRepeat,
  onEdit,
  onSaveTemplate,
  hasYesterdayMeals = false,
  onCopyYesterday,
}: {
  entries: MealEntry[];
  onDelete: (id: string) => void;
  /** Optional re-log handler, forwarded to each entry card. */
  onRepeat?: (id: string) => void;
  /** Optional edit handler, forwarded to each entry card. */
  onEdit?: (entry: MealEntry) => void;
  /** Optional save-as-template handler, forwarded to each entry card. */
  onSaveTemplate?: (entry: MealEntry) => void;
  /** Show 1-tap "העתק מאתמול" action bar when yesterday had meals. */
  hasYesterdayMeals?: boolean;
  onCopyYesterday?: () => void;
}) {
  const groups = useMemo(() => {
    const byType = new Map<MealType, MealEntry[]>();
    for (const entry of entries) {
      const type = normalizeMealType(entry.meals[0]?.name);
      const list = byType.get(type) ?? [];
      list.push(entry);
      byType.set(type, list);
    }
    return MEAL_TYPE_ORDER.filter((t) => byType.has(t)).map((type) => {
      const groupEntries = byType.get(type) ?? [];
      return { type, entries: groupEntries, macros: sumEntryMacros(groupEntries) };
    });
  }, [entries]);

  return (
    <div className="space-y-5">
      {hasYesterdayMeals && onCopyYesterday && (
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={onCopyYesterday}
            className="focus-ring inline-flex items-center gap-1.5 active:scale-[0.98]"
            style={{
              minHeight: 44,
              padding: '6px 14px',
              borderRadius: 'var(--radius-full)',
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border)',
              color: 'var(--fs-accent-text)',
              fontFamily: 'var(--font-body)',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <History size={14} aria-hidden="true" />
            העתק מאתמול
          </button>
        </div>
      )}

      {groups.map((group) => {
        const Icon = MEAL_TYPE_ICONS[group.type];
        return (
          <section key={group.type} className="space-y-3" aria-label={MEAL_TYPE_LABELS[group.type]}>
            <div
              className="flex items-center justify-between gap-2 flex-wrap"
              style={{ borderBottom: '1px solid var(--color-border)', paddingBottom: 8 }}
            >
              <span
                className="flex items-center gap-2"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: 15,
                  color: 'var(--fs-ink)',
                }}
              >
                <Icon size={15} style={{ color: 'var(--fs-accent)' }} aria-hidden="true" />
                {MEAL_TYPE_LABELS[group.type]}
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  color: 'var(--fs-muted)',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span dir="ltr" className="kinetic-number">
                  {Math.round(group.macros.calories)}
                </span>{' '}
                קק״ל · חלבון{' '}
                <span dir="ltr" className="kinetic-number">
                  {fmt1(group.macros.protein)}
                </span>{' '}
                ג׳
              </span>
            </div>
            {group.entries.map((entry) => (
              <MealEntryCard
                key={entry.id}
                entry={entry}
                onDelete={onDelete}
                onRepeat={onRepeat}
                onEdit={onEdit}
                onSaveTemplate={onSaveTemplate}
              />
            ))}
          </section>
        );
      })}
    </div>
  );
});

/**
 * Placeholder shown while the day's entries load.
 */
export const MealLogSkeleton = memo(function MealLogSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-busy="true" aria-label="טוען ארוחות">
      {[0, 1].map((group) => (
        <div key={group} className="space-y-3">
          <div
            className="flex items-center justify-between"
            style={{ borderBottom: '1px solid var(--color-border)', paddingBottom: 8 }}
          >
            <SkeletonBox width={120} height={15} borderRadius="sm" />
            <SkeletonBox width={90} height={11} borderRadius="sm" />
          </div>
          <div
            className="magnetic-card"
            style={{
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-card)',
              padding: 20,
            }}
          >
            <SkeletonBox width="40%" height={14} borderRadius="sm" className="mb-3" />
            <SkeletonBox width="55%" height={32} borderRadius="sm" className="mb-3" />
            <SkeletonBox width="80%" height={12} borderRadius="sm" />
          </div>
        </div>
      ))}
    </div>
  );
});
