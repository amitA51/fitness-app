// Settings UI Primitives — Fresh Steel design system
// All visuals use var(--fs-*) tokens so the overlay matches the active workout
// shell, NumpadOverlay, and ConfirmExitOverlay across Light / Dark / HC themes.

import type React from 'react';
import { memo, useCallback, useId } from 'react';
import { useIsRTL } from '../../../hooks/useIsRTL';
import { arrowKeyTargetIndex } from '../../../pages/progress/components/SegmentedControl';
import { SettingsToggle } from '../../ui/SettingsToggle';
import {
  GOALS,
  REST_TIME_OPTIONS,
  type SettingsTab,
  triggerSettingsHaptic,
} from './settingsConstants';

const labelStyle: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  letterSpacing: '-0.01em',
  color: 'var(--fs-muted)',
  fontWeight: 600,
};

const chipBaseStyle: React.CSSProperties = {
  padding: '8px 14px',
  minHeight: 44,
  borderRadius: 12,
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  letterSpacing: '-0.01em',
  fontWeight: 700,
  cursor: 'pointer',
  transition: 'background-color 150ms ease',
};

const goalBaseStyle: React.CSSProperties = {
  padding: '14px 16px',
  minHeight: 44,
  borderRadius: 12,
  fontFamily: 'var(--font-display)',
  fontSize: 14,
  fontWeight: 600,
  letterSpacing: '-0.01em',
  textAlign: 'start',
  cursor: 'pointer',
  transition: 'background-color 150ms ease',
};

const restTimeBaseStyle: React.CSSProperties = {
  padding: '14px 0',
  minHeight: 44,
  borderRadius: 12,
  fontFamily: 'var(--font-display)',
  fontSize: 16,
  fontWeight: 600,
  cursor: 'pointer',
  transition: 'background-color 150ms ease',
};

const tabBaseStyle: React.CSSProperties = {
  flexShrink: 0,
  minHeight: 44,
  padding: '10px 16px',
  borderRadius: 12,
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  fontWeight: 700,
  letterSpacing: '-0.01em',
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  transition: 'background-color 150ms ease, color 150ms ease',
};

const sliderValueStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'baseline',
  gap: 4,
  fontFamily: 'var(--font-display)',
  fontSize: 18,
  fontWeight: 600,
  color: 'var(--fs-heading)',
  letterSpacing: '-0.01em',
};

const sliderInputStyle: React.CSSProperties = {
  height: 6,
  background: 'var(--fs-surface-2)',
  borderRadius: 999,
  appearance: 'none',
  cursor: 'pointer',
  accentColor: 'var(--fs-accent)',
};

/** Toggle row — Fresh Steel surfaces, delegating switch rendering to SettingsToggle.
 *
 * The ROW stays the tap target via <label> forwarding activation to the inner
 * SettingsToggle <button role="switch">. Children remain phrasing spans.
 */
export const Toggle = memo<{
  label: string;
  description?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}>(({ label, description, value, onChange }) => (
  // biome-ignore lint/a11y/noLabelWithoutControl: labeled control is the switch button inside
  <label
    className="w-full flex items-center justify-between text-start cursor-pointer"
    style={{
      padding: '14px 4px',
      background: 'transparent',
    }}
  >
    <span className="flex-1 pe-4 min-w-0">
      <span
        className="block font-semibold"
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 15,
          color: 'var(--fs-ink)',
          lineHeight: 1.2,
        }}
      >
        {label}
      </span>
      {description && (
        <span
          className="block mt-1"
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            color: 'var(--fs-muted)',
            lineHeight: 1.35,
          }}
        >
          {description}
        </span>
      )}
    </span>
    <SettingsToggle checked={value} onChange={() => onChange(!value)} label={label} />
  </label>
));
Toggle.displayName = 'Toggle';

/** Chip / Segmented Selector — accent for active, surface for inactive */
export const ChipSelector = memo<{
  label: string;
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
}>(({ label, options, value, onChange }) => (
  <div style={{ padding: '10px 0' }}>
    <div style={{ ...labelStyle, marginBottom: 10 }}>{label}</div>
    <div className="flex gap-2 flex-wrap">
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            className="focus-ring"
            onClick={() => {
              triggerSettingsHaptic();
              onChange(opt.value);
            }}
            style={{
              ...chipBaseStyle,
              border: `1.5px solid ${active ? 'var(--fs-accent)' : 'var(--fs-edge)'}`,
              background: active ? 'var(--fs-accent)' : 'var(--fs-surface)',
              color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-heading)',
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  </div>
));
ChipSelector.displayName = 'ChipSelector';

/** Slider with editorial value display */
export const SliderSetting = memo<{
  label: string;
  description?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}>(({ label, description, value, min, max, step = 1, unit = '', onChange }) => {
  const sliderId = useId();
  return (
    <div style={{ padding: '14px 0' }}>
      <div className="flex justify-between items-end mb-3">
        <div className="text-start">
          <div
            id={sliderId}
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 15,
              fontWeight: 600,
              color: 'var(--fs-ink)',
            }}
          >
            {label}
          </div>
          {description && (
            <div
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                color: 'var(--fs-muted)',
                marginTop: 2,
              }}
            >
              {description}
            </div>
          )}
        </div>
        <div style={sliderValueStyle}>
          <span className="kinetic-number" dir="ltr">
            {value}
          </span>
          {unit.trim() ? <span style={labelStyle}>{unit.trim()}</span> : null}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-labelledby={sliderId}
        onChange={(e) => {
          triggerSettingsHaptic();
          onChange(Number(e.target.value));
        }}
        className="w-full focus-ring"
        style={sliderInputStyle}
      />
    </div>
  );
});
SliderSetting.displayName = 'SliderSetting';

