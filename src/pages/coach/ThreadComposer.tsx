// ============================================================================
// COACH CHAT — pinned bottom composer bar (MessageThread & GroupThread)
// ============================================================================

import { Send } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '../../components/ui/Button';
import { QuickReplyBar } from './QuickReplyBar';
import type { QuickReplyCategory } from './quickReplyUtils';

function autoGrow(el: HTMLTextAreaElement): void {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}

export function ThreadComposer({
  body,
  sending,
  sendError,
  showQuickReplies,
  triageContext,
  placeholder,
  onChange,
  onSend,
}: {
  body: string;
  sending: boolean;
  sendError: boolean;
  showQuickReplies: boolean;
  triageContext?: QuickReplyCategory;
  placeholder: string;
  onChange: (next: string) => void;
  onSend: () => void;
}) {
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (body === '' && composerRef.current) composerRef.current.style.height = 'auto';
  }, [body]);

  const insertQuickReply = (phrase: string) => {
    const next = body.trim() ? `${body.trimEnd()} ${phrase}` : phrase;
    onChange(next);
    const el = composerRef.current;
    if (el) {
      requestAnimationFrame(() => {
        autoGrow(el);
        el.focus();
      });
    }
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 px-5 pt-3 bg-[var(--fs-bg)] border-t border-[var(--color-border)]"
      style={{ paddingBlockEnd: 'calc(12px + env(safe-area-inset-bottom))' }}
    >
      {sendError && (
        <div
          role="alert"
          className="mb-1.5 font-body text-[13px] font-semibold text-[var(--color-error-fg)]"
        >
          שליחת ההודעה נכשלה. בדקו את החיבור ונסו שוב.
        </div>
      )}
      {showQuickReplies && (
        <QuickReplyBar onInsert={insertQuickReply} initialCategory={triageContext} />
      )}
      <div className="flex gap-2 items-end">
        <textarea
          ref={composerRef}
          value={body}
          onChange={(e) => {
            onChange(e.target.value);
            autoGrow(e.target);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              onSend();
            }
          }}
          rows={1}
          placeholder={placeholder}
          aria-label="כתיבת הודעה"
          className="focus-ring flex-1 px-3 py-2 min-h-[44px] max-h-[120px] overflow-y-auto resize-none bg-[var(--fs-surface)] border border-[var(--color-border-strong)] rounded-[var(--radius-xl)] text-[var(--fs-ink)] font-body text-base text-start"
        />
        <Button
          type="button"
          variant="primary"
          size="icon"
          aria-label="שליחה"
          onClick={onSend}
          disabled={!body.trim() || sending}
          className="shrink-0 motion-safe:active:scale-[0.98]"
        >
          <Send size={18} aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
      </div>
    </div>
  );
}
