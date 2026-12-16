// ============================================================================
// PostComposer — creates a new community post.
// Fresh Steel / Obsidian design system. RTL Hebrew-first.
// ============================================================================

import { Send } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { Card } from '../ui/Card';
import { type CommunityTopic, POST_TOPICS } from './communityTopics';

const MAX_CHARS = 4000;

/** Outcome the composer reacts to. A rate-limit keeps the draft (the parent
 *  surfaces a toast); a generic failure shows the inline error below. */
export interface PostSubmitResult {
  ok: boolean;
  rateLimited?: boolean;
}

interface PostComposerProps {
  onSubmit: (body: string, topic?: string | null) => Promise<PostSubmitResult>;
  disabled?: boolean;
}

export function PostComposer({ onSubmit, disabled = false }: PostComposerProps) {
  const [body, setBody] = useState('');
  const [selectedTopic, setSelectedTopic] = useState<CommunityTopic | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const charsLeft = MAX_CHARS - body.length;
  const canSubmit = body.trim().length > 0 && body.length <= MAX_CHARS && !submitting && !disabled;

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await onSubmit(body.trim(), selectedTopic);
      if (result.ok) {
        setBody('');
        setSelectedTopic(null);
        textareaRef.current?.focus();
      } else if (!result.rateLimited) {
        // Rate-limit is shown as a toast by the parent; keep the draft and stay
        // quiet inline. Any other failure gets the inline error.
        setError('שגיאה בשליחת הפוסט. נסו שוב.');
      }
    } catch {
      setError('שגיאה בשליחת הפוסט. נסו שוב.');
    } finally {
      setSubmitting(false);
    }
  }, [body, canSubmit, onSubmit, selectedTopic]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        void handleSubmit();
      }
    },
    [handleSubmit]
  );

  const describedBy = error ? 'community-post-chars community-post-error' : 'community-post-chars';

  return (
    <Card asymmetric noPadding dir="rtl" className="flex flex-col gap-2 p-4">
      {/* Label always above textarea */}
      <label
        htmlFor="community-post-body"
        className="font-sans text-sm font-semibold leading-[1.3] text-fs-ink"
      >
        שתפו עם הקהילה
      </label>

      <textarea
        id="community-post-body"
        ref={textareaRef}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={handleKeyDown}
        dir="rtl"
        rows={3}
        maxLength={MAX_CHARS}
        placeholder="מה חדש?"
        disabled={submitting || disabled}
        aria-describedby={describedBy}
        aria-invalid={Boolean(error) || charsLeft < 0}
        className="focus-ring box-border w-full resize-none rounded-md border border-[var(--color-border)] bg-fs-bg px-3 py-2.5 font-sans text-base leading-normal text-fs-ink placeholder:text-fs-muted transition-colors duration-150 focus:border-fs-accent disabled:cursor-not-allowed disabled:opacity-60"
      />

      {/* Compact labeled topic selector — visually distinct from feed filter pills */}
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="sr-only">נושא הפוסט (אופציונלי)</legend>
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
          <span
            aria-hidden="true"
            className="shrink-0 pe-0.5 font-sans text-xs font-medium text-fs-muted"
          >
            נושא:
          </span>
          {POST_TOPICS.map((topic) => {
            const active = selectedTopic === topic;
            return (
              <button
                key={topic}
                type="button"
                aria-pressed={active}
                disabled={submitting || disabled}
                onClick={() => setSelectedTopic(active ? null : topic)}
                className={[
                  'focus-ring shrink-0 min-h-[44px] rounded-lg px-2.5 font-sans text-xs whitespace-nowrap transition-[background-color,color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100',
                  active
                    ? 'border border-fs-accent bg-[color-mix(in_srgb,var(--fs-accent)_16%,var(--fs-surface))] font-semibold text-fs-accent-text cursor-pointer'
                    : 'border border-[var(--color-border)] bg-fs-surface-2 font-medium text-fs-muted cursor-pointer [@media(hover:hover)_and_(pointer:fine)]:hover:text-fs-ink',
                ].join(' ')}
              >
                {topic}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Inline error — below input, never toast */}
      {error && (
        <p
          id="community-post-error"
          role="alert"
          className="m-0 font-sans text-xs text-[var(--color-error-fg)]"
        >
          {error}
        </p>
      )}

      {/* Footer row: contextual char counter (shown while typing) + submit button */}
      <div className="flex items-center justify-between gap-2">
        <span
          id="community-post-chars"
          aria-live="polite"
          className={
            body.length === 0
              ? 'sr-only'
              : [
                  'font-sans text-xs',
                  charsLeft < 100
                    ? 'font-semibold text-[var(--atmo-strength-text)]'
                    : 'text-fs-muted',
                ].join(' ')
          }
        >
          {body.length === 0 ? (
            `עד ${MAX_CHARS} תווים`
          ) : (
            <>
              <span dir="ltr" className="kinetic-number font-mono tabular-nums">
                {charsLeft}
              </span>{' '}
              תווים נותרו
            </>
          )}
        </span>

        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={!canSubmit}
          aria-label="שליחת פוסט"
          aria-busy={submitting}
          className={[
            'focus-ring ms-auto inline-flex min-h-[44px] items-center gap-1.5 rounded-md border-0 px-4 py-2 font-sans text-[14px] font-bold whitespace-nowrap transition-[background-color,color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100',
            canSubmit
              ? 'cursor-pointer bg-fs-accent text-[var(--color-ink-on-accent)]'
              : 'cursor-not-allowed bg-fs-surface-2 text-fs-muted',
          ].join(' ')}
        >
          {submitting ? (
            <span className="opacity-70">שולח…</span>
          ) : (
            <>
              <Send size={15} aria-hidden="true" className="rtl:-scale-x-100" />
              <span>שליחה</span>
            </>
          )}
        </button>
      </div>
    </Card>
  );
}
