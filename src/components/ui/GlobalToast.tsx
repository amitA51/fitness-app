// GlobalToast — Imperative toast notification system
// Features: Auto-dismiss, critically-damped spring slide, swipe-to-dismiss with
// momentum projection, variant + position + duration.
// ARIA: role + aria-live per A-10 accessibility requirements.
//
// Canonical toast for the whole app. Replaces ad-hoc toasts (e.g. the workout
// WaterReminderToast) — see showToast() docs for the exact water call.

import { AnimatePresence, m } from 'framer-motion';
import { AlertCircle, CheckCircle2, Droplets, Info, type LucideIcon, X } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Z_INDEX } from '../../constants/zIndex';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { projectMomentum } from './ModalOverlay';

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

interface ToastMessage {
  id: number;
  text: string;
  variant: ToastVariant;
  position: ToastPosition;
  duration: number;
  description?: string;
  action?: ToastAction;
}

const VARIANT_STYLES: Record<
  ToastVariant,
  { border: string; text: string; iconBg: string; eyebrow: string; icon: LucideIcon }
> = {
  success: {
    border: 'var(--fs-accent)',
    text: 'var(--fs-accent-text)',
    iconBg: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
    eyebrow: 'בוצע',
    icon: CheckCircle2,
  },
  error: {
    border: 'var(--color-error)',
    text: 'var(--color-error-fg)',
    iconBg: 'var(--color-error-muted)',
    eyebrow: 'שגיאה',
    icon: AlertCircle,
  },
  // `info` uses --fs-edge / --fs-ink so border and eyebrow stay visible in both themes and HC.
  info: {
    border: 'var(--fs-edge)',
    text: 'var(--fs-ink)',
    iconBg: 'var(--fs-surface-2)',
    eyebrow: 'לידיעתכם',
    icon: Info,
  },
  // Water — hydration reminder. Accent-tinted fill + accessible accent-text ink.
  water: {
    border: 'var(--fs-accent)',
    text: 'var(--fs-accent-text)',
    iconBg: 'color-mix(in srgb, var(--fs-accent) 22%, transparent)',
    eyebrow: 'מים',
    icon: Droplets,
  },
};

let toastId = 0;

// Singleton state — allows imperative usage from anywhere
let globalSetToasts: React.Dispatch<React.SetStateAction<ToastMessage[]>> | null = null;

