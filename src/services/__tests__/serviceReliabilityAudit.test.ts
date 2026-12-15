import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersonalRecord, WorkoutSession } from '../../types';
import { calculateStreak } from '../achievementService';
import { formatPrice } from '../billing/checkoutService';
import {
  addBodyWeight,
  calculateBMI,
  getLatestMeasurement,
  getLatestWeight,
  updateBodyWeight,
} from '../bodyStatsService';
import { mergeAIConversationsFromCloud } from '../cloudMerge';
import { getAnalyticsSummary, trackEvent, trackPageView } from '../eventTracker';
import { createPersonalExercise, removeDuplicateExercises } from '../exerciseDb';
import { STORES, clearDatabase, dbGetAll, dbPut } from '../indexedDBCore';
import { computeNutritionAdherence } from '../intelligence/nutritionAdherence';
import { readAthleteProfile } from '../intelligence/profile';
import { MIRRORED_LOCAL_KEYS } from '../localStateMirror';
import { searchFoods } from '../nutritionService';
import {
  diffSetAgainstPRs,
  getExerciseByName,
  getExerciseNames,
  getPRDisplayText,
} from '../prService';
import {
  getTrackingConsent,
  isTrackingDecided,
  setTrackingConsent,
} from '../tracking/trackingConsent';
import { readTrainingProfile } from '../trainingProfile';
import { USER_SCOPED_STORAGE_REGISTRY } from '../userScopedLocalData';
import { getWaterSettings, saveWaterSettings } from '../waterService';

