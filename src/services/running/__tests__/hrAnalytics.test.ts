import { describe, expect, it } from 'vitest';
import type { CardioSplit, RunType } from '../../../types';
import { buildCardioSession } from '../../../utils/cardio';
import { computeAerobicEfficiency, computeHrZoneDistribution } from '../hrAnalytics';
import { runningLoad } from '../trainingLoad';

const NOW = new Date('2026-10-22T08:00:00');
const DAY = 24 * 60 * 60 * 1000;

const makeRun = (
  daysAgo: number,
  km: number,
  sec: number,
  opts: { avgHr?: number; runType?: RunType; splits?: CardioSplit[] } = {}
) =>
  buildCardioSession({
    activity: 'run',
    startTime: new Date(NOW.getTime() - daysAgo * DAY).toISOString(),
    durationSec: sec,
    distanceKm: km,
    avgHr: opts.avgHr,
    runType: opts.runType,
    splits: opts.splits,
  });

describe('computeHrZoneDistribution', () => {
  // HRmax = 200 (restingHr null):
  // Z1: 100-120, Z2: 120-140, Z3: 140-160, Z4: 160-180, Z5: 180-200
  it('prefers per-km split HR over session average HR and calculates 80/20 polarization', () => {
    const splitRun = makeRun(2, 5, 1800, {
      avgHr: 165, // would land in Z4 if splits were ignored
      splits: [
        { index: 1, distanceKm: 1, seconds: 360, avgHr: 128 }, // Z2
        { index: 2, distanceKm: 1, seconds: 360, avgHr: 132 }, // Z2
        { index: 3, distanceKm: 1, seconds: 360, avgHr: 134 }, // Z2
        { index: 4, distanceKm: 1, seconds: 360, avgHr: 135 }, // Z2
        { index: 5, distanceKm: 1, seconds: 360, avgHr: 172 }, // Z4
      ],
    });

    const dist = computeHrZoneDistribution([splitRun], { hrMax: 200, now: NOW });

    expect(dist.runsWithHr).toBe(1);
    expect(dist.runsFromSplits).toBe(1);
    expect(dist.totalClassifiedSec).toBe(1800);
    expect(dist.easyPct).toBe(80);
    expect(dist.greyZonePct).toBe(0);
    expect(dist.hardPct).toBe(20);
    expect(dist.polarizationStatus).toBe('polarized');
  });

  it('falls back to duration-weighted session avgHr and flags grey-zone-heavy training', () => {
    const runs = [
      makeRun(1, 8, 2400, { avgHr: 150 }), // Z3
      makeRun(4, 6, 1800, { avgHr: 152 }), // Z3
      makeRun(7, 5, 1500, { avgHr: 130 }), // Z2
      // Older than 28 days -> excluded
      makeRun(35, 10, 3600, { avgHr: 125 }),
    ];

    const dist = computeHrZoneDistribution(runs, { hrMax: 200, now: NOW });

    expect(dist.runsWithHr).toBe(3);
    expect(dist.runsFromSplits).toBe(0);
    expect(dist.greyZonePct).toBe(74);
    expect(dist.polarizationStatus).toBe('grey_zone_heavy');
  });

  it('returns insufficient_data when no runs have HR data', () => {
    const dist = computeHrZoneDistribution([makeRun(1, 5, 1600)], { hrMax: 190, now: NOW });
    expect(dist.totalClassifiedSec).toBe(0);
    expect(dist.polarizationStatus).toBe('insufficient_data');
  });
});

describe('computeAerobicEfficiency', () => {
  it('computes EF = speed(m/min)/avgHr, excludes intervals, and detects improving trend', () => {
    // Earlier runs: 10 km in 60 min (166.7 m/min) at 160 bpm -> EF ~ 1.04
    // Recent runs: 10 km in 50 min (200 m/min) at 155 bpm -> EF ~ 1.29 (+24%)
    const sessions = [
      makeRun(60, 10, 3600, { avgHr: 160, runType: 'easy' }),
      makeRun(45, 10, 3600, { avgHr: 158, runType: 'easy' }),
      makeRun(20, 10, 3000, { avgHr: 155, runType: 'easy' }),
      makeRun(5, 10, 3000, { avgHr: 154, runType: 'long' }),
      // Intervals must be excluded from steady EF trend
      makeRun(3, 6, 1500, { avgHr: 182, runType: 'intervals' }),
      // Beyond 90 days -> excluded
      makeRun(110, 10, 4200, { avgHr: 170 }),
    ];

    const eff = computeAerobicEfficiency(sessions, { now: NOW });

    expect(eff.points).toHaveLength(4);
    expect(eff.latestEf).toBeCloseTo(1.3, 1);
    expect(eff.trend).toBe('improving');
    expect(eff.trendDeltaPct).not.toBeNull();
    expect(eff.trendDeltaPct!).toBeGreaterThan(15);
  });
});

describe('runningLoad ACWR & ramp-rate safety', () => {
  it('computes activePriorAvgKm, ACWR, safeNextWeekCapKm, and safetyZone without cold-start distortion', () => {
    // Only 2 active prior weeks of 20 km each (not 4 weeks -> activePriorAvgKm = 20, not 10!)
    const sessions = [
      makeRun(16, 10, 3600),
      makeRun(14, 10, 3600),
      makeRun(10, 10, 3600),
      makeRun(8, 10, 3600),
      // Current 7 days: 21 km -> ACWR = 21 / 20 = 1.05 (optimal)
      makeRun(3, 10.5, 3780),
      makeRun(1, 10.5, 3780),
    ];

    const load = runningLoad(sessions, { bands: null, hrMax: null, now: NOW });
    expect(load.activePriorWeeks).toBe(2);
    expect(load.activePriorAvgKm).toBeCloseTo(20, 1);
    expect(load.acwr).toBeCloseTo(1.05, 2);
    expect(load.safeNextWeekCapKm).toBeCloseTo(22, 1);
    expect(load.safetyZone).toBe('optimal');
  });

  it('flags danger zone when ACWR exceeds 1.5 or single-run jump exceeds 30%', () => {
    const sessions = [
      makeRun(28, 10, 3600),
      makeRun(21, 10, 3600),
      makeRun(14, 10, 3600),
      makeRun(8, 10, 3600),
      // Sudden 18 km jump in last 7 days (+80% over prior 30d longest 10 km, ACWR 1.8)
      makeRun(1, 18, 6480),
    ];

    const load = runningLoad(sessions, { bands: null, hrMax: null, now: NOW });
    expect(load.acwr).toBeCloseTo(1.8, 2);
    expect(load.longestRunJumpPct).toBe(80);
    expect(load.safetyZone).toBe('danger');
  });
});
