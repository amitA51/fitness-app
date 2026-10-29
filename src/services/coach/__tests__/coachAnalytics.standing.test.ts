import { beforeEach, describe, expect, it, vi } from 'vitest';

// T-152 roster standing: adherence over 7 / 30 days, the program end, and the
// on track / needs attention / at risk bucket with its plain-Hebrew reason.

const mocks = vi.hoisted(() => {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const pages: Array<{ data: unknown; error: unknown }> = [];
  function makeBuilder() {
    const builder: Record<string, unknown> = {};
    for (const method of ['select', 'in', 'gte', 'order']) {
      builder[method] = (...args: unknown[]) => {
        calls.push({ method, args });
        return builder;
      };
    }
    builder.range = (...args: unknown[]) => {
      calls.push({ method: 'range', args });
      return Promise.resolve(pages.shift() ?? { data: [], error: null });
    };
    return builder;
  }
  return {
    calls,
    pages,
    mockFrom: vi.fn((_table: string) => makeBuilder()),
    activity: vi.fn(),
  };
});

vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: vi.fn(() => true),
  supabase: { from: mocks.mockFrom },
}));

vi.mock('../coachApi', () => ({
  getClientSessions: vi.fn(),
  getClientNutrition: vi.fn(),
  getClientsActivity: (ids: string[]) => mocks.activity(ids),
}));

import type { CoachClient } from '../../../types/coach';
import {
  type Adherence,
  type ScheduleEntry,
  type StandingSignals,
  classifyStanding,
  computeAdherence,
  computeRosterStanding,
  getClientsRoster,
  matchScheduledWorkouts,
  programEndsInDays,
  rosterBucketMeta,
} from '../coachAnalytics';

// Wednesday 28 Oct 2026, noon local. Its week opened on Sunday the 25th.
const NOW = new Date(2026, 9, 28, 12, 0, 0).getTime();

/** YYYY-MM-DD `offset` days from NOW's local date (negative = past). */
const dateAt = (offset: number) => {
  const d = new Date(2026, 9, 28 + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** A session at 18:00 local, `offset` days from today. */
const sessionAt = (offset: number) => ({
  startTime: new Date(2026, 9, 28 + offset, 18, 0, 0).toISOString(),
  totalVolume: 100,
});
const planned = (offset: number, extra: Partial<ScheduleEntry> = {}): ScheduleEntry => ({
  scheduledDate: dateAt(offset),
  status: 'planned',
  ...extra,
});

const rate = (completed: number, due: number): Adherence => ({
  due,
  completed,
  percent: due === 0 ? null : Math.round((completed / due) * 100),
});
const NONE: Adherence = { due: 0, completed: 0, percent: null };
const signals = (patch: Partial<StandingSignals> = {}): StandingSignals => ({
  daysWithoutWorkout: 1,
  neverTrained: false,
  adherence7: NONE,
  adherence30: NONE,
  programEndsInDays: null,
  ...patch,
});

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.pages.length = 0;
  mocks.mockFrom.mockClear();
  mocks.activity.mockReset();
});

describe('matchScheduledWorkouts — what counts as completed', () => {
  it('counts a row marked done, and a session on the same day', () => {
    const schedule = [planned(-3, { status: 'done' }), planned(-2)];
    expect(matchScheduledWorkouts(schedule, [sessionAt(-2)], NOW)).toEqual([true, true]);
  });

  it('counts a session on another day of the same Sunday-Saturday week', () => {
    // Planned Sunday the 25th, trained Tuesday the 27th.
    expect(matchScheduledWorkouts([planned(-3)], [sessionAt(-1)], NOW)).toEqual([true]);
  });

  it('does not count a session from the previous week', () => {
    // Planned Sunday the 25th, trained Saturday the 24th (last week).
    expect(matchScheduledWorkouts([planned(-3)], [sessionAt(-4)], NOW)).toEqual([false]);
  });

  it('lets one session fulfil only one scheduled workout', () => {
    const schedule = [planned(-3), planned(-2)];
    expect(matchScheduledWorkouts(schedule, [sessionAt(-1)], NOW)).toEqual([true, false]);
  });

  it("does not reuse a done row's own session for another row", () => {
    const schedule = [planned(-3, { status: 'done' }), planned(-2)];
    expect(matchScheduledWorkouts(schedule, [sessionAt(-3)], NOW)).toEqual([true, false]);
  });

  it('counts a skipped workout made up later the same week', () => {
    const schedule = [planned(-3, { status: 'skipped' })];
    expect(matchScheduledWorkouts(schedule, [sessionAt(-1)], NOW)).toEqual([true]);
  });

  it('never completes a future row, and a future row never takes a session', () => {
    const schedule = [planned(-2), planned(2)];
    expect(matchScheduledWorkouts(schedule, [sessionAt(-1)], NOW)).toEqual([true, false]);
  });
});

