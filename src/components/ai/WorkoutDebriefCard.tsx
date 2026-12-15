// ============================================================================
// WorkoutDebriefCard — Opt-in AI post-workout strength debrief card
// ============================================================================
// Replicates the proven RunAiReview opt-in + sessionStorage cache pattern for
// strength workouts, upgraded with real-time SSE streaming, Stop, Retry,
// Regenerate, useAiAvailability guest gate, aiConsent ('debrief' scope), and
// AiAnswerFooter reporting. Uses Fresh Steel / Obsidian / High Contrast tokens.

import { LogIn, RefreshCw, RotateCcw, Sparkles, Square, WifiOff } from 'lucide-react';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { grantAiShareConsent, hasAiShareConsent } from '../../services/ai/aiConsent';
import { AIError } from '../../services/ai/core';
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

export interface WorkoutDebriefCardProps {
  session: WorkoutSession;
  previousSession?: WorkoutSession | null;
  trainingLoad?: TrainingLoadResult | null;
  /** Optional PR exercise names achieved in this session. */
  prNames?: readonly string[];
  className?: string;
}

type DebriefPhase = 'idle' | 'consent' | 'streaming' | 'done' | 'error';

const SECTION_HEADINGS = ['מה עבד מעולה', 'נקודת תשומת לב', 'יעד לאימון הבא'] as const;

function stripMarkdownLine(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, '')
    .replace(/\*\*|__/g, '')
    .trim();
}

function isSectionHeading(line: string): boolean {
  const clean = stripMarkdownLine(line).replace(/[:：]+$/, '');
  return SECTION_HEADINGS.some((heading) => clean === heading);
}

