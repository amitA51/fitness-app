import { useCountUp } from '@/hooks/useCountUp';
import { m } from 'framer-motion';
import { Barcode, BookmarkPlus, Check, Minus, Plus, Sparkles } from 'lucide-react';
import { type CSSProperties, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sheet } from '../../../components/ui/Sheet';
import { MACRO_COLORS } from '../../../constants/nutrition';
import { isBarcodeScanSupported, parseServingSizeGrams } from '../../../services/barcodeFood';
import { calcFoodMacros, calcMacroTotals } from '../../../services/nutritionService';
import type { FoodItem, MealType } from '../../../types';
import { useSearchFoods } from '../hooks/useSearchFoods';
import { cacheCustomFoods, getRecentFoods } from '../recentFoods';
import { AiMealParser } from './AiMealParser';
import { BarcodeScanner } from './BarcodeScanner';
import { FoodSearchInput } from './shared/FoodSearchInput';
import { MacroGrid } from './shared/MacroGrid';
import { MealTypeSelector } from './shared/MealTypeSelector';

interface AddMealModalProps {
  /** Whether the sheet is open. */
  isOpen: boolean;
  /** True when editing an existing logged MealEntry. */
  isEditing?: boolean;
  selectedMealType: MealType;
  onMealTypeChange: (m: MealType) => void;
  selectedFoods: (FoodItem & { servings: number })[];
  onAddFood: (f: FoodItem) => void;
  onRemoveFood: (id: string) => void;
  onServingsChange: (id: string, delta: number) => void;
  /** Optional direct serving setter for 0.1-serving / gram precision input. */
  onSetServings?: (id: string, servings: number) => void;
  /** Optional callback to save the current food basket as a reusable meal template. */
  onSaveAsTemplate?: (name: string) => void;
  onSave: () => void;
  onClose: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export const AddMealModal = memo(function AddMealModal({
  isOpen,
  isEditing = false,
  selectedMealType,
  onMealTypeChange,
  selectedFoods,
  onAddFood,
  onRemoveFood,
  onServingsChange,
  onSetServings,
  onSaveAsTemplate,
  onSave,
  onClose,
  searchQuery,
  onSearchChange,
}: AddMealModalProps) {
  const foods = useSearchFoods(searchQuery);
  // Last-logged foods (most-recent-first) — re-read each time the sheet opens
  // so a meal saved a moment ago already shows on the shelf.
  const recentFoods = useMemo(() => (isOpen ? getRecentFoods() : []), [isOpen]);

  // Barcode & AI sub-flows
  const [showScanner, setShowScanner] = useState(false);
  const [showAiParser, setShowAiParser] = useState(false);
  const [showTemplatePrompt, setShowTemplatePrompt] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [cameraSupported, setCameraSupported] = useState(false);

  useEffect(() => {
    let active = true;
    isBarcodeScanSupported().then((supported) => {
      if (active) setCameraSupported(supported);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setShowTemplatePrompt(false);
      setTemplateName('');
      setShowAiParser(false);
    }
  }, [isOpen]);

  // A scanned product enters through the SAME path as a picked food, preserving
  // arbitrary 0.1-step servings cleanly.
  const handleBarcodeAdd = useCallback(
    (food: FoodItem, servings: number) => {
      const existing = selectedFoods.find((f) => f.id === food.id);
      if (existing) {
        onServingsChange(food.id, servings);
      } else {
        onAddFood({ ...food, servings });
      }
    },
    [selectedFoods, onAddFood, onServingsChange]
  );

  const handleAiFoodsAdd = useCallback(
    (items: FoodItem[]) => {
      // Cache AI items immediately so they stay resolvable in "אחרונים".
      cacheCustomFoods(items);
      for (const item of items) {
        onAddFood(item);
      }
    },
    [onAddFood]
  );

  const setExactServings = useCallback(
    (food: FoodItem & { servings: number }, nextServings: number) => {
      if (!Number.isFinite(nextServings) || nextServings <= 0) return;
      const clamped = Math.min(99, Math.max(0.1, round2(nextServings)));
      if (onSetServings) {
        onSetServings(food.id, clamped);
      } else {
        onServingsChange(food.id, round2(clamped - food.servings));
      }
    },
    [onSetServings, onServingsChange]
  );

  const handleStepDown = useCallback(
    (food: FoodItem & { servings: number }) => {
      const step = food.servings <= 0.5 ? 0.1 : 0.5;
      setExactServings(food, Math.max(0.1, round2(food.servings - step)));
    },
    [setExactServings]
  );

  const handleStepUp = useCallback(
    (food: FoodItem & { servings: number }) => {
      const step = food.servings < 0.5 ? 0.1 : 0.5;
      setExactServings(food, round2(food.servings + step));
    },
    [setExactServings]
  );

  const handleOpenTemplatePrompt = useCallback(() => {
    const defaultName =
      selectedFoods.length > 1
        ? `${selectedFoods[0]?.name ?? 'ארוחה'} +${selectedFoods.length - 1}`
        : (selectedFoods[0]?.name ?? '');
    setTemplateName(defaultName);
    setShowTemplatePrompt(true);
  }, [selectedFoods]);

  const handleConfirmSaveTemplate = useCallback(() => {
    if (!onSaveAsTemplate || selectedFoods.length === 0) return;
    onSaveAsTemplate(templateName.trim() || selectedFoods[0]?.name || 'ארוחה שמורה');
    setShowTemplatePrompt(false);
    setTemplateName('');
  }, [onSaveAsTemplate, selectedFoods, templateName]);

  // Single source of truth: calcMacroTotals rounds each macro to 1 decimal.
  const totalMacros = useMemo(() => calcMacroTotals(selectedFoods), [selectedFoods]);
  const hasFoods = selectedFoods.length > 0;

  // Count-up the running calorie total in the save CTA.
  const totalRef = useRef<HTMLSpanElement>(null);
  useCountUp(totalRef, totalMacros.calories, { fromPrevious: true, pop: true });

  return (
    <>
      <Sheet
        isOpen={isOpen}
        // While the scanner sheet is stacked above, route Esc to the scanner first.
        onClose={showScanner ? () => setShowScanner(false) : onClose}
        title={isEditing ? 'עריכת ארוחה' : 'הוספת ארוחה'}
        desktopSize="lg"
        footer={
          <m.button
            type="button"
            onClick={onSave}
            disabled={!hasFoods}
            className="focus-ring"
            style={{
              width: '100%',
              minHeight: 52,
              padding: '16px',
              borderRadius: 'var(--radius-full)',
              backgroundColor: hasFoods ? 'var(--btn-primary-bg)' : 'var(--fs-surface-2)',
              color: hasFoods ? 'var(--btn-primary-text)' : 'var(--fs-muted)',
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: '16px',
              border: 'none',
              cursor: hasFoods ? 'pointer' : 'not-allowed',
              opacity: hasFoods ? 1 : 0.45,
            }}
            whileTap={{ scale: hasFoods ? 0.98 : 1 }}
          >
            {isEditing ? 'עדכון ארוחה' : 'שמירת ארוחה'}{' '}
            {hasFoods && (
              <>
                (
                <span
                  ref={totalRef}
                  dir="ltr"
                  className="kinetic-number"
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {totalMacros.calories}
                </span>{' '}
                קק״ל)
              </>
            )}
          </m.button>
        }
      >
        <div className="space-y-4">
          <MealTypeSelector
            selected={selectedMealType}
            onSelect={onMealTypeChange}
            layout="scroll"
          />

          {hasFoods && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: '14px',
                    fontWeight: 600,
                    color: 'var(--fs-ink)',
                    margin: 0,
                  }}
                >
                  מזונות שנבחרו
                </h3>
                {onSaveAsTemplate && !showTemplatePrompt && (
                  <button
                    type="button"
                    onClick={handleOpenTemplatePrompt}
                    className="focus-ring inline-flex items-center gap-1.5"
                    style={{
                      minHeight: 44,
                      paddingInline: 10,
                      borderRadius: 'var(--radius-full)',
                      background: 'transparent',
                      border: '1px solid var(--color-border)',
                      color: 'var(--fs-accent-text)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <BookmarkPlus size={14} aria-hidden="true" />
                    שמירה כתבנית
                  </button>
                )}
              </div>

              {showTemplatePrompt && onSaveAsTemplate && (
                <div
                  className="flex items-center gap-2 flex-wrap"
                  style={{
                    padding: 10,
                    borderRadius: 'var(--radius-lg)',
                    background: 'var(--fs-surface-2)',
                    border: '1px solid var(--color-border)',
                  }}
                >
                  <label htmlFor="meal-template-name-input" className="sr-only">
                    שם התבנית
                  </label>
                  <input
                    id="meal-template-name-input"
                    type="text"
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleConfirmSaveTemplate();
                    }}
                    placeholder="שם לתבנית הארוחה"
                    style={{
                      flex: 1,
                      minWidth: 140,
                      minHeight: 44,
                      padding: '8px 12px',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--fs-surface)',
                      border: '1px solid var(--color-border)',
                      color: 'var(--fs-ink)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 13,
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleConfirmSaveTemplate}
                    className="focus-ring"
                    style={{
                      minHeight: 44,
                      paddingInline: 14,
                      borderRadius: 'var(--radius-full)',
                      background: 'var(--fs-accent)',
                      color: 'var(--color-ink-on-accent)',
                      border: 'none',
                      fontFamily: 'var(--font-body)',
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    שמירה
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTemplatePrompt(false)}
                    className="focus-ring"
                    style={{
                      minHeight: 44,
                      paddingInline: 12,
                      borderRadius: 'var(--radius-full)',
                      background: 'transparent',
                      color: 'var(--fs-muted)',
                      border: '1px solid var(--color-border)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    ביטול
                  </button>
                </div>
              )}

              {selectedFoods.map((food) => {
                const parsedServing = parseServingSizeGrams(food.servingSize);
                const currentAmount = parsedServing
                  ? Math.round(food.servings * parsedServing.amount)
                  : null;
                return (
                  <div
                    key={food.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      backgroundColor: 'var(--fs-surface-2)',
                      borderRadius: '14px',
                      padding: '12px 14px',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: '14px',
                            fontWeight: 600,
                            color: 'var(--fs-ink)',
                          }}
                        >
                          {food.name}
                        </span>
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: '11px',
                            color: 'var(--fs-muted)',
                          }}
                        >
                          ({food.servingSize})
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap mt-2">
                        <m.button
                          type="button"
                          onClick={() => handleStepDown(food)}
                          whileTap={{ scale: 0.94 }}
                          className="focus-ring"
                          style={STEPPER_BTN_STYLE}
                          aria-label={`הפחתת כמות עבור ${food.name}`}
                        >
                          <Minus size={15} aria-hidden="true" />
                        </m.button>

                        <input
                          type="number"
                          inputMode="decimal"
                          dir="ltr"
                          min={0.1}
                          max={99}
                          step={0.1}
                          value={food.servings}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val) && val > 0) setExactServings(food, val);
                          }}
                          aria-label={`מספר מנות עבור ${food.name}`}
                          className="kinetic-number focus-ring"
                          style={{
                            width: 56,
                            minHeight: 44,
                            textAlign: 'center',
                            borderRadius: '10px',
                            backgroundColor: 'var(--fs-surface)',
                            border: '1px solid var(--color-border)',
                            color: 'var(--fs-ink)',
                            fontFamily: 'var(--font-mono)',
                            fontSize: '13px',
                            fontWeight: 600,
                          }}
                        />

                        <m.button
                          type="button"
                          onClick={() => handleStepUp(food)}
                          whileTap={{ scale: 0.94 }}
                          className="focus-ring"
                          style={STEPPER_BTN_STYLE}
                          aria-label={`הוספת כמות עבור ${food.name}`}
                        >
                          <Plus size={15} aria-hidden="true" />
                        </m.button>

                        {parsedServing && currentAmount !== null && (
                          <label
                            className="inline-flex items-center gap-1"
                            style={{ marginInlineStart: 4 }}
                          >
                            <input
                              type="number"
                              inputMode="numeric"
                              dir="ltr"
                              min={1}
                              max={5000}
                              step={5}
                              value={currentAmount}
                              onChange={(e) => {
                                const grams = Number(e.target.value);
                                if (Number.isFinite(grams) && grams > 0) {
                                  setExactServings(food, grams / parsedServing.amount);
                                }
                              }}
                              aria-label={`כמות ב${parsedServing.unit === 'מ״ל' ? 'מיליליטר' : 'גרם'} עבור ${food.name}`}
                              className="kinetic-number focus-ring"
                              style={{
                                width: 62,
                                minHeight: 44,
                                textAlign: 'center',
                                borderRadius: '10px',
                                backgroundColor: 'var(--fs-surface)',
                                border: '1px solid var(--color-border)',
                                color: 'var(--fs-ink)',
                                fontFamily: 'var(--font-mono)',
                                fontSize: '13px',
                                fontWeight: 500,
                              }}
                            />
                            <span
                              style={{
                                fontFamily: 'var(--font-body)',
                                fontSize: '12px',
                                color: 'var(--fs-muted)',
                              }}
                            >
                              {parsedServing.unit === 'מ״ל' ? 'מ״ל' : 'ג׳'}
                            </span>
                          </label>
                        )}
                      </div>
                    </div>

                    <div className="text-end shrink-0 flex flex-col items-end">
                      <span
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontWeight: 700,
                          fontSize: '14px',
                          color: MACRO_COLORS.calories,
                        }}
                      >
                        <span dir="ltr" className="kinetic-number">
                          {calcFoodMacros(food).calories}
                        </span>{' '}
                        קק״ל
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveFood(food.id)}
                        className="focus-ring"
                        style={{
                          fontSize: '12px',
                          fontWeight: 600,
                          color: 'var(--color-error-fg)',
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          marginTop: '2px',
                          minHeight: '44px',
                          paddingInline: '8px',
                          fontFamily: 'var(--font-body)',
                        }}
                      >
                        הסרה
                      </button>
                    </div>
                  </div>
                );
              })}

              <div
                style={{
                  backgroundColor: 'var(--fs-surface-2)',
                  borderRadius: '14px',
                  padding: '14px',
                  border: '1px solid var(--color-border)',
                }}
              >
                <MacroGrid macros={totalMacros} variant="inline" />
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <div style={{ flex: 1, minWidth: 0 }}>
              <FoodSearchInput value={searchQuery} onChange={onSearchChange} variant="sheet" />
            </div>
            <m.button
              type="button"
              onClick={() => setShowAiParser((prev) => !prev)}
              whileTap={{ scale: 0.98 }}
              aria-expanded={showAiParser}
              aria-label="תיאור ארוחה עם AI"
              className="focus-ring"
              style={{
                minWidth: 48,
                minHeight: 48,
                paddingInline: 12,
                flexShrink: 0,
                borderRadius: 14,
                backgroundColor: showAiParser
                  ? 'color-mix(in srgb, var(--fs-accent) 18%, var(--fs-surface-2))'
                  : 'var(--fs-surface-2)',
                border: showAiParser
                  ? '1px solid var(--fs-accent)'
                  : '1px solid var(--color-border)',
                color: 'var(--fs-accent-text)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              <Sparkles size={17} aria-hidden="true" />
              <span>AI</span>
            </m.button>
            <m.button
              type="button"
              onClick={() => setShowScanner(true)}
              whileTap={{ scale: 0.98 }}
              aria-label={cameraSupported ? 'סריקת ברקוד' : 'הזנת ברקוד'}
              className="focus-ring"
              style={{
                width: 48,
                minHeight: 48,
                flexShrink: 0,
                borderRadius: 14,
                backgroundColor: 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
                color: 'var(--fs-accent-text)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Barcode size={20} aria-hidden="true" />
            </m.button>
          </div>

          {showAiParser && (
            <AiMealParser onAddFoods={handleAiFoodsAdd} onClose={() => setShowAiParser(false)} />
          )}

          {searchQuery.trim() && foods.length === 0 ? (
            <div
              className="flex flex-col items-center justify-center py-10 text-center"
              style={{ fontFamily: 'var(--font-body)' }}
            >
              <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--fs-muted)' }}>
                לא נמצא מזון מתאים
              </span>
              <span style={{ fontSize: '12px', color: 'var(--fs-muted)', marginTop: '4px' }}>
                נסו שם אחר או קיצור
              </span>
            </div>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {/* Recents shelf — repeat meals first, no search needed. */}
              {!searchQuery.trim() && recentFoods.length > 0 && (
                <>
                  <h4 style={LIST_KICKER_STYLE}>אחרונים</h4>
                  {recentFoods.map((food) => (
                    <FoodRow
                      key={`recent-${food.id}`}
                      food={food}
                      selected={selectedFoods.find((f) => f.id === food.id)}
                      onAddFood={onAddFood}
                    />
                  ))}
                  <h4 style={LIST_KICKER_STYLE}>כל המזונות</h4>
                </>
              )}
              {foods.slice(0, 20).map((food) => (
                <FoodRow
                  key={food.id}
                  food={food}
                  selected={selectedFoods.find((f) => f.id === food.id)}
                  onAddFood={onAddFood}
                />
              ))}
              {foods.length > 20 && (
                <p style={{ ...LIST_KICKER_STYLE, textAlign: 'center', margin: '8px 2px 2px' }}>
                  מציג{' '}
                  <span dir="ltr" className="kinetic-number">
                    20
                  </span>{' '}
                  מתוך{' '}
                  <span dir="ltr" className="kinetic-number">
                    {foods.length}
                  </span>{' '}
                  — חדדו את החיפוש
                </p>
              )}
            </div>
          )}
        </div>
      </Sheet>

      {/* Barcode scanner — separate sheet layered above the add sheet. */}
      <BarcodeScanner
        isOpen={isOpen && showScanner}
        onClose={() => setShowScanner(false)}
        cameraSupported={cameraSupported}
        onAdd={handleBarcodeAdd}
      />
    </>
  );
});

