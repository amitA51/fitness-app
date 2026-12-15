// ============================================================================
// WorkoutDebriefCard — Opt-in AI post-workout strength debrief card
// ============================================================================
// Replicates the proven RunAiReview opt-in + sessionStorage cache pattern for
// strength workouts, upgraded with real-time SSE streaming, Stop, Retry,
// Regenerate, useAiAvailability guest gate, aiConsent ('debrief' scope), and
// AiAnswerFooter reporting. Uses Fresh Steel / Obsidian / High Contrast tokens.

import { LogIn, RefreshCw, RotateCcw, Sparkles, Square, WifiOff } from 'lucide-react';
import { memo, useCallback, useEffect, useId, useMemo, useReducer, useRef } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { grantAiShareConsent, hasAiShareConsent } from '../../services/ai/aiConsent';
import {
  type CachedDebrief,
  clearCachedWorkoutDebrief,
  getCachedWorkoutDebrief,
  streamWorkoutDebrief,
} from '../../services/ai/debriefService';
import { humanizeAIError } from '../../services/ai/errorMessages';
import { useAiAvailability } from '../../services/ai/useAiAvailability';
import type { TrainingLoadResult } from '../../services/trainingLoadService';
import type { WorkoutSession } from '../../types';
import { logger } from '../../utils/logger';
import { AiAnswerFooter } from './AiAnswerFooter';
import {
  createInitialDebriefState,
  debriefReducer,
  isAbortLike,
  stripMarkdownLine,
} from './debriefShared';
import './ai-components.css';

export interface WorkoutDebriefCardProps {
  session: WorkoutSession;
  previousSession?: WorkoutSession | null;
  trainingLoad?: TrainingLoadResult | null;
  /** Optional PR exercise names achieved in this session. */
  prNames?: readonly string[];
  className?: string;
}

const CAUTION_HEADING = 'נקודת תשומת לב';
const SECTION_HEADING_SET = new Set<string>(['מה עבד מעולה', CAUTION_HEADING, 'יעד לאימון הבא']);

function isSectionHeading(line: string): boolean {
  const clean = stripMarkdownLine(line).replace(/[:：]+$/, '');
  return SECTION_HEADING_SET.has(clean);
}

