// ============================================================================
// COACH PLATFORM — QuickReplyBar (shared categorized quick-reply strip)
// ============================================================================
// Mounted in MessageThread (1:1), GroupThread (group), and CoachClients
// (BulkNudgeBar). Tapping a phrase inserts it into the composer — never
// auto-sends. Custom phrases persist in localStorage under `coach:quick-replies`
// with full add + delete support.

import { Check, Plus, X } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import {
  ALL_BUILTIN_PHRASES,
  BUILTIN_TEMPLATES,
  MAX_CUSTOM_REPLIES,
  QUICK_REPLY_CATEGORIES,
  type QuickReplyCategory,
  loadCustomQuickReplies,
  saveCustomQuickReplies,
} from './quickReplyUtils';

export interface QuickReplyBarProps {
  /** Called when the coach taps a phrase chip (inserts into composer, never auto-sends). */
  onInsert: (phrase: string) => void;
  /** Optional starting category (e.g. from triage route state). Defaults to 'encouragement'. */
  initialCategory?: QuickReplyCategory;
}

const CHIP_BASE_CLASS =
  'shrink-0 px-3 min-h-[44px] font-body text-xs font-semibold rounded-full border border-[var(--color-border-strong)] bg-[var(--fs-surface)] text-[var(--fs-ink)] whitespace-nowrap';

export function QuickReplyBar({ onInsert, initialCategory = 'encouragement' }: QuickReplyBarProps) {
  const [override, setOverride] = useState<{
    forInitial: QuickReplyCategory;
    category: QuickReplyCategory;
  } | null>(null);
  const category =
    override && override.forInitial === initialCategory ? override.category : initialCategory;
  const setCategory = useCallback(
    (next: QuickReplyCategory) => {
      setOverride({ forInitial: initialCategory, category: next });
    },
    [initialCategory]
  );
  const [customReplies, setCustomReplies] = useState<string[]>(loadCustomQuickReplies);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');

  const addCustomReply = useCallback(
    (phrase: string) => {
      const trimmed = phrase.trim();
      if (!trimmed) return;
      if (customReplies.includes(trimmed) || ALL_BUILTIN_PHRASES.has(trimmed)) return;
      const next = [trimmed, ...customReplies].slice(0, MAX_CUSTOM_REPLIES);
      setCustomReplies(next);
      saveCustomQuickReplies(next);
      setCategory('custom');
    },
    [customReplies, setCategory]
  );

  const removeCustomReply = useCallback((phrase: string) => {
    setCustomReplies((prev) => {
      const next = prev.filter((item) => item !== phrase);
      saveCustomQuickReplies(next);
      return next;
    });
  }, []);

  const commitAdd = () => {
    const trimmed = draft.trim();
    if (trimmed) addCustomReply(trimmed);
    setDraft('');
    setAdding(false);
  };

  const cancelAdd = () => {
    setDraft('');
    setAdding(false);
  };

  const focusNewInput = useCallback((el: HTMLInputElement | null) => {
    el?.focus();
  }, []);

  const activePhrases = useMemo(
    () => (category === 'custom' ? customReplies : BUILTIN_TEMPLATES[category]),
    [category, customReplies]
  );

  return (
    <section
      className="flex items-center gap-2 mb-2 py-0.5 overflow-x-auto overflow-y-hidden"
      aria-label="תגובות מהירות"
    >
      {/* Category picker — pinned compact pill so the bar stays single-row on mobile */}
      <select
        aria-label="קטגוריית תגובות מהירות"
        value={category}
        onChange={(e) => setCategory(e.target.value as QuickReplyCategory)}
        className="focus-ring shrink-0 min-h-[44px] ps-3 pe-2.5 rounded-full border border-[var(--fs-accent)] bg-[var(--nav-pill-bg)] text-[var(--nav-pill-text)] font-body text-xs font-bold cursor-pointer"
      >
        {QUICK_REPLY_CATEGORIES.map((cat) => (
          <option
            key={cat.id}
            value={cat.id}
            className="bg-[var(--fs-surface)] text-[var(--fs-ink)]"
          >
            {cat.label}
            {cat.id === 'custom' && customReplies.length > 0 ? ` (${customReplies.length})` : ''}
          </option>
        ))}
      </select>

      {category === 'custom' && activePhrases.length === 0 && !adding ? (
        <span className="shrink-0 font-body text-xs text-[var(--fs-muted)] whitespace-nowrap">
          אין ביטויים אישיים עדיין
        </span>
      ) : (
        activePhrases.map((phrase) =>
          category === 'custom' ? (
            <div
              key={phrase}
              className="inline-flex items-center shrink-0 rounded-full border border-[var(--color-border-strong)] bg-[var(--fs-surface)] overflow-hidden"
            >
              <button
                type="button"
                dir="auto"
                onClick={() => onInsert(phrase)}
                aria-label={`הוספת "${phrase}" להודעה`}
                className="focus-ring min-h-[44px] ps-3 pe-1 border-0 bg-transparent text-[var(--fs-ink)] font-body text-xs font-semibold cursor-pointer whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] inline-flex items-center"
              >
                {phrase}
              </button>
              <button
                type="button"
                onClick={() => removeCustomReply(phrase)}
                aria-label={`מחיקת הביטוי "${phrase}"`}
                className="focus-ring size-11 shrink-0 border-0 border-s border-[var(--color-separator)] bg-transparent text-[var(--fs-muted)] cursor-pointer active:scale-[0.95] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] inline-flex items-center justify-center"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              key={phrase}
              type="button"
              dir="auto"
              onClick={() => onInsert(phrase)}
              aria-label={`הוספת "${phrase}" להודעה`}
              className={`${CHIP_BASE_CLASS} focus-ring cursor-pointer inline-flex items-center active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]`}
            >
              {phrase}
            </button>
          )
        )
      )}

      {adding ? (
        <div className="inline-flex items-center gap-1 shrink-0">
          <input
            ref={focusNewInput}
            type="text"
            dir="auto"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitAdd();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                cancelAdd();
              }
            }}
            placeholder="ביטוי חדש…"
            aria-label="ביטוי מהיר חדש"
            className={`${CHIP_BASE_CLASS} focus-ring min-w-[148px] cursor-text`}
          />
          <button
            type="button"
            onClick={commitAdd}
            disabled={!draft.trim()}
            aria-label="שמירת ביטוי מהיר"
            className="focus-ring shrink-0 size-11 min-h-[44px] rounded-full border-0 bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] cursor-pointer active:scale-[0.95] motion-reduce:active:scale-100 transition-transform duration-150 inline-flex items-center justify-center disabled:opacity-40"
          >
            <Check size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={cancelAdd}
            aria-label="ביטול הוספת ביטוי"
            className="focus-ring shrink-0 size-11 min-h-[44px] rounded-full border border-[var(--color-border-strong)] bg-[var(--fs-surface)] text-[var(--fs-muted)] cursor-pointer active:scale-[0.95] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] inline-flex items-center justify-center"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ) : (
        customReplies.length < MAX_CUSTOM_REPLIES && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            aria-label="הוספת ביטוי מהיר"
            className="focus-ring shrink-0 size-11 min-h-[44px] rounded-full border border-[var(--color-border-strong)] bg-[var(--fs-surface)] text-[var(--fs-accent-text)] cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] inline-flex items-center justify-center"
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        )
      )}
    </section>
  );
}

export default QuickReplyBar;
