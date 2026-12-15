// "שאלו את מאמן הריצה" — a streaming chat with the AI coach, grounded in the
// runner's numbers. Same consent and reporting pattern as the exercise Q&A:
// the first send says what leaves the app, and the button reads "אישור ושליחה"
// until it is pressed once. The AI answers only a signed-in account, so a
// guest sees the way to sign in instead of a question that would fail.

import { LogIn, RotateCcw, Send } from 'lucide-react';
import {
  type FormEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useReducer,
  useRef,
} from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import { grantAiShareConsent } from '../../../services/ai/aiConsent';
import { type ChatMessage, streamAiChat } from '../../../services/ai/core';
import { humanizeAIError } from '../../../services/ai/errorMessages';
import { SUGGESTED_QUESTIONS, fitContext } from '../../../services/ai/runningCoach';
import { logger } from '../../../utils/logger';
import { CoachChatLog } from './CoachChatLog';
import {
  HISTORY_TURNS,
  QUESTION_MAX_CHARS,
  RUNNING_COACH_RULES,
  cleanQuestion,
  coachChatReducer,
  createInitialChatState,
  isAbortError,
  writeCoachChat,
} from './coachChatState';
import './coach-chat.css';

interface CoachChatProps {
  /** Builds the runner's brief at send time. */
  getBrief: () => string;
  /** What the answers are about, for a report (e.g. the goal). */
  subject?: string;
}

export function CoachChat(props: CoachChatProps) {
  const { user, clearGuest } = useAuth();
  if (!user) return <SignInToAsk onSignIn={clearGuest} />;
  return <SignedInChat {...props} />;
}

function SignInToAsk({ onSignIn }: { onSignIn: () => void }) {
  const uid = useId();
  return (
    <section className="rc-card" aria-labelledby={`${uid}-h`}>
      <h2 id={`${uid}-h`} className="rc-title">
        שאלו את מאמן הריצה
      </h2>
      <p className="rc-muted text-sm">
        מאמן שעונה לפי הריצות והמטרה שלכם זמין בחשבון מחובר. ההמלצות למעלה עובדות גם בלי.
      </p>
      <button type="button" className="cta-secondary focus-ring" onClick={onSignIn}>
        <LogIn size={18} className="rtl:-scale-x-100" aria-hidden="true" />
        התחברות או הרשמה
      </button>
    </section>
  );
}

