// ExerciseFilter - direct search, progressive filters, and quick picks.

import { AnimatePresence, type TargetAndTransition, type Transition, m } from 'framer-motion';
import { RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EQUIPMENT_KEYS, translateEquipment } from '../../../constants/equipmentNames';
import {
  FORCE_KEYS,
  LEVEL_KEYS,
  MECHANIC_KEYS,
  mechanicHint,
  translateForce,
  translateLevel,
  translateMechanic,
} from '../../../constants/exerciseClassification';
import { MUSCLE_FILTER_KEYS, translateMuscle } from '../../../constants/muscleNames';
import { useIsDesktop } from '../../../hooks/useMediaQuery';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { PersonalExercise } from '../../../types';
import { splitExerciseName } from '../core/exerciseDisplayName';

// Chip labels come from translateMuscle, not a local table. The local copy used to
// say "ליבה" for Core while the exercise cards said "בטן" for the same exercise,
// so the two surfaces disagreed about what the muscle is called.
const ALL_LABEL = 'הכל';
const EMPTY_EXERCISES: PersonalExercise[] = [];

interface ExerciseFilterProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  selectedMuscleGroup: string;
  onMuscleGroupChange: (group: string) => void;
  selectedEquipment?: string;
  onEquipmentChange?: (equipment: string) => void;
  /** `compound` / `isolation` / `all` — filters by movement pattern. */
  selectedMechanic?: string;
  onMechanicChange?: (mechanic: string) => void;
  /** `push` / `pull` / `static` / `all` — drives push-pull split programming. */
  selectedForce?: string;
  onForceChange?: (force: string) => void;
  /** `beginner` / `intermediate` / `expert` / `all` — filters by required skill. */
  selectedLevel?: string;
  onLevelChange?: (level: string) => void;
  exercises?: PersonalExercise[];
  onSuggestionSelect?: (exercise: PersonalExercise) => void;
  /** Matches currently in the list. `null` while the catalog is still loading. */
  resultCount?: number | null;
  /** Current sort key, and the Hebrew label for every available key. */
  sortMode?: string;
  sortLabels?: Record<string, string>;
  onSortChange?: (mode: string) => void;
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
}

interface AdvancedFilterPanelProps {
  selectedEquipment: string;
  onEquipmentChange?: ((equipment: string) => void) | undefined;
  selectedMechanic: string;
  onMechanicChange?: ((mechanic: string) => void) | undefined;
  selectedForce: string;
  onForceChange?: ((force: string) => void) | undefined;
  selectedLevel: string;
  onLevelChange?: ((level: string) => void) | undefined;
  sortMode?: string | undefined;
  sortLabels?: Record<string, string> | undefined;
  onSortChange?: ((mode: string) => void) | undefined;
  panelMotion: {
    hidden: TargetAndTransition;
    visible: TargetAndTransition;
    transition: Transition;
  };
}

