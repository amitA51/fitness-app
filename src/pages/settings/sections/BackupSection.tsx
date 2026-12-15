// ============================================================================
// SETTINGS · BACKUP & RESTORE — the expert half of the old ExportSection.
// ============================================================================
// CSV export, full JSON backup, cloud DSAR export, restore-from-backup with
// schema validation & 25MB guard, and storage quota health.

import { CloudDownload, Download, FileJson, Upload } from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { showToast } from '../../../components/ui/GlobalToast';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { isSupabaseConfigured, readStoredAuthSession } from '../../../lib/supabase';
import { exportCloudAccountData } from '../../../services/accountService';
import { downloadCloudDsarExport } from '../../../services/exportService';
import {
  MAX_BACKUP_FILE_BYTES,
  exportFullBackup,
  exportWorkoutHistory,
  importFullBackup,
  inspectBackupPreview,
} from '../../../services/settingsService';
import { ensurePersistentStorage, getStorageHealth } from '../../../services/storagePersistence';
import { logger } from '../../../utils/logger';
import { ActionRow } from '../components/ActionRow';
import { Divider } from '../components/Divider';
import { BackupStatusStrips, RestorePushFailedBanner } from './BackupStatusBanners';
import {
  backupSectionReducer,
  buildRestoreDescription,
  buildStorageUsageDisplay,
  createInitialBackupState,
  formatBackupDate,
  saveLastBackupAt,
} from './backupSectionUtils';

interface BackupSectionProps {
  /** Signed-in status from Settings (falls back to stored session when standalone). */
  signedIn?: boolean;
}

