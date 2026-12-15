import './dashboard.css';

/**
 * Shared Dashboard surface & interaction class contracts.
 *
 * - Light (Fresh Steel): elevated white card on mint-bone canvas with soft
 *   diffused lift (`--elevation-1`) and no competing border (avoids ghost-card).
 * - Dark (Obsidian): `#111111` card with crisp 1px translucent hairline.
 * - High Contrast (light+HC & dark+HC): opaque `#000000` card with 2px solid
 *   border and zero shadow so bounds are unambiguous in both HC states.
 */
export const DASHBOARD_SURFACE_CARD =
  'fs-surface-card-soft [html.high-contrast_&]:!border-2 [html.high-contrast_&]:!border-[var(--color-border)] [html.high-contrast_&]:!shadow-none [html.a11y-contrast-high_&]:!border-2 [html.a11y-contrast-high_&]:!border-[var(--color-border)] [html.a11y-contrast-high_&]:!shadow-none';

/** Tactile pointer-down press response honoring `prefers-reduced-motion`. */
export const TACTILE_PRESS = 'transition-ui active:scale-[0.98] motion-reduce:active:scale-100';