describe('computeAdherence', () => {
  it('covers the 7 days before today: today is not due yet, 8 days ago is outside', () => {
    const schedule = [planned(-8), planned(-7), planned(-1), planned(0)];
    const completed = [true, true, false, true];
    expect(computeAdherence(schedule, completed, 7, NOW)).toEqual({
      due: 2,
      completed: 1,
      percent: 50,
    });
    expect(computeAdherence(schedule, completed, 30, NOW)).toEqual({
      due: 3,
      completed: 2,
      percent: 67,
    });
  });

  it('is null, not 0%, when nothing was scheduled', () => {
    expect(computeAdherence([], [], 30, NOW)).toEqual({ due: 0, completed: 0, percent: null });
  });
});

describe('programEndsInDays', () => {
  const program = (offset: number) => planned(offset, { assignmentId: 'prog-1' });

  it('counts the days to the last program workout', () => {
    expect(programEndsInDays([program(-2), program(4)], NOW)).toBe(4);
    expect(programEndsInDays([program(0)], NOW)).toBe(0);
  });

  it('is null with no program, when something is scheduled after it, or once it is over', () => {
    expect(programEndsInDays([planned(3)], NOW)).toBeNull();
    expect(programEndsInDays([program(3), planned(5)], NOW)).toBeNull();
    expect(programEndsInDays([program(-1)], NOW)).toBeNull();
  });
});

describe('classifyStanding — threshold edges', () => {
  it('30-day adherence: 59% at risk, 60% and 79% need attention, 80% on track', () => {
    expect(classifyStanding(signals({ adherence30: rate(59, 100) })).bucket).toBe('at_risk');
    expect(classifyStanding(signals({ adherence30: rate(60, 100) })).bucket).toBe('attention');
    expect(classifyStanding(signals({ adherence30: rate(79, 100) })).bucket).toBe('attention');
    expect(classifyStanding(signals({ adherence30: rate(80, 100) })).bucket).toBe('on_track');
  });

  it('days without a workout: 6 on track, 7 and 13 need attention, 14 at risk', () => {
    expect(classifyStanding(signals({ daysWithoutWorkout: 6 })).bucket).toBe('on_track');
    expect(classifyStanding(signals({ daysWithoutWorkout: 7 })).bucket).toBe('attention');
    expect(classifyStanding(signals({ daysWithoutWorkout: 13 })).bucket).toBe('attention');
    expect(classifyStanding(signals({ daysWithoutWorkout: 14 })).bucket).toBe('at_risk');
  });

  it('program end: 7 days away is at risk, 8 days is not', () => {
    expect(classifyStanding(signals({ programEndsInDays: 7 }))).toEqual({
      bucket: 'at_risk',
      reason: 'התוכנית נגמרת בעוד 7 ימים',
    });
    expect(classifyStanding(signals({ programEndsInDays: 8 })).bucket).toBe('on_track');
  });

  it('a 20-point weekly drop is at risk, 19 points is not', () => {
    const month = rate(85, 100);
    expect(classifyStanding(signals({ adherence7: rate(65, 100), adherence30: month }))).toEqual({
      bucket: 'at_risk',
      reason: '65 מתוך 100 אימונים השבוע',
    });
    // 19 points: not a drop, but the misses still need attention.
    expect(
      classifyStanding(signals({ adherence7: rate(66, 100), adherence30: month })).bucket
    ).toBe('attention');
  });

  it('one missed workout is never a "drop", however big the swing in points', () => {
    // 1 of 2 this week (50%) against 92% for the month: a 42-point swing from ONE miss.
    const result = classifyStanding(signals({ adherence7: rate(1, 2), adherence30: rate(11, 12) }));
    expect(result).toEqual({ bucket: 'attention', reason: 'אימון מתוכנן אחד לא בוצע השבוע' });
  });

  it('judges the 30-day rate only from 3 due workouts on', () => {
    // The first planned workout of a new program, missed: 0%, but one data point.
    const result = classifyStanding(signals({ adherence7: rate(0, 1), adherence30: rate(0, 1) }));
    expect(result.bucket).toBe('attention');
  });

  it('names the gravest reason first', () => {
    const result = classifyStanding(
      signals({ daysWithoutWorkout: 15, adherence30: rate(3, 8), programEndsInDays: 2 })
    );
    expect(result).toEqual({ bucket: 'at_risk', reason: 'ללא אימון 15 ימים' });
  });
});

