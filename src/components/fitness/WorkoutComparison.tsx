import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import type React from 'react';
import { memo, useMemo } from 'react';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../types';
import { setVolume } from '../../utils/workoutMath';
import { splitExerciseName } from '../workout/core/exerciseDisplayName';
import './muscle-heatmap.css';

export interface WorkoutComparisonProps {
  current: WorkoutSession;
  previous: WorkoutSession | null;
  className?: string;
}

type DeltaTone = 'positive' | 'negative' | 'neutral';
type DeltaDir = 'up' | 'down' | 'flat';

interface MetricDisplay {
  value: string;
  unit?: string;
}

interface TileData {
  label: string;
  current: MetricDisplay;
  prev: MetricDisplay;
  deltaValue: string | null;
  deltaUnit?: string | undefined;
  tone: DeltaTone;
  direction: DeltaDir;
}

interface BestSet {
  weight: number;
  reps: number;
  volume: number;
}

const fmtNumber = (v: number): string => Math.round(v).toLocaleString('he-IL');

const fmtDurationParts = (sec: number): MetricDisplay => {
  if (sec < 3600) {
    return { value: String(Math.floor(sec / 60)), unit: 'דק׳' };
  }
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return { value: `${h}:${String(m).padStart(2, '0')}`, unit: 'שע׳' };
};

const pct = (curr: number, prev: number): number | null =>
  prev === 0 ? null : ((curr - prev) / prev) * 100;

const fmtRpe = (r: number | null): string => (r === null ? '–' : r.toFixed(1));

const daysBetween = (a: string, b: string): number => {
  const ta = new Date(a).getTime();
  const tb = new Date(b).getTime();
  if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
  return Math.max(0, Math.round(Math.abs(ta - tb) / 86400000));
};

const fmtDateDelta = (d: number): string => {
  if (d <= 0) return 'היום';
  if (d === 1) return 'לפני יום';
  if (d === 2) return 'לפני יומיים';
  return `לפני ${d} ימים`;
};

