// "שאלו את מאמן הריצה" — a streaming chat with the AI coach, grounded in the
// runner's numbers. Same consent and reporting pattern as the exercise Q&A:
// the first send says what leaves the app, and the button reads "אישור ושליחה"
// until it is pressed once. The AI answers only a signed-in account, so a
// guest sees the way to sign in instead of a question that would fail.

import { LogIn, RotateCcw, Send, Square } from 'lucide-react';
import {
  type FormEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { AiAnswerFooter } from '../../../components/ai/AiAnswerFooter';
import { useAuth } from '../../../contexts/AuthContext';
import { grantAiShareConsent, hasAiShareConsent } from '../../../services/ai/aiConsent';
import { type ChatMessage, streamAiChat } from '../../../services/ai/core';
import { humanizeAIError } from '../../../services/ai/errorMessages';
import { type CoachTurn, SUGGESTED_QUESTIONS, fitContext } from '../../../services/ai/runningCoach';
import { logger } from '../../../utils/logger';
import { COACH_CHAT_KEY, readCoachChat } from './useCoachChat';
import './coach-chat.css';

const QUESTION_MAX_CHARS = 600;
const KEEP_TURNS = 10;
const HISTORY_TURNS = 8;

const RUNNING_COACH_RULES = [
  'אתה מאמן הריצה של המשתמש. ענה בעברית, בגוף שני רבים, קצר ומעשי (עד 8 שורות), בלי הקדמות.',
  'עקרונות: רוב זמן הריצה קל (מבחן הדיבור, עד ~80% מהדופק המקסימלי); אימון קשה אחד-שניים בשבוע, 48 שעות ביניהם;',
  'הריצה הארוכה לא יותר מ-10% מעל הארוכה של החודש האחרון ועד שעתיים וחצי; טמפו ≈ קצב 5 ק״מ ועוד 16 שניות לק״מ;',
  'לפני מרוץ מורידים 40 עד 60% מהנפח ושומרים עצימות; בחום רצים לפי תחושה ודופק ושותים לפי צמא; אין צורך לשנות סוג נחיתה;',
  'קצב צעדים: אין 180 אוניברסלי — תוספת של 5 עד 10% רק למי שפוסע רחוק מדי. מתחילים: ריצה-הליכה, בלי אימונים מהירים עד חצי שעה רצופה 3 פעמים בשבוע.',
  'בטיחות: אל תאבחן. כאב נקודתי בעצם, כאב במנוחה או בלילה, צליעה, כאב בחזה או סחרחורת — הורה לעצור ולפנות לאיש מקצוע.',
  'השתמש רק במספרים שבנתונים. כשאין נתון — אמור זאת ותן כלל אצבע. אל תסתור את ההמלצה לריצה הבאה בלי להסביר למה.',
  'כתוב טווחים במילים ("6:30 עד 7:10", "3 עד 5 דקות") ולא עם מקף, כדי שיוצגו נכון בעברית.',
].join('\n');

const cleanQuestion = (q: string) =>
  q
    // biome-ignore lint/suspicious/noControlCharactersInRegex: strip control characters from user text
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, QUESTION_MAX_CHARS);

