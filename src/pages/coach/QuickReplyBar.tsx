// ============================================================================
// COACH PLATFORM — QuickReplyBar (shared categorized quick-reply strip)
// ============================================================================
// Mounted in MessageThread (1:1), GroupThread (group), and CoachClients
// (BulkNudgeBar). Tapping a phrase inserts it into the composer — never
// auto-sends. Custom phrases persist in localStorage under `coach:quick-replies`
// with full add + delete support.

import { Check, Plus, X } from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ClientAnalytics, RosterStanding } from '../../services/coach';

export type QuickReplyCategory = 'missed' | 'fatigue' | 'encouragement' | 'program_end' | 'custom';

export const QUICK_REPLY_STORAGE_KEY = 'coach:quick-replies';

/** Cap stored custom phrases so the strip stays scannable and storage bounded. */
const MAX_CUSTOM_REPLIES = 12;

export const QUICK_REPLY_CATEGORIES: readonly {
  id: QuickReplyCategory;
  label: string;
}[] = [
  { id: 'missed', label: 'פספוס אימון' },
  { id: 'fatigue', label: 'עייפות והתאוששות' },
  { id: 'encouragement', label: 'עידוד ושיאים' },
  { id: 'program_end', label: 'סיום תוכנית' },
  { id: 'custom', label: 'אישיים' },
];

const BUILTIN_TEMPLATES: Record<Exclude<QuickReplyCategory, 'custom'>, readonly string[]> = {
  missed: [
    'שמנו לב שפספסתם אימון השבוע — הכול בסדר?',
    'איך אפשר לעזור לכם לחזור לשגרה השבוע?',
    'אפשר להשלים את האימון ביום אחר השבוע — נתאם יחד?',
  ],
  fatigue: [
    'איך האנרגיה וההתאוששות השבוע?',
    'שווה להוריד מעט עומס באימון הקרוב ולהתמקד בטכניקה',
    'תזכרו לשתות מספיק מים ולישון טוב לפני האימון הבא',
  ],
  encouragement: [
    'כל הכבוד על ההתמדה!',
    'אימון חזק מאוד — התקדמות מעולה!',
    'איך הרגשתם באימון?',
    'נתראה באימון הבא',
  ],
  program_end: [
    'התוכנית הנוכחית לקראת סיום — בואו נתכנן את הבלוק הבא',
    'איך הרגשתם עם התוכנית עד עכשיו? מה תרצו לשנות בהמשך?',
  ],
};

const ALL_BUILTIN_PHRASES: ReadonlySet<string> = new Set(Object.values(BUILTIN_TEMPLATES).flat());

