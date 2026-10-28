// ============================================================================
// Dismiss stack — what the Android back button may close, newest first
// ============================================================================
// Open overlays (sheets, dialogs) and screens with their own "back" register
// here while they are open, so the hardware back button can close the
// top-most one instead of leaving the page underneath. Two layers:
//
//   overlay — a sheet / dialog. Always closed before anything else.
//   page    — a screen's own back action (PageHeader's back chevron). Runs
//             only when no overlay is open.
//
// Pure module state, no React: the hooks in useDismissible.ts register into it
// and the back-button handler (backButton.ts) reads it.
// ============================================================================

export type DismissLayer = 'overlay' | 'page';

interface DismissEntry {
  key: string;
  layer: DismissLayer;
  dismiss: () => void;
}

const entries: DismissEntry[] = [];

/**
 * Register a dismissible thing. The key identifies it (and its DOM marker, see
 * DISMISS_KEY_ATTR); registering a key again moves it to the top. Returns the
 * unregister function.
 */
export function registerDismissible(
  key: string,
  layer: DismissLayer,
  dismiss: () => void
): () => void {
  removeKey(key);
  const entry: DismissEntry = { key, layer, dismiss };
  entries.push(entry);
  return () => {
    const at = entries.indexOf(entry);
    if (at >= 0) entries.splice(at, 1);
  };
}

function removeKey(key: string): void {
  const at = entries.findIndex((e) => e.key === key);
  if (at >= 0) entries.splice(at, 1);
}

/** The most recently registered entry of a layer, or null. */
export function topDismissible(layer: DismissLayer): string | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry?.layer === layer) return entry.key;
  }
  return null;
}

/** True while the key is registered (its overlay is open, not exiting). */
export function isDismissibleOpen(key: string): boolean {
  return entries.some((e) => e.key === key);
}

/** Run the entry's dismiss. False when the key is not registered. */
export function dismissByKey(key: string): boolean {
  const entry = entries.find((e) => e.key === key);
  if (!entry) return false;
  entry.dismiss();
  return true;
}

/**
 * Overlays render this attribute (value = their key) on an element inside
 * their dialog, so the back handler can tell which open dialog in the DOM a
 * registered entry owns.
 */
export const DISMISS_KEY_ATTR = 'data-dismiss-key';

/** Tests only. */
export function resetDismissStackForTests(): void {
  entries.length = 0;
}
