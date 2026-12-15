// ============================================================================
// CoachComposer — Sticky consent disclosure + auto-growing Hebrew message form
// ============================================================================

import { Square } from 'lucide-react';
import {
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
  memo,
  useCallback,
} from 'react';
import { SendHaloButton } from '../../ui/SendHaloButton';
import { QUESTION_MAX_CHARS } from './coachHelpers';

interface CoachComposerProps {
  uid: string;
  consentId: string;
  input: string;
  consent: boolean;
  available: boolean;
  streaming: boolean;
  canSend: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  sendBtnRef: RefObject<HTMLButtonElement | null>;
  onChangeInput: (value: string) => void;
  onSubmit: (e: FormEvent) => void;
  onStop: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
}

function resizeTextarea(el: HTMLTextAreaElement, value: string): void {
  if (!value) {
    el.style.height = '48px';
    return;
  }
  el.style.height = 'auto';
  el.style.height = `${Math.min(136, Math.max(48, el.scrollHeight))}px`;
}

export const CoachComposer = memo(function CoachComposer({
  uid,
  consentId,
  input,
  consent,
  available,
  streaming,
  canSend,
  inputRef,
  sendBtnRef,
  onChangeInput,
  onSubmit,
  onStop,
  onKeyDown,
}: CoachComposerProps) {
  const handleTextareaChange = useCallback(
    (e: ChangeEvent<HTMLTextAreaElement>) => {
      const next = e.target.value;
      resizeTextarea(e.target, next);
      onChangeInput(next);
    },
    [onChangeInput]
  );

  const handleFormSubmit = useCallback(
    (e: FormEvent) => {
      onSubmit(e);
      if (inputRef.current) {
        inputRef.current.style.height = '48px';
      }
    },
    [inputRef, onSubmit]
  );

  const handleTextareaRef = useCallback(
    (el: HTMLTextAreaElement | null) => {
      (inputRef as { current: HTMLTextAreaElement | null }).current = el;
      if (el?.value) {
        resizeTextarea(el, el.value);
      }
    },
    [inputRef]
  );

  return (
    <form onSubmit={handleFormSubmit} className="ai-coach-composer">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={`${uid}-input`}
          className="text-[13.5px] font-semibold"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
        >
          השאלה שלכם למאמן
        </label>
        <div className="flex items-center gap-3">
          <span className="ai-caption hidden sm:inline">Enter לשליחה · Shift+Enter לשורה חדשה</span>
          {input.length >= QUESTION_MAX_CHARS * 0.8 && (
            <span
              className="kinetic-number text-[12px] font-semibold"
              dir="ltr"
              style={{
                color:
                  input.length >= QUESTION_MAX_CHARS ? 'var(--color-error-fg)' : 'var(--fs-muted)',
              }}
            >
              {input.length}/{QUESTION_MAX_CHARS}
            </span>
          )}
        </div>
      </div>

      {!consent && (
        <p id={consentId} className="ai-coach-consent-box">
          כדי לענות, השאלה וסיכום נתוני האימונים, העומס וההתאוששות שלכם נשלחים לשירות בינה מלאכותית
          חיצוני. השם והמייל שלכם לא נשלחים.
        </p>
      )}

      <div className="flex items-end gap-2 p-1.5 rounded-[var(--radius-xl)] border border-[var(--color-border-strong)] bg-[var(--fs-bg)] transition-[border-color,box-shadow] duration-150 focus-within:border-[var(--fs-accent)]">
        <textarea
          ref={handleTextareaRef}
          id={`${uid}-input`}
          rows={1}
          dir="auto"
          maxLength={QUESTION_MAX_CHARS}
          value={input}
          disabled={!available}
          onChange={handleTextareaChange}
          onKeyDown={onKeyDown}
          placeholder="שאלו על אימון היום, טכניקה, עומסים או התאוששות…"
          aria-label="השאלה שלכם למאמן"
          aria-describedby={consent ? undefined : consentId}
          className="ai-coach-textarea focus-ring"
        />

        {streaming ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="עצירת התשובה"
            className="ai-btn-stop shrink-0 focus-ring"
          >
            <Square size={14} aria-hidden="true" />
            עצירה
          </button>
        ) : (
          <SendHaloButton
            ref={sendBtnRef}
            canSend={canSend}
            fillRatio={Math.min(1, input.trim().length / 18)}
            label={consent ? 'שליחה' : 'אישור ושליחה'}
            ariaDescribedBy={consent ? undefined : consentId}
          />
        )}
      </div>
    </form>
  );
});
