// ============================================================================
// PROGRAM BUILDER — coach assembles a multi-day program.
// Two modes: client mode (clientId set → "שייכו תוכנית" assigns to that client)
// and library mode (no clientId → build + save to the coach's program library
// only; assignment happens from the client/group surfaces).
// ============================================================================

import { useMemo, useReducer, useRef } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { showToast } from '../../components/ui/GlobalToast';
import { Sheet } from '../../components/ui/Sheet';
import {
  listProgramTemplates,
  saveProgramTemplate,
} from '../../services/coach/programTemplateService';
import { getPersonalExercises } from '../../services/exerciseDb';
import type { PersonalExercise } from '../../types';
import type { CoachProgramTemplate } from '../../types/coach';
import { ProgramBuilderFooter } from './ProgramBuilderFooter';
import { ProgramBuilderForm } from './ProgramBuilderForm';
import { ProgramScheduleStep } from './ProgramScheduleStep';
import {
  persistClientProgram,
  persistGroupProgram,
  scheduleClientProgramWeeks,
} from './programBuilderActions';
import { builderReducer, createInitialBuilderState } from './programBuilderState';
import { toTemplateDays, validateProgramDays } from './programBuilderUtils';
import { useAsyncData } from './useAsyncData';

interface ProgramBuilderProps {
  clientId?: string | null;
  groupId?: string | null;
  /** Pre-load an existing saved library template for in-place editing. */
  initialTemplate?: CoachProgramTemplate | null;
  isOpen: boolean;
  onClose: () => void;
  /** Fired after a program is saved, assigned, or scheduled so sibling lists refresh. */
  onSaved?: () => void;
}

export default function ProgramBuilder(props: ProgramBuilderProps) {
  // Mount fresh state whenever opened (or switched to a different initial template)
  // so no prop-sync useEffect cascade is needed.
  if (!props.isOpen) return null;
  return <ProgramBuilderSession key={props.initialTemplate?.id ?? 'blank'} {...props} />;
}