describe('classifyStanding — reason strings', () => {
  it.each([
    ['at_risk', '3 מתוך 8 אימונים בחודש', signals({ adherence30: rate(3, 8) })],
    ['at_risk', 'ללא אימון 15 ימים', signals({ daysWithoutWorkout: 15 })],
    [
      'at_risk',
      'ללא אימון 15 ימים מאז ההצטרפות',
      signals({ daysWithoutWorkout: 15, neverTrained: true }),
    ],
    ['at_risk', 'התוכנית נגמרת בעוד 4 ימים', signals({ programEndsInDays: 4 })],
    ['at_risk', 'התוכנית נגמרת בעוד יומיים', signals({ programEndsInDays: 2 })],
    ['at_risk', 'התוכנית נגמרת מחר', signals({ programEndsInDays: 1 })],
    ['at_risk', 'התוכנית נגמרת היום', signals({ programEndsInDays: 0 })],
    ['attention', 'ללא אימון 9 ימים', signals({ daysWithoutWorkout: 9 })],
    ['attention', '7 מתוך 10 אימונים בחודש', signals({ adherence30: rate(7, 10) })],
    [
      'attention',
      '2 אימונים מתוכננים לא בוצעו השבוע',
      signals({ adherence7: rate(8, 10), adherence30: rate(85, 100) }),
    ],
    ['on_track', '8 מתוך 9 אימונים בחודש', signals({ adherence30: rate(8, 9) })],
    ['on_track', 'אימון אחרון היום', signals({ daysWithoutWorkout: 0 })],
    ['on_track', 'אימון אחרון אתמול', signals({ daysWithoutWorkout: 1 })],
    ['on_track', 'אימון אחרון לפני יומיים', signals({ daysWithoutWorkout: 2 })],
    ['on_track', 'אימון אחרון לפני 5 ימים', signals({ daysWithoutWorkout: 5 })],
    ['on_track', 'עדיין אין אימון ראשון', signals({ daysWithoutWorkout: 3, neverTrained: true })],
  ] as const)('%s: %s', (bucket, reason, input) => {
    expect(classifyStanding(input)).toEqual({ bucket, reason });
  });

  it('labels the three buckets', () => {
    expect(rosterBucketMeta('on_track').label).toBe('בסדר');
    expect(rosterBucketMeta('attention').label).toBe('צריך תשומת לב');
    expect(rosterBucketMeta('at_risk').label).toBe('בסיכון');
  });
});

