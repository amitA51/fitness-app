import type {
  ExternalImportCommitResult,
  ExternalImportPreview,
} from '../../../services/import/strongHevyImport';
import { type BackupPreview, importFullBackup } from '../../../services/settingsService';
import type { StorageHealth } from '../../../services/storagePersistence';
import { logger } from '../../../utils/logger';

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

export interface PendingRestore {
  text: string;
  preview: BackupPreview;
}

export interface RestorePushFailure {
  records: number;
  skipped: number;
}

export interface StorageUsageDisplay {
  used: { value: string; unit: string };
  quota: { value: string; unit: string };
  pct: number | null;
  isHigh: boolean;
}

export type BackupBusy = 'csv' | 'backup' | 'dsar' | 'importCsv' | null;

export interface BackupSectionState {
  busy: BackupBusy;
  lastBackupAt: string | null;
  storageHealth: StorageHealth | null;
  requestingPersist: boolean;
  pendingRestore: PendingRestore | null;
  restoring: boolean;
  restorePushFailed: RestorePushFailure | null;
  retryingPush: boolean;
  pendingExternalImport: ExternalImportPreview | null;
  importingExternal: boolean;
}

export type BackupSectionAction =
  | { type: 'set_busy'; busy: BackupBusy }
  | { type: 'set_last_backup_at'; iso: string }
  | { type: 'set_storage_health'; health: StorageHealth }
  | { type: 'set_requesting_persist'; requesting: boolean }
  | { type: 'stage_restore'; restore: PendingRestore | null }
  | { type: 'restore_start' }
  | { type: 'restore_push_failed'; failure: RestorePushFailure }
  | { type: 'restore_done' }
  | { type: 'set_retrying_push'; retrying: boolean }
  | { type: 'retry_push_succeeded' }
  | { type: 'stage_external_import'; preview: ExternalImportPreview | null }
  | { type: 'external_import_start' }
  | { type: 'external_import_done' };

export function createInitialBackupState(): BackupSectionState {
  return {
    busy: null,
    lastBackupAt: readLastBackupAt(),
    storageHealth: null,
    requestingPersist: false,
    pendingRestore: null,
    restoring: false,
    restorePushFailed: null,
    retryingPush: false,
    pendingExternalImport: null,
    importingExternal: false,
  };
}

export function backupSectionReducer(
  state: BackupSectionState,
  action: BackupSectionAction
): BackupSectionState {
  switch (action.type) {
    case 'set_busy':
      return { ...state, busy: action.busy };
    case 'set_last_backup_at':
      return { ...state, lastBackupAt: action.iso };
    case 'set_storage_health':
      return { ...state, storageHealth: action.health };
    case 'set_requesting_persist':
      return { ...state, requestingPersist: action.requesting };
    case 'stage_restore':
      return { ...state, pendingRestore: action.restore };
    case 'restore_start':
      return { ...state, pendingRestore: null, restoring: true, restorePushFailed: null };
    case 'restore_push_failed':
      return { ...state, restorePushFailed: action.failure };
    case 'restore_done':
      return { ...state, restoring: false };
    case 'set_retrying_push':
      return { ...state, retryingPush: action.retrying };
    case 'retry_push_succeeded':
      return { ...state, restorePushFailed: null };
    case 'stage_external_import':
      return { ...state, pendingExternalImport: action.preview };
    case 'external_import_start':
      return { ...state, importingExternal: true };
    case 'external_import_done':
      return { ...state, pendingExternalImport: null, importingExternal: false };
  }
}

