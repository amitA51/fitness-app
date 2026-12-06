// AlternativesSheet — pick an alternative exercise, built on the foundation
// <Sheet>. Three ways in:
//   1) "החלפה חכמה" — 1-tap context-aware swaps (busy machine, joint discomfort,
//      no equipment, lighter load) grounded strictly in the real exercise catalog
//      (AI when signed-in & online with consent, instant deterministic fallback
//      offline or for guests).
//   2) The program's preset substitutions (similar movements).
//   3) "בחירה מהספרייה" — full exercise library (built-ins + custom).
// Tapping any choice fires the right callback then closes.

import { m } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Dumbbell,
  Feather,
  Library,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
  Zap,
} from 'lucide-react';
import { memo, useCallback, useEffect, useId, useRef, useState } from 'react';
import { translateEquipment } from '../../../constants/equipmentNames';
import { translateMuscle } from '../../../constants/muscleNames';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { useIsRTL } from '../../../hooks/useIsRTL';
import { isSupabaseConfigured, readStoredAuthSession } from '../../../lib/supabase';
import { grantAiShareConsent, hasAiShareConsent } from '../../../services/ai/aiConsent';
import { AIError } from '../../../services/ai/core';
import { humanizeAIError } from '../../../services/ai/errorMessages';
import {
  JOINT_PAIN_SAFETY_NOTICE,
  PAIN_JOINT_LABELS,
  type PainJoint,
  SWAP_REASON_LABELS,
  type SmartSwapResult,
  type SwapReason,
  isAiSwapAvailable,
  suggestOfflineSwaps,
  suggestSmartSwaps,
} from '../../../services/ai/exerciseSwapper';
import { getPersonalExercises } from '../../../services/exerciseDb';
import type { PersonalExercise, RpeTag } from '../../../types';
import { AiAnswerFooter } from '../../ai/AiAnswerFooter';
import { Sheet } from '../../ui/Sheet';
import ExerciseLibraryTab from '../ExerciseLibraryTab';

export interface AlternativesSheetProps {
  isOpen: boolean;
  alternatives: string[];
  exerciseName: string;
  /** Optional catalog metadata for sharper swap targeting (auto-resolved if omitted). */
  exerciseId?: string;
  muscleGroup?: string;
  targetMuscle?: string;
  primaryMuscle?: string;
  equipment?: string;
  rpeTag?: RpeTag | null;
  /** Swap to a preset substitution (name only — keeps the original targeting). */
  onSelect?: (altName: string) => void;
  /** Swap to ANY library exercise (built-in or custom); carries its muscles. */
  onSelectFromLibrary?: (exercise: PersonalExercise) => void;
  onClose: () => void;
}

const SWAP_REASONS: readonly { id: SwapReason; label: string }[] = [
  { id: 'machine_busy', label: SWAP_REASON_LABELS.machine_busy },
  { id: 'joint_pain', label: SWAP_REASON_LABELS.joint_pain },
  { id: 'no_equipment', label: SWAP_REASON_LABELS.no_equipment },
  { id: 'lighter_load', label: SWAP_REASON_LABELS.lighter_load },
];

const PAIN_JOINTS: readonly PainJoint[] = [
  'shoulder',
  'elbow',
  'wrist',
  'lower_back',
  'knee',
  'hip',
];

function isAbortLikeError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if ((err as { name?: string }).name === 'AbortError') return true;
  return err instanceof AIError && err.code === 'cancelled';
}

function ReasonIcon({ reason }: { reason: SwapReason }) {
  switch (reason) {
    case 'machine_busy':
      return <Clock size={14} aria-hidden="true" />;
    case 'joint_pain':
      return <ShieldAlert size={14} aria-hidden="true" />;
    case 'no_equipment':
      return <Dumbbell size={14} aria-hidden="true" />;
    case 'lighter_load':
      return <Feather size={14} aria-hidden="true" />;
  }
}

