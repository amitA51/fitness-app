// ============================================================================
// CLIENT 360 — Training tab (אימונים)
// ============================================================================

import { BarChart3, Dumbbell, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../../components/ui/Button';
import type { ClientAnalytics } from '../../../../services/coach/coachAnalytics';
import type { WorkoutSession } from '../../../../types';
import { HE_NOUNS, pluralizeHe } from '../../../../utils/pluralizeHe';
import { TrendChartCard } from '../../../progress/components/TrendChartCard';
import ProgramBuilder from '../../ProgramBuilder';
import { InlineEmpty, ListSkeleton, Section, SectionError } from '../../_shared';
import { formatDate } from '../../_sharedUtils';
import { RowIconBtn } from '../../rosterPrimitives';
import { AssignBox } from '../AssignBox';
import { AssignmentsBox } from '../AssignmentsBox';
import { EditSessionSheet } from '../EditSessionSheet';
import { ScheduleCalendar } from '../ScheduleCalendar';
import { trendRangeLabel, volumeTrendPoints } from '../clientTrends';
import { CardioTotals, SessionCardioLine } from '../sessionCardio';
import { sessionCardioView } from '../sessionCardioUtils';
import { sessionRowTitle } from './trainingUtils';

/** One recent-session row: a run reads as its time/distance, a lift as its volume. */
function SessionRow({ session, onEdit }: { session: WorkoutSession; onEdit: () => void }) {
  const date = formatDate(session.startTime);
  const cardio = sessionCardioView(session);
  const volume = Math.round(session.totalVolume);
  const lifting = [date];
  if (volume > 0) lifting.push(`${volume} ק״ג נפח`);
  lifting.push(pluralizeHe(session.exercises.length, HE_NOUNS.exercise));
  const title = sessionRowTitle(session, cardio.title);

  return (
    <div className="w-full flex items-center gap-3 px-4 py-3.5 text-start mb-2 min-h-[44px] bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)]">
      <div className="flex-1 min-w-0">
        <div className="font-body text-[15px] font-semibold text-[var(--fs-ink)]">
          <bdi>{title}</bdi>
        </div>
        {!cardio.cardioOnly && (
          <div className="font-body text-xs text-[var(--fs-muted)]">{lifting.join(' · ')}</div>
        )}
        {cardio.pieces.length > 0 && (
          <div className="font-body text-xs text-[var(--fs-muted)]">
            {cardio.cardioOnly && date}
            <SessionCardioLine pieces={cardio.pieces} leadingDot={cardio.cardioOnly} />
          </div>
        )}
      </div>
      <RowIconBtn onClick={onEdit} label={`עריכת אימון מ-${date}`}>
        <Pencil size={16} aria-hidden="true" />
      </RowIconBtn>
    </div>
  );
}

interface TrainingTabProps {
  clientId: string;
  analytics: ClientAnalytics | null;
  sessions: WorkoutSession[];
  sessionsLoading: boolean;
  sessionsError?: string | null;
  onReloadSessions?: () => void;
  onSessionSaved: () => void;
}

export function TrainingTab({
  clientId,
  analytics,
  sessions,
  sessionsLoading,
  sessionsError = null,
  onReloadSessions,
  onSessionSaved,
}: TrainingTabProps) {
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editing, setEditing] = useState<WorkoutSession | undefined>(undefined);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const bumpRefresh = () => setRefreshKey((k) => k + 1);

  const openAdd = () => {
    setEditing(undefined);
    setSheetOpen(true);
  };
  const openEdit = (session: WorkoutSession) => {
    setEditing(session);
    setSheetOpen(true);
  };

  const cardioTotals = analytics?.cardioLast4Weeks ?? [];
  const showVolume =
    !!analytics && (cardioTotals.length === 0 || analytics.volumeByWeek.some((v) => v > 0));
  const volumePoints = analytics ? volumeTrendPoints(analytics.volumeByWeek) : [];

  return (
    <>
      {showVolume && analytics && (
        <Section title="מגמת נפח · 4 שבועות">
          <TrendChartCard
            title="נפח אימונים"
            data={volumePoints}
            meta={trendRangeLabel(volumePoints, 'ק״ג') ?? undefined}
            valueUnit="ק״ג"
            htmlAxisLabels
            icon={
              <BarChart3 size={14} className="text-[var(--fs-accent-text)]" aria-hidden="true" />
            }
            ariaLabel="מגמת נפח אימונים, 4 שבועות אחרונים"
          />
        </Section>
      )}

      {cardioTotals.length > 0 && (
        <Section title="אירובי · 4 שבועות">
          <div className="px-4 py-2.5 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)]">
            <CardioTotals totals={cardioTotals} />
          </div>
        </Section>
      )}

      <Section title="יומן אימונים">
        <ScheduleCalendar clientId={clientId} refreshKey={refreshKey} />
      </Section>

      <Section title="אימונים אחרונים">
        {sessionsLoading ? (
          <ListSkeleton rows={3} />
        ) : sessionsError ? (
          <SectionError onRetry={onReloadSessions ?? onSessionSaved} />
        ) : sessions.length === 0 ? (
          <InlineEmpty>אין אימונים מתועדים. אפשר להוסיף אימון ידנית למתאמן.</InlineEmpty>
        ) : (
          sessions.map((s) => <SessionRow key={s.id} session={s} onEdit={() => openEdit(s)} />)
        )}
        <Button type="button" variant="secondary" fullWidth onClick={openAdd} className="mt-2">
          <Plus size={16} aria-hidden="true" /> הוספת אימון
        </Button>
      </Section>

      <Section title="תוכנית אימון">
        <Button type="button" variant="primary" fullWidth onClick={() => setBuilderOpen(true)}>
          <Dumbbell size={16} aria-hidden="true" /> בניית תוכנית
        </Button>
      </Section>

      <AssignBox clientId={clientId} />
      <AssignmentsBox clientId={clientId} refreshKey={refreshKey} />

      <ProgramBuilder
        clientId={clientId}
        isOpen={builderOpen}
        onSaved={bumpRefresh}
        onClose={() => {
          setBuilderOpen(false);
          bumpRefresh();
        }}
      />
      <EditSessionSheet
        clientId={clientId}
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSaved={() => {
          onSessionSaved();
          bumpRefresh();
        }}
        initial={editing}
      />
    </>
  );
}

export default TrainingTab;
