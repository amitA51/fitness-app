// ============================================================================
// PROGRAM BUILDER — reducer state machine
// ============================================================================

import type { CoachProgramTemplate } from '../../types/coach';
import type { ScheduleDayRef } from './ProgramScheduleStep';
import {
  DEFAULT_SCHEDULE_WEEKS,
  type ProgramDay,
  type ProgramExercise,
  defaultWeekdaysForCount,
  freshDays,
  makeBlankDay,
  makeBlankExercise,
  nextSundayStr,
  swap,
  templateToEditableDays,
} from './programBuilderUtils';

export interface ScheduleStepState {
  assignmentId: string;
  dayRefs: ScheduleDayRef[];
}

export interface BuilderState {
  programName: string;
  days: ProgramDay[];
  busy: boolean;
  savingTemplate: boolean;
  submitError: string;
  invalidDayIdx: number | null;
  dirty: boolean;
  confirmClose: boolean;
  loadedTemplateId: string | null;
  scheduleStep: ScheduleStepState | null;
  weekStart: string;
  weeksCount: string;
  dayWeekdays: number[];
  scheduleError: string;
  scheduling: boolean;
}

export type BuilderAction =
  | { type: 'setProgramName'; name: string }
  | { type: 'addDay' }
  | { type: 'removeDay'; idx: number }
  | { type: 'moveDay'; idx: number; dir: -1 | 1 }
  | { type: 'updateDayName'; idx: number; name: string }
  | { type: 'addExercise'; dayIdx: number }
  | { type: 'removeExercise'; dayIdx: number; exIdx: number }
  | { type: 'moveExercise'; dayIdx: number; exIdx: number; dir: -1 | 1 }
  | { type: 'updateExercise'; dayIdx: number; exIdx: number; patch: Partial<ProgramExercise> }
  | { type: 'loadTemplate'; template: CoachProgramTemplate }
  | { type: 'setInvalid'; error: string; dayIdx: number | null }
  | { type: 'setBusy'; busy: boolean }
  | { type: 'setSavingTemplate'; saving: boolean }
  | { type: 'templateSaved'; id: string }
  | { type: 'enterSchedule'; assignmentId: string; dayRefs: ScheduleDayRef[] }
  | { type: 'setWeekStart'; value: string }
  | { type: 'setWeeksCount'; value: string }
  | { type: 'setDayWeekday'; dayIdx: number; weekday: number }
  | { type: 'setScheduleError'; error: string }
  | { type: 'setScheduling'; scheduling: boolean }
  | { type: 'setConfirmClose'; open: boolean };

export function createInitialBuilderState(
  initialTemplate?: CoachProgramTemplate | null
): BuilderState {
  return {
    programName: initialTemplate ? initialTemplate.name : '',
    days: initialTemplate ? templateToEditableDays(initialTemplate) : freshDays(),
    busy: false,
    savingTemplate: false,
    submitError: '',
    invalidDayIdx: null,
    dirty: false,
    confirmClose: false,
    loadedTemplateId: initialTemplate ? initialTemplate.id : null,
    scheduleStep: null,
    weekStart: nextSundayStr(),
    weeksCount: DEFAULT_SCHEDULE_WEEKS,
    dayWeekdays: [],
    scheduleError: '',
    scheduling: false,
  };
}

export function builderReducer(state: BuilderState, action: BuilderAction): BuilderState {
  switch (action.type) {
    case 'setProgramName':
      return { ...state, programName: action.name, dirty: true };
    case 'addDay':
      return {
        ...state,
        submitError: '',
        dirty: true,
        days: [...state.days, makeBlankDay(`יום ${String.fromCharCode(65 + state.days.length)}`)],
      };
    case 'removeDay':
      return {
        ...state,
        submitError: '',
        dirty: true,
        days: state.days.filter((_, idx) => idx !== action.idx),
      };
    case 'moveDay':
      return {
        ...state,
        submitError: '',
        dirty: true,
        days: swap(state.days, action.idx, action.idx + action.dir),
      };
    case 'updateDayName':
      return {
        ...state,
        submitError: '',
        invalidDayIdx: null,
        dirty: true,
        days: state.days.map((day, idx) =>
          idx === action.idx ? { ...day, name: action.name } : day
        ),
      };
    case 'addExercise':
      return {
        ...state,
        submitError: '',
        invalidDayIdx: null,
        dirty: true,
        days: state.days.map((day, idx) =>
          idx === action.dayIdx
            ? { ...day, exercises: [...day.exercises, makeBlankExercise()] }
            : day
        ),
      };
    case 'removeExercise':
      return {
        ...state,
        submitError: '',
        dirty: true,
        days: state.days.map((day, idx) =>
          idx === action.dayIdx
            ? { ...day, exercises: day.exercises.filter((_, ei) => ei !== action.exIdx) }
            : day
        ),
      };
    case 'moveExercise':
      return {
        ...state,
        submitError: '',
        dirty: true,
        days: state.days.map((day, idx) =>
          idx === action.dayIdx
            ? { ...day, exercises: swap(day.exercises, action.exIdx, action.exIdx + action.dir) }
            : day
        ),
      };
    case 'updateExercise':
      return {
        ...state,
        submitError: '',
        invalidDayIdx: null,
        dirty: true,
        days: state.days.map((day, di) =>
          di === action.dayIdx
            ? {
                ...day,
                exercises: day.exercises.map((ex, ei) =>
                  ei === action.exIdx ? { ...ex, ...action.patch } : ex
                ),
              }
            : day
        ),
      };
    case 'loadTemplate':
      return {
        ...state,
        programName: action.template.name,
        days: templateToEditableDays(action.template),
        submitError: '',
        invalidDayIdx: null,
        loadedTemplateId: action.template.id,
        dirty: false,
      };
    case 'setInvalid':
      return { ...state, submitError: action.error, invalidDayIdx: action.dayIdx };
    case 'setBusy':
      return {
        ...state,
        busy: action.busy,
        ...(action.busy ? { invalidDayIdx: null } : {}),
      };
    case 'setSavingTemplate':
      return { ...state, savingTemplate: action.saving };
    case 'templateSaved':
      return { ...state, loadedTemplateId: action.id, dirty: false };
    case 'enterSchedule':
      return {
        ...state,
        dayWeekdays: defaultWeekdaysForCount(action.dayRefs.length),
        scheduleStep: { assignmentId: action.assignmentId, dayRefs: action.dayRefs },
      };
    case 'setWeekStart':
      return { ...state, weekStart: action.value, scheduleError: '' };
    case 'setWeeksCount':
      return { ...state, weeksCount: action.value, scheduleError: '' };
    case 'setDayWeekday': {
      const next = [...state.dayWeekdays];
      next[action.dayIdx] = action.weekday;
      return { ...state, dayWeekdays: next };
    }
    case 'setScheduleError':
      return { ...state, scheduleError: action.error };
    case 'setScheduling':
      return { ...state, scheduling: action.scheduling };
    case 'setConfirmClose':
      return { ...state, confirmClose: action.open };
  }
}
