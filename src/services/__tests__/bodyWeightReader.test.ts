// ============================================================================
// One body weight: the latest weigh-in IS the body weight; the profile weight
// is only the fallback; a Settings edit is a weigh-in; a weigh-in keeps the
// profile weight (read synchronously by the calorie target) in step.
// ============================================================================

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../supabaseAuth', () => {
  const getCurrentUser = vi.fn(async () => null);
  return {
    getCurrentUser,
    resolveCurrentUserOrNull: () => getCurrentUser().catch(() => null),
  };
});

vi.mock('../supabaseSync', () => ({
  deleteCloudBodyWeight: vi.fn(),
  deleteCloudRecoveryLog: vi.fn(),
  syncBodyMeasurement: vi.fn(),
  syncBodyWeight: vi.fn(),
  syncRecoveryLog: vi.fn(),
}));

vi.mock('../syncEngine', () => ({ syncWithRetry: vi.fn(() => Promise.resolve(true)) }));

const mirrorLocalKey = vi.hoisted(() => vi.fn());
vi.mock('../localStateMirror', () => ({ mirrorLocalKey }));

import {
  type BodyWeightEntry,
  addBodyWeight,
  deleteBodyWeight,
  getBodyWeightsByDateRange,
  getLatestWeight,
  updateBodyWeight,
} from '../bodyStatsService';
import {
  getBodyWeightKg,
  isRecordableProfileWeight,
  recordWeighInFromProfile,
  resolveBodyWeightKg,
} from '../bodyWeightReader';
import { STORES, clearDatabase, dbPut } from '../indexedDBCore';

const PROFILE_KEY = 'user_profile';
const storedProfileWeight = (): unknown =>
  (JSON.parse(localStorage.getItem(PROFILE_KEY) ?? '{}') as { weight?: unknown }).weight;

const entry = (
  over: Partial<BodyWeightEntry> & Pick<BodyWeightEntry, 'id' | 'date' | 'weight'>
) => ({
  createdAt: '2026-10-01T08:00:00.000Z',
  ...over,
});

beforeEach(async () => {
  await clearDatabase();
  localStorage.clear();
  mirrorLocalKey.mockClear();
});

afterEach(async () => {
  await clearDatabase();
  localStorage.clear();
});

describe('resolveBodyWeightKg — precedence', () => {
  it('prefers the latest weigh-in over the profile weight', () => {
    expect(resolveBodyWeightKg(78, 85)).toBe(78);
  });

  it('falls back to the profile weight only when there is no weigh-in', () => {
    expect(resolveBodyWeightKg(null, 85)).toBe(85);
    expect(resolveBodyWeightKg(undefined, 85)).toBe(85);
    expect(resolveBodyWeightKg(0, 85)).toBe(85);
  });

  it('returns null rather than a guess when neither exists', () => {
    expect(resolveBodyWeightKg(null, null)).toBeNull();
    expect(resolveBodyWeightKg(Number.NaN, undefined)).toBeNull();
  });
});

describe('getBodyWeightKg — the one reader', () => {
  it('reads the latest weigh-in even when the profile still holds an older weight', async () => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ name: 'דנה', weight: 85 }));
    await dbPut(STORES.BODY_WEIGHT, entry({ id: 'a', date: '2026-10-01', weight: 82 }));
    await dbPut(STORES.BODY_WEIGHT, entry({ id: 'b', date: '2026-10-20', weight: 79.5 }));

    expect(await getBodyWeightKg()).toBe(79.5);
  });

  it('uses the profile weight when the user never weighed in', async () => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ weight: 85 }));
    expect(await getBodyWeightKg()).toBe(85);
  });

  it('uses the onboarding weight when neither a weigh-in nor a Settings weight exists', async () => {
    localStorage.setItem('onboarding_data', JSON.stringify({ weight: 70 }));
    expect(await getBodyWeightKg()).toBe(70);
  });

  it('is null with no weight anywhere', async () => {
    expect(await getBodyWeightKg()).toBeNull();
  });
});