const AlternativesSheet = memo<AlternativesSheetProps>(
  ({
    isOpen,
    alternatives,
    exerciseName,
    exerciseId,
    muscleGroup,
    targetMuscle,
    primaryMuscle,
    equipment,
    rpeTag,
    onSelect,
    onSelectFromLibrary,
    onClose,
  }) => {
    const haptics = useHapticFeedback();
    const isRTL = useIsRTL();
    const smartSectionId = useId();
    const consentId = useId();

    const [showLibrary, setShowLibrary] = useState(false);
    const [smartOpen, setSmartOpen] = useState(true);
    const [selectedReason, setSelectedReason] = useState<SwapReason | null>(null);
    const [selectedJoint, setSelectedJoint] = useState<PainJoint | null>(null);
    const [swapResult, setSwapResult] = useState<SmartSwapResult | null>(null);
    const [swapLoading, setSwapLoading] = useState(false);
    const [swapError, setSwapError] = useState<string | null>(null);
    const [consented, setConsented] = useState<boolean>(() => hasAiShareConsent('exercise_swap'));

    const catalogRef = useRef<PersonalExercise[] | null>(null);
    const abortRef = useRef<AbortController | null>(null);

    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    const isSignedIn = Boolean(isSupabaseConfigured() && readStoredAuthSession()?.user);
    const canUseOnlineAi = isSignedIn && isOnline && isAiSwapAvailable();

    useEffect(
      () => () => {
        abortRef.current?.abort();
      },
      []
    );

    const resetSmartState = useCallback(() => {
      abortRef.current?.abort();
      abortRef.current = null;
      setSelectedReason(null);
      setSelectedJoint(null);
      setSwapResult(null);
      setSwapLoading(false);
      setSwapError(null);
    }, []);

    // Always reopen on the presets view; reset when the sheet dismisses.
    const handleClose = useCallback(() => {
      setShowLibrary(false);
      resetSmartState();
      onClose();
    }, [onClose, resetSmartState]);

    const handleSelect = useCallback(
      (name: string) => {
        haptics.selection();
        onSelect?.(name);
        handleClose();
      },
      [onSelect, handleClose, haptics]
    );

    const handleLibraryPick = useCallback(
      (exercise: PersonalExercise) => {
        haptics.selection();
        if (onSelectFromLibrary) {
          onSelectFromLibrary(exercise);
        } else if (exercise.name) {
          onSelect?.(exercise.name);
        }
        handleClose();
      },
      [onSelectFromLibrary, onSelect, handleClose, haptics]
    );

    const loadCatalog = useCallback(async (): Promise<PersonalExercise[]> => {
      if (catalogRef.current && catalogRef.current.length > 0) {
        return catalogRef.current;
      }
      const loaded = await getPersonalExercises();
      catalogRef.current = loaded;
      return loaded;
    }, []);

    const runSwap = useCallback(
      async (reason: SwapReason, joint: PainJoint | undefined, forceAi: boolean) => {
        abortRef.current?.abort();
        abortRef.current = null;
        setSwapError(null);

        const swapInput = {
          exerciseName,
          exerciseId,
          muscleGroup,
          targetMuscle,
          primaryMuscle,
          equipment,
          rpeTag,
          reason,
          painJoint: joint,
        };

        let catalog: PersonalExercise[];
        try {
          catalog = await loadCatalog();
        } catch {
          setSwapError('לא הצלחנו לטעון את ספריית התרגילים. נסו שוב.');
          return;
        }

        const useAi = canUseOnlineAi && (forceAi || hasAiShareConsent('exercise_swap'));
        if (!useAi) {
          setSwapLoading(false);
          setSwapResult(suggestOfflineSwaps(swapInput, catalog));
          return;
        }

        const controller = new AbortController();
        abortRef.current = controller;
        setSwapLoading(true);

        try {
          const aiResult = await suggestSmartSwaps(swapInput, catalog, controller.signal);
          if (controller.signal.aborted) return;
          setSwapResult(aiResult);
        } catch (err) {
          if (controller.signal.aborted || isAbortLikeError(err)) return;
          // Graceful fallback: never leave a mid-workout lifter empty-handed.
          setSwapError(humanizeAIError(err));
          setSwapResult(suggestOfflineSwaps(swapInput, catalog));
        } finally {
          if (abortRef.current === controller) {
            abortRef.current = null;
            setSwapLoading(false);
          }
        }
      },
      [
        canUseOnlineAi,
        equipment,
        exerciseId,
        exerciseName,
        loadCatalog,
        muscleGroup,
        primaryMuscle,
        rpeTag,
        targetMuscle,
      ]
    );

    const handleReasonClick = useCallback(
      (reason: SwapReason) => {
        haptics.selection();
        setSelectedReason(reason);
        setSwapError(null);

        if (reason === 'joint_pain') {
          // Reveal joint chips + safety notice immediately; wait for joint pick
          // (or reuse already selected joint if re-tapped).
          if (selectedJoint) {
            void runSwap(reason, selectedJoint, false);
          } else {
            abortRef.current?.abort();
            abortRef.current = null;
            setSwapLoading(false);
            setSwapResult(null);
          }
          return;
        }

        setSelectedJoint(null);
        void runSwap(reason, undefined, false);
      },
      [haptics, runSwap, selectedJoint]
    );

    const handleJointClick = useCallback(
      (joint: PainJoint) => {
        haptics.selection();
        setSelectedJoint(joint);
        void runSwap('joint_pain', joint, false);
      },
      [haptics, runSwap]
    );

    const handleGrantConsentAndUpgrade = useCallback(() => {
      if (!selectedReason) return;
      haptics.selection();
      grantAiShareConsent('exercise_swap');
      setConsented(true);
      void runSwap(selectedReason, selectedJoint ?? undefined, true);
    }, [haptics, runSwap, selectedJoint, selectedReason]);

    const handleStopSwap = useCallback(() => {
      abortRef.current?.abort();
      abortRef.current = null;
      setSwapLoading(false);
    }, []);

    const showSmartAiConsentPrompt =
      canUseOnlineAi &&
      !consented &&
      Boolean(selectedReason) &&
      (selectedReason !== 'joint_pain' || Boolean(selectedJoint));

    return (
      <Sheet
        isOpen={isOpen}
        onClose={handleClose}
        title={showLibrary ? 'בחירת תרגיל מהספרייה' : 'תרגילים חלופיים'}
        ariaLabel={showLibrary ? 'בחירת תרגיל מהספרייה' : `תרגילים חלופיים ל${exerciseName}`}
      >
        {showLibrary ? (
          // Library mode — the full picker (built-ins + custom) in a bounded
          // box so its own list scrolls inside the sheet. Selection mode hides
          // the per-card delete; a tap swaps immediately.
          <div style={{ display: 'flex', flexDirection: 'column', height: '58vh', minHeight: 0 }}>
            <button
              type="button"
              onClick={() => setShowLibrary(false)}
              className="inline-flex items-center gap-1 self-start min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
              style={{
                marginBottom: 8,
                padding: '6px 4px',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--fs-accent-text)',
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 13,
              }}
            >
              <ChevronRight
                size={16}
                aria-hidden="true"
                style={{ transform: isRTL ? undefined : 'rotate(180deg)' }}
              />
              חזרה לחלופות
            </button>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <ExerciseLibraryTab isSelectionMode onSelect={handleLibraryPick} />
            </div>
          </div>
        ) : (
          <div dir="rtl">
            <p
              className="text-xs"
              style={{ color: 'var(--fs-muted)', marginBottom: 12, textAlign: 'start' }}
            >
              במקום {exerciseName}
            </p>

            {/* Smart Swapper — collapsible top section with 1-tap reason chips */}
            <section
              aria-label="החלפה חכמה"
              style={{
                marginBottom: 16,
                background: 'var(--fs-surface-2)',
                borderRadius: 'var(--radius-lg)',
                border: '1px solid var(--color-border)',
                overflow: 'hidden',
              }}
            >
              <button
                type="button"
                aria-expanded={smartOpen}
                aria-controls={smartSectionId}
                onClick={() => setSmartOpen((prev) => !prev)}
                className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3.5 py-2.5 focus-ring"
                style={{
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'start',
                }}
              >
                <span className="inline-flex items-center gap-2">
                  <Sparkles
                    size={15}
                    style={{ color: 'var(--fs-accent-text)' }}
                    aria-hidden="true"
                  />
                  <span
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 14,
                      fontWeight: 700,
                      color: 'var(--fs-heading)',
                    }}
                  >
                    החלפה חכמה
                  </span>
                </span>
                <span style={{ color: 'var(--fs-muted)' }} aria-hidden="true">
                  {smartOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </span>
              </button>

              {smartOpen && (
                <div id={smartSectionId} className="px-3.5 pb-3.5 space-y-3">
                  {/* 1-tap reason chips */}
                  <div role="group" aria-label="סיבת ההחלפה" className="grid grid-cols-2 gap-2">
                    {SWAP_REASONS.map(({ id, label }) => {
                      const active = selectedReason === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleReasonClick(id)}
                          className="min-h-[44px] px-3 py-2 inline-flex items-center justify-center gap-1.5 focus-ring transition-ui"
                          style={{
                            borderRadius: 'var(--radius-md)',
                            background: active ? 'var(--nav-pill-bg)' : 'var(--fs-surface)',
                            color: active ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                            border: active
                              ? '1px solid var(--fs-edge)'
                              : '1px solid var(--color-border)',
                            fontFamily: 'var(--font-body)',
                            fontSize: 13,
                            fontWeight: active ? 700 : 600,
                            cursor: 'pointer',
                          }}
                        >
                          <ReasonIcon reason={id} />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Joint chips + conservative safety banner when joint discomfort is chosen */}
                  {selectedReason === 'joint_pain' && (
                    <div className="space-y-2.5">
                      <div
                        role="note"
                        className="flex items-start gap-2"
                        style={{
                          padding: '10px 12px',
                          borderRadius: 'var(--radius-md)',
                          background: 'var(--color-warning-muted)',
                          borderInlineStart: '3px solid var(--fs-warn)',
                          color: 'var(--fs-ink)',
                          fontFamily: 'var(--font-body)',
                          fontSize: 12.5,
                          lineHeight: 1.45,
                          textAlign: 'start',
                        }}
                      >
                        <AlertTriangle
                          size={15}
                          aria-hidden="true"
                          style={{ color: 'var(--fs-warn)', flexShrink: 0, marginTop: 2 }}
                        />
                        <span>{JOINT_PAIN_SAFETY_NOTICE}</span>
                      </div>

                      <div className="space-y-1.5">
                        <p
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            fontWeight: 600,
                            color: 'var(--fs-muted)',
                            margin: 0,
                            textAlign: 'start',
                          }}
                        >
                          בחרו את המפרק הרגיש:
                        </p>
                        <div
                          role="group"
                          aria-label="בחירת מפרק רגיש"
                          className="grid grid-cols-3 gap-1.5"
                        >
                          {PAIN_JOINTS.map((joint) => {
                            const active = selectedJoint === joint;
                            return (
                              <button
                                key={joint}
                                type="button"
                                aria-pressed={active}
                                onClick={() => handleJointClick(joint)}
                                className="min-h-[44px] px-2 py-1.5 text-center focus-ring transition-ui"
                                style={{
                                  borderRadius: 'var(--radius-md)',
                                  background: active ? 'var(--nav-pill-bg)' : 'var(--fs-surface)',
                                  color: active ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                                  border: active
                                    ? '1px solid var(--fs-edge)'
                                    : '1px solid var(--color-border)',
                                  fontFamily: 'var(--font-body)',
                                  fontSize: 13,
                                  fontWeight: active ? 700 : 600,
                                  cursor: 'pointer',
                                }}
                              >
                                {PAIN_JOINT_LABELS[joint]}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Loading state with Stop button */}
                  {swapLoading && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="flex items-center justify-between gap-2"
                      style={{
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--fs-surface)',
                        border: '1px solid var(--color-border)',
                      }}
                    >
                      <span
                        className="inline-flex items-center gap-2"
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 13,
                          fontWeight: 600,
                          color: 'var(--fs-ink)',
                        }}
                      >
                        <Loader2
                          size={15}
                          className="animate-spin motion-reduce:animate-none"
                          style={{ color: 'var(--fs-accent-text)' }}
                          aria-hidden="true"
                        />
                        מחפשים התאמות מדויקות מהספרייה…
                      </span>
                      <button
                        type="button"
                        onClick={handleStopSwap}
                        className="min-h-[44px] px-3 inline-flex items-center gap-1 focus-ring"
                        style={{
                          borderRadius: 'var(--radius-full)',
                          background: 'var(--color-error-muted)',
                          color: 'var(--color-error-fg)',
                          border: '1px solid var(--color-error)',
                          fontFamily: 'var(--font-body)',
                          fontSize: 12.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        <Square size={12} aria-hidden="true" />
                        עצירה
                      </button>
                    </div>
                  )}

                  {/* Opt-in AI consent bar (while offline results are already visible) */}
                  {showSmartAiConsentPrompt && !swapLoading && (
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--fs-surface)',
                        border: '1px solid var(--color-border)',
                        textAlign: 'start',
                      }}
                      className="space-y-2"
                    >
                      <p
                        id={consentId}
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 12,
                          lineHeight: 1.45,
                          color: 'var(--fs-muted)',
                          margin: 0,
                        }}
                      >
                        כדי לקבל נימוק ביומכני מותאם ב-AI, שם התרגיל, קבוצת השריר וסיבת ההחלפה
                        נשלחים לשירות בינה מלאכותית חיצוני. השם והמייל שלכם לא נשלחים.
                      </p>
                      <button
                        type="button"
                        aria-describedby={consentId}
                        onClick={handleGrantConsentAndUpgrade}
                        className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 focus-ring"
                        style={{
                          borderRadius: 'var(--radius-full)',
                          background: 'var(--btn-primary-bg)',
                          color: 'var(--btn-primary-text)',
                          border: 'none',
                          fontFamily: 'var(--font-body)',
                          fontSize: 13,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        <Sparkles size={14} aria-hidden="true" />
                        אישור והצעות AI מותאמות
                      </button>
                    </div>
                  )}

                  {/* Error + retry banner (offline fallback still shown beneath) */}
                  {swapError && !swapLoading && (
                    <div
                      role="alert"
                      className="flex items-center justify-between gap-2"
                      style={{
                        padding: '8px 12px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--color-error-muted)',
                        border: '1px solid var(--color-error)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 12.5,
                        color: 'var(--color-error-fg)',
                      }}
                    >
                      <span className="text-start">{swapError}</span>
                      {canUseOnlineAi && selectedReason && (
                        <button
                          type="button"
                          onClick={() =>
                            void runSwap(selectedReason, selectedJoint ?? undefined, true)
                          }
                          className="min-h-[44px] px-2 inline-flex items-center gap-1 shrink-0 focus-ring"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--fs-link)',
                            fontFamily: 'var(--font-body)',
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          <RotateCcw size={13} aria-hidden="true" />
                          נסו שוב
                        </button>
                      )}
                    </div>
                  )}

                  {/* Grounded swap suggestions */}
                  {swapResult && !swapLoading && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="inline-flex items-center gap-1"
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            fontWeight: 700,
                            color: 'var(--fs-accent-text)',
                          }}
                        >
                          {swapResult.source === 'ai' ? (
                            <Sparkles size={12} aria-hidden="true" />
                          ) : (
                            <Zap size={12} aria-hidden="true" />
                          )}
                          {swapResult.source === 'ai'
                            ? 'המלצות AI מהספרייה'
                            : 'התאמות מהירות מהספרייה'}
                        </span>
                      </div>

                      {swapResult.safetyNotice && selectedReason !== 'joint_pain' && (
                        <div
                          role="note"
                          className="flex items-start gap-2"
                          style={{
                            padding: '10px 12px',
                            borderRadius: 'var(--radius-md)',
                            background: 'var(--color-warning-muted)',
                            borderInlineStart: '3px solid var(--fs-warn)',
                            color: 'var(--fs-ink)',
                            fontFamily: 'var(--font-body)',
                            fontSize: 12.5,
                            lineHeight: 1.45,
                            textAlign: 'start',
                          }}
                        >
                          <AlertTriangle
                            size={15}
                            aria-hidden="true"
                            style={{ color: 'var(--fs-warn)', flexShrink: 0, marginTop: 2 }}
                          />
                          <span>{swapResult.safetyNotice}</span>
                        </div>
                      )}

                      {swapResult.suggestions.length === 0 ? (
                        <p
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 13,
                            color: 'var(--fs-muted)',
                            margin: 0,
                            textAlign: 'start',
                          }}
                        >
                          לא נמצאו חלופות ישירות בספרייה — נסו לבחור תרגיל מהספרייה למטה.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {swapResult.suggestions.map((suggestion) => {
                            const ex = suggestion.exercise;
                            const equipHe = translateEquipment(ex.equipment);
                            const muscleHe = translateMuscle(ex.muscleGroup || ex.targetMuscle);
                            return (
                              <button
                                key={ex.id}
                                type="button"
                                onClick={() => handleLibraryPick(ex)}
                                className="w-full min-h-[44px] flex items-center gap-3 p-3 focus-ring transition-ui group"
                                style={{
                                  borderRadius: 'var(--radius-md)',
                                  background: 'var(--fs-surface)',
                                  border: '1px solid var(--color-border)',
                                  textAlign: 'start',
                                  cursor: 'pointer',
                                }}
                              >
                                <div className="flex-1 min-w-0 space-y-1">
                                  <div
                                    style={{
                                      fontFamily: 'var(--font-body)',
                                      fontSize: 14,
                                      fontWeight: 700,
                                      color: 'var(--fs-ink)',
                                    }}
                                  >
                                    <bdi>{ex.name}</bdi>
                                  </div>
                                  <div
                                    className="flex flex-wrap items-center gap-1.5"
                                    style={{
                                      fontFamily: 'var(--font-body)',
                                      fontSize: 11.5,
                                      color: 'var(--fs-muted)',
                                    }}
                                  >
                                    <span>{muscleHe}</span>
                                    {equipHe && <span>· {equipHe}</span>}
                                  </div>
                                  <p
                                    style={{
                                      fontFamily: 'var(--font-body)',
                                      fontSize: 12.5,
                                      lineHeight: 1.4,
                                      color: 'var(--fs-muted)',
                                      margin: 0,
                                    }}
                                  >
                                    {suggestion.rationale}
                                  </p>
                                  {suggestion.loadHint && (
                                    <span
                                      className="inline-block"
                                      style={{
                                        padding: '2px 8px',
                                        borderRadius: 'var(--radius-full)',
                                        background:
                                          'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface-2))',
                                        color: 'var(--fs-accent-text)',
                                        fontFamily: 'var(--font-body)',
                                        fontSize: 11.5,
                                        fontWeight: 700,
                                      }}
                                    >
                                      {suggestion.loadHint}
                                    </span>
                                  )}
                                </div>
                                <ArrowLeft
                                  size={16}
                                  aria-hidden="true"
                                  className="text-[var(--fs-muted)] group-hover:text-[var(--fs-accent-text)] transition-colors flex-shrink-0"
                                  style={{ transform: isRTL ? undefined : 'rotate(180deg)' }}
                                />
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {swapResult.source === 'ai' && swapResult.rawAnswer && (
                        <AiAnswerFooter
                          key={swapResult.rawAnswer}
                          surface="exercise_swap"
                          subject={exerciseName}
                          question={swapResult.promptSummary ?? exerciseName}
                          answer={swapResult.rawAnswer}
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Program preset substitutions */}
            {alternatives.length > 0 ? (
              <div className="space-y-2">
                {alternatives.map((alt, idx) => (
                  <m.button
                    key={alt}
                    type="button"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.05 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => handleSelect(alt)}
                    className="
                      w-full min-h-[44px] flex items-center gap-3 p-4
                      bg-[var(--fs-surface-2)] border border-[var(--color-border)]
                      hover:bg-[var(--fs-plate)] hover:border-[var(--fs-edge)]
                      focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fs-surface)]
                      transition-ui group
                    "
                    style={{ borderRadius: 'var(--radius-asymmetric)', textAlign: 'start' }}
                  >
                    {/* Number */}
                    <div className="w-8 h-8 rounded-full bg-[var(--fs-accent)]/12 border border-[var(--fs-accent)]/30 flex items-center justify-center flex-shrink-0 group-hover:bg-[var(--fs-accent)]/24 transition-colors">
                      <span
                        className="kinetic-number text-xs font-bold text-[var(--fs-accent-text)]"
                        dir="ltr"
                      >
                        {idx + 1}
                      </span>
                    </div>

                    {/* Name */}
                    <span className="flex-1 text-sm font-semibold text-[var(--fs-ink)] transition-colors">
                      {alt}
                    </span>

                    {/* RTL-aware arrow */}
                    <ArrowLeft
                      size={16}
                      aria-hidden="true"
                      className="text-[var(--fs-muted)] group-hover:text-[var(--fs-accent-text)] transition-colors flex-shrink-0"
                      style={{ transform: isRTL ? undefined : 'rotate(180deg)' }}
                    />
                  </m.button>
                ))}
              </div>
            ) : (
              <p
                className="text-sm"
                style={{ color: 'var(--fs-muted)', textAlign: 'start', margin: '4px 0 4px' }}
              >
                אין חלופות מוכנות לתרגיל הזה — אפשר לבחור כל תרגיל מהספרייה.
              </p>
            )}

            {/* Choose-from-library entry — opens the full picker (built-ins +
                custom). Distinct accent-outline treatment so it reads as the
                "open more options" action below the preset list. */}
            {onSelectFromLibrary && (
              <button
                type="button"
                onClick={() => setShowLibrary(true)}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fs-surface)] active:scale-[0.99] transition-ui"
                style={{
                  marginTop: 14,
                  padding: '12px 16px',
                  background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
                  border: '1px dashed color-mix(in srgb, var(--fs-accent) 45%, var(--fs-steel))',
                  borderRadius: 'var(--radius-asymmetric)',
                  color: 'var(--fs-accent-text)',
                  fontFamily: 'var(--font-display)',
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                <Library size={16} aria-hidden="true" />
                בחירה מהספרייה
              </button>
            )}
          </div>
        )}
      </Sheet>
    );
  }
);

AlternativesSheet.displayName = 'AlternativesSheet';

export { AlternativesSheet };
export default AlternativesSheet;
