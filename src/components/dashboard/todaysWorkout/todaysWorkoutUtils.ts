import type { ScheduledWorkout } from '../../../services/coach/scheduleService';

export type RowStatus = ScheduledWorkout['status'];

export interface ActionState {
  busyId: string | null;
  startError: { id: string; message: string } | null;
}

export type ActionEvent =
  | { type: 'start-begin'; id: string }
  | { type: 'start-fail'; id: string; message: string }
  | { type: 'busy'; id: string | null };

export const INITIAL_ACTION_STATE: ActionState = {
  busyId: null,
  startError: null,
};

export function actionReducer(state: ActionState, event: ActionEvent): ActionState {
  switch (event.type) {
    case 'start-begin':
      return { startError: null, busyId: event.id };
    case 'start-fail':
      return { busyId: null, startError: { id: event.id, message: event.message } };
    case 'busy':
      return { ...state, busyId: event.id };
  }
}

export interface ManagedOverrideState {
  overrideRowsRef: readonly ScheduledWorkout[] | null;
  overrides: Record<string, RowStatus>;
}

export interface ManagedOverrideAction {
  rowsRef: readonly ScheduledWorkout[];
  id: string;
  status: RowStatus;
}

export const INITIAL_MANAGED_OVERRIDE_STATE: ManagedOverrideState = {
  overrideRowsRef: null,
  overrides: {},
};

export const EMPTY_OVERRIDES: Record<string, RowStatus> = {};

export function managedOverrideReducer(
  state: ManagedOverrideState,
  action: ManagedOverrideAction
): ManagedOverrideState {
  const base = state.overrideRowsRef === action.rowsRef ? state.overrides : {};
  return {
    overrideRowsRef: action.rowsRef,
    overrides: { ...base, [action.id]: action.status },
  };
}

export interface StandaloneLoadState {
  userId: string | null;
  items: ScheduledWorkout[];
  loading: boolean;
  failed: boolean;
}

export type StandaloneLoadAction =
  | { type: 'no-user' }
  | { type: 'user'; userId: string }
  | { type: 'loaded'; items: ScheduledWorkout[] }
  | { type: 'failed' };

export const INITIAL_STANDALONE_LOAD_STATE: StandaloneLoadState = {
  userId: null,
  items: [],
  loading: true,
  failed: false,
};

export function standaloneLoadReducer(
  state: StandaloneLoadState,
  action: StandaloneLoadAction
): StandaloneLoadState {
  switch (action.type) {
    case 'no-user':
      return { ...state, userId: null, loading: false };
    case 'user':
      return { ...state, userId: action.userId };
    case 'loaded':
      return { ...state, items: action.items, failed: false, loading: false };
    case 'failed':
      return { ...state, failed: true, loading: false };
  }
}

export interface TodaysWorkoutSummary {
  total: number;
  doneCount: number;
  plannedCount: number;
  skippedCount: number;
  allDone: boolean;
  ratio: number;
}

export function summarizeTodaysWorkouts(items: readonly ScheduledWorkout[]): TodaysWorkoutSummary {
  let doneCount = 0;
  let plannedCount = 0;
  let skippedCount = 0;

  for (const item of items) {
    if (item.status === 'done') doneCount += 1;
    else if (item.status === 'skipped') skippedCount += 1;
    else plannedCount += 1;
  }

  const total = items.length;
  return {
    total,
    doneCount,
    plannedCount,
    skippedCount,
    allDone: total > 0 && doneCount === total,
    ratio: total > 0 ? Math.min(1, doneCount / total) : 0,
  };
}
