/**
 * In-memory tables for the fake-coach harness (see fakeSupabase.ts).
 *
 * One coach and six trainees, one per roster state the coach screens must
 * handle: active, at risk (last workout 10 days ago), inactive (20 days),
 * new (never trained), paused link, and an active trainee with no display
 * name. Rows use the real column names the services in src/services/coach
 * select, so a screen reads them exactly as it would read the server.
 *
 * Every timestamp is relative to `now`, so "10 days ago" stays 10 days ago
 * whenever the walk runs.
 */

export type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;

export const COACH_ID = 'c0ac0000-0000-4000-8000-000000000001';
export const COACH_EMAIL = 'coach.e2e@sparkos.test';
export const COACH_NAME = 'יעל ברק';

export const CLIENT = {
  active: '11111111-1111-4111-8111-111111111111',
  atRisk: '22222222-2222-4222-8222-222222222222',
  inactive: '33333333-3333-4333-8333-333333333333',
  fresh: '44444444-4444-4444-8444-444444444444',
  paused: '55555555-5555-4555-8555-555555555555',
  noName: '66666666-6666-4666-8666-666666666666',
} as const;

export const GROUP_ID = '9a000000-0000-4000-8000-000000000001';
export const PROGRAM_TEMPLATE_ID = '7e000000-0000-4000-8000-000000000001';
export const CHECK_IN_ID = 'c1000000-0000-4000-8000-000000000001';
/** Storage path of the one check-in photo; fakeSupabase serves an image for it. */
export const CHECK_IN_PHOTO_PATH = `${CLIENT.active}/${CHECK_IN_ID}/front.webp`;

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Local (Asia/Jerusalem) calendar date of a timestamp, YYYY-MM-DD. */
export function israelDate(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

let seq = 0;
/** Deterministic-looking UUID for generated rows (unique within one build). */
function uuid(prefix: string): string {
  seq += 1;
  const tail = seq.toString(16).padStart(12, '0');
  return `${prefix.padEnd(8, '0').slice(0, 8)}-0000-4000-8000-${tail}`;
}

interface StrengthSpec {
  name: string;
  muscle: string;
  sets: Array<[reps: number, weight: number]>;
}

function strengthExercise(spec: StrengthSpec, order: number, at: number): Row {
  return {
    id: uuid('ex'),
    exerciseId: `ex-${spec.name}`,
    exerciseName: spec.name,
    targetMuscle: spec.muscle,
    notes: '',
    restSeconds: 90,
    isCompleted: true,
    order,
    trackingType: 'weight_reps',
    sets: spec.sets.map(([reps, weight], i) => ({
      id: uuid('set'),
      setNumber: i + 1,
      reps,
      weight,
      rpe: null,
      isWarmup: false,
      isCompleted: true,
      notes: '',
      completedAt: new Date(at + (order * 10 + i) * 60_000).toISOString(),
    })),
  };
}

function runExercise(km: number, minutes: number, at: number): Row {
  return {
    id: uuid('ex'),
    exerciseId: 'cardio-run',
    exerciseName: 'ריצה',
    targetMuscle: 'cardio',
    notes: '',
    restSeconds: 0,
    isCompleted: true,
    order: 0,
    trackingType: 'cardio',
    cardioActivity: 'run',
    sets: [
      {
        id: uuid('set'),
        setNumber: 1,
        reps: 0,
        weight: 0,
        rpe: null,
        isWarmup: false,
        isCompleted: true,
        notes: '',
        completedAt: new Date(at + minutes * 60_000).toISOString(),
        duration: minutes * 60,
        distanceKm: km,
        avgHr: 152,
      },
    ],
  };
}

const UPPER: StrengthSpec[] = [
  {
    name: 'לחיצת חזה במוט',
    muscle: 'chest',
    sets: [
      [8, 60],
      [8, 60],
      [6, 65],
    ],
  },
  {
    name: 'חתירה בכבל',
    muscle: 'back',
    sets: [
      [10, 45],
      [10, 45],
      [10, 45],
    ],
  },
  {
    name: 'לחיצת כתפיים במשקולות',
    muscle: 'shoulders',
    sets: [
      [10, 14],
      [10, 14],
    ],
  },
];

const LOWER: StrengthSpec[] = [
  {
    name: 'סקוואט',
    muscle: 'legs',
    sets: [
      [5, 80],
      [5, 80],
      [5, 85],
    ],
  },
  {
    name: 'דדליפט רומני',
    muscle: 'hamstrings',
    sets: [
      [8, 60],
      [8, 60],
    ],
  },
];

function sessionRow(
  userId: string,
  daysAgo: number,
  title: string,
  exercises: Row[],
  now: number
): Row {
  const start = now - daysAgo * DAY - 3 * HOUR;
  const durationSec = 55 * 60;
  const volume = exercises.reduce((sum, ex) => {
    const sets = ex.sets as Array<{ reps: number; weight: number; isWarmup: boolean }>;
    return sum + sets.reduce((s, set) => s + (set.isWarmup ? 0 : set.reps * set.weight), 0);
  }, 0);
  return {
    id: uuid('5e'),
    user_id: userId,
    title,
    date: israelDate(start),
    start_time: new Date(start).toISOString(),
    end_time: new Date(start + durationSec * 1000).toISOString(),
    duration: durationSec,
    exercises,
    total_volume: volume,
    notes: null,
    created_at: new Date(start).toISOString(),
    updated_at: new Date(start + durationSec * 1000).toISOString(),
    deleted_at: null,
  };
}

function upper(userId: string, daysAgo: number, now: number): Row {
  const at = now - daysAgo * DAY - 3 * HOUR;
  return sessionRow(
    userId,
    daysAgo,
    'פלג גוף עליון',
    UPPER.map((s, i) => strengthExercise(s, i, at)),
    now
  );
}

function lower(userId: string, daysAgo: number, now: number): Row {
  const at = now - daysAgo * DAY - 3 * HOUR;
  return sessionRow(
    userId,
    daysAgo,
    'רגליים',
    LOWER.map((s, i) => strengthExercise(s, i, at)),
    now
  );
}

function run(userId: string, daysAgo: number, km: number, minutes: number, now: number): Row {
  const at = now - daysAgo * DAY - 3 * HOUR;
  return sessionRow(userId, daysAgo, 'ריצה', [runExercise(km, minutes, at)], now);
}

const iso = (ms: number): string => new Date(ms).toISOString();

function profile(id: string, name: string | null, role: 'coach' | 'trainee', created: number): Row {
  return {
    id,
    display_name: name,
    avatar_url: null,
    role,
    created_at: iso(created),
    updated_at: iso(created),
  };
}

function link(clientId: string, status: string, createdDaysAgo: number, now: number): Row {
  return {
    id: uuid('11'),
    coach_id: COACH_ID,
    client_id: clientId,
    status,
    consent_at: iso(now - createdDaysAgo * DAY),
    scopes: { workouts: true, nutrition: true, body: true },
    tags: [],
    created_at: iso(now - createdDaysAgo * DAY),
    updated_at: iso(now - createdDaysAgo * DAY),
  };
}

function message(
  clientId: string,
  fromCoach: boolean,
  body: string,
  minutesAgo: number,
  read: boolean,
  now: number
): Row {
  const at = now - minutesAgo * 60_000;
  return {
    id: uuid('3e'),
    coach_id: COACH_ID,
    client_id: clientId,
    sender_id: fromCoach ? COACH_ID : clientId,
    body,
    attachments: [],
    read_at: read ? iso(at + 60_000) : null,
    created_at: iso(at),
  };
}

/** A fresh, independent copy of every fixture table. */
export function buildCoachFixtures(now: number = Date.now()): Tables {
  seq = 0;
  const dayOffset = (d: number): string => israelDate(now + d * DAY);

  const profiles: Row[] = [
    profile(COACH_ID, COACH_NAME, 'coach', now - 200 * DAY),
    profile(CLIENT.active, 'דנה כהן', 'trainee', now - 90 * DAY),
    profile(CLIENT.atRisk, 'אורי לוי', 'trainee', now - 60 * DAY),
    profile(CLIENT.inactive, 'מיכל אברהם', 'trainee', now - 120 * DAY),
    profile(CLIENT.fresh, 'יוסי מזרחי', 'trainee', now - 2 * DAY),
    profile(CLIENT.paused, 'נועה פרץ', 'trainee', now - 150 * DAY),
    profile(CLIENT.noName, null, 'trainee', now - 30 * DAY),
  ];

  const coach_clients: Row[] = [
    link(CLIENT.active, 'active', 80, now),
    link(CLIENT.atRisk, 'active', 55, now),
    link(CLIENT.inactive, 'active', 110, now),
    link(CLIENT.fresh, 'active', 2, now),
    link(CLIENT.paused, 'paused', 140, now),
    link(CLIENT.noName, 'active', 25, now),
  ];

  const workout_sessions: Row[] = [
    // Active: three this week, a steady history before.
    upper(CLIENT.active, 1, now),
    run(CLIENT.active, 2, 6.2, 34, now),
    lower(CLIENT.active, 3, now),
    upper(CLIENT.active, 6, now),
    lower(CLIENT.active, 9, now),
    run(CLIENT.active, 11, 5, 29, now),
    upper(CLIENT.active, 13, now),
    lower(CLIENT.active, 16, now),
    upper(CLIENT.active, 20, now),
    // At risk: last workout 10 days ago.
    upper(CLIENT.atRisk, 10, now),
    lower(CLIENT.atRisk, 13, now),
    upper(CLIENT.atRisk, 17, now),
    // Inactive: last workout 20 days ago.
    lower(CLIENT.inactive, 20, now),
    upper(CLIENT.inactive, 24, now),
    // Paused link: trained a while back.
    upper(CLIENT.paused, 30, now),
    // No display name: trains.
    run(CLIENT.noName, 2, 4.1, 26, now),
    upper(CLIENT.noName, 5, now),
  ];

  const workout_templates: Row[] = [
    {
      id: uuid('7a'),
      user_id: CLIENT.active,
      name: 'פלג גוף עליון',
      description: 'יום A',
      exercises: [],
      created_at: iso(now - 40 * DAY),
      updated_at: iso(now - 40 * DAY),
      deleted_at: null,
    },
  ];

  const body_weight: Row[] = [0, 7, 14, 21, 28].map((d, i) => ({
    id: uuid('b0'),
    user_id: CLIENT.active,
    weight: 64.2 + i * 0.4,
    date: dayOffset(-d),
    notes: null,
    created_at: iso(now - d * DAY),
    updated_at: iso(now - d * DAY),
    deleted_at: null,
  }));

  const personal_records: Row[] = [
    {
      id: uuid('a0'),
      user_id: CLIENT.active,
      exercise_id: 'ex-סקוואט',
      exercise_name: 'סקוואט',
      weight: 85,
      reps: 5,
      date: dayOffset(-3),
      record_type: 'weight',
      created_at: iso(now - 3 * DAY),
      updated_at: iso(now - 3 * DAY),
      deleted_at: null,
    },
    {
      id: uuid('a0'),
      user_id: CLIENT.active,
      exercise_id: 'ex-לחיצת חזה במוט',
      exercise_name: 'לחיצת חזה במוט',
      weight: 65,
      reps: 6,
      date: dayOffset(-1),
      record_type: 'weight',
      created_at: iso(now - DAY),
      updated_at: iso(now - DAY),
      deleted_at: null,
    },
  ];

  const nutrition_logs: Row[] = [0, 1, 2, 3, 4].map((d) => ({
    id: uuid('0f'),
    user_id: CLIENT.active,
    date: dayOffset(-d),
    calories: 1850 + d * 40,
    protein: 120,
    carbs: 190,
    fat: 60,
    meals: [],
    notes: null,
    created_at: iso(now - d * DAY),
    updated_at: iso(now - d * DAY),
    deleted_at: null,
  }));

  const body_measurements: Row[] = [
    {
      id: uuid('be'),
      user_id: CLIENT.active,
      date: dayOffset(-7),
      measurements: { waist: 72, hips: 96, chest: 90 },
      notes: null,
      created_at: iso(now - 7 * DAY),
      updated_at: iso(now - 7 * DAY),
      deleted_at: null,
    },
  ];

  const scheduleRow = (
    userId: string,
    offset: number,
    title: string,
    status: 'planned' | 'done' | 'skipped'
  ): Row => ({
    id: uuid('5c'),
    coach_id: COACH_ID,
    user_id: userId,
    template_id: null,
    assignment_id: null,
    scheduled_date: dayOffset(offset),
    title,
    status,
    session_id: null,
    completed_at: status === 'done' ? iso(now + offset * DAY) : null,
    created_at: iso(now - 14 * DAY),
    updated_at: iso(now - 14 * DAY),
  });

  const workout_schedule: Row[] = [
    scheduleRow(CLIENT.active, -3, 'רגליים', 'done'),
    scheduleRow(CLIENT.active, -1, 'פלג גוף עליון', 'done'),
    scheduleRow(CLIENT.noName, 0, 'ריצה קלה', 'planned'),
    scheduleRow(CLIENT.active, 1, 'רגליים', 'planned'),
    scheduleRow(CLIENT.active, 3, 'פלג גוף עליון', 'planned'),
    scheduleRow(CLIENT.atRisk, -4, 'פלג גוף עליון', 'skipped'),
    scheduleRow(CLIENT.atRisk, 2, 'רגליים', 'planned'),
  ];

  const coach_program_templates: Row[] = [
    {
      id: PROGRAM_TEMPLATE_ID,
      coach_id: COACH_ID,
      name: 'מתחילים, 3 ימים בשבוע',
      description: 'גוף מלא, עלייה הדרגתית במשקל',
      days: [
        {
          name: 'יום A',
          exercises: [
            {
              exerciseName: 'סקוואט',
              exerciseId: 'ex-squat',
              targetMuscle: 'legs',
              sets: 3,
              reps: 8,
            },
            {
              exerciseName: 'לחיצת חזה במוט',
              exerciseId: 'ex-bench',
              targetMuscle: 'chest',
              sets: 3,
              reps: 8,
            },
          ],
        },
        {
          name: 'יום B',
          exercises: [
            {
              exerciseName: 'דדליפט רומני',
              exerciseId: 'ex-rdl',
              targetMuscle: 'hamstrings',
              sets: 3,
              reps: 10,
            },
            {
              exerciseName: 'ריצה',
              exerciseId: 'cardio-run',
              targetMuscle: 'cardio',
              sets: 1,
              reps: 0,
              minutes: 20,
              km: 3,
            },
          ],
        },
      ],
      created_at: iso(now - 30 * DAY),
      updated_at: iso(now - 5 * DAY),
    },
  ];

  const assignments: Row[] = [
    {
      id: uuid('a5'),
      coach_id: COACH_ID,
      client_id: CLIENT.active,
      group_id: null,
      kind: 'nutrition_target',
      title: 'יעד תזונה',
      payload: { calories: 2000, protein: 130 },
      template_id: null,
      schedule: null,
      status: 'active',
      created_at: iso(now - 20 * DAY),
      updated_at: iso(now - 20 * DAY),
    },
    {
      id: uuid('a5'),
      coach_id: COACH_ID,
      client_id: CLIENT.active,
      group_id: null,
      kind: 'program',
      title: 'מתחילים, 3 ימים בשבוע',
      payload: { programName: 'מתחילים, 3 ימים בשבוע', days: [] },
      template_id: null,
      schedule: null,
      status: 'active',
      created_at: iso(now - 15 * DAY),
      updated_at: iso(now - 15 * DAY),
    },
  ];

  const messages: Row[] = [
    message(CLIENT.active, true, 'איך הרגיש האימון אתמול?', 26 * 60, true, now),
    message(CLIENT.active, false, 'היה מעולה, הסקוואט הלך קל יותר', 25 * 60, true, now),
    message(CLIENT.active, true, 'מצוין. בשבוע הבא נעלה 2.5 ק"ג', 24 * 60, true, now),
    message(CLIENT.active, false, 'אפשר להזיז את האימון של מחר לשישי?', 40, false, now),
    message(CLIENT.atRisk, true, 'הכול בסדר? לא ראיתי אימון כבר שבוע', 3 * 24 * 60, true, now),
  ];

  const client_groups: Row[] = [
    {
      id: GROUP_ID,
      coach_id: COACH_ID,
      name: 'קבוצת בוקר',
      coach_last_read_at: iso(now - 2 * DAY),
      created_at: iso(now - 60 * DAY),
    },
  ];

  const client_group_members: Row[] = [CLIENT.active, CLIENT.atRisk, CLIENT.noName].map(
    (clientId) => ({
      group_id: GROUP_ID,
      client_id: clientId,
      last_read_at: iso(now - DAY),
      created_at: iso(now - 50 * DAY),
    })
  );

  const group_messages: Row[] = [
    {
      id: uuid('9e'),
      group_id: GROUP_ID,
      sender_id: COACH_ID,
      body: 'בוקר טוב! מחר נפגשים ב-7:00 בפארק',
      created_at: iso(now - 30 * HOUR),
    },
    {
      id: uuid('9e'),
      group_id: GROUP_ID,
      sender_id: CLIENT.active,
      body: 'אני מגיעה',
      created_at: iso(now - 5 * HOUR),
    },
  ];

  const check_ins: Row[] = [
    {
      id: CHECK_IN_ID,
      user_id: CLIENT.active,
      date: dayOffset(-2),
      weight: 64.2,
      mood: 4,
      energy: 3,
      notes: 'ישנתי פחות השבוע, אבל האימונים טובים',
      photos: [{ path: CHECK_IN_PHOTO_PATH, width: 600, height: 800 }],
      created_at: iso(now - 2 * DAY),
    },
  ];

  const coach_notes: Row[] = [
    {
      id: uuid('0e'),
      coach_id: COACH_ID,
      client_id: CLIENT.active,
      body: 'רגישות קלה בברך שמאל, להימנע מלאנג׳ים עמוקים',
      created_at: iso(now - 10 * DAY),
    },
  ];

  const reminders: Row[] = [
    {
      id: uuid('2e'),
      coach_id: COACH_ID,
      client_id: CLIENT.active,
      group_id: null,
      title: 'לשקול את עצמך',
      body: 'בבוקר, לפני ארוחה',
      schedule: { time: '08:00', days: [5] },
      created_at: iso(now - 12 * DAY),
    },
  ];

  const coach_invites: Row[] = [
    {
      id: uuid('1a'),
      coach_id: COACH_ID,
      email: 'new.trainee@example.com',
      code: 'K7M2QX',
      status: 'pending',
      client_id: null,
      expires_at: iso(now + 6 * DAY),
      created_at: iso(now - DAY),
    },
    {
      id: uuid('1a'),
      coach_id: COACH_ID,
      email: null,
      code: 'P4R8TZ',
      status: 'accepted',
      client_id: CLIENT.fresh,
      expires_at: iso(now + 5 * DAY),
      created_at: iso(now - 2 * DAY),
    },
  ];

  const audit_log: Row[] = [
    {
      id: uuid('ad'),
      actor_id: COACH_ID,
      subject_user_id: CLIENT.active,
      table_name: 'workout_schedule',
      action: 'insert',
      row_id: null,
      created_at: iso(now - 14 * DAY),
    },
  ];

  return {
    profiles,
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
    coach_subscriptions: [
      {
        coach_id: COACH_ID,
        plan: 'pro',
        seat_limit: 20,
        status: 'active',
        created_at: iso(now - 200 * DAY),
      },
    ],
    coach_clients,
    workout_sessions,
    workout_templates,
    body_weight,
    personal_records,
    nutrition_logs,
    body_measurements,
    workout_schedule,
    coach_program_templates,
    assignments,
    messages,
    client_groups,
    client_group_members,
    group_messages,
    check_ins,
    coach_notes,
    reminders,
    coach_invites,
    audit_log,
    push_subscriptions: [],
    coach_requests: [],
    // The coach is not an app operator: AdminGuard / NutritionGuard read this.
    app_admins: [],
    // The coach's OWN data, pulled by the normal sync on sign-in. Empty: this
    // coach does not train in the app. Listed so they are not logged as unknown.
    ai_conversations: [],
    personal_exercises: [],
    recovery_logs: [],
    user_settings: [],
    water_logs: [],
    // Gates that would otherwise cover every screen for a signed-in user.
    user_age_verification: [
      {
        user_id: COACH_ID,
        age_verified: true,
        parental_consent_status: 'not_required',
        created_at: iso(now - 200 * DAY),
      },
    ],
  };
}

/**
 * A coach approved a few minutes ago: only the rows approval writes
 * (`admin_assign_coach` / `become_coach`): profiles.role = 'coach', a
 * coach_profiles row with no business name, and the free 5-seat subscription.
 * No trainees, no programs, no invites, no groups, no messages. Every table
 * the full fixture knows is present and empty, so the walk logs no UNKNOWN
 * table for a read that is simply empty.
 */
export function buildEmptyCoachFixtures(now: number = Date.now()): Tables {
  const tables: Tables = {};
  for (const name of Object.keys(buildCoachFixtures(now))) tables[name] = [];
  const approved = now - 10 * 60_000;
  tables.profiles = [profile(COACH_ID, COACH_NAME, 'coach', approved)];
  tables.coach_profiles = [
    {
      id: COACH_ID,
      business_name: null,
      bio: null,
      settings: {},
      created_at: iso(approved),
      updated_at: iso(approved),
    },
  ];
  tables.coach_subscriptions = [
    {
      coach_id: COACH_ID,
      plan: 'free',
      seat_limit: 5,
      status: 'active',
      created_at: iso(approved),
    },
  ];
  tables.user_age_verification = [
    {
      user_id: COACH_ID,
      age_verified: true,
      parental_consent_status: 'not_required',
      created_at: iso(approved),
    },
  ];
  return tables;
}