/** Goal Selector — 2-col editorial grid */
export const GoalSelector = memo<{ value: string; onChange: (v: string) => void }>(
  ({ value, onChange }) => (
    <div style={{ padding: '10px 0' }}>
      <div style={{ ...labelStyle, marginBottom: 10 }}>מטרת האימון</div>
      <div className="grid grid-cols-2 gap-2">
        {GOALS.map((goal) => {
          const active = value === goal.id;
          return (
            <button
              key={goal.id}
              type="button"
              aria-pressed={active}
              className="focus-ring"
              onClick={() => {
                triggerSettingsHaptic();
                onChange(goal.id);
              }}
              style={{
                ...goalBaseStyle,
                background: active ? 'var(--fs-accent)' : 'var(--fs-surface)',
                border: `1.5px solid ${active ? 'var(--fs-accent)' : 'var(--fs-edge)'}`,
                color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-heading)',
              }}
            >
              {goal.label}
            </button>
          );
        })}
      </div>
    </div>
  )
);
GoalSelector.displayName = 'GoalSelector';

/** Rest Time Selector */
export const RestTimeSelector = memo<{ value: number; onChange: (v: number) => void }>(
  ({ value, onChange }) => (
    <div style={{ padding: '10px 0' }}>
      <div style={{ ...labelStyle, marginBottom: 10 }}>זמן מנוחה ברירת מחדל</div>
      <div className="grid grid-cols-3 gap-2">
        {REST_TIME_OPTIONS.map((time) => {
          const active = value === time;
          const mins = Math.floor(time / 60);
          const secs = time % 60;
          return (
            <button
              key={time}
              type="button"
              aria-pressed={active}
              className="focus-ring"
              onClick={() => {
                triggerSettingsHaptic();
                onChange(time);
              }}
              style={{
                ...restTimeBaseStyle,
                background: active ? 'var(--fs-accent)' : 'var(--fs-surface)',
                border: `1.5px solid ${active ? 'var(--fs-accent)' : 'var(--fs-edge)'}`,
                color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-heading)',
              }}
            >
              {mins === 0 ? (
                <>
                  <span dir="ltr" className="kinetic-number">
                    {secs}
                  </span>{' '}
                  שנ׳
                </>
              ) : (
                <span dir="ltr" className="kinetic-number">
                  {secs === 0 ? `${mins}:00` : `${mins}:${secs.toString().padStart(2, '0')}`}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  )
);
RestTimeSelector.displayName = 'RestTimeSelector';

/** Section Divider */
export const Divider = () => (
  <div
    style={{
      height: 1,
      background: 'var(--fs-surface-2)',
      width: '100%',
      margin: '6px 0',
    }}
  />
);

/** Section Header — muted editorial kicker */
export const SectionHeader = memo<{ title: string }>(({ title }) => (
  <div
    style={{
      ...labelStyle,
      paddingTop: 18,
      paddingBottom: 8,
    }}
  >
    {title}
  </div>
));
SectionHeader.displayName = 'SectionHeader';

/** Tab Bar — uses Fresh Steel surfaces with full WAI-ARIA RTL tablist semantics */
export const TabBar = memo<{
  tabs: readonly { id: string; label: string }[];
  activeTab: string;
  onTabChange: (t: SettingsTab) => void;
}>(({ tabs, activeTab, onTabChange }) => {
  const isRTL = useIsRTL();

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
      let targetIdx: number | null = null;
      if (e.key === 'Home') {
        targetIdx = 0;
      } else if (e.key === 'End') {
        targetIdx = tabs.length - 1;
      } else {
        targetIdx = arrowKeyTargetIndex(e.key, isRTL, idx, tabs.length);
      }
      if (targetIdx === null) return;
      e.preventDefault();
      const next = tabs[targetIdx];
      if (!next) return;
      triggerSettingsHaptic();
      onTabChange(next.id as SettingsTab);
      document.getElementById(`workout-settings-tab-${next.id}`)?.focus();
    },
    [isRTL, onTabChange, tabs]
  );

  return (
    <div
      role="tablist"
      aria-label="קטגוריות הגדרות אימון"
      className="flex gap-1.5 px-4 pb-3 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((tab, idx) => {
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            id={`workout-settings-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`workout-settings-panel-${tab.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => {
              triggerSettingsHaptic();
              onTabChange(tab.id as SettingsTab);
            }}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className="focus-ring"
            style={{
              ...tabBaseStyle,
              background: active ? 'var(--nav-pill-bg)' : 'var(--fs-surface)',
              color: active ? 'var(--nav-pill-text)' : 'var(--fs-muted)',
              border: `1px solid ${active ? 'var(--nav-pill-bg)' : 'var(--fs-edge)'}`,
            }}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
});
TabBar.displayName = 'TabBar';
