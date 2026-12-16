// ============================================================================
// SETTINGS · BACKUP & RESTORE — the expert half of the old ExportSection.
// ============================================================================
// CSV export, full JSON backup, cloud DSAR export, restore-from-backup with
// schema validation & 25MB guard, Strong/Hevy CSV import, and storage health.

import {
  ChevronLeft,
  CloudDownload,
  Download,
  FileJson,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { showToast } from '../../../components/ui/GlobalToast';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { isSupabaseConfigured, readStoredAuthSession } from '../../../lib/supabase';
import { exportCloudAccountData } from '../../../services/accountService';
import { downloadCloudDsarExport } from '../../../services/exportService';
import type { ExternalImportPreview } from '../../../services/import/strongHevyImport';
import {
  MAX_BACKUP_FILE_BYTES,
  exportFullBackup,
  exportWorkoutHistory,
  inspectBackupPreview,
} from '../../../services/settingsService';
import { ensurePersistentStorage, getStorageHealth } from '../../../services/storagePersistence';
import { logger } from '../../../utils/logger';
import { ActionRow } from '../components/ActionRow';
import { Divider } from '../components/Divider';
import { IconBox } from '../components/IconBox';
import { BackupStatusStrips, RestorePushFailedBanner } from './BackupStatusBanners';
import {
  type PendingRestore,
  backupSectionReducer,
  buildExternalImportDescription,
  buildExternalImportToast,
  buildRestoreDescription,
  buildStorageUsageDisplay,
  commitExternalImportWithSync,
  createInitialBackupState,
  formatBackupDate,
  parseExternalCsvFile,
  restoreBackupWithCloudPush,
  retryRestoreCloudPush,
  saveLastBackupAt,
} from './backupSectionUtils';

interface BackupSectionProps {
  /** Signed-in status from Settings (falls back to stored session when standalone). */
  signedIn?: boolean;
}

function ExternalImportActionRow({
  onClick,
  disabled,
}: {
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="settings-action-row">
      <IconBox>
        <FileSpreadsheet size={15} aria-hidden="true" />
      </IconBox>
      <span className="flex-1 flex flex-col gap-0.5 min-w-0" style={{ textAlign: 'start' }}>
        <span
          style={{
            fontFamily: 'var(--font-hebrew)',
            fontSize: '15px',
            fontWeight: 500,
            color: 'var(--fs-ink)',
          }}
        >
          ייבוא אימונים מ-Strong / Hevy
        </span>
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '12.5px',
            lineHeight: 1.4,
            color: 'var(--fs-muted)',
          }}
        >
          קובץ CSV מיוצא מאפליקציות Strong או Hevy · נשמר מקומית ומסונכרן לענן
        </span>
      </span>
      <ChevronLeft
        size={16}
        aria-hidden="true"
        className="shrink-0 ltr:rotate-180"
        style={{ color: 'var(--fs-muted)', opacity: 0.7 }}
      />
    </button>
  );
}

function BackupActionRows({
  canCloudExport,
  busy,
  restoring,
  importingExternal,
  onExportCsv,
  onFullBackup,
  onCloudDsarExport,
  onRestoreClick,
  onExternalCsvClick,
}: {
  canCloudExport: boolean;
  busy: string | null;
  restoring: boolean;
  importingExternal: boolean;
  onExportCsv: () => void;
  onFullBackup: () => void;
  onCloudDsarExport: () => void;
  onRestoreClick: () => void;
  onExternalCsvClick: () => void;
}) {
  return (
    <>
      <div className="flex flex-col">
        <ActionRow
          icon={<Download size={15} aria-hidden="true" />}
          label="ייצוא היסטוריית אימונים (CSV)"
          onClick={onExportCsv}
          disabled={busy === 'csv'}
        />
        <Divider />
      </div>

      <div className="flex flex-col">
        <ActionRow
          icon={<FileJson size={15} aria-hidden="true" />}
          label="גיבוי מלא (JSON) — נתוני המכשיר"
          onClick={onFullBackup}
          disabled={busy === 'backup'}
        />
        <Divider />
      </div>

      {canCloudExport && (
        <div className="flex flex-col">
          <ActionRow
            icon={<CloudDownload size={15} aria-hidden="true" />}
            label={
              busy === 'dsar'
                ? 'מייצאים את נתוני החשבון מהענן…'
                : 'ייצוא כל נתוני החשבון מהענן (DSAR)'
            }
            onClick={onCloudDsarExport}
            disabled={busy === 'dsar'}
          />
          <Divider />
        </div>
      )}

      <div className="flex flex-col">
        <ActionRow
          icon={<Upload size={15} aria-hidden="true" />}
          label="שחזור מגיבוי (JSON)"
          onClick={onRestoreClick}
          disabled={restoring}
        />
        <Divider />
      </div>

      <div className="flex flex-col">
        <ExternalImportActionRow
          onClick={onExternalCsvClick}
          disabled={busy === 'importCsv' || importingExternal}
        />
      </div>
    </>
  );
}

