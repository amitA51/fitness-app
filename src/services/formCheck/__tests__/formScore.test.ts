import { describe, expect, it } from 'vitest';
import {
  type SetFormRepInput,
  computeExerciseFormTrend,
  computeSetFormScore,
  faultPenalty,
} from '../formScore';
import type { FormCheckEntry } from '../history';

const rep = (
  faults: SetFormRepInput['faults'] = [],
  durationS = 1.6,
  extra: Partial<SetFormRepInput> = {}
): SetFormRepInput => ({
  faults,
  durationS,
  judged: true,
  unclear: false,
  ...extra,
});

describe('computeSetFormScore', () => {
  it('returns null score honestly when reps are empty, count-only, or all unclear', () => {
    const empty = computeSetFormScore([]);
    expect(empty.score).toBeNull();
    expect(empty.grade).toBeNull();
    expect(empty.cleanRatio).toBe(0);

    const countOnly = computeSetFormScore([
      rep([], 1.2, { judged: false }),
      rep([], 1.4, { judged: false }),
      rep([], 1.6, { judged: false }),
      rep([], 1.8, { judged: false }),
    ]);
    expect(countOnly.score).toBeNull();
    expect(countOnly.grade).toBeNull();
    expect(countOnly.tempoAvgS).toBe(1.5);
    expect(countOnly.tempoDriftPct).toBeGreaterThan(0);
    expect(countOnly.summaryHe).toContain('ספירה בלבד');

    const allUnclear = computeSetFormScore([
      rep([], 1.5, { unclear: true }),
      rep([], 1.6, { unclear: true }),
    ]);
    expect(allUnclear.score).toBeNull();
    expect(allUnclear.grade).toBeNull();
  });

  it('scores a spotless steady set as 100 elite', () => {
    const res = computeSetFormScore([rep([], 1.5), rep([], 1.5), rep([], 1.52), rep([], 1.48)]);
    expect(res.score).toBe(100);
    expect(res.grade).toBe('elite');
    expect(res.cleanRatio).toBe(1);
    expect(res.consistencyScore).toBe(100);
    expect(res.tempoAvgS).toBe(1.5);
    expect(res.tempoDriftPct).toBe(0);
    expect(res.summaryHe).toContain('נקייה');
  });

  it('weights safety-critical rank-1 faults heavier than minor ROM/lean faults', () => {
    expect(faultPenalty('valgus')).toBeGreaterThan(faultPenalty('depth'));
    expect(faultPenalty('depth')).toBeGreaterThan(faultPenalty('lean'));

    const safetyFaultSet = computeSetFormScore([
      rep(['valgus']),
      rep(['valgus']),
      rep(['valgus']),
      rep(['valgus']),
    ]);
    const romFaultSet = computeSetFormScore([
      rep(['depth']),
      rep(['depth']),
      rep(['depth']),
      rep(['depth']),
    ]);
    const minorFaultSet = computeSetFormScore([
      rep(['lean']),
      rep(['lean']),
      rep(['lean']),
      rep(['lean']),
    ]);

    expect(safetyFaultSet.score!).toBeLessThan(romFaultSet.score!);
    expect(romFaultSet.score!).toBeLessThan(minorFaultSet.score!);
    expect(safetyFaultSet.grade).toBe('work');
    expect(minorFaultSet.grade).toBe('solid');
  });

  it('de-duplicates repeated faults on a single rep and excludes unclear reps from cleanRatio', () => {
    const single = computeSetFormScore([rep(['depth']), rep([])]);
    const duped = computeSetFormScore([rep(['depth', 'depth']), rep([])]);
    expect(duped.score).toBe(single.score);

    const mixed = computeSetFormScore([
      rep([], 1.5),
      rep([], 1.5, { unclear: true }),
      rep(['depth'], 1.5),
    ]);
    // 2 judged reps (1 clean, 1 faulty) => cleanRatio 0.5, not 2/3.
    expect(mixed.cleanRatio).toBe(0.5);
  });

  it('computes tempo slowdown percentage accurately on a grinding set', () => {
    const grinding = computeSetFormScore([
      rep([], 1.2),
      rep([], 1.3),
      rep([], 1.6),
      rep([], 1.9),
      rep([], 2.1),
    ]);
    // First 2 avg = 1.25, last 2 avg = 2.0 => +60% slowdown.
    expect(grinding.tempoDriftPct).toBe(60);
    expect(grinding.tempoAvgS).toBe(1.62);
    // Clean technique still stays elite even when approaching failure.
    expect(grinding.grade).toBe('elite');
    expect(grinding.concentricVelocityLossPct).toBe(60);
    expect(grinding.rirZone).toBe('near-failure');
    expect(grinding.rirEstimateHe).toBe('קרוב לכישלון (0–1 RIR)');
  });

  it('computes concentric velocity loss & RIR zones from eccentric/concentric splits', () => {
    // Deliberately slowing eccentric while keeping concentric crisp stays in reserve (<15% loss).
    const slowEccOnly = computeSetFormScore([
      rep([], 2.0, { eccentricMs: 1200, concentricMs: 800 }),
      rep([], 2.2, { eccentricMs: 1400, concentricMs: 820 }),
      rep([], 2.8, { eccentricMs: 2000, concentricMs: 840 }),
      rep([], 3.0, { eccentricMs: 2150, concentricMs: 850 }),
    ]);
    expect(slowEccOnly.concentricVelocityLossPct).toBeLessThan(15);
    expect(slowEccOnly.rirZone).toBe('reserve');
    expect(slowEccOnly.rirEstimateHe).toBe('3+ חזרות במאגר');
    expect(slowEccOnly.avgEccentricS).toBeCloseTo(1.69, 2);
    expect(slowEccOnly.avgConcentricS).toBeCloseTo(0.83, 2);

    // 20% concentric slowdown -> 1-2 RIR moderate zone.
    const moderate = computeSetFormScore([
      rep([], 2.0, { eccentricMs: 1000, concentricMs: 1000 }),
      rep([], 2.0, { eccentricMs: 1000, concentricMs: 1000 }),
      rep([], 2.1, { eccentricMs: 1000, concentricMs: 1100 }),
      rep([], 2.2, { eccentricMs: 1000, concentricMs: 1200 }),
      rep([], 2.2, { eccentricMs: 1000, concentricMs: 1200 }),
    ]);
    expect(moderate.concentricVelocityLossPct).toBe(20);
    expect(moderate.rirZone).toBe('moderate');
    expect(moderate.rirEstimateHe).toBe('1–2 חזרות במאגר');
  });
});

