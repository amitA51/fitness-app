// ============================================================================
// MuscleVolumeLandmarks — Weekly MEV / MAV / MRV Volume Landmark Tracker
// ============================================================================
// Renders segmented horizontal zone tracks per canonical muscle group with
// MEV / MAV / MRV ticks, tabular `.kinetic-number` set counts, Sunday-week
// period selector (`השבוע` / `שבוע שעבר` / `ממוצע 4 שבועות`), fractional
// secondary-muscle credit toggle (`ישיר` / `כולל משניים`), and a one-line
// Hebrew coaching verdict. Uses GPU `transform: scaleX()` anchored to the
// RTL-safe logical `--progress-fill-origin-inline-start` token.

import { AlertTriangle, CheckCircle2, ChevronDown, Layers } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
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

// WCAG AA+ text tokens across Fresh Steel (light), Obsidian (dark), and High Contrast.
const ZONE_TEXT_COLOR: Record<VolumeZone, string> = {
  below_mev: 'var(--fs-muted)',
  optimal_mav: 'var(--fs-accent-text)',
  approaching_mrv: 'var(--atmo-strength-text)',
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

function LandmarkRow({
  entry,
  includeSecondary,
  reducedMotion,
}: {
  entry: MuscleVolumeEntry;
  includeSecondary: boolean;
  reducedMotion: boolean;
}) {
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
              fontWeight: 700,
              color: 'var(--fs-ink)',
            }}
          >
            {entry.label}
          </span>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 11,
              fontWeight: 700,
              color: ZONE_TEXT_COLOR[zone],
              background: `color-mix(in srgb, ${ZONE_BAR_COLOR[zone]} 14%, var(--fs-surface))`,
              border: `1px solid color-mix(in srgb, ${ZONE_BAR_COLOR[zone]} 28%, var(--color-border))`,
              padding: '1.5px 8px',
              borderRadius: 'var(--radius-full)',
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
            display: 'inline-flex',
            alignItems: 'baseline',
            gap: 4,
          }}
        >
          <strong
            className="kinetic-number"
            dir="ltr"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 14.5,
              color: 'var(--fs-ink)',
              fontWeight: 700,
            }}
          >
            {formatSetCount(sets)}
          </strong>
          <span aria-hidden="true">/</span>
          <span className="kinetic-number" dir="ltr" style={{ fontWeight: 600 }}>
            {landmark.mavLow}–{landmark.mavHigh}
          </span>
          <span>סטים</span>
        </span>
      </div>

      {/* Segmented zone track (inline-start = 0 sets, mirrors via logical properties + token) */}
      <div
        role="img"
        aria-label={`${entry.label}: ${formatSetCount(sets)} סטים מתוך טווח MAV ${landmark.mavLow} עד ${landmark.mavHigh}, MEV ${landmark.mev}, MRV ${landmark.mrv}`}
        style={{
          position: 'relative',
          height: 11,
          borderRadius: 'var(--radius-full)',
          background: 'var(--fs-surface-2)',
          border: '1px solid var(--color-border)',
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
            background: 'color-mix(in srgb, var(--fs-accent) 22%, transparent)',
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
            background: 'color-mix(in srgb, var(--color-error) 18%, transparent)',
          }}
        />
        {/* Filled working-set bar — GPU scaleX anchored at logical inline-start */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 'var(--radius-full)',
            background: ZONE_BAR_COLOR[zone],
            transform: `scaleX(${fillRatio})`,
            transformOrigin: 'var(--progress-fill-origin-inline-start)',
            transition: reducedMotion ? 'none' : 'transform 0.35s var(--ease-out, ease-out)',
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
              width: 2,
              background: 'var(--fs-ink)',
              opacity: 0.55,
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
            opacity: 0.9,
          }}
        />
      </div>

      {/* Dense micro-telemetry row: MEV/MRV bounds + optional direct/secondary split */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          fontFamily: 'var(--font-mono)',
          fontSize: 10.5,
          color: 'var(--fs-muted)',
          lineHeight: 1.2,
        }}
      >
        <span dir="ltr" className="kinetic-number">
          MEV {landmark.mev} · MRV {landmark.mrv}
        </span>
        {includeSecondary && entry.secondarySets > 0 && (
          <span style={{ fontFamily: 'var(--font-body)' }}>
            ישיר{' '}
            <span className="kinetic-number" dir="ltr" style={{ color: 'var(--fs-ink)' }}>
              {formatSetCount(entry.directSets)}
            </span>{' '}
            + משני{' '}
            <span className="kinetic-number" dir="ltr" style={{ color: 'var(--fs-ink)' }}>
              {formatSetCount(entry.secondarySets)}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}

export const MuscleVolumeLandmarks = memo(function MuscleVolumeLandmarks({
  sessions,
  compact = false,
  className,
}: MuscleVolumeLandmarksProps) {
  const reducedMotion = useReducedMotion();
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
      style={{ padding: '18px 20px' }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 10,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <Layers
            size={15}
            style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
            aria-hidden="true"
          />
          <h3
            style={{
              margin: 0,
              fontFamily: 'var(--font-display)',
              fontSize: 15.5,
              fontWeight: 700,
              letterSpacing: '-0.015em',
              color: 'var(--fs-heading)',
            }}
          >
            נפח שבועי מול יעדי <span dir="ltr">MEV / MAV / MRV</span>
          </h3>
        </div>
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--fs-muted)',
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
            padding: '3px 10px',
            borderRadius: 'var(--radius-full)',
            whiteSpace: 'nowrap',
          }}
        >
          סה״כ{' '}
          <strong
            className="kinetic-number"
            dir="ltr"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
          >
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
          gap: 8,
          padding: '9px 12px',
          borderRadius: 'var(--radius-md)',
          background:
            summary.aboveMrvCount > 0
              ? 'color-mix(in srgb, var(--color-error) 10%, var(--fs-surface-2))'
              : 'var(--fs-surface-2)',
          border:
            summary.aboveMrvCount > 0
              ? '1px solid color-mix(in srgb, var(--color-error) 35%, var(--color-border))'
              : '1px solid var(--color-border)',
          marginBottom: 14,
        }}
      >
        {summary.aboveMrvCount > 0 ? (
          <AlertTriangle
            size={15}
            style={{ color: 'var(--color-error-fg)', flexShrink: 0 }}
            aria-hidden="true"
          />
        ) : (
          <CheckCircle2
            size={15}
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
            fontWeight: 600,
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
          marginBottom: 16,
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
                  borderRadius: 'var(--radius-full)',
                  border: active ? '1px solid transparent' : '1px solid var(--color-border)',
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
            borderRadius: 'var(--radius-full)',
            border: includeSecondary
              ? '1px solid color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))'
              : '1px solid var(--color-border)',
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
          {includeSecondary ? (
            <>
              כולל שרירים משניים (
              <span className="kinetic-number" dir="ltr">
                0.5
              </span>
              )
            </>
          ) : (
            'סטים ישירים בלבד'
          )}
        </button>
      </div>

      {/* Muscle zone bars */}
      <div style={{ display: 'grid', gap: 14 }}>
        {displayedMuscles.map((entry) => (
          <LandmarkRow
            key={entry.muscle}
            entry={entry}
            includeSecondary={includeSecondary}
            reducedMotion={reducedMotion}
          />
        ))}
      </div>

      {/* Compact expand/collapse button */}
      {compact && (hiddenCount > 0 || expandedCompact) && (
        <button
          type="button"
          onClick={() => setExpandedCompact((v) => !v)}
          aria-expanded={expandedCompact}
          className="focus-ring flex items-center justify-center gap-1.5 w-full mt-4 active:scale-[0.98] motion-reduce:active:scale-100"
          style={{
            minHeight: 44,
            background: 'transparent',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-md)',
            color: 'var(--fs-accent-text)',
            fontFamily: 'var(--font-body)',
            fontSize: 12.5,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {expandedCompact ? (
            'הצגת פחות שרירים'
          ) : (
            <>
              הצגת כל קבוצות השרירים (
              <span className="kinetic-number" dir="ltr">
                +{hiddenCount}
              </span>
              )
            </>
          )}
          <ChevronDown
            size={14}
            aria-hidden="true"
            style={{
              transform: expandedCompact ? 'rotate(180deg)' : 'none',
              transition: reducedMotion ? 'none' : 'transform 0.2s var(--ease-out, ease-out)',
            }}
          />
        </button>
      )}

      {/* Visual swatch legend for MEV / MAV / MRV zones */}
      <div
        role="note"
        aria-label="מקרא אזורי נפח MEV MAV MRV"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px 14px',
          flexWrap: 'wrap',
          marginTop: 14,
          paddingTop: 12,
          borderTop: '1px solid var(--color-border)',
          fontFamily: 'var(--font-body)',
          fontSize: 11.5,
          color: 'var(--fs-muted)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            aria-hidden="true"
            style={{
              display: 'inline-block',
              width: 2.5,
              height: 11,
              borderRadius: 2,
              background: 'var(--fs-ink)',
              opacity: 0.65,
              flexShrink: 0,
            }}
          />
          <strong
            dir="ltr"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 10.5,
              fontWeight: 700,
              color: 'var(--fs-ink)',
            }}
          >
            MEV
          </strong>
          <span>סף צמיחה</span>
        </span>

        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            aria-hidden="true"
            style={{
              display: 'inline-block',
              width: 14,
              height: 9,
              borderRadius: 'var(--radius-full)',
              background: 'color-mix(in srgb, var(--fs-accent) 26%, var(--fs-surface-2))',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 55%, var(--color-border))',
              flexShrink: 0,
            }}
          />
          <strong
            dir="ltr"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 10.5,
              fontWeight: 700,
              color: 'var(--fs-accent-text)',
            }}
          >
            MAV
          </strong>
          <span>טווח מיטבי</span>
        </span>

        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            aria-hidden="true"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              width: 14,
              height: 9,
              borderRadius: 'var(--radius-full)',
              background: 'color-mix(in srgb, var(--color-error) 18%, var(--fs-surface-2))',
              borderInlineStart: '2px solid var(--color-error-fg)',
              flexShrink: 0,
            }}
          />
          <strong
            dir="ltr"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 10.5,
              fontWeight: 700,
              color: 'var(--color-error-fg)',
            }}
          >
            MRV
          </strong>
          <span>תקרת התאוששות</span>
        </span>
      </div>
    </Card>
  );
});

export default MuscleVolumeLandmarks;
