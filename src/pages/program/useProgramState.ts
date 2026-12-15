import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import {
  type BbtProgram,
  loadProgramCatalog,
  startProgramDay,
} from '../../services/programCatalogService';
import {
  type ProgramProgress,
  TRAINING_DAYS,
  type TrainingDay,
  getProgress,
  getSwaps,
  resetProgram,
  setSwap,
  startProgram,
} from '../../services/programProgressService';
import { ensurePersistentStorage } from '../../services/storagePersistence';

type CatalogStatus = 'loading' | 'ready' | 'error';

interface ProgramState {
  progress: ProgramProgress;
  selectedWeek: number;
  expanded: TrainingDay | null;
  starting: boolean;
  showReset: boolean;
  swaps: Record<string, string>;
  catalog: BbtProgram | null;
  catalogStatus: CatalogStatus;
}

type ProgramAction =
  | { type: 'CATALOG_LOADING' }
  | { type: 'CATALOG_LOADED'; catalog: BbtProgram }
  | { type: 'CATALOG_ERROR' }
  | { type: 'SELECT_WEEK'; week: number }
  | { type: 'TOGGLE_DAY'; day: TrainingDay }
  | { type: 'SET_STARTING'; starting: boolean }
  | { type: 'SET_SHOW_RESET'; open: boolean }
  | { type: 'REFRESH_PROGRESS'; progress: ProgramProgress }
  | { type: 'SET_SWAPS'; swaps: Record<string, string> }
  | { type: 'RESET_DONE'; progress: ProgramProgress; swaps: Record<string, string> };

function createInitialState(): ProgramState {
  const progress = startProgram();
  const isDesktop =
    typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches;
  return {
    progress,
    selectedWeek: progress.currentWeek,
    expanded: isDesktop ? (TRAINING_DAYS[progress.currentDayIndex] ?? 'Upper') : null,
    starting: false,
    showReset: false,
    swaps: getSwaps(),
    catalog: null,
    catalogStatus: 'loading',
  };
}

function programReducer(state: ProgramState, action: ProgramAction): ProgramState {
  switch (action.type) {
    case 'CATALOG_LOADING':
      return { ...state, catalogStatus: 'loading' };
    case 'CATALOG_LOADED':
      return { ...state, catalog: action.catalog, catalogStatus: 'ready' };
    case 'CATALOG_ERROR':
      return { ...state, catalogStatus: 'error' };
    case 'SELECT_WEEK':
      return { ...state, selectedWeek: action.week, expanded: null };
    case 'TOGGLE_DAY':
      return { ...state, expanded: state.expanded === action.day ? null : action.day };
    case 'SET_STARTING':
      return { ...state, starting: action.starting };
    case 'SET_SHOW_RESET':
      return { ...state, showReset: action.open };
    case 'REFRESH_PROGRESS':
      return { ...state, progress: action.progress };
    case 'SET_SWAPS':
      return { ...state, swaps: action.swaps };
    case 'RESET_DONE':
      return {
        ...state,
        progress: action.progress,
        selectedWeek: action.progress.currentWeek,
        expanded: null,
        swaps: action.swaps,
        showReset: false,
      };
  }
}

export function useProgramState(navigate: NavigateFunction) {
  const [state, dispatch] = useReducer(programReducer, undefined, createInitialState);
  const mountedRef = useRef(true);

  const fetchCatalog = useCallback(() => {
    dispatch({ type: 'CATALOG_LOADING' });
    void loadProgramCatalog()
      .then((loaded) => {
        if (mountedRef.current) {
          dispatch({ type: 'CATALOG_LOADED', catalog: loaded });
        }
      })
      .catch(() => {
        if (mountedRef.current) {
          dispatch({ type: 'CATALOG_ERROR' });
        }
      });
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    fetchCatalog();
    return () => {
      mountedRef.current = false;
    };
  }, [fetchCatalog]);

  // Re-read progress when returning to the page after completing a workout.
  useEffect(() => {
    const refresh = () => {
      const p = getProgress();
      if (p) dispatch({ type: 'REFRESH_PROGRESS', progress: p });
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const completedSet = useMemo(
    () => new Set(state.progress.completed.map((c) => `${c.week}-${c.dayType}`)),
    [state.progress.completed]
  );

  const currentDayType = TRAINING_DAYS[state.progress.currentDayIndex] ?? 'Upper';

  const selectWeek = useCallback((week: number) => {
    dispatch({ type: 'SELECT_WEEK', week });
  }, []);

  const toggleDay = useCallback((day: TrainingDay) => {
    dispatch({ type: 'TOGGLE_DAY', day });
  }, []);

  const swapExercise = useCallback(
    (week: number, dayType: TrainingDay, order: number, choice: string | null) => {
      setSwap(week, dayType, order, choice);
      dispatch({ type: 'SET_SWAPS', swaps: getSwaps() });
    },
    []
  );

  const startDay = useCallback(
    async (week: number, dayType: TrainingDay) => {
      if (state.starting) return;
      dispatch({ type: 'SET_STARTING', starting: true });
      // Best-effort offline durability request on real user commitment.
      void ensurePersistentStorage();
      try {
        const id = await startProgramDay(week, dayType);
        if (id) {
          navigate(`/workout/${id}`);
        } else {
          dispatch({ type: 'SET_STARTING', starting: false });
        }
      } catch {
        dispatch({ type: 'SET_STARTING', starting: false });
      }
    },
    [navigate, state.starting]
  );

  const openResetDialog = useCallback(() => {
    dispatch({ type: 'SET_SHOW_RESET', open: true });
  }, []);

  const closeResetDialog = useCallback(() => {
    dispatch({ type: 'SET_SHOW_RESET', open: false });
  }, []);

  const confirmReset = useCallback(() => {
    resetProgram();
    const fresh = startProgram();
    dispatch({ type: 'RESET_DONE', progress: fresh, swaps: getSwaps() });
  }, []);

  return {
    state,
    completedSet,
    currentDayType,
    fetchCatalog,
    selectWeek,
    toggleDay,
    swapExercise,
    startDay,
    openResetDialog,
    closeResetDialog,
    confirmReset,
  };
}
