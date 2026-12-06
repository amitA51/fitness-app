// ============================================================================
// AiMealParser — free-text Hebrew/English meal breakdown inside AddMealModal
// ----------------------------------------------------------------------------
// Gates on useAiAvailability() (sign-in prompt for guests before consent),
// honors Apple 5.1.2(i) explicit consent (aiConsent 'nutrition' scope) and
// Google Play generative-AI reporting (AiAnswerFooter), supports AbortController
// Stop/Cancel + Retry (preserving prior parsed items on error), and provides
// meal totals, DB-verified badges, portion multipliers, and inline editing.
// ============================================================================

import {
  Check,
  Loader2,
  LogIn,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  type CSSProperties,
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AiAnswerFooter } from '../../../components/ai/AiAnswerFooter';
import { useAuth } from '../../../contexts/AuthContext';
import { grantAiShareConsent, hasAiShareConsent } from '../../../services/ai/aiConsent';
import { AIError } from '../../../services/ai/core';
import { humanizeAIError } from '../../../services/ai/errorMessages';
import {
  MEAL_DESCRIPTION_MAX_CHARS,
  type ParsedFoodItem,
  parseMealDescription,
} from '../../../services/ai/mealParser';
import { useAiAvailability } from '../../../services/ai/useAiAvailability';
import type { FoodItem } from '../../../types';

interface AiMealParserProps {
  onAddFoods: (items: FoodItem[]) => void;
  onClose: () => void;
}

interface EditableMealItem {
  id: string;
  name: string;
  servingSize: string;
  baseCalories: number;
  baseProtein: number;
  baseCarbs: number;
  baseFat: number;
  baseFiber: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  multiplier: number;
  verified?: boolean;
}

const EXAMPLE_MEALS: readonly string[] = [
  '200 גרם חזה עוף, כוס אורז וסלט',
  'שייק חלבון עם בננה ושיבולת שועל',
  '3 ביצים, 2 פרוסות לחם מלא וקוטג׳',
];

const PORTION_MULTIPLIERS: readonly number[] = [0.5, 1, 1.5, 2];

const round1 = (value: number): number => Math.round(value * 10) / 10;

function toEditableItem(item: ParsedFoodItem): EditableMealItem {
  return {
    id: item.id,
    name: item.name,
    servingSize: item.servingSize,
    baseCalories: item.calories,
    baseProtein: item.protein,
    baseCarbs: item.carbs,
    baseFat: item.fat,
    baseFiber: item.fiber,
    calories: item.calories,
    protein: item.protein,
    carbs: item.carbs,
    fat: item.fat,
    fiber: item.fiber,
    multiplier: 1,
    verified: item.verified,
  };
}

function toFoodItem(item: EditableMealItem): FoodItem {
  return {
    id: item.id,
    name: item.name,
    servingSize: item.servingSize.trim() || 'מנה אחת',
    calories: Math.max(0, Math.round(item.calories)),
    protein: Math.max(0, round1(item.protein)),
    carbs: Math.max(0, round1(item.carbs)),
    fat: Math.max(0, round1(item.fat)),
    fiber: Math.max(0, round1(item.fiber)),
    servings: 1,
  };
}

function isAbortLike(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  if (err instanceof AIError && err.code === 'cancelled') return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
}

const inputBaseStyle: CSSProperties = {
  width: '100%',
  minHeight: 44,
  borderRadius: 'var(--radius-md)',
  padding: '8px 10px',
  backgroundColor: 'var(--fs-surface-2)',
  border: '1px solid var(--color-border)',
  color: 'var(--fs-ink)',
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  fontWeight: 600,
};

