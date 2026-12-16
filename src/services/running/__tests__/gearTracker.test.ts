import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutSession } from '../../../types';
import { buildCardioSession } from '../../../utils/cardio/session';
import {
  CARDIO_GEAR_STORAGE_KEY,
  DEFAULT_SHOE_MAX_KM,
  GEAR_SCHEMA_VERSION,
  addShoe,
  computeAllShoeMileages,
  computeShoeMileage,
  deleteShoe,
  parseGearStore,
  readShoes,
  setShoeRetired,
  shoeWearStatus,
  updateShoe,
  writeShoes,
} from '../gearTracker';

const runOn = (isoDate: string, km: number): WorkoutSession =>
  buildCardioSession({
    activity: 'run',
    startTime: `${isoDate}T08:00:00`,
    durationSec: Math.round(km * 330),
    distanceKm: km,
  });

const rideOn = (isoDate: string, km: number): WorkoutSession =>
  buildCardioSession({
    activity: 'cycle',
    startTime: `${isoDate}T09:00:00`,
    durationSec: 3600,
    distanceKm: km,
  });

describe('gearTracker — persistence & CRUD', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('stores schema-versioned shoes and handles corrupted or mismatched payloads safely', () => {
    expect(readShoes()).toEqual([]);
    expect(parseGearStore('not-json')).toEqual([]);
    expect(parseGearStore(JSON.stringify({ version: 999, shoes: [] }))).toEqual([]);
    expect(
      parseGearStore(JSON.stringify({ version: GEAR_SCHEMA_VERSION, shoes: [null, { id: '' }] }))
    ).toEqual([]);

    const list = addShoe(
      { name: 'Pegasus 41', brand: 'Nike', startingKm: 120, maxKm: 600, addedAt: '2026-10-01' },
      new Date('2026-10-01T10:00:00')
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      name: 'Pegasus 41',
      brand: 'Nike',
      startingKm: 120,
      maxKm: 600,
      retired: false,
      addedAt: '2026-10-01',
    });

    const raw = JSON.parse(localStorage.getItem(CARDIO_GEAR_STORAGE_KEY) || '{}');
    expect(raw.version).toBe(GEAR_SCHEMA_VERSION);
    expect(raw.shoes).toHaveLength(1);
    expect(readShoes()).toHaveLength(1);
  });

  it('guards localStorage exceptions safely via try/catch', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    expect(readShoes()).toEqual([]);
    expect(writeShoes([])).toBe(false);
  });

  it('updates, retires, reactivates, and deletes shoes cleanly', () => {
    const [created] = addShoe({ name: 'Clifton 9', addedAt: '2026-09-01' });
    expect(created!.maxKm).toBe(DEFAULT_SHOE_MAX_KM);
    expect(created!.brand).toBeUndefined();

    const updated = updateShoe(created!.id, {
      name: 'Clifton 9 Wide',
      brand: 'Hoka',
      startingKm: 50,
      maxKm: 700,
    });
    expect(updated[0]).toMatchObject({
      name: 'Clifton 9 Wide',
      brand: 'Hoka',
      startingKm: 50,
      maxKm: 700,
    });

    const retired = setShoeRetired(created!.id, true, new Date('2026-10-15T12:00:00'));
    expect(retired[0]?.retired).toBe(true);
    expect(retired[0]?.retiredAt).toBe('2026-10-15');

    const restored = setShoeRetired(created!.id, false);
    expect(restored[0]?.retired).toBe(false);
    expect(restored[0]?.retiredAt).toBeUndefined();

    const afterDelete = deleteShoe(created!.id);
    expect(afterDelete).toEqual([]);
  });
});

describe('gearTracker — automatic mileage & wear thresholds', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('sums startingKm + logged running km on or after addedAt, ignoring cycling and cancelled runs', () => {
    const [shoe] = addShoe({
      name: 'Novablast 5',
      brand: 'ASICS',
      startingKm: 200,
      maxKm: 600,
      addedAt: '2026-10-05',
    });

    const cancelledRun: WorkoutSession = {
      ...runOn('2026-10-10', 12),
      status: 'cancelled',
    };

    const sessions: WorkoutSession[] = [
      runOn('2026-10-01', 15), // before addedAt — ignored
      runOn('2026-10-05', 10), // on addedAt — counted
      runOn('2026-10-08', 18.5), // after addedAt — counted
      runOn('2026-10-12', 19.5), // after addedAt — counted
      rideOn('2026-10-09', 40), // cycling — ignored
      cancelledRun, // cancelled — ignored
    ];

    const summary = computeShoeMileage(shoe!, sessions);
    expect(summary.loggedRunKm).toBe(48);
    expect(summary.runCount).toBe(3);
    expect(summary.totalKm).toBe(248);
    expect(summary.remainingKm).toBe(352);
    expect(summary.wearPercent).toBe(41);
    expect(summary.status).toBe('good');
    expect(summary.fillScale).toBeCloseTo(248 / 600, 4);
  });

  it('freezes retired shoe mileage at retiredAt and sorts active shoes before retired', () => {
    const [first] = addShoe({
      name: 'Old Pair',
      startingKm: 500,
      maxKm: 600,
      addedAt: '2026-09-01',
    });
    setShoeRetired(first!.id, true, new Date('2026-10-10T12:00:00'));
    addShoe({ name: 'Fresh Pair', startingKm: 0, maxKm: 600, addedAt: '2026-10-11' });

    const sessions = [runOn('2026-10-05', 10), runOn('2026-10-15', 20)];
    const all = computeAllShoeMileages(readShoes(), sessions);

    expect(all[0]!.shoe.name).toBe('Fresh Pair');
    expect(all[0]!.totalKm).toBe(20);
    expect(all[1]!.shoe.name).toBe('Old Pair');
    // Only the Oct 5 run counts for Old Pair (retired on Oct 10)
    expect(all[1]!.loggedRunKm).toBe(10);
    expect(all[1]!.totalKm).toBe(510);
  });

  it('transitions wear status cleanly: mint (<=80%) -> amber (>80%) -> coral (>95%)', () => {
    expect(shoeWearStatus(0.41)).toBe('good');
    expect(shoeWearStatus(0.8)).toBe('good');
    expect(shoeWearStatus(0.805)).toBe('warn');
    expect(shoeWearStatus(0.95)).toBe('warn');
    expect(shoeWearStatus(0.951)).toBe('replace');
    expect(shoeWearStatus(1.15)).toBe('replace');
  });
});