const STEPPER_BTN_STYLE: CSSProperties = {
  width: '44px',
  height: '44px',
  borderRadius: '10px',
  backgroundColor: 'var(--fs-surface)',
  color: 'var(--fs-ink)',
  border: '1px solid var(--color-border)',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
};

const LIST_KICKER_STYLE: CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: '12px',
  fontWeight: 600,
  color: 'var(--fs-muted)',
  margin: '6px 2px 2px',
};

// Single tappable result row, shared by the recents shelf and the main list.
function FoodRow({
  food,
  selected,
  onAddFood,
}: {
  food: FoodItem;
  selected: (FoodItem & { servings: number }) | undefined;
  onAddFood: (f: FoodItem) => void;
}) {
  return (
    <m.button
      type="button"
      onClick={() => onAddFood(food)}
      whileTap={{ scale: 0.98 }}
      className="focus-ring"
      aria-label={
        selected
          ? `${food.name}, נבחר, ${selected.servings} מנות. הקישו להוספת מנה`
          : `הוספת ${food.name}`
      }
      style={{
        width: '100%',
        minHeight: 44,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 14px',
        borderRadius: '14px',
        backgroundColor: selected
          ? 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface-2))'
          : 'var(--fs-surface-2)',
        border: selected
          ? '1px solid color-mix(in srgb, var(--fs-accent) 45%, transparent)'
          : '1px solid transparent',
        cursor: 'pointer',
        textAlign: 'start',
        transition: 'background-color 0.15s ease, border-color 0.15s ease',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        {selected && (
          <span
            aria-hidden="true"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 20,
              height: 20,
              flexShrink: 0,
              borderRadius: '50%',
              background: 'var(--fs-accent)',
              color: 'var(--color-ink-on-accent)',
            }}
          >
            <Check size={13} strokeWidth={3} />
          </span>
        )}
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '14px',
            fontWeight: 500,
            color: 'var(--fs-ink)',
          }}
        >
          {food.name}
        </span>
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '11px',
            color: 'var(--fs-muted)',
            marginInlineStart: '6px',
          }}
        >
          · {food.servingSize}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        {selected && (
          <span
            dir="ltr"
            className="kinetic-number"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              fontWeight: 700,
              color: 'var(--fs-accent-text)',
            }}
          >
            ×{selected.servings}
          </span>
        )}
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: '14px',
            color: MACRO_COLORS.calories,
          }}
        >
          <span dir="ltr" className="kinetic-number">
            {food.calories}
          </span>{' '}
          קק״ל
        </span>
      </div>
    </m.button>
  );
}
