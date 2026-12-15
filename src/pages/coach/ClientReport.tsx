// ============================================================================
// CLIENT PROGRESS REPORT — printable 30-day summary (Fresh Steel / Obsidian)
// ============================================================================

import { ChevronRight, Printer, Share2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { NUTRITION_TRAINEE_UI_ENABLED } from '../../constants/featureFlags';
import { listCoachAssignments } from '../../services/coach/assignmentService';
import { getClientWeekAdherence } from '../../services/coach/coachAnalytics';
import {
  getClientBodyWeight,
  getClientNutrition,
  getClientPRs,
  getClientSessions,
} from '../../services/coach/coachApi';
import { getClientLink, getMyCoachProfile } from '../../services/coach/relationshipService';
import { ListSkeleton, SectionError } from './_shared';
import { PrintStyles, ReportBody, type ReportData } from './client/ReportSections';
import {
  type ReportDays,
  buildReportRange,
  buildShareSummary,
  computeCardioSummary,
  computeNutritionSummary,
  computeTrainingSummary,
  computeWeightTrend,
  filterPRsInRange,
  findCalorieTarget,
} from './client/reportMetrics';
import { useAsyncData } from './useAsyncData';

const DEFAULT_REPORT_DAYS: ReportDays = 30;

async function loadReportData(clientId: string): Promise<ReportData> {
  const [link, profile, sessions, weights, prs, nutrition, assignments, weekAdherence] =
    await Promise.all([
      getClientLink(clientId),
      getMyCoachProfile(),
      getClientSessions(clientId, 100, { throwOnError: true }),
      getClientBodyWeight(clientId, { throwOnError: true }),
      getClientPRs(clientId, { throwOnError: true }),
      getClientNutrition(clientId, 90, { throwOnError: true }),
      listCoachAssignments(clientId, { throwOnError: true }),
      getClientWeekAdherence(clientId).catch(() => null),
    ]);
  return {
    clientName: link?.clientProfile?.displayName ?? 'מתאמן',
    coachName: profile?.businessName ?? null,
    sessions,
    weights,
    prs,
    nutrition,
    calorieTarget: findCalorieTarget(assignments),
    weekAdherence,
  };
}

export default function ClientReport() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const q = useAsyncData<ReportData | null>(() => loadReportData(id), null, [id]);
  const [notes, setNotes] = useState('');
  const [reportDays, setReportDays] = useState<ReportDays>(DEFAULT_REPORT_DAYS);

  const clientName = q.data?.clientName;
  useEffect(() => {
    if (!clientName) return;
    const previous = document.title;
    document.title = `דוח התקדמות — ${clientName}`;
    return () => {
      document.title = previous;
    };
  }, [clientName]);

  const range = useMemo(() => buildReportRange(reportDays), [reportDays]);

  const shareText = useMemo(() => {
    if (!q.data) return null;
    const training = computeTrainingSummary(q.data.sessions, range);
    const weightTrend = computeWeightTrend(q.data.weights, range);
    const prsInRange = filterPRsInRange(q.data.prs, range);
    const nutrition = NUTRITION_TRAINEE_UI_ENABLED
      ? computeNutritionSummary(q.data.nutrition, range, q.data.calorieTarget)
      : undefined;
    return buildShareSummary({
      clientName: q.data.clientName,
      days: reportDays,
      training,
      weightTrend,
      prCount: prsInRange.length,
      nutrition,
      cardio: computeCardioSummary(q.data.sessions, range),
    });
  }, [q.data, range, reportDays]);

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleShare = async () => {
    if (!shareText || !canShare) return;
    try {
      await navigator.share({ title: `דוח התקדמות — ${clientName ?? ''}`.trim(), text: shareText });
    } catch {
      // User-cancelled or share failed — non-fatal.
    }
  };

  return (
    <div dir="rtl" lang="he" className="min-h-screen min-h-[100dvh] bg-[var(--fs-bg)]">
      <PrintStyles />

      <header className="report-no-print flex items-center gap-3 px-5 py-4 border-b border-[var(--color-separator)]">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => navigate(`/coach/clients/${id}`)}
          aria-label="חזרה"
          className="shrink-0"
        >
          <ChevronRight size={20} aria-hidden="true" />
        </Button>
        <div className="flex-1 min-w-0" />
        {canShare && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleShare}
            className="shrink-0 whitespace-nowrap"
            disabled={q.loading || q.data === null}
          >
            <Share2 size={16} aria-hidden="true" />
            שיתוף
          </Button>
        )}
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={() => window.print()}
          className="shrink-0 whitespace-nowrap"
          disabled={q.loading || q.data === null}
        >
          <Printer size={16} aria-hidden="true" />
          הדפסה / שמירה כ-PDF
        </Button>
      </header>

      <div className="client-report mx-auto w-full max-w-2xl px-5 py-6">
        {q.error ? (
          <div className="report-no-print">
            <SectionError onRetry={q.reload} />
          </div>
        ) : q.loading || q.data === null ? (
          <div className="report-no-print">
            <ListSkeleton rows={6} />
          </div>
        ) : (
          <ReportBody
            data={q.data}
            range={range}
            reportDays={reportDays}
            onChangeDays={setReportDays}
            notes={notes}
            onNotesChange={setNotes}
          />
        )}
      </div>
    </div>
  );
}
