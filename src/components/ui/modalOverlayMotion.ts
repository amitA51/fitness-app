import { Z_INDEX } from '../../constants/zIndex';

export type ZLevel = 'default' | 'high' | 'ultra' | 'extreme';
export type BlurLevel = 'none' | 'sm' | 'md' | 'xl';
export type VariantType = 'modal' | 'bottomSheet' | 'fullscreen' | 'none';
export type DesktopModalMode = 'dialog' | 'drawer';
export type DesktopModalSize = 'sm' | 'md' | 'lg' | 'xl';

export const EMIL_EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];
export const IOS_DRAWER_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];

export const DESKTOP_SIZE_CLASS: Record<DesktopModalSize, string> = {
  sm: 'lg:max-w-md',
  md: 'lg:max-w-xl',
  lg: 'lg:max-w-3xl',
  xl: 'lg:max-w-5xl',
};

export const Z_INDEX_MAP: Record<ZLevel, number> = {
  default: Z_INDEX.modal,
  high: Z_INDEX.modal,
  ultra: Z_INDEX.modal,
  extreme: Z_INDEX.splash,
};

// Ref-counted background `inert` lock on `#root` for portaled overlays so screen
// reader virtual cursors (NVDA/JAWS/VoiceOver) cannot traverse behind stacked modals.
let openPortalModalCount = 0;

function setRootInert(inert: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.getElementById('root') as (HTMLElement & { inert?: boolean }) | null;
  if (!root) return;
  if (inert) {
    root.inert = true;
    root.setAttribute('inert', '');
  } else {
    root.inert = false;
    root.removeAttribute('inert');
  }
}

export function acquirePortalRootInert(): () => void {
  openPortalModalCount += 1;
  if (openPortalModalCount === 1) {
    setRootInert(true);
  }
  return () => {
    openPortalModalCount = Math.max(0, openPortalModalCount - 1);
    if (openPortalModalCount === 0) {
      setRootInert(false);
    }
  };
}

function isRtlDocument(): boolean {
  if (typeof document === 'undefined') return true;
  return (document.documentElement.dir || document.dir || 'rtl') !== 'ltr';
}

export function getModalPositionClasses(
  variant: VariantType,
  desktopMode: DesktopModalMode,
  centered: boolean
): string {
  if (variant === 'bottomSheet') {
    return desktopMode === 'drawer'
      ? 'flex items-end justify-center lg:items-stretch lg:justify-end'
      : 'flex items-end justify-center lg:items-center';
  }
  if (variant === 'fullscreen' || centered) {
    return 'flex items-center justify-center';
  }
  return '';
}

export interface ModalAnimationParams {
  isReducedMotion: boolean;
  variant: VariantType;
  isDesktop: boolean;
  desktopMode: DesktopModalMode;
  animationDuration: number;
  dismissVelocity: number | null;
}

/**
 * Animation variants for modal/sheet/drawer content — critically damped enter
 * without overshoot, consistently faster exit than enter, velocity-preserving
 * drag dismiss, and gentle non-vestibular opacity crossfade under reduced motion.
 */
export function getModalContentAnimation({
  isReducedMotion,
  variant,
  isDesktop,
  desktopMode,
  animationDuration,
  dismissVelocity,
}: ModalAnimationParams) {
  if (isReducedMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.14, ease: EMIL_EASE_OUT } },
      exit: { opacity: 0, transition: { duration: 0.1, ease: EMIL_EASE_OUT } },
    };
  }

  if (variant === 'bottomSheet') {
    if (isDesktop) {
      if (desktopMode === 'drawer') {
        const drawerOffscreenX = isRtlDocument() ? '-100%' : '100%';
        return {
          initial: { opacity: 0, x: drawerOffscreenX },
          animate: {
            opacity: 1,
            x: 0,
            transition: {
              type: 'spring' as const,
              bounce: 0,
              duration: 0.32,
              opacity: { duration: 0.18, ease: EMIL_EASE_OUT },
            },
          },
          exit: {
            opacity: 0,
            x: drawerOffscreenX,
            transition: {
              duration: 0.2,
              ease: IOS_DRAWER_EASE,
              opacity: { duration: 0.14, ease: EMIL_EASE_OUT },
            },
          },
        };
      }

      return {
        initial: { opacity: 0, scale: 0.95 },
        animate: {
          opacity: 1,
          scale: 1,
          transition: {
            type: 'spring' as const,
            bounce: 0,
            duration: 0.26,
            opacity: { duration: 0.18, ease: EMIL_EASE_OUT },
          },
        },
        exit: {
          opacity: 0,
          scale: 0.97,
          transition: { duration: 0.15, ease: EMIL_EASE_OUT },
        },
      };
    }

    return {
      initial: { opacity: 0, y: '100%' },
      animate: {
        opacity: 1,
        y: 0,
        transition: {
          type: 'spring' as const,
          bounce: 0,
          duration: Math.max(animationDuration, 0.38),
          opacity: { duration: 0.2, ease: EMIL_EASE_OUT },
        },
      },
      exit:
        dismissVelocity !== null
          ? {
              opacity: 0,
              y: '100%',
              transition: {
                type: 'spring' as const,
                bounce: 0,
                duration: Math.max(animationDuration, 0.3),
                velocity: dismissVelocity,
                opacity: { duration: 0.18, ease: EMIL_EASE_OUT },
              },
            }
          : {
              opacity: 0,
              y: '100%',
              transition: {
                duration: 0.22,
                ease: IOS_DRAWER_EASE,
                opacity: { duration: 0.16, ease: EMIL_EASE_OUT },
              },
            },
    };
  }

  if (variant === 'fullscreen') {
    return {
      initial: { opacity: 0, scale: 1.02 },
      animate: {
        opacity: 1,
        scale: 1,
        transition: { duration: 0.24, ease: EMIL_EASE_OUT },
      },
      exit: {
        opacity: 0,
        scale: 1.01,
        transition: { duration: 0.16, ease: EMIL_EASE_OUT },
      },
    };
  }

  if (variant === 'none') {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.16, ease: EMIL_EASE_OUT } },
      exit: { opacity: 0, transition: { duration: 0.12, ease: EMIL_EASE_OUT } },
    };
  }

  // Centered modal: starts from scale(0.95) + opacity 0, never scale(0); faster exit.
  return {
    initial: { opacity: 0, scale: 0.95, y: 8 },
    animate: {
      opacity: 1,
      scale: 1,
      y: 0,
      transition: { duration: Math.max(animationDuration, 0.22), ease: EMIL_EASE_OUT },
    },
    exit: {
      opacity: 0,
      scale: 0.97,
      y: 4,
      transition: { duration: 0.14, ease: EMIL_EASE_OUT },
    },
  };
}
