import { AnimatePresence, m } from 'framer-motion';
import type React from 'react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useIsDesktop } from '../../hooks/useMediaQuery';
// The app-wide signal, not Framer's: it ORs the OS `prefers-reduced-motion`
// query with the in-app "הפחתת אנימציות" toggle (reflected as
// <html class="reduce-motion">). Framer's own hook reads only the OS query, so
// sheets kept sliding for users who had switched the in-app toggle on.
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useDismissible } from '../../platform/useDismissible';
import {
  type BlurLevel,
  DESKTOP_SIZE_CLASS,
  type DesktopModalMode,
  type DesktopModalSize,
  EMIL_EASE_OUT,
  type VariantType,
  type ZLevel,
  Z_INDEX_MAP,
  acquirePortalRootInert,
  getModalContentAnimation,
  getModalPositionClasses,
} from './modalOverlayMotion';
import { useBottomSheetDrag } from './useBottomSheetDrag';

export type { DesktopModalMode, DesktopModalSize };

interface ModalOverlayProps {
  isOpen: boolean;
  onClose?: () => void;
  children: React.ReactNode;
  /**
   * Z-index level:
   * - 'default' = modal (1100)
   * - 'high' = modal (1100, compatibility alias)
   * - 'ultra' = modal (1100)
   * - 'extreme' = splash (2000, system-level)
   */
  zLevel?: ZLevel;
  /** Backdrop opacity percentage: 50, 60, 70, 80, 90, 95 */
  backdropOpacity?: 50 | 60 | 70 | 80 | 90 | 95;
  /** Blur intensity */
  blur?: BlurLevel;
  /** Whether to center content (default) or allow custom positioning */
  centered?: boolean;
  /** Additional class names for the overlay container */
  className?: string;
  /** Animation duration in seconds */
  animationDuration?: number;
  /**
   * Variant type:
   * - 'modal' = centered modal (default)
   * - 'bottomSheet' = slides up from bottom with safe area padding
   * - 'fullscreen' = covers entire screen with no padding
   * - 'none' = no animation, just fade
   */
  variant?: VariantType;
  /** Whether to use portal rendering (default: true for proper z-index stacking) */
  usePortal?: boolean;
  /** Whether to trap focus within the modal (default: true) */
  trapFocus?: boolean;
  /** Whether to auto-focus the first focusable element (default: true) */
  autoFocus?: boolean;
  /** Whether to restore focus to the trigger element when closed (default: true) */
  restoreFocus?: boolean;
  /** CSS selector for the element to focus initially */
  initialFocusSelector?: string;
  /** Whether clicking the backdrop closes the modal (default: true) */
  closeOnBackdropClick?: boolean;
  /** Whether pressing Escape closes the modal (default: true) */
  closeOnEscape?: boolean;
  /** Whether to lock body scroll when modal is open (default: true) */
  lockScroll?: boolean;
  /** Accessibility label for the modal */
  ariaLabel?: string;
  /** ID of element that labels the modal (takes precedence over ariaLabel) */
  ariaLabelledBy?: string;
  /** ID of element that describes the modal */
  ariaDescribedBy?: string;
  /** Desktop presentation (>= 1024px) for bottomSheet variant: centered dialog or inline-end drawer. */
  desktopMode?: DesktopModalMode;
  /** Desktop max-width tier when bottomSheet renders as a dialog or drawer. */
  desktopSize?: DesktopModalSize;
}

/**
 * Reusable modal overlay component with consistent styling.
 *
 * Uses portal rendering to ensure modals always appear above the navigation bar.
 * Includes focus trapping, ref-counted `#root` inert background isolation, scroll
 * locking, desktop dialog/drawer trajectory branching, and Apple velocity handoff.
 */
