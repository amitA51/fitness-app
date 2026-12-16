import { Camera, ChevronDown, History, PersonStanding, RotateCcw, Search, X } from 'lucide-react';
import { memo, useId, useRef } from 'react';
import type { MuscleRegion } from '../../components/fitness/muscleMapData';
import { cn } from '../../utils/styles';
import { InteractiveBodyFilterCard } from './InteractiveBodyFilterCard';
import {
  EQUIPMENT_FILTER_CHIPS,
  MUSCLE_FILTER_CHIPS,
  TOTAL_CAMERA_SUPPORTED,
} from './catalogIndex';
import './exercisesPage.css';

interface ExerciseFilterToolbarProps {
  searchQuery: string;
  selectedMuscle: string;
  selectedBodyRegion: MuscleRegion | null;
  bodyMapOpen: boolean;
  selectedEquipment: string;
  cameraOnly: boolean;
  performedOnly: boolean;
  performedCount: number;
  filteredCount: number;
  hasActiveFilters: boolean;
  onSearchChange: (query: string) => void;
  onMuscleChange: (muscleKey: string) => void;
  onSelectBodyRegion: (region: MuscleRegion) => void;
  onToggleBodyMap: () => void;
  onEquipmentChange: (equipmentKey: string) => void;
  onToggleCameraOnly: () => void;
  onTogglePerformedOnly: () => void;
  onResetFilters: () => void;
}

