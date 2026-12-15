import { Stagger, StaggerItem } from '@/components/motion/Stagger';
import { SkeletonBox } from '@/components/ui/SkeletonLoader';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { AnimatePresence, m } from 'framer-motion';
import { ChevronDown, ChevronUp, Plus, SearchX, UtensilsCrossed } from 'lucide-react';
import { type ReactNode, memo, useState } from 'react';
import { MACRO_COLORS } from '../../../constants/nutrition';
import type { FoodItem } from '../../../types';
import '../nutrition.css';
import { FoodSearchInput } from './shared/FoodSearchInput';
import { MacroGrid } from './shared/MacroGrid';

interface FoodLibraryProps {
  foods: FoodItem[];
  onAddFood: (f: FoodItem) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  /** True while the food library is still resolving (initial day-load). */
  isLoading?: boolean;
}

const SKELETON_ROWS = [0, 1, 2, 3] as const;

const FoodLibrarySkeleton = memo(function FoodLibrarySkeleton() {
  return (
    <output className="block space-y-2" aria-busy="true" aria-label="טוען מזון">
      {SKELETON_ROWS.map((row) => (
        <div key={row} className="nut-library-skeleton-row">
          <SkeletonBox width="45%" height={16} borderRadius="sm" />
          <SkeletonBox width={56} height={16} borderRadius="sm" />
        </div>
      ))}
    </output>
  );
});

const NoSearchResults = memo(function NoSearchResults() {
  return (
    <div
      className="flex flex-col items-center justify-center py-12 text-center"
      style={{ fontFamily: 'var(--font-body)' }}
    >
      <div
        className="flex items-center justify-center mb-3 rounded-xl"
        style={{
          width: 52,
          height: 52,
          background: 'var(--fs-surface-2)',
          color: 'var(--fs-muted)',
        }}
      >
        <SearchX size={24} aria-hidden="true" />
      </div>
      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--fs-ink)' }}>
        לא נמצא מזון מתאים
      </span>
      <span style={{ fontSize: 12, color: 'var(--fs-muted)', marginTop: 4 }}>
        נסו שם אחר או קיצור
      </span>
    </div>
  );
});

const SearchPrompt = memo(function SearchPrompt() {
  return (
    <div
      className="flex flex-col items-center justify-center py-12 text-center"
      style={{ fontFamily: 'var(--font-body)' }}
    >
      <div
        className="flex items-center justify-center mb-3 rounded-xl"
        style={{
          width: 52,
          height: 52,
          background: 'var(--fs-surface-2)',
          color: 'var(--fs-accent-text)',
        }}
      >
        <UtensilsCrossed size={24} aria-hidden="true" />
      </div>
      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--fs-ink)' }}>
        חפשו מזון להוספה
      </span>
      <span style={{ fontSize: 12, color: 'var(--fs-muted)', marginTop: 4, maxWidth: '26ch' }}>
        הקלידו שם מאכל בתיבת החיפוש כדי לראות ערכים תזונתיים ולהוסיף ליומן
      </span>
    </div>
  );
});

export const FoodLibrary = memo(function FoodLibrary({
  foods,
  onAddFood,
  searchQuery,
  onSearchChange,
  isLoading = false,
}: FoodLibraryProps) {
  const reduced = useReducedMotion();
  const [expanded, setExpanded] = useState<string | null>(null);
  const hasQuery = searchQuery.trim().length > 0;

  let body: ReactNode;
  if (isLoading) {
    body = <FoodLibrarySkeleton />;
  } else if (!hasQuery && foods.length === 0) {
    body = <SearchPrompt />;
  } else if (hasQuery && foods.length === 0) {
    body = <NoSearchResults />;
  } else {
    body = (
      <Stagger className="space-y-2" stagger={0.05}>
        {foods.map((food) => {
          const isOpen = expanded === food.id;
          return (
            <StaggerItem key={food.id} className="magnetic-card glass-surface nut-library-card">
              <button
                type="button"
                onClick={() => setExpanded(isOpen ? null : food.id)}
                className="focus-ring w-full min-h-[44px] flex items-center justify-between p-3 text-start"
                aria-expanded={isOpen}
              >
                <div>
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontWeight: 600,
                      fontSize: 14,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {food.name}
                  </span>
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 12,
                      color: 'var(--fs-muted)',
                      marginInlineStart: 8,
                    }}
                  >
                    {/* Leading middot keeps the accessible name separated cleanly. */}·{' '}
                    {food.servingSize}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 14,
                      color: MACRO_COLORS.calories,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <span dir="ltr" className="kinetic-number">
                      {food.calories}
                    </span>{' '}
                    קל׳
                  </span>
                  {isOpen ? (
                    <ChevronUp size={15} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
                  ) : (
                    <ChevronDown
                      size={15}
                      style={{ color: 'var(--fs-muted)' }}
                      aria-hidden="true"
                    />
                  )}
                </div>
              </button>
              <AnimatePresence>
                {isOpen ? (
                  <m.div
                    initial={reduced ? false : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                    transition={{ duration: reduced ? 0 : 0.18 }}
                    className="overflow-hidden"
                  >
                    <div
                      className="px-4 pb-4 pt-2"
                      style={{ borderTop: '1px solid var(--color-border)' }}
                    >
                      <div className="mb-4">
                        <MacroGrid
                          macros={{
                            calories: food.calories,
                            protein: food.protein,
                            carbs: food.carbs,
                            fat: food.fat,
                          }}
                          variant="boxed"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => onAddFood(food)}
                        className="nut-library-add-btn focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                      >
                        <Plus size={14} aria-hidden="true" />
                        הוספה
                      </button>
                    </div>
                  </m.div>
                ) : null}
              </AnimatePresence>
            </StaggerItem>
          );
        })}
      </Stagger>
    );
  }

  return (
    <div>
      <div className="mb-4">
        <FoodSearchInput value={searchQuery} onChange={onSearchChange} variant="panel" />
      </div>
      {body}
    </div>
  );
});
