// ============================================================================
// CardioDetail — the detail screen of a cardio session (/detail/:id).
// ============================================================================
// WorkoutDetail hands cardio sessions here. Right after saving (`justSaved`) it
// doubles as the "done" moment: personal records in the celebration lime. For
// a run, the coach card follows the numbers — what the run says, what to do
// now, and the AI coach's full review on request.
//
// A session may hold several cardio parts. The hero and the stats add up every
// part; splits, the route and the coach notes always read ONE part (each part
// on its own card when there are several, the running part for the coach).

import { FileText, Pencil, Route, Share2, Trash2 } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { showToast } from '../../components/ui/GlobalToast';
import PageHeader from '../../components/ui/PageHeader';
import { useData } from '../../contexts/DataContext';
import { readAthleteProfile } from '../../services/intelligence/profile';
import { effectiveHrMax, useCardioPrefs } from '../../services/running/cardioPrefs';
import { deleteWorkoutSession, saveWorkoutSession } from '../../services/sessionDb';
import type { WorkoutSession } from '../../types';
import { cardioActivityConfig } from '../../utils/cardio/activities';
import { cardioDistance, cardioPace } from '../../utils/cardio/format';
import { hrZoneOf, hrZones } from '../../utils/cardio/math';
import { type CardioEffort, cardioEffortsOf } from '../../utils/cardio/session';
import { recordsHeldBy } from '../../utils/cardio/stats';
import { formatHebrewDate, formatHebrewTime } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
import { shareWorkoutCard } from '../../utils/workoutShareCard';
import { RouteMap } from './components/RouteMap';
import { CardioEditSheet } from './detail/CardioEditSheet';
import { CardioHeroSection } from './detail/CardioHeroSection';
import { CardioHrZonesCard } from './detail/CardioHrZonesCard';
import { CardioParts } from './detail/CardioParts';
import { CardioSecondaryStats } from './detail/CardioSecondaryStats';
import { CardioSplitsTable } from './detail/CardioSplitsTable';
import { RunCoachCard } from './detail/RunCoachCard';
import { cardioShareText } from './detail/cardioShareText';
import {
  insightsForRun,
  isLatestRun,
  partsLabel,
  primaryEffort,
  summarizeEfforts,
} from './detail/detailModel';
import { reviewCacheKey } from './detail/runReviewCache';
import './cardio.css';
import './detail/detail.css';

const TACTILE_CLS =
  'transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100';

interface CardioDetailProps {
  session: WorkoutSession;
  justSaved: boolean;
  onBack: () => void;
}

export default function CardioDetail(props: CardioDetailProps) {
  // Keep an optimistic edit override scoped to the current prop instance so
  // prop changes reset automatically without a synchronizing effect.
  const [editedOverride, setEditedOverride] = useState<{
    baseSession: WorkoutSession;
    updated: WorkoutSession;
  } | null>(null);

  const currentSession =
    editedOverride && editedOverride.baseSession === props.session
      ? editedOverride.updated
      : props.session;

  const handleSessionUpdated = useCallback(
    (updated: WorkoutSession) => {
      setEditedOverride({ baseSession: props.session, updated });
    },
    [props.session]
  );

  const efforts = useMemo(() => cardioEffortsOf(currentSession), [currentSession]);
  const primary = useMemo(() => primaryEffort(efforts), [efforts]);
  // WorkoutDetail only routes real cardio sessions here; nothing recorded → nothing to show.
  if (!primary) return null;
  return (
    <CardioDetailView
      {...props}
      session={currentSession}
      onSessionUpdated={handleSessionUpdated}
      efforts={efforts}
      primary={primary}
    />
  );
}

interface CardioDetailViewProps extends CardioDetailProps {
  efforts: CardioEffort[];
  primary: CardioEffort;
  onSessionUpdated: (next: WorkoutSession) => void;
}