export const AiMealParser = memo(function AiMealParser({ onAddFoods, onClose }: AiMealParserProps) {
  const uid = useId();
  const availability = useAiAvailability();
  const { clearGuest } = useAuth();

  const [consented, setConsented] = useState(() => hasAiShareConsent('nutrition'));
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsedItems, setParsedItems] = useState<EditableMealItem[]>([]);
  const [rawAnswer, setRawAnswer] = useState('');
  const [lastQuery, setLastQuery] = useState('');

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
    setConsented(true);
  }, []);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  }, []);

  const runParse = useCallback(
    async (textToParse: string) => {
      const trimmed = textToParse.trim();
      if (!trimmed || loading || !availability.available) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);
      setLastQuery(trimmed);

      try {
        const result = await parseMealDescription(trimmed, { signal: controller.signal });
        if (!mountedRef.current || controller.signal.aborted) return;
        setParsedItems(result.items.map(toEditableItem));
        setRawAnswer(result.rawAnswer);
      } catch (err) {
        if (!mountedRef.current) return;
        if (isAbortLike(err, controller.signal)) return;
        // Preserve any prior parsedItems on error so the user never loses edits.
        setError(humanizeAIError(err));
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    },
    [availability.available, loading]
  );

  const handleParse = useCallback(() => {
    void runParse(query);
  }, [query, runParse]);

  const handleRetry = useCallback(() => {
    void runParse(lastQuery || query);
  }, [lastQuery, query, runParse]);

  const handleSelectExample = useCallback((example: string) => {
    setQuery(example);
    setError(null);
    textareaRef.current?.focus();
  }, []);

  const handleMultiplierChange = useCallback((id: string, mult: number) => {
    setParsedItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        return {
          ...item,
          multiplier: mult,
          calories: Math.round(item.baseCalories * mult),
          protein: round1(item.baseProtein * mult),
          carbs: round1(item.baseCarbs * mult),
          fat: round1(item.baseFat * mult),
          fiber: round1(item.baseFiber * mult),
        };
      })
    );
  }, []);

  const handleNumericFieldChange = useCallback(
    (id: string, field: 'calories' | 'protein' | 'carbs' | 'fat', rawValue: string) => {
      const parsed = rawValue.trim() === '' ? 0 : Number(rawValue);
      if (!Number.isFinite(parsed) || parsed < 0) return;

      const max = field === 'calories' ? 5000 : 500;
      const clamped =
        field === 'calories' ? Math.round(Math.min(parsed, max)) : round1(Math.min(parsed, max));

      setParsedItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const baseValue = item.multiplier > 0 ? clamped / item.multiplier : clamped;
          if (field === 'calories') {
            return { ...item, calories: clamped, baseCalories: baseValue };
          }
          if (field === 'protein') {
            return { ...item, protein: clamped, baseProtein: baseValue };
          }
          if (field === 'carbs') {
            return { ...item, carbs: clamped, baseCarbs: baseValue };
          }
          return { ...item, fat: clamped, baseFat: baseValue };
        })
      );
    },
    []
  );

  const handleServingChange = useCallback((id: string, value: string) => {
    setParsedItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, servingSize: value.slice(0, 40) } : item))
    );
  }, []);

  const handleRemoveItem = useCallback((id: string) => {
    setParsedItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleAddSingle = useCallback(
    (item: EditableMealItem) => {
      onAddFoods([toFoodItem(item)]);
      setParsedItems((prev) => prev.filter((p) => p.id !== item.id));
    },
    [onAddFoods]
  );

  const handleAddAll = useCallback(() => {
    if (parsedItems.length === 0) return;
    onAddFoods(parsedItems.map(toFoodItem));
    setParsedItems([]);
    setQuery('');
    onClose();
  }, [parsedItems, onAddFoods, onClose]);

  const totals = useMemo(() => {
    return parsedItems.reduce(
      (acc, item) => ({
        calories: acc.calories + Math.round(item.calories),
        protein: round1(acc.protein + item.protein),
        carbs: round1(acc.carbs + item.carbs),
        fat: round1(acc.fat + item.fat),
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }, [parsedItems]);

  const canSubmit = !loading && query.trim().length > 0;

  return (
    <section
      dir="rtl"
      aria-label="תיאור ארוחה עם AI"
      style={{
        backgroundColor: 'var(--fs-surface-2)',
        borderRadius: 'var(--radius-xl)',
        padding: 14,
        border: '1px solid var(--color-border)',
      }}
    >
      {/* Header */}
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
          className="focus-ring"
          style={{
            minWidth: 44,
            minHeight: 44,
            borderRadius: 'var(--radius-full)',
            background: 'var(--fs-surface)',
            border: '1px solid var(--color-border)',
            color: 'var(--fs-muted)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {/* Availability gates (guest / offline / unconfigured) */}
      {!availability.available ? (
        <div className="space-y-3">
          <div className="flex items-start gap-2.5">
            {availability.reason === 'offline' && (
              <WifiOff
                size={16}
                aria-hidden="true"
                style={{ color: 'var(--fs-muted)', marginTop: 2, flexShrink: 0 }}
              />
            )}
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13.5,
                color: 'var(--fs-muted)',
                margin: 0,
                lineHeight: 1.55,
                textAlign: 'start',
              }}
            >
              {availability.reason === 'guest'
                ? 'פירוק ארוחות ב-AI זמין בחשבון מחובר. אפשר להתחבר או להמשיך לחפש מזון ולסרוק ברקוד למטה.'
                : availability.reason === 'offline'
                  ? 'אין חיבור לאינטרנט כרגע. אפשר להמשיך לחפש מזון מהספרייה המקומית למטה.'
                  : 'ניתוח ארוחות ב-AI אינו זמין כרגע. אפשר להמשיך לחפש מזון או לסרוק ברקוד למטה.'}
            </p>
          </div>
          {availability.reason === 'guest' && (
            <button
              type="button"
              onClick={clearGuest}
              className="focus-ring flex items-center justify-center gap-2 active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                width: '100%',
                minHeight: 44,
                padding: '10px 14px',
                borderRadius: 'var(--radius-full)',
                backgroundColor: 'var(--btn-primary-bg)',
                color: 'var(--btn-primary-text)',
                border: 'none',
                fontFamily: 'var(--font-body)',
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <LogIn size={16} className="rtl:-scale-x-100" aria-hidden="true" />
              התחברות או הרשמה
            </button>
          )}
        </div>
      ) : !consented ? (
        /* App Store 5.1.2(i) explicit consent gate */
        <div className="space-y-3">
          <p
            id={`${uid}-consent`}
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13.5,
              color: 'var(--fs-ink)',
              margin: 0,
              lineHeight: 1.55,
              textAlign: 'start',
            }}
          >
            הטקסט שתקלידו יישלח לשירות AI חיצוני לצורך הערכת קלוריות ומאקרו. לא נשלחים פרטים מזהים.
          </p>
          <button
            type="button"
            onClick={handleGrantConsent}
            aria-describedby={`${uid}-consent`}
            className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
            style={{
              width: '100%',
              minHeight: 44,
              padding: '10px 14px',
              borderRadius: 'var(--radius-full)',
              backgroundColor: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-text)',
              border: 'none',
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            אישור והמשך
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* 3 tap-to-fill natural Hebrew example chips */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="דוגמאות לתיאור ארוחה">
            {EXAMPLE_MEALS.map((example) => (
              <button
                key={example}
                type="button"
                disabled={loading}
                onClick={() => handleSelectExample(example)}
                className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                style={{
                  minHeight: 44,
                  padding: '6px 12px',
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: 'var(--fs-surface)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  textAlign: 'start',
                  cursor: loading ? 'not-allowed' : 'pointer',
                  opacity: loading ? 0.55 : 1,
                }}
              >
                {example}
              </button>
            ))}
          </div>

          {/* Input textarea */}
          <div>
            <label htmlFor={`${uid}-input`} className="sr-only">
              תארו מה אכלתם
            </label>
            <textarea
              ref={textareaRef}
              id={`${uid}-input`}
              dir="auto"
              rows={2}
              maxLength={MEAL_DESCRIPTION_MAX_CHARS}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  handleParse();
                }
              }}
              placeholder="למשל: 200 גרם חזה עוף, כוס אורז לבן וכף טחינה"
              style={{
                width: '100%',
                borderRadius: 'var(--radius-lg)',
                padding: '10px 12px',
                backgroundColor: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
                fontSize: 14,
                lineHeight: 1.5,
                resize: 'vertical',
              }}
            />
          </div>

          {/* Submit / Stop controls */}
          {loading ? (
            <div className="flex items-center gap-2">
              <div
                role="status"
                aria-live="polite"
                className="flex-1 flex items-center justify-center gap-2"
                style={{
                  minHeight: 44,
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: 'var(--fs-surface)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--fs-muted)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                <Loader2
                  size={15}
                  className="animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <span>מחשב ערכים…</span>
              </div>
              <button
                type="button"
                onClick={handleStop}
                className="focus-ring inline-flex items-center justify-center gap-1.5 active:scale-[0.98] motion-reduce:active:scale-100"
                style={{
                  minHeight: 44,
                  paddingInline: 16,
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: 'var(--color-error-muted)',
                  color: 'var(--color-error-fg)',
                  border: '1px solid var(--color-error)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <Square size={13} aria-hidden="true" />
                עצירה
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleParse}
              disabled={!canSubmit}
              className="focus-ring flex items-center justify-center gap-2 active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                width: '100%',
                minHeight: 44,
                padding: '10px 14px',
                borderRadius: 'var(--radius-full)',
                backgroundColor: canSubmit ? 'var(--btn-primary-bg)' : 'var(--fs-surface)',
                color: canSubmit ? 'var(--btn-primary-text)' : 'var(--fs-muted)',
                border: canSubmit ? 'none' : '1px solid var(--color-border)',
                fontFamily: 'var(--font-body)',
                fontSize: 14,
                fontWeight: 700,
                cursor: canSubmit ? 'pointer' : 'not-allowed',
              }}
            >
              <Sparkles size={15} aria-hidden="true" />
              חישוב ערכים
            </button>
          )}

          {/* Error + explicit Retry */}
          {error && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 flex-wrap"
              style={{
                backgroundColor: 'var(--color-error-muted)',
                border: '1px solid var(--color-error)',
                borderRadius: 'var(--radius-lg)',
                padding: '10px 12px',
              }}
            >
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--color-error-fg)',
                  margin: 0,
                  flex: 1,
                  minWidth: 160,
                  textAlign: 'start',
                }}
              >
                {error}
              </p>
              <button
                type="button"
                onClick={handleRetry}
                className="focus-ring inline-flex items-center gap-1.5"
                style={{
                  minHeight: 44,
                  paddingInline: 12,
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: 'var(--fs-surface)',
                  color: 'var(--fs-ink)',
                  border: '1px solid var(--color-border-strong)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                נסו שוב
              </button>
            </div>
          )}

          {/* Parsed preview with Meal Totals, verified badges, multipliers, and inline editing */}
          {parsedItems.length > 0 && (
            <div className="space-y-3 pt-1">
              {/* Meal Totals summary header */}
              <div
                aria-label="סיכום ערכים לארוחה"
                style={{
                  backgroundColor: 'var(--fs-surface)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '12px 14px',
                  border: '1px solid var(--color-border)',
                }}
              >
                <div className="flex items-baseline justify-between gap-2 mb-2">
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    סה״כ לארוחה
                  </span>
                  <div className="flex items-baseline gap-1">
                    <span
                      className="kinetic-number"
                      dir="ltr"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 20,
                        fontWeight: 700,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      {totals.calories}
                    </span>
                    <span
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 12,
                        fontWeight: 600,
                        color: 'var(--fs-muted)',
                      }}
                    >
                      קק״ל
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div
                    style={{
                      backgroundColor: 'var(--fs-surface-2)',
                      borderRadius: 'var(--radius-md)',
                      padding: '6px 8px',
                      textAlign: 'center',
                    }}
                  >
                    <div
                      className="kinetic-number"
                      dir="ltr"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 15,
                        fontWeight: 700,
                        color: 'var(--fs-accent-text)',
                      }}
                    >
                      {totals.protein}g
                    </div>
                    <div
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 11,
                        color: 'var(--fs-muted)',
                      }}
                    >
                      חלבון
                    </div>
                  </div>
                  <div
                    style={{
                      backgroundColor: 'var(--fs-surface-2)',
                      borderRadius: 'var(--radius-md)',
                      padding: '6px 8px',
                      textAlign: 'center',
                    }}
                  >
                    <div
                      className="kinetic-number"
                      dir="ltr"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 15,
                        fontWeight: 700,
                        color: 'var(--fs-link)',
                      }}
                    >
                      {totals.carbs}g
                    </div>
                    <div
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 11,
                        color: 'var(--fs-muted)',
                      }}
                    >
                      פחמימות
                    </div>
                  </div>
                  <div
                    style={{
                      backgroundColor: 'var(--fs-surface-2)',
                      borderRadius: 'var(--radius-md)',
                      padding: '6px 8px',
                      textAlign: 'center',
                    }}
                  >
                    <div
                      className="kinetic-number"
                      dir="ltr"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 15,
                        fontWeight: 700,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      {totals.fat}g
                    </div>
                    <div
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 11,
                        color: 'var(--fs-muted)',
                      }}
                    >
                      שומן
                    </div>
                  </div>
                </div>
              </div>

              {/* Editable items list */}
              <div className="space-y-2.5">
                {parsedItems.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      backgroundColor: 'var(--fs-surface)',
                      borderRadius: 'var(--radius-lg)',
                      padding: 12,
                      border: '1px solid var(--color-border)',
                      display: 'grid',
                      gap: 10,
                    }}
                  >
                    {/* Top row: item name + verified badge + single add & remove buttons */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 14.5,
                              fontWeight: 700,
                              color: 'var(--fs-ink)',
                            }}
                          >
                            <bdi>{item.name}</bdi>
                          </span>
                          {item.verified && (
                            <span
                              className="inline-flex items-center gap-1"
                              style={{
                                padding: '2px 8px',
                                borderRadius: 'var(--radius-full)',
                                backgroundColor:
                                  'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface-2))',
                                color: 'var(--fs-accent-text)',
                                fontFamily: 'var(--font-body)',
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              <ShieldCheck size={12} aria-hidden="true" />
                              מאומת
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAddSingle(item)}
                          aria-label={`הוספת ${item.name} ליומן`}
                          className="focus-ring"
                          style={{
                            minWidth: 44,
                            minHeight: 44,
                            borderRadius: 'var(--radius-md)',
                            backgroundColor: 'var(--fs-surface-2)',
                            color: 'var(--fs-ink)',
                            border: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          <Plus size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          aria-label={`הסרת ${item.name}`}
                          className="focus-ring"
                          style={{
                            minWidth: 44,
                            minHeight: 44,
                            borderRadius: 'var(--radius-md)',
                            backgroundColor: 'var(--color-error-muted)',
                            color: 'var(--color-error-fg)',
                            border: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Portion multiplier pills */}
                    <div
                      className="grid grid-cols-4 gap-1.5"
                      role="group"
                      aria-label={`מכפיל מנה עבור ${item.name}`}
                    >
                      {PORTION_MULTIPLIERS.map((mult) => {
                        const active = item.multiplier === mult;
                        return (
                          <button
                            key={mult}
                            type="button"
                            aria-pressed={active}
                            onClick={() => handleMultiplierChange(item.id, mult)}
                            className="focus-ring active:scale-[0.97] motion-reduce:active:scale-100"
                            style={{
                              minHeight: 44,
                              borderRadius: 'var(--radius-full)',
                              backgroundColor: active
                                ? 'var(--nav-pill-bg)'
                                : 'var(--fs-surface-2)',
                              color: active ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                              border: active
                                ? '1px solid var(--nav-pill-bg)'
                                : '1px solid var(--color-border)',
                              fontFamily: 'var(--font-mono)',
                              fontSize: 12.5,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <span dir="ltr">{mult}×</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Serving size input */}
                    <div>
                      <label
                        htmlFor={`${uid}-${item.id}-serving`}
                        style={{
                          display: 'block',
                          fontFamily: 'var(--font-body)',
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: 'var(--fs-muted)',
                          marginBottom: 4,
                          textAlign: 'start',
                        }}
                      >
                        גודל מנה
                      </label>
                      <input
                        id={`${uid}-${item.id}-serving`}
                        type="text"
                        dir="auto"
                        value={item.servingSize}
                        onChange={(e) => handleServingChange(item.id, e.target.value)}
                        style={inputBaseStyle}
                      />
                    </div>

                    {/* Inline editable calories / P / C / F */}
                    <div className="grid grid-cols-4 gap-1.5">
                      <div>
                        <label
                          htmlFor={`${uid}-${item.id}-kcal`}
                          style={{
                            display: 'block',
                            fontFamily: 'var(--font-body)',
                            fontSize: 11,
                            fontWeight: 600,
                            color: 'var(--fs-muted)',
                            marginBottom: 3,
                            textAlign: 'start',
                          }}
                        >
                          קק״ל
                        </label>
                        <input
                          id={`${uid}-${item.id}-kcal`}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={5000}
                          step={1}
                          dir="ltr"
                          className="kinetic-number"
                          value={item.calories}
                          onChange={(e) =>
                            handleNumericFieldChange(item.id, 'calories', e.target.value)
                          }
                          style={{ ...inputBaseStyle, textAlign: 'center', paddingInline: 6 }}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`${uid}-${item.id}-p`}
                          style={{
                            display: 'block',
                            fontFamily: 'var(--font-body)',
                            fontSize: 11,
                            fontWeight: 600,
                            color: 'var(--fs-accent-text)',
                            marginBottom: 3,
                            textAlign: 'start',
                          }}
                        >
                          חלבון
                        </label>
                        <input
                          id={`${uid}-${item.id}-p`}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={500}
                          step={0.5}
                          dir="ltr"
                          className="kinetic-number"
                          value={item.protein}
                          onChange={(e) =>
                            handleNumericFieldChange(item.id, 'protein', e.target.value)
                          }
                          style={{ ...inputBaseStyle, textAlign: 'center', paddingInline: 6 }}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`${uid}-${item.id}-c`}
                          style={{
                            display: 'block',
                            fontFamily: 'var(--font-body)',
                            fontSize: 11,
                            fontWeight: 600,
                            color: 'var(--fs-link)',
                            marginBottom: 3,
                            textAlign: 'start',
                          }}
                        >
                          פחמימות
                        </label>
                        <input
                          id={`${uid}-${item.id}-c`}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={500}
                          step={0.5}
                          dir="ltr"
                          className="kinetic-number"
                          value={item.carbs}
                          onChange={(e) =>
                            handleNumericFieldChange(item.id, 'carbs', e.target.value)
                          }
                          style={{ ...inputBaseStyle, textAlign: 'center', paddingInline: 6 }}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`${uid}-${item.id}-f`}
                          style={{
                            display: 'block',
                            fontFamily: 'var(--font-body)',
                            fontSize: 11,
                            fontWeight: 600,
                            color: 'var(--fs-muted)',
                            marginBottom: 3,
                            textAlign: 'start',
                          }}
                        >
                          שומן
                        </label>
                        <input
                          id={`${uid}-${item.id}-f`}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={500}
                          step={0.5}
                          dir="ltr"
                          className="kinetic-number"
                          value={item.fat}
                          onChange={(e) => handleNumericFieldChange(item.id, 'fat', e.target.value)}
                          style={{ ...inputBaseStyle, textAlign: 'center', paddingInline: 6 }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleAddAll}
                className="focus-ring flex items-center justify-center gap-1.5 active:scale-[0.98] motion-reduce:active:scale-100"
                style={{
                  width: '100%',
                  minHeight: 48,
                  padding: '10px 16px',
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: 'var(--btn-primary-bg)',
                  color: 'var(--btn-primary-text)',
                  border: 'none',
                  fontFamily: 'var(--font-body)',
                  fontSize: 14.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Check size={16} aria-hidden="true" />
                הוספת הכול ליומן
              </button>

              <AiAnswerFooter
                key={rawAnswer}
                surface="meal_parser"
                subject="nutrition"
                question={lastQuery}
                answer={rawAnswer}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
});
