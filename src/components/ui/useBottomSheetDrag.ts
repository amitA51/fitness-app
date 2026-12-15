import { animate, useDragControls, useMotionValue } from 'framer-motion';
import type React from 'react';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { triggerHapticEffect } from '../../utils/haptics';
import { projectMomentum } from './modalMomentum';

// Anything a pointer-down should be read as a TAP rather than the start of a
// sheet drag. Used to protect controls that live inside handle chrome.
const INTERACTIVE_SELECTOR =
  'button, a[href], input, select, textarea, label, [role="button"], [role="switch"], [role="tab"], [contenteditable="true"]';

export interface UseBottomSheetDragParams {
  isOpen: boolean;
  isDesktop: boolean;
  isReducedMotion: boolean;
  contentRef: React.RefObject<HTMLDivElement | null>;
  onClose?: () => void;
}

/**
 * Bottom-sheet drag-to-dismiss engine:
 * A grab-and-drag on `[data-sheet-drag-handle]` tracks the finger 1:1 downward,
 * rubber-bands upward, fires a single haptic tick on threshold crossing, and
 * hands the release velocity straight into the exit or snap-back spring.
 */
export function useBottomSheetDrag({
  isOpen,
  isDesktop,
  isReducedMotion,
  contentRef,
  onClose,
}: UseBottomSheetDragParams) {
  const dragControls = useDragControls();
  const sheetY = useMotionValue(0);
  const dismissArmedRef = useRef(false);
  const [dismissVelocity, setDismissVelocity] = useState<number | null>(null);

  // Reset the drag offset before a fresh open so a prior drag-dismiss doesn't
  // leave the sheet pre-offset on reopen. Layout effect -> no painted flash.
  useLayoutEffect(() => {
    if (isOpen) {
      sheetY.set(0);
      dismissArmedRef.current = false;
      setDismissVelocity(null);
    }
  }, [isOpen, sheetY]);

  const measureSheetHeight = useCallback((): number => {
    const measured = contentRef.current?.offsetHeight;
    if (measured && measured > 0) return measured;
    return typeof window !== 'undefined' ? window.innerHeight * 0.85 : 600;
  }, [contentRef]);

  // A pointer-down on a CONTROL is a tap, never a grab — even when that control
  // sits inside handle chrome (a header row marked as a handle still holds its
  // close button).
  const startSheetDrag = useCallback(
    (e: React.PointerEvent) => {
      if (
        isDesktop ||
        (typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(min-width: 1024px)').matches)
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest(INTERACTIVE_SELECTOR)) return;
      if (target?.closest('[data-sheet-drag-handle]')) {
        dismissArmedRef.current = false;
        setDismissVelocity(null);
        dragControls.start(e);
      }
    },
    [dragControls, isDesktop]
  );

  // One selection tick the moment the drag passes the dismiss threshold.
  const handleSheetDrag = useCallback(() => {
    if (!onClose) return;
    const armed = sheetY.get() > measureSheetHeight() * 0.3;
    if (armed !== dismissArmedRef.current) {
      dismissArmedRef.current = armed;
      if (armed) triggerHapticEffect('selection');
    }
  }, [onClose, sheetY, measureSheetHeight]);

  const handleSheetDragEnd = useCallback(
    (_e: unknown, info: { offset: { y: number }; velocity: { y: number } }) => {
      const height = measureSheetHeight();
      const projected = info.offset.y + projectMomentum(info.velocity.y);
      if (onClose && (projected > height * 0.42 || info.velocity.y > 850)) {
        setDismissVelocity(Math.max(0, info.velocity.y));
        onClose();
        return;
      }
      dismissArmedRef.current = false;
      // Reduced motion keeps the gesture (direct manipulation), skipping the spring.
      if (isReducedMotion) {
        sheetY.set(0);
        return;
      }
      animate(sheetY, 0, {
        type: 'spring',
        bounce: 0,
        duration: 0.4,
        velocity: info.velocity.y,
      });
    },
    [onClose, sheetY, measureSheetHeight, isReducedMotion]
  );

  return {
    dragControls,
    sheetY,
    dismissVelocity,
    startSheetDrag,
    handleSheetDrag,
    handleSheetDragEnd,
  };
}
