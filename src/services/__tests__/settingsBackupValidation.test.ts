import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadCloudDsarExport } from '../exportService';
import { STORES, clearDatabase, dbGetAll, dbPut } from '../indexedDBCore';
import {
  BACKUP_SCHEMA_VERSION,
  BACKUP_SETTINGS_TO_LS,
  MAX_BACKUP_FILE_BYTES,
  buildFullBackup,
  importFullBackup,
  inspectBackupPreview,
} from '../settingsService';

beforeEach(async () => {
  await clearDatabase();
  localStorage.clear();
});

afterEach(async () => {
  await clearDatabase();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('v1.2.0 backup settings coverage & backward compatibility', () => {
  it('exports schema version 1.2.0 and includes all newly added settings keys', async () => {
    expect(BACKUP_SCHEMA_VERSION).toBe('1.2.0');
    expect(MAX_BACKUP_FILE_BYTES).toBe(25 * 1024 * 1024);

    localStorage.setItem('workout_rest_days', JSON.stringify(['2026-12-01', '2026-12-04']));
    localStorage.setItem(
      'onboarding_data',
      JSON.stringify({ daysPerWeek: 4, equipment: 'gym', trainingInterests: ['strength'] })
    );
    localStorage.setItem(
      'sparkos_notification_config',
      JSON.stringify({ workoutReminderEnabled: true, workoutReminderTime: '18:30' })
    );
    localStorage.setItem('coach:quick-replies', JSON.stringify(['עבודה נהדרת!']));
    localStorage.setItem(
      'sparkos_meal_templates',
      JSON.stringify([{ id: 'mt-1', name: 'ארוחת בוקר חלבון', foods: [] }])
    );

    const backup = await buildFullBackup();
    expect(backup.version).toBe('1.2.0');
    expect(backup.settings.workoutRestDays).toBe(JSON.stringify(['2026-12-01', '2026-12-04']));
    expect(backup.settings.onboardingData).toContain('"daysPerWeek":4');
    expect(backup.settings.notificationConfig).toContain('"workoutReminderTime":"18:30"');
    expect(backup.settings.coachQuickReplies).toBe(JSON.stringify(['עבודה נהדרת!']));
    expect(backup.settings.mealTemplates).toContain('"mt-1"');

    // Verify full round-trip after clearing localStorage.
    localStorage.clear();
    const preview = inspectBackupPreview(JSON.stringify(backup));
    expect(preview.version).toBe('1.2.0');
    expect(preview.settingsCount).toBe(5);
    expect(preview.skippedSettings).toBe(0);

    const restored = await importFullBackup(JSON.stringify(backup));
    expect(restored.settings).toBe(5);
    expect(localStorage.getItem('workout_rest_days')).toBe(
      JSON.stringify(['2026-12-01', '2026-12-04'])
    );
    expect(localStorage.getItem('onboarding_data')).toContain('"daysPerWeek":4');
    expect(localStorage.getItem('sparkos_notification_config')).toContain(
      '"workoutReminderTime":"18:30"'
    );
    expect(localStorage.getItem('coach:quick-replies')).toBe(JSON.stringify(['עבודה נהדרת!']));
    expect(localStorage.getItem('sparkos_meal_templates')).toContain('"mt-1"');
    expect(Object.values(BACKUP_SETTINGS_TO_LS)).toEqual(
      expect.arrayContaining([
        'workout_rest_days',
        'onboarding_data',
        'sparkos_notification_config',
        'coach:quick-replies',
        'sparkos_meal_templates',
      ])
    );
  });

  it('stays backward-compatible with v1.0.0 and v1.1.0 backups', async () => {
    const legacyV11 = {
      version: '1.1.0',
      exportDate: '2026-08-01T10:00:00Z',
      data: {
        sessions: [{ id: 's-legacy', startTime: '2026-07-30T09:00:00Z', exercises: [] }],
        templates: [{ id: 't-legacy', name: 'Full Body', exercises: [] }],
      },
      settings: {
        userProfile: JSON.stringify({ name: 'דנה' }),
        workoutPrefs: null,
      },
    };

    const preview = inspectBackupPreview(JSON.stringify(legacyV11));
    expect(preview.version).toBe('1.1.0');
    expect(preview.valid).toBe(2);
    expect(preview.skipped).toBe(0);
    expect(preview.settingsCount).toBe(1);

    const restored = await importFullBackup(JSON.stringify(legacyV11));
    expect(restored.records).toBe(2);
    expect(restored.valid).toBe(2);
    expect(restored.skipped).toBe(0);
    expect(restored.settings).toBe(1);
    expect(localStorage.getItem('user_profile')).toBe(JSON.stringify({ name: 'דנה' }));
  });
});

describe('empty & oversized backup rejection', () => {
  it('rejects empty backups with 0 valid records and 0 settings', async () => {
    const emptyShapes = [
      JSON.stringify({ version: '1.2.0', data: {} }),
      JSON.stringify({ version: '1.2.0', data: { sessions: [], templates: [] }, settings: {} }),
      JSON.stringify({
        version: '1.2.0',
        data: { sessions: [] },
        settings: { userProfile: null, workoutPrefs: null },
      }),
      // Only invalid rows and invalid settings -> 0 valid records and 0 valid settings.
      JSON.stringify({
        version: '1.2.0',
        data: {
          sessions: [{ id: '', startTime: 'bad-date' }, 'not-an-object'],
          bodyWeight: [{ id: 'bw-bad', date: '2026-12-01', weight: -10 }],
        },
        settings: { userProfile: '{invalid json' },
      }),
    ];

    for (const raw of emptyShapes) {
      expect(() => inspectBackupPreview(raw)).toThrow(/ריק/);
      await expect(importFullBackup(raw)).rejects.toThrow(/ריק/);
    }
  });

  it('rejects backups exceeding MAX_BACKUP_FILE_BYTES', async () => {
    const oversized = 'x'.repeat(MAX_BACKUP_FILE_BYTES + 1);
    expect(() => inspectBackupPreview(oversized)).toThrow(/גדול מדי/);
    await expect(importFullBackup(oversized)).rejects.toThrow(/גדול מדי/);
  });
});

describe('per-store row validation and skipped counts', () => {
  it('validates per-store schemas, counts skipped rows, and restores valid rows', async () => {
    const mixedBackup = {
      version: '1.2.0',
      exportDate: '2026-12-06T10:00:00Z',
      data: {
        sessions: [
          {
            id: 'sess-ok',
            date: '2026-12-05',
            startTime: '2026-12-05T10:00:00Z',
            exercises: [{ id: 'ex-1', exerciseName: 'סקוואט', sets: [] }],
          },
          // Missing startTime
          { id: 'sess-no-start', exercises: [] },
          // Invalid exercises (not an array)
          { id: 'sess-bad-ex', startTime: '2026-12-05T10:00:00Z', exercises: 'corrupt' },
          // Missing id
          { startTime: '2026-12-05T10:00:00Z', exercises: [] },
        ],
        templates: [
          { id: 'tmpl-ok', name: 'דחיפה', exercises: [] },
          // Missing name
          { id: 'tmpl-no-name', exercises: [] },
          // Corrupt exercises
          { id: 'tmpl-bad-ex', name: 'משיכה', exercises: null },
        ],
        bodyWeight: [
          { id: 'bw-ok', date: '2026-12-05', weight: 74.5 },
          // String weight
          { id: 'bw-str', date: '2026-12-05', weight: '74.5' },
          // Non-positive weight
          { id: 'bw-zero', date: '2026-12-05', weight: 0 },
          // Missing date
          { id: 'bw-nodate', weight: 72 },
        ],
        waterLogs: [
          { id: 'water-ok', date: '2026-12-05', amountMl: 500 },
          { id: 'water-neg', date: '2026-12-05', amountMl: -50 },
        ],
        aiConversations: [
          { id: 'conv-ok', title: 'שיחה', messages: [] },
          { id: 'conv-bad', title: 'בלי הודעות', messages: 'not-array' },
        ],
        userSettings: [{ key: 'app_custom_flag', value: {} }, { id: 'missing-key-field' }],
      },
      settings: {
        workoutRestDays: JSON.stringify(['2026-12-01']),
        workoutPrefs: '{not-valid-json',
      },
    };

    const json = JSON.stringify(mixedBackup);
    const preview = inspectBackupPreview(json);
    expect(preview.sessions).toBe(1);
    expect(preview.templates).toBe(1);
    expect(preview.bodyWeight).toBe(1);
    expect(preview.totalRecords).toBe(6);
    expect(preview.valid).toBe(6);
    // 3 sessions + 2 templates + 3 bodyWeight + 1 water + 1 conv + 1 userSetting = 11 invalid
    expect(preview.skipped).toBe(11);
    expect(preview.settingsCount).toBe(1);
    expect(preview.skippedSettings).toBe(1);

    const restored = await importFullBackup(json);
    expect(restored.records).toBe(6);
    expect(restored.valid).toBe(6);
    expect(restored.skipped).toBe(11);
    expect(restored.settings).toBe(1);
    expect(restored.skippedSettings).toBe(1);

    expect(await dbGetAll(STORES.WORKOUT_SESSIONS)).toHaveLength(1);
    expect(await dbGetAll(STORES.WORKOUT_TEMPLATES)).toHaveLength(1);
    expect(await dbGetAll(STORES.BODY_WEIGHT)).toHaveLength(1);
    expect(await dbGetAll(STORES.WATER_LOGS)).toHaveLength(1);
    expect(await dbGetAll(STORES.AI_CONVERSATIONS)).toHaveLength(1);
    expect(await dbGetAll(STORES.USER_SETTINGS)).toHaveLength(1);
    expect(localStorage.getItem('workout_rest_days')).toBe(JSON.stringify(['2026-12-01']));
    expect(localStorage.getItem('workout_prefs')).toBeNull();
  });

  it('merges valid records without overwriting unrelated existing rows', async () => {
    await dbPut(STORES.BODY_WEIGHT, { id: 'bw-existing', date: '2026-11-01', weight: 76 });
    const incoming = {
      version: '1.2.0',
      data: {
        bodyWeight: [{ id: 'bw-new', date: '2026-12-01', weight: 75 }],
      },
    };

    const result = await importFullBackup(JSON.stringify(incoming));
    expect(result.valid).toBe(1);
    expect(result.skipped).toBe(0);
    const all = await dbGetAll<{ id: string }>(STORES.BODY_WEIGHT);
    expect(all.map((r) => r.id).sort()).toEqual(['bw-existing', 'bw-new']);
  });
});

describe('dbPut write failures increment skipped instead of being swallowed', () => {
  afterEach(() => {
    vi.doUnmock('../../lib/supabase');
    vi.doUnmock('../indexedDBCore');
    vi.resetModules();
  });

  it('counts failed dbPut rows in skipped and keeps valid count accurate', async () => {
    vi.resetModules();
    let callCount = 0;
    const dbPutSpy = vi.fn(async () => {
      callCount++;
      if (callCount === 2) {
        throw new Error('QuotaExceededError');
      }
    });

    vi.doMock('../../lib/supabase', () => ({
      isSupabaseConfigured: () => false,
      supabase: null,
    }));
    vi.doMock('../indexedDBCore', async (importOriginal) => {
      const actual = await importOriginal<typeof import('../indexedDBCore')>();
      return {
        ...actual,
        dbPut: dbPutSpy,
      };
    });

    const { importFullBackup: importWithFault } = await import('../settingsService');
    const payload = {
      version: '1.2.0',
      data: {
        bodyWeight: [
          { id: 'bw-1', date: '2026-12-01', weight: 75 },
          { id: 'bw-2', date: '2026-12-02', weight: 74.8 },
          { id: 'bw-3', date: '2026-12-03', weight: 74.6 },
        ],
      },
    };

    const result = await importWithFault(JSON.stringify(payload));
    expect(dbPutSpy).toHaveBeenCalledTimes(3);
    expect(result.records).toBe(2);
    expect(result.valid).toBe(2);
    expect(result.skipped).toBe(1);
  });
});

describe('downloadCloudDsarExport', () => {
  it('triggers a timestamped JSON download for cloud DSAR data', async () => {
    let capturedBlob: Blob | null = null;
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn((blob: Blob) => {
        capturedBlob = blob;
        return 'blob:dsar';
      }),
      revokeObjectURL,
    });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const payload = { exportedAt: '2026-12-06T12:00:00Z', tables: { profiles: [{ id: 'u1' }] } };
    const filename = downloadCloudDsarExport(payload);

    expect(filename).toMatch(/^sparkos-cloud-data-\d{4}-\d{2}-\d{2}\.json$/);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(capturedBlob).not.toBeNull();
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(capturedBlob!);
    });
    expect(JSON.parse(text)).toEqual(payload);
  });
});
