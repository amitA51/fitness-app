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

import { Pencil, Share2, Trash2 } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useId, useMemo, useState } from 'react';
import { ActivityIcon } from '../../components/cardio/ActivityIcon';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { showToast } from '../../components/ui/GlobalToast';
import PageHeader from '../../components/ui/PageHeader';
import { Sheet } from '../../components/ui/Sheet';
import { useData } from '../../contexts/DataContext';
import { readAthleteProfile } from '../../services/intelligence/profile';
import { effectiveHrMax, useCardioPrefs } from '../../services/running/cardioPrefs';
import { deleteWorkoutSession, saveWorkoutSession } from '../../services/sessionDb';
import type { RunType, WorkoutSession } from '../../types';
import {
  type CardioEffort,
  RUN_TYPES,
  RUN_TYPE_LABELS,
  UNIT_KM,
  UNIT_M,
  cardioActivityConfig,
  cardioCaloriesOf,
  cardioDistance,
  cardioEffortsOf,
  cardioPace,
  formatClock,
  hrZoneOf,
  hrZones,
  parseDecimal,
  recordsHeldBy,
  resolveCardioActivity,
} from '../../utils/cardio';
import { formatHebrewDate, formatHebrewTime, toLocalDateStr } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
import { shareWorkoutCard } from '../../utils/workoutShareCard';
import {
  DurationField,
  type DurationParts,
  durationPartsToSec,
  secToDurationParts,
} from './components/DurationField';
import { RouteMap } from './components/RouteMap';
import { CardioParts } from './detail/CardioParts';
import { CardioStats } from './detail/CardioStats';
import { RunCoachCard } from './detail/RunCoachCard';
import { SplitList } from './detail/SplitList';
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

/** One line for sharing: "ריצה · 5.2 ק״מ · 28:40 · 5:31 דק׳/ק״מ". */
export function cardioShareText(effort: CardioEffort, label?: string): string {
  const config = cardioActivityConfig(effort.activity);
  const parts = [label || config.label];
  const dist = cardioDistance(effort.activity, effort.distanceKm);
  if (dist) parts.push(`${dist.value} ${dist.unit}`);
  parts.push(formatClock(effort.durationSec));
  const pace = cardioPace(effort.activity, effort.distanceKm, effort.durationSec);
  if (pace) parts.push(`${pace.value} ${pace.unit}`);
  return `${parts.join(' · ')}\nנרשם ב־SparkOS Fitness`;
}

interface CardioDetailProps {
  session: WorkoutSession;
  justSaved: boolean;
  onBack: () => void;
}