export const ModalOverlay: React.FC<ModalOverlayProps> = ({
  isOpen,
  onClose,
  children,
  zLevel = 'default',
  backdropOpacity = 70,
  blur = 'sm',
  centered = true,
  className = '',
  animationDuration = 0.2,
  variant = 'modal',
  usePortal = true,
  trapFocus = true,
  autoFocus = true,
  restoreFocus = true,
  initialFocusSelector,
  closeOnBackdropClick = true,
  closeOnEscape = true,
  lockScroll = true,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  desktopMode = 'dialog',
  desktopSize = 'md',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const isReducedMotion =
    prefersReduced ||
    (typeof document !== 'undefined' &&
      document.documentElement.classList.contains('a11y-reduce-motion'));
  const isDesktop = useIsDesktop();

  // Crisp asymmetric timing — faster exit than enter; reduced-motion uses a
  // gentle non-vestibular opacity crossfade instead of slides/springs.
  const backdropEnterDuration = isReducedMotion ? 0.14 : 0.2;
  const backdropExitDuration = isReducedMotion ? 0.1 : 0.14;

  const {
    dragControls,
    sheetY,
    dismissVelocity,
    startSheetDrag,
    handleSheetDrag,
    handleSheetDragEnd,
  } = useBottomSheetDrag({
    isOpen,
    isDesktop,
    isReducedMotion,
    contentRef,
    onClose,
  });

  // Ref-counted inert isolation on `#root` while any portaled modal is open.
  useEffect(() => {
    if (!isOpen || !usePortal) return;
    return acquirePortalRootInert();
  }, [isOpen, usePortal]);

  // Use focus trap for accessibility - trap focus on the content, not the backdrop.
  useFocusTrap(contentRef, {
    isOpen: isOpen && trapFocus,
    onClose: closeOnEscape ? onClose : undefined,
    closeOnEscape,
    closeOnClickOutside: false,
    lockScroll,
    autoFocus,
    restoreFocus,
    initialFocus: initialFocusSelector,
  });

  // Android back closes this overlay, and only this one, exactly when Escape would.
  const dismissKey = useDismissible(isOpen && closeOnEscape, onClose);

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (closeOnBackdropClick && e.target === e.currentTarget && onClose) {
      onClose();
    }
  };

  const isBottomSheet = variant === 'bottomSheet';
  const isFullscreen = variant === 'fullscreen';
  const isNone = variant === 'none';

  const positionClasses = getModalPositionClasses(variant, desktopMode, centered);
  const contentAnimation = getModalContentAnimation({
    isReducedMotion,
    variant,
    isDesktop,
    desktopMode,
    animationDuration,
    dismissVelocity,
  });

  const useGlassContent = !isBottomSheet && !isFullscreen && !isNone;
  const useScrimBlur = !isBottomSheet && blur !== 'none';

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <m.div
          ref={containerRef}
          initial={{ opacity: 0 }}
          animate={{
            opacity: 1,
            transition: { duration: backdropEnterDuration, ease: EMIL_EASE_OUT },
          }}
          exit={{ opacity: 0, transition: { duration: backdropExitDuration, ease: EMIL_EASE_OUT } }}
          className={`
                        fixed inset-0
                        ${positionClasses}
                        ${useScrimBlur ? 'scrim-blur' : ''}
                        ${
                          isBottomSheet
                            ? desktopMode === 'drawer'
                              ? 'p-0'
                              : 'p-0 lg:p-6'
                            : isFullscreen
                              ? 'p-0'
                              : 'p-4'
                        }
                        ${className}
                    `
            .replace(/\s+/g, ' ')
            .trim()}
          style={{
            zIndex: Z_INDEX_MAP[zLevel],
            // Scrim tint uses --fs-rubber (dark neutral) rather than raw --fs-primary;
            // optional backdrop blur lives on `.scrim-blur` so HC & reduced-transparency clear it.
            backgroundColor: `color-mix(in srgb, var(--fs-rubber) ${backdropOpacity}%, transparent)`,
          }}
          onClick={handleBackdropClick}
        >
          <m.div
            ref={contentRef}
            tabIndex={-1}
            initial={contentAnimation.initial}
            animate={contentAnimation.animate}
            exit={contentAnimation.exit}
            className={`focus-ring ${useGlassContent ? 'glass-surface' : ''} ${
              isBottomSheet
                ? `w-full max-w-lg ${DESKTOP_SIZE_CLASS[desktopSize]}${
                    desktopMode === 'drawer' ? ' lg:h-full' : ''
                  }`
                : isFullscreen
                  ? 'w-full h-full'
                  : ''
            }`.trim()}
            style={
              isBottomSheet
                ? {
                    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
                  }
                : undefined
            }
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabelledBy ? undefined : ariaLabel}
            aria-labelledby={ariaLabelledBy}
            aria-describedby={ariaDescribedBy}
          >
            {isBottomSheet ? (
              // Inner drag layer — 1:1 downward, rubber-band up, velocity handoff on
              // release. Keeps `pan-y` so the sheet body still scrolls; only a
              // [data-sheet-drag-handle] pointer-down starts a drag.
              <m.div
                className={desktopMode === 'drawer' ? 'w-full lg:h-full' : 'w-full'}
                style={{ y: sheetY, touchAction: 'pan-y' }}
                drag="y"
                dragControls={dragControls}
                dragListener={false}
                dragConstraints={{ top: 0 }}
                dragElastic={0.08}
                dragMomentum={false}
                onPointerDown={startSheetDrag}
                onDrag={handleSheetDrag}
                onDragEnd={handleSheetDragEnd}
              >
                {children}
              </m.div>
            ) : (
              children
            )}
            {closeOnEscape && onClose && <span hidden data-dismiss-key={dismissKey} />}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );

  if (usePortal && typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }

  return modalContent;
};

export default ModalOverlay;
