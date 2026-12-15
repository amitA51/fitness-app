// ============================================================================
// PlateauActionSheet — Deterministic plateau/deload diagnostics + streaming AI
// intervention + 1-tap automated deload template prescription (-30% sets / -15% load)
// ============================================================================
// Uses the canonical <Sheet> primitive, Fresh Steel / Obsidian / High Contrast
// tokens, useAiAvailability guest/offline gate, aiConsent ('debrief' scope),
// AbortController Stop/Cancel, Retry, Regenerate, and AiAnswerFooter.

import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Loader2,
  LogIn,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  TrendingDown,
  WifiOff,
} from 'lucide-react';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { grantAiShareConsent, hasAiShareConsent } from '../../services/ai/aiConsent';
import { AIError } from '../../services/ai/core';
import { humanizeAIError } from '../../services/ai/errorMessages';
import {
  type PlateauAdviceResult,
  buildDeloadTemplateInput,
  createDeloadTemplateFromRecent,
  findStalledExerciseForAlert,
  streamPlateauAdvice,
} from '../../services/ai/plateauAnalyzer';
import { useAiAvailability } from '../../services/ai/useAiAvailability';
import type { PlateauAlert } from '../../services/intelligence/plateauDetector';
import type { TrainingLoadResult } from '../../services/trainingLoadService';
import type { WorkoutSession, WorkoutTemplate } from '../../types';
import { logger } from '../../utils/logger';
import { showToast } from '../ui/GlobalToast';
import { Sheet } from '../ui/Sheet';
import { AiAnswerFooter } from './AiAnswerFooter';

export interface PlateauActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  alert: PlateauAlert | null;
  sessions: WorkoutSession[];
  trainingLoad: TrainingLoadResult;
  /** Optional callback fired after a deload template is created & persisted. */
  onDeloadTemplateSaved?: (template: WorkoutTemplate) => void;
}

type AdvicePhase = 'idle' | 'consent' | 'streaming' | 'done' | 'error';

const PLAN_HEADINGS = [
  'ניתוח גורם סביר',
  'למה מומלץ דלואד עכשיו',
  'תוכנית פעולה לשבועיים הקרובים',
] as const;

function stripMarkdownLine(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, '')
    .replace(/\*\*|__/g, '')
    .trim();
}

function isPlanHeading(line: string): boolean {
  const clean = stripMarkdownLine(line).replace(/[:：]+$/, '');
  return PLAN_HEADINGS.some((heading) => clean === heading);
}

function isAbortLike(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  if (err instanceof AIError && err.code === 'cancelled') return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
}