function isAbortLike(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  if (err instanceof AIError && err.code === 'cancelled') return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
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
          isCaution: title.includes('תשומת לב'),
          lines: [],
        };
      } else {
        current.lines.push(cleaned.replace(/^[-•*]\s+/, ''));
      }
    }
    if (current.heading || current.lines.length > 0) groups.push(current);
    return groups;
  }, [text]);

  const cursor = (
    <span
      aria-hidden="true"
      className="inline-block align-middle ms-1 animate-pulse motion-reduce:hidden"
      style={{
        width: 2,
        height: 14,
        borderRadius: 1,
        background: 'var(--fs-accent)',
      }}
    />
  );

  const seenSections = new Map<string, number>();

  return (
    <div dir="auto" className="space-y-2.5" style={{ textAlign: 'start' }}>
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
          const rail = section.isCaution ? 'var(--atmo-strength-accent)' : 'var(--fs-accent)';
          const headingColor = section.isCaution
            ? 'var(--atmo-strength-text)'
            : 'var(--fs-accent-text)';
          const wash = section.isCaution
            ? 'color-mix(in srgb, var(--atmo-strength-accent) 8%, var(--fs-surface))'
            : 'color-mix(in srgb, var(--fs-accent) 7%, var(--fs-surface))';
          return (
            <div
              key={secKey}
              className="space-y-1"
              style={{
                padding: '10px 13px',
                borderRadius: 'var(--radius-lg)',
                background: wash,
                border: `1px solid color-mix(in srgb, ${rail} 32%, var(--color-border))`,
              }}
            >
              <h4
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 14,
                  fontWeight: 700,
                  color: headingColor,
                  margin: 0,
                }}
              >
                {section.heading}
                {streaming && isLastSection && section.lines.length === 0 && cursor}
              </h4>
              {section.lines.map((line, lIdx) => (
                <p
                  key={lineKey(line)}
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 14,
                    lineHeight: 1.6,
                    color: 'var(--fs-ink)',
                    margin: 0,
                  }}
                >
                  {line}
                  {streaming && isLastSection && lIdx === section.lines.length - 1 && cursor}
                </p>
              ))}
            </div>
          );
        }
        return (
          <div key={secKey} className="space-y-1.5">
            {section.lines.map((line, lIdx) => (
              <p
                key={lineKey(line)}
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                  lineHeight: 1.6,
                  color: 'var(--fs-ink)',
                  margin: 0,
                }}
              >
                {line}
                {streaming && isLastSection && lIdx === section.lines.length - 1 && cursor}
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

  const [phase, setPhase] = useState<DebriefPhase>(() =>
    getCachedWorkoutDebrief(session) ? 'done' : 'idle'
  );
  const [debrief, setDebrief] = useState<CachedDebrief | null>(() =>
    getCachedWorkoutDebrief(session)
  );
  const [streamedText, setStreamedText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const streamedRef = useRef('');

  // Reset when switching to a different workout session.
  const { id: sessionId, updatedAt: sessionUpdatedAt, endTime: sessionEndTime } = session;
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    const cached = getCachedWorkoutDebrief({
      id: sessionId,
      updatedAt: sessionUpdatedAt,
      endTime: sessionEndTime,
    });
    setDebrief(cached);
    setPhase(cached ? 'done' : 'idle');
    setStreamedText('');
    streamedRef.current = '';
    setError(null);
  }, [sessionEndTime, sessionId, sessionUpdatedAt]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const runDebrief = useCallback(
    async (regenerate = false) => {
      if (!availability.available) return;
      if (regenerate) {
        clearCachedWorkoutDebrief(session);
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      streamedRef.current = '';
      setStreamedText('');
      setError(null);
      setPhase('streaming');

      try {
        const result = await streamWorkoutDebrief(
          session,
          previousSession,
          trainingLoad,
          (chunk) => {
            streamedRef.current += chunk;
            if (mountedRef.current && !controller.signal.aborted) {
              setStreamedText(streamedRef.current);
            }
          },
          controller.signal,
          prNames ? { prNames } : undefined
        );
        if (!mountedRef.current || controller.signal.aborted) return;
        setDebrief(result);
        setPhase('done');
      } catch (err) {
        if (!mountedRef.current) return;
        if (isAbortLike(err, controller.signal)) {
          const partial = streamedRef.current.trim();
          if (partial) {
            setDebrief({
              text: partial,
              prompt: debrief?.prompt ?? '',
              createdAt: new Date().toISOString(),
            });
            setPhase('done');
          } else {
            setPhase(debrief ? 'done' : 'idle');
          }
          return;
        }
        logger.ai.error('Workout debrief failed', err);
        setError(humanizeAIError(err));
        setPhase('error');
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
      setPhase('consent');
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

  return (
    <section
      dir="rtl"
      aria-labelledby={`${uid}-title`}
      className={className}
      style={{
        background: 'var(--fs-surface)',
        borderRadius: 'var(--radius-asymmetric)',
        border: '1px solid var(--color-border)',
        boxShadow: 'var(--shadow-card)',
        padding: 16,
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles
            size={16}
            style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
            aria-hidden="true"
          />
          <h3
            id={`${uid}-title`}
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 16,
              fontWeight: 700,
              color: 'var(--fs-heading)',
              margin: 0,
              textAlign: 'start',
            }}
          >
            ניתוח האימון עם מאמן AI
          </h3>
        </div>

        {phase === 'done' && availability.available && (
          <button
            type="button"
            onClick={() => void runDebrief(true)}
            aria-label="יצירת ניתוח אימון מחדש"
            className="focus-ring inline-flex items-center gap-1.5 active:scale-[0.98] motion-reduce:active:scale-100"
            style={{
              minHeight: 44,
              paddingInline: 10,
              borderRadius: 'var(--radius-full)',
              background: 'transparent',
              border: '1px solid var(--color-border)',
              color: 'var(--fs-link)',
              fontFamily: 'var(--font-body)',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              flexShrink: 0,
            }}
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
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13.5,
                lineHeight: 1.55,
                color: 'var(--fs-muted)',
                margin: 0,
                textAlign: 'start',
              }}
            >
              {availability.reason === 'guest'
                ? 'ניתוח אימון אישי עם מאמן AI זמין בחשבון מחובר.'
                : 'אין חיבור לאינטרנט כרגע. התחברו לרשת כדי לקבל ניתוח AI לאימון.'}
            </p>
          </div>
          {availability.reason === 'guest' && (
            <button
              type="button"
              onClick={clearGuest}
              className="focus-ring inline-flex items-center justify-center gap-2 w-full active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                minHeight: 44,
                padding: '10px 16px',
                borderRadius: 'var(--radius-full)',
                background: 'var(--fs-surface-2)',
                color: 'var(--fs-ink)',
                border: '1px solid var(--color-border-strong)',
                fontFamily: 'var(--font-body)',
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <LogIn size={16} className="rtl:-scale-x-100" aria-hidden="true" />
              התחברות או הרשמה
            </button>
          )}
        </div>
      ) : phase === 'idle' ? (
        <div className="space-y-3">
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13.5,
              lineHeight: 1.55,
              color: 'var(--fs-muted)',
              margin: 0,
              textAlign: 'start',
            }}
          >
            קבלו פירוק קצר ומדויק: מה עבד מעולה, נקודת תשומת לב ויעד מספרי לאימון הבא.
          </p>
          <button
            type="button"
            onClick={handleStart}
            className="focus-ring inline-flex items-center justify-center gap-2 w-full active:scale-[0.98] motion-reduce:active:scale-100"
            style={{
              minHeight: 44,
              padding: '10px 16px',
              borderRadius: 'var(--radius-full)',
              background: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-text)',
              border: 'none',
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Sparkles size={15} aria-hidden="true" />
            ניתוח האימון עם מאמן AI
          </button>
        </div>
      ) : phase === 'consent' ? (
        <div className="space-y-3">
          <p
            id={`${uid}-consent`}
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13.5,
              lineHeight: 1.55,
              color: 'var(--fs-ink)',
              margin: 0,
              textAlign: 'start',
            }}
          >
            כדי להפיק ניתוח, נתוני האימון (תרגילים, סטים, נפח, RPE ומצב עומס) נשלחים לשירות AI
            חיצוני. השם והמייל שלכם לא נשלחים.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmConsent}
              aria-describedby={`${uid}-consent`}
              className="focus-ring flex-1 inline-flex items-center justify-center gap-2 active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                minHeight: 44,
                padding: '10px 14px',
                borderRadius: 'var(--radius-full)',
                background: 'var(--btn-primary-bg)',
                color: 'var(--btn-primary-text)',
                border: 'none',
                fontFamily: 'var(--font-body)',
                fontSize: 14,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              אישור ושליחה
            </button>
            <button
              type="button"
              onClick={() => setPhase('idle')}
              className="focus-ring inline-flex items-center justify-center active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                minHeight: 44,
                paddingInline: 16,
                borderRadius: 'var(--radius-full)',
                background: 'transparent',
                color: 'var(--fs-muted)',
                border: '1px solid var(--color-border)',
                fontFamily: 'var(--font-body)',
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              ביטול
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div aria-live="polite" aria-busy={phase === 'streaming'}>
            {phase === 'streaming' && !displayText ? (
              <div className="space-y-2 py-1" role="status">
                <div
                  className="animate-pulse motion-reduce:animate-none"
                  style={{
                    height: 12,
                    width: '62%',
                    borderRadius: 'var(--radius-full)',
                    background: 'var(--fs-surface-2)',
                  }}
                />
                <div
                  className="animate-pulse motion-reduce:animate-none"
                  style={{
                    height: 12,
                    width: '90%',
                    borderRadius: 'var(--radius-full)',
                    background: 'var(--fs-surface-2)',
                  }}
                />
                <div
                  className="animate-pulse motion-reduce:animate-none"
                  style={{
                    height: 12,
                    width: '78%',
                    borderRadius: 'var(--radius-full)',
                    background: 'var(--fs-surface-2)',
                  }}
                />
                <p className="sr-only">מאמן ה-AI מנתח את האימון…</p>
              </div>
            ) : displayText ? (
              <DebriefFormattedBody text={displayText} streaming={phase === 'streaming'} />
            ) : null}
          </div>

          {phase === 'streaming' && (
            <button
              type="button"
              onClick={handleStop}
              className="focus-ring inline-flex items-center justify-center gap-1.5 w-full active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                minHeight: 44,
                padding: '8px 14px',
                borderRadius: 'var(--radius-full)',
                background: 'var(--color-error-muted)',
                color: 'var(--color-error-fg)',
                border: '1px solid var(--color-error)',
                fontFamily: 'var(--font-body)',
                fontSize: 13.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Square size={13} aria-hidden="true" />
              עצירה
            </button>
          )}

          {phase === 'error' && error && (
            <div className="space-y-2.5">
              <p
                role="alert"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13.5,
                  color: 'var(--color-error-fg)',
                  margin: 0,
                  textAlign: 'start',
                }}
              >
                {error}
              </p>
              <button
                type="button"
                onClick={() => void runDebrief(false)}
                className="focus-ring inline-flex items-center justify-center gap-1.5 w-full active:scale-[0.98] motion-reduce:active:scale-100"
                style={{
                  minHeight: 44,
                  padding: '10px 14px',
                  borderRadius: 'var(--radius-full)',
                  background: 'var(--fs-surface-2)',
                  color: 'var(--fs-ink)',
                  border: '1px solid var(--color-border-strong)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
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
