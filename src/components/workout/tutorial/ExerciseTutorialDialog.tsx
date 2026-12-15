// ExerciseTutorialDialog — mounted dialog body for ExerciseTutorial (keyed by exerciseName).

import { X as CloseIcon, MessageCircleQuestion, NotebookPen, Sparkles } from 'lucide-react';
import type React from 'react';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { Z_INDEX } from '../../../constants/zIndex';
import { useFocusTrap } from '../../../hooks/useFocusTrap';
import { useIsRTL } from '../../../hooks/useIsRTL';
import { arrowKeyTargetIndex } from '../../../pages/progress/components/SegmentedControl';
import { AskPanelAuthBoundary } from './AskPanelAuthBoundary';
import { ExerciseAskPanel } from './ExerciseAskPanel';
import { TutorialGuideTab } from './TutorialGuideTab';
import { TutorialNoteTab } from './TutorialNoteTab';
import {
  type ExerciseTutorialProps,
  type TabId,
  type TutorialTurn,
  resolveExerciseSteps,
  splitTutorialNames,
} from './tutorialTypes';

const TAB_GUIDE_ICON = <Sparkles size={15} strokeWidth={2.3} aria-hidden="true" />;
const TAB_ASK_ICON = <MessageCircleQuestion size={15} strokeWidth={2.3} aria-hidden="true" />;
const TAB_NOTE_ICON = <NotebookPen size={15} strokeWidth={2.3} aria-hidden="true" />;

interface TutorialUiState {
  tab: TabId;
  activeStep: number;
  failedImgs: ReadonlySet<number>;
  noteDraft: string;
  noteSaved: boolean;
}

type TutorialAction =
  | { type: 'SET_TAB'; tab: TabId }
  | { type: 'SET_STEP'; step: number }
  | { type: 'STEP_DELTA'; delta: -1 | 1; maxStep: number }
  | { type: 'MARK_IMG_FAILED'; index: number }
  | { type: 'SET_NOTE_DRAFT'; value: string }
  | { type: 'APPEND_QUICK_NOTE'; chip: string }
  | { type: 'MARK_NOTE_SAVED' };

function createInitialTutorialState(initialNote?: string): TutorialUiState {
  return {
    tab: 'guide',
    activeStep: 0,
    failedImgs: new Set(),
    noteDraft: initialNote ?? '',
    noteSaved: false,
  };
}

function tutorialUiReducer(state: TutorialUiState, action: TutorialAction): TutorialUiState {
  switch (action.type) {
    case 'SET_TAB':
      return { ...state, tab: action.tab };
    case 'SET_STEP':
      return { ...state, activeStep: action.step };
    case 'STEP_DELTA': {
      const next = Math.min(action.maxStep, Math.max(0, state.activeStep + action.delta));
      return next === state.activeStep ? state : { ...state, activeStep: next };
    }
    case 'MARK_IMG_FAILED': {
      const next = new Set(state.failedImgs);
      next.add(action.index);
      return { ...state, failedImgs: next };
    }
    case 'SET_NOTE_DRAFT':
      return { ...state, noteDraft: action.value, noteSaved: false };
    case 'APPEND_QUICK_NOTE': {
      const trimmed = state.noteDraft.trim();
      return {
        ...state,
        noteDraft: trimmed ? `${state.noteDraft}, ${action.chip}` : action.chip,
        noteSaved: false,
      };
    }
    case 'MARK_NOTE_SAVED':
      return { ...state, noteSaved: true };
  }
}