function AdviceFormattedBody({
  text,
  streaming = false,
}: {
  text: string;
  streaming?: boolean;
}) {
  const sections = useMemo(() => {
    const groups: Array<{ heading?: string; lines: string[] }> = [];
    let current: { heading?: string; lines: string[] } = { lines: [] };
    for (const raw of text.split(/\r?\n/)) {
      const cleaned = stripMarkdownLine(raw);
      if (!cleaned) continue;
      if (isPlanHeading(cleaned)) {
        if (current.heading || current.lines.length > 0) groups.push(current);
        current = { heading: cleaned.replace(/[:：]+$/, ''), lines: [] };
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
          return (
            <div
              key={secKey}
              className="space-y-1"
              style={{
                padding: '10px 13px',
                borderRadius: 'var(--radius-lg)',
                background: 'color-mix(in srgb, var(--fs-accent) 7%, var(--fs-surface))',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, var(--color-border))',
              }}
            >
              <h4
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 14,
                  fontWeight: 700,
                  color: 'var(--fs-accent-text)',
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

export const PlateauActionSheet = memo(function PlateauActionSheet({
  isOpen,
  onClose,
  alert,
  sessions,
  trainingLoad,
  onDeloadTemplateSaved,
}: PlateauActionSheetProps) {
  const uid = useId();
  const navigate = useNavigate();
  const availability = useAiAvailability();
  const { clearGuest } = useAuth();

  const [phase, setPhase] = useState<AdvicePhase>('idle');
  const [advice, setAdvice] = useState<PlateauAdviceResult | null>(null);
  const [streamedText, setStreamedText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [savingDeload, setSavingDeload] = useState(false);
  const [savedTemplate, setSavedTemplate] = useState<WorkoutTemplate | null>(null);
  const [deloadError, setDeloadError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const streamedRef = useRef('');

  const stalledExercise = useMemo(
    () => (alert ? findStalledExerciseForAlert(alert, sessions, trainingLoad) : null),
    [alert, sessions, trainingLoad]
  );

  const deloadRecommended = Boolean(
    alert &&
      (alert.kind === 'deload' ||
        trainingLoad.recommendation === 'deload' ||
        trainingLoad.recommendation === 'rest')
  );

  const deloadPreview = useMemo(
    () => (deloadRecommended ? buildDeloadTemplateInput(sessions) : null),
    [deloadRecommended, sessions]
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const runAdvice = useCallback(async () => {
    if (!alert || !availability.available) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    streamedRef.current = '';
    setStreamedText('');
    setError(null);
    setPhase('streaming');

    try {
      const result = await streamPlateauAdvice(
        alert,
        sessions,
        trainingLoad,
        (chunk) => {
          streamedRef.current += chunk;
          if (mountedRef.current && !controller.signal.aborted) {
            setStreamedText(streamedRef.current);
          }
        },
        controller.signal
      );
      if (!mountedRef.current || controller.signal.aborted) return;
      setAdvice(result);
      setPhase('done');
    } catch (err) {
      if (!mountedRef.current) return;
      if (isAbortLike(err, controller.signal)) {
        const partial = streamedRef.current.trim();
        if (partial) {
          setAdvice({ text: partial, prompt: advice?.prompt ?? '' });
          setPhase('done');
        } else {
          setPhase(advice ? 'done' : 'idle');
        }
        return;
      }
      logger.ai.error('Plateau AI intervention failed', err);
      setError(humanizeAIError(err));
      setPhase('error');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  }, [advice, alert, availability.available, sessions, trainingLoad]);

  // Keep latest callback and availability in refs so the open-transition effect
  // only re-fires when the sheet opens or switches to a different alert.
  const runAdviceRef = useRef(runAdvice);
  runAdviceRef.current = runAdvice;
  const availableRef = useRef(availability.available);
  availableRef.current = availability.available;

  // Reset & auto-start (only if consented) when sheet opens for an alert; abort on close.
  const alertKey = alert ? `${alert.kind}:${alert.exerciseName ?? ''}:${alert.title}` : '';
  useEffect(() => {
    if (!isOpen || !alertKey) {
      abortRef.current?.abort();
      abortRef.current = null;
      return;
    }

    setSavedTemplate(null);
    setDeloadError(null);
    setAdvice(null);
    setStreamedText('');
    streamedRef.current = '';
    setError(null);

    if (!availableRef.current) {
      setPhase('idle');
      return;
    }

    if (hasAiShareConsent('debrief')) {
      void runAdviceRef.current();
    } else {
      setPhase('consent');
    }
  }, [isOpen, alertKey]);

  const handleClose = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    onClose();
  }, [onClose]);

  const handleConfirmConsent = useCallback(() => {
    grantAiShareConsent('debrief');
    void runAdvice();
  }, [runAdvice]);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const handleSaveDeloadTemplate = useCallback(async () => {
    if (savingDeload || savedTemplate) return;
    setSavingDeload(true);
    setDeloadError(null);
    try {
      const created = await createDeloadTemplateFromRecent(sessions);
      if (!mountedRef.current) return;
      setSavedTemplate(created);
      onDeloadTemplateSaved?.(created);
      showToast('תבנית הדלואד נשמרה');
    } catch (err) {
      logger.workout.error('Failed to create deload template', err);
      if (mountedRef.current) {
        setDeloadError('לא הצלחנו לשמור את תבנית הדלואד. נסו שוב.');
      }
    } finally {
      if (mountedRef.current) {
        setSavingDeload(false);
      }
    }
  }, [onDeloadTemplateSaved, savedTemplate, savingDeload, sessions]);

  const sheetTitle = alert?.kind === 'deload' ? 'תוכנית דלואד והתאוששות' : 'שבירת פלאטו עם מאמן AI';

  const displayText = phase === 'streaming' ? streamedText : (advice?.text ?? '');

  const footer = deloadRecommended ? (
    <div dir="rtl" className="space-y-2">
      {deloadPreview && !savedTemplate && (
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            color: 'var(--fs-muted)',
            margin: 0,
            textAlign: 'center',
          }}
        >
          מהאימון האחרון: <span dir="ltr">-30%</span> סטים · <span dir="ltr">-15%</span> משקל (
          <span className="kinetic-number" dir="ltr">
            {deloadPreview.exercises.length}
          </span>{' '}
          תרגילים)
        </p>
      )}

      {deloadError && (
        <p
          role="alert"
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12.5,
            color: 'var(--color-error-fg)',
            margin: 0,
            textAlign: 'center',
          }}
        >
          {deloadError}
        </p>
      )}

      {savedTemplate ? (
        <div className="flex items-center gap-2">
          <div
            role="status"
            className="flex-1 inline-flex items-center justify-center gap-1.5"
            style={{
              minHeight: 48,
              paddingInline: 14,
              borderRadius: 'var(--radius-full)',
              background: 'var(--color-success-muted)',
              color: 'var(--color-success-fg)',
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              fontWeight: 700,
            }}
          >
            <Check size={16} aria-hidden="true" />
            תבנית הדלואד נשמרה
          </div>
          <button
            type="button"
            onClick={() => {
              handleClose();
              navigate(`/workout/${savedTemplate.id}`);
            }}
            className="focus-ring inline-flex items-center justify-center gap-1.5 active:scale-[0.98] motion-reduce:active:scale-100"
            style={{
              minHeight: 48,
              paddingInline: 16,
              borderRadius: 'var(--radius-full)',
              background: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-text)',
              border: 'none',
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Play size={15} aria-hidden="true" />
            התחלה
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={savingDeload || !deloadPreview}
          onClick={() => void handleSaveDeloadTemplate()}
          className="focus-ring inline-flex items-center justify-center gap-2 w-full active:scale-[0.98] motion-reduce:active:scale-100 disabled:opacity-45 disabled:cursor-not-allowed"
          style={{
            minHeight: 48,
            padding: '10px 18px',
            borderRadius: 'var(--radius-full)',
            background: 'var(--btn-primary-bg)',
            color: 'var(--btn-primary-text)',
            border: 'none',
            fontFamily: 'var(--font-body)',
            fontSize: 15,
            fontWeight: 700,
            cursor: savingDeload || !deloadPreview ? 'not-allowed' : 'pointer',
          }}
        >
          {savingDeload ? (
            <Loader2
              size={16}
              className="animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <BookmarkPlus size={16} aria-hidden="true" />
          )}
          שמירת תבנית דלואד
        </button>
      )}
    </div>
  ) : undefined;

  return (
    <Sheet
      isOpen={isOpen && Boolean(alert)}
      onClose={handleClose}
      title={sheetTitle}
      ariaLabel={sheetTitle}
      desktopSize="md"
      footer={footer}
    >
      {alert && (
        <div dir="rtl" className="space-y-4">
          {/* Deterministic Alert Summary & Metrics */}
          <div
            style={{
              background: 'var(--fs-surface-2)',
              borderRadius: 'var(--radius-lg)',
              padding: 14,
              border: '1px solid var(--color-border)',
              display: 'grid',
              gap: 10,
            }}
          >
            <div className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 'var(--radius-full)',
                  background:
                    alert.severity === 'high' ? 'var(--color-error-muted)' : 'var(--fs-surface)',
                  color:
                    alert.severity === 'high' ? 'var(--color-error-fg)' : 'var(--fs-accent-text)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {alert.kind === 'deload' ? <AlertTriangle size={17} /> : <TrendingDown size={17} />}
              </span>
              <div className="min-w-0 flex-1">
                <h3
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 16,
                    fontWeight: 700,
                    color: 'var(--fs-heading)',
                    margin: 0,
                    textAlign: 'start',
                  }}
                >
                  {alert.title}
                </h3>
                <p
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13.5,
                    lineHeight: 1.5,
                    color: 'var(--fs-muted)',
                    margin: '4px 0 0',
                    textAlign: 'start',
                  }}
                >
                  {alert.summary}
                </p>
              </div>
            </div>

            {/* 3-tile deterministic KPI strip */}
            {stalledExercise ? (
              <div className="grid grid-cols-3 gap-2">
                <div
                  style={{
                    background: 'var(--fs-surface)',
                    borderRadius: 'var(--radius-md)',
                    padding: '8px 10px',
                    textAlign: 'center',
                  }}
                >
                  <div
                    className="kinetic-number"
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 17,
                      fontWeight: 700,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {stalledExercise.latestE1RM}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    1RM נוכחי (ק״ג)
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--fs-surface)',
                    borderRadius: 'var(--radius-md)',
                    padding: '8px 10px',
                    textAlign: 'center',
                  }}
                >
                  <div
                    className="kinetic-number"
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 17,
                      fontWeight: 700,
                      color:
                        stalledExercise.e1rmChangePct < 0
                          ? 'var(--color-error-fg)'
                          : 'var(--fs-ink)',
                    }}
                  >
                    {stalledExercise.e1rmChangePct > 0 ? '+' : ''}
                    {stalledExercise.e1rmChangePct}%
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    שינוי ב-{stalledExercise.spanDays} ימים
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--fs-surface)',
                    borderRadius: 'var(--radius-md)',
                    padding: '8px 10px',
                    textAlign: 'center',
                  }}
                >
                  <div
                    className="kinetic-number"
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 17,
                      fontWeight: 700,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {stalledExercise.recentAvgRpe !== null
                      ? stalledExercise.recentAvgRpe.toFixed(1)
                      : stalledExercise.sessionCount}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    {stalledExercise.recentAvgRpe !== null ? 'RPE ממוצע' : 'אימונים'}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div
                  style={{
                    background: 'var(--fs-surface)',
                    borderRadius: 'var(--radius-md)',
                    padding: '8px 10px',
                    textAlign: 'center',
                  }}
                >
                  <div
                    className="kinetic-number"
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 17,
                      fontWeight: 700,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {trainingLoad.readinessScore}/100
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    מוכנות
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--fs-surface)',
                    borderRadius: 'var(--radius-md)',
                    padding: '8px 10px',
                    textAlign: 'center',
                  }}
                >
                  <div
                    className="kinetic-number"
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 17,
                      fontWeight: 700,
                      color:
                        trainingLoad.fatigueScore >= 55 ? 'var(--color-error-fg)' : 'var(--fs-ink)',
                    }}
                  >
                    {trainingLoad.fatigueScore}/100
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    עייפות
                  </div>
                </div>
                <div
                  style={{
                    background: 'var(--fs-surface)',
                    borderRadius: 'var(--radius-md)',
                    padding: '8px 10px',
                    textAlign: 'center',
                  }}
                >
                  <div
                    className="kinetic-number"
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 17,
                      fontWeight: 700,
                      color:
                        trainingLoad.acuteChronicRatio > 1.45
                          ? 'var(--color-error-fg)'
                          : 'var(--fs-ink)',
                    }}
                  >
                    {trainingLoad.acuteChronicRatio.toFixed(2)}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    יחס עומס (ACWR)
                  </div>
                </div>
              </div>
            )}

            {alert.reasons.length > 1 && (
              <ul
                style={{
                  margin: 0,
                  paddingInlineStart: 18,
                  display: 'grid',
                  gap: 4,
                  fontFamily: 'var(--font-body)',
                  fontSize: 12.5,
                  color: 'var(--fs-ink)',
                  textAlign: 'start',
                }}
              >
                {alert.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Streaming AI Intervention Panel */}
          <div
            style={{
              background: 'var(--fs-surface)',
              borderRadius: 'var(--radius-lg)',
              padding: 14,
              border: '1px solid var(--color-border)',
            }}
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles
                  size={15}
                  style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
                  aria-hidden="true"
                />
                <h4
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 15,
                    fontWeight: 700,
                    color: 'var(--fs-heading)',
                    margin: 0,
                    textAlign: 'start',
                  }}
                >
                  תוכנית התערבות ממאמן AI
                </h4>
              </div>
              {phase === 'done' && availability.available && (
                <button
                  type="button"
                  onClick={() => void runAdvice()}
                  aria-label="יצירת תוכנית מחדש"
                  className="focus-ring inline-flex items-center gap-1 active:scale-[0.98] motion-reduce:active:scale-100"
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
                      ? 'תוכנית התערבות מותאמת ב-AI זמינה בחשבון מחובר. הנתונים למעלה ושמירת תבנית הדלואד זמינים גם בלי.'
                      : 'אין חיבור לאינטרנט כרגע. אפשר לשמור את תבנית הדלואד המקומית למטה ולהפיק ניתוח AI כשהחיבור יחזור.'}
                  </p>
                </div>
                {availability.reason === 'guest' && (
                  <button
                    type="button"
                    onClick={clearGuest}
                    className="focus-ring inline-flex items-center justify-center gap-2 w-full active:scale-[0.98] motion-reduce:active:scale-100"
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
                    <LogIn size={16} className="rtl:-scale-x-100" aria-hidden="true" />
                    התחברות או הרשמה
                  </button>
                )}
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
                  כדי לבנות תוכנית פעולה, מדדי העומס, היסטוריית התרגיל וציוני ההתאוששות נשלחים
                  לשירות AI חיצוני. השם והמייל שלכם לא נשלחים.
                </p>
                <button
                  type="button"
                  onClick={handleConfirmConsent}
                  aria-describedby={`${uid}-consent`}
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
                  אישור והפקת תוכנית
                </button>
              </div>
            ) : phase === 'idle' ? (
              <button
                type="button"
                onClick={() => void runAdvice()}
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
                הפקת תוכנית התערבות (AI)
              </button>
            ) : (
              <div className="space-y-3">
                <div aria-live="polite" aria-busy={phase === 'streaming'}>
                  {phase === 'streaming' && !displayText ? (
                    <div className="space-y-2 py-1" role="status">
                      <div
                        className="animate-pulse motion-reduce:animate-none"
                        style={{
                          height: 12,
                          width: '65%',
                          borderRadius: 'var(--radius-full)',
                          background: 'var(--fs-surface-2)',
                        }}
                      />
                      <div
                        className="animate-pulse motion-reduce:animate-none"
                        style={{
                          height: 12,
                          width: '92%',
                          borderRadius: 'var(--radius-full)',
                          background: 'var(--fs-surface-2)',
                        }}
                      />
                      <div
                        className="animate-pulse motion-reduce:animate-none"
                        style={{
                          height: 12,
                          width: '80%',
                          borderRadius: 'var(--radius-full)',
                          background: 'var(--fs-surface-2)',
                        }}
                      />
                      <p className="sr-only">מאמן ה-AI מנתח את הנתונים ובונה תוכנית…</p>
                    </div>
                  ) : displayText ? (
                    <AdviceFormattedBody text={displayText} streaming={phase === 'streaming'} />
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
                      onClick={() => void runAdvice()}
                      className="focus-ring inline-flex items-center justify-center gap-1.5 w-full transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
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

                {phase === 'done' && advice && (
                  <AiAnswerFooter
                    key={advice.text}
                    surface="plateau_advisor"
                    subject={alert.exerciseName ?? alert.kind}
                    question={advice.prompt}
                    answer={advice.text}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
});

export default PlateauActionSheet;