describe('computeExerciseFormTrend', () => {
  const entry = (overrides: Partial<FormCheckEntry>): FormCheckEntry => ({
    at: '2026-12-01T10:00:00Z',
    exercise: 'סקוואט אחורי | Back Squat',
    source: 'live',
    reps: 4,
    result: '',
    faults: [],
    repFaults: [[], [], [], []],
    repS: [1.5, 1.5, 1.5, 1.5],
    judged: true,
    unclear: 0,
    ...overrides,
  });

  it('orders sessions chronologically, skips warm-ups and count-only sets, and detects improvement', () => {
    // Passed newest-first (as readFormCheckHistory returns).
    const trend = computeExerciseFormTrend([
      entry({ at: '2026-12-10T10:00:00Z', faults: [], repFaults: [[], [], [], []] }),
      entry({ at: '2026-12-08T10:00:00Z', faults: ['depth'], repFaults: [[], [], [], ['depth']] }),
      entry({
        at: '2026-12-07T10:00:00Z',
        judged: false,
        faults: [],
        repFaults: [[], [], [], []],
      }),
      entry({
        at: '2026-12-06T10:00:00Z',
        warmup: true,
        faults: ['valgus'],
        repFaults: [['valgus'], ['valgus'], ['valgus'], ['valgus']],
      }),
      entry({
        at: '2026-12-03T10:00:00Z',
        faults: ['valgus', 'depth'],
        repFaults: [['valgus'], ['depth'], ['depth'], ['valgus']],
      }),
      entry({
        at: '2026-12-01T10:00:00Z',
        faults: ['depth'],
        repFaults: [['depth'], ['depth'], ['depth'], ['depth']],
      }),
    ]);

    expect(trend.points).toHaveLength(4);
    expect(trend.points[0]?.at).toBe('2026-12-01T10:00:00Z');
    expect(trend.points[3]?.at).toBe('2026-12-10T10:00:00Z');
    expect(trend.direction).toBe('improving');
    expect(trend.deltaScore).toBeGreaterThan(10);
    expect(trend.latestScore).toBe(100);
    expect(trend.topFault).toEqual({ id: 'depth', count: 7 });
    expect(trend.judgedReps).toBe(16);
    expect(trend.cleanRepRate).toBeCloseTo(7 / 16, 4);
  });

  it('returns insufficient direction when fewer than 2 scored entries exist', () => {
    const one = computeExerciseFormTrend([entry({})]);
    expect(one.direction).toBe('insufficient');
    expect(one.deltaScore).toBeNull();
    expect(one.latestScore).toBe(100);

    const none = computeExerciseFormTrend([entry({ judged: false })]);
    expect(none.points).toHaveLength(0);
    expect(none.latestScore).toBeNull();
    expect(none.cleanRepRate).toBeNull();
    expect(none.topFault).toBeNull();
  });

  it('handles holds (planks) and legacy entries without repFaults', () => {
    const holdTrend = computeExerciseFormTrend([
      {
        at: '2026-12-01T10:00:00Z',
        exercise: 'פלאנק | Plank',
        source: 'live',
        reps: 0,
        seconds: 45,
        result: '45 שניות. גב שוקע: 2 פעמים',
        faults: ['sag'],
      },
      {
        at: '2026-12-05T10:00:00Z',
        exercise: 'פלאנק | Plank',
        source: 'live',
        reps: 0,
        seconds: 60,
        result: '60 שניות בתנוחה טובה',
        faults: [],
      },
    ]);
    expect(holdTrend.points).toHaveLength(2);
    expect(holdTrend.direction).toBe('improving');
    expect(holdTrend.topFault).toEqual({ id: 'sag', count: 1 });
  });
});
