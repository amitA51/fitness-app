// Settings UI Primitives — Fresh Steel design system
// All visuals use var(--fs-*) tokens (no `bg-white/10` etc.) so the overlay
// matches the rest of the active workout shell, NumpadOverlay, ConfirmExit etc.

import type React from 'react';
import { memo, useCallback } from 'react';
import { useIsRTL } from '../../../hooks/useIsRTL';
import { arrowKeyTargetIndex } from '../../../pages/progress/components/SegmentedControl';
import { SettingsToggle } from '../../ui/SettingsToggle';

// ============================================================
// HAPTIC
// ============================================================

export const triggerSettingsHaptic = () => {
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(8);
  }
};

// ============================================================
// CONSTANTS
// ============================================================

export const SETTINGS_TABS = [
  { id: 'general' as const, label: 'כללי' },
  { id: 'rest' as const, label: 'מנוחה' },
  { id: 'audio' as const, label: 'שמע' },
  { id: 'flow' as const, label: 'אימון' },
  { id: 'advanced' as const, label: 'מתקדם' },
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]['id'];

export const GOALS = [
  { id: 'strength', label: 'כוח' },
  { id: 'hypertrophy', label: 'נפח' },
  { id: 'endurance', label: 'סיבולת' },
  { id: 'flexibility', label: 'גמישות' },
  { id: 'general', label: 'כללי' },
];

export const REST_TIME_OPTIONS = [30, 60, 90, 120, 180, 240];

// ============================================================
// SHARED INLINE STYLES
// ============================================================

const labelStyle: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  letterSpacing: '-0.01em',
  color: 'var(--fs-muted)',
  fontWeight: 600,
};

// ============================================================
// PRIMITIVES
// ============================================================

/** Toggle row — Fresh Steel surfaces, no opacity-based whites.
 *
 * The switch VISUAL is the shared `SettingsToggle`, not a copy of it. The copy
 * that stood here had two defects the shared component does not have:
 *
 *   1. RTL — its knob was placed with a physical `left: 2` and animated with a
 *      physical `x` transform. Under `<html dir="rtl">` neither flips, so this
 *      switch rested on the wrong side and travelled the OPPOSITE way from every
 *      other switch in the app for the same state change. The shared component
 *      uses `insetInlineStart`, which the writing mode flips for free.
 *   2. Its knob was hardcoded to --fs-surface in BOTH states, so OFF it was
 *      1.25:1 on its own --fs-surface-2 track in dark, inside a --fs-steel
 *      outline that was 1.05:1 on that same track: a featureless blob. The
 *      shared knob follows the fill it sits on (--fs-ink OFF, --fs-surface ON)
 *      behind a 2px --fs-ink edge.
 *
 * The ROW is still the tap target. A <label> forwards its own activation to the
 * labeled control — the switch button — so the full-width row keeps working
 * without a second click handler, which would toggle twice and cancel itself.
 * Children are spans (phrasing content) because a <label> may not hold divs.
 */
export const Toggle = memo<{
  label: string;
  description?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}>(({ label, description, value, onChange }) => (
  // The labeled control IS inside — SettingsToggle's <button role="switch">.
  // `button` is a labelable element per HTML, but this rule only looks for
  // input/select/textarea and cannot see through a component boundary. Dropping
  // the <label> would cost the full-row tap target, and a click handler on a
  // <div> instead would fire twice when the switch itself is tapped.
  // biome-ignore lint/a11y/noLabelWithoutControl: labeled control is the switch button inside
  <label
    className="w-full flex items-center justify-between text-start"
    style={{
      padding: '14px 4px',
      background: 'transparent',
      cursor: 'pointer',
    }}
  >
    <span className="flex-1 pe-4" style={{ minWidth: 0 }}>
      <span
        style={{
          display: 'block',
          fontFamily: 'var(--font-body)',
          fontSize: 15,
          fontWeight: 600,
          color: 'var(--fs-ink)',
          lineHeight: 1.2,
        }}
      >
        {label}
      </span>
      {description && (
        <span
          style={{
            display: 'block',
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            color: 'var(--fs-muted)',
            marginTop: 4,
            lineHeight: 1.35,
          }}
        >
          {description}
        </span>
      )}
    </span>
    {/* Haptics come from the shared component (triggerHaptic('light'), which the
        Settings haptics switch gates) — calling triggerSettingsHaptic here too
        would double-buzz one tap. */}
    <SettingsToggle checked={value} onChange={() => onChange(!value)} label={label} />
  </label>
));
Toggle.displayName = 'Toggle';

