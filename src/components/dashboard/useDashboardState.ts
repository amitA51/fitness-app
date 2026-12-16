import { useCallback, useEffect, useMemo, useReducer } from 'react';
import {
  type RecoveryLog,
  addRecoveryLog,
  getRecoveryLogsByDateRange,
} from '../../services/bodyStatsService';
import { onWorkoutSaved } from '../../services/dataEvents';
import { getWorkoutTemplates } from '../../services/templateDb';
import { calculateTrainingLoad } from '../../services/trainingLoadService';
import type { WorkoutSession, WorkoutTemplate } from '../../types';
import { toLocalDateStr } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
import { showToast } from '../ui/GlobalToast';

export interface DashboardState {
  templates: WorkoutTemplate[];
  templatesError: boolean;
  recoveryLogs: RecoveryLog[];
  isStartSheetOpen: boolean;
  isSmartBuilderOpen: boolean;
  smartBuilderMounted: boolean;
  isRecoveryModalOpen: boolean;
  recoveryModalMounted: boolean;
  recoveryModalOpenKey: number;
  reportedHasSchedule: boolean | null;
  coachPlanKey: number;
}

export type DashboardAction =
  | { type: 'templates-loaded'; templates: WorkoutTemplate[] }
  | { type: 'templates-error' }
  | { type: 'recovery-loaded'; logs: RecoveryLog[] }
  | { type: 'recovery-saved'; log: RecoveryLog }
  | { type: 'set-start-sheet'; open: boolean }
  | { type: 'open-smart-builder' }
  | { type: 'close-smart-builder' }
  | { type: 'open-recovery-modal' }
  | { type: 'close-recovery-modal' }
  | { type: 'set-schedule-reported'; hasSchedule: boolean }
  | { type: 'bump-coach-plan' };

const INITIAL_DASHBOARD_STATE: DashboardState = {
  templates: [],
  templatesError: false,
  recoveryLogs: [],
  isStartSheetOpen: false,
  isSmartBuilderOpen: false,
  smartBuilderMounted: false,
  isRecoveryModalOpen: false,
  recoveryModalMounted: false,
  recoveryModalOpenKey: 0,
  reportedHasSchedule: null,
  coachPlanKey: 0,
};

function dashboardReducer(state: DashboardState, action: DashboardAction): DashboardState {
  switch (action.type) {
    case 'templates-loaded':
      return { ...state, templates: action.templates, templatesError: false };
    case 'templates-error':
      return { ...state, templatesError: true };
    case 'recovery-loaded':
      return { ...state, recoveryLogs: action.logs };
    case 'recovery-saved':
      return {
        ...state,
        recoveryLogs: [...state.recoveryLogs.filter((r) => r.date !== action.log.date), action.log],
        isRecoveryModalOpen: false,
      };
    case 'set-start-sheet':
      return { ...state, isStartSheetOpen: action.open };
    case 'open-smart-builder':
      return {
        ...state,
        isStartSheetOpen: false,
        smartBuilderMounted: true,
        isSmartBuilderOpen: true,
      };
    case 'close-smart-builder':
      return { ...state, isSmartBuilderOpen: false };
    case 'open-recovery-modal':
      return {
        ...state,
        recoveryModalMounted: true,
        isRecoveryModalOpen: true,
        recoveryModalOpenKey: state.recoveryModalOpenKey + 1,
      };
    case 'close-recovery-modal':
      return { ...state, isRecoveryModalOpen: false };
    case 'set-schedule-reported':
      return { ...state, reportedHasSchedule: action.hasSchedule };
    case 'bump-coach-plan':
      return { ...state, coachPlanKey: state.coachPlanKey + 1 };
  }
}

