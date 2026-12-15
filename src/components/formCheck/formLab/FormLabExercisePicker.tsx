// FormLabExercisePicker — searchable camera-supported exercise browser with
// category filter chips and responsive card grid.
import { Camera, Check, Search, SearchX, X } from 'lucide-react';
import { memo, useId } from 'react';
import {
  FILTER_CATEGORIES,
  type FilterCategoryId,
  SUPPORTED_EXERCISES,
  type SupportedExerciseItem,
  VIEW_TAG_HE,
} from './formLabCatalog';
import '../formCheck.css';

interface FormLabExercisePickerProps {
  selectedExerciseName: string;
  filteredExercises: readonly SupportedExerciseItem[];
  latestScoreByCatalogName: ReadonlyMap<string, number>;
  searchQuery: string;
  activeCategory: FilterCategoryId;
  onSearchChange: (query: string) => void;
  onSelectCategory: (category: FilterCategoryId) => void;
  onSelectExercise: (item: SupportedExerciseItem) => void;
  onResetFilters: () => void;
}

export const FormLabExercisePicker = memo<FormLabExercisePickerProps>(
  ({
    selectedExerciseName,
    filteredExercises,
    latestScoreByCatalogName,
    searchQuery,
    activeCategory,
    onSearchChange,
    onSelectCategory,
    onSelectExercise,
    onResetFilters,
  }) => {
    const searchInputId = useId();

    return (
      <section aria-label="דפדפן תרגילים נתמכי מצלמה" className="section-block">
        <div className="section-heading">
          <h2
            className="section-heading-title"
            style={{
              margin: 0,
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: '1.1875rem',
              color: 'var(--fs-ink)',
            }}
          >
            בחירת תרגיל לבדיקה
          </h2>
          <span className="text-xs font-semibold" style={{ color: 'var(--fs-muted)' }}>
            <span dir="ltr" className="kinetic-number">
              {filteredExercises.length}
            </span>{' '}
            מתוך{' '}
            <span dir="ltr" className="kinetic-number">
              {SUPPORTED_EXERCISES.length}
            </span>
          </span>
        </div>

        <div className="flex flex-col gap-1.5 text-start">
          <label
            htmlFor={searchInputId}
            className="text-sm font-semibold"
            style={{ color: 'var(--fs-ink)' }}
          >
            חיפוש תרגיל
          </label>
          <div className="relative flex items-center">
            <Search
              size={18}
              aria-hidden="true"
              className="pointer-events-none absolute start-3.5"
              style={{ color: 'var(--fs-muted)' }}
            />
            <input
              id={searchInputId}
              type="search"
              dir="auto"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="לדוגמה: סקוואט, לחיצת חזה, דדליפט..."
              className="w-full rounded-full ps-10 pe-12 text-start fl-search-input fc-focus-ring"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="ניקוי החיפוש"
                className="fc-btn-press absolute end-0.5 inline-flex items-center justify-center rounded-full"
                style={{
                  width: 44,
                  height: 44,
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--fs-muted)',
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <fieldset
          aria-label="סינון תרגילים לפי קבוצת שרירים"
          className="fc-fieldset-reset scroll-fade-end flex gap-2 overflow-x-auto pb-1 pe-7"
          style={{ scrollbarWidth: 'none' }}
        >
          {FILTER_CATEGORIES.map((cat) => {
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onSelectCategory(cat.id)}
                className={`fc-btn-press fl-cat-chip inline-flex items-center justify-center rounded-full whitespace-nowrap shrink-0 ${isActive ? 'fl-cat-chip--active' : ''}`.trim()}
              >
                {cat.label}
              </button>
            );
          })}
        </fieldset>

        {filteredExercises.length === 0 ? (
          <div className="card flex flex-col items-center text-center gap-3 py-8">
            <div
              className="inline-flex items-center justify-center rounded-full"
              style={{
                width: 48,
                height: 48,
                background: 'var(--fs-surface-2)',
                color: 'var(--fs-muted)',
              }}
            >
              <SearchX size={22} aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1">
              <h3
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: '1.0625rem',
                  color: 'var(--fs-ink)',
                }}
              >
                לא נמצאו תרגילים תואמים
              </h3>
              <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--fs-muted)' }}>
                ניתן לנסות מילת חיפוש אחרת או לאפס את הסינון.
              </p>
            </div>
            <button
              type="button"
              onClick={onResetFilters}
              className="btn btn-secondary btn-sm whitespace-nowrap fc-btn-press"
            >
              איפוס חיפוש וסינון
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredExercises.map((ex) => {
              const isSelected = ex.name === selectedExerciseName;
              const score = latestScoreByCatalogName.get(ex.name) ?? null;
              const isScoreAttention = score !== null && score < 70;

              return (
                <button
                  key={ex.name}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectExercise(ex)}
                  className={`fc-btn-press fl-ex-card flex flex-col justify-between gap-2.5 text-start rounded-[20px] p-4 ${isSelected ? 'fl-ex-card--selected' : ''}`.trim()}
                >
                  <div className="flex items-start justify-between gap-2 w-full">
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span
                        className="font-bold leading-snug"
                        style={{ fontSize: '0.9375rem', color: 'var(--fs-ink)' }}
                      >
                        {ex.hebrewName}
                      </span>
                      {ex.englishName && (
                        <span
                          dir="ltr"
                          className="text-xs font-medium truncate max-w-full"
                          style={{ color: 'var(--fs-muted)' }}
                        >
                          {ex.englishName}
                        </span>
                      )}
                    </div>

                    {score !== null ? (
                      <span
                        dir="ltr"
                        className="kinetic-number shrink-0 inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold"
                        aria-label={`ציון טכניקה אחרון: ${score} אחוז`}
                        style={{
                          background: isScoreAttention
                            ? 'color-mix(in srgb, var(--fs-warn) 14%, transparent)'
                            : 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
                          color: isScoreAttention
                            ? 'var(--atmo-strength-text)'
                            : 'var(--fs-accent-text)',
                        }}
                      >
                        {score}%
                      </span>
                    ) : isSelected ? (
                      <span
                        aria-hidden="true"
                        className="shrink-0 inline-flex items-center justify-center rounded-full"
                        style={{
                          width: 22,
                          height: 22,
                          background: 'var(--fs-accent)',
                          color: 'var(--color-ink-on-accent)',
                        }}
                      >
                        <Check size={13} strokeWidth={2.8} />
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                      style={{ background: 'var(--fs-surface-2)', color: 'var(--fs-ink)' }}
                    >
                      <Camera
                        size={11}
                        aria-hidden="true"
                        style={{ color: 'var(--fs-accent-text)' }}
                      />
                      <span>{VIEW_TAG_HE[ex.view]}</span>
                    </span>
                    {ex.hold && (
                      <span
                        className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                        style={{ background: 'var(--fs-surface-2)', color: 'var(--fs-muted)' }}
                      >
                        החזקה
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    );
  }
);

FormLabExercisePicker.displayName = 'FormLabExercisePicker';
