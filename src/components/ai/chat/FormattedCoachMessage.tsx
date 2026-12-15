// ============================================================================
// FormattedCoachMessage & CopyAnswerButton — Structured AI chat reply renderer
// ============================================================================

import { Check, Copy } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type ParsedLine, type TakeawayTone, parseCoachMessageBlocks } from './coachHelpers';

const TONE_RAIL: Record<TakeawayTone, string> = {
  accent: 'var(--fs-accent)',
  readiness: 'var(--atmo-readiness-accent)',
  warn: 'var(--atmo-strength-accent)',
};

const TONE_CARD_CLASS: Record<TakeawayTone, string> = {
  accent: 'ai-takeaway-card space-y-1.5',
  readiness: 'ai-takeaway-card ai-takeaway-card--readiness space-y-1.5',
  warn: 'ai-takeaway-card ai-takeaway-card--caution space-y-1.5',
};

function StreamingCursor() {
  return (
    <span
      aria-hidden="true"
      className="ai-stream-cursor animate-pulse motion-reduce:hidden"
      style={{ height: 15 }}
    />
  );
}

export const FormattedCoachMessage = memo(function FormattedCoachMessage({
  text,
  streaming = false,
}: {
  text: string;
  streaming?: boolean;
}) {
  const blocks = useMemo(() => parseCoachMessageBlocks(text), [text]);
  const seenBlocks = new Map<string, number>();

  return (
    <div dir="auto" className="space-y-2.5 text-start" style={{ maxWidth: '68ch' }}>
      {blocks.map((block, bIdx) => {
        const isLastBlock = bIdx === blocks.length - 1;
        const blockBase = block.heading || block.items[0]?.text.slice(0, 28) || 'block';
        const blockOcc = (seenBlocks.get(blockBase) ?? 0) + 1;
        seenBlocks.set(blockBase, blockOcc);
        const blockKey = `${blockBase}#${blockOcc}`;
        const seenItems = new Map<string, number>();

        const renderItem = (item: ParsedLine, iIdx: number) => {
          const isLastLine = isLastBlock && iIdx === block.items.length - 1;
          const itemBase = `${item.kind}:${item.text.slice(0, 32)}`;
          const itemOcc = (seenItems.get(itemBase) ?? 0) + 1;
          seenItems.set(itemBase, itemOcc);
          const itemKey = `${itemBase}#${itemOcc}`;

          if (item.kind === 'bullet') {
            return (
              <div key={itemKey} className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="ai-debrief-bullet"
                  style={{
                    background: block.tone ? TONE_RAIL[block.tone] : 'var(--fs-accent)',
                    marginTop: 9,
                  }}
                />
                <p className="m-0 flex-1">
                  {item.text}
                  {streaming && isLastLine && <StreamingCursor />}
                </p>
              </div>
            );
          }

          if (item.kind === 'step') {
            return (
              <div key={itemKey} className="flex items-start gap-2.5">
                <span
                  dir="ltr"
                  aria-hidden="true"
                  className="ai-coach-step-badge kinetic-number tabular-nums"
                >
                  {item.num}
                </span>
                <p className="m-0 flex-1">
                  {item.text}
                  {streaming && isLastLine && <StreamingCursor />}
                </p>
              </div>
            );
          }

          return (
            <p key={itemKey} className="m-0 whitespace-pre-wrap">
              {item.text}
              {streaming && isLastLine && <StreamingCursor />}
            </p>
          );
        };

        if (block.heading) {
          return (
            <div key={blockKey} className={TONE_CARD_CLASS[block.tone ?? 'accent']}>
              <h3 className="ai-takeaway-card__title" style={{ fontSize: 14.5 }}>
                {block.heading}
                {streaming && isLastBlock && block.items.length === 0 && <StreamingCursor />}
              </h3>
              {block.items.length > 0 && (
                <div className="space-y-1.5">{block.items.map(renderItem)}</div>
              )}
            </div>
          );
        }

        return (
          <div key={blockKey} className="space-y-2">
            {block.items.map(renderItem)}
          </div>
        );
      })}
    </div>
  );
});

export const CopyAnswerButton = memo(function CopyAnswerButton({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    },
    []
  );

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard?.writeText(content);
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 1800);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  }, [content]);

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={copied ? 'התשובה הועתקה' : 'העתקת התשובה'}
      className={
        copied
          ? 'ai-coach-copy-btn ai-coach-copy-btn--copied focus-ring'
          : 'ai-coach-copy-btn focus-ring'
      }
    >
      {copied ? (
        <>
          <Check size={14} aria-hidden="true" />
          <span>הועתק</span>
        </>
      ) : (
        <Copy size={15} aria-hidden="true" />
      )}
    </button>
  );
});
