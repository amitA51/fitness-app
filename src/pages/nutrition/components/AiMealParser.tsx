// ============================================================================
// AiMealParser — free-text Hebrew/English meal breakdown inside AddMealModal
// ----------------------------------------------------------------------------
// Gates on useAiAvailability() (sign-in prompt for guests before consent),
// honors Apple 5.1.2(i) explicit consent (aiConsent 'nutrition' scope) and
// Google Play generative-AI reporting (AiAnswerFooter), supports AbortController
// Stop/Cancel + Retry (preserving prior parsed items on error), and provides
// meal totals, DB-verified badges, portion multipliers, and inline editing.
// ============================================================================

import { Check, Sparkles, X } from 'lucide-react';
import { memo, useCallback, useEffect, useId, useMemo, useReducer, useRef } from 'react';
import { AiAnswerFooter } from '../../../components/ai/AiAnswerFooter';
import { useAuth } from '../../../contexts/AuthContext';
import { grantAiShareConsent, hasAiShareConsent } from '../../../services/ai/aiConsent';
import { humanizeAIError } from '../../../services/ai/errorMessages';
import { parseMealDescription } from '../../../services/ai/mealParser';
import { useAiAvailability } from '../../../services/ai/useAiAvailability';
import type { FoodItem } from '../../../types';
import '../nutrition.css';
import { AiAvailabilityGate } from './ai-meal-parser/AiAvailabilityGate';
import { AiMealInputSection } from './ai-meal-parser/AiMealInputSection';
import { AiMealTotalsCard } from './ai-meal-parser/AiMealTotalsCard';
import { AiParsedItemCard } from './ai-meal-parser/AiParsedItemCard';
import {
  type EditableMealItem,
  type NumericMacroField,
  applyNumericFieldEdit,
  applyPortionMultiplier,
  computeMealTotals,
  isAbortLike,
  toEditableItem,
  toFoodItem,
} from './ai-meal-parser/aiMealParserUtils';

interface AiMealParserProps {
  onAddFoods: (items: FoodItem[]) => void;
  onClose: () => void;
}

interface ParserState {
  consented: boolean;
  query: string;
  loading: boolean;
  error: string | null;
  parsedItems: EditableMealItem[];
  rawAnswer: string;
  lastQuery: string;
}

type ParserAction =
  | { type: 'grantConsent' }
  | { type: 'setQuery'; value: string }
  | { type: 'selectExample'; example: string }
  | { type: 'startParse'; trimmed: string }
  | { type: 'parseSuccess'; items: EditableMealItem[]; rawAnswer: string }
  | { type: 'parseError'; message: string }
  | { type: 'finishParse' }
  | { type: 'stopParse' }
  | { type: 'setMultiplier'; id: string; mult: number }
  | { type: 'setNumericField'; id: string; field: NumericMacroField; rawValue: string }
  | { type: 'setServing'; id: string; value: string }
  | { type: 'removeItem'; id: string }
  | { type: 'clearAfterAddAll' };

function createInitialState(): ParserState {
  return {
    consented: hasAiShareConsent('nutrition'),
    query: '',
    loading: false,
    error: null,
    parsedItems: [],
    rawAnswer: '',
    lastQuery: '',
  };
}

function parserReducer(state: ParserState, action: ParserAction): ParserState {
  switch (action.type) {
    case 'grantConsent':
      return { ...state, consented: true };
    case 'setQuery':
      return { ...state, query: action.value };
    case 'selectExample':
      return { ...state, query: action.example, error: null };
    case 'startParse':
      return { ...state, loading: true, error: null, lastQuery: action.trimmed };
    case 'parseSuccess':
      return { ...state, parsedItems: action.items, rawAnswer: action.rawAnswer };
    case 'parseError':
      return { ...state, error: action.message };
    case 'finishParse':
    case 'stopParse':
      return { ...state, loading: false };
    case 'setMultiplier':
      return {
        ...state,
        parsedItems: state.parsedItems.map((item) =>
          item.id === action.id ? applyPortionMultiplier(item, action.mult) : item
        ),
      };
    case 'setNumericField':
      return {
        ...state,
        parsedItems: state.parsedItems.map((item) =>
          item.id === action.id ? applyNumericFieldEdit(item, action.field, action.rawValue) : item
        ),
      };
    case 'setServing':
      return {
        ...state,
        parsedItems: state.parsedItems.map((item) =>
          item.id === action.id ? { ...item, servingSize: action.value.slice(0, 40) } : item
        ),
      };
    case 'removeItem':
      return {
        ...state,
        parsedItems: state.parsedItems.filter((item) => item.id !== action.id),
      };
    case 'clearAfterAddAll':
      return { ...state, parsedItems: [], query: '' };
  }
}