export function readLastBackupAt(): string | null {
  try {
    return localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveLastBackupAt(iso: string): void {
  try {
    localStorage.setItem(LAST_BACKUP_STORAGE_KEY, iso);
  } catch {
    // Non-fatal: private browsing or full storage.
  }
}

export function formatBackupDate(iso: string | null, withTime: boolean): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return (withTime ? backupTimestampFormatter : backupDateFormatter).format(d);
}

export function formatBytes(bytes: number): { value: string; unit: string } {
  if (bytes >= 1024 * 1024 * 1024) {
    return { value: (bytes / (1024 * 1024 * 1024)).toFixed(1), unit: 'GB' };
  }
  if (bytes >= 1024 * 1024) {
    return { value: (bytes / (1024 * 1024)).toFixed(1), unit: 'MB' };
  }
  return { value: String(Math.max(1, Math.round(bytes / 1024))), unit: 'KB' };
}

export function buildStorageUsageDisplay(
  storageHealth: StorageHealth | null
): StorageUsageDisplay | null {
  if (!storageHealth || storageHealth.usageBytes === null || storageHealth.quotaBytes === null) {
    return null;
  }
  return {
    used: formatBytes(storageHealth.usageBytes),
    quota: formatBytes(storageHealth.quotaBytes),
    pct: storageHealth.usagePercent,
    isHigh: storageHealth.usagePercent !== null && storageHealth.usagePercent >= 80,
  };
}

export function buildRestoreDescription(preview: BackupPreview): string {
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

export function formatYmdDate(ymd: string | null): string | null {
  if (!ymd) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return formatBackupDate(ymd, false);
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function buildExternalImportDescription(preview: ExternalImportPreview): string {
  const count = preview.sessions.length;
  const workoutsPart = count === 1 ? 'זוהה אימון אחד' : `זוהו ${count} אימונים`;
  const setsPart = preview.totalSets === 1 ? 'סט אחד' : `${preview.totalSets} סטים`;

  const earliest = formatYmdDate(preview.earliestDate);
  const latest = formatYmdDate(preview.latestDate);
  let dateRangePart = '';
  if (earliest && latest) {
    dateRangePart = earliest === latest ? ` (${earliest})` : ` (${earliest} – ${latest})`;
  }

  const skippedPart =
    preview.skippedRows > 0
      ? preview.skippedRows === 1
        ? ' שורה אחת לא תקינה דולגה.'
        : ` ${preview.skippedRows} שורות לא תקינות דולגו.`
      : '';

  return `${workoutsPart} (${setsPart}) מקובץ ${preview.source}${dateRangePart}.${skippedPart} כפילויות ידולגו אוטומטית ונתונים קיימים לא יימחקו. לייבא להיסטוריית האימונים?`;
}

export function buildExternalImportToast(
  source: ExternalImportPreview['source'],
  imported: number,
  skippedDuplicates: number
): { message: string; variant: 'success' | 'info' } {
  if (imported === 0) {
    const message =
      skippedDuplicates === 1
        ? `האימון מקובץ ${source} כבר קיים בהיסטוריה — לא נוספו כפילויות`
        : `כל ${skippedDuplicates} האימונים מקובץ ${source} כבר קיימים בהיסטוריה — לא נוספו כפילויות`;
    return { message, variant: 'info' };
  }

  const base =
    imported === 1 ? `יובא אימון אחד מ-${source}` : `יובאו ${imported} אימונים מ-${source}`;
  const dupSuffix =
    skippedDuplicates > 0
      ? skippedDuplicates === 1
        ? ' (כפילות אחת דולגה)'
        : ` (${skippedDuplicates} כפילויות דולגו)`
      : '';
  return { message: `${base}${dupSuffix}`, variant: 'success' };
}

/** Lazily load the Strong/Hevy CSV parser and validate a user-picked file. */
export async function parseExternalCsvFile(file: File): Promise<ExternalImportPreview> {
  const text = await file.text();
  const { parseStrongOrHevyCsv } = await import('../../../services/import/strongHevyImport');
  return parseStrongOrHevyCsv(text);
}

/** Lazily commit parsed Strong/Hevy workouts and trigger cloud sync when signed in. */
export async function commitExternalImportWithSync(
  preview: ExternalImportPreview,
  shouldSyncCloud: boolean
): Promise<ExternalImportCommitResult> {
  const { commitExternalWorkoutImport } = await import('../../../services/import/strongHevyImport');
  const result = await commitExternalWorkoutImport(preview.sessions);

  if (result.imported > 0 && shouldSyncCloud) {
    try {
      const { syncAllData } = await import('../../../services/supabaseSync');
      const sync = await syncAllData();
      if (!sync.success && sync.error !== 'Not authenticated') {
        logger.sync.warn('External workout import cloud sync failed', sync.error);
      }
    } catch (syncErr) {
      logger.sync.warn('External workout import cloud sync threw', syncErr);
    }
  }

  return result;
}

/** Restore a validated JSON backup locally and push written records to the cloud. */
export async function restoreBackupWithCloudPush(
  backupText: string
): Promise<{ records: number; skipped: number; pushFailed: boolean }> {
  const result = await importFullBackup(backupText);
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
  return { records: result.records, skipped: result.skipped, pushFailed };
}

/** Retry pushing locally-restored backup records to Supabase. */
export async function retryRestoreCloudPush(): Promise<boolean> {
  const { syncAllData } = await import('../../../services/supabaseSync');
  const sync = await syncAllData();
  if (!sync.success && sync.error !== 'Not authenticated') {
    logger.sync.error('Restore retry cloud push failed', sync.error);
    return false;
  }
  return true;
}
