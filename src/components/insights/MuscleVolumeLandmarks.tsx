// ============================================================================
// MuscleVolumeLandmarks — Weekly MEV / MAV / MRV Volume Landmark Tracker
// ============================================================================
// Renders segmented horizontal zone tracks per canonical muscle group with
// MEV / MAV / MRV ticks, tabular `.kinetic-number` set counts, Sunday-week
// period selector (`השבוע` / `שבוע שעבר` / `ממוצע 4 שבועות`), fractional
// secondary-muscle credit toggle (`ישיר` / `כולל משניים`), and a one-line
// Hebrew coaching verdict. Uses GPU `transform: scaleX()` for fill bars.

import { AlertTriangle, CheckCircle2, ChevronDown, Layers } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import {
  type MuscleVolumeEntry,
  type VolumePeriod,
  type VolumeZone,
  computeVolumeLandmarks,
} from '../../services/analytics/volumeLandmarks';
import type { WorkoutSession } from '../../types';
import { Card } from '../ui/Card';

export interface MuscleVolumeLandmarksProps {
  sessions: WorkoutSession[];
  /** Compact layout for secondary placement (e.g. StrengthSection): collapses untrained groups behind an expander. */
  compact?: boolean;
  className?: string;
}

const PERIOD_OPTIONS: readonly { key: VolumePeriod; label: string }[] = [
  { key: 'this_week', label: 'השבוע' },
  { key: 'last_week', label: 'שבוע שעבר' },
  { key: 'avg_4w', label: 'ממוצע 4 שבועות' },
];

const ZONE_BAR_COLOR: Record<VolumeZone, string> = {
  below_mev: 'var(--fs-muted)',
  optimal_mav: 'var(--fs-accent)',
  approaching_mrv: 'var(--fs-warn)',
  above_mrv: 'var(--color-error)',
};

const ZONE_TEXT_COLOR: Record<VolumeZone, string> = {
  below_mev: 'var(--fs-muted)',
  optimal_mav: 'var(--fs-accent-text)',
  approaching_mrv: 'var(--fs-warn)',
  above_mrv: 'var(--color-error-fg)',
};

const ZONE_LABEL_HE: Record<VolumeZone, string> = {
  below_mev: 'מתחת ל-MEV',
  optimal_mav: 'טווח צמיחה',
  approaching_mrv: 'קרוב ל-MRV',
  above_mrv: 'מעל MRV',
};

