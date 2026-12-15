// ============================================================================
// AiAnswerFooter — the line under every AI answer: "written by AI, may be
// wrong" and a way to report the answer (Google Play's generative-AI policy).
// ============================================================================
// Owns its own report state, so a caller only says what was asked and
// answered. Key it by the answer (`key={answer}`) when one panel shows a new
// answer in place of the old, so the report state starts fresh.

import { useCallback, useRef, useState } from 'react';
import { logger } from '../../utils/logger';
import './ai-components.css';

export interface AiAnswerFooterProps {
  /** Where the answer was shown, e.g. 'exercise_qa'. */
  surface: string;
  /** What it was about, e.g. the exercise name. */
  subject?: string;
  question: string;
  answer: string;
}

type ReportState = 'idle' | 'sending' | 'sent' | 'failed';

export function AiAnswerFooter({ surface, subject, question, answer }: AiAnswerFooterProps) {
  const [report, setReport] = useState<ReportState>('idle');
  // The button disappears once the report is in; keyboard focus moves to the
  // thank-you line instead of being dropped onto the page.
  const reportedFromButton = useRef(false);

  const handleSentRef = useCallback((node: HTMLOutputElement | null) => {
    if (node && reportedFromButton.current) {
      reportedFromButton.current = false;
      node.focus();
    }
  }, []);

  const handleReport = useCallback(async () => {
    if (report === 'sending' || report === 'sent') return;
    reportedFromButton.current = document.activeElement?.tagName === 'BUTTON';
    setReport('sending');
    try {
      const { reportAiAnswer } = await import('../../services/ai/aiFeedback');
      const ok = await reportAiAnswer({ surface, subject, question, answer });
      setReport(ok ? 'sent' : 'failed');
    } catch (error) {
      // Offline, the module itself may fail to load; the button must come back.
      logger.ai.warn('AI answer report threw', error);
      setReport('failed');
    }
  }, [answer, question, report, subject, surface]);

  return (
    <>
      <div className="ai-answer-footer">
        <span>התשובה נכתבה בבינה מלאכותית ועלולה לטעות.</span>
        {report === 'sent' ? (
          <output ref={handleSentRef} tabIndex={-1} className="ai-answer-footer__sent focus-ring">
            תודה, הדיווח התקבל.
          </output>
        ) : (
          <button
            type="button"
            onClick={handleReport}
            disabled={report === 'sending'}
            aria-busy={report === 'sending'}
            className="ai-answer-footer__btn focus-ring"
          >
            {report === 'sending' ? 'שולחים…' : 'דיווח על התשובה'}
          </button>
        )}
      </div>
      {report === 'failed' && (
        <p role="alert" className="ai-answer-footer__error">
          הדיווח לא נשלח. נסו שוב.
        </p>
      )}
    </>
  );
}

export default AiAnswerFooter;