function CardioDetailView({
  session,
  justSaved,
  onBack,
  efforts,
  primary,
  onSessionUpdated,
}: CardioDetailViewProps) {
  const { sessions, refreshData } = useData();
  const prefs = useCardioPrefs();
  const config = cardioActivityConfig(primary.activity);
  const multi = efforts.length > 1;
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | undefined>(undefined);
  const weightKg = readAthleteProfile().weightKg;

  const handleSaveEdit = useCallback(
    async (updated: WorkoutSession) => {
      await saveWorkoutSession(updated);
      onSessionUpdated(updated);
      await refreshData?.().catch((err: unknown) =>
        logger.workout.warn('cardio: refresh after edit failed', err)
      );
      setEditing(false);
      showToast('האימון עודכן');
    },
    [onSessionUpdated, refreshData]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(undefined);
    try {
      await deleteWorkoutSession(session.id);
      await refreshData?.().catch((err: unknown) =>
        logger.workout.warn('cardio: refresh after delete failed', err)
      );
      setConfirmDelete(false);
      showToast('האימון נמחק');
      onBack();
    } catch (err: unknown) {
      logger.workout.error('cardio: delete failed', err);
      setDeleteError('מחיקת האימון נכשלה. נסו שוב.');
    } finally {
      setDeleting(false);
    }
  }, [deleting, session.id, refreshData, onBack]);

  const summary = useMemo(
    () => summarizeEfforts(efforts, weightKg, session.caloriesBurned),
    [efforts, weightKg, session.caloriesBurned]
  );
  // Records of the part the screen is about, not of whichever part came first.
  const records = useMemo(
    () => recordsHeldBy(session.id, sessions, primary.discipline),
    [session.id, primary.discipline, sessions]
  );
  const hrMax = useMemo(() => effectiveHrMax(prefs, readAthleteProfile().age), [prefs]);
  const zones = useMemo(
    () => (hrMax ? hrZones(hrMax.hrMax, prefs.restingHr) : []),
    [hrMax, prefs.restingHr]
  );

  // The coach reads the running part; a ride or a swim gets no running notes.
  const runPart = primary.discipline === 'running' ? primary : null;
  const insights = useMemo(
    () => (runPart ? insightsForRun(runPart, session, sessions, hrMax?.hrMax ?? null) : []),
    [runPart, session, sessions, hrMax]
  );
  const latest = useMemo(
    () => (runPart ? isLatestRun(session, sessions) : false),
    [runPart, session, sessions]
  );

  // Totals add up only when every part is the same kind of effort; a walk +
  // run session shows its time, and each part's distance below.
  const dist = summary.uniform ? cardioDistance(primary.activity, summary.distanceKm) : null;
  const pace = summary.uniform
    ? cardioPace(primary.activity, summary.distanceKm, summary.durationSec)
    : null;
  const paceLabel = config.paceStyle === 'speed' ? 'מהירות ממוצעת' : 'קצב ממוצע';
  const when = formatHebrewDate(session.date || session.startTime);
  const reviewKey = reviewCacheKey(session.id, session.updatedAt);
  // Parts of different kinds (a walk and a run): the screen is named after all
  // of them, so the total time is not read as the run's.
  const mixed = multi && !summary.uniform;
  const title = mixed ? partsLabel(efforts) : config.label;
  const runParts = efforts.filter((e) => e.discipline === 'running').length;
  const partNote = !multi
    ? null
    : runParts > 1
      ? 'על חלק הריצה הארוך באימון.'
      : 'על חלק הריצה באימון.';
  const fromStrava = session.exercises.some((ex) => ex.external?.provider === 'strava');

  const handleShare = useCallback(async () => {
    const shared: CardioEffort = {
      ...primary,
      distanceKm: summary.uniform ? summary.distanceKm : 0,
      durationSec: summary.durationSec,
    };
    const text = cardioShareText(shared, title);
    // The designed image first (distance as the hero), plain text as fallback.
    if (dist) {
      const result = await shareWorkoutCard({
        totalVolume: 0,
        totalSets: efforts.reduce((n, e) => n + e.sets, 0),
        durationSec: summary.durationSec,
        prsCount: records.length,
        hero: {
          value: dist.value,
          label: `${dist.unit} ${title}`,
          secondary: pace ? { value: pace.value, label: pace.unit } : undefined,
        },
      }).catch(() => 'unsupported' as const);
      if (result !== 'unsupported') return;
    }
    try {
      if (navigator.share) {
        await navigator.share({ text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        showToast('סיכום האימון הועתק ללוח', 'success');
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== 'AbortError')
        logger.workout.error('cardio share failed', err);
    }
  }, [primary, summary, dist, pace, efforts, records.length, title]);

  const primaryColumn = (
    <div className="flex flex-col gap-5 min-w-0">
      <CardioHeroSection
        primary={primary}
        summary={summary}
        title={title}
        mixed={mixed}
        multi={multi}
        effortsCount={efforts.length}
        fromStrava={fromStrava}
        justSaved={justSaved}
        records={records}
        dist={dist}
        pace={pace}
        paceLabel={paceLabel}
      />

      <CardioSecondaryStats
        summary={summary}
        zone={hrZoneOf(summary.avgHr, zones)}
        sets={multi ? 1 : primary.sets}
      />

      {summary.avgHr !== null && zones.length > 0 && (
        <CardioHrZonesCard avgHr={summary.avgHr} maxHr={summary.maxHr} zones={zones} />
      )}

      {multi ? (
        <CardioParts efforts={efforts} />
      ) : (
        <>
          {primary.route && primary.route.points.length >= 2 && (
            <section aria-labelledby="cardio-route-title" className="cardio-surface-card space-y-3">
              <div className="flex items-center gap-2">
                <Route size={18} aria-hidden="true" style={{ color: 'var(--fs-accent-2)' }} />
                <h2 id="cardio-route-title" className="cardio-section-title m-0">
                  המסלול
                </h2>
              </div>
              <RouteMap points={primary.route.points} label={`צורת המסלול של ה${config.label}`} />
            </section>
          )}
          {primary.splits.length > 0 && <CardioSplitsTable splits={primary.splits} />}
        </>
      )}

      {session.notes && (
        <section aria-label="הערות" className="cardio-surface-card space-y-2">
          <span className="cardio-stat-label inline-flex items-center gap-1.5">
            <FileText size={14} aria-hidden="true" style={{ color: 'var(--fs-accent-2)' }} />
            הערות
          </span>
          <p className="cardio-notes-body" dir="auto">
            {session.notes}
          </p>
        </section>
      )}
    </div>
  );

  return (
    <div
      className="min-h-screen min-h-[100dvh]"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
      lang="he"
    >
      <PageHeader
        title={title}
        eyebrow={`${when} · ${formatHebrewTime(session.startTime)}`}
        onBack={onBack}
        action={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className={`cardio-icon-btn focus-ring min-w-[44px] min-h-[44px] ${TACTILE_CLS}`}
              aria-label="עריכת האימון"
              onClick={() => setEditing(true)}
            >
              <Pencil size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`cardio-icon-btn focus-ring min-w-[44px] min-h-[44px] ${TACTILE_CLS}`}
              aria-label="מחיקת האימון"
              onClick={() => {
                setDeleteError(undefined);
                setConfirmDelete(true);
              }}
              style={{ color: 'var(--color-error-fg)' }}
            >
              <Trash2 size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`cardio-icon-btn focus-ring min-w-[44px] min-h-[44px] ${TACTILE_CLS}`}
              aria-label="שיתוף האימון"
              onClick={handleShare}
            >
              <Share2 size={18} aria-hidden="true" />
            </button>
          </div>
        }
      />

      <div className="page-shell page-shell--wide pt-[18px]">
        {runPart ? (
          <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
            <div className="lg:col-span-7 min-w-0">{primaryColumn}</div>
            <div className="lg:col-span-5 lg:sticky lg:top-20 min-w-0">
              <RunCoachCard
                // A new run, or an edit of this one, starts the review afresh.
                key={reviewKey}
                sessionId={session.id}
                cacheKey={reviewKey}
                effort={runPart}
                when={when}
                insights={insights}
                isLatest={latest}
                partNote={partNote}
              />
            </div>
          </div>
        ) : (
          <div className="max-w-[680px] mx-auto w-full">{primaryColumn}</div>
        )}
      </div>

      <CardioEditSheet
        key={editing ? `${session.id}-${session.updatedAt ?? ''}-open` : 'closed'}
        isOpen={editing}
        onClose={() => setEditing(false)}
        session={session}
        primary={primary}
        weightKg={weightKg}
        onSaved={handleSaveEdit}
      />

      <ConfirmDialog
        isOpen={confirmDelete}
        variant="danger"
        title="מחיקת אימון"
        description="האימון יימחק מההיסטוריה ומהסטטיסטיקות. פעולה זו אינה הפיכה."
        confirmLabel="מחיקה"
        isPending={deleting}
        pendingLabel="מוחקים…"
        errorMessage={deleteError}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
