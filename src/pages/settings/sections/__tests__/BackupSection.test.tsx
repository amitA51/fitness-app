import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExternalImportPreview } from '../../../../services/import/strongHevyImport';

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  isSupabaseConfigured: vi.fn(() => true),
  readStoredAuthSession: vi.fn(() => null as { user: { id: string } } | null),
  getStorageHealth: vi.fn(async () => ({
    persisted: true,
    usageBytes: 1024 * 1024,
    quotaBytes: 100 * 1024 * 1024,
    usagePercent: 1,
  })),
  syncAllData: vi.fn(async () => ({
    success: true as boolean,
    error: undefined as string | undefined,
  })),
  getAllWorkoutSessions: vi.fn(async () => []),
  saveImportedWorkoutSessions: vi.fn(async () => {}),
}));

vi.mock('../../../../components/ui/GlobalToast', () => ({
  showToast: mocks.showToast,
}));

vi.mock('../../../../lib/supabase', () => ({
  isSupabaseConfigured: mocks.isSupabaseConfigured,
  readStoredAuthSession: mocks.readStoredAuthSession,
}));

vi.mock('../../../../services/storagePersistence', () => ({
  getStorageHealth: mocks.getStorageHealth,
  ensurePersistentStorage: vi.fn(async () => true),
}));

vi.mock('../../../../services/accountService', () => ({
  exportCloudAccountData: vi.fn(async () => ({ ok: true, data: {} })),
}));

vi.mock('../../../../services/exportService', () => ({
  downloadCloudDsarExport: vi.fn(),
}));

vi.mock('../../../../services/settingsService', () => ({
  MAX_BACKUP_FILE_BYTES: 25 * 1024 * 1024,
  exportFullBackup: vi.fn(async () => {}),
  exportWorkoutHistory: vi.fn(async () => {}),
  importFullBackup: vi.fn(async () => ({ records: 0, skipped: 0, written: [] })),
  inspectBackupPreview: vi.fn(),
}));

vi.mock('../../../../services/supabaseSync', () => ({
  syncAllData: mocks.syncAllData,
}));

vi.mock('../../../../services/sessionDb', () => ({
  getAllWorkoutSessions: mocks.getAllWorkoutSessions,
  saveImportedWorkoutSessions: mocks.saveImportedWorkoutSessions,
}));

vi.mock('../../../../utils/logger', () => ({
  logger: {
    app: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    sync: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  },
}));

vi.mock('../../../../components/ui/ConfirmDialog', () => ({
  ConfirmDialog: ({
    isOpen,
    title,
    description,
    confirmLabel,
    onConfirm,
    onCancel,
  }: {
    isOpen: boolean;
    title: string;
    description: string;
    confirmLabel?: string;
    onConfirm: () => void;
    onCancel: () => void;
  }) =>
    isOpen ? (
      <dialog open role="alertdialog" aria-label={title}>
        <p>{description}</p>
        <button type="button" onClick={onCancel}>
          ביטול
        </button>
        <button type="button" onClick={onConfirm}>
          {confirmLabel ?? 'אישור'}
        </button>
      </dialog>
    ) : null,
}));

import { BackupSection } from '../BackupSection';
import { buildExternalImportDescription, buildExternalImportToast } from '../backupSectionUtils';

function createCsvFile(content: string, name = 'workouts.csv'): File {
  const file = new File([content], name, { type: 'text/csv' });
  if (typeof file.text !== 'function') {
    Object.defineProperty(file, 'text', { value: async () => content });
  }
  return file;
}

const SAMPLE_HEVY_CSV = [
  'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
  '"Push Day","01 Jan 2025, 18:00","01 Jan 2025, 19:00","","Bench Press (Barbell)",,,0,normal,80,8,,,8',
  '"Pull Day","15 Dec 2025, 18:00","15 Dec 2025, 19:00","","Deadlift (Barbell)",,,0,normal,120,5,,,8.5',
].join('\n');

beforeEach(() => {
  mocks.showToast.mockReset();
  mocks.isSupabaseConfigured.mockReset().mockReturnValue(true);
  mocks.readStoredAuthSession.mockReset().mockReturnValue(null);
  mocks.syncAllData.mockReset().mockResolvedValue({ success: true, error: undefined });
  mocks.getAllWorkoutSessions.mockReset().mockResolvedValue([]);
  mocks.saveImportedWorkoutSessions.mockReset().mockResolvedValue(undefined);
});

