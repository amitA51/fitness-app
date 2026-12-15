// ============================================================================
// COACH PLATFORM — Weekly schedule types & row mapper
// ============================================================================

export const SCHEDULE_TABLE = 'workout_schedule';

export type ScheduleStatus = 'planned' | 'done' | 'skipped';

export interface ScheduledWorkout {
  id: string;
  coachId: string | null;
  userId: string;
  templateId: string | null;
  assignmentId: string | null;
  /** Local calendar date in YYYY-MM-DD format. */
  scheduledDate: string;
  title: string | null;
  status: ScheduleStatus;
  sessionId: string | null;
  completedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

/** Per-client planned/done split of today's scheduled workouts. */
export interface TodayScheduleCount {
  planned: number;
  done: number;
}

/** Per-client planned workouts of the trailing week that were not done. */
export interface WeekScheduleCount {
  /** Workouts the coach planned for the last 7 days, today excluded. */
  planned: number;
  /** Of those, how many are done (the roster's matching rule). */
  done: number;
  /** planned − done: their day passed and no session fulfilled them. */
  missed: number;
}

type Row = Record<string, unknown>;

/** Map a snake_case workout_schedule row to the camelCase domain shape. */
export const toScheduledWorkout = (r: Row): ScheduledWorkout => ({
  id: r.id as string,
  coachId: (r.coach_id as string | null) ?? null,
  userId: r.user_id as string,
  templateId: (r.template_id as string | null) ?? null,
  assignmentId: (r.assignment_id as string | null) ?? null,
  scheduledDate: r.scheduled_date as string,
  title: (r.title as string | null) ?? null,
  status: ((r.status as ScheduleStatus) ?? 'planned') as ScheduleStatus,
  sessionId: (r.session_id as string | null) ?? null,
  completedAt: (r.completed_at as string | null) ?? null,
  createdAt: r.created_at as string | undefined,
  updatedAt: r.updated_at as string | undefined,
});