/** Read the coach's saved custom quick-replies (best-effort; [] on any failure). */
export function loadCustomQuickReplies(): string[] {
  try {
    const raw = localStorage.getItem(QUICK_REPLY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

function saveCustomQuickReplies(replies: string[]): void {
  try {
    localStorage.setItem(QUICK_REPLY_STORAGE_KEY, JSON.stringify(replies));
  } catch {
    // Storage unavailable (private mode / quota) — keep in-memory state only.
  }
}

/**
 * Pick the most relevant quick-reply category from a client's roster standing
 * and analytics so triage navigation from CoachHome/CoachClients opens straight
 * on the matching coaching templates. Pure.
 */
export function deriveTriageCategory(
  standing?: RosterStanding,
  analytics?: ClientAnalytics
): QuickReplyCategory {
  if (standing?.reason?.includes('התוכנית נגמרת')) return 'program_end';
  if (standing?.lowReadiness || standing?.highFatigue || analytics?.highFatigue) return 'fatigue';
  if (standing && standing.bucket !== 'on_track') return 'missed';
  return 'encouragement';
}

export interface QuickReplyBarProps {
  /** Called when the coach taps a phrase chip (inserts into composer, never auto-sends). */
  onInsert: (phrase: string) => void;
  /** Optional starting category (e.g. from triage route state). Defaults to 'encouragement'. */
  initialCategory?: QuickReplyCategory;
}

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
  const addInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (adding) addInputRef.current?.focus();
  }, [adding]);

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

  const activePhrases = useMemo(
    () => (category === 'custom' ? customReplies : BUILTIN_TEMPLATES[category]),
    [category, customReplies]
  );

  const chipStyle: React.CSSProperties = {
    flexShrink: 0,
    padding: '0 12px',
    minHeight: 44,
    fontFamily: 'var(--font-body)',
    fontSize: 12,
    fontWeight: 600,
    borderRadius: 999,
    border: '1px solid var(--color-border-strong)',
    background: 'var(--fs-surface)',
    color: 'var(--fs-ink)',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  };

  return (
    <div
      className="flex items-center gap-2 mb-2"
      style={{ overflowX: 'auto', overflowY: 'hidden', paddingBlock: 2 }}
      aria-label="תגובות מהירות"
    >
      {/* Category picker — pinned compact pill so the bar stays single-row on mobile */}
      <select
        aria-label="קטגוריית תגובות מהירות"
        value={category}
        onChange={(e) => setCategory(e.target.value as QuickReplyCategory)}
        className="shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
        style={{
          minHeight: 44,
          paddingInlineStart: 12,
          paddingInlineEnd: 10,
          borderRadius: 999,
          border: '1px solid var(--fs-accent)',
          background: 'var(--nav-pill-bg)',
          color: 'var(--nav-pill-text)',
          fontFamily: 'var(--font-body)',
          fontSize: 12,
          fontWeight: 700,
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        {QUICK_REPLY_CATEGORIES.map((cat) => (
          <option
            key={cat.id}
            value={cat.id}
            style={{ background: 'var(--fs-surface)', color: 'var(--fs-ink)' }}
          >
            {cat.label}
            {cat.id === 'custom' && customReplies.length > 0 ? ` (${customReplies.length})` : ''}
          </option>
        ))}
      </select>

      {category === 'custom' && activePhrases.length === 0 && !adding ? (
        <span
          style={{
            flexShrink: 0,
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            color: 'var(--fs-muted)',
            whiteSpace: 'nowrap',
          }}
        >
          אין ביטויים אישיים עדיין
        </span>
      ) : (
        activePhrases.map((phrase) =>
          category === 'custom' ? (
            <div
              key={phrase}
              className="inline-flex items-center shrink-0"
              style={{
                borderRadius: 999,
                border: '1px solid var(--color-border-strong)',
                background: 'var(--fs-surface)',
                overflow: 'hidden',
              }}
            >
              <button
                type="button"
                dir="auto"
                onClick={() => onInsert(phrase)}
                aria-label={`הוספת "${phrase}" להודעה`}
                className="active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                style={{
                  minHeight: 44,
                  paddingInlineStart: 12,
                  paddingInlineEnd: 4,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {phrase}
              </button>
              <button
                type="button"
                onClick={() => removeCustomReply(phrase)}
                aria-label={`מחיקת הביטוי "${phrase}"`}
                className="active:scale-[0.95] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                style={{
                  width: 44,
                  height: 44,
                  border: 'none',
                  borderInlineStart: '1px solid var(--color-separator)',
                  background: 'transparent',
                  color: 'var(--fs-muted)',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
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
              className="active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
              style={chipStyle}
            >
              {phrase}
            </button>
          )
        )
      )}

      {adding ? (
        <div className="inline-flex items-center gap-1 shrink-0">
          <input
            ref={addInputRef}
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
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
            style={{
              ...chipStyle,
              minWidth: 148,
              cursor: 'text',
              color: 'var(--fs-ink)',
            }}
          />
          <button
            type="button"
            onClick={commitAdd}
            disabled={!draft.trim()}
            aria-label="שמירת ביטוי מהיר"
            className="active:scale-[0.95] motion-reduce:active:scale-100 transition-transform duration-150 inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] disabled:opacity-40"
            style={{
              ...chipStyle,
              padding: 0,
              width: 44,
              background: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-text)',
              border: 'none',
            }}
          >
            <Check size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={cancelAdd}
            aria-label="ביטול הוספת ביטוי"
            className="active:scale-[0.95] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
            style={{
              ...chipStyle,
              padding: 0,
              width: 44,
              color: 'var(--fs-muted)',
            }}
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
            className="active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
            style={{ ...chipStyle, padding: 0, width: 44, color: 'var(--fs-accent-text)' }}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        )
      )}
    </div>
  );
}

export default QuickReplyBar;
