// FormLabExercisePicker — searchable camera-supported exercise browser with
// category filter chips, smart-match custom variation detection, and card grid.
import { Camera, Check, Scan, Search, SearchX, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { Fragment, memo, useId, useMemo, useState } from 'react';
import { MODIFIER_LABEL_HE } from '../../../services/formCheck/exerciseClassifier';
import type { MoveKind } from '../../../services/formCheck/rules';
import {
  FILTER_CATEGORIES,
  type FilterCategoryId,
  PARTIAL_BODY_BADGE_HE,
  SUPPORTED_EXERCISES,
  type SupportedExerciseItem,
  VIEW_TAG_HE,
  createCustomSupportedItem,
  guideTitleForKind,
} from './formLabCatalog';
import '../formCheck.css';

interface CustomMatchCardProps {
  item: SupportedExerciseItem;
  onSelect: (item: SupportedExerciseItem) => void;
}

const CustomMatchCard = memo<CustomMatchCardProps>(({ item, onSelect }) => {
  const templateTitle = guideTitleForKind(item.kind);
  const modifiers = item.modifiers.slice(0, 3);

  return (
    <div className="fc-custom-match-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0 text-start">
          <span className="fc-custom-match-badge">
            <Sparkles size={12} aria-hidden="true" />
            <span>זוהה אוטומטית</span>
          </span>
          <h3
            style={{
              margin: 0,
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: '1.0625rem',
              lineHeight: 1.25,
              color: 'var(--fs-ink)',
            }}
          >
            {item.hebrewName}
          </h3>
          <p style={{ margin: 0, fontSize: '0.8125rem', color: 'var(--fs-muted)' }}>
            תבנית מעקב:{' '}
            <strong style={{ color: 'var(--fs-ink)', fontWeight: 700 }}>{templateTitle}</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={() => onSelect(item)}
          className="btn btn-primary btn-sm whitespace-nowrap fc-btn-press"
          style={{ minHeight: 44, paddingInline: 16, fontWeight: 700 }}
        >
          <Camera size={16} aria-hidden="true" />
          <span>תרגול במצלמה</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
          style={{ background: 'var(--fs-surface-2)', color: 'var(--fs-ink)' }}
        >
          <Scan size={11} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />
          <span>{PARTIAL_BODY_BADGE_HE[item.partialBody]}</span>
        </span>

        {modifiers.map((mod) => (
          <span key={mod} className="fc-modifier-chip">
            {MODIFIER_LABEL_HE[mod]}
          </span>
        ))}
      </div>

      {item.customCueHe && (
        <p style={{ margin: 0, fontSize: '0.8125rem', lineHeight: 1.45, color: 'var(--fs-muted)' }}>
          {item.customCueHe}
        </p>
      )}
    </div>
  );
});

CustomMatchCard.displayName = 'CustomMatchCard';

interface FormLabExercisePickerProps {
  selectedExerciseName: string;
  filteredExercises: readonly SupportedExerciseItem[];
  latestScoreByCatalogName: ReadonlyMap<string, number>;
  calibratedKinds?: ReadonlySet<MoveKind>;
  calibratedOnly?: boolean;
  searchQuery: string;
  activeCategory: FilterCategoryId;
  onSearchChange: (query: string) => void;
  onSelectCategory: (category: FilterCategoryId) => void;
  onToggleCalibratedOnly?: () => void;
  onSelectExercise: (item: SupportedExerciseItem) => void;
  onResetFilters: () => void;
}

const INITIAL_PAGE_SIZE = 36;

export const FormLabExercisePicker = memo<FormLabExercisePickerProps>(
  ({
    selectedExerciseName,
    filteredExercises,
    latestScoreByCatalogName,
    calibratedKinds,
    calibratedOnly = false,
    searchQuery,
    activeCategory,
    onSearchChange,
    onSelectCategory,
    onToggleCalibratedOnly,
    onSelectExercise,
    onResetFilters,
  }) => {
    const searchInputId = useId();
    const [extraPages, setExtraPages] = useState(0);

    const hasCalibratedFilter = Boolean(
      calibratedKinds && calibratedKinds.size > 0 && onToggleCalibratedOnly
    );
    const trimmedQuery = searchQuery.trim();
    const normalizedQuery = trimmedQuery.toLowerCase();
    const visibleLimit =
      trimmedQuery.length > 0 || calibratedOnly
        ? filteredExercises.length
        : INITIAL_PAGE_SIZE * (1 + extraPages);
    const visibleExercises = useMemo(
      () =>
        filteredExercises.length > visibleLimit
          ? filteredExercises.slice(0, visibleLimit)
          : filteredExercises,
      [filteredExercises, visibleLimit]
    );
    const remainingCount = filteredExercises.length - visibleExercises.length;
    const hasExactTitleMatch =
      normalizedQuery.length > 0 &&
      filteredExercises.some(
        (ex) =>
          ex.name.toLowerCase() === normalizedQuery ||
          ex.hebrewName.toLowerCase() === normalizedQuery ||
          ex.englishName.toLowerCase() === normalizedQuery
      );

    const customMatch = useMemo(() => {
      if (trimmedQuery.length < 2) return null;
      if (hasExactTitleMatch && filteredExercises.length > 0) return null;
      return createCustomSupportedItem(trimmedQuery);
    }, [filteredExercises.length, hasExactTitleMatch, trimmedQuery]);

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
              className="pointer-events-none absolute start-3.5 fl-search-icon"
              style={{ color: 'var(--fs-muted)' }}
            />
            <input
              id={searchInputId}
              type="search"
              dir="auto"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="לדוגמה: סקוואט, לחיצת חזה, פולי עליון, או כל וריאציה..."
              className="w-full rounded-full ps-10 pe-12 text-start fl-search-input fc-focus-ring"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="ניקוי החיפוש"
                className="fc-btn-press fl-search-clear-btn absolute end-0.5 inline-flex items-center justify-center rounded-full"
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
          {FILTER_CATEGORIES.map((cat, idx) => {
            const isActive = activeCategory === cat.id;
            return (
              <Fragment key={cat.id}>
                <button
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onSelectCategory(cat.id)}
                  className={`fc-btn-press fl-cat-chip inline-flex items-center justify-center rounded-full whitespace-nowrap shrink-0 ${isActive ? 'fl-cat-chip--active' : ''}`.trim()}
                >
                  {cat.label}
                </button>
                {idx === 0 && hasCalibratedFilter && (
                  <button
                    type="button"
                    aria-pressed={calibratedOnly}
                    onClick={onToggleCalibratedOnly}
                    className={`fc-btn-press fl-cat-chip fl-cat-chip--calibrated inline-flex items-center justify-center gap-1.5 rounded-full whitespace-nowrap shrink-0 ${calibratedOnly ? 'fl-cat-chip--active' : ''}`.trim()}
                  >
                    <SlidersHorizontal size={13} aria-hidden="true" />
                    <span>מכויל אישית</span>
                  </button>
                )}
              </Fragment>
            );
          })}
        </fieldset>

        {customMatch && <CustomMatchCard item={customMatch} onSelect={onSelectExercise} />}

        {filteredExercises.length === 0 ? (
          customMatch ? (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={onResetFilters}
                className="btn btn-secondary btn-sm whitespace-nowrap fc-btn-press"
                style={{ minHeight: 44 }}
              >
                איפוס חיפוש וסינון
              </button>
            </div>
          ) : (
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
          )
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visibleExercises.map((ex) => {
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
                      {calibratedKinds?.has(ex.kind) && (
                        <span
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                          style={{
                            background: 'color-mix(in srgb, var(--fs-accent) 13%, transparent)',
                            color: 'var(--fs-accent-text)',
                          }}
                        >
                          <SlidersHorizontal size={11} aria-hidden="true" />
                          <span>מכויל אישית</span>
                        </span>
                      )}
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
            {remainingCount > 0 && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setExtraPages((prev) => prev + 1)}
                  className="btn btn-secondary btn-sm whitespace-nowrap fc-btn-press"
                  style={{ minHeight: 44, paddingInline: 20 }}
                >
                  <span>הצגת עוד תרגילים</span>{' '}
                  <span dir="ltr" className="kinetic-number">
                    ({remainingCount})
                  </span>
                </button>
              </div>
            )}
          </>
        )}
      </section>
    );
  }
);

FormLabExercisePicker.displayName = 'FormLabExercisePicker';
