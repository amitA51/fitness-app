// ExerciseAskPanel — grounded per-exercise AI Q&A tab inside ExerciseTutorial.

import { RotateCcw, Send, Square } from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef } from 'react';
import { grantAiShareConsent, hasAiShareConsent } from '../../../services/ai/aiConsent';
import { useAiAvailability } from '../../../services/ai/useAiAvailability';
import { generateId } from '../../../utils/id';
import { logger } from '../../../utils/logger';
import { AskConversationLog } from './AskConversationLog';
import { AskUnavailableState } from './AskUnavailableState';
import { requestExerciseAnswer } from './tutorialAskService';
import {
  MAX_TUTORIAL_TURNS,
  QUICK_EXERCISE_QUESTIONS,
  TUTORIAL_ACCENT_CARD_STYLE,
  TUTORIAL_FIELD_STYLE,
  type TutorialTurn,
  isAbortError,
} from './tutorialTypes';

export interface ExerciseAskPanelProps {
  exerciseName: string;
  equipment?: string;
  turns: TutorialTurn[];
  setTurns: React.Dispatch<React.SetStateAction<TutorialTurn[]>>;
  onClose: () => void;
}

interface AskUiState {
  question: string;
  pendingQuestion: string | null;
  streamingText: string;
  asking: boolean;
  qaError: string | null;
  aiConsent: boolean;
}

type AskAction =
  | { type: 'SET_QUESTION'; value: string }
  | { type: 'GRANT_CONSENT' }
  | { type: 'START_ASK'; question: string }
  | { type: 'STREAM_DELTA'; text: string }
  | { type: 'FINISH_SUCCESS' }
  | { type: 'FINISH_ABORT'; restoreQuestion?: string }
  | { type: 'FINISH_ERROR'; message: string }
  | { type: 'CLEAR_HISTORY' };

function createInitialAskState(): AskUiState {
  return {
    question: '',
    pendingQuestion: null,
    streamingText: '',
    asking: false,
    qaError: null,
    aiConsent: hasAiShareConsent('exercise'),
  };
}

function askReducer(state: AskUiState, action: AskAction): AskUiState {
  switch (action.type) {
    case 'SET_QUESTION':
      return { ...state, question: action.value };
    case 'GRANT_CONSENT':
      return { ...state, aiConsent: true };
    case 'START_ASK':
      return {
        ...state,
        question: '',
        pendingQuestion: action.question,
        streamingText: '',
        asking: true,
        qaError: null,
      };
    case 'STREAM_DELTA':
      return { ...state, streamingText: action.text };
    case 'FINISH_SUCCESS':
      return { ...state, pendingQuestion: null, streamingText: '', asking: false };
    case 'FINISH_ABORT':
      return {
        ...state,
        question: action.restoreQuestion ?? state.question,
        pendingQuestion: null,
        streamingText: '',
        asking: false,
      };
    case 'FINISH_ERROR':
      return { ...state, asking: false, qaError: action.message };
    case 'CLEAR_HISTORY':
      return { ...state, pendingQuestion: null, streamingText: '', qaError: null };
  }
}

