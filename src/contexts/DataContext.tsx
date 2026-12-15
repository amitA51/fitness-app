// ============================================================================
// SPARKOS FITNESS - Data Context
// ============================================================================
// Provides the workout-session history window (capped) to the dashboard. Exercise
// and template data is loaded on demand by the screens that need it (via the
// workoutDb services directly), so this provider intentionally does NOT eagerly
// load or expose them — that keeps app startup light and avoids re-rendering
// consumers on data they never read.

import type React from 'react';
import {
  type ReactNode,
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onWorkoutSaved } from '../services/dataEvents';
import { getWorkoutSessions } from '../services/sessionDb';
import type { WorkoutSession } from '../types';
import { logger } from '../utils/logger';

// Home reads an all-time-ish window, not a "recent" page: WorkoutStreak labels
// its record "שיא" (all-time best) and the weekly calendar pages backwards, so a
// short window silently turns unloaded days into "you did not train". 400 ≈ two
// years at 4 sessions/week and matches useProgressData.ts, so home and Progress
// can never disagree on the same record.
const SESSION_HISTORY_LIMIT = 400;

interface DataContextValue {
  sessions: WorkoutSession[];
  loading: boolean;
  /**
   * True only until the FIRST load settles (success or error). Lets consumers
   * (e.g. the Dashboard) show a route-shaped skeleton on the genuine cold load
   * without flashing it on every subsequent refresh — `loading` flips on each
   * refresh, this latches off after the first resolve.
   */
  isFirstLoad: boolean;
  error: string | null;
  refreshData: () => Promise<void>;
}

const DataContext = createContext<DataContextValue | undefined>(undefined);

export const useData = () => {
  const context = use(DataContext);
  if (!context) {
    throw new Error('useData must be used within DataProvider');
  }
  return context;
};

interface DataProviderProps {
  children: ReactNode;
}

export const DataProvider: React.FC<DataProviderProps> = ({ children }) => {
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFirstLoad, setIsFirstLoad] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const initialLoadRef = useRef(false);
  const requestSeqRef = useRef(0);

  const loadData = useCallback(async () => {
    const requestSeq = ++requestSeqRef.current;
    try {
      logger.db.info('Loading session history from IndexedDB...');
      const loadedSessions = await getWorkoutSessions(SESSION_HISTORY_LIMIT);
      if (requestSeq === requestSeqRef.current) {
        setSessions(loadedSessions);
        setError(null);
        logger.db.info('Sessions loaded successfully', { sessions: loadedSessions.length });
      }
    } catch (err) {
      if (requestSeq === requestSeqRef.current) {
        logger.db.error('Failed to load data', err);
        setError(err instanceof Error ? err.message : 'Failed to load data');
      }
    }
  }, []);

  const refreshData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await loadData();
    } finally {
      setLoading(false);
    }
  }, [loadData]);

  useEffect(() => {
    if (initialLoadRef.current) return;
    initialLoadRef.current = true;

    // No `cancelled` cleanup guard here, on purpose: under StrictMode the first
    // mount's cleanup ran before loadData resolved, the remount was blocked by
    // initialLoadRef, and the skipped setLoading(false) left the dashboard
    // skeletons up forever. React 18 makes post-unmount setState a no-op, so
    // always clearing the flag is safe.
    (async () => {
      setLoading(true);
      setError(null);
      try {
        await loadData();
      } finally {
        setLoading(false);
        // Latch the cold-load flag off once — never flips back on for refreshes.
        setIsFirstLoad(false);
      }
    })();
  }, [loadData]);

  // Refresh sessions silently in the background whenever a workout is saved,
  // deleted, or reflected from the cloud / another tab — never flipping
  // `isFirstLoad` or flashing loading skeletons.
  useEffect(() => {
    let active = true;
    const unsubscribe = onWorkoutSaved(() => {
      if (active) {
        void loadData();
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadData]);

  const contextValue = useMemo(
    () => ({
      sessions,
      loading,
      isFirstLoad,
      error,
      refreshData,
    }),
    [sessions, loading, isFirstLoad, error, refreshData]
  );

  return <DataContext.Provider value={contextValue}>{children}</DataContext.Provider>;
};

export default DataContext;