function ProgramBuilderSession({
  clientId,
  groupId,
  initialTemplate,
  isOpen,
  onClose,
  onSaved,
}: ProgramBuilderProps) {
  const [state, dispatch] = useReducer(builderReducer, initialTemplate, createInitialBuilderState);
  const dayRefs = useRef<(HTMLElement | null)[]>([]);
  const dayTemplateIdsRef = useRef<string[]>([]);

  const {
    data: library,
    loading: libraryLoading,
    error: libraryError,
  } = useAsyncData<PersonalExercise[]>(() => getPersonalExercises(), []);

  const {
    data: templates,
    error: templatesError,
    reload: reloadTemplates,
  } = useAsyncData<CoachProgramTemplate[]>(() => listProgramTemplates(), []);

  const libraryByName = useMemo(() => {
    const map = new Map<string, PersonalExercise>();
    for (const ex of library) {
      if (ex.name) map.set(ex.name.toLowerCase(), ex);
    }
    return map;
  }, [library]);

  const { canAssign, canSaveLibrary, firstInvalidDay, hasExercises } = useMemo(
    () => validateProgramDays(state.days),
    [state.days]
  );

  const templateIdForDay = (dayIdx: number): string => {
    const existing = dayTemplateIdsRef.current[dayIdx];
    if (existing) return existing;
    const id = crypto.randomUUID();
    dayTemplateIdsRef.current[dayIdx] = id;
    return id;
  };

  const setExerciseName = (dayIdx: number, exIdx: number, name: string) => {
    const match = libraryByName.get(name.trim().toLowerCase());
    dispatch({
      type: 'updateExercise',
      dayIdx,
      exIdx,
      patch: {
        exerciseName: name,
        exerciseId: match?.id ?? '',
        targetMuscle: match?.muscleGroup ?? match?.targetMuscle ?? '',
      },
    });
  };

  const flagInvalidDay = () => {
    dispatch({
      type: 'setInvalid',
      error: 'כל יום חייב שם ולפחות תרגיל אחד עם שם',
      dayIdx: firstInvalidDay,
    });
    if (firstInvalidDay !== null) {
      dayRefs.current[firstInvalidDay]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  };

  const handleAssign = async () => {
    if (!clientId) return;
    if (!canAssign) {
      flagInvalidDay();
      return;
    }
    dispatch({ type: 'setBusy', busy: true });
    try {
      const { assignmentId, dayRefs: refs } = await persistClientProgram({
        clientId,
        programName: state.programName,
        days: state.days,
        templateIdForDay,
      });
      showToast('התוכנית שויכה', 'success');
      onSaved?.();
      dispatch({ type: 'enterSchedule', assignmentId, dayRefs: refs });
    } catch {
      showToast('שיוך התוכנית נכשל', 'error');
    } finally {
      dispatch({ type: 'setBusy', busy: false });
    }
  };

  const handleAssignGroup = async () => {
    if (!groupId) return;
    if (!canAssign) {
      flagInvalidDay();
      return;
    }
    dispatch({ type: 'setBusy', busy: true });
    try {
      const res = await persistGroupProgram({
        groupId,
        programName: state.programName,
        days: state.days,
      });
      showToast(res.toastMessage, res.toastKind);
      if (res.ok) {
        onSaved?.();
        onClose();
      }
    } catch {
      showToast('שיוך התוכנית לקבוצה נכשל', 'error');
    } finally {
      dispatch({ type: 'setBusy', busy: false });
    }
  };

  const handleSaveToLibrary = async () => {
    dispatch({ type: 'setSavingTemplate', saving: true });
    try {
      const saved = await saveProgramTemplate({
        ...(state.loadedTemplateId ? { id: state.loadedTemplateId } : {}),
        name: state.programName.trim() || 'תוכנית ללא שם',
        days: toTemplateDays(state.days),
      });
      dispatch({ type: 'templateSaved', id: saved.id });
      showToast('התבנית נשמרה בספרייה', 'success');
      onSaved?.();
      reloadTemplates();
    } catch {
      showToast('שמירת התבנית נכשלה', 'error');
    } finally {
      dispatch({ type: 'setSavingTemplate', saving: false });
    }
  };

  const handleTemplateSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value;
    if (!id) return;
    const tpl = templates.find((t) => t.id === id);
    if (!tpl) return;
    dispatch({ type: 'loadTemplate', template: tpl });
    e.target.value = '';
  };

  const handleSchedule = async () => {
    if (!clientId || !state.scheduleStep) return;
    dispatch({ type: 'setScheduleError', error: '' });
    dispatch({ type: 'setScheduling', scheduling: true });
    try {
      const res = await scheduleClientProgramWeeks({
        clientId,
        assignmentId: state.scheduleStep.assignmentId,
        dayRefs: state.scheduleStep.dayRefs,
        dayWeekdays: state.dayWeekdays,
        weekStart: state.weekStart,
        weeksCountRaw: state.weeksCount,
      });
      if (res.status === 'ok') {
        showToast(res.toastMessage, 'success');
        onSaved?.();
        onClose();
      } else {
        dispatch({ type: 'setScheduleError', error: res.error });
      }
    } finally {
      dispatch({ type: 'setScheduling', scheduling: false });
    }
  };

  const requestClose = () => {
    const hasBuiltContent = state.programName.trim().length > 0 || hasExercises;
    if (!state.scheduleStep && state.dirty && hasBuiltContent) {
      dispatch({ type: 'setConfirmClose', open: true });
      return;
    }
    onClose();
  };

  const footerNode = (
    <ProgramBuilderFooter
      isSchedulingStep={Boolean(state.scheduleStep)}
      clientId={clientId}
      groupId={groupId}
      submitError={state.submitError}
      scheduleError={state.scheduleError}
      busy={state.busy}
      savingTemplate={state.savingTemplate}
      scheduling={state.scheduling}
      canSaveLibrary={canSaveLibrary}
      canAssign={canAssign}
      onSaveToLibrary={handleSaveToLibrary}
      onAssign={handleAssign}
      onAssignGroup={handleAssignGroup}
      onSkipSchedule={onClose}
      onSchedule={handleSchedule}
    />
  );

  return (
    <>
      <Sheet
        isOpen={isOpen}
        onClose={requestClose}
        title={state.scheduleStep ? 'שיבוץ ליומן' : 'בניית תוכנית'}
        footer={footerNode}
        desktopSize="xl"
      >
        {state.scheduleStep ? (
          <ProgramScheduleStep
            dayRefs={state.scheduleStep.dayRefs}
            weekStart={state.weekStart}
            weeksCount={state.weeksCount}
            dayWeekdays={state.dayWeekdays}
            onWeekStartChange={(value) => dispatch({ type: 'setWeekStart', value })}
            onWeeksCountChange={(value) => dispatch({ type: 'setWeeksCount', value })}
            onSelectWeekday={(dayIdx, weekday) =>
              dispatch({ type: 'setDayWeekday', dayIdx, weekday })
            }
          />
        ) : (
          <ProgramBuilderForm
            library={library}
            libraryLoading={libraryLoading}
            libraryError={libraryError}
            templates={templates}
            templatesError={templatesError}
            programName={state.programName}
            days={state.days}
            invalidDayIdx={state.invalidDayIdx}
            registerDayRef={(dayIdx, el) => {
              dayRefs.current[dayIdx] = el;
            }}
            onSelectTemplate={handleTemplateSelect}
            onProgramNameChange={(name) => dispatch({ type: 'setProgramName', name })}
            onAddDay={() => dispatch({ type: 'addDay' })}
            onUpdateDayName={(idx, name) => dispatch({ type: 'updateDayName', idx, name })}
            onMoveDay={(idx, dir) => dispatch({ type: 'moveDay', idx, dir })}
            onRemoveDay={(idx) => dispatch({ type: 'removeDay', idx })}
            onAddExercise={(idx) => dispatch({ type: 'addExercise', dayIdx: idx })}
            onMoveExercise={(di, ei, dir) =>
              dispatch({ type: 'moveExercise', dayIdx: di, exIdx: ei, dir })
            }
            onRemoveExercise={(di, ei) =>
              dispatch({ type: 'removeExercise', dayIdx: di, exIdx: ei })
            }
            onSetExerciseName={setExerciseName}
            onUpdateExercise={(di, ei, patch) =>
              dispatch({ type: 'updateExercise', dayIdx: di, exIdx: ei, patch })
            }
          />
        )}
      </Sheet>

      <ConfirmDialog
        isOpen={state.confirmClose}
        variant="warning"
        title="סגירה ללא שמירה"
        description="לסגור בלי לשמור? התוכנית שנבנתה תימחק."
        confirmLabel="סגירה"
        cancelLabel="חזרה"
        onConfirm={() => {
          dispatch({ type: 'setConfirmClose', open: false });
          onClose();
        }}
        onCancel={() => dispatch({ type: 'setConfirmClose', open: false })}
      />
    </>
  );
}