export default function CardioDetail(props: CardioDetailProps) {
  const [currentSession, setCurrentSession] = useState<WorkoutSession>(props.session);
  useEffect(() => {
    setCurrentSession(props.session);
  }, [props.session]);

  const efforts = useMemo(() => cardioEffortsOf(currentSession), [currentSession]);
  const primary = useMemo(() => primaryEffort(efforts), [efforts]);
  // WorkoutDetail only routes real cardio sessions here; nothing recorded → nothing to show.
  if (!primary) return null;
  return (
    <CardioDetailView
      {...props}
      session={currentSession}
      onSessionUpdated={setCurrentSession}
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

function localTimeHHMM(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '12:00';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function CardioEditSheet({
  isOpen,
  onClose,
  session,
  primary,
  weightKg,
  onSaved,
}: {
  isOpen: boolean;
  onClose: () => void;
  session: WorkoutSession;
  primary: CardioEffort;
  weightKg: number | null;
  onSaved: (updated: WorkoutSession) => Promise<void>;
}) {
  const uid = useId();
  const config = cardioActivityConfig(primary.activity);
  const unit = config.distanceUnit;
  const asksDistance = config.distance !== 'none';

  const [date, setDate] = useState(
    () => session.date || toLocalDateStr(new Date(session.startTime))
  );
  const [time, setTime] = useState(() => localTimeHHMM(session.endTime ?? session.startTime));
  const [duration, setDuration] = useState<DurationParts>(() =>
    secToDurationParts(primary.durationSec)
  );
  const [distance, setDistance] = useState(() => {
    if (!asksDistance || primary.distanceKm <= 0) return '';
    return unit === 'm'
      ? String(Math.round(primary.distanceKm * 1000))
      : String(Number(primary.distanceKm.toFixed(2)));
  });
  const [runType, setRunType] = useState<RunType | null>(primary.runType);
  const [avgHr, setAvgHr] = useState(() =>
    primary.avgHr ? String(Math.round(primary.avgHr)) : ''
  );
  const [calories, setCalories] = useState(() =>
    primary.typedCalories ? String(Math.round(primary.typedCalories)) : ''
  );
  const [notes, setNotes] = useState(() => session.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDate(session.date || toLocalDateStr(new Date(session.startTime)));
    setTime(localTimeHHMM(session.endTime ?? session.startTime));
    setDuration(secToDurationParts(primary.durationSec));
    setDistance(
      !asksDistance || primary.distanceKm <= 0
        ? ''
        : unit === 'm'
          ? String(Math.round(primary.distanceKm * 1000))
          : String(Number(primary.distanceKm.toFixed(2)))
    );
    setRunType(primary.runType);
    setAvgHr(primary.avgHr ? String(Math.round(primary.avgHr)) : '');
    setCalories(primary.typedCalories ? String(Math.round(primary.typedCalories)) : '');
    setNotes(session.notes ?? '');
    setError(null);
    setSaving(false);
  }, [isOpen, session, primary, asksDistance, unit]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const durationSec = durationPartsToSec(duration);
    if (durationSec === null || durationSec > 24 * 3600) {
      setError('יש להזין משך תקין (עד 24 שעות).');
      return;
    }

    const parsedDistRaw = asksDistance ? parseDecimal(distance) : null;
    if (asksDistance && distance.trim() !== '' && parsedDistRaw === null) {
      setError('המרחק שהוזן אינו תקין.');
      return;
    }
    const distanceKm =
      parsedDistRaw !== null ? (unit === 'm' ? parsedDistRaw / 1000 : parsedDistRaw) : undefined;

    const parsedHr = avgHr.trim() !== '' ? parseDecimal(avgHr) : null;
    if (avgHr.trim() !== '' && (parsedHr === null || parsedHr < 30 || parsedHr > 230)) {
      setError('יש להזין דופק ממוצע בין 30 ל-230.');
      return;
    }

    const parsedKcal = calories.trim() !== '' ? parseDecimal(calories) : null;
    if (calories.trim() !== '' && (parsedKcal === null || parsedKcal <= 0)) {
      setError('ערך הקלוריות אינו תקין.');
      return;
    }

    const end = new Date(`${date}T${time || '12:00'}`);
    if (Number.isNaN(end.getTime())) {
      setError('התאריך או השעה אינם תקינים.');
      return;
    }

    const start = new Date(end.getTime() - durationSec * 1000);
    const nowISO = new Date().toISOString();

    // Update the matching primary cardio exercise while preserving route, splits, external, and sibling parts.
    let patchedPrimary = false;
    const exercises = session.exercises.map((ex) => {
      if (patchedPrimary) return ex;
      const act = resolveCardioActivity(ex);
      if (act !== primary.activity || ex.exerciseId !== primary.exerciseId) return ex;
      patchedPrimary = true;
      const firstSet = ex.sets[0];
      const nextFirstSet = firstSet
        ? {
            ...firstSet,
            duration: durationSec,
            distanceKm,
            avgHr: parsedHr !== null ? Math.round(parsedHr) : undefined,
            calories: parsedKcal !== null ? Math.round(parsedKcal) : undefined,
            completedAt: end.toISOString(),
          }
        : undefined;
      return {
        ...ex,
        runType: config.runTypes ? (runType ?? undefined) : ex.runType,
        sets: nextFirstSet ? [nextFirstSet, ...ex.sets.slice(1)] : ex.sets,
      };
    });

    const totalDur = exercises.reduce(
      (sum, ex) => sum + ex.sets.reduce((sSum, st) => sSum + (st.duration ?? 0), 0),
      0
    );

    const updated: WorkoutSession = {
      ...session,
      date: toLocalDateStr(start),
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      duration: totalDur > 0 ? totalDur : durationSec,
      notes: notes.trim(),
      exercises,
      caloriesBurned: cardioCaloriesOf(exercises, weightKg),
      updatedAt: nowISO,
    };

    setSaving(true);
    setError(null);
    try {
      await onSaved(updated);
    } catch {
      setError('שמירת השינויים נכשלה. נסו שוב.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet isOpen={isOpen} onClose={onClose} title={`עריכת ${config.label}`} desktopSize="md">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
        className="page-stack"
        style={{ gap: 16 }}
      >
        <div className="cardio-row">
          <div className="cardio-field">
            <label className="cardio-label" htmlFor={`${uid}-date`}>
              תאריך
            </label>
            <input
              id={`${uid}-date`}
              type="date"
              className="input"
              value={date}
              max={toLocalDateStr(new Date())}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div className="cardio-field">
            <label className="cardio-label" htmlFor={`${uid}-time`}>
              שעת סיום
            </label>
            <input
              id={`${uid}-time`}
              type="time"
              className="input"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </div>
        </div>

        <DurationField label="זמן" value={duration} onChange={setDuration} />

        {asksDistance && (
          <div className="cardio-field">
            <label className="cardio-label" htmlFor={`${uid}-dist`}>
              מרחק
            </label>
            <div className="cardio-unit-input" dir="ltr">
              <input
                id={`${uid}-dist`}
                className="input"
                inputMode="decimal"
                value={distance}
                onChange={(e) => setDistance(e.target.value.replace(/[^\d.,]/g, ''))}
              />
              <span className="cardio-unit">{unit === 'm' ? UNIT_M : UNIT_KM}</span>
            </div>
          </div>
        )}

        {config.runTypes && (
          <div className="cardio-field" role="group" aria-labelledby={`${uid}-rt`}>
            <span id={`${uid}-rt`} className="cardio-label">
              סוג הריצה
            </span>
            <div className="cardio-chips">
              {RUN_TYPES.map((rt) => (
                <button
                  key={rt}
                  type="button"
                  className="cardio-chip focus-ring"
                  aria-pressed={runType === rt}
                  onClick={() => setRunType(runType === rt ? null : rt)}
                >
                  {RUN_TYPE_LABELS[rt]}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="cardio-row">
          <div className="cardio-field">
            <label className="cardio-label" htmlFor={`${uid}-hr`}>
              דופק ממוצע
            </label>
            <div className="cardio-unit-input" dir="ltr">
              <input
                id={`${uid}-hr`}
                className="input"
                inputMode="numeric"
                value={avgHr}
                onChange={(e) => setAvgHr(e.target.value.replace(/\D/g, ''))}
              />
              <span className="cardio-unit">bpm</span>
            </div>
          </div>
          <div className="cardio-field">
            <label className="cardio-label" htmlFor={`${uid}-kcal`}>
              קלוריות
            </label>
            <div className="cardio-unit-input" dir="ltr">
              <input
                id={`${uid}-kcal`}
                className="input"
                inputMode="numeric"
                value={calories}
                onChange={(e) => setCalories(e.target.value.replace(/\D/g, ''))}
              />
              <span className="cardio-unit">קק״ל</span>
            </div>
          </div>
        </div>

        <div className="cardio-field">
          <label className="cardio-label" htmlFor={`${uid}-notes`}>
            הערות
          </label>
          <textarea
            id={`${uid}-notes`}
            className="input"
            rows={2}
            maxLength={500}
            dir="auto"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        {error && (
          <p className="cardio-error" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          className="start-workout-btn focus-ring"
          disabled={saving}
          style={{ minHeight: 48 }}
        >
          {saving ? 'שומרים…' : 'שמירת שינויים'}
        </button>
      </form>
    </Sheet>
  );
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
    () => summarizeEfforts(efforts, readAthleteProfile().weightKg, session.caloriesBurned),
    [efforts, session.caloriesBurned]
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
      if (navigator.share) await navigator.share({ text });
      else if (navigator.clipboard) await navigator.clipboard.writeText(text);
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== 'AbortError')
        logger.workout.error('cardio share failed', err);
    }
  }, [primary, summary, dist, pace, efforts, records.length, title]);

  return (
    <div style={{ background: 'var(--fs-bg)', minHeight: '100%' }} dir="rtl">
      <PageHeader
        title={title}
        eyebrow={
          <span>
            {when} · <span dir="ltr">{formatHebrewTime(session.startTime)}</span>
          </span>
        }
        onBack={onBack}
        action={
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="cardio-icon-btn focus-ring"
              aria-label="עריכה"
              onClick={() => setEditing(true)}
            >
              <Pencil size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="cardio-icon-btn focus-ring"
              aria-label="מחיקה"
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
              className="cardio-icon-btn focus-ring"
              aria-label="שיתוף"
              onClick={handleShare}
            >
              <Share2 size={18} aria-hidden="true" />
            </button>
          </div>
        }
      />

      <div className="page-shell" style={{ paddingTop: 16 }}>
        <div className="page-stack">
          {justSaved && records.length === 0 && (
            <div className="cardio-banner" role="status">
              <strong>נשמר.</strong>
              <span>האימון נכנס להיסטוריה, ללוח השנה ולספירת השבוע.</span>
            </div>
          )}

          {records.length > 0 && (
            <div
              className="cardio-banner"
              data-tone="record"
              role={justSaved ? 'status' : undefined}
            >
              <strong>{justSaved ? 'שיא אישי חדש!' : 'שיא אישי'}</strong>
              {records.map((r) => {
                const longest = cardioDistance(primary.activity, r.distanceKm);
                return (
                  <span key={`${r.kind}-${r.distanceKm}`}>
                    {r.kind === 'longest' ? (
                      <>
                        המרחק הארוך ביותר שלכם:{' '}
                        <span className="kinetic-number">{longest?.value}</span>{' '}
                        {longest?.unit ?? UNIT_KM}
                      </>
                    ) : (
                      <>
                        {r.label} ב־<span className="kinetic-number">{formatClock(r.seconds)}</span>
                      </>
                    )}
                  </span>
                );
              })}
            </div>
          )}

          <section className="cardio-detail-hero" aria-label="סיכום">
            <span className="cardio-detail-kicker">
              <ActivityIcon activity={primary.activity} size={18} />
              {title}
              {!mixed && primary.runType && ` · ${RUN_TYPE_LABELS[primary.runType]}`}
              {session.exercises.some((ex) => ex.external?.provider === 'strava') && ' · מ-Strava'}
            </span>
            <p className="cardio-detail-big">
              <span className="cardio-detail-big-value kinetic-number">
                {dist ? dist.value : formatClock(summary.durationSec)}
              </span>
              {dist && <span className="cardio-detail-big-unit">{dist.unit}</span>}
            </p>
            {!dist && multi && (
              <p className="cardio-detail-sub">
                <span className="kinetic-number">{efforts.length}</span> חלקים
              </p>
            )}
          </section>

          <CardioStats
            summary={summary}
            pace={pace}
            paceLabel={config.paceStyle === 'speed' ? 'מהירות ממוצעת' : 'קצב ממוצע'}
            showTime={dist !== null}
            zone={hrZoneOf(summary.avgHr, zones)}
            sets={multi ? 1 : primary.sets}
          />

          {runPart && (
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
          )}

          {multi ? (
            <CardioParts efforts={efforts} />
          ) : (
            <>
              {primary.route && primary.route.points.length >= 2 && (
                <section aria-labelledby="cardio-route-title">
                  <h2 id="cardio-route-title" className="cardio-section-title">
                    המסלול
                  </h2>
                  <RouteMap
                    points={primary.route.points}
                    label={`צורת המסלול של ה${config.label}`}
                  />
                </section>
              )}
              {primary.splits.length > 0 && (
                <section aria-labelledby="cardio-splits-title">
                  <h2 id="cardio-splits-title" className="cardio-section-title">
                    קילומטרים
                  </h2>
                  <SplitList splits={primary.splits} />
                </section>
              )}
            </>
          )}

          {session.notes && (
            <section className="cardio-stat" aria-label="הערות">
              <span className="cardio-stat-label">הערות</span>
              <p
                dir="auto"
                style={{ margin: 0, fontFamily: 'var(--font-body)', fontSize: 15, lineHeight: 1.6 }}
              >
                {session.notes}
              </p>
            </section>
          )}
        </div>
      </div>

      <CardioEditSheet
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
