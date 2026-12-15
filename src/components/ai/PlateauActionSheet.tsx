// ============================================================================
// PlateauActionSheet — Deterministic plateau/deload diagnostics + streaming AI
// intervention + 1-tap automated deload template prescription (-30% sets / -15% load)
// ============================================================================
// Uses the canonical <Sheet> primitive, Fresh Steel / Obsidian / High Contrast
// tokens, useAiAvailability guest/offline gate, aiConsent ('debrief' scope),
// AbortController Stop/Cancel, Retry, Regenerate, and AiAnswerFooter.

import { memo, useCallback, useEffect, useId, useMemo, useReducer, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { grantAiShareConsent, hasAiShareConsent } from '../../services/ai/aiConsent';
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
import { type DebriefPhase, isAbortLike } from './debriefShared';
import { PlateauAdvicePanel } from './plateau/PlateauAdvicePanel';
import { PlateauAlertSummary } from './plateau/PlateauAlertSummary';
import { PlateauDeloadFooter } from './plateau/PlateauDeloadFooter';
import './ai-components.css';

export interface PlateauActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  alert: PlateauAlert | null;
  sessions: WorkoutSession[];
  trainingLoad: TrainingLoadResult;
  /** Optional callback fired after a deload template is created & persisted. */
  onDeloadTemplateSaved?: (template: WorkoutTemplate) => void;
}

interface PlateauSheetState {
  phase: DebriefPhase;
  advice: PlateauAdviceResult | null;
  streamedText: string;
  error: string | null;
  savingDeload: boolean;
  savedTemplate: WorkoutTemplate | null;
  deloadError: string | null;
}

type PlateauSheetAction =
  | { type: 'RESET_FOR_ALERT'; phase: DebriefPhase }
  | { type: 'START_STREAM' }
  | { type: 'CHUNK'; text: string }
  | { type: 'ADVICE_DONE'; advice: PlateauAdviceResult }
  | { type: 'SET_PHASE'; phase: DebriefPhase }
  | { type: 'ADVICE_ERROR'; message: string }
  | { type: 'DELOAD_SAVING' }
  | { type: 'DELOAD_SAVED'; template: WorkoutTemplate }
  | { type: 'DELOAD_ERROR'; message: string };

const INITIAL_STATE: PlateauSheetState = {
  phase: 'idle',
  advice: null,
  streamedText: '',
  error: null,
  savingDeload: false,
  savedTemplate: null,
  deloadError: null,
};

