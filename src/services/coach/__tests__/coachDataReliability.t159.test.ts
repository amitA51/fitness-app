import { beforeEach, describe, expect, it, vi } from 'vitest';

// T-159: coach data that stays right as rosters grow.
//  - the roster activity read is bounded, paged and counts completed sessions only,
//    and still knows the last workout of a trainee who stopped long ago;
//  - CoachHome's schedule signals and the roster judge "done" by ONE rule;
//  - days without a workout are calendar days on both screens;
//  - CoachHome and the roster agree for every e2e fixture trainee.

const holder = vi.hoisted(() => ({ db: null as null | { from: (t: string) => unknown } }));

vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: vi.fn(() => true),
  supabase: { from: (table: string) => holder.db?.from(table) },
}));

vi.mock('../../supabaseAuth', () => ({
  getCurrentUser: vi.fn(async () => ({ id: 'coach-1' })),
}));

import { buildCoachFixtures } from '../../../../e2e/fixtures/coachFixtures';
import type { CoachClient } from '../../../types/coach';
import {
  type ClientOverviewRow,
  type RosterEntry,
  clientStatusMeta,
  computeClientAnalytics,
  computeRosterStanding,
  getClientsOverview,
  getClientsRoster,
  getScheduledTodayByClient,
  getWeekScheduleByClient,
  rosterBucketMeta,
  summarizeRoster,
} from '../coachAnalytics';
import { ACTIVITY_WINDOW_DAYS, getClientsActivity } from '../coachApi';
import { type FakeCoachDb, type Row, createFakeCoachDb } from './fakeCoachDb';

const DAY = 86_400_000;
// Wednesday 28 Oct 2026, noon local. Its week opened on Sunday the 25th.
const NOW = new Date(2026, 9, 28, 12, 0, 0).getTime();

let db: FakeCoachDb;
const useTables = (tables: Record<string, Row[]>) => {
  db = createFakeCoachDb(tables);
  holder.db = db;
};

beforeEach(() => {
  useTables({});
});

/** Local time `offset` days from NOW's date at hh:mm, as ISO. */
const at = (offset: number, hh = 18, mm = 0) =>
  new Date(2026, 9, 28 + offset, hh, mm, 0).toISOString();
