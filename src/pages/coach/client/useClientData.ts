// ============================================================================
// CLIENT 360 — consolidated data hook (Fresh Steel / Obsidian)
// ============================================================================
// ONE loader that replaces the 9 scattered useAsyncData calls the old
// ClientDetail had. Each domain keeps its own useAsyncData (so per-domain reload
// + error stay granular and the edit sheets can refresh just their slice), but
// the orchestrator consumes a single typed object. `isLoading` reflects only the
// few critical loads (link + analytics + recent sessions) so the shell renders
// fast and lists fill in.

import { listCoachAssignments } from '../../../services/coach/assignmentService';
import { type CheckIn, listCheckIns } from '../../../services/coach/checkInService';
import { type ClientAnalytics, getClientAnalytics } from '../../../services/coach/coachAnalytics';
import {
  getClientBodyWeight,
  getClientMeasurements,
  getClientNutrition,
  getClientPRs,
  getClientSessions,
} from '../../../services/coach/coachApi';
import { getClientLink } from '../../../services/coach/relationshipService';
import type {
  BodyMeasurement,
  NutritionLog,
  PersonalRecordRow,
} from '../../../services/supabaseSyncMappers';
import type { BodyWeightEntry, WorkoutSession } from '../../../types';
import type { Assignment, CoachClient } from '../../../types/coach';
import { useAsyncData } from '../useAsyncData';

/** How many recent sessions the Training tab lists. */
const RECENT_SESSIONS_LIMIT = 10;
/** Trailing days of nutrition logs the Nutrition tab shows. */
const NUTRITION_DAYS = 7;

export interface ClientData {
  link: CoachClient | null;
  analytics: ClientAnalytics | null;
  sessions: WorkoutSession[];
  weights: BodyWeightEntry[];
  measurements: BodyMeasurement[];
  prs: PersonalRecordRow[];
  nutrition: NutritionLog[];
  checkIns: CheckIn[];
  assignments: Assignment[];
  /** Critical-path loading (link + analytics + recent sessions). */
  isLoading: boolean;
  /** Any critical load failed. */
  error: string | null;
  /** Reload the critical surfaces (link, analytics, sessions). */
  reload: () => void;
  reloadSessions: () => void;
  reloadNutrition: () => void;
  reloadWeights: () => void;
  reloadCheckIns: () => void;
  reloadAssignments: () => void;
  // Per-domain load state so every Client-360 list can show its own
  // loading/error/empty cycle (the reads run with throwOnError so a failed
  // fetch is distinguishable from "no data").
  sessionsLoading: boolean;
  sessionsError: string | null;
  nutritionLoading: boolean;
  nutritionError: string | null;
  weightsLoading: boolean;
  weightsError: string | null;
  measurementsLoading: boolean;
  measurementsError: string | null;
  reloadMeasurements: () => void;
  prsLoading: boolean;
  prsError: string | null;
  reloadPrs: () => void;
  checkInsLoading: boolean;
  checkInsError: string | null;
  assignmentsLoading: boolean;
  assignmentsError: string | null;
}

/**
 * Load every Client-360 domain for `clientId`. Per-domain useAsyncData keeps the
 * reloads independent so an edit sheet refreshes only its slice.
 */
export function useClientData(clientId: string): ClientData {
  // `[clientId]` deps everywhere: navigating between clients must re-fetch
  // instead of showing the previous client's data. throwOnError on every
  // reader so domain error banners actually fire instead of fake empty states.
  const linkQ = useAsyncData(() => getClientLink(clientId), null, [clientId]);
  const analyticsQ = useAsyncData(
    () => getClientAnalytics(clientId, undefined, { throwOnError: true }),
    null,
    [clientId]
  );
  const sessionsQ = useAsyncData(
    () => getClientSessions(clientId, RECENT_SESSIONS_LIMIT, { throwOnError: true }),
    [],
    [clientId]
  );
  const weightsQ = useAsyncData(
    () => getClientBodyWeight(clientId, { throwOnError: true }),
    [],
    [clientId]
  );
  const measurementsQ = useAsyncData(
    () => getClientMeasurements(clientId, { throwOnError: true }),
    [],
    [clientId]
  );
  const prsQ = useAsyncData(() => getClientPRs(clientId, { throwOnError: true }), [], [clientId]);
  const nutritionQ = useAsyncData(
    () => getClientNutrition(clientId, NUTRITION_DAYS, { throwOnError: true }),
    [],
    [clientId]
  );
  const checkInsQ = useAsyncData(() => listCheckIns(clientId), [], [clientId]);
  const assignmentsQ = useAsyncData(
    () => listCoachAssignments(clientId, { throwOnError: true }),
    [],
    [clientId]
  );

  const reload = () => {
    linkQ.reload();
    analyticsQ.reload();
    sessionsQ.reload();
  };

  return {
    link: linkQ.data,
    analytics: analyticsQ.data,
    sessions: sessionsQ.data,
    weights: weightsQ.data,
    measurements: measurementsQ.data,
    prs: prsQ.data,
    nutrition: nutritionQ.data,
    checkIns: checkInsQ.data,
    assignments: assignmentsQ.data,
    isLoading: linkQ.loading || analyticsQ.loading || sessionsQ.loading,
    error: linkQ.error ?? analyticsQ.error ?? sessionsQ.error,
    reload,
    reloadSessions: sessionsQ.reload,
    reloadNutrition: nutritionQ.reload,
    reloadWeights: weightsQ.reload,
    reloadCheckIns: checkInsQ.reload,
    reloadAssignments: assignmentsQ.reload,
    sessionsLoading: sessionsQ.loading,
    sessionsError: sessionsQ.error,
    nutritionLoading: nutritionQ.loading,
    nutritionError: nutritionQ.error,
    weightsLoading: weightsQ.loading,
    weightsError: weightsQ.error,
    measurementsLoading: measurementsQ.loading,
    measurementsError: measurementsQ.error,
    reloadMeasurements: measurementsQ.reload,
    prsLoading: prsQ.loading,
    prsError: prsQ.error,
    reloadPrs: prsQ.reload,
    checkInsLoading: checkInsQ.loading,
    checkInsError: checkInsQ.error,
    assignmentsLoading: assignmentsQ.loading,
    assignmentsError: assignmentsQ.error,
  };
}