describe('computeRosterStanding', () => {
  it('judges a trainee with no schedule by activity days only, with null adherence', () => {
    const standing = computeRosterStanding({ sessions: [sessionAt(-2)], schedule: [], now: NOW });
    expect(standing.adherence7.percent).toBeNull();
    expect(standing.adherence30.percent).toBeNull();
    expect(standing.programEnd).toBeNull();
    expect(standing.bucket).toBe('on_track');
    expect(standing.reason).toBe('אימון אחרון לפני יומיים');
  });

  it('reads a trainee who trained on plan as on track, even with no row marked done', () => {
    // Three weeks of Sun/Tue plans, every one trained on the day (statuses all
    // still 'planned' — the trainee save path does not flip them).
    const offsets = [-24, -22, -17, -15, -10, -8, -3, -1];
    const standing = computeRosterStanding({
      sessions: offsets.map(sessionAt),
      schedule: offsets.map((o) => planned(o)),
      now: NOW,
    });
    expect(standing.adherence30).toEqual({ due: 8, completed: 8, percent: 100 });
    expect(standing).toMatchObject({ bucket: 'on_track', reason: '8 מתוך 8 אימונים בחודש' });
  });

  it('judges a trainee who never trained by the days since the link started', () => {
    const joinedAt = new Date(NOW - 15 * 86_400_000).toISOString();
    expect(computeRosterStanding({ sessions: [], schedule: [], joinedAt, now: NOW })).toMatchObject(
      { bucket: 'at_risk', reason: 'ללא אימון 15 ימים מאז ההצטרפות' }
    );
  });
});

describe('getClientsRoster', () => {
  const link = (id: string): CoachClient =>
    ({
      id: `link-${id}`,
      coachId: 'coach-1',
      clientId: id,
      status: 'active',
      consentAt: '2026-09-01T10:00:00Z',
      createdAt: '2026-09-01T10:00:00Z',
      tags: [],
      clientProfile: { displayName: id },
    }) as unknown as CoachClient;

  it('reads activity and the schedule once for the whole roster, at risk first', async () => {
    mocks.activity.mockResolvedValue({ ok: [sessionAt(-1)], gone: [sessionAt(-20)] });
    mocks.pages.push({
      data: [{ user_id: 'ok', scheduled_date: dateAt(-1), status: 'planned', assignment_id: null }],
      error: null,
    });

    const rows = await getClientsRoster([link('ok'), link('gone')], NOW);

    expect(rows.map((r) => [r.client.clientId, r.standing.bucket])).toEqual([
      ['gone', 'at_risk'],
      ['ok', 'on_track'],
    ]);
    expect(mocks.activity).toHaveBeenCalledTimes(1);
    expect(mocks.mockFrom).toHaveBeenCalledTimes(1);
    expect(mocks.mockFrom).toHaveBeenCalledWith('workout_schedule');
    expect(mocks.calls).toContainEqual({ method: 'in', args: ['user_id', ['ok', 'gone']] });
    // Sunday of the week that holds "30 days ago" (Mon 28 Sep → Sun 27 Sep).
    expect(mocks.calls).toContainEqual({ method: 'gte', args: ['scheduled_date', '2026-09-27'] });
    expect(mocks.calls).toContainEqual({ method: 'range', args: [0, 999] });
  });

  it('pages through a schedule longer than one server page', async () => {
    mocks.activity.mockResolvedValue({ a: [] });
    const row = { user_id: 'a', scheduled_date: dateAt(3), status: 'planned', assignment_id: 'p' };
    mocks.pages.push({ data: Array.from({ length: 1000 }, () => row), error: null });
    mocks.pages.push({
      data: [{ ...row, scheduled_date: dateAt(40) }],
      error: null,
    });

    const [entry] = await getClientsRoster([link('a')], NOW);

    expect(mocks.calls.filter((c) => c.method === 'range').map((c) => c.args)).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    expect(entry?.standing.programEnd).toBe(dateAt(40));
  });

  it('throws on a schedule read error instead of reading the roster as all calm', async () => {
    mocks.activity.mockResolvedValue({ a: [] });
    mocks.pages.push({ data: null, error: { message: 'schedule boom' } });

    await expect(getClientsRoster([link('a')], NOW)).rejects.toThrow('schedule boom');
  });
});