/** Chip / Segmented Selector — accent for active, surface for inactive */
export const ChipSelector = memo<{
  label: string;
  options: { value: string; label: string }[];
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
            onClick={() => {
              triggerSettingsHaptic();
              onChange(opt.value);
            }}
            style={{
              padding: '8px 14px',
              minHeight: 44,
              borderRadius: 12,
              border: `1.5px solid ${active ? 'var(--fs-accent)' : 'var(--fs-edge)'}`,
              background: active ? 'var(--fs-accent)' : 'var(--fs-surface)',
              // tokens.css bans --fs-heading on an accent fill: in dark it
              // resolves to --fs-ink (#f0f0f0) at 1.50:1 on the mint, and #ffffff
              // on the HC mint is 1.25:1. The ink has to follow the fill, so the
              // ACTIVE chip takes --color-ink-on-accent (8.90 / 10.98 / 16.82 /
              // 16.82). The inactive chip stays on --fs-surface and keeps
              // --fs-heading unchanged — flattening both to on-accent ink would
              // paint #071412 on #111111 (1.01:1) in dark and 1.00:1 in both HC.
              color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-heading)',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              letterSpacing: '-0.01em',
              fontWeight: 700,
              cursor: 'pointer',
              transition: 'background-color 150ms ease',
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
  const sliderId = `slider-${label.replace(/\s+/g, '-')}`;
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
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'baseline',
            gap: 4,
            fontFamily: 'var(--font-display)',
            fontSize: 18,
            fontWeight: 600,
            color: 'var(--fs-heading)',
            letterSpacing: '-0.01em',
          }}
        >
          <span className="kinetic-number" dir="ltr">
            {value}
          </span>
          {unit.trim() ? <span style={{ ...labelStyle, fontSize: 11 }}>{unit.trim()}</span> : null}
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
        className="w-full"
        style={{
          height: 6,
          background: 'var(--fs-surface-2)',
          borderRadius: 999,
          appearance: 'none',
          cursor: 'pointer',
          accentColor: 'var(--fs-accent)',
        }}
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
              onClick={() => {
                triggerSettingsHaptic();
                onChange(goal.id);
              }}
              style={{
                padding: '14px 16px',
                minHeight: 44,
                borderRadius: 12,
                background: active ? 'var(--fs-accent)' : 'var(--fs-surface)',
                border: `1.5px solid ${active ? 'var(--fs-accent)' : 'var(--fs-edge)'}`,
                fontFamily: 'var(--font-display)',
                fontSize: 14,
                fontWeight: 600,
                color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-heading)',
                letterSpacing: '-0.01em',
                textAlign: 'start',
                cursor: 'pointer',
                transition: 'background-color 150ms ease',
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
              onClick={() => {
                triggerSettingsHaptic();
                onChange(time);
              }}
              style={{
                padding: '14px 0',
                minHeight: 44,
                borderRadius: 12,
                background: active ? 'var(--fs-accent)' : 'var(--fs-surface)',
                border: `1.5px solid ${active ? 'var(--fs-accent)' : 'var(--fs-edge)'}`,
                color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-heading)',
                fontFamily: 'var(--font-display)',
                fontSize: 16,
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'background-color 150ms ease',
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

/** Section Header — mono uppercase kicker */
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
      className="flex gap-1.5 px-4 pb-3 overflow-x-auto hide-scrollbar"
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
              flexShrink: 0,
              minHeight: 44,
              padding: '10px 16px',
              borderRadius: 12,
              background: active ? 'var(--nav-pill-bg)' : 'var(--fs-surface)',
              color: active ? 'var(--nav-pill-text)' : 'var(--fs-muted)',
              border: `1px solid ${active ? 'var(--nav-pill-bg)' : 'var(--fs-edge)'}`,
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 700,
              letterSpacing: '-0.01em',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              transition: 'background-color 150ms ease, color 150ms ease',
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
