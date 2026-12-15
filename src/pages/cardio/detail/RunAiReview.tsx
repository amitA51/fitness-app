// ============================================================================
// "ניתוח מלא של המאמן" — the AI coach's streaming review of one run, on request.
// ============================================================================
// The store rules of ExerciseTutorial apply here too: the first use explains
// what leaves the app and waits for an explicit OK (App Store 5.1.2(i)); every
// answer says it was written by AI and can be reported (Google Play's
// generative-AI policy). The review is cached per run for the browser session.

import { RotateCcw, Sparkles, Square } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AiAnswerFooter } from '../../../components/ai/AiAnswerFooter';
import type { RunningCoach } from '../../../hooks/useRunningCoach';
import { grantAiShareConsent, hasAiShareConsent } from '../../../services/ai/aiConsent';
import type { ChatMessage } from '../../../services/ai/core';
import type { RunInsight } from '../../../services/running';
import type { CardioEffort } from '../../../utils/cardio';
import { logger } from '../../../utils/logger';
import { type CachedReview, readCachedReview, writeCachedReview } from './runReviewCache';

type Phase =
  | { kind: 'idle' }
  | { kind: 'consent' }
  | { kind: 'loading'; streamed: string }
  | { kind: 'done'; review: CachedReview }
  | { kind: 'error'; message: string };

const FALLBACK_ERROR = 'לא הצלחנו לקבל ניתוח כרגע. נסו שוב.';

const RUN_REVIEW_PROMPT =
  'נתחו את הריצה הזאת בשלושה חלקים קצרים: מה היה טוב, מה כדאי לשפר בפעם הבאה, ומה הריצה הבאה. עד 6 שורות, בלי לחזור על המספרים שכבר מוצגים לי.';

const RUNNING_COACH_RULES = [
  'אתה מאמן הריצה של המשתמש. ענה בעברית, בגוף שני רבים, קצר ומעשי (עד 8 שורות), בלי הקדמות.',
  'בטיחות: אל תאבחן. כאב נקודתי בעצם, כאב במנוחה או בלילה, צליעה, כאב בחזה או סחרחורת — הורה לעצור ולפנות לאיש מקצוע.',
  'השתמש רק במספרים שבנתונים. כתוב טווחים במילים ("6:30 עד 7:10", "3 עד 5 דקות") ולא עם מקף, כדי שיוצגו נכון בעברית.',
].join('\n');

/** Strip markdown while streaming (keeps trailing spaces/newlines until finalize). */
const stripMarkdown = (text: string) => text.replace(/\*\*|__/g, '').replace(/^#{1,6}\s+/gm, '');

/** Markdown the model sometimes adds — the answer is shown as plain text. */
const cleanAnswer = (text: string) => stripMarkdown(text).trim();

function isAbortError(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  if (error instanceof Error && error.name === 'AbortError') return true;
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'cancelled'
  ) {
    return true;
  }
  return false;
}

interface RunAiReviewProps {
  sessionId: string;
  cacheKey: string;
  /** The running part being reviewed. */
  effort: CardioEffort;
  /** When the run happened, in words. */
  when: string;
  insights: readonly RunInsight[];
  coach: RunningCoach;
}

