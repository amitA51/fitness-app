import { describe, expect, it } from 'vitest';
import { buildCardioSession } from '../../../utils/cardio/session';
import { paceBandsFrom } from '../paceBands';
import {
  DEFAULT_PACE_SEED,
  RACE_DISTANCES,
  RIEGEL_EXPONENT,
  buildPaceSplits,
  computeTrainingPaceZones,
  estimateVdot,
  matchRacePreset,
  predictAllRaceTimes,
  predictRiegelTimeSec,
  resolveInitialPaceSeed,
} from '../racePredictor';

const NOW = new Date('2026-10-22T08:00:00');
const DAY = 24 * 60 * 60 * 1000;

const run = (daysAgo: number, km: number, sec: number, runType?: 'race' | 'tempo' | 'easy') =>
  buildCardioSession({
    activity: 'run',
    startTime: new Date(NOW.getTime() - daysAgo * DAY).toISOString(),
    durationSec: sec,
    distanceKm: km,
    runType: runType ?? null,
  });

describe('racePredictor — Riegel formula', () => {
  it('computes exact Riegel equivalent times across 1K through Marathon', () => {
    const fiveKSec = 25 * 60; // 1500s
    const tenK = predictRiegelTimeSec(fiveKSec, 5, 10);
    expect(tenK).toBeCloseTo(1500 * 2 ** RIEGEL_EXPONENT, 5);

    const marathon = predictRiegelTimeSec(fiveKSec, 5, 42.195);
    expect(marathon).toBeCloseTo(1500 * (42.195 / 5) ** RIEGEL_EXPONENT, 5);

    const oneK = predictRiegelTimeSec(fiveKSec, 5, 1);
    expect(oneK).toBeCloseTo(1500 * (1 / 5) ** RIEGEL_EXPONENT, 5);
  });

  it('rejects non-positive, non-finite, or implausible inputs', () => {
    expect(predictRiegelTimeSec(0, 5, 10)).toBeNull();
    expect(predictRiegelTimeSec(1500, 0, 10)).toBeNull();
    expect(predictRiegelTimeSec(Number.NaN, 5, 10)).toBeNull();
    expect(predictRiegelTimeSec(1500, 0.1, 5)).toBeNull(); // below 0.4 km
    expect(predictRiegelTimeSec(1500, 5, 150)).toBeNull(); // above 100 km
    expect(predictRiegelTimeSec(300, 5, 10)).toBeNull(); // 1:00/km implausibly fast
    expect(predictRiegelTimeSec(9000, 5, 10)).toBeNull(); // 30:00/km implausibly slow
  });

  it('predicts all 5 standard race distances and marks the reference distance', () => {
    const predictions = predictAllRaceTimes(5, 25 * 60);
    expect(predictions).toHaveLength(RACE_DISTANCES.length);
    expect(predictions.map((p) => p.id)).toEqual(['1k', '5k', '10k', 'half', 'marathon']);

    const refRow = predictions.find((p) => p.id === '5k');
    expect(refRow?.isReference).toBe(true);
    expect(refRow?.predictedSec).toBe(1500);
    expect(refRow?.paceSecPerKm).toBe(300);

    // Paces get progressively slower as distance grows (fatigue exponent > 1)
    for (let i = 1; i < predictions.length; i++) {
      expect(predictions[i]!.paceSecPerKm).toBeGreaterThan(predictions[i - 1]!.paceSecPerKm);
    }
  });
});