export const ExerciseFilterToolbar = memo(function ExerciseFilterToolbar({
  searchQuery,
  selectedMuscle,
  selectedBodyRegion,
  bodyMapOpen,
  selectedEquipment,
  cameraOnly,
  performedOnly,
  performedCount,
  filteredCount,
  hasActiveFilters,
  onSearchChange,
  onMuscleChange,
  onSelectBodyRegion,
  onToggleBodyMap,
  onEquipmentChange,
  onToggleCameraOnly,
  onTogglePerformedOnly,
  onResetFilters,
}: ExerciseFilterToolbarProps) {
  const searchInputId = useId();
  const bodyMapPanelId = useId();
  const searchInputRef = useRef<HTMLInputElement>(null);

  return (
    <section aria-label="חיפוש וסינון תרגילים" className="flex flex-col gap-3">
      {/* Search field with visible accessible label above */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={searchInputId} className="ex-search-label text-xs font-semibold">
          חיפוש תרגיל
        </label>
        <div className="relative w-full">
          <Search size={17} aria-hidden="true" className="ex-search-icon" />
          <input
            ref={searchInputRef}
            id={searchInputId}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            dir={searchQuery ? 'auto' : 'rtl'}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="חיפוש לפי שם, שריר או ציוד…"
            className={cn(
              'ex-search-input focus-ring',
              searchQuery.length > 0 && 'ex-search-input--has-clear'
            )}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                searchInputRef.current?.focus();
              }}
              aria-label="ניקוי החיפוש"
              className="ex-search-clear inline-flex items-center justify-center focus-ring"
            >
              <X size={17} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Dedicated Camera-Supported + My History Toggles + Active Results Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleCameraOnly}
            aria-pressed={cameraOnly}
            className={cn(
              'ex-camera-toggle inline-flex items-center justify-center gap-2 whitespace-nowrap focus-ring',
              cameraOnly && 'ex-camera-toggle--active'
            )}
          >
            <Camera size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>נתמך במצלמה</span>
            <span
              dir="ltr"
              className={cn(
                'ex-camera-badge kinetic-number rounded-full px-2 py-0.5 text-xs font-bold',
                cameraOnly && 'ex-camera-badge--active'
              )}
            >
              {TOTAL_CAMERA_SUPPORTED}
            </span>
          </button>

          {performedCount > 0 && (
            <button
              type="button"
              onClick={onTogglePerformedOnly}
              aria-pressed={performedOnly}
              className={cn(
                'ex-performed-toggle inline-flex items-center justify-center gap-2 whitespace-nowrap focus-ring',
                performedOnly && 'ex-performed-toggle--active'
              )}
            >
              <History size={16} strokeWidth={2.2} aria-hidden="true" />
              <span>בוצעו אצלי</span>
              <span
                dir="ltr"
                className={cn(
                  'ex-performed-badge kinetic-number rounded-full px-2 py-0.5 text-xs font-bold',
                  performedOnly && 'ex-performed-badge--active'
                )}
              >
                {performedCount}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleBodyMap}
            aria-expanded={bodyMapOpen}
            aria-controls={bodyMapPanelId}
            className={cn(
              'ex-bodymap-toggle inline-flex items-center justify-center gap-2 whitespace-nowrap focus-ring',
              bodyMapOpen && 'ex-bodymap-toggle--active'
            )}
          >
            <PersonStanding size={16} strokeWidth={2.2} aria-hidden="true" />
            <span>מפת שרירים</span>
            {selectedMuscle !== 'all' && !bodyMapOpen && (
              <span aria-hidden="true" className="ex-bodymap-toggle-dot" />
            )}
            <ChevronDown
              size={15}
              strokeWidth={2.2}
              aria-hidden="true"
              className={cn('ex-bodymap-chevron', bodyMapOpen && 'ex-bodymap-chevron--open')}
            />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <output aria-live="polite" className="ex-result-count text-xs font-semibold">
            <span dir="ltr" className="kinetic-number">
              {filteredCount}
            </span>{' '}
            {filteredCount === 1 ? 'תרגיל תואם' : 'תרגילים תואמים'}
          </output>

          {hasActiveFilters && filteredCount > 0 && (
            <button
              type="button"
              onClick={onResetFilters}
              className="ex-reset-chip inline-flex items-center justify-center gap-1.5 whitespace-nowrap focus-ring"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>איפוס סינון</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Interactive Muscle Anatomy Body Map Filter */}
      {bodyMapOpen && (
        <InteractiveBodyFilterCard
          panelId={bodyMapPanelId}
          selectedMuscle={selectedMuscle}
          selectedBodyRegion={selectedBodyRegion}
          filteredCount={filteredCount}
          onSelectRegion={onSelectBodyRegion}
          onClose={onToggleBodyMap}
        />
      )}

      {/* Muscle Group Quick Filter Strip */}
      <fieldset className="ex-chip-fieldset">
        <legend className="sr-only">סינון לפי קבוצת שריר</legend>
        <div className="flex items-center gap-2 min-w-0">
          <span aria-hidden="true" className="ex-filter-row-label shrink-0 text-xs font-semibold">
            שריר
          </span>
          <div className="scroll-fade-end flex-1 min-w-0 flex items-center gap-2 overflow-x-auto sm:flex-wrap no-scrollbar pb-0.5">
            {MUSCLE_FILTER_CHIPS.map((chip) => {
              const isSelected = selectedMuscle === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => onMuscleChange(chip.key)}
                  aria-pressed={isSelected}
                  className={cn(
                    'ex-filter-chip shrink-0 inline-flex items-center justify-center whitespace-nowrap focus-ring',
                    isSelected && 'ex-filter-chip--selected'
                  )}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>
      </fieldset>

      {/* Equipment Quick Filter Strip */}
      <fieldset className="ex-chip-fieldset">
        <legend className="sr-only">סינון לפי ציוד</legend>
        <div className="flex items-center gap-2 min-w-0">
          <span aria-hidden="true" className="ex-filter-row-label shrink-0 text-xs font-semibold">
            ציוד
          </span>
          <div className="scroll-fade-end flex-1 min-w-0 flex items-center gap-2 overflow-x-auto sm:flex-wrap no-scrollbar pb-0.5">
            {EQUIPMENT_FILTER_CHIPS.map((chip) => {
              const isSelected = selectedEquipment === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => onEquipmentChange(chip.key)}
                  aria-pressed={isSelected}
                  className={cn(
                    'ex-filter-chip ex-filter-chip--equipment shrink-0 inline-flex items-center justify-center whitespace-nowrap focus-ring',
                    isSelected && 'ex-filter-chip--selected'
                  )}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>
      </fieldset>
    </section>
  );
});
