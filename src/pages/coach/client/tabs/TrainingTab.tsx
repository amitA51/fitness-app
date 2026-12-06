// ============================================================================
// CLIENT 360 — Training tab (אימונים)
// ============================================================================
// Volume trend, the 4-week cardio totals, the weekly schedule planner, recent
// sessions (with per-row edit + add), the program builder trigger, and the
// assignment surfaces.

import { BarChart3, Dumbbell, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../../components/ui/Button';
import type { ClientAnalytics } from '../../../../services/coach';
import type { WorkoutSession } from '../../../../types';
import { HE_NOUNS, pluralizeHe } from '../../../../utils/pluralizeHe';
import { TrendChartCard } from '../../../progress/components/TrendChartCard';
import { exerciseLabel } from '../../../progress/strengthFormat';
import ProgramBuilder from '../../ProgramBuilder';
import {
  InlineEmpty,
  ListRow,
  ListSkeleton,
  Section,
  SectionError,
  formatDate,
} from '../../_shared';
import { RowIconBtn } from '../../rosterPrimitives';
import { AssignBox } from '../AssignBox';
import { AssignmentsBox } from '../AssignmentsBox';
import { EditSessionSheet } from '../EditSessionSheet';
import { ScheduleCalendar } from '../ScheduleCalendar';
import { trendRangeLabel, volumeTrendPoints } from '../clientTrends';
import { CardioTotals, SessionCardioLine, sessionCardioView } from '../sessionCardio';

const metaLineStyle = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  color: 'var(--fs-muted)',
} as const;

/**
 * Row title of a recent session. The cloud `title` column is not used: the
 * trainee's sync never writes it (it is NULL for every logged workout), so the
 * title comes from what was trained — "סקוואט ועוד 3" tells a leg day from an
 * upper-body day, where "אימון" said nothing. The coach's own note wins, and a
 * run reads as its activity. The name sits in a bidi isolate (FSI…PDI) so a
 * Latin custom name cannot flip "ועוד N" around it.
 */
export function sessionRowTitle(
  session: Pick<WorkoutSession, 'notes' | 'exercises'>,
  cardioTitle: string | null
): string {
  const note = session.notes?.trim();
  if (note) return note;
  if (cardioTitle) return cardioTitle;
  const first = session.exercises[0];
  const name = first ? exerciseLabel(first.exerciseName || first.name || '') : '';
  if (!name) return 'אימון';
  const more = session.exercises.length - 1;
  const isolated = `\u2068${name}\u2069`;
  return more > 0 ? `${isolated} ועוד ${more}` : isolated;
}

/** One recent-session row: a run reads as its time/distance, a lift as its volume. */
function SessionRow({ session, onEdit }: { session: WorkoutSession; onEdit: () => void }) {
  const date = formatDate(session.startTime);
  const cardio = sessionCardioView(session);
  const volume = Math.round(session.totalVolume);
  const lifting = [date];
  if (volume > 0) lifting.push(`${volume} ק״ג נפח`);
  lifting.push(pluralizeHe(session.exercises.length, HE_NOUNS.exercise));

  return (
    <ListRow
      label={sessionRowTitle(session, cardio.title)}
      meta={cardio.cardioOnly ? undefined : lifting.join(' · ')}
      metaNode={
        cardio.pieces.length > 0 && (
          <div style={metaLineStyle}>
            {cardio.cardioOnly && date}
            <SessionCardioLine pieces={cardio.pieces} leadingDot={cardio.cardioOnly} />
          </div>
        )
      }
      trailing={
        <RowIconBtn onClick={onEdit} label={`עריכת אימון מ-${date}`}>
          <Pencil size={16} aria-hidden="true" />
        </RowIconBtn>
      }
    />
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

  // A trainee who only ran this month has no lifting trend to show — a flat
  // zero chart would read as "stopped training". Their cardio says it instead.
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
              <BarChart3 size={14} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
            }
            ariaLabel="מגמת נפח אימונים, 4 שבועות אחרונים"
          />
        </Section>
      )}

      {cardioTotals.length > 0 && (
        <Section title="אירובי · 4 שבועות">
          <div
            className="px-4 py-2.5"
            style={{
              background: 'var(--fs-surface)',
              border: '1px solid var(--fs-surface-2)',
              borderRadius: 'var(--radius-xl)',
              boxShadow: 'var(--elevation-1)',
            }}
          >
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
        <Button variant="secondary" fullWidth onClick={openAdd} className="mt-2">
          <Plus size={16} aria-hidden="true" /> הוספת אימון
        </Button>
      </Section>

      <Section title="תוכנית אימון">
        <Button variant="primary" fullWidth onClick={() => setBuilderOpen(true)}>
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