describe('racePredictor — VDOT & training pace zones', () => {
  it('matches Daniels–Gilbert VDOT benchmarks', () => {
    // 5K in 25:00 ≈ VDOT 38.3
    const vdot25 = estimateVdot(5, 25 * 60);
    expect(vdot25).not.toBeNull();
    expect(vdot25!).toBeGreaterThanOrEqual(38);
    expect(vdot25!).toBeLessThanOrEqual(38.6);

    // 5K in 20:00 ≈ VDOT 49.8
    const vdot20 = estimateVdot(5, 20 * 60);
    expect(vdot20).not.toBeNull();
    expect(vdot20!).toBeGreaterThanOrEqual(49.5);
    expect(vdot20!).toBeLessThanOrEqual(50.2);

    // Faster time produces strictly higher VDOT
    expect(vdot20!).toBeGreaterThan(vdot25!);
  });

  it('produces all 5 Hebrew VDOT training pace zones aligned with paceBandsFrom', () => {
    const zones = computeTrainingPaceZones(5, 25 * 60);
    const coachBands = paceBandsFrom(25 * 60);

    expect(zones).toHaveLength(5);
    expect(zones.map((z) => z.label)).toEqual([
      'ריצה קלה',
      'קצב מרתון',
      'סף אנאירובי',
      'אינטרוולים VO2max',
      'חזרות מהירות',
    ]);

    for (let i = 0; i < zones.length; i++) {
      expect(zones[i]!.fastSec).toBe(coachBands[i]!.fastSec);
      expect(zones[i]!.slowSec).toBe(coachBands[i]!.slowSec);
      expect(zones[i]!.fastSec).toBeLessThan(zones[i]!.slowSec);
    }

    // Also works when seeded from a 10K or Marathon reference
    expect(computeTrainingPaceZones(10, 50 * 60)).toHaveLength(5);
    expect(computeTrainingPaceZones(42.195, 3 * 3600 + 30 * 60)).toHaveLength(5);
    expect(computeTrainingPaceZones(5, 0)).toEqual([]);
  });
});

describe('racePredictor — target pace splits', () => {
  it('generates per-km cumulative splits for whole distances (5K in 25:00)', () => {
    const splits = buildPaceSplits(5, 25 * 60);
    expect(splits).toHaveLength(5);
    expect(splits[0]).toMatchObject({ km: 1, cumulativeSec: 300, isFinish: false });
    expect(splits[2]).toMatchObject({ km: 3, cumulativeSec: 900, isHalfway: true });
    expect(splits[4]).toMatchObject({ km: 5, cumulativeSec: 1500, isFinish: true });
  });

  it('includes exact fractional finish row for Half Marathon and Marathon', () => {
    const halfSplits = buildPaceSplits(21.0975, 105 * 60);
    expect(halfSplits).toHaveLength(22);
    expect(halfSplits[20]!.km).toBe(21);
    expect(halfSplits[20]!.isFinish).toBe(false);
    expect(halfSplits[21]).toMatchObject({
      km: 21.0975,
      markerLabel: '21.1',
      cumulativeSec: 105 * 60,
      isFinish: true,
    });

    const marathonSplits = buildPaceSplits(42.195, 4 * 3600);
    expect(marathonSplits).toHaveLength(43);
    expect(marathonSplits[42]).toMatchObject({
      markerLabel: '42.2',
      cumulativeSec: 4 * 3600,
      isFinish: true,
    });
  });

  it('returns empty splits for invalid distance or goal time', () => {
    expect(buildPaceSplits(5, 0)).toEqual([]);
    expect(buildPaceSplits(0, 1500)).toEqual([]);
    expect(buildPaceSplits(10, 600)).toEqual([]); // 1:00/km impossible
  });
});

describe('racePredictor — seed resolution & preset matching', () => {
  it('defaults cleanly to 5 km in 25:00 when history has no usable runs', () => {
    const seed = resolveInitialPaceSeed([], NOW);
    expect(seed).toEqual({
      distanceKm: DEFAULT_PACE_SEED.distanceKm,
      durationSec: DEFAULT_PACE_SEED.durationSec,
      source: 'default',
      date: null,
    });
  });

  it('auto-seeds from the athlete’s best recent run in history', () => {
    const sessions = [
      run(12, 5, 28 * 60),
      run(4, 10, 48 * 60, 'race'), // stronger Riegel equivalent (~23:03 5K)
      run(20, 6, 36 * 60),
    ];
    const seed = resolveInitialPaceSeed(sessions, NOW);
    expect(seed.source).toBe('history');
    expect(seed.distanceKm).toBe(10);
    expect(seed.durationSec).toBe(48 * 60);
    expect(seed.date).not.toBeNull();
  });

  it('falls back to shorter 1K–2.9K recent runs if no 3K+ run exists', () => {
    const sessions = [run(3, 2, 9 * 60)];
    const seed = resolveInitialPaceSeed(sessions, NOW);
    expect(seed.source).toBe('history');
    expect(seed.distanceKm).toBe(2);
    expect(seed.durationSec).toBe(9 * 60);
  });

  it('matches standard race presets within 50m tolerance', () => {
    expect(matchRacePreset(1)).toBe('1k');
    expect(matchRacePreset(5.02)).toBe('5k');
    expect(matchRacePreset(21.1)).toBe('half');
    expect(matchRacePreset(42.2)).toBe('marathon');
    expect(matchRacePreset(7.5)).toBeNull();
  });
});