function formatSetCount(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function LandmarkRow({ entry }: { entry: MuscleVolumeEntry }) {
  const { landmark, sets, zone } = entry;
  // Track max sits 20% past MRV so above-MRV overshoot stays visually legible.
  const scaleMax = Math.max(landmark.mrv * 1.2, sets, 1);
  const fillRatio = Math.min(1, Math.max(0, sets / scaleMax));
  const mevPct = (landmark.mev / scaleMax) * 100;
  const mavLowPct = (landmark.mavLow / scaleMax) * 100;
  const mavHighPct = (landmark.mavHigh / scaleMax) * 100;
  const mrvPct = (landmark.mrv / scaleMax) * 100;

  return (
    <div style={{ display: 'grid', gap: 5 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13.5,
              fontWeight: 600,
              color: 'var(--fs-ink)',
            }}
          >
            {entry.label}
          </span>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 11,
              fontWeight: 600,
              color: ZONE_TEXT_COLOR[zone],
              background: `color-mix(in srgb, ${ZONE_BAR_COLOR[zone]} 13%, var(--fs-surface))`,
              padding: '2px 7px',
              borderRadius: 999,
              whiteSpace: 'nowrap',
            }}
          >
            {ZONE_LABEL_HE[zone]}
          </span>
        </div>

        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            color: 'var(--fs-muted)',
            whiteSpace: 'nowrap',
          }}
        >
          <strong
            className="kinetic-number"
            dir="ltr"
            style={{ color: 'var(--fs-ink)', fontWeight: 700 }}
          >
            {formatSetCount(sets)}
          </strong>{' '}
          /{' '}
          <span className="kinetic-number" dir="ltr">
            {landmark.mavLow}–{landmark.mavHigh}
          </span>{' '}
          סטים
        </span>
      </div>

      {/* Segmented zone track (RTL: inline-start = right = 0 sets) */}
      <div
        role="img"
        aria-label={`${entry.label}: ${formatSetCount(sets)} סטים מתוך טווח MAV ${landmark.mavLow} עד ${landmark.mavHigh}, MEV ${landmark.mev}, MRV ${landmark.mrv}`}
        style={{
          position: 'relative',
          height: 10,
          borderRadius: 999,
          background: 'var(--fs-surface-2)',
          overflow: 'hidden',
        }}
      >
        {/* Optimal MAV band tint */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            insetBlock: 0,
            insetInlineStart: `${mavLowPct}%`,
            width: `${Math.max(0, mavHighPct - mavLowPct)}%`,
            background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)',
          }}
        />
        {/* MRV danger region tint */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            insetBlock: 0,
            insetInlineStart: `${mrvPct}%`,
            insetInlineEnd: 0,
            background: 'color-mix(in srgb, var(--color-error) 14%, transparent)',
          }}
        />
        {/* Filled working-set bar — GPU scaleX from RTL inline-start edge */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 999,
            background: ZONE_BAR_COLOR[zone],
            transform: `scaleX(${fillRatio})`,
            transformOrigin: '100% 50%',
            transition: 'transform 0.35s var(--ease-out, ease-out)',
          }}
        />
        {/* MEV tick */}
        {landmark.mev > 0 && (
          <div
            aria-hidden="true"
            title={`MEV: ${landmark.mev}`}
            style={{
              position: 'absolute',
              insetBlock: 0,
              insetInlineStart: `${mevPct}%`,
              width: 1.5,
              background: 'var(--fs-ink)',
              opacity: 0.4,
            }}
          />
        )}
        {/* MRV tick */}
        <div
          aria-hidden="true"
          title={`MRV: ${landmark.mrv}`}
          style={{
            position: 'absolute',
            insetBlock: 0,
            insetInlineStart: `${mrvPct}%`,
            width: 2,
            background: 'var(--color-error-fg)',
            opacity: 0.75,
          }}
        />
      </div>
    </div>
  );
}

