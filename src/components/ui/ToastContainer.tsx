// ToastContainer — Imperative toast notification renderer
// Features: Auto-dismiss, critically-damped spring slide, swipe-to-dismiss with
// momentum projection, variant + position + duration.
// ARIA: semantic <output> (polite) and role="alert" (assertive) live regions.

import { AnimatePresence, m } from 'framer-motion';
import { AlertCircle, CheckCircle2, Droplets, Info, type LucideIcon, X } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Z_INDEX } from '../../constants/zIndex';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { type ToastMessage, type ToastVariant, registerToastSetter } from './globalToastStore';
import { projectMomentum } from './modalMomentum';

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
        className={`flex items-center gap-3 ps-3.5 pe-2 py-2.5 text-start cursor-grab touch-pan-x ${isWater ? 'glass-bar' : ''}`.trim()}
        style={{
          backgroundColor: isWater
            ? 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))'
            : 'var(--fs-surface)',
          border: `1px solid color-mix(in srgb, ${style.border} 36%, var(--color-border))`,
          borderRadius: isWater ? 'var(--radius-full)' : 'var(--radius-xl)',
          boxShadow: 'var(--elevation-3), inset 0 0.5px 0 var(--fs-surface-shine-strong)',
        }}
      >
        <span
          aria-hidden="true"
          className="shrink-0 inline-flex items-center justify-center rounded-full size-8"
          style={{
            background: style.iconBg,
            color: style.text,
          }}
        >
          <VariantIcon size={17} strokeWidth={2.2} />
        </span>

        <div className="flex-1 min-w-0 py-0.5">
          <div
            className="text-xs font-bold leading-tight mb-0.5"
            style={{
              fontFamily: 'var(--font-body)',
              color: style.text,
            }}
          >
            {style.eyebrow}
          </div>
          <div
            className="text-sm font-semibold leading-snug"
            style={{
              fontFamily: 'var(--font-body)',
              color: 'var(--fs-ink)',
            }}
          >
            {toast.text}
          </div>
          {toast.description && (
            <div
              className="text-[12.5px] font-medium leading-snug mt-0.5"
              style={{
                fontFamily: 'var(--font-body)',
                color: 'var(--fs-muted)',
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
            className="shrink-0 inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-3 rounded-full text-xs font-bold whitespace-nowrap cursor-pointer transition-[background-color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] active:scale-[0.96] motion-reduce:active:scale-100 focus-ring"
            style={{
              fontFamily: 'var(--font-body)',
              color: style.text,
              background: 'var(--fs-surface-2)',
              border: '1px solid var(--color-border)',
            }}
          >
            {toast.action.label}
          </button>
        )}
        <button
          type="button"
          onClick={() => onDismiss(toast.id)}
          aria-label="סגירת התראה"
          className="shrink-0 inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full bg-transparent border-0 cursor-pointer transition-[background-color,color,transform] duration-150 ease-out hover:bg-[var(--fs-overlay-hover)] hover:text-[var(--fs-ink)] active:scale-[0.94] motion-reduce:active:scale-100 focus-ring"
          style={{ color: 'var(--fs-muted)' }}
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
    registerToastSetter(setToasts);
    return () => {
      registerToastSetter(null);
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
      <output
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
      </output>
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
      <output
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
      </output>
    </>
  );
});

ToastContainer.displayName = 'ToastContainer';