function plateauSheetReducer(
  state: PlateauSheetState,
  action: PlateauSheetAction
): PlateauSheetState {
  switch (action.type) {
    case 'RESET_FOR_ALERT':
      return {
        ...INITIAL_STATE,
        phase: action.phase,
      };
    case 'START_STREAM':
      return {
        ...state,
        phase: 'streaming',
        streamedText: '',
        error: null,
      };
    case 'CHUNK':
      return { ...state, streamedText: action.text };
    case 'ADVICE_DONE':
      return {
        ...state,
        phase: 'done',
        advice: action.advice,
        error: null,
      };
    case 'SET_PHASE':
      return { ...state, phase: action.phase };
    case 'ADVICE_ERROR':
      return { ...state, phase: 'error', error: action.message };
    case 'DELOAD_SAVING':
      return { ...state, savingDeload: true, deloadError: null };
    case 'DELOAD_SAVED':
      return { ...state, savingDeload: false, savedTemplate: action.template, deloadError: null };
    case 'DELOAD_ERROR':
      return { ...state, savingDeload: false, deloadError: action.message };
    default:
      return state;
  }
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

  const [state, dispatch] = useReducer(plateauSheetReducer, INITIAL_STATE);
  const { phase, advice, streamedText, error, savingDeload, savedTemplate, deloadError } = state;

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
    if (!alert || !availability.available || !mountedRef.current) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    streamedRef.current = '';
    dispatch({ type: 'START_STREAM' });

    try {
      const result = await streamPlateauAdvice(
        alert,
        sessions,
        trainingLoad,
        (chunk) => {
          streamedRef.current += chunk;
          if (mountedRef.current && !controller.signal.aborted) {
            dispatch({ type: 'CHUNK', text: streamedRef.current });
          }
        },
        controller.signal
      );
      if (mountedRef.current && !controller.signal.aborted) {
        dispatch({ type: 'ADVICE_DONE', advice: result });
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (isAbortLike(err, controller.signal)) {
        const partial = streamedRef.current.trim();
        if (partial) {
          dispatch({
            type: 'ADVICE_DONE',
            advice: { text: partial, prompt: advice?.prompt ?? '' },
          });
        } else {
          dispatch({ type: 'SET_PHASE', phase: advice ? 'done' : 'idle' });
        }
        return;
      }
      logger.ai.error('Plateau AI intervention failed', err);
      dispatch({ type: 'ADVICE_ERROR', message: humanizeAIError(err) });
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

    streamedRef.current = '';
    if (!availableRef.current) {
      dispatch({ type: 'RESET_FOR_ALERT', phase: 'idle' });
      return;
    }

    if (hasAiShareConsent('debrief')) {
      dispatch({ type: 'RESET_FOR_ALERT', phase: 'streaming' });
      void runAdviceRef.current();
    } else {
      dispatch({ type: 'RESET_FOR_ALERT', phase: 'consent' });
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
    if (savingDeload || savedTemplate || !mountedRef.current) return;
    dispatch({ type: 'DELOAD_SAVING' });
    try {
      const created = await createDeloadTemplateFromRecent(sessions);
      if (mountedRef.current) {
        dispatch({ type: 'DELOAD_SAVED', template: created });
        onDeloadTemplateSaved?.(created);
        showToast('תבנית הדלואד נשמרה');
      }
    } catch (err) {
      logger.workout.error('Failed to create deload template', err);
      if (mountedRef.current) {
        dispatch({
          type: 'DELOAD_ERROR',
          message: 'לא הצלחנו לשמור את תבנית הדלואד. נסו שוב.',
        });
      }
    }
  }, [onDeloadTemplateSaved, savedTemplate, savingDeload, sessions]);

  const handleStartTemplate = useCallback(
    (templateId: string) => {
      handleClose();
      navigate(`/workout/${templateId}`);
    },
    [handleClose, navigate]
  );

  const sheetTitle = alert?.kind === 'deload' ? 'תוכנית דלואד והתאוששות' : 'שבירת פלאטו עם מאמן AI';
  const displayText = phase === 'streaming' ? streamedText : (advice?.text ?? '');

  const footer = useMemo(
    () =>
      deloadRecommended ? (
        <PlateauDeloadFooter
          deloadExerciseCount={deloadPreview ? deloadPreview.exercises.length : null}
          savingDeload={savingDeload}
          savedTemplate={savedTemplate}
          deloadError={deloadError}
          onSaveDeload={() => void handleSaveDeloadTemplate()}
          onStartTemplate={handleStartTemplate}
        />
      ) : undefined,
    [
      deloadError,
      deloadPreview,
      deloadRecommended,
      handleSaveDeloadTemplate,
      handleStartTemplate,
      savedTemplate,
      savingDeload,
    ]
  );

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
          <PlateauAlertSummary
            alert={alert}
            stalledExercise={stalledExercise}
            trainingLoad={trainingLoad}
          />
          <PlateauAdvicePanel
            uid={uid}
            alert={alert}
            availability={availability}
            phase={phase}
            advice={advice}
            displayText={displayText}
            error={error}
            onClearGuest={clearGuest}
            onConfirmConsent={handleConfirmConsent}
            onRunAdvice={() => void runAdvice()}
            onStop={handleStop}
          />
        </div>
      )}
    </Sheet>
  );
});

export default PlateauActionSheet;