export const MuscleVolumeLandmarks = memo(function MuscleVolumeLandmarks({
  sessions,
  compact = false,
  className,
}: MuscleVolumeLandmarksProps) {
  const [period, setPeriod] = useState<VolumePeriod>('this_week');
  const [includeSecondary, setIncludeSecondary] = useState(false);
  const [expandedCompact, setExpandedCompact] = useState(false);

  const summary = useMemo(
    () => computeVolumeLandmarks(sessions, { period, includeSecondary }),
    [sessions, period, includeSecondary]
  );

  const displayedMuscles = useMemo(() => {
    if (!compact || expandedCompact) return summary.muscles;
    const trained = summary.muscles.filter((m) => m.sets > 0);
    return trained.length > 0 ? trained : summary.muscles.slice(0, 4);
  }, [compact, expandedCompact, summary.muscles]);

  const hiddenCount = summary.muscles.length - displayedMuscles.length;

  return (
    <Card
      variant="elevated"
      asymmetric
      noPadding
      className={`magnetic-card glass-surface fs-accent-rail ${className ?? ''}`}
      style={{ padding: '16px 18px' }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          marginBottom: 8,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Layers size={15} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
          <h3
            style={{
              margin: 0,
              fontFamily: 'var(--font-display)',
              fontSize: 15,
              fontWeight: 700,
              color: 'var(--fs-heading)',
            }}
          >
            נפח שבועי מול יעדי MEV / MAV / MRV
          </h3>
        </div>
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            color: 'var(--fs-muted)',
          }}
        >
          סה״כ{' '}
          <strong className="kinetic-number" dir="ltr" style={{ color: 'var(--fs-ink)' }}>
            {formatSetCount(summary.totalSets)}
          </strong>{' '}
          סטים
        </span>
      </div>

      {/* One-line Hebrew coaching verdict */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '8px 11px',
          borderRadius: 10,
          background:
            summary.aboveMrvCount > 0
              ? 'color-mix(in srgb, var(--color-error) 10%, var(--fs-surface-2))'
              : 'var(--fs-surface-2)',
          marginBottom: 12,
        }}
      >
        {summary.aboveMrvCount > 0 ? (
          <AlertTriangle
            size={14}
            style={{ color: 'var(--color-error-fg)', flexShrink: 0 }}
            aria-hidden="true"
          />
        ) : (
          <CheckCircle2
            size={14}
            style={{
              color: summary.optimalCount > 0 ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
              flexShrink: 0,
            }}
            aria-hidden="true"
          />
        )}
        <p
          style={{
            margin: 0,
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            lineHeight: 1.45,
            color: 'var(--fs-ink)',
          }}
        >
          {summary.verdict}
        </p>
      </div>

      {/* Period selector + direct/secondary credit toggle */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
          marginBottom: 14,
        }}
      >
        <div
          role="group"
          aria-label="תקופת נפח שבועית"
          style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
        >
          {PERIOD_OPTIONS.map((opt) => {
            const active = period === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => setPeriod(opt.key)}
                className="focus-ring active:scale-[0.97] motion-reduce:active:scale-100"
                style={{
                  minHeight: 44,
                  paddingInline: 12,
                  borderRadius: 999,
                  border: active ? 'none' : '1px solid var(--color-border)',
                  background: active ? 'var(--nav-pill-bg)' : 'var(--fs-surface-2)',
                  color: active ? 'var(--nav-pill-text)' : 'var(--fs-muted)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-pressed={includeSecondary}
          onClick={() => setIncludeSecondary((v) => !v)}
          className="focus-ring active:scale-[0.97] motion-reduce:active:scale-100"
          style={{
            minHeight: 44,
            paddingInline: 12,
            borderRadius: 999,
            border: '1px solid var(--color-border)',
            background: includeSecondary
              ? 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))'
              : 'transparent',
            color: includeSecondary ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          {includeSecondary ? 'כולל שרירים משניים (0.5)' : 'סטים ישירים בלבד'}
        </button>
      </div>

      {/* Muscle zone bars */}
      <div style={{ display: 'grid', gap: 12 }}>
        {displayedMuscles.map((entry) => (
          <LandmarkRow key={entry.muscle} entry={entry} />
        ))}
      </div>

      {/* Compact expand/collapse button */}
      {compact && (hiddenCount > 0 || expandedCompact) && (
        <button
          type="button"
          onClick={() => setExpandedCompact((v) => !v)}
          aria-expanded={expandedCompact}
          className="focus-ring flex items-center justify-center gap-1.5 w-full mt-3"
          style={{
            minHeight: 44,
            background: 'transparent',
            border: '1px solid var(--fs-surface-2)',
            borderRadius: 10,
            color: 'var(--fs-accent-text)',
            fontFamily: 'var(--font-body)',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {expandedCompact ? 'הצגת פחות שרירים' : `הצגת כל קבוצות השרירים (+${hiddenCount})`}
          <ChevronDown
            size={14}
            aria-hidden="true"
            style={{
              transform: expandedCompact ? 'rotate(180deg)' : 'none',
              transition: 'transform 0.2s var(--ease-out, ease-out)',
            }}
          />
        </button>
      )}

      {/* Compact legend for MEV / MAV / MRV ticks */}
      <div
        aria-hidden="true"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          marginTop: 12,
          paddingTop: 10,
          borderTop: '1px solid var(--fs-surface-2)',
          fontFamily: 'var(--font-body)',
          fontSize: 11,
          color: 'var(--fs-muted)',
        }}
      >
        <span>קו כהה: MEV (סף צמיחה)</span>
        <span>אזור מודגש: MAV (מיטבי)</span>
        <span>קו אדום: MRV (תקרת התאוששות)</span>
      </div>
    </Card>
  );
});

export default MuscleVolumeLandmarks;
