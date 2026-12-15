/** iOS-style toggle switch — 32px visual track centered in a >=44px tap area */
import { triggerHaptic } from '../../utils/haptics';
import { trackBackground } from './settingsToggleUtils';

export interface SettingsToggleProps {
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
      className={`inline-flex items-center justify-center shrink-0 bg-transparent border-0 p-0 focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] rounded-xl ${
        disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'
      }`}
      style={{
        // Tap target >=44x44 (a11y); the visual track inside stays ~32px tall.
        minWidth: '44px',
        minHeight: '44px',
      }}
    >
      <span
        aria-hidden="true"
        className="relative inline-block"
        style={{ width: '52px', height: '32px' }}
      >
        <span
          className="absolute inset-0 transition-colors duration-150 motion-reduce:transition-none"
          style={{
            borderRadius: '12px',
            background: trackBackground(checked),
            border: '2px solid var(--fs-ink)',
          }}
        />
        <span
          className={`absolute top-1 size-6 rounded-full pointer-events-none transition-transform duration-200 ease-[var(--ease-drawer)] motion-reduce:transition-none ${
            checked ? 'translate-x-[20px] rtl:-translate-x-[20px]' : 'translate-x-0'
          }`}
          style={{
            insetInlineStart: '4px',
            // The knob is the foreground figure: crisp white on ON across Light &
            // Obsidian Dark (4.03:1 on #318d78), flipping to pure black in HC
            // (16.82:1 on #8efad8) via --toggle-knob-on; --fs-ink on the OFF fill.
            background: checked ? 'var(--toggle-knob-on, #ffffff)' : 'var(--fs-ink)',
            boxShadow: checked ? 'var(--toggle-knob-shadow)' : undefined,
          }}
        />
      </span>
    </button>
  );
}

export default SettingsToggle;