export function ExerciseTutorialDialog({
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
}: ExerciseTutorialProps) {
  const [state, dispatch] = useReducer(tutorialUiReducer, note, createInitialTutorialState);
  const [qaTurns, setQaTurns] = useState<TutorialTurn[]>([]);
  const isRTL = useIsRTL();
  const containerRef = useRef<HTMLDialogElement>(null);
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({
    guide: null,
    ask: null,
    note: null,
  });

  useFocusTrap(containerRef, { isOpen: true, onClose, closeOnEscape: true, lockScroll: true });

  const { hebrewName, englishName } = useMemo(
    () => splitTutorialNames(exerciseName),
    [exerciseName]
  );

  const currentExerciseSteps = useMemo(
    () => resolveExerciseSteps(exerciseName, englishName, instructions),
    [exerciseName, englishName, instructions]
  );

  const lastStep = currentExerciseSteps.length - 1;

  const handleGlobalKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose();
      return;
    }
    if (state.tab !== 'guide') return;
    const el = document.activeElement;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
    if (e.key === 'ArrowLeft') dispatch({ type: 'STEP_DELTA', delta: 1, maxStep: lastStep });
    else if (e.key === 'ArrowRight') dispatch({ type: 'STEP_DELTA', delta: -1, maxStep: lastStep });
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: React 19.2 useEffectEvent handlers are intentionally excluded from effect deps
  useEffect(() => {
    const listener = (e: KeyboardEvent) => handleGlobalKeyDown(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const handleSaveNote = useCallback(() => {
    if (!onSaveNote) return;
    onSaveNote(state.noteDraft.trim());
    dispatch({ type: 'MARK_NOTE_SAVED' });
  }, [state.noteDraft, onSaveNote]);

  const tabs = useMemo(
    () => [
      { id: 'guide' as TabId, label: 'ביצוע', icon: TAB_GUIDE_ICON },
      { id: 'ask' as TabId, label: 'שאלה', icon: TAB_ASK_ICON },
      ...(onSaveNote ? [{ id: 'note' as TabId, label: 'פתק', icon: TAB_NOTE_ICON }] : []),
    ],
    [onSaveNote]
  );

  const handleTabKey = (e: React.KeyboardEvent) => {
    const i = Math.max(
      0,
      tabs.findIndex((t) => t.id === state.tab)
    );
    const arrowIndex = arrowKeyTargetIndex(e.key, isRTL, i, tabs.length);
    let next: number;
    if (arrowIndex !== null) next = arrowIndex;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    else return;
    e.preventDefault();
    const id = tabs[next]?.id;
    if (!id) return;
    dispatch({ type: 'SET_TAB', tab: id });
    tabRefs.current[id]?.focus();
  };

  return (
    <dialog
      open
      ref={containerRef}
      aria-modal="true"
      aria-labelledby="tutorial-title"
      className="fixed inset-0 m-0 p-0 border-0 max-w-none max-h-none w-full h-full flex flex-col text-inherit"
      style={{
        background: 'var(--fs-bg)',
        zIndex: Z_INDEX.splash,
      }}
    >
      {/* Masthead */}
      <header
        className="flex items-center justify-between gap-3 px-4 py-3 shrink-0"
        style={{
          background: 'var(--fs-bg)',
          borderBottom: '0.5px solid var(--color-separator)',
        }}
      >
        <div className="min-w-0">
          <h2
            id="tutorial-title"
            className="font-semibold text-[19px] tracking-[-0.01em] leading-[1.2] m-0"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
          >
            מאמן AI
          </h2>
          <p
            className="text-xs leading-[1.3] mt-0.5 mb-0 truncate"
            style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
          >
            {hebrewName}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="size-11 shrink-0 rounded-full border-0 flex items-center justify-center cursor-pointer focus-ring transition-transform active:scale-95"
          style={{
            background: 'var(--fs-surface-2)',
            color: 'var(--fs-ink)',
          }}
          aria-label="סגירת המאמן"
        >
          <CloseIcon size={18} strokeWidth={2.25} aria-hidden="true" />
        </button>
      </header>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="מדורי המאמן"
        tabIndex={-1}
        onKeyDown={handleTabKey}
        className="flex gap-1 mx-4 mt-3 p-1 rounded-full shrink-0"
        style={{ background: 'var(--fs-surface-2)' }}
      >
        {tabs.map((t) => {
          const active = t.id === state.tab;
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
              onClick={() => dispatch({ type: 'SET_TAB', tab: t.id })}
              className="flex-1 min-h-11 rounded-full border-0 flex items-center justify-center gap-1.5 font-semibold text-sm cursor-pointer focus-ring transition-[background-color,color] duration-150"
              style={{
                background: active ? 'var(--fs-surface)' : 'transparent',
                color: active ? 'var(--fs-heading)' : 'var(--fs-muted)',
                fontFamily: 'var(--font-display)',
              }}
            >
              <span style={{ color: active ? 'var(--fs-link)' : 'var(--fs-muted)' }}>{t.icon}</span>
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Panels */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-4 pb-6">
        {state.tab === 'guide' && (
          <TutorialGuideTab
            exerciseName={exerciseName}
            hebrewName={hebrewName}
            {...(customNotes !== undefined ? { customNotes } : {})}
            {...(primaryMuscle !== undefined ? { primaryMuscle } : {})}
            {...(secondaryMuscles !== undefined ? { secondaryMuscles } : {})}
            {...(equipment !== undefined ? { equipment } : {})}
            {...(mechanic !== undefined ? { mechanic } : {})}
            {...(force !== undefined ? { force } : {})}
            {...(level !== undefined ? { level } : {})}
            steps={currentExerciseSteps}
            activeStep={state.activeStep}
            failedImgs={state.failedImgs}
            onImageError={(index) => dispatch({ type: 'MARK_IMG_FAILED', index })}
            onStepChange={(step) => dispatch({ type: 'SET_STEP', step })}
          />
        )}

        {state.tab === 'ask' && (
          <AskPanelAuthBoundary>
            <ExerciseAskPanel
              key={exerciseName}
              exerciseName={exerciseName}
              {...(equipment !== undefined ? { equipment } : {})}
              turns={qaTurns}
              setTurns={setQaTurns}
              onClose={onClose}
            />
          </AskPanelAuthBoundary>
        )}

        {state.tab === 'note' && onSaveNote && (
          <TutorialNoteTab
            noteDraft={state.noteDraft}
            noteSaved={state.noteSaved}
            onDraftChange={(value) => dispatch({ type: 'SET_NOTE_DRAFT', value })}
            onQuickNote={(chip) => dispatch({ type: 'APPEND_QUICK_NOTE', chip })}
            onSave={handleSaveNote}
          />
        )}
      </div>

      <div className="shrink-0" style={{ height: 'env(safe-area-inset-bottom, 8px)' }} />
    </dialog>
  );
}