/** YYYY-MM-DD `offset` days from NOW's local date. */
const dateAt = (offset: number) => {
  const d = new Date(2026, 9, 28 + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

let seq = 0;
const session = (userId: string, startTime: string, extra: Row = {}): Row => {
  seq += 1;
  return {
    id: `s-${String(seq).padStart(6, '0')}`,
    user_id: userId,
    start_time: startTime,
    end_time: startTime,
    total_volume: 100,
    status: 'completed',
    deleted_at: null,
    ...extra,
  };
};
const scheduleRow = (userId: string, offset: number, status = 'planned'): Row => {
  seq += 1;
  return {
    id: `w-${String(seq).padStart(6, '0')}`,
    user_id: userId,
    scheduled_date: dateAt(offset),
    status,
    assignment_id: null,
  };
};
const client = (clientId: string, joinedDaysAgo = 90): CoachClient => ({
  id: `link-${clientId}`,
  coachId: 'coach-1',
  clientId,
  status: 'active',
  consentAt: new Date(NOW - joinedDaysAgo * DAY).toISOString(),
  scopes: {},
  tags: [],
});

// ---------------------------------------------------------------------------
// Brief items 1 + 6: the bounded, paged, completed-only activity read
// ---------------------------------------------------------------------------

describe('getClientsActivity on a 1,500-row history', () => {
  // 30 trainees x 50 daily workouts = 1,500 rows. The 36-day window alone holds
  // 30 x 37 = 1,110 of them, more than one 1,000-row page.
  const TRAINEES = Array.from({ length: 30 }, (_, i) => `t${String(i).padStart(2, '0')}`);
  const windowStart = new Date(2026, 9, 28 - ACTIVITY_WINDOW_DAYS).toISOString();

  function buildHistory(): Row[] {
    const rows: Row[] = [];
    for (const id of TRAINEES) for (let d = 0; d < 50; d++) rows.push(session(id, at(-d, 7)));
    return rows;
  }

  it('keeps every completed workout of the window across pages, and nothing older', async () => {
    const rows = buildHistory();
    expect(rows).toHaveLength(1500);
    useTables({ workout_sessions: rows });

    const result = await getClientsActivity(TRAINEES, NOW);

    for (const id of TRAINEES) {
      const expected = rows
        .filter((r) => r.user_id === id && String(r.start_time) >= windowStart)
        .map((r) => r.start_time)
        .sort()
        .reverse();
      expect(result[id]?.map((s) => s.startTime)).toEqual(expected);
      expect(expected).toHaveLength(37);
      // The 30-day signals read whole: 7 workouts in the last 7 days, 4 full weeks.
      const analytics = computeClientAnalytics(result[id] ?? [], undefined, NOW);
      expect(analytics.sessionsLast7).toBe(7);
      expect(analytics.volumeByWeek).toEqual([700, 700, 700, 700]);
      expect(analytics.daysSinceActivity).toBe(0);
    }
    const pages = db.queries.filter((q) => q.calls.some((c) => c.method === 'range'));
    expect(pages.map((q) => q.calls.find((c) => c.method === 'range')?.args)).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    // Bounded on the server, not filtered after a full read.
    expect(pages[0]?.calls).toContainEqual({ method: 'gte', args: ['start_time', windowStart] });
    // Everyone trained in the window: no last-workout lookups.
    expect(db.queries).toHaveLength(2);
  });

  it('still knows the last workout of a trainee who stopped 60 days ago', async () => {
    const rows = [
      ...buildHistory(),
      session('stopped', at(-90)),
      session('stopped', at(-75)),
      session('stopped', at(-60)),
    ];
    useTables({ workout_sessions: rows });

    const result = await getClientsActivity([...TRAINEES, 'stopped', 'never'], NOW);

    expect(result.stopped?.map((s) => s.startTime)).toEqual([at(-60)]);
    expect(result.never).toEqual([]);
    const analytics = computeClientAnalytics(result.stopped ?? [], undefined, NOW);
    expect(analytics.daysSinceActivity).toBe(60);
    expect(analytics.level).toBe('inactive');
    const standing = computeRosterStanding({
      sessions: result.stopped ?? [],
      schedule: [],
      now: NOW,
    });
    expect(standing.reason).toBe('ללא אימון 60 ימים');
    // One single-row read per idle trainee, and only for them.
    const lookups = db.queries.filter((q) => q.calls.some((c) => c.method === 'limit'));
    expect(lookups.map((q) => q.calls.find((c) => c.method === 'eq')?.args)).toEqual([
      ['user_id', 'stopped'],
      ['user_id', 'never'],
    ]);
    expect(lookups[0]?.calls).toContainEqual({ method: 'limit', args: [1] });
  });

  it('counts completed sessions only: not in progress, cancelled or deleted', async () => {
    useTables({
      workout_sessions: [
        session('a', at(-1), { status: 'active', end_time: null }),
        session('a', at(-2), { status: 'cancelled' }),
        session('a', at(-3), { deleted_at: at(-1) }),
        // Rows from before the status column, and coach-logged rows, carry no
        // status: an end time makes them a workout, no end time does not.
        session('a', at(-4), { status: null, end_time: null }),
        session('a', at(-5), { status: null }),
        session('a', at(-6)),
        // The last-workout read applies the same rule.
        session('b', at(-50), { status: 'cancelled' }),
        session('b', at(-70)),
      ],
    });

    const result = await getClientsActivity(['a', 'b'], NOW);

    expect(result.a?.map((s) => s.startTime)).toEqual([at(-5), at(-6)]);
    expect(result.b?.map((s) => s.startTime)).toEqual([at(-70)]);
  });

  it('throws when either read fails, so the roster shows an error, not "all calm"', async () => {
    db.failTable('workout_sessions', 'activity boom');
    await expect(getClientsActivity(['a'], NOW)).rejects.toThrow('activity boom');
  });
});

// ---------------------------------------------------------------------------
// Brief item 2: ONE done rule for CoachHome's schedule signals and the roster
// ---------------------------------------------------------------------------

describe('one done rule on both screens', () => {
  // The trainee's save never flips a row to done, so every row below is
  // 'planned' or 'skipped' unless the coach marked it.
  function tables(): Record<string, Row[]> {
    return {
      workout_sessions: [
        // a: trained Mon (planned Mon) and today (planned today).
        session('a', at(-2)),
        session('a', at(0, 8)),
        // b: planned Tue, trained Mon instead (same week) -> done; planned last
        //    Thu, nothing that week -> missed.
        session('b', at(-2)),
        // c: skipped Sat, nothing -> missed; a coach-marked row -> done.
      ],
      workout_schedule: [
        scheduleRow('a', -2),
        scheduleRow('a', 0),
        scheduleRow('b', -1),
        scheduleRow('b', -6),
        scheduleRow('c', -4, 'skipped'),
        scheduleRow('c', -3, 'done'),
        scheduleRow('c', 0),
      ],
    };
  }

  it('CoachHome counts a planned workout done when a session landed', async () => {
    useTables(tables());

    const today = await getScheduledTodayByClient(['a', 'b', 'c'], new Date(NOW));
    // Status alone would read a: {planned: 1, done: 0}.
    expect(today).toEqual({ a: { planned: 0, done: 1 }, c: { planned: 1, done: 0 } });

    const week = await getWeekScheduleByClient(['a', 'b', 'c'], new Date(NOW));
    expect(week).toEqual({
      a: { planned: 1, done: 1, missed: 0 },
      b: { planned: 2, done: 1, missed: 1 },
      c: { planned: 2, done: 1, missed: 1 },
    });
  });

  it('does not call a make-up session earlier in the week "trained today"', async () => {
    useTables({
      // Planned today (Wed); last trained Mon, which no other plan used.
      workout_sessions: [session('d', at(-2))],
      workout_schedule: [scheduleRow('d', 0)],
    });
    const today = await getScheduledTodayByClient(['d'], new Date(NOW));
    // The plan is still due today: "כבר התאמנו" must not count this trainee.
    expect(today).toEqual({ d: { planned: 1, done: 0 } });
  });

  it('gives the same verdict the roster gives for the same week', async () => {
    useTables(tables());
    const ids = ['a', 'b', 'c'];

    const week = await getWeekScheduleByClient(ids, new Date(NOW));
    const roster = await getClientsRoster(
      ids.map((id) => client(id)),
      NOW
    );

    for (const entry of roster) {
      const a7 = entry.standing.adherence7;
      const home = week[entry.client.clientId] ?? { planned: 0, done: 0, missed: 0 };
      expect({ planned: home.planned, done: home.done }).toEqual({
        planned: a7.due,
        done: a7.completed,
      });
      expect(home.missed).toBe(a7.due - a7.completed);
    }
  });

  it('reads an empty roster without a query and a failure as no data', async () => {
    expect(await getScheduledTodayByClient([], new Date(NOW))).toEqual({});
    expect(await getWeekScheduleByClient([], new Date(NOW))).toEqual({});
    expect(db.queries).toHaveLength(0);

    db.failTable('workout_schedule', 'boom');
    expect(await getScheduledTodayByClient(['a'], new Date(NOW))).toEqual({});
    expect(await getWeekScheduleByClient(['a'], new Date(NOW))).toEqual({});
  });
});

// ---------------------------------------------------------------------------
// Brief item 5: calendar days at the midnight boundary
// ---------------------------------------------------------------------------

describe('days without a workout are calendar days on both screens', () => {
  const lastAt = (daysBack: number) => [
    { startTime: new Date(2026, 9, 28 - daysBack, 23, 59, 0).toISOString(), totalVolume: 100 },
  ];
  // Two minutes after the workout's day ended.
  const justAfterMidnight = new Date(2026, 9, 28, 0, 1, 0).getTime();

  it('a workout at 23:59 is "yesterday" at 00:01', () => {
    const sessions = lastAt(1);
    const home = computeClientAnalytics(sessions, undefined, justAfterMidnight);
    const roster = computeRosterStanding({ sessions, schedule: [], now: justAfterMidnight });
    expect(home.daysSinceActivity).toBe(1);
    expect(roster.reason).toBe('אימון אחרון אתמול');
  });

  it('7 calendar days reads "needs attention" on both, though under 7 x 24 hours passed', () => {
    const sessions = lastAt(7);
    const home = computeClientAnalytics(sessions, undefined, justAfterMidnight);
    const roster = computeRosterStanding({ sessions, schedule: [], now: justAfterMidnight });
    expect(home.daysSinceActivity).toBe(7);
    expect(home.level).toBe('at_risk');
    expect(roster.bucket).toBe('attention');
    expect(clientStatusMeta(home.level).label).toBe(rosterBucketMeta(roster.bucket).label);
    expect(roster.reason).toBe('ללא אימון 7 ימים');
  });

  it('14 calendar days reads "at risk" on both', () => {
    const sessions = lastAt(14);
    const home = computeClientAnalytics(sessions, undefined, justAfterMidnight);
    const roster = computeRosterStanding({ sessions, schedule: [], now: justAfterMidnight });
    expect(home.level).toBe('inactive');
    expect(roster.bucket).toBe('at_risk');
    expect(clientStatusMeta(home.level).label).toBe(rosterBucketMeta(roster.bucket).label);
  });

  it('ignores a session stamped after now, as the roster does', () => {
    const sessions = [
      { startTime: new Date(NOW + 5 * 60_000).toISOString(), totalVolume: 100 },
      { startTime: at(-3), totalVolume: 100 },
    ];
    expect(computeClientAnalytics(sessions, undefined, NOW).daysSinceActivity).toBe(3);
    expect(computeRosterStanding({ sessions, schedule: [], now: NOW }).reason).toBe(
      'אימון אחרון לפני 3 ימים'
    );
  });
});

// ---------------------------------------------------------------------------
// The e2e fixture roster: CoachHome and the roster agree for every trainee
// ---------------------------------------------------------------------------

/** The number of days a roster reason states, or null when it states none. */
function daysInReason(reason: string): number | null {
  if (reason.includes('היום')) return 0;
  if (reason.includes('אתמול')) return 1;
  if (reason.includes('יומיים')) return 2;
  const match = /(\d+) ימים/.exec(reason);
  return match ? Number(match[1]) : null;
}

function fixtureClients(tables: Record<string, Row[]>): CoachClient[] {
  return (tables.coach_clients ?? [])
    .filter((link) => link.status === 'active')
    .map((link) => ({
      id: String(link.id),
      coachId: String(link.coach_id),
      clientId: String(link.client_id),
      status: 'active',
      consentAt: String(link.consent_at),
      scopes: {},
      tags: [],
      createdAt: String(link.created_at),
    }));
}

describe('CoachHome and the roster agree on the e2e fixture trainees', () => {
  // Early morning, midday and late evening: the 24-hour count used to differ
  // from the calendar count by one depending on the hour.
  it.each([
    ['00:30', new Date(2026, 9, 28, 0, 30).getTime()],
    ['12:00', NOW],
    ['23:30', new Date(2026, 9, 28, 23, 30).getTime()],
  ])('at %s', async (_label, now) => {
    const tables = buildCoachFixtures(now);
    useTables(tables);
    const clients = fixtureClients(tables);
    expect(clients.length).toBeGreaterThanOrEqual(5);

    const home: ClientOverviewRow[] = await getClientsOverview(clients, undefined, now);
    const roster: RosterEntry[] = await getClientsRoster(clients, now);
    const week = await getWeekScheduleByClient(
      clients.map((c) => c.clientId),
      new Date(now)
    );

    const rosterById = new Map(roster.map((r) => [r.client.clientId, r]));
    let daysCompared = 0;
    for (const row of home) {
      const entry = rosterById.get(row.client.clientId);
      expect(entry, row.client.clientId).toBeDefined();
      if (!entry) continue;
      const { analytics } = row;
      const { standing } = entry;
      // Same number of days without a workout, wherever the reason states one.
      const rosterDays = daysInReason(standing.reason);
      if (analytics.daysSinceActivity !== null && rosterDays !== null) {
        expect(rosterDays, standing.reason).toBe(analytics.daysSinceActivity);
        daysCompared += 1;
      }
      // A trainee CoachHome lists for attention carries the roster's words.
      if (analytics.level === 'at_risk' || analytics.level === 'inactive') {
        expect(clientStatusMeta(analytics.level).label).toBe(
          rosterBucketMeta(standing.bucket).label
        );
      }
      // Same missed count.
      const w = week[row.client.clientId];
      expect(w?.missed ?? 0).toBe(standing.adherence7.due - standing.adherence7.completed);
    }
    // Same headcount needing the coach.
    expect(summarizeRoster(home).needsAttention).toBe(
      roster.filter((r) => r.standing.bucket !== 'on_track').length
    );
    // Every trainee who trained had a day count to compare (not a vacuous pass).
    expect(daysCompared).toBe(home.filter((r) => r.analytics.daysSinceActivity !== null).length);
    expect(daysCompared).toBeGreaterThanOrEqual(4);
  });
});
