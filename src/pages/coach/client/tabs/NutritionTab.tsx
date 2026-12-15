// ============================================================================
// CLIENT 360 — Nutrition tab (תזונה)
// ============================================================================

import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../../components/ui/Button';
import type { NutritionLog } from '../../../../services/supabaseSyncMappers';
import type { Assignment } from '../../../../types/coach';
import { InlineEmpty, ListSkeleton, Section, SectionError } from '../../_shared';
import { formatDate } from '../../_sharedUtils';
import { RowIconBtn } from '../../rosterPrimitives';
import { type EditNutritionInitial, EditNutritionSheet } from '../EditNutritionSheet';

interface NutritionTabProps {
  clientId: string;
  nutrition: NutritionLog[];
  assignments: Assignment[];
  loading: boolean;
  error: string | null;
  onReload: () => void;
  onNutritionSaved: () => void;
}

/** Newest active nutrition_target calorie value, or null. */
function activeCalorieTarget(assignments: Assignment[]): number | null {
  for (const a of assignments) {
    if (a.kind === 'nutrition_target' && a.status === 'active') {
      const cal = a.payload?.calories;
      if (typeof cal === 'number' && cal > 0) return cal;
    }
  }
  return null;
}

const toInitial = (n: NutritionLog): EditNutritionInitial => ({
  id: n.id,
  date: n.date,
  calories: n.calories ?? null,
  protein: n.protein ?? null,
  carbs: n.carbs ?? null,
  fat: n.fat ?? null,
  notes: n.notes ?? '',
});

export function NutritionTab({
  clientId,
  nutrition,
  assignments,
  loading,
  error,
  onReload,
  onNutritionSaved,
}: NutritionTabProps) {
  const [editing, setEditing] = useState<EditNutritionInitial | undefined>(undefined);
  const [sheetOpen, setSheetOpen] = useState(false);
  const target = activeCalorieTarget(assignments);

  const openAdd = () => {
    setEditing(undefined);
    setSheetOpen(true);
  };
  const openEdit = (n: NutritionLog) => {
    setEditing(toInitial(n));
    setSheetOpen(true);
  };

  return (
    <Section title="תזונה (7 ימים)">
      {target != null && (
        <div className="flex items-center justify-between px-4 py-3 mb-2 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)]">
          <span className="font-body text-xs font-semibold text-[var(--fs-muted)]">
            יעד קלוריות פעיל
          </span>
          <span className="font-body text-base font-bold tabular-nums text-[var(--fs-accent-text)]">
            <bdi dir="ltr" className="kinetic-number">
              {target}
            </bdi>{' '}
            קק״ל
          </span>
        </div>
      )}

      {loading ? (
        <ListSkeleton rows={4} />
      ) : error ? (
        <SectionError onRetry={onReload} />
      ) : nutrition.length === 0 ? (
        <InlineEmpty>אין יומני תזונה. אפשר להוסיף יומן ידנית למתאמן.</InlineEmpty>
      ) : (
        nutrition.map((n) => {
          const dateLabel = formatDate(n.date);
          return (
            <div
              key={n.id}
              className="w-full flex items-center gap-3 px-4 py-3.5 text-start mb-2 min-h-[44px] bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)]"
            >
              <div className="flex-1 min-w-0">
                <div className="font-body text-[15px] font-semibold text-[var(--fs-ink)]">
                  <bdi>{dateLabel}</bdi>
                </div>
                <div className="font-mono text-xs text-[var(--fs-muted)]">
                  <bdi dir="ltr">{n.calories ?? 0}</bdi> קק״ל · חלבון{' '}
                  <bdi dir="ltr">{n.protein ?? 0}</bdi> ג׳ · פחמ׳{' '}
                  <bdi dir="ltr">{n.carbs ?? 0}</bdi> ג׳ · שומן <bdi dir="ltr">{n.fat ?? 0}</bdi> ג׳
                </div>
              </div>
              <RowIconBtn onClick={() => openEdit(n)} label={`עריכת יומן תזונה מ-${dateLabel}`}>
                <Pencil size={16} aria-hidden="true" />
              </RowIconBtn>
            </div>
          );
        })
      )}

      <Button type="button" variant="secondary" fullWidth onClick={openAdd} className="mt-2">
        <Plus size={16} aria-hidden="true" /> הוספת יומן תזונה
      </Button>

      <EditNutritionSheet
        clientId={clientId}
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSaved={onNutritionSaved}
        initial={editing}
      />
    </Section>
  );
}

export default NutritionTab;