describe('BackupSection · Strong / Hevy CSV import', () => {
  it('renders the Strong / Hevy import row with subtitle and hidden CSV input', async () => {
    render(<BackupSection signedIn={false} />);
    await screen.findByText(/אחסון קבוע פעיל/);

    expect(screen.getByText('ייבוא אימונים מ-Strong / Hevy')).toBeInTheDocument();
    expect(
      screen.getByText('קובץ CSV מיוצא מאפליקציות Strong או Hevy · נשמר מקומית ומסונכרן לענן')
    ).toBeInTheDocument();

    const csvInput = screen.getByLabelText(
      'בחירת קובץ CSV לייבוא מ-Strong או Hevy'
    ) as HTMLInputElement;
    expect(csvInput.type).toBe('file');
    expect(csvInput.accept).toBe('.csv,text/csv');
  });

  it('parses a Hevy CSV lazily, previews counts and date range, commits and syncs when signed in', async () => {
    render(<BackupSection signedIn={true} />);

    const csvInput = screen.getByLabelText('בחירת קובץ CSV לייבוא מ-Strong או Hevy');
    fireEvent.change(csvInput, {
      target: { files: [createCsvFile(SAMPLE_HEVY_CSV, 'hevy.csv')] },
    });

    const dialog = await screen.findByRole('alertdialog', { name: 'ייבוא אימונים מ-Hevy' });
    expect(dialog.textContent).toContain(
      'זוהו 2 אימונים (2 סטים) מקובץ Hevy (01/01/2025 – 15/12/2025).'
    );
    expect(dialog.textContent).toContain('כפילויות ידולגו אוטומטית ונתונים קיימים לא יימחקו.');

    await userEvent.click(screen.getByRole('button', { name: 'ייבוא' }));

    await waitFor(() => {
      expect(mocks.saveImportedWorkoutSessions).toHaveBeenCalledTimes(1);
    });
    expect(mocks.syncAllData).toHaveBeenCalledTimes(1);
    expect(mocks.showToast).toHaveBeenCalledWith('יובאו 2 אימונים מ-Hevy', 'success');
  });

  it('skips cloud sync for guests while still importing locally', async () => {
    render(<BackupSection signedIn={false} />);

    const csvInput = screen.getByLabelText('בחירת קובץ CSV לייבוא מ-Strong או Hevy');
    fireEvent.change(csvInput, {
      target: { files: [createCsvFile(SAMPLE_HEVY_CSV, 'hevy.csv')] },
    });

    await screen.findByRole('alertdialog', { name: 'ייבוא אימונים מ-Hevy' });
    await userEvent.click(screen.getByRole('button', { name: 'ייבוא' }));

    await waitFor(() => {
      expect(mocks.saveImportedWorkoutSessions).toHaveBeenCalledTimes(1);
    });
    expect(mocks.syncAllData).not.toHaveBeenCalled();
    expect(mocks.showToast).toHaveBeenCalledWith('יובאו 2 אימונים מ-Hevy', 'success');
  });

  it('shows a Hebrew error toast for unrecognized CSV files without opening ConfirmDialog', async () => {
    render(<BackupSection signedIn={false} />);

    const csvInput = screen.getByLabelText('בחירת קובץ CSV לייבוא מ-Strong או Hevy');
    fireEvent.change(csvInput, {
      target: { files: [createCsvFile('Foo,Bar\n1,2\n', 'bad.csv')] },
    });

    await waitFor(() => {
      expect(mocks.showToast).toHaveBeenCalledWith(
        expect.stringContaining('Strong או Hevy'),
        'error'
      );
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('backupSectionUtils · external import Hebrew copy helpers', () => {
  it('formats singular and plural descriptions with Israeli DD/MM/YYYY dates', () => {
    const single: ExternalImportPreview = {
      source: 'Strong',
      sessions: [{} as ExternalImportPreview['sessions'][number]],
      totalSets: 1,
      skippedRows: 1,
      earliestDate: '2025-12-14',
      latestDate: '2025-12-14',
      sampleTitles: ['Push'],
    };

    expect(buildExternalImportDescription(single)).toBe(
      'זוהה אימון אחד (סט אחד) מקובץ Strong (14/12/2025). שורה אחת לא תקינה דולגה. כפילויות ידולגו אוטומטית ונתונים קיימים לא יימחקו. לייבא להיסטוריית האימונים?'
    );
  });

  it('formats import result toasts for new, partial-duplicate, and all-duplicate cases', () => {
    expect(buildExternalImportToast('Hevy', 24, 0)).toEqual({
      message: 'יובאו 24 אימונים מ-Hevy',
      variant: 'success',
    });
    expect(buildExternalImportToast('Hevy', 20, 4)).toEqual({
      message: 'יובאו 20 אימונים מ-Hevy (4 כפילויות דולגו)',
      variant: 'success',
    });
    expect(buildExternalImportToast('Strong', 1, 1)).toEqual({
      message: 'יובא אימון אחד מ-Strong (כפילות אחת דולגה)',
      variant: 'success',
    });
    expect(buildExternalImportToast('Strong', 0, 3)).toEqual({
      message: 'כל 3 האימונים מקובץ Strong כבר קיימים בהיסטוריה — לא נוספו כפילויות',
      variant: 'info',
    });
    expect(buildExternalImportToast('Hevy', 0, 1)).toEqual({
      message: 'האימון מקובץ Hevy כבר קיים בהיסטוריה — לא נוספו כפילויות',
      variant: 'info',
    });
  });
});