function SignedInChat({ getBrief, subject }: CoachChatProps) {
  const uid = useId();
  const [state, dispatch] = useReducer(coachChatReducer, undefined, createInitialChatState);

  const sendRef = useRef<HTMLButtonElement>(null);
  const turnsRef = useRef(state.turns);
  useLayoutEffect(() => {
    turnsRef.current = state.turns;
  }, [state.turns]);
  const askingRef = useRef(false);
  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => writeCoachChat(state.turns), [state.turns]);

  const ask = useCallback(
    async (question: string) => {
      const q = cleanQuestion(question);
      if (!q || askingRef.current) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      askingRef.current = true;
      dispatch({ type: 'ASK_START', question: q });

      let streamed = '';
      try {
        const messages: ChatMessage[] = [
          { role: 'system', content: fitContext(`${RUNNING_COACH_RULES}\n\n${getBrief()}`) },
          ...turnsRef.current
            .slice(-HISTORY_TURNS)
            .map((t) => ({ role: t.role, content: t.content.slice(0, 3000) })),
          { role: 'user', content: q },
        ];

        const reply = await streamAiChat(
          messages,
          (delta) => {
            streamed += delta;
            if (mountedRef.current && !controller.signal.aborted) {
              dispatch({ type: 'STREAM_UPDATE', value: streamed });
            }
          },
          { signal: controller.signal, mode: 'running_coach' }
        );

        const answer = (reply || streamed).trim();
        if (!answer) {
          throw new Error('Empty running coach reply');
        }

        if (!mountedRef.current) return;
        dispatch({ type: 'ASK_SUCCESS', question: q, answer });
      } catch (e) {
        if (!mountedRef.current) return;
        if (isAbortError(e, controller.signal)) {
          dispatch({ type: 'ASK_ABORTED', question: q, partial: streamed.trim() });
          return;
        }
        logger.ai.warn('Running coach question failed', e);
        dispatch({ type: 'ASK_ERROR', message: humanizeAIError(e) });
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        askingRef.current = false;
        if (mountedRef.current) dispatch({ type: 'ASK_DONE' });
      }
    },
    [getBrief]
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const retry = useCallback(() => {
    if (state.pending) void ask(state.pending);
  }, [ask, state.pending]);

  const clear = useCallback(() => {
    if (askingRef.current) return;
    dispatch({ type: 'CLEAR' });
  }, []);

  const consentId = `${uid}-consent`;
  const canSend = !state.asking && state.text.trim().length > 0;

  const send = (question: string) => {
    if (state.asking || !question.trim()) return;
    // Pressing "אישור ושליחה" under the notice is the explicit permission.
    if (!state.consent) {
      grantAiShareConsent('running');
      dispatch({ type: 'GRANT_CONSENT' });
    }
    dispatch({ type: 'SET_TEXT', value: '' });
    void ask(question);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(state.text);
  };

  /** A suggested question: sent at once after consent, else staged under the notice. */
  const pick = (question: string) => {
    if (state.consent) {
      send(question);
      return;
    }
    dispatch({ type: 'SET_TEXT', value: question });
    sendRef.current?.focus();
  };

  const isEmpty = state.turns.length === 0 && !state.pending;

  return (
    <section className="rc-card" aria-labelledby={`${uid}-h`}>
      <div className="rc-card-head">
        <h2 id={`${uid}-h`} className="rc-title">
          שאלו את מאמן הריצה
        </h2>
        {state.turns.length > 0 && (
          <button
            type="button"
            className="cta-ghost focus-ring px-2"
            onClick={clear}
            disabled={state.asking}
          >
            שיחה חדשה
          </button>
        )}
      </div>

      {isEmpty && (
        <p className="rc-muted text-sm">
          אימון, קצב, מרוץ או ציוד: המאמן עונה לפי הריצות והמטרה שלכם.
        </p>
      )}

      <CoachChatLog
        turns={state.turns}
        pending={state.pending}
        asking={state.asking}
        streamingText={state.streamingText}
        subject={subject}
        onStop={stop}
      />

      {state.error && !state.asking && (
        <div className="rc-error" role="alert">
          <span>{state.error}</span>
          <button
            type="button"
            className="cta-ghost focus-ring justify-self-start px-0 gap-1.5"
            style={{ color: 'var(--fs-link)' }}
            onClick={retry}
          >
            <RotateCcw size={16} aria-hidden="true" />
            נסו שוב
          </button>
        </div>
      )}

      {isEmpty && (
        <section className="cardio-chips" aria-label="שאלות לדוגמה">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              className="cardio-chip focus-ring"
              onClick={() => pick(q)}
              disabled={state.asking}
            >
              {q}
            </button>
          ))}
        </section>
      )}

      <form className="rc-form" onSubmit={onSubmit}>
        <label htmlFor={`${uid}-q`} className="cardio-label">
          השאלה שלכם
        </label>
        {!state.consent && (
          <p id={consentId} className="rc-consent">
            כדי לענות, השאלה ונתוני הריצה שלכם (תאריכים, סוג הריצה, מרחקים, זמנים, קצב, דופק והמטרה)
            נשלחים לשירות בינה מלאכותית חיצוני. השם והמייל שלכם לא נשלחים.
          </p>
        )}
        <input
          id={`${uid}-q`}
          className="input"
          type="text"
          dir="auto"
          autoComplete="off"
          enterKeyHint="send"
          maxLength={QUESTION_MAX_CHARS}
          value={state.text}
          onChange={(e) => dispatch({ type: 'SET_TEXT', value: e.target.value })}
          placeholder="למשל: כמה לרוץ השבוע?"
          aria-label="השאלה שלכם"
          aria-describedby={state.consent ? undefined : consentId}
        />
        <button
          ref={sendRef}
          type="submit"
          className="cta-secondary focus-ring"
          // aria-disabled, not disabled: the button keeps focus after a send.
          aria-disabled={!canSend}
          aria-describedby={state.consent ? undefined : consentId}
          style={canSend ? undefined : { opacity: 0.55, cursor: 'default' }}
        >
          <Send size={16} className="rtl:-scale-x-100" aria-hidden="true" />
          {state.asking ? 'שולחים…' : state.consent ? 'שלחו למאמן' : 'אישור ושליחה'}
        </button>
      </form>
    </section>
  );
}