describe('getLatestWeight — same-day tie', () => {
  it('returns the weigh-in written last when two share a date', async () => {
    await dbPut(
      STORES.BODY_WEIGHT,
      entry({ id: 'zzz', date: '2026-10-28', weight: 80, updatedAt: '2026-10-28T07:00:00.000Z' })
    );
    await dbPut(
      STORES.BODY_WEIGHT,
      entry({ id: 'aaa', date: '2026-10-28', weight: 79, updatedAt: '2026-10-28T19:00:00.000Z' })
    );

    expect((await getLatestWeight())?.weight).toBe(79);
  });
});

describe('recordWeighInFromProfile — a Settings edit is a weigh-in', () => {
  it('adds a weigh-in for today when there is none', async () => {
    await recordWeighInFromProfile(81, '2026-10-29');

    const rows = await getBodyWeightsByDateRange('2026-10-29', '2026-10-29');
    expect(rows.map((r) => r.weight)).toEqual([81]);
    expect(await getBodyWeightKg()).toBe(81);
  });

  it("updates today's weigh-in instead of adding a second one", async () => {
    await recordWeighInFromProfile(81, '2026-10-29');
    await recordWeighInFromProfile(80.5, '2026-10-29');

    const rows = await getBodyWeightsByDateRange('2026-10-29', '2026-10-29');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.weight).toBe(80.5);
  });

  it('keeps the notes of the weigh-in it updates', async () => {
    await dbPut(
      STORES.BODY_WEIGHT,
      entry({ id: 'n1', date: '2026-10-29', weight: 82, notes: 'אחרי ארוחת בוקר' })
    );
    await recordWeighInFromProfile(81, '2026-10-29');

    const rows = await getBodyWeightsByDateRange('2026-10-29', '2026-10-29');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 'n1', weight: 81, notes: 'אחרי ארוחת בוקר' });
  });

  it('ignores a half-typed or out-of-band value', async () => {
    await recordWeighInFromProfile(8, '2026-10-29');
    await recordWeighInFromProfile(301, '2026-10-29');

    expect(await getBodyWeightsByDateRange('0000-01-01', '9999-12-31')).toHaveLength(0);
    expect(isRecordableProfileWeight(30)).toBe(true);
    expect(isRecordableProfileWeight(300)).toBe(true);
    expect(isRecordableProfileWeight('')).toBe(false);
  });
});

describe('weigh-in -> profile weight (the calorie target reads the profile synchronously)', () => {
  it('writes the latest weigh-in into an existing profile and mirrors it', async () => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ name: 'דנה', height: 165, weight: 85 }));

    await addBodyWeight({ date: '2026-10-29', weight: 78 });

    expect(JSON.parse(localStorage.getItem(PROFILE_KEY) ?? '{}')).toEqual({
      name: 'דנה',
      height: 165,
      weight: 78,
    });
    expect(mirrorLocalKey).toHaveBeenCalledWith(PROFILE_KEY);
  });

  it('a back-dated weigh-in does not replace a newer one in the profile', async () => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ weight: 85 }));
    await addBodyWeight({ date: '2026-10-29', weight: 78 });
    await addBodyWeight({ date: '2026-09-01', weight: 90 });

    expect(storedProfileWeight()).toBe(78);
  });

  it('editing and deleting a weigh-in keep the profile on the latest one', async () => {
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ weight: 85 }));
    await addBodyWeight({ date: '2026-10-01', weight: 82 });
    const latest = await addBodyWeight({ date: '2026-10-29', weight: 78 });

    await updateBodyWeight({ ...latest, weight: 77 });
    expect(storedProfileWeight()).toBe(77);

    await deleteBodyWeight(latest.id);
    expect(storedProfileWeight()).toBe(82);
  });

  it('never creates a profile (that would cancel the onboarding seed in AppRouter)', async () => {
    await addBodyWeight({ date: '2026-10-29', weight: 78 });

    expect(localStorage.getItem(PROFILE_KEY)).toBeNull();
    expect(mirrorLocalKey).not.toHaveBeenCalled();
  });
});
