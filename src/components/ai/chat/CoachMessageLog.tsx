// ============================================================================
// CoachMessageLog — Message turns, streaming status, scroll pill & retry alert
// ============================================================================

import { ChevronDown, RotateCcw, Sparkles } from 'lucide-react';
import { type RefObject, memo } from 'react';
import type { ChatMessage } from '../../../services/ai/core';
import { AiAnswerFooter } from '../AiAnswerFooter';
import { CopyAnswerButton, FormattedCoachMessage } from './FormattedCoachMessage';
import { formatMessageTime } from './coachHelpers';

interface CoachMessageLogProps {
  messages: ChatMessage[];
  conversationTitle?: string;
  pendingQuestion: string | null;
  streaming: boolean;
  streamingReply: string;
  showScrollPill: boolean;
  error: string | null;
  logEndRef: RefObject<HTMLDivElement | null>;
  onScrollToBottom: () => void;
  onRetry: () => void;
}

export const CoachMessageLog = memo(function CoachMessageLog({
  messages,
  conversationTitle,
  pendingQuestion,
  streaming,
  streamingReply,
  showScrollPill,
  error,
  logEndRef,
  onScrollToBottom,
  onRetry,
}: CoachMessageLogProps) {
  return (
    <>
      {messages.map((msg, idx) => {
        const timeLabel = formatMessageTime(msg.timestamp);
        return msg.role === 'user' ? (
          <div key={msg.id ?? `u-${msg.timestamp ?? idx}`} className="ai-coach-user-bubble">
            <p dir="auto" className="m-0 whitespace-pre-wrap">
              <span className="sr-only">אתם: </span>
              {msg.content}
            </p>
            {timeLabel && (
              <span
                className="ai-caption kinetic-number tabular-nums block mt-1 text-end"
                dir="ltr"
              >
                {timeLabel}
              </span>
            )}
          </div>
        ) : (
          <article
            key={msg.id ?? `a-${msg.timestamp ?? idx}`}
            className={
              idx > 0
                ? 'ai-coach-assistant-msg ai-coach-assistant-msg--sep'
                : 'ai-coach-assistant-msg'
            }
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span
                className="inline-flex items-center gap-2 text-[12.5px] font-bold"
                style={{ color: 'var(--fs-accent-text)' }}
              >
                <span aria-hidden="true" className="ai-coach-avatar-sm">
                  <Sparkles size={12} />
                </span>
                <span>מאמן AI</span>
                {timeLabel && (
                  <span
                    className="ai-caption kinetic-number tabular-nums font-normal ms-1"
                    dir="ltr"
                  >
                    {timeLabel}
                  </span>
                )}
              </span>
              <CopyAnswerButton content={msg.content} />
            </div>
            <span className="sr-only">המאמן: </span>
            <FormattedCoachMessage text={msg.content} />
            <AiAnswerFooter
              surface="ai_coach"
              subject={conversationTitle || 'strength_coach'}
              question={messages[idx - 1]?.content ?? ''}
              answer={msg.content}
            />
          </article>
        );
      })}

      {pendingQuestion && (
        <div className="ai-coach-user-bubble">
          <p dir="auto" className="m-0 whitespace-pre-wrap">
            <span className="sr-only">אתם: </span>
            {pendingQuestion}
          </p>
        </div>
      )}

      {streaming && (
        <output
          aria-live="polite"
          aria-busy="true"
          className="ai-coach-assistant-msg ai-coach-assistant-msg--sep ai-coach-assistant-stream"
        >
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="ai-coach-avatar-sm">
              <Sparkles size={12} />
            </span>
            <span className="text-[12.5px] font-bold" style={{ color: 'var(--fs-accent-text)' }}>
              מאמן AI
            </span>
            <span aria-hidden="true" className="inline-flex items-center gap-1 ms-1">
              <span
                className="size-1.5 rounded-full animate-pulse motion-reduce:animate-none"
                style={{ background: 'var(--fs-accent)' }}
              />
              <span
                className="size-1.5 rounded-full animate-pulse motion-reduce:animate-none"
                style={{ background: 'var(--fs-accent)', animationDelay: '160ms' }}
              />
              <span
                className="size-1.5 rounded-full animate-pulse motion-reduce:animate-none"
                style={{ background: 'var(--fs-accent)', animationDelay: '320ms' }}
              />
            </span>
          </div>

          {streamingReply ? (
            <FormattedCoachMessage text={streamingReply} streaming />
          ) : (
            <div className="space-y-2.5 py-0.5">
              <span className="ai-body-muted block">המאמן מנתח את הנתונים ומנסח תשובה…</span>
              <div className="space-y-2" aria-hidden="true">
                <div
                  className="ai-skeleton-bar h-2.5 animate-pulse motion-reduce:animate-none"
                  style={{ width: '78%' }}
                />
                <div
                  className="ai-skeleton-bar h-2.5 animate-pulse motion-reduce:animate-none"
                  style={{ width: '56%' }}
                />
              </div>
            </div>
          )}
        </output>
      )}

      <div ref={logEndRef} />

      {/* Floating smooth scroll-to-bottom pill */}
      {showScrollPill && (
        <div className="ai-coach-scroll-pill-wrap">
          <button
            type="button"
            onClick={onScrollToBottom}
            className="ai-coach-scroll-pill focus-ring"
          >
            <ChevronDown size={16} aria-hidden="true" />
            להודעה האחרונה
          </button>
        </div>
      )}

      {/* Error banner with Retry */}
      {error && !streaming && (
        <div role="alert" className="ai-coach-error-box">
          <span>{error}</span>
          {pendingQuestion && (
            <button
              type="button"
              onClick={onRetry}
              className="cta-ghost focus-ring justify-self-start min-h-[44px] px-1.5 gap-1.5 active:scale-[0.98] motion-reduce:active:scale-100"
              style={{ color: 'var(--fs-link)' }}
            >
              <RotateCcw size={16} aria-hidden="true" />
              נסו שוב
            </button>
          )}
        </div>
      )}
    </>
  );
});
