// ============================================================================
// COACH PLATFORM — shared page primitives
// ============================================================================
// Thin layout helpers (page shell, section heading, list row) plus the small
// cross-screen building blocks the coach/trainee surfaces need. Inner controls
// (inputs, textareas, buttons, empty/loading states) come from the GLOBAL UI
// kit — these helpers carry layout only, never bespoke form controls.

import { Check, ChevronRight } from 'lucide-react';
import type React from 'react';
import { useId } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { SkeletonBox } from '../../components/ui/SkeletonLoader';
import { resolveCoachBackTarget } from './_sharedUtils';

export function CoachPage({
  title,
  subtitle,
  onBack,
  hideBack = false,
  actions,
  children,
}: {
  title: string;
  /** ReactNode so callers can pass LTR-isolated numeric subtitles (e.g. a
   *  `<bdi dir="ltr">{used}/{limit}</bdi> מושבים` seat count) without bidi reorder. */
  subtitle?: React.ReactNode;
  onBack?: () => void;
  /** Root tab screens (coach home) have no "back" — hide the chevron. */
  hideBack?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  // onBack wins. Otherwise: pop in-app history when it exists, but on a COLD
  // entry (deep-link / push tap as the FIRST navigation) there is nothing to pop
  // — React Router stores a numeric `idx` in history.state; idx 0 (or null on a
  // browser that never set it) means this is the first entry, so navigate(-1)
  // would strand the user. Route to the logical parent instead.
  const back =
    onBack ??
    (() => {
      const idx = (window.history.state as { idx?: number } | null)?.idx;
      if (idx && idx > 0) {
        navigate(-1);
        return;
      }
      navigate(resolveCoachBackTarget(location.pathname));
    });
  return (
    <div dir="rtl" lang="he" className="min-h-screen min-h-[100dvh] bg-[var(--fs-bg)]">
      <header
        className="py-4 border-b border-[var(--color-separator)]"
        style={{
          paddingInlineStart: 'max(var(--content-padding), var(--safe-inline-start))',
          paddingInlineEnd: 'max(var(--content-padding), var(--safe-inline-end))',
        }}
      >
        <div className="page-header-inner">
          {/* 44×44 back control with focus ring (foundation Button, icon size). */}
          {!hideBack && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={back}
              aria-label="חזרה"
              className="shrink-0"
            >
              {/* In RTL the chevron points back (toward the inline-start the user came from). */}
              <ChevronRight size={20} aria-hidden="true" />
            </Button>
          )}
          <div className="flex-1 min-w-0">
            <h1 className="m-0 font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--fs-heading)]">
              {title}
            </h1>
            {subtitle && (
              <p className="m-0 font-body text-xs font-medium text-[var(--fs-muted)]">{subtitle}</p>
            )}
          </div>
          {actions}
        </div>
      </header>
      <div className="page-shell page-shell--wide py-5">{children}</div>
    </div>
  );
}

export function Section({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      {title && (
        <h2 className="mb-2.5 font-body text-xs font-bold text-[var(--fs-muted)]">{title}</h2>
      )}
      {children}
    </section>
  );
}

export function ListRow({
  label,
  meta,
  metaNode,
  onClick,
  trailing,
  children,
}: {
  label: string;
  meta?: string;
  /** Optional JSX rendered beneath the string meta line (e.g. macro details with dir="ltr" spans). */
  metaNode?: React.ReactNode;
  onClick?: () => void;
  trailing?: React.ReactNode;
  /** Optional trailing slot via children to avoid passing JSX literals as props. */
  children?: React.ReactNode;
}) {
  const interactiveCls = onClick
    ? 'focus-ring cursor-pointer active:scale-[0.99] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--color-border-strong)]'
    : 'cursor-default';
  const baseCls = `w-full flex items-center gap-3 px-4 py-3.5 text-start mb-2 min-h-[44px] bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)] ${interactiveCls}`;

  const content = (
    <>
      <div className="flex-1 min-w-0">
        <div className="font-body text-[15px] font-semibold text-[var(--fs-ink)]">
          {/* bdi: labels are often user-generated (client/group names) and may be Latin inside the RTL layout */}
          <bdi>{label}</bdi>
        </div>
        {meta && <div className="font-body text-xs text-[var(--fs-muted)]">{meta}</div>}
        {metaNode}
      </div>
      {trailing}
      {children}
      {onClick && (
        <ChevronRight
          size={18}
          className="text-[var(--fs-muted)] -scale-x-100 shrink-0"
          aria-hidden="true"
        />
      )}
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={baseCls}>
        {content}
      </button>
    );
  }
  return <div className={baseCls}>{content}</div>;
}

/**
 * Accessible checkbox — native `<input type="checkbox">` (keeps Space/Enter,
 * focus, and form semantics) visually replaced by a token-styled box, wrapped
 * in a `<label>` so the whole 44px-tall row is a hit target and the text is
 * programmatically associated. The native control is positioned over the box
 * (not `display:none`) so the focus ring tracks it.
 */
export function Checkbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className="flex items-center gap-3 px-4 mb-2 min-h-[44px] cursor-pointer bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)] transition-[background-color,border-color] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
    >
      <span className="relative inline-flex shrink-0 size-[22px]">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 m-0 size-[22px] cursor-pointer opacity-0"
        />
        <span
          aria-hidden="true"
          className={`inline-flex items-center justify-center size-[22px] rounded-[var(--radius-sm)] border-2 transition-[background-color,border-color] duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--fs-accent)] peer-focus-visible:ring-offset-1 ${
            checked
              ? 'border-[var(--btn-primary-bg)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]'
              : 'border-[var(--color-border-strong)] bg-[var(--fs-surface)] text-transparent'
          }`}
        >
          {checked && <Check size={13} strokeWidth={2.5} aria-hidden="true" />}
        </span>
      </span>
      <span className="font-body text-sm text-[var(--fs-ink)]">{label}</span>
    </label>
  );
}

/** Shimmer placeholder rows matching ListRow height — the single coach loading pattern. */
export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  const slots = Array.from({ length: rows }, (_, idx) => `row-skel-${idx}`);
  return (
    <output aria-busy="true" aria-label="טוען" className="block space-y-2">
      {slots.map((slot) => (
        <SkeletonBox key={slot} height={56} width="100%" borderRadius="xl" />
      ))}
    </output>
  );
}

/**
 * Inline load-failure state for a coach Section: distinct from the empty state,
 * with an explicit Hebrew message and a retry path. Proportional to InlineEmpty
 * (no full-screen illustration); tokenized for light + dark. Render this when a
 * useAsyncData `error` is set, BEFORE the empty branch — otherwise a failed load
 * masquerades as "no data".
 */
export function SectionError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 text-center px-4 py-5 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)]"
    >
      <p className="font-body text-sm leading-[1.6] text-[var(--fs-muted)] m-0">
        לא ניתן לטעון את הנתונים. בדקו את החיבור לאינטרנט ונסו שוב.
      </p>
      <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
        נסו שוב
      </Button>
    </div>
  );
}

/**
 * Compact in-page placeholder for DENSE stacked sub-sections (e.g. ClientDetail's
 * six data lists, where a brand-new client would otherwise show six large
 * illustrated empties). Page-level / primary empties use the global
 * <EmptyState> with an illustration; this is the proportional inline variant.
 */
export function InlineEmpty({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-body text-sm text-[var(--fs-muted)] text-center px-4 py-5 m-0">{children}</p>
  );
}
