// AlternativesSheet — pick an alternative exercise, built on the foundation <Sheet>.
// Orchestrates SmartSwapSection, PresetAlternativesList, and ExerciseLibraryTab.

import { ChevronRight } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { useIsRTL } from '../../../hooks/useIsRTL';
import { isSupabaseConfigured, readStoredAuthSession } from '../../../lib/supabase';
import { grantAiShareConsent, hasAiShareConsent } from '../../../services/ai/aiConsent';
import { humanizeAIError } from '../../../services/ai/errorMessages';
import {
  type PainJoint,
  type SmartSwapResult,
  type SwapReason,
  isAiSwapAvailable,
  suggestOfflineSwaps,
  suggestSmartSwaps,
} from '../../../services/ai/exerciseSwapper';
import { getPersonalExercises } from '../../../services/exerciseDb';
import type { PersonalExercise } from '../../../types';
import { Sheet } from '../../ui/Sheet';
import ExerciseLibraryTab from '../ExerciseLibraryTab';
import { splitExerciseName } from '../core/exerciseDisplayName';
import { PresetAlternativesList } from './alternatives/PresetAlternativesList';
import { SmartSwapSection } from './alternatives/SmartSwapSection';
import { type AlternativesSheetProps, isAbortLikeError } from './alternatives/alternativesTypes';

export type { AlternativesSheetProps };

const backBtnStyle: React.CSSProperties = {
  color: 'var(--fs-accent-text)',
  fontFamily: 'var(--font-display)',
};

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

    const [showLibrary, setShowLibrary] = useState(false);
    const [smartOpen, setSmartOpen] = useState(true);
    const [selectedReason, setSelectedReason] = useState<SwapReason | null>(null);
    const [selectedJoint, setSelectedJoint] = useState<PainJoint | null>(null);
    const [swapResult, setSwapResult] = useState<SmartSwapResult | null>(null);
    const [activeController, setActiveController] = useState<AbortController | null>(null);
    const [swapError, setSwapError] = useState<string | null>(null);
    const [consented, setConsented] = useState<boolean>(() => hasAiShareConsent('exercise_swap'));

    const catalogRef = useRef<PersonalExercise[] | null>(null);
    const abortRef = useRef<AbortController | null>(null);

    const swapLoading = activeController !== null;
    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    const isSignedIn = Boolean(isSupabaseConfigured() && readStoredAuthSession()?.user);
    const canUseOnlineAi = isSignedIn && isOnline && isAiSwapAvailable();
    const displayExerciseName = splitExerciseName(exerciseName).primary;

    useEffect(
      () => () => {
        abortRef.current?.abort();
      },
      []
    );

    const resetSmartState = useCallback(() => {
      abortRef.current?.abort();
      abortRef.current = null;
      setActiveController(null);
      setSelectedReason(null);
      setSelectedJoint(null);
      setSwapResult(null);
      setSwapError(null);
    }, []);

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

        const useAi = canUseOnlineAi && (forceAi || hasAiShareConsent('exercise_swap'));

        if (!useAi) {
          setActiveController(null);
          try {
            const catalog = await loadCatalog();
            setSwapResult(suggestOfflineSwaps(swapInput, catalog));
          } catch {
            setSwapError('לא הצלחנו לטעון את ספריית התרגילים. נסו שוב.');
          }
          return;
        }

        const controller = new AbortController();
        abortRef.current = controller;
        setActiveController(controller);

        let catalog: PersonalExercise[] = [];
        try {
          catalog = await loadCatalog();
          if (!controller.signal.aborted) {
            const aiResult = await suggestSmartSwaps(swapInput, catalog, controller.signal);
            if (!controller.signal.aborted) {
              setSwapResult(aiResult);
            }
          }
        } catch (err) {
          if (controller.signal.aborted || isAbortLikeError(err)) return;
          if (catalog.length === 0) {
            setSwapError('לא הצלחנו לטעון את ספריית התרגילים. נסו שוב.');
          } else {
            setSwapError(humanizeAIError(err));
            setSwapResult(suggestOfflineSwaps(swapInput, catalog));
          }
        } finally {
          if (abortRef.current === controller) {
            abortRef.current = null;
          }
          setActiveController((current) => (current === controller ? null : current));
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
          if (selectedJoint) {
            void runSwap(reason, selectedJoint, false);
          } else {
            abortRef.current?.abort();
            abortRef.current = null;
            setActiveController(null);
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
      setActiveController(null);
    }, []);

    const handleRetrySwap = useCallback(() => {
      if (!selectedReason) return;
      void runSwap(selectedReason, selectedJoint ?? undefined, true);
    }, [runSwap, selectedJoint, selectedReason]);

    const handleToggleSmart = useCallback(() => {
      setSmartOpen((prev) => !prev);
    }, []);

    const handleOpenLibrary = useCallback(() => {
      setShowLibrary(true);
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
        ariaLabel={showLibrary ? 'בחירת תרגיל מהספרייה' : `תרגילים חלופיים ל${displayExerciseName}`}
      >
        {showLibrary ? (
          <div className="flex flex-col min-h-0" style={{ height: '58dvh' }}>
            <button
              type="button"
              onClick={() => setShowLibrary(false)}
              className="inline-flex items-center gap-1 self-start min-h-[44px] mb-2 py-1.5 px-1 bg-transparent border-0 cursor-pointer font-bold text-sm focus-ring"
              style={backBtnStyle}
            >
              <ChevronRight
                size={16}
                aria-hidden="true"
                style={{ transform: isRTL ? undefined : 'rotate(180deg)' }}
              />
              חזרה לחלופות
            </button>
            <div className="flex-1 min-h-0 flex flex-col">
              <ExerciseLibraryTab isSelectionMode onSelect={handleLibraryPick} />
            </div>
          </div>
        ) : (
          <div dir="rtl">
            <p className="text-xs text-start mb-3" style={{ color: 'var(--fs-muted)' }}>
              במקום {displayExerciseName}
            </p>

            <SmartSwapSection
              smartOpen={smartOpen}
              selectedReason={selectedReason}
              selectedJoint={selectedJoint}
              swapResult={swapResult}
              swapLoading={swapLoading}
              swapError={swapError}
              canUseOnlineAi={canUseOnlineAi}
              showSmartAiConsentPrompt={showSmartAiConsentPrompt}
              exerciseName={displayExerciseName}
              isRTL={isRTL}
              onToggleOpen={handleToggleSmart}
              onReasonClick={handleReasonClick}
              onJointClick={handleJointClick}
              onStopSwap={handleStopSwap}
              onGrantConsent={handleGrantConsentAndUpgrade}
              onRetrySwap={handleRetrySwap}
              onPickExercise={handleLibraryPick}
            />

            <PresetAlternativesList
              alternatives={alternatives}
              isRTL={isRTL}
              onSelectPreset={handleSelect}
              {...(onSelectFromLibrary ? { onOpenLibrary: handleOpenLibrary } : {})}
            />
          </div>
        )}
      </Sheet>
    );
  }
);

AlternativesSheet.displayName = 'AlternativesSheet';

export { AlternativesSheet };
export default AlternativesSheet;
