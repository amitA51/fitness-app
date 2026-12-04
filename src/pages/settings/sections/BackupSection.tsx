// ============================================================================
// SETTINGS · BACKUP & RESTORE — the expert half of the old ExportSection.
// ============================================================================
// CSV export, full JSON backup and restore-from-backup. All three are
// once-in-a-while expert actions, so they live behind the group's `מתקדם`
// expander; `דוח שבועי`, the one row an ordinary user taps, was split out into
// `WeeklyReportSection` and stays top level.

import { CheckCircle2, Download, FileJson, Upload } from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { showToast } from '../../../components/ui/GlobalToast';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import {
  type BackupPreview,
  exportFullBackup,
  exportWorkoutHistory,
  importFullBackup,
  inspectBackupPreview,
} from '../../../services/settingsService';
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
  if (preview.bodyWeight > 0) {
    details.push(preview.bodyWeight === 1 ? 'מדידת משקל אחת' : `${preview.bodyWeight} מדידות משקל`);
  }
  if (preview.nutritionLogs > 0) {
    details.push(
      preview.nutritionLogs === 1 ? 'רישום תזונה אחד' : `${preview.nutritionLogs} רישומי תזונה`
    );
  }

  const dateLabel = formatBackupDate(preview.exportDate, false);
  const summaryPrefix =
    details.length > 0
      ? `נמצאו בגיבוי: ${details.join(', ')} (סה״כ ${preview.totalRecords} רשומות${dateLabel ? `, מתאריך ${dateLabel}` : ''}). `
      : `נמצאו בגיבוי ${preview.totalRecords} רשומות${dateLabel ? ` מתאריך ${dateLabel}` : ''}. `;

  return `${summaryPrefix}הנתונים מהגיבוי ימוזגו אל המכשיר וההגדרות יוחלפו ללא מחיקת מידע קיים, והדף ייטען מחדש בסיום.`;
}

export function BackupSection() {
  const [busy, setBusy] = useState<'csv' | 'backup' | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => readLastBackupAt());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const reloadTimerRef = useRef<number | null>(null);
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    return () => {
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
      }
    };
  }, []);

  const lastBackupLabel = useMemo(() => formatBackupDate(lastBackupAt, true), [lastBackupAt]);

  const handleRestoreClick = () => fileInputRef.current?.click();

  const handleRestorePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = ''; // let the same file be re-picked later
    if (!file) return;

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
    try {
      const result = await importFullBackup(staged.text);

      // A restore used to schedule nothing: the rows were local-only, uncounted
      // by the sign-out guard, and the next account switch destroyed them while
      // the dialog said there was nothing to lose. One bulk push (the same one
      // the "העלאה לענן" button uses) covers the whole restore; per-row queue
      // entries are the wrong tool for 50,000 rows. `syncAllData` self-guards on
      // the signed-in user, so a guest restore just stays local and keeps its
      // markers.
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
        showToast(
          `השחזור הושלם · ${result.records} רשומות — אבל ההעלאה לענן נכשלה. נסו "העלאה לענן" בהגדרות`,
          'error'
        );
      } else {
        showToast(`השחזור הושלם · ${result.records} רשומות`);
      }
      // Reload so the restored records + settings hydrate everywhere.
      reloadTimerRef.current = window.setTimeout(() => window.location.reload(), 1200);
    } catch (e) {
      logger.app.error('Restore failed', e);
      showToast(e instanceof Error ? e.message : 'השחזור נכשל', 'error');
    } finally {
      setRestoring(false);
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

  const restoreDescription = pendingRestore
    ? buildRestoreDescription(pendingRestore.preview)
    : 'הנתונים מהגיבוי ימוזגו אל המכשיר וההגדרות יוחלפו. נתונים קיימים לא יימחקו, והדף ייטען מחדש בסיום.';

  return (
    <div>
      <SettingsCard>
        <div
          className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs"
          style={{
            background: 'color-mix(in srgb, var(--fs-surface-2) 45%, transparent)',
            borderBottom: '1px solid var(--fs-surface-2)',
            color: 'var(--fs-muted)',
            fontFamily: 'var(--font-hebrew)',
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
              className="kinetic-number font-semibold"
              style={{ color: 'var(--fs-ink)', fontSize: 12 }}
            >
              {lastBackupLabel}
            </span>
          )}
        </div>

        <div className="flex flex-col">
          <ActionRow
            icon={<Download size={15} />}
            label="ייצוא היסטוריית אימונים (CSV)"
            onClick={handleExportCsv}
            disabled={busy === 'csv'}
          />
          <Divider />
        </div>

        <div className="flex flex-col">
          <ActionRow
            icon={<FileJson size={15} />}
            label="גיבוי מלא (JSON) — נתוני המכשיר"
            onClick={handleFullBackup}
            disabled={busy === 'backup'}
          />
          <Divider />
        </div>

        <div className="flex flex-col">
          <ActionRow
            icon={<Upload size={15} />}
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
