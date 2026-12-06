// ExerciseTutorial — the in-workout AI coach panel.
//
// Three jobs used to be dumped into one endless scroll (technique carousel,
// grounded Q&A, set note), each in its own visual language: a navy masthead with
// dark ink on it (unreadable), leftover gold #e8b82d tints from a retired
// palette, white-on-bone surfaces that rendered as nothing, and one tracked-out
// mono label on every single string. This is the same content on one system:
// the app's own chrome (translucent --fs-bg header, --fs-surface cards, --fs-steel
// edges, mint accent through color-mix), tokens only, and the three jobs split
// into named tabs so each one is a short, readable panel.

import { m } from 'framer-motion';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  X as CloseIcon,
  LogIn,
  MessageCircleQuestion,
  NotebookPen,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  WifiOff,
} from 'lucide-react';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { translateEquipment } from '../../constants/equipmentNames';
import {
  translateForce,
  translateLevel,
  translateMechanic,
} from '../../constants/exerciseClassification';
import { Z_INDEX } from '../../constants/zIndex';
import { useAuth } from '../../contexts/AuthContext';
import { getExerciseImages } from '../../data/exerciseImages';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useIsRTL } from '../../hooks/useIsRTL';
import { arrowKeyTargetIndex } from '../../pages/progress/components/SegmentedControl';
import { grantAiShareConsent, hasAiShareConsent } from '../../services/ai/aiConsent';
import type { ChatMessage } from '../../services/ai/core';
import { useAiAvailability } from '../../services/ai/useAiAvailability';
import { generateId } from '../../utils/id';
import { logger } from '../../utils/logger';
import { AiAnswerFooter } from '../ai/AiAnswerFooter';
import { MuscleMap } from '../fitness/MuscleMap';
import { splitInstructionSteps } from './instructionSteps';

interface ExerciseTutorialProps {
  isOpen: boolean;
  exerciseName: string;
  customNotes?: string;
  /** Primary muscle (English catalog key or Hebrew) — drives the muscle map. */
  primaryMuscle?: string;
  /** Secondary muscles for the muscle map. */
  secondaryMuscles?: string[];
  /** Equipment catalog key (e.g. "barbell") — shown as a Hebrew badge. */
  equipment?: string;
  /** Movement pattern — `compound` / `isolation`. Shown beside the equipment. */
  mechanic?: string;
  /** Resistance direction — `push` / `pull` / `static`. */
  force?: string;
  /** Required skill — `beginner` / `intermediate` / `expert`. */
  level?: string;
  /** The exercise's own execution cue — segmented into ordered steps. */
  instructions?: string;
  /** Current set's personal note. Edited here (the note strip used to sit at the
   *  top of the active screen; it now lives with the AI coach). */
  note?: string;
  /** Persist the set note. Omitted when note editing isn't available. */
  onSaveNote?: (note: string) => void;
  onClose: () => void;
}

/** One-tap note fragments for the set note. */
const QUICK_NOTES = [
  'כאב קל',
  'הרגשה מצוינת',
  'משקל קל מדי',
  'משקל כבד מדי',
  'טכניקה לקויה',
  'שליטה מלאה',
];

/** Contextual one-tap Hebrew questions inside the in-workout AI Ask tab. */
const QUICK_EXERCISE_QUESTIONS: readonly string[] = [
  'איך לשפר טכניקה?',
  'איזה משקל בסט הבא?',
  'מרגישים עומס במפרק — מה לתקן?',
];

const MAX_TUTORIAL_TURNS = 12;

type TabId = 'guide' | 'ask' | 'note';

interface TutorialStep {
  title: string;
  description: string;
  tip?: string;
}

interface TutorialTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

// ── Shared surfaces ─────────────────────────────────────────────────────────
// One card idiom for the whole panel, matching the active-workout surfaces.

const card: React.CSSProperties = {
  background: 'var(--fs-surface)',
  border: '1px solid var(--fs-steel)',
  borderRadius: 'var(--radius-lg)',
  padding: 16,
};

const accentCard: React.CSSProperties = {
  background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
  border: '1px solid color-mix(in srgb, var(--fs-accent) 28%, transparent)',
  borderRadius: 'var(--radius-lg)',
  padding: 14,
};

const fieldStyle: React.CSSProperties = {
  width: '100%',
  padding: '11px 13px',
  background: 'var(--fs-surface)',
  border: '1px solid var(--fs-steel)',
  borderRadius: 'var(--radius-md)',
  color: 'var(--fs-ink)',
  fontFamily: 'var(--font-body)',
  fontSize: 15,
  lineHeight: 1.5,
};

/** Section heading inside a panel. Plain display type — no tracked-out caps. */
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3
      style={{
        fontFamily: 'var(--font-display)',
        fontWeight: 600,
        fontSize: 14,
        color: 'var(--fs-muted)',
        margin: '0 0 10px',
      }}
    >
      {children}
    </h3>
  );
}

/**
 * Guards only against rendering the Ask tab outside `<AuthProvider>` (e.g.
 * isolated tablist tests); all other errors propagate normally.
 */
class AskPanelAuthBoundary extends React.Component<
  { children: React.ReactNode },
  { missingAuth: boolean }
