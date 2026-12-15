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
import type { MacroNutrients, MealEntry, MealType } from '../../../types';
import '../nutrition.css';

const fmt1 = (value: number): string => String(Math.round((value || 0) * 10) / 10);

const EMPTY_FLAME_ICON = (
  <Flame size={48} style={{ color: 'var(--fs-accent)' }} aria-hidden="true" />
);
const EMPTY_PLUS_ICON = <Plus size={15} aria-hidden="true" />;

export const EmptyMealState = memo(function EmptyMealState({
  onAdd,
  hasYesterdayMeals = false,
  onCopyYesterday,
}: {
  onAdd: () => void;
  hasYesterdayMeals?: boolean;
  onCopyYesterday?: () => void;
}) {
  const emptyAction = useMemo(
    () => ({
      label: 'הוספת ארוחה',
      onClick: onAdd,
      icon: EMPTY_PLUS_ICON,
    }),
    [onAdd]
  );

  return (
    <div className="space-y-3">
      <EmptyState
        icon={EMPTY_FLAME_ICON}
        title="עדיין לא תועדו ארוחות"
        description="הוסיפו את הארוחה הראשונה של היום כדי לעקוב אחר הקלוריות והמאקרו"
        action={emptyAction}
      />
      {hasYesterdayMeals && onCopyYesterday ? (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onCopyYesterday}
            className="nut-copy-yesterday-btn focus-ring inline-flex items-center justify-center gap-2 active:scale-[0.98] motion-reduce:active:scale-100"
          >
            <History size={15} aria-hidden="true" />
            העתק מאתמול
          </button>
        </div>
      ) : null}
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
  onRepeat?: ((id: string) => void) | undefined;
  /** Optional edit handler opening AddMealModal pre-filled with this entry. */
  onEdit?: ((entry: MealEntry) => void) | undefined;
  /** Optional save-as-template action for this entry's foods. */
  onSaveTemplate?: ((entry: MealEntry) => void) | undefined;
}) {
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
          {onEdit && allFoods.length > 0 ? (
            <button
              type="button"
              onClick={() => onEdit(entry)}
              className="size-11 flex items-center justify-center transition-colors active:scale-[0.92] motion-reduce:active:scale-100 focus-ring"
              style={{ color: 'var(--fs-muted)' }}
              aria-label="עריכת ארוחה"
            >
              <Pencil size={14} aria-hidden="true" />
            </button>
          ) : null}
          {onSaveTemplate && allFoods.length > 0 ? (
            <button
              type="button"
              onClick={() => onSaveTemplate(entry)}
              className="size-11 flex items-center justify-center transition-colors active:scale-[0.92] motion-reduce:active:scale-100 focus-ring"
              style={{ color: 'var(--fs-muted)' }}
              aria-label="שמירה כתבנית"
            >
              <BookmarkPlus size={14} aria-hidden="true" />
            </button>
          ) : null}
          {onRepeat ? (
            <button
              type="button"
              onClick={() => onRepeat(entry.id)}
              className="size-11 flex items-center justify-center transition-colors active:scale-[0.92] motion-reduce:active:scale-100 focus-ring"
              style={{ color: 'var(--fs-muted)' }}
              aria-label="רשמו שוב"
            >
              <CopyPlus size={14} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onDelete(entry.id)}
            className="size-11 flex items-center justify-center transition-colors active:scale-[0.92] motion-reduce:active:scale-100 focus-ring"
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
          fontSize: 20,
          lineHeight: 1.15,
          color: 'var(--fs-ink)',
          marginBottom: 6,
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
            fontSize: 34,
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
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--fs-muted)',
          }}
        >
          קק״ל
        </span>
      </div>

      {allFoods.length > 0 ? (
        <div className="flex gap-2 flex-wrap mb-3">
          {allFoods.slice(0, 4).map((f) => (
            <span key={f.id} className="chip">
              {f.name}{' '}
              <span dir="ltr" className="kinetic-number">
                ×{f.servings}
              </span>
            </span>
          ))}
          {allFoods.length > 4 ? (
            <span className="chip" dir="ltr">
              +{allFoods.length - 4}
            </span>
          ) : null}
        </div>
      ) : null}

      <div
        className="flex flex-wrap gap-x-3 gap-y-1 pt-3"
        style={{
          borderTop: '1px solid var(--color-border)',
          fontFamily: 'var(--font-body)',
          fontSize: 12,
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
        {(entry.totalMacros.fiber ?? 0) > 0 ? (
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
        ) : null}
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
  onRepeat?: (id: string) => void;
  onEdit?: (entry: MealEntry) => void;
  onSaveTemplate?: (entry: MealEntry) => void;
  hasYesterdayMeals?: boolean;
  onCopyYesterday?: () => void;
}) {
  const groups = useMemo(() => {
    const byType = new Map<MealType, MealEntry[]>();
    for (const entry of entries) {
      const type = normalizeMealType(entry.meals[0]?.name);
      const list = byType.get(type);
      if (list) {
        list.push(entry);
      } else {
        byType.set(type, [entry]);
      }
    }
    const ordered: { type: MealType; entries: MealEntry[]; macros: MacroNutrients }[] = [];
    for (const type of MEAL_TYPE_ORDER) {
      const groupEntries = byType.get(type);
      if (groupEntries && groupEntries.length > 0) {
        ordered.push({ type, entries: groupEntries, macros: sumEntryMacros(groupEntries) });
      }
    }
    return ordered;
  }, [entries]);

  return (
    <div className="space-y-5">
      {hasYesterdayMeals && onCopyYesterday ? (
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={onCopyYesterday}
            className="nut-copy-yesterday-btn nut-copy-yesterday-btn--compact focus-ring inline-flex items-center gap-1.5 active:scale-[0.98] motion-reduce:active:scale-100"
          >
            <History size={14} aria-hidden="true" />
            העתק מאתמול
          </button>
        </div>
      ) : null}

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

const SKELETON_GROUPS = [0, 1] as const;

/**
 * Placeholder shown while the day's entries load.
 */
export const MealLogSkeleton = memo(function MealLogSkeleton() {
  return (
    <output className="block space-y-5" aria-busy="true" aria-label="טוען ארוחות">
      {SKELETON_GROUPS.map((group) => (
        <div key={group} className="space-y-3">
          <div
            className="flex items-center justify-between"
            style={{ borderBottom: '1px solid var(--color-border)', paddingBottom: 8 }}
          >
            <SkeletonBox width={120} height={15} borderRadius="sm" />
            <SkeletonBox width={90} height={12} borderRadius="sm" />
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
    </output>
  );
});
