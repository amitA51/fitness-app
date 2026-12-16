import { memo, useCallback, useMemo, useState } from 'react';
import { showToast } from '../../../components/ui/GlobalToast';
import { Sheet } from '../../../components/ui/Sheet';
import type { WorkoutTemplate } from '../../../types';
import { cn } from '../../../utils/styles';
import {
  DIFFICULTY_LABELS,
  STARTER_TEMPLATE_PACKS,
  type StarterPackDifficulty,
  type StarterTemplatePack,
  addStarterPackToTemplates,
  countExistingPackWorkouts,
} from '../starterTemplatePacks';
import { type PackAddStatus, StarterPackCard } from './StarterPackCard';
import '../templates.css';

type DifficultyFilter = 'all' | StarterPackDifficulty;

const DIFFICULTY_FILTERS: ReadonlyArray<{
  readonly key: DifficultyFilter;
  readonly label: string;
}> = [
  { key: 'all', label: 'הכל' },
  { key: 'beginner', label: DIFFICULTY_LABELS.beginner },
  { key: 'intermediate', label: DIFFICULTY_LABELS.intermediate },
  { key: 'advanced', label: DIFFICULTY_LABELS.advanced },
];

interface StarterPacksSheetProps {
  isOpen: boolean;
  existingTemplates: readonly WorkoutTemplate[];
  onClose: () => void;
  onTemplatesAdded: (created: readonly WorkoutTemplate[]) => void;
}

export const StarterPacksSheet = memo(function StarterPacksSheet({
  isOpen,
  existingTemplates,
  onClose,
  onTemplatesAdded,
}: StarterPacksSheetProps) {
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [expandedPackIds, setExpandedPackIds] = useState<ReadonlySet<string>>(() => new Set());
  const [addingPackId, setAddingPackId] = useState<string | null>(null);
  const [addedPackIds, setAddedPackIds] = useState<ReadonlySet<string>>(() => new Set());

  const visiblePacks = useMemo(
    () =>
      difficultyFilter === 'all'
        ? STARTER_TEMPLATE_PACKS
        : STARTER_TEMPLATE_PACKS.filter((pack) => pack.difficulty === difficultyFilter),
    [difficultyFilter]
  );

  const handleToggleExpand = useCallback((packId: string) => {
    setExpandedPackIds((prev) => {
      const next = new Set(prev);
      if (next.has(packId)) {
        next.delete(packId);
      } else {
        next.add(packId);
      }
      return next;
    });
  }, []);

  const handleAddPack = useCallback(
    async (pack: StarterTemplatePack) => {
      if (addingPackId) return;
      setAddingPackId(pack.id);
      try {
        const { created, skippedCount } = await addStarterPackToTemplates(pack, existingTemplates);
        setAddedPackIds((prev) => new Set(prev).add(pack.id));

        if (created.length === 0) {
          showToast('כל התבניות בחבילה כבר קיימות בספרייה', 'info');
          return;
        }

        if (skippedCount > 0) {
          const addedPart =
            created.length === 1 ? 'נוספה תבנית חדשה אחת' : `נוספו ${created.length} תבניות חדשות`;
          const skippedPart = skippedCount === 1 ? '1 כבר קיימת' : `${skippedCount} כבר קיימות`;
          showToast(`${addedPart} (${skippedPart} בספרייה)`, 'success');
        } else {
          const addedPart =
            created.length === 1 ? 'נוספה תבנית אחת' : `נוספו ${created.length} תבניות`;
          showToast(`${addedPart} מ־${pack.title} לספרייה`, 'success');
        }

        onTemplatesAdded(created);
      } catch {
        showToast('לא הצלחנו להוסיף את החבילה. נסו שוב.', 'error');
      } finally {
        setAddingPackId(null);
      }
    },
    [addingPackId, existingTemplates, onTemplatesAdded]
  );

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="חבילות אימון מוכנות"
      desktopMode="dialog"
      desktopSize="lg"
    >
      <div className="flex flex-col gap-4" dir="rtl">
        <p className="tpl-packs-intro m-0 text-sm leading-relaxed">
          בחרו חלוקת אימונים מבוססת־עקרונות והוסיפו את כל ימי האימון לספרייה בלחיצה אחת. תבניות
          קיימות מדולגות אוטומטית.
        </p>

        <fieldset className="tpl-chip-fieldset">
          <legend className="sr-only">סינון חבילות לפי רמת קושי</legend>
          <div className="tpl-chip-strip flex items-center gap-2 overflow-x-auto sm:flex-wrap pb-1">
            {DIFFICULTY_FILTERS.map((option) => {
              const selected = difficultyFilter === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setDifficultyFilter(option.key)}
                  aria-pressed={selected}
                  className={cn(
                    'tpl-muscle-chip focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-colors shrink-0 inline-flex items-center justify-center whitespace-nowrap',
                    selected && 'tpl-muscle-chip--selected'
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="flex flex-col gap-3.5">
          {visiblePacks.map((pack) => {
            const existingCount = countExistingPackWorkouts(pack, existingTemplates);
            let addStatus: PackAddStatus = 'idle';
            if (addingPackId === pack.id) {
              addStatus = 'adding';
            } else if (addedPackIds.has(pack.id)) {
              addStatus = 'added';
            }
            return (
              <StarterPackCard
                key={pack.id}
                pack={pack}
                existingCount={existingCount}
                addStatus={addStatus}
                expanded={expandedPackIds.has(pack.id)}
                onToggleExpand={handleToggleExpand}
                onAddPack={handleAddPack}
              />
            );
          })}
        </div>
      </div>
    </Sheet>
  );
});