function DebriefFormattedBody({
  text,
  streaming = false,
}: {
  text: string;
  streaming?: boolean;
}) {
  const sections = useMemo(() => {
    const groups: Array<{ heading?: string; isCaution?: boolean; lines: string[] }> = [];
    let current: { heading?: string; isCaution?: boolean; lines: string[] } = { lines: [] };

    for (const raw of text.split(/\r?\n/)) {
      const cleaned = stripMarkdownLine(raw);
      if (!cleaned) continue;
      if (isSectionHeading(cleaned)) {
        if (current.heading || current.lines.length > 0) groups.push(current);
        const title = cleaned.replace(/[:：]+$/, '');
        current = {
          heading: title,
          isCaution: title === CAUTION_HEADING,
          lines: [],
        };
      } else {
        current.lines.push(cleaned.replace(/^[-•*]\s+/, ''));
      }
    }
    if (current.heading || current.lines.length > 0) groups.push(current);
    return groups;
  }, [text]);

  const seenSections = new Map<string, number>();

  return (
    <div dir="auto" className="space-y-2.5 text-start">
      {sections.map((section, sIdx) => {
        const isLastSection = sIdx === sections.length - 1;
        const secBase = section.heading || section.lines[0]?.slice(0, 28) || 'body';
        const secOcc = (seenSections.get(secBase) ?? 0) + 1;
        seenSections.set(secBase, secOcc);
        const secKey = `${secBase}#${secOcc}`;
        const seenLines = new Map<string, number>();
        const lineKey = (line: string) => {
          const base = line.slice(0, 32);
          const occ = (seenLines.get(base) ?? 0) + 1;
          seenLines.set(base, occ);
          return `${base}#${occ}`;
        };
        if (section.heading) {
          return (
            <div
              key={secKey}
              className={
                section.isCaution
                  ? 'ai-takeaway-card ai-takeaway-card--caution space-y-1'
                  : 'ai-takeaway-card space-y-1'
              }
            >
              <h4 className="ai-takeaway-card__title">
                {section.heading}
                {streaming && isLastSection && section.lines.length === 0 && (
                  <span
                    aria-hidden="true"
                    className="ai-stream-cursor animate-pulse motion-reduce:hidden"
                  />
                )}
              </h4>
              {section.lines.map((line, lIdx) => (
                <p key={lineKey(line)} className="ai-body-text">
                  {line}
                  {streaming && isLastSection && lIdx === section.lines.length - 1 && (
                    <span
                      aria-hidden="true"
                      className="ai-stream-cursor animate-pulse motion-reduce:hidden"
                    />
                  )}
                </p>
              ))}
            </div>
          );
        }
        return (
          <div key={secKey} className="space-y-1.5">
            {section.lines.map((line, lIdx) => (
              <p key={lineKey(line)} className="ai-body-text">
                {line}
                {streaming && isLastSection && lIdx === section.lines.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="ai-stream-cursor animate-pulse motion-reduce:hidden"
                  />
                )}
              </p>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export const WorkoutDebriefCard = memo(function WorkoutDebriefCard({
  session,
  previousSession,
  trainingLoad,
  prNames,
  className,
}: WorkoutDebriefCardProps) {
  const uid = useId();
  const availability = useAiAvailability();
  const { clearGuest } = useAuth();

  const [state, dispatch] = useReducer(debriefReducer<CachedDebrief>, session, (s) =>
    createInitialDebriefState(getCachedWorkoutDebrief(s))
  );
  const { phase, result: debrief, streamedText, error } = state;

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const streamedRef = useRef('');

  // Reset when switching to a different workout session.
  const { id: sessionId, updatedAt: sessionUpdatedAt, endTime: sessionEndTime } = session;
  const sessionKey = `${sessionId}:${sessionUpdatedAt ?? ''}:${sessionEndTime ?? ''}`;
  const prevSessionKeyRef = useRef(sessionKey);

  useEffect(() => {
    if (prevSessionKeyRef.current === sessionKey) return;
    prevSessionKeyRef.current = sessionKey;
    abortRef.current?.abort();
    abortRef.current = null;
    streamedRef.current = '';
    const cached = getCachedWorkoutDebrief({
      id: sessionId,
      updatedAt: sessionUpdatedAt,
      endTime: sessionEndTime,
    });
    dispatch({ type: 'RESET', cached });
  }, [sessionEndTime, sessionId, sessionKey, sessionUpdatedAt]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const runDebrief = useCallback(
    async (regenerate = false) => {
      if (!availability.available || !mountedRef.current) return;
      if (regenerate) {
        clearCachedWorkoutDebrief(session);
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      streamedRef.current = '';
      dispatch({ type: 'START_STREAM' });

      try {
        const result = await streamWorkoutDebrief(
          session,
          previousSession,
          trainingLoad,
          (chunk) => {
            streamedRef.current += chunk;
            if (mountedRef.current && !controller.signal.aborted) {
              dispatch({ type: 'CHUNK', text: streamedRef.current });
            }
          },
          controller.signal,
          prNames ? { prNames } : undefined
        );
        if (mountedRef.current && !controller.signal.aborted) {
          dispatch({ type: 'DONE', result });
        }
      } catch (err) {
        if (!mountedRef.current) return;
        if (isAbortLike(err, controller.signal)) {
          const partial = streamedRef.current.trim();
          if (partial) {
            dispatch({
              type: 'DONE',
              result: {
                text: partial,
                prompt: debrief?.prompt ?? '',
                createdAt: new Date().toISOString(),
              },
            });
          } else {
            dispatch({ type: 'SET_PHASE', phase: debrief ? 'done' : 'idle' });
          }
          return;
        }
        logger.ai.error('Workout debrief failed', err);
        dispatch({ type: 'ERROR', message: humanizeAIError(err) });
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [availability.available, debrief, prNames, previousSession, session, trainingLoad]
  );

  const handleStart = useCallback(() => {
    if (!availability.available) return;
    if (hasAiShareConsent('debrief')) {
      void runDebrief(false);
    } else {
      dispatch({ type: 'SET_PHASE', phase: 'consent' });
    }
  }, [availability.available, runDebrief]);

  const handleConfirmConsent = useCallback(() => {
    grantAiShareConsent('debrief');
    void runDebrief(false);
  }, [runDebrief]);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  if (availability.reason === 'unconfigured') {
    return null;
  }

  const displayText = phase === 'streaming' ? streamedText : (debrief?.text ?? '');
  const sectionClass = className ? `ai-card--debrief ${className}` : 'ai-card--debrief';

  return (
    <section dir="rtl" aria-labelledby={`${uid}-title`} className={sectionClass}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles
            size={16}
            style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
            aria-hidden="true"
          />
          <h3 id={`${uid}-title`} className="ai-heading-sm">
            ניתוח האימון עם מאמן AI
          </h3>
        </div>

        {phase === 'done' && availability.available && (
          <button
            type="button"
            onClick={() => void runDebrief(true)}
            aria-label="יצירת ניתוח אימון מחדש"
            className="ai-btn-refresh focus-ring"
          >
            <RefreshCw size={13} aria-hidden="true" />
            ניתוח מחדש
          </button>
        )}
      </div>

      {/* Guest / Offline gate */}
      {!availability.available ? (
        <div className="space-y-3">
          <div className="flex items-start gap-2">
            {availability.reason === 'offline' && (
              <WifiOff
                size={15}
                aria-hidden="true"
                style={{ color: 'var(--fs-muted)', marginTop: 2, flexShrink: 0 }}
              />
            )}
            <p className="ai-body-muted">
              {availability.reason === 'guest'
                ? 'ניתוח אימון אישי עם מאמן AI זמין בחשבון מחובר.'
                : 'אין חיבור לאינטרנט כרגע. התחברו לרשת כדי לקבל ניתוח AI לאימון.'}
            </p>
          </div>
          {availability.reason === 'guest' && (
            <button
              type="button"
              onClick={clearGuest}
              className="ai-btn-secondary w-full focus-ring"
            >
              <LogIn size={16} className="rtl:-scale-x-100" aria-hidden="true" />
              התחברות או הרשמה
            </button>
          )}
        </div>
      ) : phase === 'idle' ? (
        <div className="space-y-3">
          <p className="ai-body-muted">
            קבלו פירוק קצר ומדויק: מה עבד מעולה, נקודת תשומת לב ויעד מספרי לאימון הבא.
          </p>
          <button type="button" onClick={handleStart} className="ai-btn-primary w-full focus-ring">
            <Sparkles size={15} aria-hidden="true" />
            ניתוח האימון עם מאמן AI
          </button>
        </div>
      ) : phase === 'consent' ? (
        <div className="space-y-3">
          <p id={`${uid}-consent`} className="ai-body-consent">
            כדי להפיק ניתוח, נתוני האימון (תרגילים, סטים, נפח, RPE ומצב עומס) נשלחים לשירות AI
            חיצוני. השם והמייל שלכם לא נשלחים.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmConsent}
              aria-describedby={`${uid}-consent`}
              className="ai-btn-primary flex-1 focus-ring"
            >
              אישור ושליחה
            </button>
            <button
              type="button"
              onClick={() => dispatch({ type: 'SET_PHASE', phase: 'idle' })}
              className="ai-btn-ghost focus-ring"
            >
              ביטול
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div aria-live="polite" aria-busy={phase === 'streaming'}>
            {phase === 'streaming' && !displayText ? (
              <output className="block space-y-2 py-1">
                <div
                  className="ai-skeleton-bar animate-pulse motion-reduce:animate-none"
                  style={{ width: '62%' }}
                />
                <div
                  className="ai-skeleton-bar animate-pulse motion-reduce:animate-none"
                  style={{ width: '90%' }}
                />
                <div
                  className="ai-skeleton-bar animate-pulse motion-reduce:animate-none"
                  style={{ width: '78%' }}
                />
                <span className="sr-only">מאמן ה-AI מנתח את האימון…</span>
              </output>
            ) : displayText ? (
              <DebriefFormattedBody text={displayText} streaming={phase === 'streaming'} />
            ) : null}
          </div>

          {phase === 'streaming' && (
            <button type="button" onClick={handleStop} className="ai-btn-stop w-full focus-ring">
              <Square size={13} aria-hidden="true" />
              עצירה
            </button>
          )}

          {phase === 'error' && error && (
            <div className="space-y-2.5">
              <p role="alert" className="ai-error-text">
                {error}
              </p>
              <button
                type="button"
                onClick={() => void runDebrief(false)}
                className="ai-btn-secondary w-full focus-ring"
              >
                <RotateCcw size={15} aria-hidden="true" />
                נסו שוב
              </button>
            </div>
          )}

          {phase === 'done' && debrief && (
            <AiAnswerFooter
              key={debrief.text}
              surface="workout_debrief"
              subject={session.id}
              question={debrief.prompt}
              answer={debrief.text}
            />
          )}
        </div>
      )}
    </section>
  );
});

export default WorkoutDebriefCard;
