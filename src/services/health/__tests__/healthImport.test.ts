import type { Workout } from '@capgo/capacitor-health';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutSession } from '../../../types';

const platform = vi.hoisted(() => ({ native: true, name: 'ios' as 'ios' | 'android' | 'web' }));
const plugin = vi.hoisted(() => ({
  isAvailable: vi.fn(),
  requestAuthorization: vi.fn(),
  checkAuthorization: vi.fn(),
  queryWorkouts: vi.fn(),
  queryAggregated: vi.fn(),
  readSamples: vi.fn(),
}));
const db = vi.hoisted(() => ({
  getAllWorkoutSessions: vi.fn(),
  saveImportedWorkoutSessions: vi.fn(),
}));
const weights = vi.hoisted(() => ({
  getLatestBodyWeight: vi.fn(),
  saveBodyWeight: vi.fn(),
}));

vi.mock('../../../utils/platform', () => ({
  isNativePlatform: () => platform.native,
  getPlatform: () => platform.name,
  loadCapacitorPlugin: async () => (platform.native ? { plugin } : undefined),
}));
vi.mock('../../sessionDb', () => db);
vi.mock('../../bodyWeightDb', () => weights);

import {
  HEALTH_CONNECTED_KEY,
  connectHealth,
  disconnectHealth,
  getHealthStatus,
  healthPlatform,
  importHealth,
  importWindowStart,
  isHealthConnectedHere,
  lastHealthImportAt,
} from '../healthImport';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-10-29T08:00:00.000Z');

let seq = 0;
const workout = (daysAgo: number, over: Partial<Workout> = {}): Workout => {
  const start = NOW - daysAgo * DAY;
  seq++;
  return {
    workoutType: 'running',
    duration: 1800,
    startDate: new Date(start).toISOString(),
    endDate: new Date(start + 1800_000).toISOString(),
    totalDistance: 5000,
    totalEnergyBurned: 380,
    platformId: `HK-${seq}`,
    ...over,
  };
};

/** The store as the plugin answers it. */
let store: Workout[] = [];
/** The app's IndexedDB as the mocked sessionDb sees it. */
let saved: WorkoutSession[] = [];

const savedCalls = (): WorkoutSession[] =>
  db.saveImportedWorkoutSessions.mock.calls.flatMap((c) => c[0] as WorkoutSession[]);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  platform.native = true;
  platform.name = 'ios';
  store = [];
  saved = [];
  plugin.isAvailable.mockResolvedValue({ available: true });
  plugin.requestAuthorization.mockResolvedValue({
    readAuthorized: ['workouts', 'heartRate', 'weight'],
    readDenied: [],
    writeAuthorized: [],
    writeDenied: [],
  });
  plugin.checkAuthorization.mockResolvedValue({
    readAuthorized: ['workouts'],
    readDenied: [],
    writeAuthorized: [],
    writeDenied: [],
  });
  plugin.queryWorkouts.mockImplementation(async (o: { startDate: string; endDate: string }) => ({
    workouts: store.filter(
      (w) =>
        Date.parse(w.startDate) >= Date.parse(o.startDate) &&
        Date.parse(w.endDate) <= Date.parse(o.endDate)
    ),
  }));
  plugin.queryAggregated.mockResolvedValue({
    samples: [
      { startDate: '', endDate: '', value: 150, values: { average: 150, max: 172 }, unit: 'bpm' },
    ],
  });
  plugin.readSamples.mockResolvedValue({ samples: [] });
  db.getAllWorkoutSessions.mockImplementation(async () => [...saved]);
  db.saveImportedWorkoutSessions.mockImplementation(async (sessions: WorkoutSession[]) => {
    for (const s of sessions) {
      saved = [...saved.filter((x) => x.id !== s.id), s];
    }
  });
  weights.getLatestBodyWeight.mockResolvedValue(74);
  weights.saveBodyWeight.mockResolvedValue(undefined);
});

