// ============================================================================
// SETTINGS · WEEKLY REPORT — the sharing half of the old ExportSection.
// ============================================================================
// `דוח שבועי` was the only row in the old four-row export card that an ordinary
// user taps; it sat between a CSV export and a JSON restore, which read as
// misfiled. It is now its own top-level card, and the three backup rows moved
// behind `מתקדם` in `BackupSection`.
//
// Behaviour is unchanged: generate → render inline, then שתף / העתק.

import { Copy, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { showToast } from '../../../components/ui/GlobalToast';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { logger } from '../../../utils/logger';
import { ActionRow } from '../components/ActionRow';
import '../settings.css';

interface Props {
  weeklyReport: string | null;
  setWeeklyReport: (r: string | null) => void;
  copiedReport: boolean;
  setCopiedReport: (v: boolean) => void;
}

export function WeeklyReportSection({
  weeklyReport,
  setWeeklyReport,
  copiedReport,
  setCopiedReport,
}: Props) {
  const [busy, setBusy] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    []
  );

  const handleWeeklyReport = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { generateWeeklyReport } = await import('../../../services/exportService');
      const report = await generateWeeklyReport();
      setWeeklyReport(report);
      showToast('הדוח נוצר בהצלחה');
    } catch (e) {
      logger.app.error('Report generation failed', e);
      showToast('יצירת הדוח נכשלה', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!weeklyReport) return;
    const { copyToClipboard } = await import('../../../services/exportService');
    const ok = await copyToClipboard(weeklyReport);
    if (!ok) {
      showToast('ההעתקה נכשלה', 'error');
      return;
    }
    setCopiedReport(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedReport(false), 2000);
  };

  const handleShare = async () => {
    if (!weeklyReport) return;
    const { shareReport } = await import('../../../services/exportService');
    const ok = await shareReport(weeklyReport);
    if (!ok) {
      showToast('השיתוף נכשל', 'error');
    }
  };

  return (
    <div className="mb-5">
      <SettingsCard>
        <ActionRow
          icon={<Share2 size={15} aria-hidden="true" />}
          label="דוח שבועי"
          onClick={handleWeeklyReport}
          disabled={busy}
        />

        {weeklyReport && (
          <div className="px-4 py-3" style={{ borderTop: '1px solid var(--fs-surface-2)' }}>
            <pre className="settings-report-pre whitespace-pre-wrap max-h-[300px] overflow-y-auto">
              {weeklyReport}
            </pre>
            <div className="flex gap-2 mt-2">
              <Button
                variant="primary"
                size="sm"
                shape="sharp"
                icon={<Share2 size={14} aria-hidden="true" />}
                onClick={handleShare}
              >
                שתפו
              </Button>
              <Button
                variant="secondary"
                size="sm"
                shape="sharp"
                icon={<Copy size={14} aria-hidden="true" />}
                onClick={handleCopy}
              >
                {copiedReport ? 'הועתק!' : 'העתיקו'}
              </Button>
            </div>
          </div>
        )}
      </SettingsCard>
    </div>
  );
}

export default WeeklyReportSection;
