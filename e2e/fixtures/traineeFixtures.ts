/**
 * In-memory tables for the fake-trainee harness (see fakeSupabase.ts).
 *
 * One trainee linked to the coach of coachFixtures.ts, with everything a
 * coached trainee meets in a normal week: a workout the coach scheduled for
 * today (a real template with exercises, owned by the trainee as the coach's
 * writes make it), an assigned program, two unread coach messages, a weekly
 * check-in that is due (the last one was 10 days ago), and a coach note sent
 * as an assignment. A second, brand-new account walks the invite path: an
 * invite code for it is pending, nothing else exists yet.
 *
 * Rows use the real column names the services in src/services/coach select.
 * Every timestamp is relative to `now`.
 */

import { COACH_ID, COACH_NAME, type Row, type Tables, israelDate } from './coachFixtures';

export const TRAINEE_ID = '7a1ee000-0000-4000-8000-000000000001';
export const TRAINEE_EMAIL = 'trainee.e2e@sparkos.test';
export const TRAINEE_NAME = 'רון שגיא';

/** The account that signs up through the invite link during the walk. */
export const NEW_TRAINEE_ID = '7a1ee000-0000-4000-8000-000000000002';
export const NEW_TRAINEE_EMAIL = 'new.trainee.e2e@sparkos.test';
export const NEW_TRAINEE_NAME = 'שי לביא';

export const INVITE_CODE = 'AB12CD';

export const TODAY_TEMPLATE_ID = 'e2e7e000-0000-4000-8000-000000000001';
export const TODAY_SCHEDULE_ID = 'e2e5c000-0000-4000-8000-000000000001';
export const TODAY_WORKOUT_TITLE = 'יום A: גוף מלא';
export const LINK_ID = 'e2e11000-0000-4000-8000-000000000001';

/** The exercises of today's coach workout, in order. */
export const TODAY_EXERCISES = ['סקוואט', 'לחיצת חזה במוט'] as const;

const DAY = 86_400_000;
const HOUR = 3_600_000;
const iso = (ms: number): string => new Date(ms).toISOString();

function templateExercise(
  name: string,
  muscle: string,
  order: number,
  sets: number,
  reps: number
): Row {
  return {
    id: `e2e-tex-${order + 1}`,
    exerciseId: `e2e-ex-${order + 1}`,
    exerciseName: name,
    name,
    targetMuscle: muscle,
    muscleGroup: muscle,
    targetSets: sets,
    targetReps: reps,
    // No prescribed weight in this fixture. The program builder can write one
    // since batch 50 (ProgramBuilder.tsx "ק״ג" field, T-164); blank stays null.
    targetWeight: null,
    restSeconds: 90,
    order,
    notes: '',
  };
}

function profile(id: string, name: string, role: 'coach' | 'trainee', created: number): Row {
  return {
    id,
    display_name: name,
    avatar_url: null,
    role,
    created_at: iso(created),
    updated_at: iso(created),
  };
}

function message(fromCoach: boolean, body: string, minutesAgo: number, read: boolean, now: number) {
  const at = now - minutesAgo * 60_000;
  return {
    id: `e2e3e000-0000-4000-8000-${String(minutesAgo).padStart(12, '0')}`,
    coach_id: COACH_ID,
    client_id: TRAINEE_ID,
    sender_id: fromCoach ? COACH_ID : TRAINEE_ID,
    body,
    attachments: [],
    read_at: read ? iso(at + 60_000) : null,
    created_at: iso(at),
  };
}