function BackupConfirmDialogs({
  pendingRestore,
  onConfirmRestore,
  onCancelRestore,
  pendingExternalImport,
  importingExternal,
  onConfirmExternalImport,
  onCancelExternalImport,
}: {
  pendingRestore: PendingRestore | null;
  onConfirmRestore: () => void;
  onCancelRestore: () => void;
  pendingExternalImport: ExternalImportPreview | null;
  importingExternal: boolean;
  onConfirmExternalImport: () => void;
  onCancelExternalImport: () => void;
}) {
  const restoreDescription = pendingRestore
    ? buildRestoreDescription(pendingRestore.preview)
    : 'הנתונים מהגיבוי ימוזגו אל המכשיר וההגדרות יוחלפו. נתונים קיימים לא יימחקו, והדף ייטען מחדש בסיום.';

  const externalImportDescription = pendingExternalImport
    ? buildExternalImportDescription(pendingExternalImport)
    : '';

  return (
    <>
      <ConfirmDialog
        isOpen={pendingRestore !== null}
        onConfirm={onConfirmRestore}
        onCancel={onCancelRestore}
        title="שחזור מגיבוי"
        description={restoreDescription}
        confirmLabel="שחזרו"
        variant="warning"
      />
      <ConfirmDialog
        isOpen={pendingExternalImport !== null}
        onConfirm={onConfirmExternalImport}
        onCancel={onCancelExternalImport}
        title={
          pendingExternalImport
            ? `ייבוא אימונים מ-${pendingExternalImport.source}`
            : 'ייבוא אימונים מ-Strong / Hevy'
        }
        description={externalImportDescription}
        confirmLabel="ייבוא"
        isPending={importingExternal}
        pendingLabel="מייבאים…"
        variant="info"
      />
    </>
  );
}

export function BackupSection({ signedIn }: BackupSectionProps = {}) {
  const [state, dispatch] = useReducer(backupSectionReducer, undefined, createInitialBackupState);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const externalCsvInputRef = useRef<HTMLInputElement>(null);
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
  const handleExternalCsvClick = () => externalCsvInputRef.current?.click();

  const handleExternalCsvPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_BACKUP_FILE_BYTES) {
      showToast('קובץ ה-CSV גדול מדי (המגבלה היא 25MB).', 'error');
      return;
    }

    dispatch({ type: 'set_busy', busy: 'importCsv' });
    try {
      const preview = await parseExternalCsvFile(file);
      dispatch({ type: 'stage_external_import', preview });
    } catch (err) {
      logger.app.warn('Strong/Hevy CSV preview failed', err);
      showToast(err instanceof Error ? err.message : 'קובץ ה-CSV אינו תקין', 'error');
    } finally {
      dispatch({ type: 'set_busy', busy: null });
    }
  };

  const handleConfirmExternalImport = async () => {
    const staged = state.pendingExternalImport;
    if (!staged || state.importingExternal) return;

    dispatch({ type: 'external_import_start' });
    try {
      const result = await commitExternalImportWithSync(staged, canCloudExport);
      const toast = buildExternalImportToast(
        staged.source,
        result.imported,
        result.skippedDuplicates
      );
      showToast(toast.message, toast.variant);
      if (result.imported > 0) scheduleReload();
    } catch (err) {
      logger.app.error('External workout import failed', err);
      showToast(err instanceof Error ? err.message : 'ייבוא האימונים נכשל', 'error');
    } finally {
      dispatch({ type: 'external_import_done' });
    }
  };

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
      const { records, skipped, pushFailed } = await restoreBackupWithCloudPush(staged.text);
      if (pushFailed) {
        dispatch({ type: 'restore_push_failed', failure: { records, skipped } });
        showToast('השחזור המקומי הושלם, אך ההעלאה לענן נכשלה.', 'error');
        return;
      }
      const skippedSuffix = skipped > 0 ? ` (${skipped} לא תקינות דולגו)` : '';
      showToast(`השחזור הושלם · ${records} רשומות${skippedSuffix}`);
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
      const ok = await retryRestoreCloudPush();
      if (!ok) {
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

        <BackupActionRows
          canCloudExport={canCloudExport}
          busy={state.busy}
          restoring={state.restoring}
          importingExternal={state.importingExternal}
          onExportCsv={() => void handleExportCsv()}
          onFullBackup={() => void handleFullBackup()}
          onCloudDsarExport={() => void handleCloudDsarExport()}
          onRestoreClick={handleRestoreClick}
          onExternalCsvClick={handleExternalCsvClick}
        />
      </SettingsCard>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        aria-label="בחירת קובץ גיבוי לשחזור"
        onChange={handleRestorePick}
        style={{ display: 'none' }}
      />
      <input
        ref={externalCsvInputRef}
        type="file"
        accept=".csv,text/csv"
        aria-label="בחירת קובץ CSV לייבוא מ-Strong או Hevy"
        onChange={handleExternalCsvPick}
        style={{ display: 'none' }}
      />
      <BackupConfirmDialogs
        pendingRestore={state.pendingRestore}
        onConfirmRestore={() => void handleConfirmRestore()}
        onCancelRestore={() => dispatch({ type: 'stage_restore', restore: null })}
        pendingExternalImport={state.pendingExternalImport}
        importingExternal={state.importingExternal}
        onConfirmExternalImport={() => void handleConfirmExternalImport()}
        onCancelExternalImport={() => dispatch({ type: 'stage_external_import', preview: null })}
      />
    </div>
  );
}

export default BackupSection;