function writeCoachChat(turns: readonly CoachTurn[]): void {
  try {
    if (turns.length) {
      sessionStorage.setItem(COACH_CHAT_KEY, JSON.stringify(turns.slice(-KEEP_TURNS)));
    } else {
      sessionStorage.removeItem(COACH_CHAT_KEY);
    }
  } catch {
    // Storage blocked: the chat lives only while the screen is open.
  }
}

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
      <p className="rc-muted" style={{ fontSize: 14 }}>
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
  const [turns, setTurns] = useState<CoachTurn[]>(readCoachChat);
  const [pending, setPending] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [consent, setConsent] = useState(() => hasAiShareConsent('running'));

  const sendRef = useRef<HTMLButtonElement>(null);
  const turnsRef = useRef(turns);
  useLayoutEffect(() => {
    turnsRef.current = turns;
  }, [turns]);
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

  useEffect(() => writeCoachChat(turns), [turns]);

  const ask = useCallback(
    async (question: string) => {
      const q = cleanQuestion(question);
      if (!q || askingRef.current) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      askingRef.current = true;
      setPending(q);
      setAsking(true);
      setStreamingText('');
      setError(null);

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
              setStreamingText(streamed);
            }
          },
          { signal: controller.signal, mode: 'running_coach' }
        );

        const answer = (reply || streamed).trim();
        if (!answer) {
          throw new Error('Empty running coach reply');
        }

        if (!mountedRef.current) return;
        setTurns((prev) =>
          [
            ...prev,
            { role: 'user' as const, content: q },
            { role: 'assistant' as const, content: answer },
          ].slice(-KEEP_TURNS)
        );
        setPending(null);
        setStreamingText('');
      } catch (e) {
        if (!mountedRef.current) return;
        if (isAbortError(e, controller.signal)) {
          const partial = streamed.trim();
          if (partial) {
            setTurns((prev) =>
              [
                ...prev,
                { role: 'user' as const, content: q },
                { role: 'assistant' as const, content: partial },
              ].slice(-KEEP_TURNS)
            );
          } else {
            setText(q);
          }
          setPending(null);
          setStreamingText('');
          return;
        }
        logger.ai.warn('Running coach question failed', e);
        setError(humanizeAIError(e));
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        askingRef.current = false;
        if (mountedRef.current) setAsking(false);
      }
    },
    [getBrief]
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const retry = useCallback(() => {
    if (pending) void ask(pending);
  }, [ask, pending]);

  const clear = useCallback(() => {
    if (askingRef.current) return;
    setTurns([]);
    setPending(null);
    setStreamingText('');
    setError(null);
  }, []);

  const consentId = `${uid}-consent`;
  const canSend = !asking && text.trim().length > 0;

  const send = (question: string) => {
    if (asking || !question.trim()) return;
    // Pressing "אישור ושליחה" under the notice is the explicit permission.
    if (!consent) {
      grantAiShareConsent('running');
      setConsent(true);
    }
    setText('');
    void ask(question);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send(text);
  };

  /** A suggested question: sent at once after consent, else staged under the notice. */
  const pick = (question: string) => {
    if (consent) {
      send(question);
      return;
    }
    setText(question);
    sendRef.current?.focus();
  };

  const isEmpty = turns.length === 0 && !pending;

  return (
    <section className="rc-card" aria-labelledby={`${uid}-h`}>
      <div className="rc-card-head">
        <h2 id={`${uid}-h`} className="rc-title">
          שאלו את מאמן הריצה
        </h2>
        {turns.length > 0 && (
          <button
            type="button"
            className="cta-ghost focus-ring"
            style={{ paddingInline: 8 }}
            onClick={clear}
            disabled={asking}
          >
            שיחה חדשה
          </button>
        )}
      </div>

      {isEmpty && (
        <p className="rc-muted" style={{ fontSize: 14 }}>
          אימון, קצב, מרוץ או ציוד — המאמן עונה לפי הריצות והמטרה שלכם.
        </p>
      )}

      <div className="rc-chat-log" role="log" aria-label="השיחה עם מאמן הריצה">
        {(() => {
          const seen = new Map<string, number>();
          return turns.map((turn, i) => {
            const base = `${turn.role}:${turn.content.slice(0, 32)}`;
            const occ = (seen.get(base) ?? 0) + 1;
            seen.set(base, occ);
            const turnKey = `${base}#${occ}`;
            return turn.role === 'user' ? (
              <p key={turnKey} className="rc-msg" data-role="user" dir="auto">
                <span className="sr-only">אתם: </span>
                {turn.content}
              </p>
            ) : (
              <div key={turnKey} className="rc-msg" data-role="assistant">
                <p className="rc-msg-text" dir="auto">
                  <span className="sr-only">המאמן: </span>
                  {turn.content}
                </p>
                <AiAnswerFooter
                  surface="running_coach"
                  subject={subject}
                  question={turns[i - 1]?.content ?? ''}
                  answer={turn.content}
                />
              </div>
            );
          });
        })()}
        {pending && (
          <p className="rc-msg" data-role="user" dir="auto">
            <span className="sr-only">אתם: </span>
            {pending}
          </p>
        )}
        {asking && (
          <div style={{ display: 'grid', gap: 8, justifyItems: 'start', width: '100%' }}>
            {streamingText ? (
              <div className="rc-msg" data-role="assistant" role="status" aria-live="polite">
                <p className="rc-msg-text" dir="auto">
                  <span className="sr-only">המאמן: </span>
                  {streamingText}
                  <span aria-hidden="true" className="rc-stream-cursor" />
                </p>
              </div>
            ) : (
              <div className="rc-typing" role="status">
                <span className="rc-dots" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
                המאמן כותב תשובה…
              </div>
            )}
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
          </div>
        )}
      </div>

      {error && !asking && (
        <div className="rc-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="cta-ghost focus-ring"
            style={{ justifySelf: 'start', paddingInline: 0, gap: 6, color: 'var(--fs-link)' }}
            onClick={retry}
          >
            <RotateCcw size={16} aria-hidden="true" />
            נסו שוב
          </button>
        </div>
      )}

      {isEmpty && (
        <div className="cardio-chips" role="group" aria-label="שאלות לדוגמה">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              className="cardio-chip focus-ring"
              onClick={() => pick(q)}
              disabled={asking}
            >
              {q}
            </button>
          ))}
        </div>
      )}

      <form className="rc-form" onSubmit={onSubmit}>
        <label htmlFor={`${uid}-q`} className="cardio-label">
          השאלה שלכם
        </label>
        {!consent && (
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
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="למשל: כמה לרוץ השבוע?"
          aria-label="השאלה שלכם"
          aria-describedby={consent ? undefined : consentId}
        />
        <button
          ref={sendRef}
          type="submit"
          className="cta-secondary focus-ring"
          // aria-disabled, not disabled: the button keeps focus after a send.
          aria-disabled={!canSend}
          aria-describedby={consent ? undefined : consentId}
          style={canSend ? undefined : { opacity: 0.55, cursor: 'default' }}
        >
          <Send size={16} className="rtl:-scale-x-100" aria-hidden="true" />
          {asking ? 'שולחים…' : consent ? 'שלחו למאמן' : 'אישור ושליחה'}
        </button>
      </form>
    </section>
  );
}
