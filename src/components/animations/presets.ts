// ============================================================================
// SPARKOS FITNESS - Animation Presets
// ============================================================================

export const ANIMATION_PRESETS = {
  fadeIn: {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
  },
  slideUp: {
    initial: { opacity: 0, y: 20 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -20 },
  },
  slideDown: {
    initial: { opacity: 0, y: -20 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: 20 },
  },
  scale: {
    initial: { opacity: 0, scale: 0.95 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.95 },
  },
  bounce: {
    initial: { opacity: 0, y: 50 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: 50 },
  },
  enableAnimations: true,
} as const;

export const SPRING_PRESETS = {
  gentle: { type: 'spring', bounce: 0, duration: 0.6 },
  snappy: { type: 'spring', bounce: 0, duration: 0.35 },
  bouncy: { type: 'spring', bounce: 0.4, duration: 0.4 },
} as const;

/**
 * Semantic motion curves — single source of truth.
 * - settle: feedback, menus, toggles (critically-damped Apple spring, bounce 0)
 * - reveal: page/list transitions (expo ease-out)
 * - playful: celebrations only (underdamped bounce)
 */
export const MOTION_CURVES = {
  settle: { type: 'spring' as const, bounce: 0, duration: 0.35 },
  reveal: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as const },
  playful: { type: 'spring' as const, stiffness: 400, damping: 12 },
} as const;

/** @deprecated Use MOTION_CURVES.playful for celebrations or MOTION_CURVES.settle for menus */
export const SPRING_BOUNCY = { type: 'spring' as const, stiffness: 400, damping: 10 };