/**
 * Imperatively show a toast from anywhere (no React context required).
 *
 * Backward-compatible: the legacy `showToast(text, 'success')` signature still
 * works. Pass an options object for variant/position/duration/description.
 *
 * @example
 * // Feedback (top, 3s) — unchanged legacy call sites:
 * showToast('נשמר בהצלחה');
 * showToast('שגיאה בשמירה', 'error');
 *
 * // Water reminder (replaces <WaterReminderToast/>): bottom, 5s, accent-tinted style.
 * showToast('תזכורת מים', { variant: 'water', position: 'bottom', description: 'זמן ללגום מים' });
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

const ToastItem = memo<{ toast: ToastMessage; onDismiss: (id: number) => void }>(
  ({ toast, onDismiss }) => {
    const style = VARIANT_STYLES[toast.variant];
    const VariantIcon = style.icon;
    const prefersReduced = useReducedMotion() ?? false;
    const isBottom = toast.position === 'bottom';
    const isWater = toast.variant === 'water';

    // Sonner-grade auto-pause: pause countdown on pointer hover, keyboard focus,
    // drag, or when the browser tab is hidden; resume with remaining time intact.
    const [isHovered, setIsHovered] = useState(false);
    const [isFocused, setIsFocused] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const [isDocHidden, setIsDocHidden] = useState(() =>
      typeof document !== 'undefined' ? document.hidden : false
    );
    const remainingRef = useRef(toast.duration);
    const startedAtRef = useRef(0);

    useEffect(() => {
      if (typeof document === 'undefined') return;
      const onVisibilityChange = () => setIsDocHidden(document.hidden);
      document.addEventListener('visibilitychange', onVisibilityChange);
      return () => document.removeEventListener('visibilitychange', onVisibilityChange);
    }, []);

    const isPaused = isHovered || isFocused || isDragging || isDocHidden;

    useEffect(() => {
      if (!Number.isFinite(toast.duration) || toast.duration <= 0) return;
      if (isPaused) return;
      startedAtRef.current = Date.now();
      const delay = Math.max(400, remainingRef.current);
      const timer = setTimeout(() => onDismiss(toast.id), delay);
      return () => {
        clearTimeout(timer);
        const elapsed = Date.now() - startedAtRef.current;
        remainingRef.current = Math.max(400, remainingRef.current - elapsed);
      };
    }, [isPaused, toast.id, toast.duration, onDismiss]);

    const handleDragStart = useCallback(() => {
      setIsDragging(true);
    }, []);

    const handleDragEnd = useCallback(
      (_event: unknown, info: { offset: { y: number }; velocity: { y: number } }) => {
        setIsDragging(false);
        const projected = info.offset.y + projectMomentum(info.velocity.y);
        const dismissed = isBottom
          ? projected > 48 || info.velocity.y > 400
          : projected < -48 || info.velocity.y < -400;
        if (dismissed) {
          onDismiss(toast.id);
        }
      },
      [isBottom, onDismiss, toast.id]
    );

    // Enter from the edge the toast is anchored to; exit faster than enter (Emil's rule).
    const enterY = prefersReduced ? 0 : isBottom ? 24 : -32;
    const exitY = prefersReduced ? 0 : isBottom ? 16 : -16;
    const enterTransition = prefersReduced
      ? { duration: 0 }
      : { type: 'spring' as const, bounce: 0, duration: 0.3 };
    const exitTransition = prefersReduced
      ? { duration: 0 }
      : { duration: 0.16, ease: [0.23, 1, 0.32, 1] as const };

    return (
      <m.div
        layout
        drag="y"
        dragConstraints={isBottom ? { top: 0 } : { bottom: 0 }}
        dragElastic={isBottom ? { top: 0.15, bottom: 0.5 } : { top: 0.5, bottom: 0.15 }}
        dragMomentum={false}
        dragSnapToOrigin
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onFocus={() => setIsFocused(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsFocused(false);
          }
        }}
        initial={{ opacity: 0, y: enterY, scale: prefersReduced ? 1 : 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{
          opacity: 0,
          y: exitY,
          scale: prefersReduced ? 1 : 0.96,
          transition: exitTransition,
        }}
        transition={enterTransition}
        className={`flex items-center gap-3 ps-3.5 pe-2 py-2.5 text-start ${isWater ? 'glass-bar' : ''}`.trim()}
        style={{
          backgroundColor: isWater
            ? 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))'
            : 'var(--fs-surface)',
          border: `1px solid color-mix(in srgb, ${style.border} 36%, var(--color-border))`,
          borderRadius: isWater ? 'var(--radius-full)' : 'var(--radius-xl)',
          boxShadow: 'var(--elevation-3), inset 0 0.5px 0 var(--fs-surface-shine-strong)',
          touchAction: 'pan-x',
          cursor: 'grab',
        }}
      >
        <span
          aria-hidden="true"
          className="shrink-0 inline-flex items-center justify-center rounded-full"
          style={{
            width: 32,
            height: 32,
            background: style.iconBg,
            color: style.text,
          }}
        >
          <VariantIcon size={17} strokeWidth={2.2} />
        </span>

        <div className="flex-1 min-w-0 py-0.5">
          <div
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 11,
              color: style.text,
              fontWeight: 700,
              lineHeight: 1.2,
              marginBottom: 2,
            }}
          >
            {style.eyebrow}
          </div>
          <div
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              color: 'var(--fs-ink)',
              fontWeight: 600,
              lineHeight: 1.35,
            }}
          >
            {toast.text}
          </div>
          {toast.description && (
            <div
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 12.5,
                color: 'var(--fs-muted)',
                fontWeight: 500,
                lineHeight: 1.35,
                marginTop: 2,
              }}
            >
              {toast.description}
            </div>
          )}
        </div>
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              onDismiss(toast.id);
            }}
            className="shrink-0 text-xs font-bold whitespace-nowrap transition-[background-color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] active:scale-[0.96] motion-reduce:active:scale-100 focus-ring"
            style={{
              fontFamily: 'var(--font-body)',
              color: style.text,
              borderRadius: 'var(--radius-full)',
              minWidth: 44,
              minHeight: 44,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              paddingInline: 'var(--space-3)',
              background: 'var(--fs-surface-2)',
              border: '1px solid var(--color-border)',
              cursor: 'pointer',
            }}
          >
            {toast.action.label}
          </button>
        )}
        <button
          type="button"
          onClick={() => onDismiss(toast.id)}
          aria-label="סגירת התראה"
          className="shrink-0 transition-[background-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)] active:scale-[0.94] motion-reduce:active:scale-100 focus-ring"
          style={{
            color: 'var(--fs-muted)',
            borderRadius: 'var(--radius-full)',
            minWidth: 44,
            minHeight: 44,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
          }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </m.div>
    );
  }
);

ToastItem.displayName = 'ToastItem';

/** Mount once at the top of your app tree (AppShell) */
export const ToastContainer = memo(() => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    globalSetToasts = setToasts;
    return () => {
      globalSetToasts = null;
    };
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const topPoliteToasts = useMemo(
    () => toasts.filter((t) => t.position === 'top' && t.variant !== 'error'),
    [toasts]
  );
  const topAlertToasts = useMemo(
    () => toasts.filter((t) => t.position === 'top' && t.variant === 'error'),
    [toasts]
  );
  const bottomToasts = useMemo(() => toasts.filter((t) => t.position === 'bottom'), [toasts]);

  return (
    <>
      {/* Top — polite (success / info / water) */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="fixed inset-x-4 flex flex-col items-center gap-2 pointer-events-none"
        style={{
          zIndex: Z_INDEX.toast,
          top: 'max(16px, env(safe-area-inset-top, 0px))',
        }}
      >
        <AnimatePresence>
          {topPoliteToasts.map((t) => (
            <div key={t.id} className="pointer-events-auto w-full max-w-sm">
              <ToastItem toast={t} onDismiss={dismiss} />
            </div>
          ))}
        </AnimatePresence>
      </div>
      {/* Top — assertive (error only) */}
      <div
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        className="fixed inset-x-4 flex flex-col items-center gap-2 pointer-events-none"
        style={{
          zIndex: Z_INDEX.toast,
          top: 'max(16px, env(safe-area-inset-top, 0px))',
        }}
      >
        <AnimatePresence>
          {topAlertToasts.map((t) => (
            <div key={t.id} className="pointer-events-auto w-full max-w-sm">
              <ToastItem toast={t} onDismiss={dismiss} />
            </div>
          ))}
        </AnimatePresence>
      </div>
      {/* Bottom — polite (ambient / water reminders) */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="fixed inset-x-4 flex flex-col items-center gap-2 pointer-events-none"
        style={{
          zIndex: Z_INDEX.toast,
          bottom: 'calc(var(--nav-height) + env(safe-area-inset-bottom, 0px) + var(--space-4))',
        }}
      >
        <AnimatePresence>
          {bottomToasts.map((t) => (
            <div key={t.id} className="pointer-events-auto w-full max-w-sm">
              <ToastItem toast={t} onDismiss={dismiss} />
            </div>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
});

ToastContainer.displayName = 'ToastContainer';
