// Live 3-column telemetry tray, 1-tap RIR quick-rate strip, and preset drawer for InlineRestTimer.

import type React from 'react';
import { memo } from 'react';
import { QUICK_RIR_OPTIONS, REST_PRESETS_SEC, formatPresetLabel } from './restTimerArcMath';

const kpiLabelStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--fs-muted)',
};

const kpiValueStyle: React.CSSProperties = {
  fontFamily: 'var(--font-display)',
  fontWeight: 700,
  fontSize: 16,
  color: 'var(--fs-ink)',
};

const nextSetUnitStyle: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--fs-muted)',
};

export interface RestTelemetryTrayProps {
  totalVolume: number;
  completedWorkingSets: number;
  totalWorkingSets: number;
  nextSetWeight: number;
  nextSetReps: number;
  nextSetHint?: string;
  lastCompletedSetRpe?: number | null;
  onRateClick?: (rpe: number) => void;
  expanded: boolean;
  configuredTotalTime?: number;
  onSelectPreset: (seconds: number) => void;
  onStartNextSet: () => void;
}

export const RestTelemetryTray = memo<RestTelemetryTrayProps>(
  ({
    totalVolume,
    completedWorkingSets,
    totalWorkingSets,
    nextSetWeight,
    nextSetReps,
    nextSetHint,
    lastCompletedSetRpe,
    onRateClick,
    expanded,
    configuredTotalTime,
    onSelectPreset,
    onStartNextSet,
  }) => {
    const hasTarget = nextSetWeight > 0 || nextSetReps > 0;

    return (
      <>
        <div className="atmo-kpi-tray mt-2 lg:mt-0">
          <div className="atmo-kpi-cell" style={{ padding: '9px 10px' }}>
            <span style={kpiLabelStyle}>נפח</span>
            <div className="flex items-baseline gap-1">
              <span dir="ltr" className="kinetic-number" style={kpiValueStyle}>
                {Math.round(totalVolume).toLocaleString()}
              </span>
              <span style={{ fontSize: 12, color: 'var(--fs-muted)' }}>ק״ג</span>
            </div>
          </div>

          <div className="atmo-kpi-cell" style={{ padding: '9px 10px' }}>
            <span style={kpiLabelStyle}>סטים</span>
            <div className="flex items-baseline gap-1 whitespace-nowrap">
              <span dir="ltr" className="kinetic-number" style={kpiValueStyle}>
                {totalWorkingSets > 0
                  ? `${completedWorkingSets}/${totalWorkingSets}`
                  : completedWorkingSets}
              </span>
            </div>
          </div>

          <div className="atmo-kpi-cell" style={{ padding: '9px 10px' }}>
            <span style={kpiLabelStyle}>הסט הבא</span>
            <span
              className="inline-flex items-baseline gap-1 truncate whitespace-nowrap"
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 15,
                color: 'var(--atmo-text)',
              }}
            >
              {hasTarget ? (
                nextSetWeight > 0 && nextSetReps > 0 ? (
                  <span dir="ltr" className="kinetic-number">
                    {nextSetWeight} × {nextSetReps}
                  </span>
                ) : nextSetWeight > 0 ? (
                  <>
                    <span dir="ltr" className="kinetic-number">
                      {nextSetWeight}
                    </span>
                    <span style={nextSetUnitStyle}>ק״ג</span>
                  </>
                ) : (
                  <>
                    <span dir="ltr" className="kinetic-number">
                      {nextSetReps}
                    </span>
                    <span style={nextSetUnitStyle}>חזרות</span>
                  </>
                )
              ) : (
                nextSetHint || '—'
              )}
            </span>
          </div>
        </div>

        {onRateClick && (
          <fieldset
            className="flex items-center justify-start flex-wrap gap-x-2.5 sm:gap-x-3 gap-y-1 mt-2 pt-1.5 border-0 p-0 m-0"
            style={{ borderTop: '1px solid var(--atmo-tray-divider)' }}
            aria-label="דירוג מאמץ מהיר לסט שהסתיים"
          >
            <span
              className="text-xs font-semibold whitespace-nowrap"
              style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
            >
              מאמץ הסט:
            </span>
            <div className="flex items-center gap-0.5 sm:gap-1.5">
              {QUICK_RIR_OPTIONS.map((opt) => {
                const selected = lastCompletedSetRpe === opt.rpe;
                return (
                  <button
                    key={opt.rpe}
                    type="button"
                    onClick={() => onRateClick(opt.rpe)}
                    aria-pressed={selected}
                    aria-label={opt.ariaLabel}
                    className="focus-ring inline-flex items-center justify-center rounded-full bg-transparent border-0 cursor-pointer transition-transform active:scale-95 motion-reduce:active:scale-100"
                    style={{ minWidth: 44, minHeight: 44, padding: '4px 1px' }}
                  >
                    <span
                      dir="ltr"
                      className="kinetic-number inline-flex items-center justify-center px-2.5 py-2 rounded-full text-xs font-bold whitespace-nowrap"
                      style={{
                        background: selected
                          ? 'var(--atmo-strength-accent)'
                          : 'var(--atmo-control-bg)',
                        color: selected ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                        border: selected
                          ? '1px solid var(--atmo-strength-accent)'
                          : '1px solid var(--atmo-control-border)',
                      }}
                    >
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        {expanded && (
          <div
            className="mt-2.5 pt-2.5 flex flex-col gap-2.5"
            style={{ borderTop: '1px solid var(--atmo-tray-divider)' }}
          >
            <div className="flex items-center justify-center flex-wrap gap-2">
              {REST_PRESETS_SEC.map((preset) => {
                const { num, unit } = formatPresetLabel(preset);
                const isActivePreset = configuredTotalTime === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onSelectPreset(preset)}
                    aria-pressed={isActivePreset}
                    className="focus-ring inline-flex items-center justify-center gap-1 px-3.5 rounded-full text-xs font-bold cursor-pointer transition-transform active:scale-95 motion-reduce:active:scale-100"
                    style={{
                      minWidth: 44,
                      minHeight: 44,
                      background: isActivePreset
                        ? 'rgba(var(--atmo-strength-rgb), 0.22)'
                        : 'var(--atmo-control-bg)',
                      border: isActivePreset
                        ? '1px solid rgba(var(--atmo-strength-rgb), 0.6)'
                        : '1px solid var(--atmo-control-border)',
                      color: isActivePreset ? 'var(--atmo-text)' : 'var(--fs-ink)',
                    }}
                  >
                    <span dir="ltr" className="kinetic-number">
                      {num}
                    </span>
                    <span>{unit}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onStartNextSet}
              className="atmo-primary-cta focus-ring"
              style={{ minHeight: 48, fontSize: 14 }}
            >
              התחלת הסט הבא
            </button>
          </div>
        )}
      </>
    );
  }
);
RestTelemetryTray.displayName = 'RestTelemetryTray';