export function BackupSection({ signedIn }: BackupSectionProps = {}) {
  const [state, dispatch] = useReducer(backupSectionReducer, undefined, createInitialBackupState);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const reloadTimersRef = useRef<number[]>([]);

  const canCloudExport =
    isSupabaseConfigured() &&
    (signedIn !== undefined ? signedIn : Boolean(readStoredAuthSession()?.user));

  const scheduleReload = useCallback(() => {
    reloadTimersRef.current.push(window.setTimeout(() => window.location.reload(), 1200));
  }, []);

  const refreshStorageHealth = useCallback(async () => {
    try {
      const health = await getStorageHealth();
      dispatch({ type: 'set_storage_health', health });
    } catch {
      // Non-fatal: unsupported browser storage API.
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timers = reloadTimersRef.current;
    void getStorageHealth()
      .then((health) => {
        if (active) dispatch({ type: 'set_storage_health', health });
      })
      .catch(() => undefined);
    return () => {
      active = false;
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, []);

  const lastBackupLabel = useMemo(
    () => formatBackupDate(state.lastBackupAt, true),
    [state.lastBackupAt]
  );

  const storageUsageDisplay = useMemo(
    () => buildStorageUsageDisplay(state.storageHealth),
    [state.storageHealth]
  );

  const handleRequestPersistentStorage = async () => {
    if (state.requestingPersist) return;
    dispatch({ type: 'set_requesting_persist', requesting: true });
    try {
      const granted = await ensurePersistentStorage();
      await refreshStorageHealth();
      showToast(
        granted ? 'האחסון המקומי הוגדר כקבוע' : 'הדפדפן לא אישר אחסון קבוע כרגע',
        granted ? 'success' : 'info'
      );
    } finally {
      dispatch({ type: 'set_requesting_persist', requesting: false });
    }
  };

  const handleRestoreClick = () => fileInputRef.current?.click();

  const handleRestorePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = ''; // let the same file be re-picked later
    if (!file) return;

    if (file.size > MAX_BACKUP_FILE_BYTES) {
      showToast('קובץ הגיבוי גדול מדי (המגבלה היא 25MB).', 'error');
      return;
    }

    try {
      const text = await file.text();
      const preview = inspectBackupPreview(text);
      dispatch({ type: 'stage_restore', restore: { text, preview } });
    } catch (err) {
      logger.app.warn('Backup preview validation failed', err);
      showToast(err instanceof Error ? err.message : 'קובץ הגיבוי אינו תקין', 'error');
    }
  };

  const handleConfirmRestore = async () => {
    const staged = state.pendingRestore;
    if (!staged) return;
    dispatch({ type: 'restore_start' });
    try {
      const result = await importFullBackup(staged.text);

      let pushFailed = false;
      if (result.written.length > 0) {
        try {
          const { syncAllData } = await import('../../../services/supabaseSync');
          const sync = await syncAllData();
          pushFailed = !sync.success && sync.error !== 'Not authenticated';
          if (pushFailed) logger.sync.error('Restore push to cloud failed', sync.error);
        } catch (syncErr) {
          pushFailed = true;
          logger.sync.error('Restore push to cloud threw', syncErr);
        }
      }

      if (pushFailed) {
        dispatch({
          type: 'restore_push_failed',
          failure: { records: result.records, skipped: result.skipped },
        });
        showToast('השחזור המקומי הושלם, אך ההעלאה לענן נכשלה.', 'error');
        return;
      }

      const skippedSuffix = result.skipped > 0 ? ` (${result.skipped} לא תקינות דולגו)` : '';
      showToast(`השחזור הושלם · ${result.records} רשומות${skippedSuffix}`);
      scheduleReload();
    } catch (e) {
      logger.app.error('Restore failed', e);
      showToast(e instanceof Error ? e.message : 'השחזור נכשל', 'error');
    } finally {
      dispatch({ type: 'restore_done' });
    }
  };

  const handleRetryCloudPush = async () => {
    if (state.retryingPush) return;
    dispatch({ type: 'set_retrying_push', retrying: true });
    try {
      const { syncAllData } = await import('../../../services/supabaseSync');
      const sync = await syncAllData();
      if (!sync.success && sync.error !== 'Not authenticated') {
        logger.sync.error('Restore retry cloud push failed', sync.error);
        showToast('ההעלאה לענן עדיין נכשלת. בדקו את החיבור ונסו שוב.', 'error');
        return;
      }
      dispatch({ type: 'retry_push_succeeded' });
      showToast('הנתונים המשוחזרים הועלו לענן בהצלחה');
      scheduleReload();
    } catch (err) {
      logger.sync.error('Restore retry cloud push threw', err);
      showToast('ההעלאה לענן נכשלה. בדקו את החיבור ונסו שוב.', 'error');
    } finally {
      dispatch({ type: 'set_retrying_push', retrying: false });
    }
  };

  const handleExportCsv = async () => {
    if (state.busy) return;
    dispatch({ type: 'set_busy', busy: 'csv' });
    try {
      await exportWorkoutHistory();
      showToast('הקובץ יוצא בהצלחה');
    } catch (e) {
      logger.app.error('Export failed', e);
      showToast('הייצוא נכשל', 'error');
    } finally {
      dispatch({ type: 'set_busy', busy: null });
    }
  };

  const handleFullBackup = async () => {
    if (state.busy) return;
    dispatch({ type: 'set_busy', busy: 'backup' });
    try {
      await exportFullBackup();
      const nowIso = new Date().toISOString();
      saveLastBackupAt(nowIso);
      dispatch({ type: 'set_last_backup_at', iso: nowIso });
      showToast('הקובץ יוצא בהצלחה');
    } catch (e) {
      logger.app.error('Backup export failed', e);
      showToast('הייצוא נכשל', 'error');
    } finally {
      dispatch({ type: 'set_busy', busy: null });
    }
  };

  const handleCloudDsarExport = async () => {
    if (state.busy) return;
    dispatch({ type: 'set_busy', busy: 'dsar' });
    try {
      const result = await exportCloudAccountData();
      if (!result.ok) {
        showToast(result.message, 'error');
        return;
      }
      downloadCloudDsarExport(result.data);
      showToast('נתוני החשבון מהענן יוצאו בהצלחה');
    } catch (err) {
      logger.app.error('Cloud DSAR export failed', err);
      showToast('ייצוא נתוני החשבון מהענן נכשל', 'error');
    } finally {
      dispatch({ type: 'set_busy', busy: null });
    }
  };

  const restoreDescription = state.pendingRestore
    ? buildRestoreDescription(state.pendingRestore.preview)
    : 'הנתונים מהגיבוי ימוזגו אל המכשיר וההגדרות יוחלפו. נתונים קיימים לא יימחקו, והדף ייטען מחדש בסיום.';

  return (
    <div className="space-y-3">
      {state.restorePushFailed && (
        <RestorePushFailedBanner
          failure={state.restorePushFailed}
          retrying={state.retryingPush}
          onRetry={() => void handleRetryCloudPush()}
        />
      )}

      <SettingsCard>
        <BackupStatusStrips
          lastBackupLabel={lastBackupLabel}
          storageHealth={state.storageHealth}
          storageUsageDisplay={storageUsageDisplay}
          requestingPersist={state.requestingPersist}
          onRequestPersist={() => void handleRequestPersistentStorage()}
        />

        <div className="flex flex-col">
          <ActionRow
            icon={<Download size={15} aria-hidden="true" />}
            label="ייצוא היסטוריית אימונים (CSV)"
            onClick={handleExportCsv}
            disabled={state.busy === 'csv'}
          />
          <Divider />
        </div>

        <div className="flex flex-col">
          <ActionRow
            icon={<FileJson size={15} aria-hidden="true" />}
            label="גיבוי מלא (JSON) — נתוני המכשיר"
            onClick={handleFullBackup}
            disabled={state.busy === 'backup'}
          />
          <Divider />
        </div>

        {canCloudExport && (
          <div className="flex flex-col">
            <ActionRow
              icon={<CloudDownload size={15} aria-hidden="true" />}
              label={
                state.busy === 'dsar'
                  ? 'מייצאים את נתוני החשבון מהענן…'
                  : 'ייצוא כל נתוני החשבון מהענן (DSAR)'
              }
              onClick={() => void handleCloudDsarExport()}
              disabled={state.busy === 'dsar'}
            />
            <Divider />
          </div>
        )}

        <div className="flex flex-col">
          <ActionRow
            icon={<Upload size={15} aria-hidden="true" />}
            label="שחזור מגיבוי (JSON)"
            onClick={handleRestoreClick}
            disabled={state.restoring}
          />
        </div>
      </SettingsCard>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        aria-label="בחירת קובץ גיבוי לשחזור"
        onChange={handleRestorePick}
        style={{ display: 'none' }}
      />
      <ConfirmDialog
        isOpen={state.pendingRestore !== null}
        onConfirm={() => void handleConfirmRestore()}
        onCancel={() => dispatch({ type: 'stage_restore', restore: null })}
        title="שחזור מגיבוי"
        description={restoreDescription}
        confirmLabel="שחזרו"
        variant="warning"
      />
    </div>
  );
}

export default BackupSection;
