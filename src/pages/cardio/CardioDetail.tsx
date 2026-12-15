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

import {
  CheckCircle2,
  Clock,
  FileText,
  Flame,
  Gauge,
  Heart,
  Layers,
  Mountain,
  Pencil,
  Route,
  Share2,
  Trash2,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react';
import { ActivityIcon } from '../../components/cardio/ActivityIcon';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { showToast } from '../../components/ui/GlobalToast';
import PageHeader from '../../components/ui/PageHeader';
import { Sheet } from '../../components/ui/Sheet';
import { useData } from '../../contexts/DataContext';
import { readAthleteProfile } from '../../services/intelligence/profile';
import { effectiveHrMax, useCardioPrefs } from '../../services/running/cardioPrefs';
import { deleteWorkoutSession, saveWorkoutSession } from '../../services/sessionDb';
import type { CardioSplit, RunType, WorkoutSession } from '../../types';
import {
  type CardioEffort,
  type HrZone,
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
  formatPace,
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
import { RunCoachCard } from './detail/RunCoachCard';
import {
  type CardioSummary,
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

const ZONE_NAMES = ['', 'התאוששות', 'קל', 'בינוני', 'מאומץ', 'מקסימלי'] as const;

const ZONE_BAR_COLOR: Record<number, string> = {
  1: 'var(--fs-muted)',
  2: 'var(--fs-accent-2)',
  3: 'var(--fs-accent)',
  4: 'var(--fs-warn)',
  5: 'var(--color-error)',
};

function CardioHrZonesCard({
  avgHr,
  maxHr,
  zones,
}: {
  avgHr: number;
  maxHr: number | null;
  zones: readonly HrZone[];
}) {
  if (zones.length === 0) return null;
  const avgZone = hrZoneOf(avgHr, zones);
  const peakZone = hrZoneOf(maxHr, zones);

  return (
    <section aria-labelledby="cardio-hr-zones-title" className="cardio-hr-zones">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Heart size={16} aria-hidden="true" style={{ color: 'var(--fs-accent-2)' }} />
          <h2 id="cardio-hr-zones-title" className="cardio-section-title m-0">
            אזורי דופק
          </h2>
        </div>
        {avgZone && (
          <span
            className="text-xs font-semibold px-2.5 py-1 rounded-full"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, var(--color-border))',
              color: 'var(--fs-accent-text)',
              fontFamily: 'var(--font-body)',
            }}
          >
            ממוצע: אזור{' '}
            <span dir="ltr" className="kinetic-number tabular-nums font-bold">
              {avgZone}
            </span>{' '}
            · {ZONE_NAMES[avgZone]}
          </span>
        )}
      </div>

      <ul className="cardio-hr-zone-list">
        {zones.map((z) => {
          const isAvg = avgZone === z.zone;
          const isPeak = peakZone === z.zone && peakZone !== avgZone;
          const isReached = avgZone !== null && z.zone <= (peakZone ?? avgZone);
          // Fill proportion inside the zone track: active avg zone fills proportionally
          // to where avgHr sits in the zone (min 45%), reached lower zones fill 100%,
          // unreached zones show a quiet baseline sliver (12%).
          let fillRatio = 0.12;
          if (isAvg) {
            const span = Math.max(1, z.max - z.min);
            const pos = Math.min(1, Math.max(0, (avgHr - z.min) / span));
            fillRatio = 0.48 + pos * 0.52;
          } else if (isPeak) {
            fillRatio = 0.62;
          } else if (isReached && avgZone !== null && z.zone < avgZone) {
            fillRatio = 0.34;
          }

          return (
            <li
              key={z.zone}
              className="cardio-hr-zone-row"
              data-active={isAvg ? 'true' : undefined}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span
                  dir="ltr"
                  className="kinetic-number tabular-nums text-xs font-bold"
                  style={{
                    color: isAvg ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                    minWidth: 20,
                  }}
                >
                  Z{z.zone}
                </span>
                <span
                  className="truncate"
                  style={{
                    fontWeight: isAvg ? 700 : 500,
                    color: isAvg ? 'var(--fs-ink)' : 'var(--fs-muted)',
                  }}
                >
                  {ZONE_NAMES[z.zone]}
                </span>
              </span>
              <span className="cardio-hr-zone-bar" aria-hidden="true">
                <span
                  className="cardio-hr-zone-fill"
                  style={{
                    background: ZONE_BAR_COLOR[z.zone] ?? 'var(--fs-accent)',
                    opacity: isAvg ? 1 : isPeak ? 0.72 : isReached ? 0.42 : 0.2,
                    transform: `scaleX(${fillRatio.toFixed(3)})`,
                    transformOrigin: 'var(--progress-fill-origin-inline-start)',
                  }}
                />
              </span>
              <span
                dir="ltr"
                className="kinetic-number tabular-nums text-xs whitespace-nowrap"
                style={{
                  fontWeight: isAvg ? 700 : 500,
                  color: isAvg ? 'var(--fs-ink)' : 'var(--fs-muted)',
                }}
              >
                {z.min}–{z.max}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const EFFORT_NAMES: Record<number, string> = {
  2: 'קל מאוד',
  4: 'קל',
  6: 'בינוני',
  8: 'קשה',
  10: 'מקסימלי',
};

function effortName(rpe: number): string {
  return EFFORT_NAMES[rpe] ?? `${rpe} מתוך 10`;
}

interface StatCardTileProps {
  icon: ReactNode;
  label: string;
  value: string;
  unit?: string;
  note?: string;
  isNumeric?: boolean;
}

function StatCardTile({ icon, label, value, unit, note, isNumeric = true }: StatCardTileProps) {
  return (
    <div
      className="cardio-stat"
      style={{
        boxShadow: 'var(--shadow-card)',
        gap: 4,
        padding: '14px 16px',
      }}
    >
      <span className="cardio-stat-label inline-flex items-center gap-1.5">
        <span style={{ color: 'var(--fs-accent-2)' }} aria-hidden="true">
          {icon}
        </span>
        {label}
      </span>
      <span className="inline-flex items-baseline gap-1 flex-wrap">
        {isNumeric ? (
          <span dir="ltr" className="cardio-stat-value kinetic-number tabular-nums">
            {value}
          </span>
        ) : (
          <span className="cardio-stat-value">{value}</span>
        )}
        {unit && <span className="cardio-stat-unit">{unit}</span>}
      </span>
      {note && <span className="cardio-stat-unit">{note}</span>}
    </div>
  );
}

function SecondaryCardioStats({
  summary,
  zone,
  sets,
}: {
  summary: CardioSummary;
  zone: number | null;
  sets: number;
}) {
  const { calories, avgHr, maxHr, elevationGainM, effort } = summary;
  const tiles = [
    avgHr !== null && (
      <StatCardTile
        key="avg-hr"
        icon={<Heart size={14} />}
        label="דופק ממוצע"
        value={String(avgHr)}
        unit="bpm"
        note={zone ? `אזור ${zone} · ${ZONE_NAMES[zone]}` : undefined}
      />
    ),
    maxHr !== null && (
      <StatCardTile
        key="max-hr"
        icon={<Heart size={14} />}
        label="דופק מרבי"
        value={String(maxHr)}
        unit="bpm"
      />
    ),
    calories !== null && calories > 0 && (
      <StatCardTile
        key="kcal"
        icon={<Flame size={14} />}
        label="קלוריות"
        value={String(calories)}
        unit="קק״ל"
        note={summary.caloriesFromWatch ? 'מהשעון' : 'הערכה'}
      />
    ),
    elevationGainM > 0 && (
      <StatCardTile
        key="climb"
        icon={<Mountain size={14} />}
        label="עלייה מצטברת"
        value={String(Math.round(elevationGainM))}
        unit={UNIT_M}
      />
    ),
    effort !== null && (
      <StatCardTile
        key="effort"
        icon={<Zap size={14} />}
        label="מאמץ"
        value={effortName(effort)}
        isNumeric={false}
      />
    ),
    sets > 1 && (
      <StatCardTile key="sets" icon={<Layers size={14} />} label="מקטעים" value={String(sets)} />
    ),
  ].filter(Boolean);

  if (tiles.length === 0) return null;
  return (
    <section aria-label="נתוני מאמץ נוספים" className="cardio-stats">
      {tiles}
    </section>
  );
}

function CardioSplitsTable({ splits }: { splits: readonly CardioSplit[] }) {
  const valid = splits.filter((s) => s.distanceKm > 0);
  if (valid.length === 0) return null;

  const paces = valid.map((s) => s.seconds / s.distanceKm);
  const fastest = Math.min(...paces);
  const slowest = Math.max(...paces);
  const range = slowest - fastest || 1;

  let cumulativeSec = 0;
  const rows = valid.map((s, idx) => {
    cumulativeSec += s.seconds;
    const pace = s.seconds / s.distanceKm;
    const width = 35 + 65 * ((slowest - pace) / range);
    return {
      key: `${s.index}-${idx}`,
      split: s,
      pace,
      width,
      cumulativeSec,
      isFastest: pace === fastest && valid.length > 1,
    };
  });

  return (
    <section
      aria-labelledby="cardio-splits-title"
      className="rounded-[var(--radius-2xl)] p-4 space-y-3"
      style={{
        background: 'var(--fs-surface)',
        border: '1px solid var(--color-border)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 id="cardio-splits-title" className="cardio-section-title m-0">
          קילומטרים
        </h2>
        {valid.length > 1 && (
          <span
            className="text-xs font-semibold px-2.5 py-1 rounded-full"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, var(--color-border))',
              color: 'var(--fs-accent-text)',
              fontFamily: 'var(--font-body)',
            }}
          >
            המהיר ביותר:{' '}
            <span dir="ltr" className="kinetic-number tabular-nums font-bold">
              {formatPace(fastest)}
            </span>
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table dir="rtl" className="w-full border-collapse">
          <caption className="sr-only">פירוט קצב וזמן מצטבר לפי קילומטר</caption>
          <thead>
            <tr
              style={{
                borderBottom: '1px solid var(--color-separator)',
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--fs-muted)',
              }}
            >
              <th scope="col" className="text-start pb-2 pe-2 font-semibold w-[58px]">
                ק״מ
              </th>
              <th scope="col" className="text-start pb-2 px-2 font-semibold">
                יחס קצב
              </th>
              <th scope="col" className="text-end pb-2 ps-2 font-semibold w-[64px]">
                קצב
              </th>
              <th scope="col" className="text-end pb-2 ps-2 font-semibold w-[68px]">
                מצטבר
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, split, pace, width, cumulativeSec: cumSec, isFastest }, rowIdx) => (
              <tr
                key={key}
                data-best={isFastest ? 'true' : undefined}
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                  color: 'var(--fs-ink)',
                  borderTop: rowIdx > 0 ? '1px solid var(--color-separator)' : undefined,
                  background: isFastest
                    ? 'color-mix(in srgb, var(--fs-accent) 8%, transparent)'
                    : undefined,
                }}
              >
                <td className="py-2.5 pe-2 ps-1 text-start whitespace-nowrap font-semibold">
                  {split.distanceKm < 1 ? (
                    <>
                      <span dir="ltr" className="kinetic-number tabular-nums">
                        {Math.round(split.distanceKm * 1000)}
                      </span>{' '}
                      {UNIT_M}
                    </>
                  ) : (
                    <span dir="ltr" className="kinetic-number tabular-nums">
                      {split.index}
                    </span>
                  )}
                </td>
                <td className="p-2 align-middle">
                  <span className="cardio-split-bar block w-full" aria-hidden="true">
                    <span
                      style={{
                        transform: `scaleX(${(width / 100).toFixed(3)})`,
                        transformOrigin: 'var(--progress-fill-origin-inline-start)',
                        background: isFastest ? 'var(--fs-accent)' : 'var(--fs-accent-2)',
                      }}
                    />
                  </span>
                  <span className="sr-only">יחס קצב {Math.round(width)}%</span>
                </td>
                <td className="py-2.5 ps-2 text-end whitespace-nowrap">
                  <span
                    dir="ltr"
                    className="kinetic-number tabular-nums"
                    style={{
                      fontWeight: isFastest ? 700 : 600,
                      color: isFastest ? 'var(--fs-accent-text)' : 'var(--fs-ink)',
                    }}
                  >
                    {formatPace(pace)}
                  </span>
                  {isFastest && <span className="sr-only"> (הקילומטר המהיר ביותר)</span>}
                </td>
                <td className="py-2.5 ps-2 pe-1 text-end whitespace-nowrap">
                  <span
                    dir="ltr"
                    className="kinetic-number tabular-nums text-[13px]"
                    style={{ color: 'var(--fs-muted)' }}
                  >
                    {formatClock(cumSec)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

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
              dir="ltr"
              aria-label="תאריך"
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
              dir="ltr"
              aria-label="שעת סיום"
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
                aria-label="מרחק"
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
                  className={`cardio-chip focus-ring min-h-[44px] ${TACTILE_CLS}`}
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
                aria-label="דופק ממוצע"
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
                aria-label="קלוריות"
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
            aria-label="הערות"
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
          className={`start-workout-btn focus-ring min-h-[48px] ${TACTILE_CLS}`}
          disabled={saving}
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
  const heroHasPrimaryTray = dist !== null || pace !== null;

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
      {justSaved && records.length === 0 && (
        <div
          className="cardio-banner"
          role="status"
          style={{
            borderColor: 'color-mix(in srgb, var(--fs-accent) 42%, var(--color-border))',
            background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
          }}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2
              size={18}
              aria-hidden="true"
              style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
            />
            <strong>האימון נשמר.</strong>
          </div>
          <span style={{ color: 'var(--fs-muted)', fontSize: 14 }}>
            האימון נכנס להיסטוריה, ללוח השנה ולספירת השבוע.
          </span>
        </div>
      )}

      {records.length > 0 && (
        <div className="cardio-banner" data-tone="record" role={justSaved ? 'status' : undefined}>
          <span className="cardio-pr-badge">
            <Trophy size={15} strokeWidth={2.25} aria-hidden="true" style={{ flexShrink: 0 }} />
            <strong>{justSaved ? 'שיא אישי חדש!' : 'שיא אישי'}</strong>
          </span>
          <div className="cardio-pr-list">
            {records.map((r) => {
              const longest = cardioDistance(primary.activity, r.distanceKm);
              return (
                <span key={`${r.kind}-${r.distanceKm}`} className="cardio-pr-item">
                  {r.kind === 'longest' ? (
                    <>
                      המרחק הארוך ביותר שלכם:{' '}
                      <span dir="ltr" className="kinetic-number tabular-nums font-bold">
                        {longest?.value}
                      </span>{' '}
                      {longest?.unit ?? UNIT_KM}
                    </>
                  ) : (
                    <>
                      {r.label} ב־
                      <span dir="ltr" className="kinetic-number tabular-nums font-bold">
                        {formatClock(r.seconds)}
                      </span>
                    </>
                  )}
                </span>
              );
            })}
          </div>
        </div>
      )}

      <section data-atmo="cardio" className="atmo-hero-card flex flex-col gap-4" aria-label="סיכום">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="atmo-pill">
            <ActivityIcon activity={primary.activity} size={15} />
            {title}
            {!mixed && primary.runType && ` · ${RUN_TYPE_LABELS[primary.runType]}`}
          </span>
          {fromStrava && (
            <span
              className="text-xs font-semibold px-2.5 py-1 rounded-full"
              style={{
                background: 'var(--fs-surface-2)',
                color: 'var(--fs-muted)',
                fontFamily: 'var(--font-body)',
              }}
            >
              מ־<bdi dir="ltr">Strava</bdi>
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <p className="cardio-detail-big">
            <span dir="ltr" className="cardio-detail-big-value kinetic-number tabular-nums">
              {dist ? dist.value : formatClock(summary.durationSec)}
            </span>
            {dist && <span className="cardio-detail-big-unit">{dist.unit}</span>}
          </p>
          {!dist && multi && (
            <p className="cardio-detail-sub">
              <span dir="ltr" className="kinetic-number tabular-nums font-bold">
                {efforts.length}
              </span>{' '}
              חלקים
            </p>
          )}
        </div>

        {heroHasPrimaryTray && (
          <div
            className="atmo-kpi-tray"
            role="group"
            aria-label="מדדים עיקריים"
            style={{
              gridTemplateColumns:
                dist !== null && pace !== null ? 'repeat(2, minmax(0, 1fr))' : '1fr',
            }}
          >
            {dist !== null && (
              <div className="atmo-kpi-cell">
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
                >
                  <Clock size={13} aria-hidden="true" />
                  זמן
                </span>
                <span
                  dir="ltr"
                  className="kinetic-number tabular-nums text-2xl font-bold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
                >
                  {formatClock(summary.durationSec)}
                </span>
              </div>
            )}
            {pace !== null && (
              <div className="atmo-kpi-cell">
                <span
                  className="inline-flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
                >
                  <Gauge size={13} aria-hidden="true" />
                  {paceLabel}
                </span>
                <span className="inline-flex items-baseline gap-1.5 flex-wrap">
                  <span
                    dir="ltr"
                    className="kinetic-number tabular-nums text-2xl font-bold"
                    style={{ fontFamily: 'var(--font-display)', color: 'var(--atmo-text)' }}
                  >
                    {pace.value}
                  </span>
                  <span className="text-xs font-medium" style={{ color: 'var(--fs-muted)' }}>
                    {pace.unit}
                  </span>
                </span>
              </div>
            )}
          </div>
        )}
      </section>

      <SecondaryCardioStats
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
            <section
              aria-labelledby="cardio-route-title"
              className="rounded-[var(--radius-2xl)] p-4 space-y-3"
              style={{
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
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
        <section
          aria-label="הערות"
          className="rounded-[var(--radius-2xl)] p-4 space-y-2"
          style={{
            background: 'var(--fs-surface)',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <span className="cardio-stat-label inline-flex items-center gap-1.5">
            <FileText size={14} aria-hidden="true" style={{ color: 'var(--fs-accent-2)' }} />
            הערות
          </span>
          <p
            dir="auto"
            style={{
              margin: 0,
              fontFamily: 'var(--font-body)',
              fontSize: 15,
              lineHeight: 1.6,
              color: 'var(--fs-ink)',
            }}
          >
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
        eyebrow={
          <span>
            {when} ·{' '}
            <span dir="ltr" className="kinetic-number tabular-nums">
              {formatHebrewTime(session.startTime)}
            </span>
          </span>
        }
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

      <div className="page-shell page-shell--wide" style={{ paddingTop: 18 }}>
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