export function RunAiReview({
  sessionId,
  cacheKey,
  effort,
  when,
  insights,
  coach,
}: RunAiReviewProps) {
  const [phase, setPhase] = useState<Phase>(() => {
    const cached = readCachedReview(cacheKey);
    return cached ? { kind: 'done', review: cached } : { kind: 'idle' };
  });
  const requestRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const focusStartRef = useRef(false);
  const regionRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const consentId = useId();

  // Keep an in-flight review alive across unmount so an already-paid answer
  // still lands in sessionStorage cache; only bump the request token so the
  // unmounted component never updates state. Explicit cancellation happens via
  // the Stop button (or when starting a replacement request).
  useEffect(
    () => () => {
      requestRef.current += 1;
    },
    []
  );

  // Keep keyboard focus on what replaced the pressed button.
  useEffect(() => {
    if (phase.kind === 'consent') confirmRef.current?.focus();
    else if (phase.kind === 'loading') regionRef.current?.focus({ preventScroll: true });
    else if (phase.kind === 'idle' && focusStartRef.current) {
      focusStartRef.current = false;
      startRef.current?.focus();
    }
  }, [phase.kind]);

  const request = useCallback(async () => {
    const token = ++requestRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setPhase({ kind: 'loading', streamed: '' });
    let humanize: (error: unknown) => string = () => FALLBACK_ERROR;
    let rawStreamed = '';

    try {
      const [errors, ai, core] = await Promise.all([
        import('../../../services/ai/errorMessages'),
        import('../../../services/ai/runningCoach'),
        import('../../../services/ai/core'),
      ]);
      if (token !== requestRef.current || controller.signal.aborted) return;

      humanize = errors.humanizeAIError;
      const question = ai.runForReview(effort, when, insights);
      const brief = ai.runningBrief({ ...coach, now: new Date() });

      const messages: ChatMessage[] = [
        {
          role: 'system',
          content: ai.fitContext(`${RUNNING_COACH_RULES}\n\n${question}\n\n${brief}`),
        },
        { role: 'user', content: RUN_REVIEW_PROMPT },
      ];

      const fullReply = await core.streamAiChat(
        messages,
        (delta) => {
          rawStreamed += delta;
          if (token === requestRef.current && !controller.signal.aborted) {
            setPhase({ kind: 'loading', streamed: stripMarkdown(rawStreamed) });
          }
        },
        { signal: controller.signal, mode: 'running_coach' }
      );

      const answer = cleanAnswer(fullReply || rawStreamed);
      if (answer && !controller.signal.aborted) {
        writeCachedReview(cacheKey, { question, answer });
      }
      if (token !== requestRef.current || controller.signal.aborted) return;
      setPhase(
        answer
          ? { kind: 'done', review: { question, answer } }
          : { kind: 'error', message: FALLBACK_ERROR }
      );
    } catch (error) {
      if (token !== requestRef.current || isAbortError(error, controller.signal)) return;
      logger.ai.error('Run review failed', error);
      setPhase({ kind: 'error', message: humanize(error) });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  }, [cacheKey, coach, effort, insights, when]);

  const start = () => {
    if (hasAiShareConsent('running')) void request();
    else setPhase({ kind: 'consent' });
  };

  // The button under the disclosure is the explicit permission.
  const confirm = () => {
    grantAiShareConsent('running');
    void request();
  };

  const cancel = () => {
    focusStartRef.current = true;
    setPhase({ kind: 'idle' });
  };

  const stop = () => {
    requestRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    focusStartRef.current = true;
    setPhase({ kind: 'idle' });
  };

  const review = phase.kind === 'done' ? phase.review : null;
  const streamingText = phase.kind === 'loading' ? phase.streamed : '';

  return (
    <div className="run-review">
      {phase.kind === 'idle' && (
        <button ref={startRef} type="button" className="cta-secondary focus-ring" onClick={start}>
          <Sparkles size={18} aria-hidden="true" />
          ניתוח מלא של המאמן
        </button>
      )}

      {phase.kind === 'consent' && (
        <div className="run-review-consent">
          <p id={consentId}>
            כדי לנתח, נתוני הריצה שלכם (תאריכים, סוג הריצה, מרחקים, זמנים, קצב, דופק והמטרה) נשלחים
            לשירות בינה מלאכותית חיצוני. השם והמייל שלכם לא נשלחים.
          </p>
          <div className="run-review-actions">
            <button
              ref={confirmRef}
              type="button"
              className="run-review-confirm focus-ring"
              aria-describedby={consentId}
              onClick={confirm}
            >
              אישור ושליחה
            </button>
            <button type="button" className="cta-ghost focus-ring" onClick={cancel}>
              ביטול
            </button>
          </div>
        </div>
      )}

      {(review || streamingText) && (
        <h3 className="run-review-title">
          <Sparkles size={16} aria-hidden="true" />
          ניתוח המאמן
        </h3>
      )}

      {/* Only the status and the answer speak; the footer and the error stay out
          of the polite region so nothing is announced twice. */}
      <div ref={regionRef} className="run-review-live" aria-live="polite" tabIndex={-1}>
        {phase.kind === 'loading' && !streamingText && (
          <>
            <div className="run-review-skeleton" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <p className="sr-only">המאמן מנתח את הריצה…</p>
          </>
        )}
        {streamingText && (
          <p className="run-review-text" dir="auto">
            {streamingText}
            <span
              aria-hidden="true"
              className="inline-block align-middle ms-1 animate-pulse motion-reduce:hidden"
              style={{
                width: 2,
                height: 15,
                borderRadius: 1,
                background: 'var(--fs-accent)',
              }}
            />
          </p>
        )}
        {review && (
          <p className="run-review-text" dir="auto">
            {review.answer}
          </p>
        )}
      </div>

      {phase.kind === 'loading' && (
        <button
          type="button"
          onClick={stop}
          className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            minHeight: 44,
            padding: '0 14px',
            borderRadius: 'var(--radius-full)',
            border: '1px solid var(--fs-edge)',
            background: 'var(--fs-surface)',
            color: 'var(--fs-ink)',
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <Square size={13} aria-hidden="true" />
          עצירה
        </button>
      )}

      {review && (
        <AiAnswerFooter
          key={review.answer}
          surface="run_review"
          subject={sessionId}
          question={review.question}
          answer={review.answer}
        />
      )}

      {phase.kind === 'error' && (
        <p className="run-review-error" role="alert">
          {phase.message}
        </p>
      )}

      {phase.kind === 'error' && (
        <button type="button" className="cta-secondary focus-ring" onClick={() => void request()}>
          <RotateCcw size={16} aria-hidden="true" />
          נסו שוב
        </button>
      )}
    </div>
  );
}