/** A fresh, independent copy of every fixture table. */
export function buildTraineeFixtures(now: number = Date.now()): Tables {
  const dayOffset = (d: number): string => israelDate(now + d * DAY);

  const workout_templates: Row[] = [
    {
      id: TODAY_TEMPLATE_ID,
      user_id: TRAINEE_ID,
      name: TODAY_WORKOUT_TITLE,
      description: 'מהתוכנית של המאמן',
      exercises: [
        templateExercise(TODAY_EXERCISES[0], 'legs', 0, 3, 8),
        templateExercise(TODAY_EXERCISES[1], 'chest', 1, 3, 8),
      ],
      last_used: null,
      times_used: 0,
      is_favorite: false,
      muscle_groups: ['legs', 'chest'],
      is_builtin: false,
      created_at: iso(now - 5 * DAY),
      updated_at: iso(now - 5 * DAY),
      deleted_at: null,
      updated_by: COACH_ID,
    },
  ];

  const workout_schedule: Row[] = [
    {
      id: TODAY_SCHEDULE_ID,
      coach_id: COACH_ID,
      user_id: TRAINEE_ID,
      template_id: TODAY_TEMPLATE_ID,
      assignment_id: null,
      scheduled_date: dayOffset(0),
      title: TODAY_WORKOUT_TITLE,
      status: 'planned',
      session_id: null,
      completed_at: null,
      created_at: iso(now - 5 * DAY),
      updated_at: iso(now - 5 * DAY),
    },
    {
      id: 'e2e5c000-0000-4000-8000-000000000002',
      coach_id: COACH_ID,
      user_id: TRAINEE_ID,
      template_id: TODAY_TEMPLATE_ID,
      assignment_id: null,
      scheduled_date: dayOffset(2),
      title: TODAY_WORKOUT_TITLE,
      status: 'planned',
      session_id: null,
      completed_at: null,
      created_at: iso(now - 5 * DAY),
      updated_at: iso(now - 5 * DAY),
    },
  ];

  const assignments: Row[] = [
    {
      id: 'e2ea5000-0000-4000-8000-000000000001',
      coach_id: COACH_ID,
      client_id: TRAINEE_ID,
      group_id: null,
      kind: 'program',
      title: 'מתחילים, 3 ימים בשבוע',
      payload: {
        programName: 'מתחילים, 3 ימים בשבוע',
        days: [{ templateId: TODAY_TEMPLATE_ID, name: TODAY_WORKOUT_TITLE }],
      },
      template_id: TODAY_TEMPLATE_ID,
      schedule: null,
      status: 'active',
      created_at: iso(now - 5 * DAY),
      updated_at: iso(now - 5 * DAY),
    },
    {
      id: 'e2ea5000-0000-4000-8000-000000000002',
      coach_id: COACH_ID,
      client_id: TRAINEE_ID,
      group_id: null,
      kind: 'note',
      title: 'לפני האימון',
      payload: { text: 'חממו את הברכיים 5 דקות לפני הסקוואט, ושמרו על גב ישר.' },
      template_id: null,
      schedule: null,
      status: 'active',
      created_at: iso(now - 2 * DAY),
      updated_at: iso(now - 2 * DAY),
    },
  ];

  const messages: Row[] = [
    message(false, 'היי, הצטרפתי. מתי מתחילים?', 3 * 24 * 60, true, now),
    message(true, 'ברוך הבא! שלחתי לך תוכנית לשלושה ימים בשבוע', 3 * 24 * 60 - 30, true, now),
    message(true, 'קבעתי לך להיום את יום A. ספר לי איך הלך', 90, false, now),
    message(true, 'ואל תשכח את הצ׳ק-אין השבועי', 85, false, now),
  ];

  const check_ins: Row[] = [
    {
      id: 'e2ec1000-0000-4000-8000-000000000001',
      user_id: TRAINEE_ID,
      date: dayOffset(-10),
      weight: 78.4,
      mood: 4,
      energy: 3,
      notes: null,
      photos: [],
      created_at: iso(now - 10 * DAY),
    },
  ];

  const ageVerified = (userId: string): Row => ({
    user_id: userId,
    age_verified: true,
    parental_consent_status: 'not_required',
    created_at: iso(now - 30 * DAY),
  });

  return {
    profiles: [
      profile(COACH_ID, COACH_NAME, 'coach', now - 200 * DAY),
      profile(TRAINEE_ID, TRAINEE_NAME, 'trainee', now - 30 * DAY),
      profile(NEW_TRAINEE_ID, NEW_TRAINEE_NAME, 'trainee', now - HOUR),
    ],
    coach_profiles: [
      {
        id: COACH_ID,
        business_name: 'סטודיו יעל',
        bio: 'אימון כוח ותזונה',
        settings: {},
        created_at: iso(now - 200 * DAY),
        updated_at: iso(now - 20 * DAY),
      },
    ],
    coach_clients: [
      {
        id: LINK_ID,
        coach_id: COACH_ID,
        client_id: TRAINEE_ID,
        status: 'active',
        consent_at: iso(now - 20 * DAY),
        scopes: { workouts: true, nutrition: true, body: true },
        tags: [],
        created_at: iso(now - 20 * DAY),
        updated_at: iso(now - 20 * DAY),
      },
    ],
    coach_invites: [
      {
        id: 'e2e1a000-0000-4000-8000-000000000001',
        coach_id: COACH_ID,
        email: null,
        code: INVITE_CODE,
        status: 'pending',
        client_id: null,
        expires_at: iso(now + 6 * DAY),
        created_at: iso(now - HOUR),
      },
    ],
    workout_templates,
    workout_schedule,
    assignments,
    messages,
    check_ins,
    // Private to the coach: the trainee's screens must never read it.
    coach_notes: [],
    client_groups: [],
    client_group_members: [],
    group_messages: [],
    reminders: [],
    audit_log: [],
    coach_subscriptions: [],
    coach_requests: [],
    push_subscriptions: [],
    app_admins: [],
    // The trainee's own synced data. A short history so home is not empty.
    workout_sessions: [],
    personal_exercises: [],
    body_weight: [],
    body_measurements: [],
    personal_records: [],
    recovery_logs: [],
    nutrition_logs: [],
    user_settings: [],
    ai_conversations: [],
    water_logs: [],
    user_age_verification: [ageVerified(TRAINEE_ID), ageVerified(NEW_TRAINEE_ID)],
  };
}
