// ============================================================================
// WeeklyDebriefCard — Opt-in AI weekly performance debrief card (Progress tab)
// ============================================================================
// Synthesizes the user's weekly volume, strength trends, recovery, and
// plateau/deload status into a concise Hebrew AI review cached per ISO week
// (`weekly_debrief_v1:${weekKey}`). Supports SSE streaming, Stop, Retry,
// Regenerate, useAiAvailability guest gate, aiConsent ('debrief'), and
// AiAnswerFooter reporting. Uses Fresh Steel / Obsidian / High Contrast tokens.

import { LogIn, RefreshCw, RotateCcw, Sparkles, Square, WifiOff } from 'lucide-react';
import { memo, useCallback, useEffect, useId, useMemo, useReducer, useRef } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { grantAiShareConsent, hasAiShareConsent } from '../../services/ai/aiConsent';
import {
  type CachedDebrief,
  clearCachedWeeklyDebrief,
  getCachedWeeklyDebrief,
  getIsoWeekKey,
  streamWeeklyDebrief,
} from '../../services/ai/debriefService';
import { humanizeAIError } from '../../services/ai/errorMessages';
import { useAiAvailability } from '../../services/ai/useAiAvailability';
import type { RecoveryLog } from '../../services/bodyStatsService';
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

export interface WeeklyDebriefCardProps {
  sessions: WorkoutSession[];
  recoveryLogs?: RecoveryLog[];
  trainingLoad?: TrainingLoadResult | null;
  /** Optional ISO week key override (defaults to current ISO week). */
  weekKey?: string;
  className?: string;
}

function WeeklyDebriefBody({ text, streaming = false }: { text: string; streaming?: boolean }) {
  const keyedLines = useMemo(() => {
    const seen = new Map<string, number>();
    const out: Array<{ line: string; key: string }> = [];
    for (const raw of text.split(/\r?\n/)) {
      const cleaned = stripMarkdownLine(raw);
      if (!cleaned) continue;
      const occ = (seen.get(cleaned) ?? 0) + 1;
      seen.set(cleaned, occ);
      out.push({ line: cleaned, key: `${cleaned.slice(0, 32)}#${occ}` });
    }
    return out;
  }, [text]);

  return (
    <div dir="auto" className="space-y-2 text-start">
      {keyedLines.map(({ line, key }, index) => {
        const isLast = index === keyedLines.length - 1;
        const isBullet = /^[-•*]\s+/.test(line);
        const content = isBullet ? line.replace(/^[-•*]\s+/, '') : line;
        return (
          <div key={key} className={isBullet ? 'flex items-start gap-2.5' : undefined}>
            {isBullet && <span aria-hidden="true" className="ai-debrief-bullet" />}
            <p className="ai-body-text flex-1">
              {content}
              {streaming && isLast && (
                <span
                  aria-hidden="true"
                  className="ai-stream-cursor animate-pulse motion-reduce:hidden"
                />
              )}
            </p>
          </div>
        );
      })}
    </div>
  );
}

export const WeeklyDebriefCard = memo(function WeeklyDebriefCard({
  sessions,
  recoveryLogs,
  trainingLoad,
  weekKey: weekKeyProp,
  className,
}: WeeklyDebriefCardProps) {
  const uid = useId();
  const availability = useAiAvailability();
  const { clearGuest } = useAuth();
  const activeWeekKey = useMemo(() => weekKeyProp ?? getIsoWeekKey(), [weekKeyProp]);

  const [state, dispatch] = useReducer(debriefReducer<CachedDebrief>, activeWeekKey, (key) =>
    createInitialDebriefState(getCachedWeeklyDebrief(key))
  );
  const { phase, result: debrief, streamedText, error } = state;

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const streamedRef = useRef('');
  const prevWeekKeyRef = useRef(activeWeekKey);

  useEffect(() => {
    if (prevWeekKeyRef.current === activeWeekKey) return;
    prevWeekKeyRef.current = activeWeekKey;
    abortRef.current?.abort();
    abortRef.current = null;
    streamedRef.current = '';
    dispatch({ type: 'RESET', cached: getCachedWeeklyDebrief(activeWeekKey) });
  }, [activeWeekKey]);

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
        clearCachedWeeklyDebrief(activeWeekKey);
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      streamedRef.current = '';
      dispatch({ type: 'START_STREAM' });

      try {
        const result = await streamWeeklyDebrief(
          sessions,
          (chunk) => {
            streamedRef.current += chunk;
            if (mountedRef.current && !controller.signal.aborted) {
              dispatch({ type: 'CHUNK', text: streamedRef.current });
            }
          },
          controller.signal,
          {
            recoveryLogs,
            trainingLoad,
            weekKey: activeWeekKey,
          }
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
        logger.ai.error('Weekly debrief failed', err);
        dispatch({ type: 'ERROR', message: humanizeAIError(err) });
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [activeWeekKey, availability.available, debrief, recoveryLogs, sessions, trainingLoad]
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
            סיכום שבועי חכם (AI)
          </h3>
        </div>

        {phase === 'done' && availability.available && (
          <button
            type="button"
            onClick={() => void runDebrief(true)}
            aria-label="יצירת סיכום שבועי מחדש"
            className="ai-btn-refresh focus-ring"
          >
            <RefreshCw size={13} aria-hidden="true" />
            רענון סיכום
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
                ? 'סיכום שבועי חכם ב-AI זמין בחשבון מחובר.'
                : 'אין חיבור לאינטרנט כרגע. התחברו לרשת כדי להפיק סיכום שבועי ב-AI.'}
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
            סיכום ממוקד של הנפח, מגמות הכוח, העייפות והמיקוד המומלץ לשבוע הקרוב.
          </p>
          <button type="button" onClick={handleStart} className="ai-btn-primary w-full focus-ring">
            <Sparkles size={15} aria-hidden="true" />
            סיכום שבועי חכם (AI)
          </button>
        </div>
      ) : phase === 'consent' ? (
        <div className="space-y-3">
          <p id={`${uid}-consent`} className="ai-body-consent">
            כדי להפיק סיכום שבועי, נתוני האימונים, הנפח, מדדי המוכנות והתאוששות השבועיים נשלחים
            לשירות AI חיצוני. השם והמייל שלכם לא נשלחים.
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
                  style={{ width: '72%' }}
                />
                <div
                  className="ai-skeleton-bar animate-pulse motion-reduce:animate-none"
                  style={{ width: '92%' }}
                />
                <div
                  className="ai-skeleton-bar animate-pulse motion-reduce:animate-none"
                  style={{ width: '84%' }}
                />
                <span className="sr-only">מאמן ה-AI מכין את הסיכום השבועי…</span>
              </output>
            ) : displayText ? (
              <WeeklyDebriefBody text={displayText} streaming={phase === 'streaming'} />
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
              surface="weekly_debrief"
              subject={activeWeekKey}
              question={debrief.prompt}
              answer={debrief.text}
            />
          )}
        </div>
      )}
    </section>
  );
});

export default WeeklyDebriefCard;
