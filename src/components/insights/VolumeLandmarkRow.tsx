import type { MuscleVolumeEntry } from '../../services/analytics/volumeLandmarks';
import './insights.css';
import { ZONE_LABEL_HE, formatSetCount } from './volumeLandmarkFormat';

export interface VolumeLandmarkRowProps {
  entry: MuscleVolumeEntry;
  includeSecondary: boolean;
  reducedMotion: boolean;
}

export function VolumeLandmarkRow({
  entry,
  includeSecondary,
  reducedMotion,
}: VolumeLandmarkRowProps) {
  const { landmark, sets, zone } = entry;
  // Track max sits 20% past MRV so above-MRV overshoot stays visually legible.
  const scaleMax = Math.max(landmark.mrv * 1.2, sets, 1);
  const fillRatio = Math.min(1, Math.max(0, sets / scaleMax));
  const mevPct = (landmark.mev / scaleMax) * 100;
  const mavLowPct = (landmark.mavLow / scaleMax) * 100;
  const mavHighPct = (landmark.mavHigh / scaleMax) * 100;
  const mrvPct = (landmark.mrv / scaleMax) * 100;

  return (
    <div className="mvl-row">
      <div className="mvl-row__head">
        <div className="mvl-row__label-wrap">
          <span className="mvl-row__name">{entry.label}</span>
          <span className="mvl-zone-chip" data-zone={zone}>
            {ZONE_LABEL_HE[zone]}
          </span>
        </div>

        <span className="mvl-row__sets">
          <strong className="kinetic-number mvl-row__sets-value" dir="ltr">
            {formatSetCount(sets)}
          </strong>
          <span aria-hidden="true">/</span>
          <span className="kinetic-number mvl-row__sets-range" dir="ltr">
            {landmark.mavLow}–{landmark.mavHigh}
          </span>
          <span>סטים</span>
        </span>
      </div>

      {/* Segmented zone track (inline-start = 0 sets, mirrors via logical properties + token) */}
      <figure
        data-landmark-track
        aria-label={`${entry.label}: ${formatSetCount(sets)} סטים מתוך טווח MAV ${landmark.mavLow} עד ${landmark.mavHigh}, MEV ${landmark.mev}, MRV ${landmark.mrv}`}
        className="mvl-track"
      >
        {/* Optimal MAV band tint */}
        <div
          aria-hidden="true"
          className="mvl-track__mav"
          style={{
            insetInlineStart: `${mavLowPct}%`,
            width: `${Math.max(0, mavHighPct - mavLowPct)}%`,
          }}
        />
        {/* MRV danger region tint */}
        <div
          aria-hidden="true"
          className="mvl-track__mrv"
          style={{ insetInlineStart: `${mrvPct}%` }}
        />
        {/* Filled working-set bar — GPU scaleX anchored at logical inline-start */}
        <div
          aria-hidden="true"
          className="mvl-track__fill"
          data-zone={zone}
          style={{
            transform: `scaleX(${fillRatio})`,
            transformOrigin: 'var(--progress-fill-origin-inline-start)',
            ...(reducedMotion ? { transition: 'none' } : {}),
          }}
        />
        {/* MEV tick */}
        {landmark.mev > 0 && (
          <div
            aria-hidden="true"
            title={`MEV: ${landmark.mev}`}
            className="mvl-track__tick-mev"
            style={{ insetInlineStart: `${mevPct}%` }}
          />
        )}
        {/* MRV tick */}
        <div
          aria-hidden="true"
          title={`MRV: ${landmark.mrv}`}
          className="mvl-track__tick-mrv"
          style={{ insetInlineStart: `${mrvPct}%` }}
        />
      </figure>

      {/* Micro-telemetry row: MEV/MRV bounds + optional direct/secondary split */}
      <div className="mvl-row__telemetry">
        <span dir="ltr" className="kinetic-number">
          MEV {landmark.mev} · MRV {landmark.mrv}
        </span>
        {includeSecondary && entry.secondarySets > 0 && (
          <span className="mvl-row__split">
            ישיר{' '}
            <span className="kinetic-number mvl-row__split-num" dir="ltr">
              {formatSetCount(entry.directSets)}
            </span>{' '}
            + משני{' '}
            <span className="kinetic-number mvl-row__split-num" dir="ltr">
              {formatSetCount(entry.secondarySets)}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}
