// ============================================================================
// SETTINGS · BACKUP & RESTORE — the expert half of the old ExportSection.
// ============================================================================
// CSV export, full JSON backup, cloud DSAR export, restore-from-backup with
// schema validation & 25MB guard, and storage quota health.

import {
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Download,
  FileJson,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { showToast } from '../../../components/ui/GlobalToast';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { isSupabaseConfigured, readStoredAuthSession } from '../../../lib/supabase';
import { exportCloudAccountData } from '../../../services/accountService';
import { downloadCloudDsarExport } from '../../../services/exportService';
import {
  type BackupPreview,
  MAX_BACKUP_FILE_BYTES,
  exportFullBackup,
  exportWorkoutHistory,
  importFullBackup,
  inspectBackupPreview,
} from '../../../services/settingsService';
import {
  type StorageHealth,
  ensurePersistentStorage,
  getStorageHealth,
} from '../../../services/storagePersistence';
import { logger } from '../../../utils/logger';
import { ActionRow } from '../components/ActionRow';
import { Divider } from '../components/Divider';

const LAST_BACKUP_STORAGE_KEY = 'sparkos_last_backup_at';

const backupTimestampFormatter = new Intl.DateTimeFormat('he-IL', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const backupDateFormatter = new Intl.DateTimeFormat('he-IL', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function readLastBackupAt(): string | null {
  try {
    return localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveLastBackupAt(iso: string): void {
  try {
    localStorage.setItem(LAST_BACKUP_STORAGE_KEY, iso);
  } catch {
    // Non-fatal: private browsing or full storage.
  }
}

function formatBackupDate(iso: string | null, withTime: boolean): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return (withTime ? backupTimestampFormatter : backupDateFormatter).format(d);
}

function formatBytes(bytes: number): { value: string; unit: string } {
  if (bytes >= 1024 * 1024 * 1024) {
    return { value: (bytes / (1024 * 1024 * 1024)).toFixed(1), unit: 'GB' };
  }
  if (bytes >= 1024 * 1024) {
    return { value: (bytes / (1024 * 1024)).toFixed(1), unit: 'MB' };
  }
  return { value: String(Math.max(1, Math.round(bytes / 1024))), unit: 'KB' };
}

interface PendingRestore {
  text: string;
  preview: BackupPreview;
}

function buildRestoreDescription(preview: BackupPreview): string {
  const details: string[] = [];
  if (preview.sessions > 0) {
    details.push(preview.sessions === 1 ? 'אימון אחד' : `${preview.sessions} אימונים`);
  }
  if (preview.templates > 0) {
    details.push(preview.templates === 1 ? 'תבנית אחת' : `${preview.templates} תבניות`);
  }
  if (preview.personalRecords > 0) {
    details.push(
      preview.personalRecords === 1 ? 'שיא אישי אחד' : `${preview.personalRecords} שיאים אישיים`
    );
  }
  if (preview.bodyWeight > 0) {
    details.push(preview.bodyWeight === 1 ? 'מדידת משקל אחת' : `${preview.bodyWeight} מדידות משקל`);
  }
  if (preview.recoveryLogs > 0) {
    details.push(
      preview.recoveryLogs === 1 ? 'דיווח התאוששות אחד' : `${preview.recoveryLogs} דיווחי התאוששות`
    );
  }
  if (preview.nutritionLogs > 0) {
    details.push(
      preview.nutritionLogs === 1 ? 'רישום תזונה אחד' : `${preview.nutritionLogs} רישומי תזונה`
    );
  }
  if (preview.settingsCount > 0) {
    details.push(preview.settingsCount === 1 ? 'הגדרה אחת' : `${preview.settingsCount} הגדרות`);
  }

  const dateLabel = formatBackupDate(preview.exportDate, false);
  const summaryPrefix =
    details.length > 0
      ? `נמצאו בגיבוי: ${details.join(', ')} (סה״כ ${preview.valid} רשומות תקינות${dateLabel ? `, מתאריך ${dateLabel}` : ''}). `
      : `נמצאו בגיבוי ${preview.valid} רשומות תקינות${dateLabel ? ` מתאריך ${dateLabel}` : ''}. `;

  const skippedParts: string[] = [];
  if (preview.skipped > 0) {
    skippedParts.push(
      preview.skipped === 1
        ? 'רשומה אחת לא תקינה תדולג'
        : `${preview.skipped} רשומות לא תקינות ידולגו`
    );
  }
  if (preview.skippedSettings > 0) {
    skippedParts.push(
      preview.skippedSettings === 1
        ? 'הגדרה אחת לא תקינה תדולג'
        : `${preview.skippedSettings} הגדרות לא תקינות ידולגו`
    );
  }
  const skippedNotice = skippedParts.length > 0 ? `שימו לב: ${skippedParts.join(' ו־')}. ` : '';

  return `${summaryPrefix}${skippedNotice}הנתונים מהגיבוי ימוזגו אל המכשיר וההגדרות יוחלפו ללא מחיקת מידע קיים, והדף ייטען מחדש בסיום.`;
}

interface BackupSectionProps {
  /** Signed-in status from Settings (falls back to stored session when standalone). */
  signedIn?: boolean;
}

export function BackupSection({ signedIn }: BackupSectionProps = {}) {
  const [busy, setBusy] = useState<'csv' | 'backup' | 'dsar' | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => readLastBackupAt());
  const [storageHealth, setStorageHealth] = useState<StorageHealth | null>(null);
  const [requestingPersist, setRequestingPersist] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const reloadTimerRef = useRef<number | null>(null);
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restorePushFailed, setRestorePushFailed] = useState<{
    records: number;
    skipped: number;
  } | null>(null);
  const [retryingPush, setRetryingPush] = useState(false);

  const canCloudExport =
    isSupabaseConfigured() &&
    (signedIn !== undefined ? signedIn : Boolean(readStoredAuthSession()?.user));

  const refreshStorageHealth = useCallback(async () => {
    try {
      const health = await getStorageHealth();
      setStorageHealth(health);
    } catch {
      // Non-fatal: unsupported browser storage API.
    }
  }, []);

  useEffect(() => {
    let active = true;
    void getStorageHealth()
      .then((health) => {
        if (active) setStorageHealth(health);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
      }
    };
  }, []);

  const lastBackupLabel = useMemo(() => formatBackupDate(lastBackupAt, true), [lastBackupAt]);

  const handleRequestPersistentStorage = async () => {
    if (requestingPersist) return;
    setRequestingPersist(true);
    try {
      const granted = await ensurePersistentStorage();
      await refreshStorageHealth();
      showToast(
        granted ? 'האחסון המקומי הוגדר כקבוע' : 'הדפדפן לא אישר אחסון קבוע כרגע',
        granted ? 'success' : 'info'
      );
    } finally {
      setRequestingPersist(false);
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
      setPendingRestore({ text, preview });
    } catch (err) {
      logger.app.warn('Backup preview validation failed', err);
      showToast(err instanceof Error ? err.message : 'קובץ הגיבוי אינו תקין', 'error');
    }
  };

  const handleConfirmRestore = async () => {
    const staged = pendingRestore;
    setPendingRestore(null);
    if (!staged) return;
    setRestoring(true);
    setRestorePushFailed(null);
    try {
      const result = await importFullBackup(staged.text);

      // A restore used to schedule nothing: the rows were local-only, uncounted
      // by the sign-out guard, and the next account switch destroyed them while
      // the dialog said there was nothing to lose. One bulk push (the same one
      // the "העלאה לענן" button uses) covers the whole restore.
      let pushFailed = false;
      if (result.written.length > 0) {
        try {
          const { syncAllData } = await import('../../../services/supabaseSync');
          const sync = await syncAllData();
          // 'Not authenticated' is a guest restore, not a failure to report.
          pushFailed = !sync.success && sync.error !== 'Not authenticated';
          if (pushFailed) logger.sync.error('Restore push to cloud failed', sync.error);
        } catch (syncErr) {
          pushFailed = true;
          logger.sync.error('Restore push to cloud threw', syncErr);
        }
      }

      if (pushFailed) {
        // Keep the user on screen so the persistent inline retry CTA stays visible.
        setRestorePushFailed({ records: result.records, skipped: result.skipped });
        showToast('השחזור המקומי הושלם, אך ההעלאה לענן נכשלה.', 'error');
        return;
      }

      const skippedSuffix = result.skipped > 0 ? ` (${result.skipped} לא תקינות דולגו)` : '';
      showToast(`השחזור הושלם · ${result.records} רשומות${skippedSuffix}`);
      // Reload so the restored records + settings hydrate everywhere.
      reloadTimerRef.current = window.setTimeout(() => window.location.reload(), 1200);
    } catch (e) {
      logger.app.error('Restore failed', e);
      showToast(e instanceof Error ? e.message : 'השחזור נכשל', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const handleRetryCloudPush = async () => {
    if (retryingPush) return;
    setRetryingPush(true);
    try {
      const { syncAllData } = await import('../../../services/supabaseSync');
      const sync = await syncAllData();
      if (!sync.success && sync.error !== 'Not authenticated') {
        logger.sync.error('Restore retry cloud push failed', sync.error);
        showToast('ההעלאה לענן עדיין נכשלת. בדקו את החיבור ונסו שוב.', 'error');
        return;
      }
      setRestorePushFailed(null);
      showToast('הנתונים המשוחזרים הועלו לענן בהצלחה');
      reloadTimerRef.current = window.setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      logger.sync.error('Restore retry cloud push threw', err);
      showToast('ההעלאה לענן נכשלה. בדקו את החיבור ונסו שוב.', 'error');
    } finally {
      setRetryingPush(false);
    }
  };

  const handleExportCsv = async () => {
    if (busy) return;
    setBusy('csv');
    try {
      await exportWorkoutHistory();
      showToast('הקובץ יוצא בהצלחה');
    } catch (e) {
      logger.app.error('Export failed', e);
      showToast('הייצוא נכשל', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleFullBackup = async () => {
    if (busy) return;
    setBusy('backup');
    try {
      await exportFullBackup();
      const nowIso = new Date().toISOString();
      saveLastBackupAt(nowIso);
      setLastBackupAt(nowIso);
      showToast('הקובץ יוצא בהצלחה');
    } catch (e) {
      logger.app.error('Backup export failed', e);
      showToast('הייצוא נכשל', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleCloudDsarExport = async () => {
    if (busy) return;
    setBusy('dsar');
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
      setBusy(null);
    }
  };

  const restoreDescription = pendingRestore
    ? buildRestoreDescription(pendingRestore.preview)
    : 'הנתונים מהגיבוי ימוזגו אל המכשיר וההגדרות יוחלפו. נתונים קיימים לא יימחקו, והדף ייטען מחדש בסיום.';

  const storageUsageDisplay = useMemo(() => {
    if (!storageHealth || storageHealth.usageBytes === null || storageHealth.quotaBytes === null) {
      return null;
    }
    const used = formatBytes(storageHealth.usageBytes);
    const quota = formatBytes(storageHealth.quotaBytes);
    return {
      used,
      quota,
      pct: storageHealth.usagePercent,
      isHigh: storageHealth.usagePercent !== null && storageHealth.usagePercent >= 80,
    };
  }, [storageHealth]);

  return (
    <div className="space-y-3">
      {restorePushFailed && (
        <div
          role="alert"
          className="rounded-2xl p-4 space-y-3"
          style={{
            background: 'var(--color-error-muted)',
            border: '1px solid var(--color-error)',
          }}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              size={18}
              aria-hidden="true"
              style={{ color: 'var(--color-error-fg)', flexShrink: 0, marginTop: 2 }}
            />
            <div className="min-w-0 flex-1 space-y-1">
              <p
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                  fontWeight: 700,
                  color: 'var(--fs-ink)',
                }}
              >
                השחזור במכשיר הושלם (
                <span dir="ltr" className="kinetic-number">
                  {restorePushFailed.records}
                </span>{' '}
                רשומות), אך ההעלאה לענן נכשלה
              </p>
              <p
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  lineHeight: 1.5,
                  color: 'var(--fs-muted)',
                }}
              >
                הנתונים שמורים במכשיר. לחצו על ״העלאה לענן״ כשיש חיבור כדי לגבות אותם גם בחשבון
                שלכם.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              isLoading={retryingPush}
              icon={<CloudUpload size={15} aria-hidden="true" />}
              onClick={() => void handleRetryCloudPush()}
            >
              העלאה לענן
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={<RefreshCw size={14} aria-hidden="true" />}
              onClick={() => window.location.reload()}
            >
              רענון דף
            </Button>
          </div>
        </div>
      )}

      <SettingsCard>
        <div
          className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs"
          style={{
            background: 'color-mix(in srgb, var(--fs-surface-2) 45%, transparent)',
            borderBottom: '1px solid var(--fs-surface-2)',
            color: 'var(--fs-muted)',
            fontFamily: 'var(--font-body)',
          }}
        >
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2
              size={14}
              aria-hidden="true"
              style={{ color: lastBackupLabel ? 'var(--fs-accent-text)' : 'var(--fs-muted)' }}
            />
            {lastBackupLabel ? 'גיבוי אחרון במכשיר' : 'עדיין לא נשמר גיבוי מקומי במכשיר'}
          </span>
          {lastBackupLabel && (
            <span
              dir="ltr"
              className="kinetic-number font-semibold"
              style={{ color: 'var(--fs-ink)', fontSize: 12 }}
            >
              {lastBackupLabel}
            </span>
          )}
        </div>

        {storageHealth && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
            style={{
              background: storageUsageDisplay?.isHigh
                ? 'var(--color-warning-muted)'
                : 'transparent',
              borderBottom: '1px solid var(--fs-surface-2)',
              color: 'var(--fs-muted)',
              fontFamily: 'var(--font-body)',
            }}
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              {storageHealth.persisted ? (
                <ShieldCheck
                  size={14}
                  aria-hidden="true"
                  style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
                />
              ) : (
                <HardDrive
                  size={14}
                  aria-hidden="true"
                  style={{
                    color: storageUsageDisplay?.isHigh
                      ? 'var(--color-error-fg)'
                      : 'var(--fs-muted)',
                    flexShrink: 0,
                  }}
                />
              )}
              <span>
                {storageHealth.persisted ? 'אחסון קבוע פעיל' : 'אחסון מקומי זמני'}
                {storageUsageDisplay && (
                  <>
                    {' · '}
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{
                        color: storageUsageDisplay.isHigh
                          ? 'var(--color-error-fg)'
                          : 'var(--fs-ink)',
                        fontWeight: 600,
                      }}
                    >
                      {storageUsageDisplay.used.value} {storageUsageDisplay.used.unit} /{' '}
                      {storageUsageDisplay.quota.value} {storageUsageDisplay.quota.unit}
                    </span>
                    {storageUsageDisplay.pct !== null && (
                      <>
                        {' ('}
                        <span dir="ltr" className="kinetic-number">
                          {storageUsageDisplay.pct}%
                        </span>
                        {')'}
                      </>
                    )}
                  </>
                )}
              </span>
            </span>

            {!storageHealth.persisted && (
              <button
                type="button"
                onClick={() => void handleRequestPersistentStorage()}
                disabled={requestingPersist}
                className="focus-ring px-2.5 rounded-lg active:scale-[0.98] motion-reduce:active:scale-100"
                style={{
                  minHeight: 44,
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--fs-link)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: requestingPersist ? 'wait' : 'pointer',
                }}
              >
                הגנה ממחיקה
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col">
          <ActionRow
            icon={<Download size={15} aria-hidden="true" />}
            label="ייצוא היסטוריית אימונים (CSV)"
            onClick={handleExportCsv}
            disabled={busy === 'csv'}
          />
          <Divider />
        </div>

        <div className="flex flex-col">
          <ActionRow
            icon={<FileJson size={15} aria-hidden="true" />}
            label="גיבוי מלא (JSON) — נתוני המכשיר"
            onClick={handleFullBackup}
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
              onClick={() => void handleCloudDsarExport()}
              disabled={busy === 'dsar'}
            />
            <Divider />
          </div>
        )}

        <div className="flex flex-col">
          <ActionRow
            icon={<Upload size={15} aria-hidden="true" />}
            label="שחזור מגיבוי (JSON)"
            onClick={handleRestoreClick}
            disabled={restoring}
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
        isOpen={pendingRestore !== null}
        onConfirm={handleConfirmRestore}
        onCancel={() => setPendingRestore(null)}
        title="שחזור מגיבוי"
        description={restoreDescription}
        confirmLabel="שחזרו"
        variant="warning"
      />
    </div>
  );
}

export default BackupSection;