const AdvancedFilterPanel: React.FC<AdvancedFilterPanelProps> = ({
  selectedEquipment,
  onEquipmentChange,
  selectedMechanic,
  onMechanicChange,
  selectedForce,
  onForceChange,
  selectedLevel,
  onLevelChange,
  sortMode,
  sortLabels,
  onSortChange,
  panelMotion,
}) => (
  <m.div
    className="exercise-equipment-panel"
    id="exercise-advanced-filters"
    initial={panelMotion.hidden}
    animate={panelMotion.visible}
    exit={panelMotion.hidden}
    transition={panelMotion.transition}
  >
    {onEquipmentChange && (
      <>
        <div className="exercise-filter-row__label">סוג ציוד</div>
        <fieldset
          className="exercise-filter-chips border-0 m-0 min-w-0"
          aria-label="סינון לפי ציוד"
        >
          {['all', ...EQUIPMENT_KEYS].map((equipment) => (
            <button
              type="button"
              className="exercise-filter-chip"
              key={equipment}
              aria-pressed={selectedEquipment === equipment}
              onClick={() => onEquipmentChange(equipment)}
            >
              {equipment === 'all' ? 'כל הציוד' : translateEquipment(equipment)}
            </button>
          ))}
        </fieldset>
      </>
    )}

    {onMechanicChange && (
      <>
        <div className="exercise-filter-row__label">סוג תרגיל</div>
        <fieldset
          className="exercise-filter-chips border-0 m-0 min-w-0"
          aria-label="סינון לפי סוג תרגיל"
        >
          <button
            type="button"
            className="exercise-filter-chip"
            aria-pressed={selectedMechanic === 'all'}
            onClick={() => onMechanicChange('all')}
          >
            {ALL_LABEL}
          </button>
          {MECHANIC_KEYS.map((mechanic) => (
            <button
              type="button"
              className="exercise-filter-chip"
              key={mechanic}
              aria-pressed={selectedMechanic === mechanic}
              onClick={() => onMechanicChange(mechanic)}
            >
              {translateMechanic(mechanic)}
            </button>
          ))}
        </fieldset>
        {/* Visible instead of a `title` tooltip: this is a touch-first PWA
            where a hover tooltip is unreachable, and screen readers treat
            `title` inconsistently. The term teaches itself in place. */}
        <p className="exercise-filter-hint">
          {selectedMechanic === 'all'
            ? `${translateMechanic('compound')}: ${mechanicHint('compound')}`
            : mechanicHint(selectedMechanic)}
        </p>
      </>
    )}

    {onForceChange && (
      <>
        <div className="exercise-filter-row__label">כיוון התנגדות</div>
        <fieldset
          className="exercise-filter-chips border-0 m-0 min-w-0"
          aria-label="סינון לפי כיוון התנגדות"
        >
          <button
            type="button"
            className="exercise-filter-chip"
            aria-pressed={selectedForce === 'all'}
            onClick={() => onForceChange('all')}
          >
            {ALL_LABEL}
          </button>
          {FORCE_KEYS.map((force) => (
            <button
              type="button"
              className="exercise-filter-chip"
              key={force}
              aria-pressed={selectedForce === force}
              onClick={() => onForceChange(force)}
            >
              {translateForce(force)}
            </button>
          ))}
        </fieldset>
      </>
    )}

    {onLevelChange && (
      <>
        <div className="exercise-filter-row__label">רמת קושי</div>
        <fieldset
          className="exercise-filter-chips border-0 m-0 min-w-0"
          aria-label="סינון לפי רמת קושי"
        >
          <button
            type="button"
            className="exercise-filter-chip"
            aria-pressed={selectedLevel === 'all'}
            onClick={() => onLevelChange('all')}
          >
            {ALL_LABEL}
          </button>
          {LEVEL_KEYS.map((level) => (
            <button
              type="button"
              className="exercise-filter-chip"
              key={level}
              aria-pressed={selectedLevel === level}
              onClick={() => onLevelChange(level)}
            >
              {translateLevel(level)}
            </button>
          ))}
        </fieldset>
      </>
    )}

    {sortMode && sortLabels && onSortChange && (
      <>
        {/* Sort lives in the drawer, not in permanent chrome: it is a
            view preference touched once in a session, and the bar it
            used to own cost the list a row on every visit. */}
        <div className="exercise-filter-row__label">מיון</div>
        <select
          className="exercise-library__sort-select"
          aria-label="מיון"
          value={sortMode}
          onChange={(event) => onSortChange(event.target.value)}
        >
          {Object.entries(sortLabels).map(([mode, label]) => (
            <option key={mode} value={mode}>
              {label}
            </option>
          ))}
        </select>
      </>
    )}
  </m.div>
);

