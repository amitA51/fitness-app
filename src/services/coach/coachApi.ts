// ============================================================================
// COACH PLATFORM — coachApi facade (the coach-side data path)
// ============================================================================
// Direct-to-Supabase reads/writes of a TRAINEE's data, parameterized by
// clientId. Re-exports 100% of reader and writer symbols cleanly.

export {
  ACTIVITY_WINDOW_DAYS,
  COMPLETED_SESSION_FILTER,
  type ClientActivity,
  extractSessionAvgRpe,
  getClientBodyWeight,
  getClientMeasurements,
  getClientNutrition,
  getClientPRs,
  getClientSessions,
  getClientTemplates,
  getClientsActivity,
  getClientsCompletedSessionsSince,
} from './coachApiReaders';
export {
  type ClientBodyWeightInput,
  type ClientNutritionInput,
  createClientSession,
  deleteClientNutritionLog,
  deleteClientSession,
  deleteClientTemplate,
  updateClientSession,
  upsertClientBodyWeight,
  upsertClientNutritionLog,
  upsertClientTemplate,
} from './coachApiWriters';
