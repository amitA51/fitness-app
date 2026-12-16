import { useCountUp } from '@/hooks/useCountUp';
import { useMountWhileOpen } from '@/hooks/useMountWhileOpen';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { m } from 'framer-motion';
import { Barcode, Sparkles } from 'lucide-react';
import { Suspense, lazy, memo, useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { Sheet } from '../../../components/ui/Sheet';
import { isBarcodeScanSupported } from '../../../services/barcodeFood';
import { calcMacroTotals } from '../../../services/nutritionService';
import type { FoodItem, MealType } from '../../../types';
import { useSearchFoods } from '../hooks/useSearchFoods';
import '../nutrition.css';
import { cacheCustomFoods, getRecentFoods } from '../recentFoods';
import { FoodSearchResultsList } from './add-meal/FoodSearchResultsList';
import { SelectedFoodsSection } from './add-meal/SelectedFoodsSection';
import { FoodSearchInput } from './shared/FoodSearchInput';
import { MealTypeSelector } from './shared/MealTypeSelector';

const AiMealParser = lazy(() =>
  import('./AiMealParser').then((mod) => ({ default: mod.AiMealParser }))
);
const BarcodeScanner = lazy(() =>
  import('./BarcodeScanner').then((mod) => ({ default: mod.BarcodeScanner }))
);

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

interface ModalUiState {
  showScanner: boolean;
  showAiParser: boolean;
  showTemplatePrompt: boolean;
  templateName: string;
  cameraSupported: boolean;
}

type ModalUiAction =
  | { type: 'setCameraSupported'; supported: boolean }
  | { type: 'setScanner'; open: boolean }
  | { type: 'toggleAiParser' }
  | { type: 'closeAiParser' }
  | { type: 'openTemplatePrompt'; defaultName: string }
  | { type: 'setTemplateName'; name: string }
  | { type: 'closeTemplatePrompt' }
  | { type: 'resetTransient' };

const INITIAL_UI_STATE: ModalUiState = {
  showScanner: false,
  showAiParser: false,
  showTemplatePrompt: false,
  templateName: '',
  cameraSupported: false,
};

function modalUiReducer(state: ModalUiState, action: ModalUiAction): ModalUiState {
  switch (action.type) {
    case 'setCameraSupported':
      return { ...state, cameraSupported: action.supported };
    case 'setScanner':
      return { ...state, showScanner: action.open };
    case 'toggleAiParser':
      return { ...state, showAiParser: !state.showAiParser };
    case 'closeAiParser':
      return { ...state, showAiParser: false };
    case 'openTemplatePrompt':
      return { ...state, showTemplatePrompt: true, templateName: action.defaultName };
    case 'setTemplateName':
      return { ...state, templateName: action.name };
    case 'closeTemplatePrompt':
      return { ...state, showTemplatePrompt: false, templateName: '' };
    case 'resetTransient':
      return {
        ...state,
        showScanner: false,
        showAiParser: false,
        showTemplatePrompt: false,
        templateName: '',
      };
  }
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
  const reduced = useReducedMotion();
  const foods = useSearchFoods(searchQuery);
  const recentFoods = useMemo(() => (isOpen ? getRecentFoods() : []), [isOpen]);
  const [ui, dispatch] = useReducer(modalUiReducer, INITIAL_UI_STATE);
  const scannerOpen = isOpen && ui.showScanner;
  const scannerMounted = useMountWhileOpen(scannerOpen);

  useEffect(() => {
    let active = true;
    isBarcodeScanSupported().then((supported) => {
      if (active) dispatch({ type: 'setCameraSupported', supported });
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) dispatch({ type: 'resetTransient' });
  }, [isOpen]);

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
    dispatch({ type: 'openTemplatePrompt', defaultName });
  }, [selectedFoods]);

  const handleConfirmSaveTemplate = useCallback(() => {
    if (!onSaveAsTemplate || selectedFoods.length === 0) return;
    onSaveAsTemplate(ui.templateName.trim() || selectedFoods[0]?.name || 'ארוחה שמורה');
    dispatch({ type: 'closeTemplatePrompt' });
  }, [onSaveAsTemplate, selectedFoods, ui.templateName]);

  const handleCloseScanner = useCallback(() => dispatch({ type: 'setScanner', open: false }), []);
  const handleCloseAiParser = useCallback(() => dispatch({ type: 'closeAiParser' }), []);
  const handleCancelTemplate = useCallback(() => dispatch({ type: 'closeTemplatePrompt' }), []);
  const handleTemplateNameChange = useCallback(
    (name: string) => dispatch({ type: 'setTemplateName', name }),
    []
  );

  const totalMacros = useMemo(() => calcMacroTotals(selectedFoods), [selectedFoods]);
  const hasFoods = selectedFoods.length > 0;

  const totalRef = useRef<HTMLSpanElement>(null);
  useCountUp(totalRef, totalMacros.calories, { fromPrevious: true, pop: true });

  const sheetFooter = useMemo(
    () => (
      <m.button
        type="button"
        onClick={onSave}
        disabled={!hasFoods}
        className="nut-sheet-cta focus-ring"
        whileTap={reduced || !hasFoods ? undefined : { scale: 0.98 }}
      >
        {isEditing ? 'עדכון ארוחה' : 'שמירת ארוחה'}{' '}
        {hasFoods ? (
          <>
            (
            <span ref={totalRef} dir="ltr" className="kinetic-number nut-eyebrow-num">
              {totalMacros.calories}
            </span>{' '}
            קק״ל)
          </>
        ) : null}
      </m.button>
    ),
    [hasFoods, isEditing, onSave, reduced, totalMacros.calories]
  );

  return (
    <>
      <Sheet
        isOpen={isOpen}
        onClose={ui.showScanner ? handleCloseScanner : onClose}
        title={isEditing ? 'עריכת ארוחה' : 'הוספת ארוחה'}
        desktopSize="lg"
        footer={sheetFooter}
      >
        <div className="space-y-4">
          <MealTypeSelector
            selected={selectedMealType}
            onSelect={onMealTypeChange}
            layout="scroll"
          />

          {hasFoods ? (
            <SelectedFoodsSection
              selectedFoods={selectedFoods}
              totalMacros={totalMacros}
              showTemplatePrompt={ui.showTemplatePrompt}
              templateName={ui.templateName}
              onSaveAsTemplate={onSaveAsTemplate}
              onOpenTemplatePrompt={handleOpenTemplatePrompt}
              onTemplateNameChange={handleTemplateNameChange}
              onConfirmSaveTemplate={handleConfirmSaveTemplate}
              onCancelTemplatePrompt={handleCancelTemplate}
              onStepDown={handleStepDown}
              onStepUp={handleStepUp}
              onExactServings={setExactServings}
              onRemoveFood={onRemoveFood}
            />
          ) : null}

          <div className="flex gap-2">
            <div style={{ flex: 1, minWidth: 0 }}>
              <FoodSearchInput value={searchQuery} onChange={onSearchChange} variant="sheet" />
            </div>
            <m.button
              type="button"
              onClick={() => dispatch({ type: 'toggleAiParser' })}
              whileTap={reduced ? undefined : { scale: 0.98 }}
              aria-expanded={ui.showAiParser}
              aria-label="תיאור ארוחה עם AI"
              className={`nut-ai-toggle-btn focus-ring${ui.showAiParser ? ' nut-ai-toggle-btn--active' : ''}`}
            >
              <Sparkles size={17} aria-hidden="true" />
              <span>AI</span>
            </m.button>
            <m.button
              type="button"
              onClick={() => dispatch({ type: 'setScanner', open: true })}
              whileTap={reduced ? undefined : { scale: 0.98 }}
              aria-label={ui.cameraSupported ? 'סריקת ברקוד' : 'הזנת ברקוד'}
              className="nut-barcode-trigger-btn focus-ring"
            >
              <Barcode size={20} aria-hidden="true" />
            </m.button>
          </div>

          {ui.showAiParser ? (
            <Suspense fallback={null}>
              <AiMealParser onAddFoods={handleAiFoodsAdd} onClose={handleCloseAiParser} />
            </Suspense>
          ) : null}

          <FoodSearchResultsList
            foods={foods}
            recentFoods={recentFoods}
            selectedFoods={selectedFoods}
            searchQuery={searchQuery}
            onAddFood={onAddFood}
          />
        </div>
      </Sheet>

      {scannerMounted ? (
        <Suspense fallback={null}>
          <BarcodeScanner
            isOpen={scannerOpen}
            onClose={handleCloseScanner}
            cameraSupported={ui.cameraSupported}
            onAdd={handleBarcodeAdd}
          />
        </Suspense>
      ) : null}
    </>
  );
});