const ExerciseFilter: React.FC<ExerciseFilterProps> = ({
  searchQuery,
  onSearchChange,
  selectedMuscleGroup,
  onMuscleGroupChange,
  selectedEquipment = 'all',
  onEquipmentChange,
  selectedMechanic = 'all',
  onMechanicChange,
  selectedForce = 'all',
  onForceChange,
  selectedLevel = 'all',
  onLevelChange,
  exercises = EMPTY_EXERCISES,
  onSuggestionSelect,
  resultCount = null,
  sortMode,
  sortLabels,
  onSortChange,
  hasActiveFilters = false,
  onClearFilters,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const isDesktop = useIsDesktop();

  // On desktop, immediately focus the exercise search input when the picker opens
  // so lifters can start typing an exercise name right away without clicking.
  useEffect(() => {
    if (!isDesktop) return;
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [isDesktop]);

  const hasAdvancedFilters = Boolean(
    onEquipmentChange || onMechanicChange || onForceChange || onLevelChange
  );
  const [showAdvanced, setShowAdvanced] = useState(
    selectedEquipment !== 'all' ||
      selectedMechanic !== 'all' ||
      selectedForce !== 'all' ||
      selectedLevel !== 'all'
  );
  const shouldReduceMotion = useReducedMotion();

  // Reduced motion keeps the state change legible but drops the vestibular part:
  // a plain cross-fade instead of the slide-and-scale. bounce 0 because opening a
  // panel carries no momentum — overshoot is only earned by a gesture.
  const panelMotion = useMemo(
    () =>
      shouldReduceMotion
        ? {
            hidden: { opacity: 0 },
            visible: { opacity: 1 },
            transition: { duration: 0.15, ease: 'linear' as const },
          }
        : {
            hidden: { opacity: 0, y: -4, scale: 0.99 },
            visible: { opacity: 1, y: 0, scale: 1 },
            transition: { type: 'spring' as const, bounce: 0, duration: 0.3 },
          },
    [shouldReduceMotion]
  );

  const quickExercises = useMemo(
    () =>
      [...exercises]
        .filter((exercise) => exercise.isFavorite || (exercise.useCount ?? 0) > 0)
        .sort((a, b) => {
          if (Boolean(a.isFavorite) !== Boolean(b.isFavorite)) return a.isFavorite ? -1 : 1;
          const recentDelta =
            new Date(b.lastUsed ?? 0).getTime() - new Date(a.lastUsed ?? 0).getTime();
          if (recentDelta !== 0) return recentDelta;
          return (b.useCount ?? 0) - (a.useCount ?? 0);
        })
        .slice(0, 4),
    [exercises]
  );

  // Quick picks ignore the filters by design (they are shortcuts to your own
  // frequent movements), so they must hide as soon as ANY filter is narrowing the
  // list — otherwise they offer exercises the user just filtered out.
  const showQuickPicks =
    quickExercises.length > 0 &&
    !searchQuery.trim() &&
    selectedMuscleGroup === 'all' &&
    selectedEquipment === 'all' &&
    selectedMechanic === 'all' &&
    selectedForce === 'all' &&
    selectedLevel === 'all';

  const handleQuickPick = (exercise: PersonalExercise) => {
    if (onSuggestionSelect) {
      onSuggestionSelect(exercise);
      return;
    }
    onSearchChange(exercise.name ?? '');
    inputRef.current?.focus();
  };

  const activeAdvancedCount =
    (selectedEquipment === 'all' ? 0 : 1) +
    (selectedMechanic === 'all' ? 0 : 1) +
    (selectedForce === 'all' ? 0 : 1) +
    (selectedLevel === 'all' ? 0 : 1);

  return (
    <section className="exercise-filters" aria-label="חיפוש וסינון תרגילים">
      <div className="exercise-search">
        <Search className="exercise-search__icon" aria-hidden="true" />
        <input
          ref={inputRef}
          className="exercise-search__input"
          type="search"
          inputMode="search"
          enterKeyHint="search"
          aria-label="חיפוש לפי שם, שריר או ציוד"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          dir="auto"
          value={searchQuery}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="חיפוש לפי שם, שריר או ציוד"
        />
        {searchQuery && (
          <button
            type="button"
            className="exercise-search__clear"
            onClick={() => {
              onSearchChange('');
              inputRef.current?.focus();
            }}
            aria-label="ניקוי החיפוש"
          >
            <X aria-hidden="true" />
          </button>
        )}
      </div>

      {showQuickPicks && (
        <div className="exercise-quick-picks">
          <span className="exercise-quick-picks__label">בחירה מהירה</span>
          <div className="exercise-quick-picks__scroller">
            {quickExercises.map((exercise) => {
              const displayName = splitExerciseName(exercise.name).primary;
              return (
                <button
                  type="button"
                  className="exercise-quick-pick"
                  key={exercise.id}
                  onClick={() => handleQuickPick(exercise)}
                  aria-label={`${onSuggestionSelect ? 'בחרו' : 'חפשו'} ${displayName}`}
                >
                  <bdi dir="auto">{displayName}</bdi>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* One dense row: the muscle chips ARE the filter surface, so the group
          needs no caption of its own — the chips' content labels them. The
          advanced-filter toggle rides at the start and the reset at the end, and
          the match count rides along as a screen-reader-only live region. That
          is what retired the separate count/sort bar: a whole row of chrome for
          one number and one rarely-touched preference. */}
      <div className="exercise-filter-row">
        {hasAdvancedFilters && (
          <button
            type="button"
            className="exercise-filter-toggle"
            data-active={activeAdvancedCount > 0}
            aria-expanded={showAdvanced}
            aria-controls="exercise-advanced-filters"
            onClick={() => setShowAdvanced((current) => !current)}
          >
            <SlidersHorizontal aria-hidden="true" />
            סינון{activeAdvancedCount > 0 ? ` · ${activeAdvancedCount}` : ''}
          </button>
        )}
        <fieldset
          className="exercise-filter-chips border-0 m-0 min-w-0"
          aria-label="סינון לפי קבוצת שריר"
        >
          {(['all', ...MUSCLE_FILTER_KEYS] as const).map((group) => {
            const isSelected = selectedMuscleGroup === group;
            const label = group === 'all' ? ALL_LABEL : translateMuscle(group);
            const showPourCount = isSelected && resultCount !== null && group !== 'all';
            return (
              <button
                type="button"
                className="exercise-filter-chip relative inline-flex items-center gap-1.5"
                key={group}
                aria-pressed={isSelected}
                onClick={() => onMuscleGroupChange(group)}
              >
                <span>{label}</span>
                <AnimatePresence initial={false}>
                  {showPourCount ? (
                    <m.span
                      key={resultCount}
                      aria-hidden="true"
                      dir="ltr"
                      className="kinetic-number inline-flex items-center justify-center rounded-full px-1.5 text-xs font-bold leading-4 min-w-[18px]"
                      initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.65 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.65 }}
                      transition={
                        shouldReduceMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 420, damping: 26 }
                      }
                      style={{
                        fontFamily: 'var(--font-mono)',
                        background: 'color-mix(in srgb, currentColor 18%, transparent)',
                      }}
                    >
                      {resultCount}
                    </m.span>
                  ) : null}
                </AnimatePresence>
              </button>
            );
          })}
        </fieldset>
        {resultCount !== null && (
          <p className="exercise-filter-row__count" role="status" aria-live="polite">
            <bdi dir="ltr">{resultCount}</bdi> {resultCount === 1 ? 'תרגיל' : 'תרגילים'}
          </p>
        )}
        {hasActiveFilters && onClearFilters && (
          <button
            type="button"
            className="exercise-library__reset"
            onClick={onClearFilters}
            aria-label="ניקוי סינון"
          >
            <RotateCcw aria-hidden="true" />
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {hasAdvancedFilters && showAdvanced ? (
          <AdvancedFilterPanel
            selectedEquipment={selectedEquipment}
            onEquipmentChange={onEquipmentChange}
            selectedMechanic={selectedMechanic}
            onMechanicChange={onMechanicChange}
            selectedForce={selectedForce}
            onForceChange={onForceChange}
            selectedLevel={selectedLevel}
            onLevelChange={onLevelChange}
            sortMode={sortMode}
            sortLabels={sortLabels}
            onSortChange={onSortChange}
            panelMotion={panelMotion}
          />
        ) : null}
      </AnimatePresence>
    </section>
  );
};

export { ExerciseFilter };
export default ExerciseFilter;