const dirFromDelta = (delta: number): DeltaDir => (delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat');

const isEffectiveSet = (s: WorkoutSet): boolean => s.isCompleted && !s.isWarmup;

const sessionVolume = (session: WorkoutSession): number => {
  let total = 0;
  for (const ex of session.exercises) {
    for (const s of ex.sets) if (isEffectiveSet(s)) total += setVolume(s);
  }
  return total;
};

const sessionAvgRpe = (session: WorkoutSession): number | null => {
  let sum = 0;
  let count = 0;
  for (const ex of session.exercises) {
    for (const s of ex.sets) {
      if (isEffectiveSet(s) && s.rpe !== null && s.rpe !== undefined) {
        sum += s.rpe;
        count += 1;
      }
    }
  }
  return count === 0 ? null : sum / count;
};

const bestSet = (ex: WorkoutExercise): BestSet | null => {
  let best: BestSet | null = null;
  for (const s of ex.sets) {
    if (!isEffectiveSet(s)) continue;
    const volume = setVolume(s);
    if (!best || volume > best.volume) best = { weight: s.weight, reps: s.reps, volume };
  }
  return best;
};

const toneClass = (tone: DeltaTone): string =>
  tone === 'positive'
    ? 'bg-[var(--color-success-muted)] text-[var(--color-success-fg)]'
    : tone === 'negative'
      ? 'bg-[var(--color-error-muted)] text-[var(--color-error-fg)]'
      : 'bg-[var(--fs-surface-2)] text-[var(--fs-muted)]';

interface DeltaChipProps {
  value: string | null;
  prefix?: string | undefined;
  unit?: string | undefined;
  tone: DeltaTone;
  direction: DeltaDir;
}

const DeltaChip: React.FC<DeltaChipProps> = ({ value, prefix, unit, tone, direction }) => {
  if (value === null) return null;
  const Icon = direction === 'up' ? TrendingUp : direction === 'down' ? TrendingDown : Minus;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${toneClass(tone)}`}
    >
      <Icon size={12} aria-hidden="true" />
      {prefix && <span>{prefix}</span>}
      <span dir="ltr" className="kinetic-number">
        {value}
      </span>
      {unit && <span>{unit}</span>}
    </span>
  );
};

const WorkoutComparisonInner: React.FC<WorkoutComparisonProps> = ({
  current,
  previous,
  className,
}) => {
  const tiles = useMemo<TileData[]>(() => {
    if (!previous) return [];

    const curVol = current.totalVolume || sessionVolume(current);
    const prevVol = previous.totalVolume || sessionVolume(previous);
    const volDelta = curVol - prevVol;
    const volPct = pct(curVol, prevVol);
    const volDeltaValue =
      volPct !== null
        ? `${volPct >= 0 ? '+' : ''}${volPct.toFixed(0)}%`
        : `${volDelta >= 0 ? '+' : '-'}${fmtNumber(Math.abs(volDelta))}`;
    const volDeltaUnit = volPct !== null ? undefined : 'ק״ג';

    const curDur = current.duration || 0;
    const prevDur = previous.duration || 0;
    const durDelta = curDur - prevDur;
    const durDeltaMin = Math.round(durDelta / 60);
    const durPct = pct(curDur, prevDur);
    const durTone: DeltaTone =
      durPct !== null && Math.abs(durPct) >= 30
        ? durDelta > 0
          ? 'negative'
          : 'positive'
        : 'neutral';

    const curRpe = sessionAvgRpe(current);
    const prevRpe = sessionAvgRpe(previous);
    let rpeDeltaValue: string | null = null;
    let rpeDir: DeltaDir = 'flat';
    if (curRpe !== null && prevRpe !== null) {
      const diff = curRpe - prevRpe;
      rpeDir = diff > 0.05 ? 'up' : diff < -0.05 ? 'down' : 'flat';
      rpeDeltaValue = `${diff >= 0 ? '+' : ''}${diff.toFixed(1)}`;
    }

    const curEx = current.exercises.length;
    const prevEx = previous.exercises.length;
    const exDelta = curEx - prevEx;

    return [
      {
        label: 'נפח כולל',
        current: { value: fmtNumber(curVol), unit: 'ק״ג' },
        prev: { value: fmtNumber(prevVol), unit: 'ק״ג' },
        deltaValue: volDeltaValue,
        deltaUnit: volDeltaUnit,
        tone: volDelta > 0 ? 'positive' : volDelta < 0 ? 'negative' : 'neutral',
        direction: dirFromDelta(volDelta),
      },
      {
        label: 'משך אימון',
        current: fmtDurationParts(curDur),
        prev: fmtDurationParts(prevDur),
        deltaValue: durDelta === 0 ? null : `${durDeltaMin >= 0 ? '+' : ''}${durDeltaMin}`,
        deltaUnit: durDelta === 0 ? undefined : 'דק׳',
        tone: durTone,
        direction: dirFromDelta(durDelta),
      },
      {
        label: 'ממוצע RPE',
        current: { value: fmtRpe(curRpe) },
        prev: { value: fmtRpe(prevRpe) },
        deltaValue: rpeDeltaValue,
        tone: 'neutral',
        direction: rpeDir,
      },
      {
        label: 'תרגילים',
        current: { value: String(curEx) },
        prev: { value: String(prevEx) },
        deltaValue: exDelta === 0 ? null : `${exDelta >= 0 ? '+' : ''}${exDelta}`,
        tone: 'neutral',
        direction: dirFromDelta(exDelta),
      },
    ];
  }, [current, previous]);

  const exerciseComparisons = useMemo(() => {
    if (!previous) return [];
    const prevById = new Map<string, WorkoutExercise>();
    for (const ex of previous.exercises) prevById.set(ex.exerciseId, ex);
    return current.exercises
      .map((curEx) => {
        const prevEx = prevById.get(curEx.exerciseId);
        if (!prevEx) return null;
        const curBest = bestSet(curEx);
        const prevBest = bestSet(prevEx);
        if (!curBest && !prevBest) return null;
        const split = splitExerciseName(curEx.exerciseName);
        return {
          id: curEx.id,
          namePrimary: split.primary,
          nameSecondary: split.secondary,
          curBest,
          prevBest,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [current, previous]);

  const dateDeltaLabel = useMemo(() => {
    if (!previous) return '';
    const base = previous.endTime ?? previous.startTime ?? previous.date;
    const ref = current.endTime ?? current.startTime ?? current.date;
    if (!base || !ref) return '';
    return fmtDateDelta(daysBetween(ref, base));
  }, [current, previous]);

  const containerClass = `space-y-3 ${className ?? ''}`.trim();

  if (!previous) {
    return (
      <section dir="rtl" className={containerClass} aria-label="השוואה לאימון הקודם">
        <div className="card p-3">
          <h3 className="text-sm font-semibold text-[var(--fs-ink)]">השוואה לאימון הקודם</h3>
          <p className="mt-1 text-xs text-[var(--fs-muted)]">אין אימון קודם להשוואה</p>
        </div>
      </section>
    );
  }

  return (
    <section dir="rtl" className={containerClass} aria-label="השוואה לאימון הקודם">
      <div className="card p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--fs-ink)]">השוואה לאימון הקודם</h3>
          {dateDeltaLabel && (
            <span className="text-xs text-[var(--fs-muted)]">{dateDeltaLabel}</span>
          )}
        </div>
      </div>

      <ul className="wc-list grid grid-cols-2 gap-2.5">
        {tiles.map((t) => (
          <li key={t.label} className="card p-3.5 flex items-start gap-2 flex-col">
            <div className="flex w-full items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--fs-muted)]">{t.label}</span>
              <DeltaChip
                value={t.deltaValue}
                unit={t.deltaUnit}
                tone={t.tone}
                direction={t.direction}
              />
            </div>
            <div className="inline-flex items-baseline gap-1 text-lg font-bold text-[var(--fs-ink)] leading-tight">
              <span dir="ltr" className="kinetic-number">
                {t.current.value}
              </span>
              {t.current.unit && <span className="text-xs font-semibold">{t.current.unit}</span>}
            </div>
            <div className="text-xs text-[var(--fs-muted)]">
              קודם:{' '}
              <span dir="ltr" className="kinetic-number">
                {t.prev.value}
              </span>
              {t.prev.unit ? ` ${t.prev.unit}` : ''}
            </div>
          </li>
        ))}
      </ul>

      {exerciseComparisons.length > 0 && (
        <div className="card p-4">
          <h4 className="text-xs font-semibold text-[var(--fs-ink)] mb-2">השוואה לפי תרגיל</h4>
          <ul className="wc-list space-y-2">
            {exerciseComparisons.map((row) => {
              const curVol = row.curBest?.volume ?? 0;
              const prevVol = row.prevBest?.volume ?? 0;
              const diff = curVol - prevVol;
              const tone: DeltaTone = diff > 0 ? 'positive' : diff < 0 ? 'negative' : 'neutral';
              const prevSetValue = row.prevBest
                ? `${row.prevBest.weight} × ${row.prevBest.reps}`
                : null;
              return (
                <li
                  key={row.id}
                  className="wc-row flex items-center justify-between gap-2 rounded-xl px-3 py-2.5"
                >
                  <div className="min-w-0 max-w-[45%]">
                    <span
                      className="block text-xs font-semibold text-[var(--fs-ink)] truncate"
                      title={
                        row.nameSecondary
                          ? `${row.namePrimary} (${row.nameSecondary})`
                          : row.namePrimary
                      }
                    >
                      {row.namePrimary}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-semibold text-[var(--fs-ink)]">
                      {row.curBest ? (
                        <>
                          <span dir="ltr" className="kinetic-number">
                            {row.curBest.weight}
                          </span>{' '}
                          ק״ג ×{' '}
                          <span dir="ltr" className="kinetic-number">
                            {row.curBest.reps}
                          </span>
                        </>
                      ) : (
                        '–'
                      )}
                    </span>
                    <DeltaChip
                      prefix={prevSetValue ? 'קודם' : undefined}
                      value={prevSetValue}
                      unit={prevSetValue ? 'ק״ג' : undefined}
                      tone={tone}
                      direction={dirFromDelta(diff)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
};

export const WorkoutComparison = memo(WorkoutComparisonInner);
WorkoutComparison.displayName = 'WorkoutComparison';

export default WorkoutComparison;