export function ExerciseAskPanel({
  exerciseName,
  equipment,
  turns,
  setTurns,
  onClose,
}: ExerciseAskPanelProps) {
  const availability = useAiAvailability();
  const [state, dispatch] = useReducer(askReducer, undefined, createInitialAskState);
  const { question, pendingQuestion, streamingText, asking, qaError, aiConsent } = state;

  const sendBtnRef = useRef<HTMLButtonElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const turnsRef = useRef(turns);

  useLayoutEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const askQuestion = useCallback(
    async (rawQuestion: string) => {
      const q = rawQuestion.trim();
      if (!q || asking || !availability.available) return;

      if (!aiConsent) {
        grantAiShareConsent('exercise');
        dispatch({ type: 'GRANT_CONSENT' });
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      dispatch({ type: 'START_ASK', question: q });

      try {
        const result = await requestExerciseAnswer({
          exerciseName,
          ...(equipment ? { equipment } : {}),
          question: q,
          history: turnsRef.current,
          signal: controller.signal,
          onDelta: (accumulated) => {
            if (mountedRef.current && !controller.signal.aborted) {
              dispatch({ type: 'STREAM_DELTA', text: accumulated });
            }
          },
        });

        if (mountedRef.current && !controller.signal.aborted) {
          setTurns((prev) =>
            [
              ...prev,
              { id: generateId('tu', 6), role: 'user' as const, content: q },
              { id: generateId('ta', 6), role: 'assistant' as const, content: result.answer },
            ].slice(-MAX_TUTORIAL_TURNS)
          );
          dispatch({ type: 'FINISH_SUCCESS' });
        }
      } catch (error) {
        if (!mountedRef.current) return;
        const wrapped = error as {
          cause?: unknown;
          streamed?: string;
          humanizedMessage?: string;
        };
        const rootError = wrapped.cause ?? error;
        if (isAbortError(rootError, controller.signal)) {
          const partial = (wrapped.streamed ?? '').trim();
          if (partial) {
            setTurns((prev) =>
              [
                ...prev,
                { id: generateId('tu', 6), role: 'user' as const, content: q },
                { id: generateId('ta', 6), role: 'assistant' as const, content: partial },
              ].slice(-MAX_TUTORIAL_TURNS)
            );
            dispatch({ type: 'FINISH_ABORT' });
          } else {
            dispatch({ type: 'FINISH_ABORT', restoreQuestion: q });
          }
          return;
        }
        logger.ai.error('Exercise Q&A failed', rootError);
        dispatch({
          type: 'FINISH_ERROR',
          message: wrapped.humanizedMessage || 'לא הצלחנו לענות כרגע. נסו שוב.',
        });
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [aiConsent, asking, availability.available, equipment, exerciseName, setTurns]
  );

  const handleStop = useCallback(() => abortRef.current?.abort(), []);

  const handleRetry = useCallback(() => {
    if (pendingQuestion) void askQuestion(pendingQuestion);
  }, [askQuestion, pendingQuestion]);

  const handleClearHistory = useCallback(() => {
    if (asking) return;
    setTurns([]);
    dispatch({ type: 'CLEAR_HISTORY' });
  }, [asking, setTurns]);

  const handlePickChip = useCallback(
    (chip: string) => {
      if (asking || !availability.available) return;
      if (aiConsent) {
        void askQuestion(chip);
        return;
      }
      dispatch({ type: 'SET_QUESTION', value: chip });
      sendBtnRef.current?.focus();
    },
    [aiConsent, askQuestion, asking, availability.available]
  );

  if (!availability.available) {
    return <AskUnavailableState reason={availability.reason} onClose={onClose} />;
  }

  const sendDisabled = asking || !question.trim();

  return (
    <div
      role="tabpanel"
      id="coach-panel-ask"
      aria-labelledby="coach-tab-ask"
      className="flex flex-col gap-4"
    >
      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <label
            htmlFor="exercise-qa"
            className="block font-semibold text-sm"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
          >
            מה תרצו לשאול על התרגיל?
          </label>
          {turns.length > 0 && (
            <button
              type="button"
              onClick={handleClearHistory}
              disabled={asking}
              className="cta-ghost focus-ring px-2 text-[13px] min-h-11"
              style={{ color: 'var(--fs-link)' }}
            >
              שיחה חדשה
            </button>
          )}
        </div>

        <p
          className="text-[13px] leading-normal mt-0 mb-2.5"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
        >
          התשובה מבוססת על הנתונים האמיתיים שלכם בתרגיל הזה.
        </p>

        <fieldset
          aria-label="שאלות מהירות על התרגיל"
          className="flex flex-wrap gap-2 mb-3 border-0 p-0 m-0 min-w-0"
        >
          {QUICK_EXERCISE_QUESTIONS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={asking}
              onClick={() => handlePickChip(chip)}
              className="min-h-11 px-3.5 py-2 rounded-full text-[13px] font-semibold text-start focus-ring active:scale-[0.98] motion-reduce:active:scale-100 disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer transition-transform"
              style={{
                background: 'var(--fs-surface)',
                border: '1px solid var(--fs-edge)',
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
                touchAction: 'manipulation',
              }}
            >
              {chip}
            </button>
          ))}
        </fieldset>

        <AskConversationLog
          exerciseName={exerciseName}
          turns={turns}
          pendingQuestion={pendingQuestion}
          asking={asking}
          streamingText={streamingText}
          onStop={handleStop}
        />

        {qaError && !asking && (
          <div
            role="alert"
            className="grid gap-1.5 px-3.5 py-3 mb-3 text-sm leading-normal"
            style={{
              borderRadius: 'var(--radius-lg)',
              background: 'color-mix(in srgb, var(--color-error) 9%, var(--fs-surface))',
              border: '1px solid color-mix(in srgb, var(--color-error) 35%, transparent)',
              fontFamily: 'var(--font-body)',
              color: 'var(--fs-ink)',
            }}
          >
            <span>{qaError}</span>
            {pendingQuestion && (
              <button
                type="button"
                onClick={handleRetry}
                className="cta-ghost focus-ring justify-self-start px-0 gap-1.5 min-h-11"
                style={{ color: 'var(--fs-link)' }}
              >
                <RotateCcw size={16} aria-hidden="true" />
                נסו שוב
              </button>
            )}
          </div>
        )}

        {!aiConsent && (
          <p
            id="exercise-qa-consent"
            className="text-[13px] leading-[1.55] mt-0 mb-2.5"
            style={{
              ...TUTORIAL_ACCENT_CARD_STYLE,
              fontFamily: 'var(--font-body)',
              color: 'var(--fs-ink)',
            }}
          >
            כדי לענות, השאלה, שם התרגיל והמספרים מהאימון האחרון בו נשלחים לשירות בינה מלאכותית
            חיצוני. השם והמייל שלכם לא נשלחים.
          </p>
        )}

        <input
          id="exercise-qa"
          type="text"
          dir="auto"
          value={question}
          onChange={(e) => dispatch({ type: 'SET_QUESTION', value: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void askQuestion(question);
          }}
          placeholder="למשל: איזה משקל לנסות?"
          aria-describedby={aiConsent ? undefined : 'exercise-qa-consent'}
          className="focus-ring"
          style={TUTORIAL_FIELD_STYLE}
        />

        <div className="flex gap-2 mt-2.5">
          <button
            ref={sendBtnRef}
            type="button"
            onClick={() => void askQuestion(question)}
            disabled={sendDisabled}
            aria-describedby={aiConsent ? undefined : 'exercise-qa-consent'}
            className="flex-1 inline-flex items-center justify-center gap-2 min-h-[46px] rounded-full border-0 font-semibold text-[15px] focus-ring active:scale-[0.98] motion-reduce:active:scale-100 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-transform"
            style={{
              background: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-text)',
              fontFamily: 'var(--font-display)',
            }}
          >
            <Send size={16} className="rtl:-scale-x-100" aria-hidden="true" />
            {asking ? 'שולחים…' : aiConsent ? 'שלחו למאמן' : 'אישור ושליחה'}
          </button>
          {asking && (
            <button
              type="button"
              onClick={handleStop}
              aria-label="עצירת התשובה"
              className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-4 rounded-full text-sm font-semibold shrink-0 cursor-pointer focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                border: '1px solid var(--fs-edge)',
                background: 'var(--fs-surface)',
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
              }}
            >
              <Square size={14} aria-hidden="true" />
              עצירה
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