describe('serviceReliabilityAudit — core service regressions & hardening', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearDatabase();
  });

  describe('prService.diffSetAgainstPRs multi-row max lookup & safety', () => {
    const makePR = (overrides: Partial<PersonalRecord>): PersonalRecord => ({
      id: crypto.randomUUID(),
      exerciseId: 'bench press',
      exerciseName: 'Bench Press',
      date: '2026-01-01T10:00:00.000Z',
      weight: 80,
      reps: 5,
      type: 'weight',
      maxWeight: 80,
      ...overrides,
    });

    it('compares against the highest historical weight, volume, and reps PR (not the first row)', () => {
      const existing: PersonalRecord[] = [
        makePR({ type: 'weight', weight: 80, reps: 5, maxWeight: 80 }),
        makePR({ type: 'weight', weight: 100, reps: 5, maxWeight: 100 }),
        makePR({ type: 'volume', weight: 80, reps: 10, maxWeight: 80 }), // 800
        makePR({ type: 'volume', weight: 100, reps: 12, maxWeight: 100 }), // 1200
        makePR({ type: 'reps', weight: 90, reps: 8, maxWeight: 90 }),
        makePR({ type: 'reps', weight: 90, reps: 12, maxWeight: 90 }),
      ];

      // 90x10 beats the first weight PR (80), first volume PR (800), and first reps PR (8),
      // yet sits BELOW the true bests (100 kg, 1200 vol, 12 reps). Must produce ZERO new PRs.
      const subMax = diffSetAgainstPRs('bench press', 'Bench Press', 90, 10, existing);
      expect(subMax.newPRs).toHaveLength(0);
      expect(subMax.newPR).toBeNull();

      // 105x13 beats all three true maximums.
      const newBest = diffSetAgainstPRs('bench press', 'Bench Press', 105, 13, existing);
      expect(newBest.newPRs.map((p) => p.type).sort()).toEqual(['reps', 'volume', 'weight']);
    });

    it('formats PR display text using typographic Hebrew gershayim (ק״ג)', () => {
      const text = getPRDisplayText(makePR({ type: 'weight', weight: 100, reps: 5 }));
      expect(text).toContain('ק״ג');
      expect(text).not.toContain('ק"ג');
    });

    it('returns safe empty values when localStorage throws SecurityError', () => {
      const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new DOMException('Blocked', 'SecurityError');
      });
      try {
        expect(getExerciseNames()).toEqual([]);
        expect(getExerciseByName('Squat')).toBeNull();
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe('eventTracker private-browsing & isolation safety', () => {
    it('does not leak events or page views across localStorage clears via shared default state', () => {
      trackEvent('workout_started', { source: 'home' });
      trackPageView('/workout');
      expect(getAnalyticsSummary().totalEvents).toBe(1);
      expect(getAnalyticsSummary().pageViews['/workout']).toBe(1);

      localStorage.clear();

      const fresh = getAnalyticsSummary();
      expect(fresh.totalEvents).toBe(0);
      expect(fresh.pageViews).toEqual({});
    });

    it('recovers cleanly from malformed stored JSON shape and storage exceptions', () => {
      localStorage.setItem('sparkos_analytics', JSON.stringify({ events: 'bad', pageViews: null }));
      expect(() => trackEvent('recovered')).not.toThrow();
      expect(() => trackPageView('/home')).not.toThrow();
      expect(getAnalyticsSummary().totalEvents).toBe(1);

      const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new DOMException('Blocked', 'SecurityError');
      });
      const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('Quota', 'QuotaExceededError');
      });
      try {
        expect(() => trackEvent('offline_event')).not.toThrow();
        expect(() => trackPageView('/settings')).not.toThrow();
        expect(getAnalyticsSummary().totalEvents).toBe(0);
      } finally {
        getSpy.mockRestore();
        setSpy.mockRestore();
      }
    });
  });

  describe('achievementService.calculateStreak DST & invalid-date guards', () => {
    const makeSession = (startTime: string): WorkoutSession => ({
      id: crypto.randomUUID(),
      templateId: null,
      date: startTime.slice(0, 10),
      startTime,
      endTime: startTime,
      duration: 1800,
      exercises: [],
      totalVolume: 0,
      notes: '',
      status: 'completed',
      rating: null,
      caloriesBurned: null,
      createdAt: startTime,
      updatedAt: startTime,
    });

    it('maintains consecutive streaks across DST changeover days', () => {
      // Covers Israel/EU/US spring-forward DST boundary days in late March.
      const sessions = [
        makeSession('2026-03-26T10:00:00'),
        makeSession('2026-03-27T10:00:00'),
        makeSession('2026-03-28T10:00:00'),
        makeSession('2026-03-29T10:00:00'),
      ];
      const info = calculateStreak(sessions, new Date('2026-03-29T18:00:00'));
      expect(info.currentStreak).toBe(4);
      expect(info.longestStreak).toBe(4);
    });

    it('ignores sessions with invalid startTime without poisoning streak calculation', () => {
      const sessions = [
        makeSession('not-a-valid-date'),
        makeSession('2026-05-10T09:00:00'),
        makeSession('2026-05-11T09:00:00'),
      ];
      const info = calculateStreak(sessions, new Date('2026-05-11T15:00:00'));
      expect(info.currentStreak).toBe(2);
      expect(info.longestStreak).toBe(2);
      expect(info.lastWorkoutDate).toBe('2026-05-11T09:00:00');
    });
  });

  describe('bodyStatsService validation & single-pass latest selection', () => {
    it('rejects NaN and Infinity weights on addBodyWeight and updateBodyWeight', async () => {
      await expect(addBodyWeight({ date: '2026-05-01', weight: Number.NaN })).rejects.toThrow();
      await expect(
        addBodyWeight({ date: '2026-05-01', weight: Number.POSITIVE_INFINITY })
      ).rejects.toThrow();

      const valid = await addBodyWeight({ date: '2026-05-01', weight: 80 });
      await expect(updateBodyWeight({ ...valid, weight: Number.NaN })).rejects.toThrow();
    });

    it('guards calculateBMI against NaN and non-positive values', () => {
      expect(calculateBMI(Number.NaN, 180)).toBe(0);
      expect(calculateBMI(80, Number.NaN)).toBe(0);
      expect(calculateBMI(-70, 180)).toBe(0);
      expect(calculateBMI(81, 180)).toBe(25);
    });

    it('selects latest weight and latest measurement by date then updatedAt', async () => {
      await dbPut(STORES.BODY_WEIGHT, {
        id: 'w-old',
        date: '2026-05-10',
        weight: 80,
        createdAt: '2026-05-10T07:00:00.000Z',
        updatedAt: '2026-05-10T07:00:00.000Z',
      });
      await dbPut(STORES.BODY_WEIGHT, {
        id: 'w-new',
        date: '2026-05-10',
        weight: 79.4,
        createdAt: '2026-05-10T07:00:00.000Z',
        updatedAt: '2026-05-10T18:00:00.000Z',
      });
      expect((await getLatestWeight())?.id).toBe('w-new');

      await dbPut(STORES.BODY_MEASUREMENTS, {
        id: 'm-1',
        date: '2026-05-09',
        waist: 84,
        createdAt: '2026-05-09T09:00:00.000Z',
      });
      await dbPut(STORES.BODY_MEASUREMENTS, {
        id: 'm-2',
        date: '2026-05-10',
        waist: 83,
        createdAt: '2026-05-10T09:00:00.000Z',
      });
      expect((await getLatestMeasurement())?.id).toBe('m-2');
    });
  });

  describe('storage-denied safety & tracking consent in-memory fallback', () => {
    it('returns safe defaults for waterSettings, trainingProfile, and athleteProfile when localStorage throws', () => {
      const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new DOMException('Blocked', 'SecurityError');
      });
      try {
        expect(getWaterSettings().goalMl).toBeGreaterThan(0);
        expect(readTrainingProfile().interests).toEqual([]);
        expect(readAthleteProfile().completeness).toBe(0);
      } finally {
        spy.mockRestore();
      }
    });

    it('guards saveWaterSettings against NaN inputs', () => {
      saveWaterSettings({ goalMl: Number.NaN, glassMl: Number.NaN });
      const saved = getWaterSettings();
      expect(Number.isFinite(saved.goalMl)).toBe(true);
      expect(Number.isFinite(saved.glassMl)).toBe(true);
    });

    it('retains tracking consent in memory when localStorage.setItem fails', () => {
      const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('QuotaExceeded', 'QuotaExceededError');
      });
      try {
        setTrackingConsent({ analytics: true, marketing: false });
        expect(isTrackingDecided()).toBe(true);
        expect(getTrackingConsent().analytics).toBe(true);
      } finally {
        setSpy.mockRestore();
        // Reset cleanly via normal storage path so subsequent tests start fresh.
        setTrackingConsent({ analytics: false, marketing: false });
        localStorage.clear();
      }
    });
  });

  describe('cloudMerge & exerciseDb data-integrity fixes', () => {
    it('detects same-length message updates in mergeAIConversationsFromCloud', async () => {
      await dbPut(STORES.AI_CONVERSATIONS, {
        id: 'conv-1',
        title: 'Coach',
        updatedAt: '2026-05-10T10:00:00.000Z',
        messages: [
          {
            id: 'msg-1',
            role: 'assistant',
            content: 'Old reply',
            timestamp: '2026-05-10T10:00:00.000Z',
          },
        ],
      });

      const res = await mergeAIConversationsFromCloud([
        {
          id: 'conv-1',
          title: 'Coach',
          updatedAt: '2026-05-10T10:00:00.000Z',
          messages: [
            {
              id: 'msg-1',
              role: 'assistant',
              content: 'Updated reply',
              timestamp: '2026-05-10T10:05:00.000Z',
            },
          ],
        },
      ]);

      expect(res.updated).toBe(1);
      const stored = await dbGetAll<{ id: string; messages?: { content?: string }[] }>(
        STORES.AI_CONVERSATIONS
      );
      expect(stored[0]?.messages?.[0]?.content).toBe('Updated reply');
    });

    it('keeps the higher-useCount duplicate in removeDuplicateExercises even if lastUsed is older', async () => {
      const heavy = await createPersonalExercise({
        name: 'Custom Press',
        muscleGroup: 'Chest',
      });
      await dbPut(STORES.PERSONAL_EXERCISES, {
        ...heavy,
        useCount: 12,
        lastUsed: '2026-01-01T10:00:00.000Z',
      });

      await dbPut(STORES.PERSONAL_EXERCISES, {
        id: crypto.randomUUID(),
        name: 'custom press',
        muscleGroup: 'Chest',
        category: 'strength',
        defaultRestTime: 60,
        defaultSets: 3,
        isFavorite: false,
        useCount: 1,
        lastUsed: '2026-06-01T10:00:00.000Z',
        createdAt: '2026-06-01T10:00:00.000Z',
      });

      const removed = await removeDuplicateExercises();
      expect(removed).toBe(1);
      const remaining = (
        await dbGetAll<{ id: string; name: string; useCount: number }>(STORES.PERSONAL_EXERCISES)
      ).filter((e) => e.name.toLowerCase() === 'custom press');
      expect(remaining).toHaveLength(1);
      expect(remaining[0]?.id).toBe(heavy.id);
      expect(remaining[0]?.useCount).toBe(12);
    });
  });

  describe('sync registries, Hebrew typography & IDB throw recovery', () => {
    it('mirrors and cleans up meal templates, volume landmarks, and companion meta keys', () => {
      expect(MIRRORED_LOCAL_KEYS).toContain('sparkos_meal_templates');
      expect(MIRRORED_LOCAL_KEYS).toContain('sparkos_volume_landmarks_v1');
      expect(USER_SCOPED_STORAGE_REGISTRY.localStorageKeys).toContain(
        'sparkos_volume_landmarks_v1'
      );
      expect(USER_SCOPED_STORAGE_REGISTRY.localStorageKeys).toContain(
        'sparkos_local_mirror_stamps'
      );
      expect(USER_SCOPED_STORAGE_REGISTRY.localStorageKeys).toContain('sparkos_program_swaps_meta');
    });

    it('uses proper Hebrew typographic quotes and matches both ASCII and geresh in searchFoods', () => {
      const priceStr = formatPrice({
        priceKey: 'pro_monthly',
        scope: 'consumer',
        grantsPlan: 'pro_monthly',
        currency: 'ILS',
        unitAmount: 3900,
        taxInclusive: true,
        billingInterval: 'month',
        trialDays: 0,
        seatLimit: null,
      });
      expect(priceStr).toContain('כולל מע״מ');
      expect(priceStr).not.toContain('מע"מ');

      const adherence = computeNutritionAdherence(
        { calories: 2000, protein: 150, carbs: 200, fat: 60 },
        { calories: 2000, protein: 150, carbs: 200, fat: 60 },
        'maintain'
      );
      expect(adherence?.summary).toContain('קל׳');
      expect(adherence?.summary).not.toContain("קל'");

      expect(searchFoods("קוטג'").some((f) => f.name === 'קוטג׳ 9%')).toBe(true);
      expect(searchFoods('קוטג׳').some((f) => f.name === 'קוטג׳ 9%')).toBe(true);
    });

    it('recovers initDB cleanly after a synchronous indexedDB.open SecurityError', async () => {
      vi.resetModules();
      const { initDB: freshInitDB } = await import('../indexedDBCore');

      let failOnce = true;
      const origOpen = indexedDB.open.bind(indexedDB);
      const openSpy = vi.spyOn(indexedDB, 'open').mockImplementation((...args) => {
        if (failOnce) {
          failOnce = false;
          throw new DOMException('IDB blocked', 'SecurityError');
        }
        return origOpen(...args);
      });

      try {
        await expect(freshInitDB()).rejects.toThrow('IDB blocked');
        const recovered = await freshInitDB();
        expect(recovered).toBeTruthy();
      } finally {
        openSpy.mockRestore();
      }
    });
  });
});