export const AiMealParser = memo(function AiMealParser({ onAddFoods, onClose }: AiMealParserProps) {
  const uid = useId();
  const availability = useAiAvailability();
  const { clearGuest } = useAuth();
  const [state, dispatch] = useReducer(parserReducer, undefined, createInitialState);

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const handleGrantConsent = useCallback(() => {
    grantAiShareConsent('nutrition');
    dispatch({ type: 'grantConsent' });
  }, []);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    dispatch({ type: 'stopParse' });
  }, []);

  const runParse = useCallback(
    async (textToParse: string) => {
      const trimmed = textToParse.trim();
      if (!trimmed || state.loading || !availability.available) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      dispatch({ type: 'startParse', trimmed });

      try {
        const result = await parseMealDescription(trimmed, { signal: controller.signal });
        if (mountedRef.current && !controller.signal.aborted) {
          dispatch({
            type: 'parseSuccess',
            items: result.items.map(toEditableItem),
            rawAnswer: result.rawAnswer,
          });
        }
      } catch (err) {
        if (mountedRef.current && !isAbortLike(err, controller.signal)) {
          // Preserve any prior parsedItems on error so the user never loses edits.
          dispatch({ type: 'parseError', message: humanizeAIError(err) });
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        if (mountedRef.current) {
          dispatch({ type: 'finishParse' });
        }
      }
    },
    [availability.available, state.loading]
  );

  const handleParse = useCallback(() => {
    void runParse(state.query);
  }, [state.query, runParse]);

  const handleRetry = useCallback(() => {
    void runParse(state.lastQuery || state.query);
  }, [state.lastQuery, state.query, runParse]);

  const handleQueryChange = useCallback((value: string) => {
    dispatch({ type: 'setQuery', value });
  }, []);

  const handleSelectExample = useCallback((example: string) => {
    dispatch({ type: 'selectExample', example });
    textareaRef.current?.focus();
  }, []);

  const handleMultiplierChange = useCallback((id: string, mult: number) => {
    dispatch({ type: 'setMultiplier', id, mult });
  }, []);

  const handleNumericFieldChange = useCallback(
    (id: string, field: NumericMacroField, rawValue: string) => {
      dispatch({ type: 'setNumericField', id, field, rawValue });
    },
    []
  );

  const handleServingChange = useCallback((id: string, value: string) => {
    dispatch({ type: 'setServing', id, value });
  }, []);

  const handleRemoveItem = useCallback((id: string) => {
    dispatch({ type: 'removeItem', id });
  }, []);

  const handleAddSingle = useCallback(
    (item: EditableMealItem) => {
      onAddFoods([toFoodItem(item)]);
      dispatch({ type: 'removeItem', id: item.id });
    },
    [onAddFoods]
  );

  const handleAddAll = useCallback(() => {
    if (state.parsedItems.length === 0) return;
    onAddFoods(state.parsedItems.map(toFoodItem));
    dispatch({ type: 'clearAfterAddAll' });
    onClose();
  }, [state.parsedItems, onAddFoods, onClose]);

  const totals = useMemo(() => computeMealTotals(state.parsedItems), [state.parsedItems]);
  const canSubmit = !state.loading && state.query.trim().length > 0;
  const isReady = availability.available && state.consented;

  return (
    <section dir="rtl" aria-label="תיאור ארוחה עם AI" className="nut-ai-shell">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles
            size={16}
            style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
            aria-hidden="true"
          />
          <h3
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 15,
              fontWeight: 700,
              color: 'var(--fs-heading)',
              margin: 0,
              textAlign: 'start',
            }}
          >
            תיאור ארוחה חופשי ב-AI
          </h3>
        </div>
        <button
          type="button"
          onClick={() => {
            abortRef.current?.abort();
            onClose();
          }}
          aria-label="סגירת תיאור ארוחה ב-AI"
          className="nut-ai-close-btn focus-ring"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {!isReady ? (
        <AiAvailabilityGate
          uid={uid}
          availability={availability}
          consented={state.consented}
          onClearGuest={clearGuest}
          onGrantConsent={handleGrantConsent}
        />
      ) : (
        <div className="space-y-3">
          <AiMealInputSection
            uid={uid}
            query={state.query}
            loading={state.loading}
            canSubmit={canSubmit}
            error={state.error}
            textareaRef={textareaRef}
            onQueryChange={handleQueryChange}
            onSelectExample={handleSelectExample}
            onParse={handleParse}
            onStop={handleStop}
            onRetry={handleRetry}
          />

          {state.parsedItems.length > 0 ? (
            <div className="space-y-3 pt-1">
              <AiMealTotalsCard totals={totals} />

              <div className="space-y-2.5">
                {state.parsedItems.map((item) => (
                  <AiParsedItemCard
                    key={item.id}
                    uid={uid}
                    item={item}
                    onAddSingle={handleAddSingle}
                    onRemove={handleRemoveItem}
                    onMultiplierChange={handleMultiplierChange}
                    onServingChange={handleServingChange}
                    onNumericFieldChange={handleNumericFieldChange}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={handleAddAll}
                className="nut-ai-add-all-btn focus-ring flex items-center justify-center gap-1.5 active:scale-[0.98] motion-reduce:active:scale-100"
              >
                <Check size={16} aria-hidden="true" />
                הוספת הכול ליומן
              </button>

              <AiAnswerFooter
                key={state.rawAnswer}
                surface="meal_parser"
                subject="nutrition"
                question={state.lastQuery}
                answer={state.rawAnswer}
              />
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
});
