/**
 * SPARKOS FITNESS — Login Page animation variants
 * Reduced-motion: collapses transforms/duration to near-instant opacity-only.
 */

const prefersReducedMotion =
  (typeof document !== 'undefined' &&
    (document.documentElement.classList.contains('reduce-motion') ||
      document.documentElement.classList.contains('a11y-reduce-motion'))) ||
  (typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches);

// framer-motion v12 types a cubic-bezier easing as a 4-number tuple (Easing),
// not a general number[]. Strong ease-out everywhere (never ease-in on UI);
// exits run faster than enters for snappy response.
const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

export const pageVariants = prefersReducedMotion
  ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
  : {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.24, ease: EASE_OUT } },
      exit: { opacity: 0, transition: { duration: 0.14, ease: EASE_OUT } },
    };

export const slideFromRight = prefersReducedMotion
  ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
  : {
      initial: { opacity: 0, x: 20 },
      animate: { opacity: 1, x: 0, transition: { duration: 0.26, ease: EASE_OUT } },
      exit: { opacity: 0, x: -16, transition: { duration: 0.16, ease: EASE_OUT } },
    };

export const slideFromLeft = prefersReducedMotion
  ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
  : {
      initial: { opacity: 0, x: -20 },
      animate: { opacity: 1, x: 0, transition: { duration: 0.26, ease: EASE_OUT } },
      exit: { opacity: 0, x: 16, transition: { duration: 0.16, ease: EASE_OUT } },
    };

export const staggerContainer = {
  animate: {
    transition: {
      staggerChildren: prefersReducedMotion ? 0 : 0.045,
    },
  },
};

export const staggerItem = prefersReducedMotion
  ? { initial: { opacity: 0 }, animate: { opacity: 1 } }
  : {
      initial: { opacity: 0, y: 10 },
      animate: {
        opacity: 1,
        y: 0,
        transition: { duration: 0.24, ease: EASE_OUT },
      },
    };
