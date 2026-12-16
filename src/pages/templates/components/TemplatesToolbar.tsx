import { AnimatePresence, m } from 'framer-motion';
import { Layers, Plus, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { memo } from 'react';
import { cn } from '../../../utils/styles';
import { SegmentedControl } from '../../progress/components/SegmentedControl';
import { VIEW_OPTIONS, itemVariants } from '../constants';
import type { TemplateViewMode } from '../types';
import '../templates.css';

interface QuickMuscleChip {
  readonly key: string;
  readonly label: string;
}

interface TemplatesToolbarProps {
  totalCount: number;
  filteredTotal: number;
  query: string;
  viewMode: TemplateViewMode;
  rawMuscleParam: string;
  activeMuscleLabel: string;
  quickMuscleChips: readonly QuickMuscleChip[];
  reduced: boolean;
  onOpenSmartBuilder: () => void;
  onOpenStarterPacks: () => void;
  onOpenCreateModal: () => void;
  onViewModeChange: (next: TemplateViewMode) => void;
  onQueryChange: (next: string) => void;
  onMuscleFilterChange: (next: string | null) => void;
}

export const TemplatesToolbar = memo(function TemplatesToolbar({
  totalCount,
  filteredTotal,
  query,
  viewMode,
  rawMuscleParam,
  activeMuscleLabel,
  quickMuscleChips,
  reduced,
  onOpenSmartBuilder,
  onOpenStarterPacks,
  onOpenCreateModal,
  onViewModeChange,
  onQueryChange,
  onMuscleFilterChange,
}: TemplatesToolbarProps) {
  return (
    <m.div variants={reduced ? undefined : itemVariants} className="flex flex-col gap-2">
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
          <m.button
            type="button"
            whileTap={reduced ? undefined : { scale: 0.98 }}
            onClick={onOpenSmartBuilder}
            className={cn(
              'tpl-ai-builder-btn tpl-toolbar-action-btn focus-ring sm:!w-auto px-3.5 sm:px-5 min-w-0 shrink-0 inline-flex items-center justify-center gap-1.5 whitespace-nowrap',
              totalCount > 0 && 'col-span-2 sm:col-span-1'
            )}
            aria-label="בנייה חכמה של אימון בעזרת AI"
          >
            <Sparkles size={16} strokeWidth={2.25} aria-hidden="true" />
            <span>
              בנייה חכמה · <bdi dir="ltr">AI</bdi>
            </span>
          </m.button>

          <m.button
            type="button"
            whileTap={reduced ? undefined : { scale: 0.98 }}
            onClick={onOpenStarterPacks}
            className="cta-secondary tpl-toolbar-action-btn focus-ring sm:!w-auto px-3.5 sm:px-4 min-w-0 shrink-0 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            aria-label="חבילות אימון מוכנות"
          >
            <Layers size={16} strokeWidth={2.15} aria-hidden="true" />
            <span>חבילות מוכנות</span>
          </m.button>

          {totalCount > 0 && (
            <m.button
              type="button"
              whileTap={reduced ? undefined : { scale: 0.98 }}
              onClick={onOpenCreateModal}
              className="cta-secondary tpl-toolbar-action-btn focus-ring sm:!w-auto px-3.5 sm:px-5 min-w-0 shrink-0 whitespace-nowrap"
              aria-label="יצירת תבנית חדשה"
            >
              <Plus size={17} strokeWidth={2.25} aria-hidden="true" />
              <span>תבנית חדשה</span>
            </m.button>
          )}
        </div>

        {totalCount >= 2 && (
          <div className="tpl-view-switch">
            <SegmentedControl
              options={VIEW_OPTIONS}
              value={viewMode}
              onChange={onViewModeChange}
              ariaLabel="תצוגת תבניות"
              idPrefix="templates-view"
            />
          </div>
        )}
      </div>

      {/* Search Input */}
      {(totalCount >= 4 || query.length > 0) && (
        <div className="tpl-search-wrap">
          <Search size={16} aria-hidden="true" className="tpl-search-icon" />
          <input
            type="search"
            dir={query ? 'auto' : 'rtl'}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="חיפוש תבנית או תרגיל…"
            aria-label="חיפוש תבניות"
            className={cn(
              'tpl-search-input focus-ring',
              query.length > 0 && 'tpl-search-input--has-clear'
            )}
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label="ניקוי החיפוש"
              className="tpl-search-clear focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-transform inline-flex items-center justify-center"
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Quick 1-Tap Muscle Filter Chips */}
      {totalCount > 0 && (
        <fieldset className="tpl-chip-fieldset">
          <legend className="sr-only">סינון תבניות לפי קבוצת שריר</legend>
          <div className="tpl-chip-strip scroll-fade-end flex items-center gap-2 overflow-x-auto sm:flex-wrap pb-0.5">
            <button
              type="button"
              onClick={() => onMuscleFilterChange(null)}
              aria-pressed={!rawMuscleParam}
              className={cn(
                'tpl-muscle-chip focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-colors shrink-0 inline-flex items-center justify-center whitespace-nowrap',
                !rawMuscleParam && 'tpl-muscle-chip--selected'
              )}
            >
              הכל
            </button>

            {quickMuscleChips.map((chip) => {
              const isSelected = Boolean(rawMuscleParam && activeMuscleLabel === chip.label);
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => onMuscleFilterChange(isSelected ? null : chip.label)}
                  aria-pressed={isSelected}
                  className={cn(
                    'tpl-muscle-chip focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-colors shrink-0 inline-flex items-center justify-center whitespace-nowrap',
                    isSelected && 'tpl-muscle-chip--selected'
                  )}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {/* Active Muscle Deep-Link / Removable Filter Chip Bar */}
      <AnimatePresence initial={false}>
        {rawMuscleParam && (
          <m.section
            key={activeMuscleLabel}
            initial={reduced ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: reduced ? 0 : 0.16 }}
            aria-label="סינון פעיל לפי שריר"
            className="tpl-active-filter-bar flex items-center justify-between gap-3 px-4 py-2"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <SlidersHorizontal
                size={15}
                strokeWidth={2.2}
                aria-hidden="true"
                className="tpl-active-filter-icon"
              />
              <span className="tpl-active-filter-label truncate">
                סינון לפי שריר: {activeMuscleLabel}
              </span>
              <span className="tpl-active-filter-badge shrink-0 px-2 py-0.5 rounded-full text-xs font-bold">
                <span dir="ltr" className="kinetic-number">
                  {filteredTotal}
                </span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => onMuscleFilterChange(null)}
              aria-label="הסרת סינון שריר"
              className="tpl-active-filter-clear focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-colors inline-flex items-center justify-center gap-1.5 px-3 shrink-0 whitespace-nowrap"
            >
              <X size={15} strokeWidth={2.25} aria-hidden="true" />
              <span>הסרה</span>
            </button>
          </m.section>
        )}
      </AnimatePresence>
    </m.div>
  );
});