> {
  state = { missingAuth: false };

  static getDerivedStateFromError(error: unknown): { missingAuth: boolean } {
    if (error instanceof Error && error.message.includes('AuthProvider')) {
      return { missingAuth: true };
    }
    throw error;
  }

  render() {
    if (this.state.missingAuth) {
      return <div role="tabpanel" id="coach-panel-ask" aria-labelledby="coach-tab-ask" />;
    }
    return this.props.children;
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

/** Mounted only when availability reports a guest user, keeping AuthContext decoupled from Guide/Note tests. */
function GuestSignInPrompt({ onClose }: { onClose: () => void }) {
  const { clearGuest } = useAuth();
  return (
    <div style={{ ...card, display: 'grid', gap: 12 }}>
      <h3
        style={{
          margin: 0,
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: 17,
          color: 'var(--fs-heading)',
        }}
      >
        שאלו את מאמן ה-AI
      </h3>
      <p
        style={{
          margin: 0,
          fontFamily: 'var(--font-body)',
          fontSize: 14,
          lineHeight: 1.55,
          color: 'var(--fs-muted)',
        }}
      >
        שאלות למאמן ה-AI לפי הנתונים שלכם בתרגיל זמינות בחשבון מחובר. מדריך הביצוע והפתקים עובדים גם
        בלי.
      </p>
      <button
        type="button"
        className="cta-secondary focus-ring"
        onClick={() => {
          onClose();
          clearGuest();
        }}
      >
        <LogIn size={18} className="rtl:-scale-x-100" aria-hidden="true" />
        התחברות או הרשמה
      </button>
    </div>
  );
}

interface ExerciseAskPanelProps {
  exerciseName: string;
  equipment?: string;
  turns: TutorialTurn[];
  setTurns: React.Dispatch<React.SetStateAction<TutorialTurn[]>>;
  onClose: () => void;
}

function ExerciseAskPanel({
  exerciseName,
  equipment,
  turns,
  setTurns,
  onClose,
}: ExerciseAskPanelProps) {
  const availability = useAiAvailability();
  const [question, setQuestion] = useState('');
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const [aiConsent, setAiConsent] = useState(() => hasAiShareConsent('exercise'));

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

  // Grounded per-exercise Q&A with SSE streaming and session-scoped multi-turn history.
  const askQuestion = useCallback(
    async (rawQuestion: string) => {
      const q = rawQuestion.trim();
      if (!q || asking || !availability.available) return;

      // The send button reads "אישור ושליחה" under the disclosure until the
      // first press, so pressing it is the explicit permission.
      if (!aiConsent) {
        grantAiShareConsent('exercise');
        setAiConsent(true);
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setQuestion('');
      setPendingQuestion(q);
      setStreamingText('');
      setAsking(true);
      setQaError(null);

      let humanize: (e: unknown) => string = () => 'לא הצלחנו לענות כרגע. נסו שוב.';
      let streamed = '';

      try {
        const [ai, dataSvc, errMod, core] = await Promise.all([
          import('../../services/ai'),
          import('../../services/dataService'),
          import('../../services/ai/errorMessages'),
          import('../../services/ai/core'),
        ]);
        if (!mountedRef.current || controller.signal.aborted) return;

        humanize = errMod.humanizeAIError;
        const sessions = await dataSvc.getWorkoutSessions(100);
        if (!mountedRef.current || controller.signal.aborted) return;

        const grounding = ai.buildExerciseGrounding(exerciseName, sessions, { equipment });
        const safeName = ai.sanitizeForPrompt(exerciseName);
        const safeQuestion = ai.sanitizeForPrompt(q, 500) || q;
        const safeGrounding = grounding ? ai.sanitizeForPrompt(grounding, 900) : '';
        const systemContent = safeGrounding
          ? `תתייחס לשאלה שמתייחסת לתרגיל: ${safeName}. נתוני המשתמש (התבסס עליהם, אל תמציא מספרים אחרים): ${safeGrounding}. ענה בעברית, בגוף שני רבים, קצר ומעשי.`
          : `תתייחס לשאלה שמתייחסת לתרגיל: ${safeName}. ענה בעברית, בגוף שני רבים, קצר ומעשי. אל תמציא מספרים ספציפיים אם אין לך נתונים.`;

        const messages: ChatMessage[] = [
          { role: 'system', content: systemContent },
          ...turnsRef.current
            .slice(-MAX_TUTORIAL_TURNS)
            .map((t) => ({ role: t.role, content: t.content })),
          { role: 'user', content: safeQuestion },
        ];

        const fullReply = await core.streamAiChat(
          messages,
          (delta) => {
            streamed += delta;
            if (mountedRef.current && !controller.signal.aborted) {
              setStreamingText(streamed);
            }
          },
          { signal: controller.signal, mode: 'coach' }
        );

        const finalAnswer = (fullReply || streamed).trim();
        if (!finalAnswer) {
          throw new Error('Empty exercise Q&A reply');
        }
        if (!mountedRef.current || controller.signal.aborted) return;

        setTurns((prev) =>
          [
            ...prev,
            { id: generateId('tu', 6), role: 'user' as const, content: q },
            { id: generateId('ta', 6), role: 'assistant' as const, content: finalAnswer },
          ].slice(-MAX_TUTORIAL_TURNS)
        );
        setPendingQuestion(null);
        setStreamingText('');
      } catch (error) {
        if (!mountedRef.current) return;
        if (isAbortError(error, controller.signal)) {
          const partial = streamed.trim();
          if (partial) {
            setTurns((prev) =>
              [
                ...prev,
                { id: generateId('tu', 6), role: 'user' as const, content: q },
                { id: generateId('ta', 6), role: 'assistant' as const, content: partial },
              ].slice(-MAX_TUTORIAL_TURNS)
            );
          } else {
            setQuestion(q);
          }
          setPendingQuestion(null);
          setStreamingText('');
          return;
        }
        logger.ai.error('Exercise Q&A failed', error);
        setQaError(humanize(error));
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        if (mountedRef.current) setAsking(false);
      }
    },
    [aiConsent, asking, availability.available, equipment, exerciseName, setTurns]
  );

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const handleRetry = useCallback(() => {
    if (pendingQuestion) {
      void askQuestion(pendingQuestion);
    }
  }, [askQuestion, pendingQuestion]);

  const handleClearHistory = useCallback(() => {
    if (asking) return;
    setTurns([]);
    setPendingQuestion(null);
    setStreamingText('');
    setQaError(null);
  }, [asking, setTurns]);

  const handlePickChip = useCallback(
    (chip: string) => {
      if (asking || !availability.available) return;
      if (aiConsent) {
        void askQuestion(chip);
        return;
      }
      setQuestion(chip);
      sendBtnRef.current?.focus();
    },
    [aiConsent, askQuestion, asking, availability.available]
  );

  if (availability.reason === 'guest') {
    return (
      <div
        role="tabpanel"
        id="coach-panel-ask"
        aria-labelledby="coach-tab-ask"
        style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        <GuestSignInPrompt onClose={onClose} />
      </div>
    );
  }

  if (availability.reason === 'offline') {
    return (
      <div
        role="tabpanel"
        id="coach-panel-ask"
        aria-labelledby="coach-tab-ask"
        style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        <div style={{ ...card, display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <WifiOff
              size={18}
              aria-hidden="true"
              style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
            />
            <h3
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: 16,
                color: 'var(--fs-heading)',
              }}
            >
              אין חיבור לאינטרנט
            </h3>
          </div>
          <p
            style={{
              margin: 0,
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              lineHeight: 1.55,
              color: 'var(--fs-muted)',
            }}
          >
            שאלות למאמן ה-AI דורשות חיבור לאינטרנט. בינתיים אפשר להשתמש במדריך הביצוע ובפתקים.
          </p>
        </div>
      </div>
    );
  }

  if (!availability.available) {
    return (
      <div
        role="tabpanel"
        id="coach-panel-ask"
        aria-labelledby="coach-tab-ask"
        style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        <div style={{ ...card, display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle
              size={18}
              aria-hidden="true"
              style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
            />
            <h3
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: 16,
                color: 'var(--fs-heading)',
              }}
            >
              שירות ה-AI אינו זמין כרגע
            </h3>
          </div>
          <p
            style={{
              margin: 0,
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              lineHeight: 1.55,
              color: 'var(--fs-muted)',
            }}
          >
            נסו שוב בעוד רגע, או המשיכו להיעזר במדריך הביצוע.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      role="tabpanel"
      id="coach-panel-ask"
      aria-labelledby="coach-tab-ask"
      style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
    >
      <div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 8,
          }}
        >
          <label
            htmlFor="exercise-qa"
            style={{
              display: 'block',
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 14,
              color: 'var(--fs-ink)',
            }}
          >
            מה תרצו לשאול על התרגיל?
          </label>
          {turns.length > 0 && (
            <button
              type="button"
              onClick={handleClearHistory}
              disabled={asking}
              className="cta-ghost focus-ring"
              style={{
                paddingInline: 8,
                fontSize: 13,
                color: 'var(--fs-link)',
                minHeight: 44,
              }}
            >
              שיחה חדשה
            </button>
          )}
        </div>

        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            color: 'var(--fs-muted)',
            lineHeight: 1.5,
            margin: '0 0 10px',
          }}
        >
          התשובה מבוססת על הנתונים האמיתיים שלכם בתרגיל הזה.
        </p>

        {/* 3 contextual one-tap Hebrew chips */}
        <div
          role="group"
          aria-label="שאלות מהירות על התרגיל"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}
        >
          {QUICK_EXERCISE_QUESTIONS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={asking}
              onClick={() => handlePickChip(chip)}
              className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                minHeight: 44,
                padding: '8px 14px',
                background: 'var(--fs-surface)',
                border: '1px solid var(--fs-edge)',
                borderRadius: 'var(--radius-full)',
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                fontWeight: 600,
                textAlign: 'start',
                cursor: asking ? 'not-allowed' : 'pointer',
                opacity: asking ? 0.55 : 1,
                touchAction: 'manipulation',
              }}
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Multi-turn session conversation log */}
        {(turns.length > 0 || pendingQuestion) && (
          <div
            role="log"
            aria-label="השיחה על התרגיל"
            style={{
              display: 'grid',
              gap: 10,
              marginBottom: 14,
            }}
          >
            {turns.map((turn, idx) =>
              turn.role === 'user' ? (
                <p
                  key={turn.id}
                  dir="auto"
                  style={{
                    margin: 0,
                    maxWidth: '90%',
                    justifySelf: 'end',
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-xl)',
                    borderEndEndRadius: 'var(--radius-sm)',
                    background: 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))',
                    color: 'var(--fs-ink)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 14,
                    lineHeight: 1.55,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  <span className="sr-only">אתם: </span>
                  {turn.content}
                </p>
              ) : (
                <div key={turn.id} style={card}>
                  <SectionTitle>תשובת המאמן</SectionTitle>
                  <p
                    dir="auto"
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 15,
                      lineHeight: 1.65,
                      color: 'var(--fs-ink)',
                      whiteSpace: 'pre-wrap',
                      margin: 0,
                    }}
                  >
                    {turn.content}
                  </p>
                  <AiAnswerFooter
                    key={`${turns[idx - 1]?.content ?? ''}|${turn.content}`}
                    surface="exercise_qa"
                    subject={exerciseName}
                    question={turns[idx - 1]?.content ?? ''}
                    answer={turn.content}
                  />
                </div>
              )
            )}

            {pendingQuestion && (
              <p
                dir="auto"
                style={{
                  margin: 0,
                  maxWidth: '90%',
                  justifySelf: 'end',
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-xl)',
                  borderEndEndRadius: 'var(--radius-sm)',
                  background: 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))',
                  color: 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                  lineHeight: 1.55,
                  whiteSpace: 'pre-wrap',
                }}
              >
                <span className="sr-only">אתם: </span>
                {pendingQuestion}
              </p>
            )}

            {asking && (
              <div style={{ ...card, display: 'grid', gap: 10 }} role="status">
                <SectionTitle>תשובת המאמן</SectionTitle>
                {streamingText ? (
                  <p
                    dir="auto"
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 15,
                      lineHeight: 1.65,
                      color: 'var(--fs-ink)',
                      whiteSpace: 'pre-wrap',
                      margin: 0,
                    }}
                  >
                    {streamingText}
                  </p>
                ) : (
                  <p
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 14,
                      color: 'var(--fs-muted)',
                      margin: 0,
                    }}
                  >
                    המאמן מנסח תשובה…
                  </p>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={handleStop}
                    className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      minHeight: 44,
                      padding: '0 14px',
                      borderRadius: 'var(--radius-full)',
                      border: '1px solid var(--fs-edge)',
                      background: 'var(--fs-surface-2)',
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
              </div>
            )}
          </div>
        )}

        {qaError && !asking && (
          <div
            role="alert"
            style={{
              display: 'grid',
              gap: 6,
              padding: '12px 14px',
              marginBottom: 12,
              borderRadius: 'var(--radius-lg)',
              background: 'color-mix(in srgb, var(--color-error) 9%, var(--fs-surface))',
              border: '1px solid color-mix(in srgb, var(--color-error) 35%, transparent)',
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              lineHeight: 1.5,
              color: 'var(--fs-ink)',
            }}
          >
            <span>{qaError}</span>
            {pendingQuestion && (
              <button
                type="button"
                onClick={handleRetry}
                className="cta-ghost focus-ring"
                style={{
                  justifySelf: 'start',
                  paddingInline: 0,
                  gap: 6,
                  color: 'var(--fs-link)',
                }}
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
            style={{
              ...accentCard,
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              color: 'var(--fs-ink)',
              lineHeight: 1.55,
              margin: '0 0 10px',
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
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void askQuestion(question);
          }}
          placeholder="למשל: איזה משקל לנסות?"
          aria-describedby={aiConsent ? undefined : 'exercise-qa-consent'}
          style={fieldStyle}
        />

        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button
            ref={sendBtnRef}
            type="button"
            onClick={() => void askQuestion(question)}
            disabled={asking || !question.trim()}
            aria-describedby={aiConsent ? undefined : 'exercise-qa-consent'}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-[0.98] motion-reduce:active:scale-100"
            style={{
              flex: 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              minHeight: 46,
              background: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-text)',
              border: 'none',
              borderRadius: 'var(--radius-full)',
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 15,
              cursor: asking || !question.trim() ? 'not-allowed' : 'pointer',
              opacity: asking || !question.trim() ? 0.5 : 1,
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
              className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                minHeight: 46,
                padding: '0 16px',
                borderRadius: 'var(--radius-full)',
                border: '1px solid var(--fs-edge)',
                background: 'var(--fs-surface)',
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
                flexShrink: 0,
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

const ExerciseTutorial: React.FC<ExerciseTutorialProps> = ({
  isOpen,
  exerciseName,
  customNotes,
  primaryMuscle,
  secondaryMuscles,
  equipment,
  mechanic,
  force,
  level,
  instructions,
  note,
  onSaveNote,
  onClose,
}) => {
  const [tab, setTab] = useState<TabId>('guide');
  const [activeStep, setActiveStep] = useState(0);
  const isRTL = useIsRTL();
  // Track demo-image failures per index, so one broken frame hides only itself —
  // the working frame stays visible instead of the whole demonstration block.
  const [failedImgs, setFailedImgs] = useState<ReadonlySet<number>>(() => new Set());
  // Session-scoped multi-turn Q&A history for the active exercise.
  const [qaTurns, setQaTurns] = useState<TutorialTurn[]>([]);
  const [noteDraft, setNoteDraft] = useState(note ?? '');
  const [noteSaved, setNoteSaved] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({
    guide: null,
    ask: null,
    note: null,
  });

  useFocusTrap(containerRef, { isOpen, onClose, closeOnEscape: true, lockScroll: true });

  // The bilingual catalog name is "Hebrew | English"; the Hebrew side carries the
  // title and the English side is the catalog key.
  const hebrewName = useMemo(() => {
    const idx = exerciseName.lastIndexOf('|');
    return (idx >= 0 ? exerciseName.slice(0, idx) : exerciseName).trim();
  }, [exerciseName]);

  // Generic fallback beats. The movement is NOT interpolated here: the masthead
  // already names it two lines above, and splicing a bilingual label with a "45°"
  // into an RTL sentence reordered the degree sign away from its number.
  const tutorialSteps: TutorialStep[] = useMemo(
    () => [
      { title: 'תחילת תנועה', description: 'התחילו את התנועה מהמצב ההתחלתי הנכון' },
      {
        title: 'טכניקה',
        description: 'בצעו את התרגיל בתנועה מבוקרת וישרה',
        tip: 'שמרו על שרירי הליבה מכווצים לאורך כל התנועה',
      },
      { title: 'סיום', description: 'סיימו את הסט בצורה בטוחה ויציבה' },
    ],
    []
  );

  const exerciseTips: Record<string, TutorialStep[]> = useMemo(
    () => ({
      'Bench Press': [
        { title: 'מצב התחלתי', description: 'שכבו על הספסל כשהעיניים מתחת למוט' },
        { title: 'אחיזה', description: 'אחזו ברוחב כתפיים וחצי, פרקי ידיים ישרים' },
        { title: 'תנועה', description: 'הורידו את המוט לאמצע החזה בשליטה' },
        { title: 'לחץ', description: 'דחפו למעלה בקו ישר לכיוון הפנים' },
        {
          title: 'טיפ חשוב',
          description: 'שמרו על הגב צמוד לספסל',
          tip: 'אל תנעלו את המרפקים לחלוטין',
        },
      ],
      Squat: [
        { title: 'מצב התחלתי', description: 'עמדו ברוחב כתפיים, מוט על הגב העליון' },
        { title: 'עמדה', description: 'הברכיים בכיוון האצבעות, עקבים ברצפה' },
        { title: 'תנועה', description: 'רדו עד שהירכיים מקבילות לרצפה' },
        { title: 'טכניקה', description: 'שמרו על הגב ישר, משקל על העקבים' },
        { title: 'עלייה', description: 'דחפו דרך העקבים, אל תנעלו את הברכיים' },
      ],
      Deadlift: [
        { title: 'מצב התחלתי', description: 'עמדו קרוב למוט, רגליים ברוחב ירכיים' },
        { title: 'אחיזה', description: 'אחזו ברוחב כתפיים, שמרו על זווית ישרה בגב' },
        { title: 'תנועה', description: 'הרימו עם הרגליים, שמרו על הגב ישר' },
        { title: 'סיום', description: 'נעלו את הירכיים, כתפיים לאחור' },
        {
          title: 'טיפ',
          description: 'אל תעגלו את הגב - זו הטעות הנפוצה ביותר',
          tip: 'השתמשו בחגורת אימון למשקולות כבדות',
        },
      ],
    }),
    []
  );

  // The bilingual catalog name is "Hebrew | English"; curated tips are keyed by
  // the English movement, so resolve that side for the lookup.
  const englishName = useMemo(() => {
    const idx = exerciseName.lastIndexOf('|');
    return (idx >= 0 ? exerciseName.slice(idx + 1) : exerciseName).trim();
  }, [exerciseName]);

  // Prefer curated multi-step technique; otherwise segment the exercise's own
  // cue into ordered steps (the "instruction_steps" idea applied to our Hebrew
  // tutorialText); otherwise fall back to the generic three-beat outline so the
  // carousel is never empty.
  const currentExerciseSteps = useMemo<TutorialStep[]>(() => {
    const curated = exerciseTips[englishName] ?? exerciseTips[exerciseName];
    if (curated) return curated;
    const segmented = splitInstructionSteps(instructions);
    if (segmented.length > 0) return segmented.map((description) => ({ title: '', description }));
    return tutorialSteps;
  }, [englishName, exerciseName, exerciseTips, instructions, tutorialSteps]);

  const equipmentLabel = translateEquipment(equipment);
  // What the movement IS, in the order a lifter asks: pattern, direction, skill.
  // Rendered as plain labelled facts rather than badges so the equipment badge
  // stays the single accent in this card.
  const classificationFacts = [
    { label: 'סוג', value: translateMechanic(mechanic) },
    { label: 'כיוון', value: translateForce(force) },
    { label: 'רמה', value: translateLevel(level) },
  ].filter((fact) => Boolean(fact.value));
  const hasMuscleData = Boolean(primaryMuscle || (secondaryMuscles?.length ?? 0) > 0);
  const demoImages = useMemo(() => getExerciseImages(exerciseName), [exerciseName]);
  // The (up to two) frames that haven't failed to load — preserving each frame's
  // original index so its alt text (start vs finish position) stays correct.
  const visibleDemoImages = demoImages
    .slice(0, 2)
    .map((src, i) => ({ src, i }))
    .filter(({ i }) => !failedImgs.has(i));

  useEffect(() => {
    if (exerciseName) {
      setActiveStep(0);
      setFailedImgs(new Set());
      setQaTurns([]);
    }
  }, [exerciseName]);

  // Seed the editor from the saved note each time the panel OPENS (or lands on
  // another exercise). Read through a ref, not a dep: saving updates `note`, and
  // re-running on that change would wipe the "נשמר" confirmation the user just
  // earned — and could clobber their in-progress edits.
  const noteRef = useRef(note);
  useLayoutEffect(() => {
    noteRef.current = note;
  }, [note]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `note` is read via ref on purpose (see above)
  useEffect(() => {
    if (!isOpen) return;
    setNoteDraft(noteRef.current ?? '');
    setNoteSaved(false);
    setTab('guide');
  }, [isOpen, exerciseName]);

  const handleSaveNote = useCallback(() => {
    if (!onSaveNote) return;
    onSaveNote(noteDraft.trim());
    setNoteSaved(true);
  }, [noteDraft, onSaveNote]);

  const handleQuickNote = useCallback((chip: string) => {
    setNoteSaved(false);
    setNoteDraft((prev) => (prev.trim() ? `${prev}, ${chip}` : chip));
  }, []);

  const lastStep = currentExerciseSteps.length - 1;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      // Step arrows apply to the guide only, and never while the user is typing
      // into the question box or the note.
      if (tab !== 'guide') return;
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      // RTL carousel: "הבא" sits on the LEFT and the spine advances right-to-left,
      // so ArrowLeft advances and ArrowRight goes back (WAI-ARIA RTL convention).
      if (e.key === 'ArrowLeft') setActiveStep((prev) => Math.min(prev + 1, lastStep));
      else if (e.key === 'ArrowRight') setActiveStep((prev) => Math.max(prev - 1, 0));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, lastStep, onClose, tab]);

  const TABS: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'guide', label: 'ביצוע', icon: <Sparkles size={15} strokeWidth={2.3} /> },
    { id: 'ask', label: 'שאלה', icon: <MessageCircleQuestion size={15} strokeWidth={2.3} /> },
    ...(onSaveNote
      ? [{ id: 'note' as TabId, label: 'פתק', icon: <NotebookPen size={15} strokeWidth={2.3} /> }]
      : []),
  ];

  // Tablist arrows resolve through the shared `arrowKeyTargetIndex` rule — the one
  // place that decides RTL steps ArrowLeft forward and ArrowRight back — so this
  // tablist steps identically to the app's other tablists (and wraps at both ends
  // like they do). Home/End stay local; the helper only owns the arrows.
  const handleTabKey = (e: React.KeyboardEvent) => {
    const i = Math.max(
      0,
      TABS.findIndex((t) => t.id === tab)
    );
    const arrowIndex = arrowKeyTargetIndex(e.key, isRTL, i, TABS.length);
    let next: number;
    if (arrowIndex !== null) next = arrowIndex;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    else return;
    e.preventDefault();
    const id = TABS[next]?.id;
    if (!id) return;
    setTab(id);
    tabRefs.current[id]?.focus();
  };

  if (!isOpen) return null;

  const currentStep = currentExerciseSteps[activeStep];

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-title"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--fs-bg)',
        zIndex: Z_INDEX.splash,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* ── Masthead ─────────────────────────────────────────────────────── */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '12px 16px',
          // This full-screen surface has no content visible beneath its masthead;
          // solid chrome preserves contrast and removes unnecessary backdrop work.
          background: 'var(--fs-bg)',
          borderBottom: '0.5px solid var(--color-separator)',
          flexShrink: 0,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <h2
            id="tutorial-title"
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 19,
              color: 'var(--fs-heading)',
              letterSpacing: '-0.01em',
              lineHeight: 1.2,
            }}
          >
            מאמן AI
          </h2>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              color: 'var(--fs-muted)',
              lineHeight: 1.3,
              marginTop: 2,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {hebrewName || exerciseName}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1"
          style={{
            width: 42,
            height: 42,
            minWidth: 42,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--fs-surface-2)',
            border: 'none',
            borderRadius: 'var(--radius-full)',
            color: 'var(--fs-ink)',
            cursor: 'pointer',
            flexShrink: 0,
          }}
          aria-label="סגירת המאמן"
        >
          <CloseIcon size={18} strokeWidth={2.25} />
        </button>
      </header>

      {/* ── Tabs ─────────────────────────────────────────────────────────── */}
      <div
        role="tablist"
        aria-label="מדורי המאמן"
        onKeyDown={handleTabKey}
        style={{
          display: 'flex',
          gap: 4,
          margin: '12px 16px 0',
          padding: 4,
          background: 'var(--fs-surface-2)',
          borderRadius: 'var(--radius-full)',
          flexShrink: 0,
        }}
      >
        {TABS.map((t) => {
          const active = t.id === tab;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`coach-tab-${t.id}`}
              aria-selected={active}
              aria-controls={`coach-panel-${t.id}`}
              tabIndex={active ? 0 : -1}
              ref={(el) => {
                tabRefs.current[t.id] = el;
              }}
              onClick={() => setTab(t.id)}
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                minHeight: 40,
                borderRadius: 'var(--radius-full)',
                border: 'none',
                background: active ? 'var(--fs-surface)' : 'transparent',
                color: active ? 'var(--fs-heading)' : 'var(--fs-muted)',
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
                transition: 'background 160ms ease, color 160ms ease',
              }}
            >
              <span style={{ color: active ? 'var(--fs-accent-2)' : 'var(--fs-muted)' }}>
                {t.icon}
              </span>
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ── Panels ───────────────────────────────────────────────────────── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px 16px 24px', minHeight: 0 }}>
        {/* ---------------------------------------------------------- GUIDE */}
        {tab === 'guide' && (
          <div
            role="tabpanel"
            id="coach-panel-guide"
            aria-labelledby="coach-tab-guide"
            style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
          >
            {/* The program's own coaching cue for this movement. */}
            {customNotes && (
              <div style={accentCard}>
                <SectionTitle>הנחיית התוכנית</SectionTitle>
                <p
                  /* Program cues arrive in either language; let the first strong
                     character pick the direction so an English line isn't
                     reordered by the RTL panel around it. */
                  dir="auto"
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 15,
                    color: 'var(--fs-ink)',
                    lineHeight: 1.6,
                    margin: 0,
                  }}
                >
                  {customNotes}
                </p>
              </div>
            )}

            {visibleDemoImages.length > 0 && (
              <div>
                <SectionTitle>הדגמת התרגיל</SectionTitle>
                <div style={{ display: 'flex', gap: 10 }}>
                  {visibleDemoImages.map(({ src, i }) => (
                    <div
                      key={src}
                      style={{
                        flex: 1,
                        border: '1px solid var(--fs-steel)',
                        background: 'var(--fs-surface)',
                        borderRadius: 'var(--radius-lg)',
                        overflow: 'hidden',
                      }}
                    >
                      <img
                        src={src}
                        alt={i === 0 ? `${hebrewName} — תנוחת התחלה` : `${hebrewName} — תנוחת סיום`}
                        loading="lazy"
                        onError={() => setFailedImgs((prev) => new Set(prev).add(i))}
                        style={{
                          display: 'block',
                          width: '100%',
                          aspectRatio: '850 / 567',
                          objectFit: 'cover',
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(hasMuscleData || equipmentLabel || classificationFacts.length > 0) && (
              <div style={card}>
                {hasMuscleData && (
                  <>
                    <SectionTitle>שרירים בעבודה</SectionTitle>
                    <MuscleMap
                      primary={primaryMuscle ? [primaryMuscle] : []}
                      secondary={secondaryMuscles ?? []}
                    />
                  </>
                )}
                {equipmentLabel && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      marginTop: hasMuscleData ? 16 : 0,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 14,
                        color: 'var(--fs-muted)',
                      }}
                    >
                      ציוד
                    </span>
                    <span
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 600,
                        fontSize: 13,
                        color: 'var(--fs-accent-2)',
                        background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))',
                        border: '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)',
                        borderRadius: 'var(--radius-full)',
                        padding: '4px 12px',
                      }}
                    >
                      {equipmentLabel}
                    </span>
                  </div>
                )}

                {classificationFacts.length > 0 && (
                  <dl
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '4px 16px',
                      margin: `${hasMuscleData || equipmentLabel ? 14 : 0}px 0 0`,
                    }}
                  >
                    {classificationFacts.map((fact) => (
                      <div
                        key={fact.label}
                        style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                      >
                        <dt
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 13,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          {fact.label}
                        </dt>
                        <dd
                          style={{
                            margin: 0,
                            fontFamily: 'var(--font-body)',
                            fontSize: 13,
                            fontWeight: 600,
                            color: 'var(--fs-ink)',
                          }}
                        >
                          {fact.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )}

            {/* Persistent live region — announces each step on navigation. The
                visible step content remounts per step (keyed by activeStep) so it
                wouldn't announce on its own; this stable node updates instead. */}
            <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
              {currentStep
                ? `שלב ${activeStep + 1} מתוך ${currentExerciseSteps.length}${
                    currentStep.title ? `: ${currentStep.title}` : ''
                  }. ${currentStep.description}`
                : ''}
            </p>

            {currentStep && (
              <div>
                <SectionTitle>שלבי הביצוע</SectionTitle>

                {/* Segmented step spine — the ONE place the step count is stated. */}
                <div style={{ display: 'flex', gap: 4, marginBottom: 14 }} aria-hidden>
                  {currentExerciseSteps.map((s, index) => (
                    <div
                      key={`${s.title}-${s.description.slice(0, 12)}`}
                      style={{
                        flex: 1,
                        height: 4,
                        borderRadius: 'var(--radius-full)',
                        background:
                          index <= activeStep
                            ? 'var(--fs-accent)'
                            : 'color-mix(in srgb, var(--fs-steel) 70%, transparent)',
                        transition: 'background 260ms ease',
                      }}
                    />
                  ))}
                </div>

                <m.div
                  key={activeStep}
                  /* y-only: never start content at opacity 0 — a stalled animation
                     would leave the step invisible. */
                  initial={{ y: 8 }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.18 }}
                  style={card}
                >
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
                    <span
                      className="tabular-nums"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 700,
                        fontSize: 30,
                        color: 'var(--fs-accent-2)',
                        lineHeight: 1,
                        direction: 'ltr',
                        flexShrink: 0,
                      }}
                    >
                      {String(activeStep + 1).padStart(2, '0')}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      {currentStep.title && (
                        <h4
                          style={{
                            fontFamily: 'var(--font-display)',
                            fontWeight: 600,
                            fontSize: 18,
                            color: 'var(--fs-heading)',
                            letterSpacing: '-0.01em',
                            margin: '0 0 6px',
                          }}
                        >
                          {currentStep.title}
                        </h4>
                      )}
                      <p
                        dir="auto"
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 15,
                          color: 'var(--fs-ink)',
                          lineHeight: 1.6,
                          margin: 0,
                        }}
                      >
                        {currentStep.description}
                      </p>
                    </div>
                  </div>

                  {currentStep.tip && (
                    <div style={{ ...accentCard, marginTop: 14 }}>
                      <p
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: 13,
                          fontWeight: 600,
                          color: 'var(--fs-accent-2)',
                          margin: '0 0 4px',
                        }}
                      >
                        טיפ
                      </p>
                      <p
                        dir="auto"
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 14,
                          color: 'var(--fs-ink)',
                          lineHeight: 1.55,
                          margin: 0,
                        }}
                      >
                        {currentStep.tip}
                      </p>
                    </div>
                  )}
                </m.div>

                {/* Step navigation — sits directly under the step it moves. */}
                {currentExerciseSteps.length > 1 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12 }}>
                    {/* Quiet, borderless — not an outlined twin of the filled
                        button beside it. One action leads; going back is an
                        affordance, so it carries no chrome of its own. */}
                    <button
                      type="button"
                      onClick={() => setActiveStep((p) => Math.max(p - 1, 0))}
                      disabled={activeStep === 0}
                      className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-[0.98]"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 4,
                        minHeight: 44,
                        flex: 1,
                        background: 'transparent',
                        color: 'var(--fs-muted)',
                        border: 'none',
                        borderRadius: 'var(--radius-md)',
                        cursor: activeStep === 0 ? 'not-allowed' : 'pointer',
                        opacity: activeStep === 0 ? 0.4 : 1,
                        fontFamily: 'var(--font-display)',
                        fontWeight: 600,
                        fontSize: 14,
                      }}
                    >
                      <ChevronRight size={16} strokeWidth={2.5} />
                      הקודם
                    </button>
                    <span
                      className="tabular-nums"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 13,
                        color: 'var(--fs-muted)',
                        direction: 'ltr',
                        flexShrink: 0,
                        minWidth: 44,
                        textAlign: 'center',
                      }}
                    >
                      {activeStep + 1}/{currentExerciseSteps.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveStep((p) => Math.min(p + 1, lastStep))}
                      disabled={activeStep === lastStep}
                      className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-[0.98]"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 4,
                        minHeight: 44,
                        flex: 1,
                        background: 'var(--fs-accent)',
                        color: 'var(--color-ink-on-accent)',
                        border: 'none',
                        borderRadius: 'var(--radius-md)',
                        cursor: activeStep === lastStep ? 'not-allowed' : 'pointer',
                        opacity: activeStep === lastStep ? 0.45 : 1,
                        fontFamily: 'var(--font-display)',
                        fontWeight: 600,
                        fontSize: 14,
                      }}
                    >
                      הבא
                      <ChevronLeft size={16} strokeWidth={2.5} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ------------------------------------------------------------- ASK */}
        {tab === 'ask' && (
          <AskPanelAuthBoundary>
            <ExerciseAskPanel
              key={exerciseName}
              exerciseName={exerciseName}
              equipment={equipment}
              turns={qaTurns}
              setTurns={setQaTurns}
              onClose={onClose}
            />
          </AskPanelAuthBoundary>
        )}

        {/* ------------------------------------------------------------ NOTE */}
        {tab === 'note' && onSaveNote && (
          <div role="tabpanel" id="coach-panel-note" aria-labelledby="coach-tab-note">
            <label
              htmlFor="exercise-note"
              style={{
                display: 'block',
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: 14,
                color: 'var(--fs-ink)',
                marginBottom: 8,
              }}
            >
              פתק לסט הנוכחי
            </label>
            <textarea
              id="exercise-note"
              rows={4}
              value={noteDraft}
              onChange={(e) => {
                setNoteDraft(e.target.value);
                setNoteSaved(false);
              }}
              placeholder="מה כדאי לזכור מהסט הזה?"
              style={{ ...fieldStyle, resize: 'vertical', textAlign: 'start' }}
            />

            <div style={{ marginTop: 14 }}>
              <SectionTitle>הוספה מהירה</SectionTitle>
              <div
                style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
                role="group"
                aria-label="פתקים מהירים"
              >
                {QUICK_NOTES.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => handleQuickNote(chip)}
                    className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-[0.97]"
                    style={{
                      padding: '8px 14px',
                      minHeight: 36,
                      background: 'var(--fs-surface)',
                      border: '1px solid var(--fs-steel)',
                      borderRadius: 'var(--radius-full)',
                      color: 'var(--fs-ink)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleSaveNote}
              className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-[0.98]"
              style={{
                width: '100%',
                minHeight: 46,
                marginTop: 18,
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
                border: 'none',
                borderRadius: 'var(--radius-md)',
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: 15,
                cursor: 'pointer',
              }}
            >
              שמירת הפתק
            </button>
            <p
              role="status"
              aria-live="polite"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                color: 'var(--fs-accent-2)',
                textAlign: 'center',
                minHeight: 20,
                margin: '8px 0 0',
              }}
            >
              {noteSaved ? 'הפתק נשמר' : ''}
            </p>
          </div>
        )}
      </div>

      <div style={{ height: 'env(safe-area-inset-bottom, 8px)', flexShrink: 0 }} />
    </div>
  );
};

export default React.memo(ExerciseTutorial);
