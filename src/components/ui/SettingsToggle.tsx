/** iOS-style toggle switch — 32px visual track centered in a ≥44px tap area */
import { triggerHaptic } from '../../utils/haptics';

/**
 * Track fill for a given state. Uses `--toggle-track-on` (defined across `:root`,
 * `html.dark`, and `html.high-contrast` in `tokens.css`) so light, dark, and
 * high-contrast themes resolve via CSS without a per-instance MutationObserver.
 * `_isDark` is retained as an optional parameter for backward-compatible callers.
 */
export const trackBackground = (checked: boolean, _isDark?: boolean): string => {
  if (!checked) return 'var(--fs-surface-2)';
  return 'var(--toggle-track-on, var(--fs-accent))';
};

interface SettingsToggleProps {
  checked: boolean;
  onChange: () => void;
  label: string;
  /** Renders the toggle in a visually dimmed, non-interactive state */
  disabled?: boolean;
}

export function SettingsToggle({
  checked,
  onChange,
  label,
  disabled = false,
}: SettingsToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      onClick={
        disabled
          ? undefined
          : () => {
              triggerHaptic('light'); // meaningful snap on the deliberate toggle
              onChange();
            }
      }
      className="focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:outline-none"
      style={{
        // Tap target ≥44×44 (a11y); the visual track inside stays ~32px tall.
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: '44px',
        minHeight: '44px',
        flexShrink: 0,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.4 : 1,
        background: 'transparent',
        border: 'none',
        padding: 0,
      }}
    >
      <span
        aria-hidden="true"
        style={{ position: 'relative', display: 'inline-block', width: '52px', height: '32px' }}
      >
        <span
          className="transition-colors duration-150 motion-reduce:transition-none"
          style={{
            position: 'absolute',
            inset: 0,
            background: trackBackground(checked),
            border: '2px solid var(--fs-ink)',
            borderRadius: 12,
          }}
        />
        <span
          className={`transition-transform duration-200 ease-[var(--ease-drawer)] motion-reduce:transition-none ${
            checked ? 'translate-x-[20px] rtl:-translate-x-[20px]' : 'translate-x-0'
          }`}
          style={{
            position: 'absolute',
            top: '4px',
            insetInlineStart: '4px',
            width: '24px',
            height: '24px',
            // The knob is the foreground figure: crisp white on ON across Light &
            // Obsidian Dark (4.03:1 on #318d78), flipping to pure black in HC
            // (16.82:1 on #8efad8) via --toggle-knob-on; --fs-ink on the OFF fill.
            background: checked ? 'var(--toggle-knob-on, #ffffff)' : 'var(--fs-ink)',
            boxShadow: checked ? 'var(--toggle-knob-shadow)' : undefined,
            borderRadius: '50%',
            pointerEvents: 'none',
          }}
        />
      </span>
    </button>
  );
}

export default SettingsToggle;
