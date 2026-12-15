import type React from 'react';

/** Visual intent. `water` is the hydration-reminder style (accent-tinted). */
export type ToastVariant = 'success' | 'error' | 'info' | 'water';

/** Where the toast stack renders. Top = system feedback, bottom = ambient nudges. */
export type ToastPosition = 'top' | 'bottom';

/** Default auto-dismiss windows (ms) per position. Overridable per-toast. */
const DEFAULT_DURATION_MS: Record<ToastPosition, number> = {
  top: 3000,
  bottom: 5000,
};

/** Inline action rendered inside the toast (e.g. "בטל" for undo). */
export interface ToastAction {
  label: string;
  onClick: () => void;
}

/** Options accepted by the imperative {@link showToast} API. */
export interface ToastOptions {
  variant?: ToastVariant;
  /** Top (default) for feedback; bottom for ambient reminders. */
  position?: ToastPosition;
  /** Auto-dismiss in ms. Defaults to 3000 (top) / 5000 (bottom). */
  duration?: number;
  /** Optional secondary line under the title (e.g. "זמן ללגום מים"). */
  description?: string;
  /** Optional action button (e.g. undo). Tapping it dismisses the toast. */
  action?: ToastAction;
}

export interface ToastMessage {
  id: number;
  text: string;
  variant: ToastVariant;
  position: ToastPosition;
  duration: number;
  description?: string;
  action?: ToastAction;
}

let toastId = 0;

// Singleton state — allows imperative usage from anywhere
let globalSetToasts: React.Dispatch<React.SetStateAction<ToastMessage[]>> | null = null;

export function registerToastSetter(
  setter: React.Dispatch<React.SetStateAction<ToastMessage[]>> | null
): void {
  globalSetToasts = setter;
}

/**
 * Imperatively show a toast from anywhere (no React context required).
 *
 * Backward-compatible: the legacy `showToast(text, 'success')` signature still
 * works. Pass an options object for variant/position/duration/description.
 */
export function showToast(text: string, optionsOrVariant: ToastOptions | ToastVariant = {}): void {
  if (!globalSetToasts) return;

  const options: ToastOptions =
    typeof optionsOrVariant === 'string' ? { variant: optionsOrVariant } : optionsOrVariant;

  const variant = options.variant ?? 'success';
  const position = options.position ?? 'top';
  const duration = options.duration ?? DEFAULT_DURATION_MS[position];

  const id = ++toastId;
  globalSetToasts((prev) => {
    const next = {
      id,
      text,
      variant,
      position,
      duration,
      description: options.description,
      action: options.action,
    };
    if (prev.length < 3) return [...prev, next];
    // Stack is full — evict the oldest non-error toast first so error
    // feedback is never silently dropped before the user can read it.
    const evictIndex = prev.findIndex((t) => t.variant !== 'error');
    const survivors = evictIndex === -1 ? prev.slice(1) : prev.filter((_, i) => i !== evictIndex);
    return [...survivors, next];
  });
}