export function useDashboardState(completedSessions: readonly WorkoutSession[], todayKey: string) {
  const [state, dispatch] = useReducer(dashboardReducer, INITIAL_DASHBOARD_STATE);

  const loadTemplates = useCallback(async () => {
    try {
      const next = await getWorkoutTemplates();
      dispatch({ type: 'templates-loaded', templates: next });
    } catch (err) {
      logger.workout.warn('Failed to load templates on dashboard', err);
      dispatch({ type: 'templates-error' });
    }
  }, []);

  const loadRecoveryLogs = useCallback(async () => {
    try {
      const today = new Date();
      const weekAgo = new Date(today);
      weekAgo.setDate(weekAgo.getDate() - 7);
      const logs = await getRecoveryLogsByDateRange(toLocalDateStr(weekAgo), toLocalDateStr(today));
      dispatch({ type: 'recovery-loaded', logs });
    } catch (err) {
      logger.db.warn('Failed to load local recovery logs on dashboard', err);
    }
  }, []);

  useEffect(() => {
    void loadTemplates();
    void loadRecoveryLogs();
    return onWorkoutSaved(() => {
      void loadTemplates();
      void loadRecoveryLogs();
    });
  }, [loadTemplates, loadRecoveryLogs]);

  const todayRecoveryLog = useMemo(
    () => state.recoveryLogs.find((r) => r.date === todayKey) ?? null,
    [state.recoveryLogs, todayKey]
  );

  const trainingLoad = useMemo(
    () => calculateTrainingLoad(completedSessions as WorkoutSession[], state.recoveryLogs),
    [completedSessions, state.recoveryLogs]
  );

  const { sortedTemplates, lastUsedTemplate } = useMemo(() => {
    const favorites: WorkoutTemplate[] = [];
    const regular: WorkoutTemplate[] = [];
    let latest: WorkoutTemplate | null = null;
    let latestMs = Number.NEGATIVE_INFINITY;

    for (const t of state.templates) {
      if (t.isFavorite) favorites.push(t);
      else regular.push(t);
      if (t.lastUsed) {
        const ts = new Date(t.lastUsed).getTime();
        if (!Number.isNaN(ts) && ts > latestMs) {
          latestMs = ts;
          latest = t;
        }
      }
    }
    return { sortedTemplates: [...favorites, ...regular], lastUsedTemplate: latest };
  }, [state.templates]);

  const hasSessionToday = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const d = now.getDate();
    return completedSessions.some((s) => {
      const sd = new Date(s.startTime);
      return sd.getFullYear() === y && sd.getMonth() === m && sd.getDate() === d;
    });
  }, [completedSessions]);

  const handleSaveRecovery = useCallback(async (entry: Omit<RecoveryLog, 'id' | 'createdAt'>) => {
    try {
      const saved = await addRecoveryLog({
        ...entry,
        date: toLocalDateStr(new Date()),
      });
      dispatch({ type: 'recovery-saved', log: saved });
      showToast('דיווח המוכנות נשמר');
    } catch (err) {
      logger.db.warn('Failed to save recovery log from dashboard', err);
      showToast('שמירת דיווח המוכנות נכשלה. נסו שוב.', 'error');
      throw err;
    }
  }, []);

  const openStartSheet = useCallback(() => dispatch({ type: 'set-start-sheet', open: true }), []);
  const closeStartSheet = useCallback(() => dispatch({ type: 'set-start-sheet', open: false }), []);
  const openSmartBuilder = useCallback(() => dispatch({ type: 'open-smart-builder' }), []);
  const closeSmartBuilder = useCallback(() => dispatch({ type: 'close-smart-builder' }), []);
  const openRecoveryModal = useCallback(() => dispatch({ type: 'open-recovery-modal' }), []);
  const closeRecoveryModal = useCallback(() => dispatch({ type: 'close-recovery-modal' }), []);
  const handleScheduleChange = useCallback(
    (hasSchedule: boolean) => dispatch({ type: 'set-schedule-reported', hasSchedule }),
    []
  );
  const handleCoachScheduleChanged = useCallback(() => dispatch({ type: 'bump-coach-plan' }), []);

  return {
    state,
    dispatch,
    loadTemplates,
    loadRecoveryLogs,
    todayRecoveryLog,
    trainingLoad,
    sortedTemplates,
    lastUsedTemplate,
    hasSessionToday,
    handleSaveRecovery,
    openStartSheet,
    closeStartSheet,
    openSmartBuilder,
    closeSmartBuilder,
    openRecoveryModal,
    closeRecoveryModal,
    handleScheduleChange,
    handleCoachScheduleChanged,
  };
}
