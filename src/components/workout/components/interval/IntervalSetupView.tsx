// Setup screen for IntervalTimer (mode presets + steppers + total clock + start CTA).

import { Play } from 'lucide-react';
import { memo } from 'react';
import { formatClock } from '../../../../utils/cardio/format';
import {
  INTERVAL_MODE_LABEL,
  type IntervalConfig,
  type IntervalMode,
  intervalTotalSec,
} from '../../core/intervalTimer';
import { IntervalStepper, IntervalTimerHeader } from './IntervalStepper';
import { INTERVAL_BTN_STYLE, INTERVAL_MODES, formatMinutes } from './intervalUiConstants';

export interface IntervalSetupViewProps {
  config: IntervalConfig;
  onPickMode: (mode: IntervalMode) => void;
  onPatchConfig: (patch: Partial<IntervalConfig>) => void;
  onStart: () => void;
  onClose: () => void;
}

export const IntervalSetupView = memo<IntervalSetupViewProps>(
  ({ config, onPickMode, onPatchConfig, onStart, onClose }) => {
    const total = intervalTotalSec(config);

    return (
      <div
        data-testid="interval-timer"
        className="flex flex-col h-full"
        style={{ background: 'var(--fs-bg)' }}
      >
        <IntervalTimerHeader onClose={onClose} />

        <div className="flex-1 overflow-y-auto px-4 pb-4 grid gap-3.5 content-start">
          <fieldset aria-label="סוג הטיימר" className="flex flex-wrap gap-2 border-0 p-0 m-0">
            {INTERVAL_MODES.map((mode) => {
              const on = config.mode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onPickMode(mode)}
                  className="focus-ring"
                  style={{
                    ...INTERVAL_BTN_STYLE,
                    minHeight: 44,
                    padding: '0 16px',
                    borderRadius: 9999,
                    fontSize: 15,
                    background: on
                      ? 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))'
                      : 'var(--fs-surface)',
                    color: 'var(--fs-ink)',
                    border: on ? '2px solid var(--fs-accent)' : '1px solid var(--fs-steel)',
                  }}
                >
                  {INTERVAL_MODE_LABEL[mode]}
                </button>
              );
            })}
          </fieldset>

          {(config.mode === 'tabata' || config.mode === 'custom') && (
            <>
              <IntervalStepper
                label="עבודה"
                unit="שנ׳"
                value={config.workSec}
                step={5}
                min={5}
                max={600}
                onChange={(v) => onPatchConfig({ workSec: v })}
              />
              <IntervalStepper
                label="מנוחה"
                unit="שנ׳"
                value={config.restSec}
                step={5}
                min={0}
                max={600}
                onChange={(v) => onPatchConfig({ restSec: v })}
              />
              <IntervalStepper
                label="סבבים"
                value={config.rounds}
                step={1}
                min={1}
                max={50}
                onChange={(v) => onPatchConfig({ rounds: v })}
              />
            </>
          )}

          {config.mode === 'emom' && (
            <>
              <IntervalStepper
                label="דקות"
                value={config.rounds}
                step={1}
                min={1}
                max={60}
                onChange={(v) => onPatchConfig({ rounds: v })}
              />
              <IntervalStepper
                label="יעד חזרות לדקה"
                value={config.repsTarget ?? 0}
                step={1}
                min={0}
                max={100}
                format={(v) => (v === 0 ? 'ללא' : String(v))}
                onChange={(v) => onPatchConfig({ repsTarget: v })}
              />
            </>
          )}

          {config.mode === 'amrap' && (
            <IntervalStepper
              label="תקרת זמן"
              unit="דק׳"
              value={config.capSec}
              step={60}
              min={60}
              max={60 * 60}
              format={formatMinutes}
              onChange={(v) => onPatchConfig({ capSec: v })}
            />
          )}

          {config.mode === 'forTime' && (
            <IntervalStepper
              label="תקרת זמן"
              {...(config.capSec > 0 ? { unit: 'דק׳' } : {})}
              value={config.capSec}
              step={60}
              min={0}
              max={60 * 60}
              format={(v) => (v === 0 ? 'ללא' : formatMinutes(v))}
              onChange={(v) => onPatchConfig({ capSec: v })}
            />
          )}

          <p
            className="m-0 text-sm"
            style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
          >
            {total !== null ? (
              <>
                סה״כ <bdi dir="ltr">{formatClock(total)}</bdi>
              </>
            ) : (
              'שעון עצר. לחצו על סיימתי בסיום.'
            )}
          </p>
        </div>

        <div className="px-4 pb-4">
          <button
            type="button"
            onClick={onStart}
            data-testid="interval-start"
            className="w-full focus-ring"
            style={{
              ...INTERVAL_BTN_STYLE,
              width: '100%',
              minHeight: 56,
              background: 'var(--fs-accent)',
              color: 'var(--color-ink-on-accent)',
              fontSize: 18,
            }}
          >
            <Play size={20} aria-hidden="true" />
            התחילו
          </button>
        </div>
        <div style={{ height: 'env(safe-area-inset-bottom, 0px)' }} />
      </div>
    );
  }
);
IntervalSetupView.displayName = 'IntervalSetupView';