describe('platform', () => {
  it('there is no health store on the web', async () => {
    platform.native = false;
    platform.name = 'web';
    expect(healthPlatform()).toBeNull();
    expect(await getHealthStatus()).toBeNull();
    expect(await connectHealth()).toEqual({ ok: false, error: 'unavailable' });
    expect((await importHealth(NOW)).error).toBe('unavailable');
  });
});

describe('connect / status / disconnect', () => {
  it('asks for read-only access and remembers the link', async () => {
    expect(await connectHealth()).toEqual({ ok: true });
    expect(plugin.requestAuthorization).toHaveBeenCalledWith({
      read: ['workouts', 'heartRate', 'weight'],
      write: [],
    });
    expect(isHealthConnectedHere()).toBe(true);
    expect(await getHealthStatus()).toMatchObject({
      platform: 'ios',
      available: true,
      connected: true,
    });
  });

  it('on Android also reads distance and calories, which are separate records there', async () => {
    platform.name = 'android';
    await connectHealth();
    expect(plugin.requestAuthorization).toHaveBeenCalledWith({
      read: ['workouts', 'heartRate', 'weight', 'distance', 'calories'],
      write: [],
    });
  });

  it('on Android a refused workouts scope is reported and nothing is remembered', async () => {
    platform.name = 'android';
    plugin.requestAuthorization.mockResolvedValue({
      readAuthorized: ['heartRate'],
      readDenied: ['workouts'],
      writeAuthorized: [],
      writeDenied: [],
    });
    expect(await connectHealth()).toEqual({ ok: false, error: 'denied' });
    expect(isHealthConnectedHere()).toBe(false);
  });

  it('a store that is missing (Health Connect not installed) cannot connect', async () => {
    plugin.isAvailable.mockResolvedValue({ available: false, reason: 'unavailable' });
    expect(await connectHealth()).toEqual({ ok: false, error: 'unavailable' });
    expect(plugin.requestAuthorization).not.toHaveBeenCalled();
  });

  it('a permission revoked in Health Connect shows as disconnected', async () => {
    platform.name = 'android';
    localStorage.setItem(HEALTH_CONNECTED_KEY, '1');
    plugin.checkAuthorization.mockResolvedValue({
      readAuthorized: [],
      readDenied: ['workouts'],
      writeAuthorized: [],
      writeDenied: [],
    });
    expect((await getHealthStatus())?.connected).toBe(false);
    expect(isHealthConnectedHere()).toBe(false);
  });

  it('disconnect stops the import', async () => {
    await connectHealth();
    disconnectHealth();
    expect(isHealthConnectedHere()).toBe(false);
    expect((await importHealth(NOW)).error).toBe('not_connected');
    expect(plugin.queryWorkouts).not.toHaveBeenCalled();
  });
});

describe('importWindowStart', () => {
  it('the first import reads the last 30 days', () => {
    expect(importWindowStart(NOW, null)).toBe(NOW - 30 * DAY);
  });

  it('later imports read since the last one, with a week of overlap for late syncs', () => {
    expect(importWindowStart(NOW, NOW - DAY)).toBe(NOW - 8 * DAY);
    expect(importWindowStart(NOW, NOW - 60 * DAY)).toBe(NOW - 30 * DAY);
  });
});

