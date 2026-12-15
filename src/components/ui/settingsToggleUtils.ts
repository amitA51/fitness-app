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
