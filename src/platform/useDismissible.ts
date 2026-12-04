// ============================================================================
// Hooks that put an open overlay / a screen's back action on the dismiss stack
// ============================================================================

import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { type DismissLayer, registerDismissible } from './dismissStack';

function useRegistration(
  layer: DismissLayer,
  active: boolean,
  action: (() => void) | undefined
): string {
  const key = useId();
  // Latest callback without re-registering: re-registering would move the
  // entry to the top of the stack on every parent render.
  const actionRef = useRef(action);
  useLayoutEffect(() => {
    actionRef.current = action;
  }, [action]);
  const enabled = active && action !== undefined;

  useEffect(() => {
    if (!enabled) return undefined;
    return registerDismissible(key, layer, () => actionRef.current?.());
  }, [enabled, key, layer]);

  return key;
}

/**
 * While `isOpen`, the Android back button closes this overlay (via `onDismiss`)
 * before anything beneath it. Returns the key to render as the
 * `data-dismiss-key` marker inside the overlay's dialog.
 */
export function useDismissible(isOpen: boolean, onDismiss: (() => void) | undefined): string {
  return useRegistration('overlay', isOpen, onDismiss);
}

/**
 * While mounted (and `enabled`), the Android back button runs this screen's own
 * back action instead of the generic history back. Overlays still close first.
 */
export function useBackHandler(onBack: (() => void) | undefined, enabled = true): void {
  useRegistration('page', enabled, onBack);
}
