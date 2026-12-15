import { Loader2, RotateCcw, Sparkles, Square } from 'lucide-react';
import { type RefObject, memo } from 'react';
import { MEAL_DESCRIPTION_MAX_CHARS } from '../../../../services/ai/mealParser';
import { EXAMPLE_MEALS } from './aiMealParserUtils';

interface AiMealInputSectionProps {
  uid: string;
  query: string;
  loading: boolean;
  canSubmit: boolean;
  error: string | null;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onQueryChange: (value: string) => void;
  onSelectExample: (example: string) => void;
  onParse: () => void;
  onStop: () => void;
  onRetry: () => void;
}

export const AiMealInputSection = memo(function AiMealInputSection({
  uid,
  query,
  loading,
  canSubmit,
  error,
  textareaRef,
  onQueryChange,
  onSelectExample,
  onParse,
  onStop,
  onRetry,
}: AiMealInputSectionProps) {
  const inputId = `${uid}-input`;

  return (
    <div className="space-y-3">
      {/* Tap-to-fill Hebrew example chips */}
      <fieldset className="nut-fieldset">
        <legend className="sr-only">דוגמאות לתיאור ארוחה</legend>
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLE_MEALS.map((example) => (
            <button
              key={example}
              type="button"
              disabled={loading}
              onClick={() => onSelectExample(example)}
              className="nut-ai-example-chip focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
            >
              {example}
            </button>
          ))}
        </div>
      </fieldset>

      {/* Free-text description textarea */}
      <div>
        <label htmlFor={inputId} className="sr-only">
          תארו מה אכלתם
        </label>
        <textarea
          ref={textareaRef}
          id={inputId}
          aria-label="תארו מה אכלתם"
          dir="auto"
          rows={2}
          maxLength={MEAL_DESCRIPTION_MAX_CHARS}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              onParse();
            }
          }}
          placeholder="למשל: 200 גרם חזה עוף, כוס אורז לבן וכף טחינה"
          className="nut-ai-textarea focus-ring"
        />
      </div>

      {/* Submit / Loading status + Stop control */}
      {loading ? (
        <div className="flex items-center gap-2">
          <output
            aria-live="polite"
            className="nut-ai-status-pill flex-1 flex items-center justify-center gap-2"
          >
            <Loader2
              size={15}
              className="animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            <span>מחשב ערכים…</span>
          </output>
          <button
            type="button"
            onClick={onStop}
            className="nut-ai-stop-btn focus-ring inline-flex items-center justify-center gap-1.5 active:scale-[0.98] motion-reduce:active:scale-100"
          >
            <Square size={13} aria-hidden="true" />
            עצירה
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={onParse}
          disabled={!canSubmit}
          className="nut-ai-primary-btn focus-ring flex items-center justify-center gap-2 active:scale-[0.98] motion-reduce:active:scale-100"
        >
          <Sparkles size={15} aria-hidden="true" />
          חישוב ערכים
        </button>
      )}

      {/* Inline error with explicit retry */}
      {error ? (
        <div
          role="alert"
          className="nut-ai-error-box flex items-center justify-between gap-2 flex-wrap"
        >
          <p className="nut-ai-error-text">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="nut-ai-retry-btn focus-ring inline-flex items-center gap-1.5"
          >
            <RotateCcw size={14} aria-hidden="true" />
            נסו שוב
          </button>
        </div>
      ) : null}
    </div>
  );
});
