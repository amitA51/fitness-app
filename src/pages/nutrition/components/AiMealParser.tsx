// ============================================================================
// AiMealParser — free-text Hebrew/English meal breakdown inside AddMealModal
// ----------------------------------------------------------------------------
// Respects Apple 5.1.2(i) explicit consent (aiConsent 'nutrition' scope) and
// Google Play generative-AI reporting (AiAnswerFooter). Uses only --fs-* tokens.
// ============================================================================

import { Check, Plus, Sparkles, X } from 'lucide-react';
import { memo, useCallback, useState } from 'react';
import { AiAnswerFooter } from '../../../components/ai/AiAnswerFooter';
import { MACRO_COLORS } from '../../../constants/nutrition';
import { grantAiShareConsent, hasAiShareConsent } from '../../../services/ai/aiConsent';
import { humanizeAIError } from '../../../services/ai/errorMessages';
import {
  MEAL_DESCRIPTION_MAX_CHARS,
  isAiMealParserAvailable,
  parseMealDescription,
} from '../../../services/ai/mealParser';
import type { FoodItem } from '../../../types';

interface AiMealParserProps {
  onAddFoods: (items: FoodItem[]) => void;
  onClose: () => void;
}

export const AiMealParser = memo(function AiMealParser({ onAddFoods, onClose }: AiMealParserProps) {
  const [consented, setConsented] = useState(() => hasAiShareConsent('nutrition'));
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsedItems, setParsedItems] = useState<FoodItem[]>([]);
  const [rawAnswer, setRawAnswer] = useState<string>('');
  const [lastQuery, setLastQuery] = useState<string>('');

  const available = isAiMealParserAvailable();

  const handleGrantConsent = useCallback(() => {
    grantAiShareConsent('nutrition');
    setConsented(true);
  }, []);

  const handleParse = useCallback(async () => {
    const trimmed = query.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);
    setParsedItems([]);
    try {
      const result = await parseMealDescription(trimmed);
      setParsedItems(result.items);
      setRawAnswer(result.rawAnswer);
      setLastQuery(trimmed);
    } catch (err) {
      setError(humanizeAIError(err));
    } finally {
      setLoading(false);
    }
  }, [query, loading]);

  const handleAddAll = useCallback(() => {
    if (parsedItems.length === 0) return;
    onAddFoods(parsedItems);
    setParsedItems([]);
    setQuery('');
    onClose();
  }, [parsedItems, onAddFoods, onClose]);

  const handleAddSingle = useCallback(
    (item: FoodItem) => {
      onAddFoods([item]);
      setParsedItems((prev) => prev.filter((p) => p.id !== item.id));
    },
    [onAddFoods]
  );

  return (
    <section
      aria-label="תיאור ארוחה עם AI"
      style={{
        backgroundColor: 'var(--fs-surface-2)',
        borderRadius: '16px',
        padding: '14px',
        border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, var(--color-separator))',
      }}
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-1.5">
          <Sparkles size={15} style={{ color: 'var(--fs-accent-2)' }} aria-hidden="true" />
          <h3
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 14,
              fontWeight: 700,
              color: 'var(--fs-ink)',
              margin: 0,
            }}
          >
            תיאור ארוחה חופשי ב-AI
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="סגירת תיאור ארוחה ב-AI"
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: 'var(--fs-surface)',
            border: '1px solid var(--color-separator)',
            color: 'var(--fs-muted)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      {!available ? (
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            color: 'var(--fs-muted)',
            margin: 0,
            lineHeight: 1.5,
          }}
        >
          ניתוח ארוחות ב-AI זמין למשתמשים מחוברים עם חיבור לאינטרנט. אפשר להמשיך לחפש מזון או לסרוק
          ברקוד למטה.
        </p>
      ) : !consented ? (
        <div className="space-y-3">
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              color: 'var(--fs-ink)',
              margin: 0,
              lineHeight: 1.55,
            }}
          >
            הטקסט שתקלידו יישלח לשירות AI חיצוני לצורך הערכת קלוריות ומאקרו. לא נשלחים פרטים מזהים.
          </p>
          <button
            type="button"
            onClick={handleGrantConsent}
            className="focus-ring"
            style={{
              width: '100%',
              minHeight: 44,
              padding: '10px 14px',
              borderRadius: 12,
              backgroundColor: 'var(--fs-primary)',
              color: 'var(--fs-accent)',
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
          <div>
            <label htmlFor="ai-meal-input" className="sr-only">
              תארו מה אכלתם
            </label>
            <textarea
              id="ai-meal-input"
              dir="auto"
              rows={2}
              maxLength={MEAL_DESCRIPTION_MAX_CHARS}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleParse();
                }
              }}
              placeholder="למשל: 200 גרם חזה עוף, כוס אורז לבן וכף טחינה"
              style={{
                width: '100%',
                borderRadius: 12,
                padding: '10px 12px',
                backgroundColor: 'var(--fs-surface)',
                border: '1px solid var(--color-separator)',
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
                fontSize: 14,
                lineHeight: 1.5,
                resize: 'vertical',
              }}
            />
          </div>

          <button
            type="button"
            onClick={() => void handleParse()}
            disabled={loading || !query.trim()}
            aria-busy={loading}
            className="focus-ring flex items-center justify-center gap-2"
            style={{
              width: '100%',
              minHeight: 44,
              padding: '10px 14px',
              borderRadius: 12,
              backgroundColor: loading || !query.trim() ? 'var(--fs-surface)' : 'var(--fs-primary)',
              color: loading || !query.trim() ? 'var(--fs-muted)' : 'var(--fs-accent)',
              border: '1px solid var(--color-separator)',
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              fontWeight: 700,
              cursor: loading || !query.trim() ? 'not-allowed' : 'pointer',
            }}
          >
            <Sparkles size={15} aria-hidden="true" />
            {loading ? 'מחשב ערכים…' : 'חישוב ערכים'}
          </button>

          {error && (
            <p
              role="alert"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                color: 'var(--color-error)',
                margin: 0,
              }}
            >
              {error}
            </p>
          )}

          {parsedItems.length > 0 && (
            <div className="space-y-2 pt-1">
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  color: 'var(--fs-muted)',
                  margin: 0,
                }}
              >
                הערכה משוערת — ניתן לשנות כמויות או להסיר פריטים אחרי ההוספה.
              </p>

              <div className="space-y-1.5">
                {parsedItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2"
                    style={{
                      backgroundColor: 'var(--fs-surface)',
                      borderRadius: 12,
                      padding: '10px 12px',
                      border: '1px solid var(--color-separator)',
                    }}
                  >
                    <div className="min-w-0">
                      <div
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 14,
                          fontWeight: 600,
                          color: 'var(--fs-ink)',
                        }}
                      >
                        <bdi>{item.name}</bdi>{' '}
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 11,
                            color: 'var(--fs-muted)',
                            fontWeight: 400,
                          }}
                        >
                          · {item.servingSize}
                        </span>
                      </div>
                      <div
                        dir="ltr"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 11,
                          color: 'var(--fs-muted)',
                          textAlign: 'start',
                          fontVariantNumeric: 'tabular-nums',
                          marginTop: 2,
                        }}
                      >
                        <span style={{ color: MACRO_COLORS.calories, fontWeight: 700 }}>
                          {item.calories} kcal
                        </span>{' '}
                        · P {item.protein}g · C {item.carbs}g · F {item.fat}g
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddSingle(item)}
                      aria-label={`הוספת ${item.name} לארוחה`}
                      style={{
                        minWidth: 40,
                        minHeight: 40,
                        borderRadius: 10,
                        backgroundColor: 'var(--fs-surface-2)',
                        color: 'var(--fs-ink)',
                        border: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      <Plus size={16} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleAddAll}
                className="focus-ring flex items-center justify-center gap-1.5"
                style={{
                  width: '100%',
                  minHeight: 44,
                  padding: '10px 14px',
                  borderRadius: 12,
                  backgroundColor: 'var(--fs-accent)',
                  color: 'var(--color-ink-on-accent)',
                  border: 'none',
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Check size={16} aria-hidden="true" />
                הוספת כל הפריטים לארוחה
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