describe('importHealth', () => {
  beforeEach(async () => {
    await connectHealth();
  });

  it('brings in new cardio with heart rate, skips strength, and records the import', async () => {
    store = [
      workout(3),
      workout(2, { workoutType: 'traditionalStrengthTraining' }),
      workout(1, { workoutType: 'cycling' }),
    ];
    const result = await importHealth(NOW);
    expect(result).toEqual({ imported: 2, updated: 0, weighIn: false });
    expect(saved).toHaveLength(2);
    const run = saved.find((s) => s.workoutItemId === 'cardio-run');
    expect(run?.exercises[0]?.sets[0]).toMatchObject({
      avgHr: 150,
      maxHr: 172,
      distanceKm: 5,
      calories: 380,
    });
    expect(lastHealthImportAt()).toBe(NOW);
    // Heart rate is asked only for workouts that are imported.
    expect(plugin.queryAggregated).toHaveBeenCalledTimes(2);
  });

  it('is idempotent: importing the same store again adds nothing', async () => {
    store = [workout(3), workout(1)];
    await importHealth(NOW);
    const later = NOW + 60_000;
    const again = await importHealth(later);
    expect(again).toEqual({ imported: 0, updated: 0, weighIn: false });
    expect(saved).toHaveLength(2);
    expect(savedCalls()).toHaveLength(2);
  });

  it('a workout deleted in the app does not come back with the overlap', async () => {
    store = [workout(1)];
    await importHealth(NOW);
    saved = [];
    const again = await importHealth(NOW + DAY);
    expect(again.imported).toBe(0);
    expect(saved).toHaveLength(0);
  });

  it('reads only since the last import (minus the overlap)', async () => {
    await importHealth(NOW);
    await importHealth(NOW + 2 * DAY);
    const second = plugin.queryWorkouts.mock.calls[1][0] as { startDate: string };
    expect(Date.parse(second.startDate)).toBe(NOW - 7 * DAY);
  });

  it('a workout synced late into the store still comes in', async () => {
    await importHealth(NOW);
    store = [workout(2)];
    const result = await importHealth(NOW + 60_000);
    expect(result.imported).toBe(1);
  });

  it('the same run already logged by hand is enriched, not doubled', async () => {
    store = [workout(1)];
    const { buildCardioSession } = await import('../../../utils/cardio');
    const own = {
      ...buildCardioSession(
        { activity: 'run', startTime: store[0]?.startDate ?? '', durationSec: 1790 },
        NOW
      ),
      id: 'mine',
    };
    saved = [own];
    const result = await importHealth(NOW);
    expect(result).toEqual({ imported: 0, updated: 1, weighIn: false });
    expect(saved.map((s) => s.id)).toEqual(['mine']);
    expect(saved[0]?.exercises[0]?.sets[0]?.avgHr).toBe(150);
  });

  it('pages through the store with the anchor', async () => {
    const first = [workout(5)];
    const second = [workout(4)];
    plugin.queryWorkouts
      .mockResolvedValueOnce({ workouts: first, anchor: 'next' })
      .mockResolvedValueOnce({ workouts: second, anchor: '' });
    const result = await importHealth(NOW);
    expect(result.imported).toBe(2);
    expect(plugin.queryWorkouts.mock.calls[1][0]).toMatchObject({ anchor: 'next' });
  });

  it('a store read that fails reports it and changes nothing', async () => {
    plugin.queryWorkouts.mockRejectedValue(new Error('Rate limited'));
    const result = await importHealth(NOW);
    expect(result.error).toBe('failed');
    expect(lastHealthImportAt()).toBeNull();
  });

  it('a failed save leaves the workouts to try again', async () => {
    store = [workout(1)];
    db.saveImportedWorkoutSessions.mockRejectedValueOnce(new Error('quota'));
    expect((await importHealth(NOW)).error).toBe('failed');
    expect((await importHealth(NOW + 1000)).imported).toBe(1);
  });

  it('the newest weight becomes a weigh-in once', async () => {
    const at = '2026-10-28T06:10:00.000Z';
    plugin.readSamples.mockResolvedValue({
      samples: [{ dataType: 'weight', value: 73.46, unit: 'kilogram', startDate: at, endDate: at }],
    });
    expect((await importHealth(NOW)).weighIn).toBe(true);
    expect(weights.saveBodyWeight).toHaveBeenCalledTimes(1);
    expect(weights.saveBodyWeight.mock.calls[0][0]).toMatchObject({
      date: '2026-10-28',
      weight: 73.5,
    });
    expect((await importHealth(NOW + 1000)).weighIn).toBe(false);
    expect(weights.saveBodyWeight).toHaveBeenCalledTimes(1);
  });

  it('concurrent imports share one run', async () => {
    store = [workout(1)];
    const [a, b] = await Promise.all([importHealth(NOW), importHealth(NOW)]);
    expect(a).toBe(b);
    expect(plugin.queryWorkouts).toHaveBeenCalledTimes(1);
  });
});
